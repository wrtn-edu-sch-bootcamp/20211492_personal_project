import { useState, useEffect } from "react"
import "./style.css"

function IndexOptions() {
  const [apiKey, setApiKey] = useState("")
  const [hoverDelay, setHoverDelay] = useState(300)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    chrome.storage.local.get(["settings_api_key", "settings_hover_delay"], (res) => {
      if (res.settings_api_key) setApiKey(res.settings_api_key)
      if (res.settings_hover_delay) setHoverDelay(res.settings_hover_delay)
    })
  }, [])

  const handleSave = () => {
    chrome.storage.local.set(
      {
        settings_api_key: apiKey.trim(),
        settings_hover_delay: hoverDelay,
      },
      () => {
        setSaved(true)
        setTimeout(() => setSaved(false), 2000)
      },
    )
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-start justify-center pt-16">
      <div className="w-full max-w-lg bg-white rounded-2xl shadow-lg p-8">
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-gray-800">📚 ScholarFlow Lens 설정</h1>
          <p className="text-sm text-gray-500 mt-1">확장 프로그램의 동작을 설정합니다.</p>
        </div>

        {/* API 키 설정 */}
        <div className="mb-6">
          <label className="block text-sm font-semibold text-gray-700 mb-2">
            OpenAI API 키
          </label>
          <input
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="sk-... 형식의 OpenAI API 키를 입력하세요"
            className="w-full px-4 py-3 border border-gray-200 rounded-lg text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all"
          />
          <p className="text-xs text-gray-400 mt-2">
            <a
              href="https://platform.openai.com/api-keys"
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary hover:underline"
            >
              OpenAI Platform
            </a>
            에서 API 키를 발급받을 수 있습니다.
            {!apiKey && (
              <span className="text-amber-500 ml-1">
                키가 없으면 .env 파일의 키가 사용됩니다.
              </span>
            )}
          </p>
        </div>

        {/* 호버 딜레이 */}
        <div className="mb-8">
          <label className="block text-sm font-semibold text-gray-700 mb-2">
            호버 감지 딜레이
          </label>
          <div className="flex items-center gap-4">
            <input
              type="range"
              min={100}
              max={1000}
              step={50}
              value={hoverDelay}
              onChange={(e) => setHoverDelay(Number(e.target.value))}
              className="flex-1 accent-primary"
            />
            <span className="text-sm font-mono text-gray-600 w-16 text-right">{hoverDelay}ms</span>
          </div>
          <p className="text-xs text-gray-400 mt-1">
            마우스를 단어 위에 올렸을 때 번역이 시작되기까지의 대기 시간입니다. (기본: 300ms)
          </p>
        </div>

        {/* 저장 버튼 */}
        <button
          onClick={handleSave}
          className="w-full py-3 bg-gradient-to-br from-primary to-primary-dark text-white rounded-lg text-sm font-semibold hover:opacity-90 transition-opacity"
        >
          {saved ? "✅ 저장되었습니다!" : "설정 저장"}
        </button>
      </div>
    </div>
  )
}

export default IndexOptions
