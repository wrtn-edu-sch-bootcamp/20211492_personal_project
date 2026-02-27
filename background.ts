const ENV_OPENAI_API_KEY = process.env.PLASMO_PUBLIC_OPENAI_API_KEY || ""
const OPENAI_API_URL = "https://api.openai.com/v1/chat/completions"
const OPENAI_MODEL = "gpt-4o-mini"

async function getApiKey(): Promise<string> {
  try {
    const res = await chrome.storage.local.get("settings_api_key")
    if (res.settings_api_key) return res.settings_api_key
  } catch { /* fallback to env */ }
  return ENV_OPENAI_API_KEY
}

const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000
const MAX_CACHE_SIZE = 1000
const API_TIMEOUT_MS = 15000
const MAX_RETRIES = 1

// ========================
// 이중 캐싱: 메모리 + chrome.storage
// ========================

const memoryCache = new Map<string, { meaning: string; academic_note?: string }>()
const inFlightRequests = new Map<string, Promise<{ meaning: string; academic_note?: string }>>()

interface CacheEntry {
  meaning: string
  academic_note?: string
  timestamp: number
}

async function getFromCache(key: string): Promise<{ meaning: string; academic_note?: string } | null> {
  if (memoryCache.has(key)) return memoryCache.get(key)!

  try {
    const result = await chrome.storage.local.get(`cache_${key}`)
    const entry: CacheEntry | undefined = result[`cache_${key}`]
    if (entry && Date.now() - entry.timestamp < CACHE_TTL_MS) {
      const data = { meaning: entry.meaning, academic_note: entry.academic_note }
      memoryCache.set(key, data)
      return data
    }
  } catch { /* storage 실패 시 무시 */ }
  return null
}

async function setCache(key: string, data: { meaning: string; academic_note?: string }) {
  memoryCache.set(key, data)

  try {
    const entry: CacheEntry = { ...data, timestamp: Date.now() }
    await chrome.storage.local.set({ [`cache_${key}`]: entry })
    await trimCacheIfNeeded()
  } catch { /* storage 실패 시 무시 */ }
}

async function trimCacheIfNeeded() {
  try {
    const all = await chrome.storage.local.get(null)
    const cacheKeys = Object.keys(all).filter((k) => k.startsWith("cache_"))

    if (cacheKeys.length <= MAX_CACHE_SIZE) return

    const entries = cacheKeys.map((k) => ({ key: k, ts: (all[k] as CacheEntry).timestamp || 0 }))
    entries.sort((a, b) => a.ts - b.ts)

    const toRemove = entries.slice(0, entries.length - MAX_CACHE_SIZE).map((e) => e.key)
    await chrome.storage.local.remove(toRemove)
  } catch { /* 정리 실패 시 무시 */ }
}

// ========================
// 외부 취소 지원: 호버 단어 변경 시 이전 요청 abort
// ========================

let activeWordController: AbortController | null = null

// ========================
// 메시지 핸들러
// ========================

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  console.log("ScholarFlow BG: received message", message.type)

  if (message.type === "TRANSLATE_WORD") {
    if (activeWordController) activeWordController.abort()
    activeWordController = new AbortController()
    const signal = activeWordController.signal

    console.log("ScholarFlow BG: translating word:", message.word)
    translateWord(message.word, message.context, signal)
      .then((result) => {
        console.log("ScholarFlow BG: translation result:", result)
        sendResponse({ success: true, ...result })
      })
      .catch((err) => {
        if (err.name === "AbortError") {
          sendResponse({ success: false, error: "cancelled" })
          return
        }
        console.error("ScholarFlow BG: TRANSLATE_WORD error", err)
        sendResponse({ success: false, error: err.message })
      })
    return true
  }

  if (message.type === "TRANSLATE_WORDS_BATCH") {
    translateWordsBatch(message.words)
      .then((results) => sendResponse({ success: true, results }))
      .catch((err) => {
        console.error("ScholarFlow BG: TRANSLATE_WORDS_BATCH error", err)
        sendResponse({ success: false, error: err.message })
      })
    return true
  }

  if (message.type === "TRANSLATE_TEXT") {
    translateText(message.text)
      .then((result) => sendResponse({ success: true, ...result }))
      .catch((err) => sendResponse({ success: false, error: err.message }))
    return true
  }
})

// ========================
// OpenAI API (재시도 + 타임아웃 + 외부 signal)
// ========================

async function callOpenAI(prompt: string, externalSignal?: AbortSignal, retries = MAX_RETRIES): Promise<string> {
  const apiKey = await getApiKey()
  console.log("ScholarFlow BG: API key present:", !!apiKey, "length:", apiKey.length)
  if (!apiKey) {
    throw new Error("API 키가 설정되지 않았습니다. 확장 프로그램 설정에서 API 키를 입력해주세요.")
  }

  for (let attempt = 0; attempt <= retries; attempt++) {
    if (externalSignal?.aborted) throw new DOMException("Aborted", "AbortError")

    try {
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), API_TIMEOUT_MS)

      const onExternalAbort = () => controller.abort()
      externalSignal?.addEventListener("abort", onExternalAbort, { once: true })

      const res = await fetch(OPENAI_API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: OPENAI_MODEL,
          messages: [
            { role: "system", content: "당신은 영문 학술 논문 전문 번역가입니다. 항상 유효한 JSON으로만 응답하세요." },
            { role: "user", content: prompt },
          ],
          temperature: 0.3,
          max_tokens: 1500,
        }),
      })

      clearTimeout(timeout)
      externalSignal?.removeEventListener("abort", onExternalAbort)

      if (!res.ok) {
        const errBody = await res.text()
        if (res.status === 429 && attempt < retries) {
          await delay(1000 * Math.pow(2, attempt))
          continue
        }
        throw new Error(`OpenAI API error: ${res.status} ${errBody.substring(0, 200)}`)
      }

      const data = await res.json()
      return data.choices?.[0]?.message?.content?.trim() || ""
    } catch (err: any) {
      if (externalSignal?.aborted) throw new DOMException("Aborted", "AbortError")
      if (err.name === "AbortError") {
        if (attempt < retries) {
          await delay(1000 * Math.pow(2, attempt))
          continue
        }
        throw new Error("요청 시간이 초과되었습니다. 네트워크 상태를 확인해주세요.")
      }
      if (attempt >= retries) throw err
      await delay(1000 * Math.pow(2, attempt))
    }
  }

  throw new Error("최대 재시도 횟수를 초과했습니다.")
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function extractJson(raw: string): string {
  const match = raw.match(/```(?:json)?\s*([\s\S]*?)```/)
  return match ? match[1].trim() : raw.trim()
}

// ========================
// 단일 단어 번역 (문맥 강화 + 외부 취소)
// ========================

async function translateWord(
  word: string,
  context?: string,
  signal?: AbortSignal,
): Promise<{ meaning: string; academic_note?: string }> {
  const cacheKey = context ? `${word.toLowerCase()}::${hashContext(context)}` : word.toLowerCase()
  const cached = await getFromCache(cacheKey)
  if (cached) return cached

  if (inFlightRequests.has(cacheKey)) {
    return inFlightRequests.get(cacheKey)!
  }

  const request = (async () => {
    const contextBlock = context
      ? `\n\n해당 단어가 사용된 문맥:\n"${context.substring(0, 500)}"\n\n위 문맥을 반드시 고려하여, 이 문맥에서 가장 적합한 학술적 의미를 판단하세요.`
      : ""

    const prompt = `다음 영어 단어의 한국어 뜻과 학술적 맥락을 분석하세요.
${contextBlock}
단어: "${word}"

중요 규칙:
- 일반적인 사전 뜻이 아닌, 학술 논문 문맥에서의 전문 용어 의미를 우선 제공하세요.
- 예: culture → 배양 (생물학), expression → 발현 (유전학), significant → 유의미한 (통계학)
- 문맥이 제공된 경우, 해당 분야에 맞는 번역을 선택하세요.

응답 형식 (유효한 JSON만, 다른 텍스트 없이):
{"meaning": "한국어 뜻 (간결하게)", "academic_note": "학술적 맥락 설명 (1~2문장)"}`

    try {
      const raw = await callOpenAI(prompt, signal)
      const json = extractJson(raw)
      const parsed = JSON.parse(json)
      const result = {
        meaning: parsed.meaning || `"${word}"의 한국어 뜻`,
        academic_note: parsed.academic_note,
      }
      await setCache(cacheKey, result)
      return result
    } catch (e: any) {
      if (e.name === "AbortError") throw e
      if (e.message.includes("API 키")) throw e
      const fallback = { meaning: `"${word}"의 번역을 가져올 수 없습니다.` }
      return fallback
    } finally {
      inFlightRequests.delete(cacheKey)
    }
  })()

  inFlightRequests.set(cacheKey, request)
  return request
}

function hashContext(ctx: string): string {
  let hash = 0
  const str = ctx.substring(0, 200)
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash + str.charCodeAt(i)) | 0
  }
  return Math.abs(hash).toString(36)
}

// ========================
// 문장/텍스트 번역 (Popup 입력용)
// ========================

async function translateText(
  text: string,
): Promise<{ translation: string; keywords?: Array<{ word: string; meaning: string }> }> {
  const trimmed = text.trim()
  if (!trimmed) throw new Error("텍스트가 비어있습니다.")

  const isSingleWord = /^[a-zA-Z]+$/.test(trimmed) && trimmed.length < 30

  if (isSingleWord) {
    const result = await translateWord(trimmed)
    return {
      translation: result.meaning,
      keywords: [{ word: trimmed, meaning: result.meaning }],
    }
  }

  const prompt = `다음 영문 텍스트를 학술적으로 정확하게 한국어로 번역하고, 핵심 학술 용어를 추출하세요.

텍스트:
"${trimmed.substring(0, 1000)}"

응답 형식 (유효한 JSON만, 다른 텍스트 없이):
{"translation": "전체 한국어 번역", "keywords": [{"word": "핵심영단어", "meaning": "한국어뜻"}]}`

  try {
    const raw = await callOpenAI(prompt)
    const json = extractJson(raw)
    const parsed = JSON.parse(json)
    return {
      translation: parsed.translation || "번역 결과를 가져올 수 없습니다.",
      keywords: parsed.keywords || [],
    }
  } catch (e: any) {
    if (e.message.includes("API 키")) throw e
    return { translation: "번역에 실패했습니다. 다시 시도해주세요." }
  }
}

// ========================
// 배치 번역 (PDF 모드) — 병렬 처리
// ========================

async function translateWordsBatch(
  words: string[],
): Promise<Array<{ word: string; meaning: string; academic_note?: string }>> {
  const apiKey = await getApiKey()
  if (!apiKey) {
    return words.map((w) => ({ word: w, meaning: "API 키가 설정되지 않았습니다." }))
  }

  const cached: Array<{ word: string; meaning: string; academic_note?: string }> = []
  const uncached: string[] = []

  for (const w of words) {
    const key = w.toLowerCase()
    const hit = await getFromCache(key)
    if (hit) {
      cached.push({ word: w, ...hit })
    } else {
      uncached.push(w)
    }
  }

  const batchSize = 10
  const batches: string[][] = []
  for (let i = 0; i < uncached.length; i += batchSize) {
    batches.push(uncached.slice(i, i + batchSize))
  }

  // 2개씩 병렬 처리하여 API 부하와 속도의 균형
  const newResults: Array<{ word: string; meaning: string; academic_note?: string }> = []
  for (let i = 0; i < batches.length; i += 2) {
    const chunk = batches.slice(i, i + 2)
    const chunkResults = await Promise.all(chunk.map((batch) => translateBatchCall(batch)))
    newResults.push(...chunkResults.flat())
  }

  const resultMap = new Map<string, { meaning: string; academic_note?: string }>()
  for (const r of [...cached, ...newResults]) {
    resultMap.set(r.word.toLowerCase(), { meaning: r.meaning, academic_note: r.academic_note })
  }

  return words.map((w) => ({
    word: w,
    meaning: resultMap.get(w.toLowerCase())?.meaning || "번역 실패",
    academic_note: resultMap.get(w.toLowerCase())?.academic_note,
  }))
}

async function translateBatchCall(
  words: string[],
): Promise<Array<{ word: string; meaning: string; academic_note?: string }>> {
  const wordList = words.join(", ")

  const prompt = `아래 영어 단어들의 학술 논문에서의 한국어 뜻을 JSON 배열로 알려주세요.
반드시 학술적/전문적 의미를 우선하세요.

단어: ${wordList}

규칙:
- word 필드는 입력된 단어를 그대로 소문자로 적으세요
- meaning 필드는 간결한 한국어 뜻 (2~5단어)
- academic_note는 학술적 맥락 설명 1문장

JSON 배열만 응답하세요:
[{"word":"영단어","meaning":"한국어뜻","academic_note":"설명"}]`

  try {
    const raw = await callOpenAI(prompt)
    console.log("ScholarFlow BG: batch raw response:", raw.substring(0, 300))
    const json = extractJson(raw)
    const parsed: Array<{ word: string; meaning: string; academic_note?: string }> = JSON.parse(json)

    const results: Array<{ word: string; meaning: string; academic_note?: string }> = []

    for (const item of parsed) {
      if (item.word && item.meaning) {
        await setCache(item.word.toLowerCase(), {
          meaning: item.meaning,
          academic_note: item.academic_note,
        })
        results.push(item)
      }
    }

    // API 응답에 누락된 단어가 있으면 개별 재시도
    const returnedWords = new Set(results.map((r) => r.word.toLowerCase()))
    const missing = words.filter((w) => !returnedWords.has(w.toLowerCase()))

    if (missing.length > 0 && missing.length <= 5) {
      const retries = await Promise.all(
        missing.map(async (w) => {
          try {
            const r = await translateWord(w)
            return { word: w, meaning: r.meaning, academic_note: r.academic_note }
          } catch {
            return { word: w, meaning: "번역 실패" }
          }
        }),
      )
      results.push(...retries)
    }

    return results
  } catch (err) {
    console.error("ScholarFlow BG: batch translate error, falling back to individual:", err)
    // 배치 실패 시 개별 번역으로 fallback
    const results = await Promise.all(
      words.map(async (w) => {
        try {
          const r = await translateWord(w)
          return { word: w, meaning: r.meaning, academic_note: r.academic_note }
        } catch {
          return { word: w, meaning: "번역 실패" }
        }
      }),
    )
    return results
  }
}

chrome.runtime.onInstalled.addListener((details) => {
  chrome.storage.local.set({ settings_hover_enabled: false })
  console.log(`ScholarFlow Lens ${details.reason}! Hover default: OFF`)
})

export {}
