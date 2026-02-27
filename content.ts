import type { PlasmoCSConfig } from "plasmo"

export const config: PlasmoCSConfig = {
  matches: ["https://*/*", "http://*/*"],
  all_frames: false,
}

interface TooltipData {
  word: string
  meaning: string
  academic_note?: string
  position: { x: number; y: number }
}

interface TextInfo {
  text: string
  context: string
  x: number
  y: number
}

// ========================
// Shadow DOM 호스트 관리
// ========================

let shadowHost: HTMLElement | null = null
let shadowRoot: ShadowRoot | null = null
let currentTooltipWord: string | null = null
let hoverTimeout: ReturnType<typeof setTimeout> | null = null
let hoverDelay = 300
let hoverEnabled = false

chrome.storage.local.get(["settings_hover_delay", "settings_hover_enabled"], (res) => {
  if (res.settings_hover_delay) hoverDelay = res.settings_hover_delay
  if (res.settings_hover_enabled === true) hoverEnabled = true
})

chrome.storage.onChanged.addListener((changes) => {
  if (changes.settings_hover_delay?.newValue) {
    hoverDelay = changes.settings_hover_delay.newValue
  }
  if (changes.settings_hover_enabled != null) {
    hoverEnabled = changes.settings_hover_enabled.newValue !== false
    if (!hoverEnabled) removeTooltip()
  }
})

function ensureShadowHost(): ShadowRoot {
  if (shadowRoot) return shadowRoot

  shadowHost = document.createElement("scholarflow-tooltip-host")
  shadowHost.style.cssText = "position:fixed;top:0;left:0;z-index:2147483647;pointer-events:none;"
  shadowRoot = shadowHost.attachShadow({ mode: "open" })

  const style = document.createElement("style")
  style.textContent = getShadowStyles()
  shadowRoot.appendChild(style)

  document.documentElement.appendChild(shadowHost)
  return shadowRoot
}

function getShadowStyles(): string {
  return `
    :host { all: initial; }

    .sf-tooltip {
      position: fixed;
      pointer-events: auto;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      animation: sf-fade-in 0.2s ease-out;
    }

    .sf-card {
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      color: #fff;
      padding: 16px;
      border-radius: 12px;
      box-shadow: 0 10px 40px rgba(0, 0, 0, 0.35);
      min-width: 260px;
      max-width: 400px;
      font-size: 14px;
      line-height: 1.5;
    }

    .sf-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 12px;
      padding-bottom: 8px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.2);
    }

    .sf-word {
      font-size: 18px;
      font-weight: 700;
      letter-spacing: -0.01em;
    }

    .sf-close {
      all: unset;
      width: 24px;
      height: 24px;
      display: flex;
      align-items: center;
      justify-content: center;
      background: rgba(255, 255, 255, 0.15);
      border-radius: 50%;
      cursor: pointer;
      font-size: 16px;
      transition: background 0.15s;
    }
    .sf-close:hover { background: rgba(255, 255, 255, 0.3); }

    .sf-meaning {
      font-size: 16px;
      font-weight: 500;
      line-height: 1.5;
    }

    .sf-note {
      font-size: 13px;
      padding: 8px 10px;
      background: rgba(255, 255, 255, 0.1);
      border-radius: 8px;
      margin-top: 10px;
      line-height: 1.5;
    }

    /* Skeleton Loading */
    .sf-skeleton-line {
      height: 14px;
      border-radius: 6px;
      background: rgba(255, 255, 255, 0.15);
      animation: sf-skeleton 1.5s ease-in-out infinite;
    }
    .sf-skeleton-line + .sf-skeleton-line { margin-top: 8px; }
    .sf-skeleton-short { width: 60%; }
    .sf-skeleton-long  { width: 90%; }
    .sf-skeleton-med   { width: 75%; }

    .sf-loading-label {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-top: 12px;
      font-size: 12px;
      opacity: 0.7;
    }

    .sf-spinner {
      width: 14px;
      height: 14px;
      border: 2px solid rgba(255, 255, 255, 0.3);
      border-top-color: #fff;
      border-radius: 50%;
      animation: sf-spin 0.8s linear infinite;
    }

    @keyframes sf-spin { to { transform: rotate(360deg); } }
    @keyframes sf-skeleton {
      0%, 100% { opacity: 0.3; }
      50%      { opacity: 0.7; }
    }
    @keyframes sf-fade-in {
      from { opacity: 0; transform: translateY(6px); }
      to   { opacity: 1; transform: translateY(0); }
    }
  `
}

// ========================
// 툴팁 UI (Shadow DOM 내부)
// ========================

function escapeHtml(text: string): string {
  const div = document.createElement("div")
  div.textContent = text
  return div.innerHTML
}

function removeTooltip() {
  if (!shadowRoot) return
  const existing = shadowRoot.querySelector(".sf-tooltip")
  if (existing) existing.remove()
  currentTooltipWord = null
  document.removeEventListener("click", handleOutsideClick, true)
  document.removeEventListener("keydown", handleEscKey)
}

function handleOutsideClick(event: MouseEvent) {
  if (!shadowRoot) return
  const tooltip = shadowRoot.querySelector(".sf-tooltip")
  if (!tooltip) return

  const path = event.composedPath()
  if (!path.includes(tooltip)) {
    removeTooltip()
  }
}

function handleEscKey(event: KeyboardEvent) {
  if (event.key === "Escape") removeTooltip()
}

function showTooltip(data: TooltipData) {
  const root = ensureShadowHost()
  removeTooltip()

  const isLoading = data.meaning === "loading"

  const wrapper = document.createElement("div")
  wrapper.className = "sf-tooltip"

  const loadingHtml = `
    <div class="sf-skeleton-line sf-skeleton-long"></div>
    <div class="sf-skeleton-line sf-skeleton-short"></div>
    <div class="sf-skeleton-line sf-skeleton-med"></div>
    <div class="sf-loading-label">
      <div class="sf-spinner"></div>
      <span>AI 분석 중...</span>
    </div>
  `

  const resultHtml = `
    <div class="sf-meaning">${escapeHtml(data.meaning)}</div>
    ${data.academic_note ? `<div class="sf-note">💡 ${escapeHtml(data.academic_note)}</div>` : ""}
  `

  wrapper.innerHTML = `
    <div class="sf-card">
      <div class="sf-header">
        <span class="sf-word">${escapeHtml(data.word)}</span>
        <button class="sf-close" aria-label="닫기">×</button>
      </div>
      ${isLoading ? loadingHtml : resultHtml}
    </div>
  `

  root.appendChild(wrapper)

  wrapper.querySelector(".sf-close")?.addEventListener("click", (e) => {
    e.stopPropagation()
    removeTooltip()
  })

  requestAnimationFrame(() => positionTooltip(wrapper, data.position))
  setTimeout(() => document.addEventListener("click", handleOutsideClick, true), 100)
  document.addEventListener("keydown", handleEscKey)
}

function positionTooltip(el: HTMLElement, pos: { x: number; y: number }) {
  const card = el.firstElementChild as HTMLElement
  if (!card) return
  const r = card.getBoundingClientRect()
  const vw = window.innerWidth
  const vh = window.innerHeight

  let top = pos.y - r.height - 12
  let left = pos.x - r.width / 2
  if (top < 10) top = pos.y + 25
  if (left + r.width > vw - 10) left = vw - r.width - 10
  if (left < 10) left = 10
  if (top > vh - 10) top = vh - r.height - 10

  el.style.top = `${top}px`
  el.style.left = `${left}px`
}

// ========================
// 문맥 캡처 (앞뒤 2~3문장)
// ========================

function extractSurroundingContext(textNode: Text, wordOffset: number): string {
  const fullText = collectSiblingText(textNode)
  if (!fullText) return ""

  const sentenceEnders = /(?<![A-Z][a-z]|e\.g|i\.e|Dr|Mr|Ms|vs|etc|al)\.\s|[?!]\s/g
  const sentences: string[] = []
  let lastIdx = 0

  let match: RegExpExecArray | null
  while ((match = sentenceEnders.exec(fullText)) !== null) {
    sentences.push(fullText.substring(lastIdx, match.index + match[0].length).trim())
    lastIdx = match.index + match[0].length
  }
  if (lastIdx < fullText.length) {
    sentences.push(fullText.substring(lastIdx).trim())
  }

  if (sentences.length === 0) return fullText.substring(0, 500)

  const textBefore = textNode.textContent?.substring(0, wordOffset) || ""
  let charCount = 0
  let targetSentenceIdx = 0

  for (let i = 0; i < sentences.length; i++) {
    charCount += sentences[i].length
    if (charCount >= textBefore.length) {
      targetSentenceIdx = i
      break
    }
  }

  const startIdx = Math.max(0, targetSentenceIdx - 2)
  const endIdx = Math.min(sentences.length - 1, targetSentenceIdx + 2)

  return sentences.slice(startIdx, endIdx + 1).join(" ").substring(0, 500)
}

function collectSiblingText(node: Text): string {
  const parent = node.parentElement
  if (!parent) return node.textContent || ""

  const block = findBlockParent(parent)
  return (block || parent).textContent?.trim() || ""
}

function findBlockParent(el: Element): Element | null {
  const blockTags = new Set([
    "P", "DIV", "SECTION", "ARTICLE", "LI", "TD", "TH",
    "BLOCKQUOTE", "FIGCAPTION", "H1", "H2", "H3", "H4", "H5", "H6",
  ])
  let current: Element | null = el
  while (current && current !== document.body) {
    if (blockTags.has(current.tagName)) return current
    current = current.parentElement
  }
  return null
}

// ========================
// 텍스트 감지
// ========================

function extractWordFromTextNode(textNode: Text, offset: number): TextInfo | null {
  const text = textNode.textContent || ""
  let start = offset
  let end = offset
  while (start > 0 && /[a-zA-Z]/.test(text[start - 1])) start--
  while (end < text.length && /[a-zA-Z]/.test(text[end])) end++
  const word = text.substring(start, end).trim()
  if (word.length < 2 || !/^[a-zA-Z]+$/.test(word)) return null

  try {
    const range = document.createRange()
    range.setStart(textNode, start)
    range.setEnd(textNode, end)
    const rect = range.getBoundingClientRect()
    const context = extractSurroundingContext(textNode, start)
    return { text: word, context, x: rect.left + rect.width / 2, y: rect.top }
  } catch {
    return null
  }
}

function findWordAtPoint(x: number, y: number): TextInfo | null {
  const range = document.caretRangeFromPoint(x, y)
  if (range && range.startContainer.nodeType === Node.TEXT_NODE) {
    return extractWordFromTextNode(range.startContainer as Text, range.startOffset)
  }
  return null
}

// ========================
// Background 통신
// ========================

function isExtensionContextValid(): boolean {
  try {
    return !!chrome.runtime?.id
  } catch {
    return false
  }
}

function requestTranslation(
  word: string,
  context: string,
): Promise<{ meaning: string; academic_note?: string }> {
  return new Promise((resolve) => {
    if (!isExtensionContextValid()) {
      resolve({ meaning: "확장 프로그램이 업데이트되었습니다. 페이지를 새로고침해주세요." })
      return
    }

    try {
      chrome.runtime.sendMessage({ type: "TRANSLATE_WORD", word, context }, (response) => {
        if (chrome.runtime.lastError) {
          const msg = chrome.runtime.lastError.message || ""
          if (msg.includes("invalidated")) {
            resolve({ meaning: "확장 프로그램이 업데이트되었습니다. 페이지를 새로고침해주세요." })
          } else {
            resolve({ meaning: `연결 오류: ${msg}` })
          }
          return
        }
        if (response?.success) {
          resolve({ meaning: response.meaning, academic_note: response.academic_note })
        } else {
          resolve({ meaning: response?.error || `"${word}"의 번역을 가져올 수 없습니다.` })
        }
      })
    } catch {
      resolve({ meaning: "확장 프로그램이 업데이트되었습니다. 페이지를 새로고침해주세요." })
    }
  })
}

// ========================
// 이벤트 핸들러
// ========================

let requestGeneration = 0

function processWord(info: TextInfo) {
  if (currentTooltipWord === info.text) return
  currentTooltipWord = info.text
  const thisGen = ++requestGeneration

  showTooltip({ word: info.text, meaning: "loading", position: { x: info.x, y: info.y } })

  requestTranslation(info.text, info.context).then((t) => {
    if (thisGen !== requestGeneration) return
    showTooltip({
      word: info.text,
      meaning: t.meaning,
      academic_note: t.academic_note,
      position: { x: info.x, y: info.y },
    })
  })
}

const onMouseOver = (e: MouseEvent) => {
  if (!hoverEnabled) return
  if (hoverTimeout) clearTimeout(hoverTimeout)
  hoverTimeout = setTimeout(() => {
    const el = document.elementFromPoint(e.clientX, e.clientY)
    if (!el) return
    if (shadowHost?.contains(el) || el.tagName === "SCHOLARFLOW-TOOLTIP-HOST") return
    const info = findWordAtPoint(e.clientX, e.clientY)
    if (info) processWord(info)
  }, hoverDelay)
}

const onMouseOut = () => {
  if (hoverTimeout) clearTimeout(hoverTimeout)
}

const onScroll = () => {
  removeTooltip()
}

// ========================
// 초기화
// ========================

console.log("🟢 ScholarFlow Lens loaded")

document.addEventListener("mouseover", onMouseOver)
document.addEventListener("mouseout", onMouseOut)
window.addEventListener("scroll", onScroll, true)

window.addEventListener("beforeunload", () => {
  if (hoverTimeout) clearTimeout(hoverTimeout)
  document.removeEventListener("mouseover", onMouseOver)
  document.removeEventListener("mouseout", onMouseOut)
  window.removeEventListener("scroll", onScroll, true)
  removeTooltip()
})
