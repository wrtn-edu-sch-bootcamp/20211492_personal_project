import { useState, useCallback, useRef, useEffect } from "react"
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs"
import "./style.css"

interface WordResult {
  word: string
  meaning: string
  academic_note?: string
}

interface TranslateResult {
  translation: string
  keywords?: Array<{ word: string; meaning: string }>
}

type ViewState = "home" | "loading" | "results" | "translate" | "translate-loading"

function IndexPopup() {
  const [view, setView] = useState<ViewState>("home")
  const [fileName, setFileName] = useState("")
  const [words, setWords] = useState<WordResult[]>([])
  const [searchQuery, setSearchQuery] = useState("")
  const [inputText, setInputText] = useState("")
  const [translateResult, setTranslateResult] = useState<TranslateResult | null>(null)
  const [translateError, setTranslateError] = useState("")
  const [pdfError, setPdfError] = useState("")
  const [history, setHistory] = useState<Array<{ text: string; result: TranslateResult }>>([])
  const [hoverEnabled, setHoverEnabled] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    chrome.storage.local.get(["search_history", "settings_hover_enabled"], (res) => {
      if (res.search_history) setHistory(res.search_history)
      if (res.settings_hover_enabled === true) setHoverEnabled(true)
    })
  }, [])

  const toggleHover = () => {
    const next = !hoverEnabled
    setHoverEnabled(next)
    chrome.storage.local.set({ settings_hover_enabled: next })
  }

  const saveHistory = (text: string, result: TranslateResult) => {
    const newHistory = [{ text, result }, ...history.filter((h) => h.text !== text)].slice(0, 3)
    setHistory(newHistory)
    chrome.storage.local.set({ search_history: newHistory })
  }

  const removeHistoryItem = (text: string) => {
    const newHistory = history.filter((h) => h.text !== text)
    setHistory(newHistory)
    chrome.storage.local.set({ search_history: newHistory })
  }

  const handleTranslate = useCallback(() => {
    const text = inputText.trim()
    if (!text) return

    setView("translate-loading")
    setTranslateError("")
    setTranslateResult(null)

    chrome.runtime.sendMessage({ type: "TRANSLATE_TEXT", text }, (response) => {
      if (response?.success) {
        const result: TranslateResult = {
          translation: response.translation,
          keywords: response.keywords,
        }
        setTranslateResult(result)
        saveHistory(text, result)
        setView("translate")
      } else {
        setTranslateError(response?.error || "번역에 실패했습니다.")
        setView("translate")
      }
    })
  }, [inputText, history])

  const handleFile = useCallback((file: File) => {
    if (!file.name.toLowerCase().endsWith(".pdf")) return
    setFileName(file.name)
    setView("loading")
    setPdfError("")

    const reader = new FileReader()
    reader.onload = async () => {
      try {
        const data = new Uint8Array(reader.result as ArrayBuffer)

        pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL("pdf.worker.min.mjs")

        const pdf = await pdfjsLib.getDocument({ data }).promise
        const allText: string[] = []

        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i)
          const content = await page.getTextContent()
          for (const item of content.items) {
            if ((item as any).str) {
              allText.push((item as any).str)
            }
          }
        }

        const fullText = allText.join(" ")
        console.log("ScholarFlow PDF: extracted text length:", fullText.length, "preview:", fullText.substring(0, 200))

        const extractedWords = extractAcademicWords(fullText)
        console.log("ScholarFlow PDF: extracted words:", extractedWords)

        if (extractedWords.length === 0) {
          setPdfError("PDF에서 학술 용어를 추출할 수 없습니다.")
          setWords([])
          setView("results")
          return
        }

        chrome.runtime.sendMessage(
          { type: "TRANSLATE_WORDS_BATCH", words: extractedWords },
          (translateResponse) => {
            if (translateResponse?.success && translateResponse.results) {
              setWords(translateResponse.results)
            } else {
              setWords(
                extractedWords.map((w: string) => ({ word: w, meaning: "번역 실패" })),
              )
            }
            setView("results")
          },
        )
      } catch (err: any) {
        console.error("PDF parsing error:", err)
        setPdfError(`PDF 파싱 오류: ${err.message || "알 수 없는 오류"}`)
        setWords([])
        setView("results")
      }
    }
    reader.readAsArrayBuffer(file)
  }, [])

  const onFileSelect = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0]
      if (file) handleFile(file)
    },
    [handleFile],
  )

  const filteredWords = searchQuery
    ? words.filter(
        (w) =>
          w.word.toLowerCase().includes(searchQuery.toLowerCase()) ||
          w.meaning.includes(searchQuery),
      )
    : words

  const resetToHome = () => {
    setView("home")
    setFileName("")
    setWords([])
    setSearchQuery("")
    setInputText("")
    setTranslateResult(null)
    setTranslateError("")
    setPdfError("")
    if (fileInputRef.current) fileInputRef.current.value = ""
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault()
      handleTranslate()
    }
  }

  const loadFromHistory = (item: { text: string; result: TranslateResult }) => {
    setInputText(item.text)
    setTranslateResult(item.result)
    setView("translate")
  }

  return (
    <div className="w-[380px] min-h-[480px] font-sans bg-gray-50 flex flex-col">
      {/* 헤더 */}
      <div className="bg-gradient-to-br from-primary to-primary-dark text-white px-5 py-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-lg font-bold">📚 ScholarFlow Lens</div>
            <div className="text-xs opacity-80 mt-0.5">영문 학술 자료 AI 해석 도구</div>
          </div>
          {view !== "home" && (
            <button
              onClick={resetToHome}
              className="bg-white/20 border-none text-white px-3 py-1.5 rounded-md cursor-pointer text-xs hover:bg-white/30 transition-colors"
            >
              홈으로
            </button>
          )}
        </div>
      </div>

      {/* 홈 화면 */}
      {view === "home" && (
        <div className="flex-1 flex flex-col p-5 gap-4">
          {/* 텍스트 입력 번역 */}
          <div className="bg-white rounded-xl p-4 shadow-sm">
            <div className="text-sm font-semibold text-gray-800 mb-2">🔍 텍스트 해석</div>
            <div className="text-[13px] text-gray-500 leading-relaxed mb-3">
              단어나 문장을 입력하거나 붙여넣으면 학술적 맥락에 맞게 해석합니다.
            </div>
            <textarea
              ref={textareaRef}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="영문 단어 또는 문장을 입력하세요..."
              className="w-full px-3 py-2.5 border border-gray-200 rounded-lg text-[13px] outline-none resize-none focus:border-primary focus:ring-1 focus:ring-primary/30 transition-colors"
              rows={3}
            />
            <button
              onClick={handleTranslate}
              disabled={!inputText.trim()}
              className="w-full mt-2 py-2.5 bg-gradient-to-br from-primary to-primary-dark text-white rounded-lg text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed"
            >
              해석하기
            </button>
          </div>

          {/* 최근 검색 히스토리 */}
          {history.length > 0 && (
            <div className="bg-white rounded-xl p-4 shadow-sm">
              <div className="text-sm font-semibold text-gray-800 mb-2">🕐 최근 검색</div>
              <div className="flex flex-col gap-1.5">
                {history.slice(0, 3).map((item, i) => (
                  <div
                    key={i}
                    className="flex items-center gap-1 bg-gray-50 rounded-md hover:bg-gray-100 transition-colors"
                  >
                    <button
                      onClick={() => loadFromHistory(item)}
                      className="flex-1 text-left px-2.5 py-1.5 text-[12px] text-gray-600 truncate"
                    >
                      {item.text.length > 40 ? item.text.substring(0, 40) + "..." : item.text}
                    </button>
                    <button
                      onClick={(e) => { e.stopPropagation(); removeHistoryItem(item.text) }}
                      className="shrink-0 w-6 h-6 flex items-center justify-center text-gray-400 hover:text-red-500 transition-colors"
                      aria-label="삭제"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 웹 기능 안내 + 토글 */}
          <div className="bg-white rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <div className="text-sm font-semibold text-gray-800">🌐 웹페이지 모드</div>
              <button
                onClick={toggleHover}
                className={`relative w-11 h-6 rounded-full transition-colors duration-200 ${
                  hoverEnabled ? "bg-primary" : "bg-gray-300"
                }`}
                aria-label="웹페이지 모드 토글"
              >
                <span
                  className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform duration-200 ${
                    hoverEnabled ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>
            <div className="text-[13px] text-gray-500 leading-relaxed">
              웹페이지의 영문 단어 위에 마우스를 올리면 자동으로 뜻이 표시됩니다.
            </div>
            <div
              className={`mt-2 px-2.5 py-1.5 rounded-md text-xs ${
                hoverEnabled
                  ? "bg-green-50 text-green-700"
                  : "bg-gray-100 text-gray-500"
              }`}
            >
              {hoverEnabled ? "✅ 활성화됨" : "⏸️ 비활성화됨"}
            </div>
          </div>

          {/* PDF 업로드 */}
          <div className="bg-white rounded-xl p-4 shadow-sm">
            <div className="text-sm font-semibold text-gray-800 mb-2">📄 PDF 모드</div>
            <div className="text-[13px] text-gray-500 leading-relaxed mb-3">
              로컬 PDF 파일을 업로드하면 학술 용어를 추출하고 해석해 드립니다.
            </div>
            <label className="flex items-center justify-center gap-2 py-3.5 bg-gradient-to-br from-primary to-primary-dark text-white rounded-[10px] cursor-pointer text-sm font-semibold hover:opacity-90 transition-opacity">
              📂 PDF 파일 선택
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,application/pdf"
                onChange={onFileSelect}
                className="hidden"
              />
            </label>
          </div>

          {/* 버전 */}
          <div className="text-center text-[11px] text-gray-400 mt-auto">Version 0.1.0</div>
        </div>
      )}

      {/* 번역 로딩 */}
      {view === "translate-loading" && (
        <div className="flex-1 flex flex-col items-center justify-center p-10 gap-4">
          <div className="w-10 h-10 border-[3px] border-gray-200 border-t-primary rounded-full animate-spin-fast" />
          <div className="text-sm text-gray-600">AI 분석 중...</div>
          <div className="text-xs text-gray-400 text-center px-4 truncate max-w-full">
            {inputText.length > 60 ? inputText.substring(0, 60) + "..." : inputText}
          </div>
        </div>
      )}

      {/* 번역 결과 */}
      {view === "translate" && (
        <div className="flex-1 flex flex-col">
          {/* 입력 영역 */}
          <div className="px-4 py-3 border-b border-gray-100 bg-white">
            <textarea
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="영문 단어 또는 문장을 입력하세요..."
              className="w-full px-3 py-2 border border-gray-200 rounded-lg text-[13px] outline-none resize-none focus:border-primary focus:ring-1 focus:ring-primary/30 transition-colors"
              rows={2}
            />
            <button
              onClick={handleTranslate}
              disabled={!inputText.trim()}
              className="w-full mt-2 py-2 bg-gradient-to-br from-primary to-primary-dark text-white rounded-lg text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed"
            >
              다시 해석하기
            </button>
          </div>

          {/* 결과 영역 */}
          <div className="flex-1 overflow-y-auto px-4 py-3">
            {translateError ? (
              <div className="bg-red-50 rounded-lg p-4 text-center">
                <div className="text-red-500 text-sm mb-2">⚠️ {translateError}</div>
                <button
                  onClick={handleTranslate}
                  className="text-xs text-primary hover:underline"
                >
                  다시 시도
                </button>
              </div>
            ) : translateResult ? (
              <div className="animate-fade-in">
                <div className="bg-white rounded-xl p-4 shadow-sm mb-3">
                  <div className="text-xs font-medium text-gray-400 mb-2">번역 결과</div>
                  <div className="text-[15px] text-gray-800 leading-relaxed">
                    {translateResult.translation}
                  </div>
                </div>

                {translateResult.keywords && translateResult.keywords.length > 0 && (
                  <div className="bg-white rounded-xl p-4 shadow-sm">
                    <div className="text-xs font-medium text-gray-400 mb-3">핵심 학술 용어</div>
                    <div className="flex flex-col gap-2">
                      {translateResult.keywords.map((kw, i) => (
                        <div
                          key={`${kw.word}-${i}`}
                          className="flex justify-between items-baseline px-2 py-1.5 bg-gray-50 rounded-md"
                        >
                          <span className="text-[13px] font-semibold text-gray-700">
                            {kw.word}
                          </span>
                          <span className="text-[13px] text-primary font-medium">{kw.meaning}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* PDF 로딩 */}
      {view === "loading" && (
        <div className="flex-1 flex flex-col items-center justify-center p-10 gap-4">
          <div className="w-10 h-10 border-[3px] border-gray-200 border-t-primary rounded-full animate-spin-fast" />
          <div className="text-sm text-gray-600">PDF 분석 중...</div>
          <div className="text-xs text-gray-400">{fileName}</div>
        </div>
      )}

      {/* PDF 결과 */}
      {view === "results" && (
        <div className="flex-1 flex flex-col">
          <div className="px-4 py-3 border-b border-gray-100 bg-white">
            <div className="text-xs text-gray-400 mb-2">
              📄 {fileName} — {words.length}개 단어 발견
            </div>
            {words.length > 0 && (
              <input
                type="text"
                placeholder="단어 검색..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full px-3 py-2 border border-gray-200 rounded-lg text-[13px] outline-none focus:border-primary focus:ring-1 focus:ring-primary/30 transition-colors"
              />
            )}
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-2">
            {pdfError ? (
              <div className="text-center py-10">
                <div className="text-amber-500 text-sm mb-2">⚠️ {pdfError}</div>
                <button onClick={resetToHome} className="text-xs text-primary hover:underline">
                  다시 시도
                </button>
              </div>
            ) : filteredWords.length === 0 ? (
              <div className="text-center py-10 text-gray-400 text-[13px]">
                {searchQuery ? "검색 결과가 없습니다" : "추출된 단어가 없습니다"}
              </div>
            ) : (
              filteredWords.map((w, i) => (
                <div
                  key={`${w.word}-${i}`}
                  className="bg-white rounded-[10px] p-3 mb-2 shadow-sm animate-fade-in"
                >
                  <div className="flex justify-between items-baseline">
                    <span className="text-[15px] font-semibold text-gray-800">{w.word}</span>
                    <span className="text-sm text-primary font-medium">{w.meaning}</span>
                  </div>
                  {w.academic_note && (
                    <div className="mt-1.5 text-xs text-gray-500 leading-relaxed px-2 py-1.5 bg-gray-50 rounded-md">
                      💡 {w.academic_note}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}

// ========================
// PDF 학술 단어 추출 (난이도 기반)
// ========================

const COMMON_WORDS = new Set([
  "the", "and", "for", "are", "but", "not", "you", "all", "can", "had",
  "her", "was", "one", "our", "out", "has", "have", "been", "from",
  "that", "this", "with", "they", "will", "each", "make", "like",
  "than", "them", "then", "into", "some", "could", "other", "about",
  "which", "their", "would", "there", "these", "more", "also",
  "were", "what", "when", "who", "how", "its", "may", "such", "use",
  "used", "using", "between", "through", "after", "before", "during",
  "while", "where", "both", "most", "only", "over", "very", "does",
  "been", "being", "because", "however", "therefore", "although",
  "include", "including", "based", "well", "yet", "just", "even",
  "result", "results", "study", "studies", "research", "paper",
  "table", "figure", "journal", "article", "available", "online",
  "published", "press", "number", "many", "much", "often", "still",
  "take", "took", "taken", "give", "gave", "given", "come", "came",
  "said", "says", "tell", "told", "show", "shown", "find", "found",
  "know", "knew", "known", "think", "thought", "work", "need", "help",
  "part", "place", "case", "point", "time", "year", "years", "people",
  "first", "last", "long", "great", "good", "same", "able", "every",
  "made", "upon", "must", "next", "keep", "kept", "down", "turn",
  "high", "begin", "began", "area", "form", "small", "large", "open",
  "kind", "left", "main", "line", "real", "mean", "full", "away",
  "above", "below", "under", "until", "along", "among", "within",
  "without", "toward", "towards", "since", "those", "shall", "might",
  "though", "already", "another", "around", "always", "never",
  "should", "either", "neither", "become", "became", "seems",
  "rather", "quite", "later", "early", "often", "sometimes",
  "together", "different", "important", "possible", "particular",
  "general", "several", "present", "certain", "example", "provide",
  "consider", "considered", "noted", "note", "notes", "issue",
  "issues", "order", "process", "level", "system", "report",
  "reported", "related", "suggest", "suggested", "approach",
  "follows", "follow", "following", "present", "presented",
  "according", "regard", "regarding", "information", "data",
  "method", "methods", "model", "group", "groups", "total",
  "type", "types", "tool", "tools", "test", "class", "text",
  // 논문 구조/인용 관련
  "http", "https", "doi", "vol", "page", "pages", "chapter",
  "abstract", "introduction", "conclusion", "reference", "references",
  "section", "author", "authors", "university", "department",
  "korea", "korean", "english", "language", "education",
])

const ACADEMIC_INDICATORS = new Set([
  "tion", "sion", "ment", "ness", "ance", "ence", "ity", "ism",
  "ist", "ous", "ive", "ial", "ual", "ary", "ory", "ible", "able",
  "ical", "ious", "eous", "ular", "ular",
])

function getAcademicScore(word: string, freq: number, totalWords: number): number {
  let score = 0

  // 길이 점수: 긴 단어일수록 학술적일 가능성 높음
  if (word.length >= 10) score += 4
  else if (word.length >= 8) score += 3
  else if (word.length >= 6) score += 2
  else if (word.length >= 5) score += 1

  // 학술 접미사 점수
  for (const suffix of ACADEMIC_INDICATORS) {
    if (word.endsWith(suffix)) {
      score += 3
      break
    }
  }

  // 라틴/그리스 접두사 점수
  const academicPrefixes = [
    "meta", "inter", "intra", "trans", "multi", "pre", "post",
    "auto", "semi", "anti", "over", "under", "super", "sub",
    "dis", "mis", "re", "un", "non", "co", "de", "ex",
  ]
  for (const prefix of academicPrefixes) {
    if (word.startsWith(prefix) && word.length > prefix.length + 3) {
      score += 2
      break
    }
  }

  // 희소성 점수: 문서에서 드물게 나타나는 단어일수록 전문 용어일 가능성
  const freqRatio = freq / totalWords
  if (freqRatio < 0.001) score += 3
  else if (freqRatio < 0.003) score += 2
  else if (freqRatio < 0.01) score += 1

  // 빈도가 너무 낮은건 오타일 수 있음 (1회만 등장)
  if (freq === 1) score -= 1

  return score
}

function extractAcademicWords(fullText: string): string[] {
  const wordMatches = fullText.match(/[a-zA-Z]{4,}/g) || []
  const totalWords = wordMatches.length
  const freq = new Map<string, number>()

  for (const w of wordMatches) {
    const lower = w.toLowerCase()
    freq.set(lower, (freq.get(lower) || 0) + 1)
  }

  return [...freq.entries()]
    .filter(([w]) => !COMMON_WORDS.has(w))
    .filter(([w]) => w.length >= 4)
    .filter(([, count]) => count >= 1)
    .map(([w, count]) => ({
      word: w,
      score: getAcademicScore(w, count, totalWords),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 50)
    .map((e) => e.word)
}

export default IndexPopup
