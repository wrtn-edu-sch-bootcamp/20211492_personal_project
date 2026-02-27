# 📝 Project: ScholarFlow Lens (Chrome Extension)

사용자가 브라우저에서 영문 학술 자료를 읽을 때, 마우스 호버(Hover)나 드래그(Drag)를 통해 **문맥에 최적화된 AI 해석**을 제공하는 크롬 확장 프로그램입니다.

---

## 1. 프로젝트 개요
* **목적**: 전문 학술 용어의 문맥적 의미 파악 및 독해 흐름 유지.
* **형태**: Chrome Extension (Manifest V3)
* **핵심 기능**: 마우스 호버 시 단어/문장 자동 인식 및 AI 문맥 번역 툴팁 노출.

---

## 2. 기술 스택 (Tech Stack)
* **Framework**: [Plasmo](https://www.plasmo.com/) (React 기반 Extension 프레임워크)
* **Language**: TypeScript
* **Styling**: Tailwind CSS
* **UI Components**: Shadow DOM 기반 커스텀 툴팁
* **AI Engine**: OpenAI API (gpt-4o-mini)

---

## 3. 핵심 요구 기능 (Core Requirements)

### 3.1. 스마트 텍스트 캡처 (Text Detection)
* **Hover Interaction**: 
    * 영단어 위에 커서가 `300ms` 이상 머물 시 해당 단어 인식.
    * `Range.getClientRects()`를 활용하여 단어의 화면 좌표(`x, y`) 추출.
* **Drag Interaction**: 
    * 문장/구절 드래그 시 `window.getSelection()`을 통해 텍스트 및 영역 확보.
* **Context Capture**: 
    * 선택된 단어의 **앞뒤 2~3개 문장**을 함께 수집하여 AI 분석용 데이터로 활용.

### 3.2. 문맥 인지형 AI 해석 (AI Interpreter)
* **Contextual Analysis**: 
    * 단순 사전적 의미가 아닌, 논문의 주제와 문맥을 분석하여 최적의 학계 용어로 번역.
    * 예: 'Culture' (문화 -> 배양), 'Expression' (표현 -> 발현) 등 학술적 변환.
* **Response Structure**:
    * `meaning`: 현재 문맥에 가장 적합한 핵심 의미.
    * `academic_note`: 전문 용어일 경우 추가적인 학술적 설명.

### 3.3. Shadow DOM 기반 툴팁 UI
* **Style Isolation**: 웹사이트 기존 CSS와 충돌 방지를 위해 `Shadow DOM` 사용.
* **UX/UI**:
    * 선택 텍스트 상단/하단에 플로팅 툴팁 노출.
    * AI 응답 대기 시 Skeleton Loading 효과.
    * 배경 클릭 또는 ESC 키 입력 시 툴팁 제거.

---

## 4. 시스템 아키텍처 (Architecture)



1.  **Content Script**: DOM 감시 및 텍스트/좌표 추출.
2.  **Background Worker**: OpenAI API (gpt-4o-mini) 호출 및 결과 반환.
3.  **UI Injector**: Shadow DOM 내 툴팁 렌더링.

---

## 5. 현재 구현 현황 (Current Status)

| 구분 | 상태 | 설명 |
|------|------|------|
| Plasmo 환경 세팅 | ✅ 완료 | Manifest V3, TypeScript, React, Tailwind CSS |
| Content Script 호버 감지 | ✅ 완료 | 설정 가능한 딜레이, `caretRangeFromPoint` 활용 |
| Shadow DOM 기반 툴팁 | ✅ 완료 | CSS 격리, Skeleton Loading, fade-in 애니메이션 |
| 문맥 캡처 (앞뒤 2~3문장) | ✅ 완료 | 블록 요소 기반 문장 경계 감지 + AI 프롬프트 반영 |
| Background Service Worker | ✅ 완료 | OpenAI API (gpt-4o-mini), 재시도, 타임아웃, 이중 캐싱 |
| Popup 텍스트 입력 번역 | ✅ 완료 | 단어/문장 직접 입력, 핵심 용어 추출, 검색 히스토리 |
| PDF 모드 | ✅ 완료 | pdfjs-dist 파싱 + 배치 번역 |
| chrome.storage 영구 캐싱 | ✅ 완료 | 메모리 + storage 이중 캐싱, TTL 7일, 자동 정리 |
| 설정 페이지 (Options) | ✅ 완료 | API 키 관리, 호버 딜레이 조절 |
| Tailwind CSS 스타일링 | ✅ 완료 | Popup/Options 전면 적용 |

---

## 6. 상세 구현 단계 (Implementation Plan)

### Phase 1: 환경 정비 및 기반 강화

#### Step 1.1 — 프로젝트 설정 파일 정비
- [x] `tsconfig.json` 명시적 생성 (strict 모드).
- [x] `tailwind.config.js` + `postcss.config.js` 설정.
- [x] `.prettierrc` 코드 포맷팅 규칙 추가.

#### Step 1.2 — Tailwind CSS 통합
- [x] `popup.tsx`의 인라인 스타일을 Tailwind 클래스로 전환.
- [x] `content.ts` 툴팁용 스타일시트 준비 (Shadow DOM 내부).

---

### Phase 2: Shadow DOM 기반 툴팁 리팩토링

#### Step 2.1 — Shadow DOM 호스트 생성
- [x] `content.ts`에서 `document.body.appendChild` 대신 Shadow DOM 호스트 요소 생성.
- [x] `attachShadow({ mode: 'open' })` 으로 격리된 DOM 트리 구성.
- [x] Shadow DOM 내부에 스타일시트 주입.

#### Step 2.2 — 툴팁 컴포넌트 리팩토링
- [x] 기존 `innerHTML` 기반 렌더링을 Shadow DOM 내부 렌더링으로 전환.
- [x] Skeleton Loading UI 구현 (스피너 → 콘텐츠 영역 골격 애니메이션).
- [x] 툴팁 진입/퇴장 애니메이션 추가 (fade-in/out).

---

### Phase 3: 문맥 캡처 (Context Capture) 구현

#### Step 3.1 — 주변 문장 수집 로직
- [x] 호버된 단어의 부모 텍스트 노드에서 앞뒤 2~3개 문장 추출.
- [x] 문장 경계 감지 (`.`, `?`, `!` 기준 + 예외 처리: `e.g.`, `Dr.` 등).
- [x] 추출된 context를 `TRANSLATE_WORD` 메시지에 포함하여 전송.

#### Step 3.2 — AI 프롬프트 문맥 강화
- [x] `background.ts`의 `translateWord` 프롬프트에 context 파라미터 활용 강화.
- [x] 문맥 기반 의미 분석 품질 향상 (학술 분야 자동 감지).

---

### Phase 4: Popup UI 재설계 — 직접 입력 번역 기능

#### Step 4.1 — 드래그 이벤트 제거 및 Popup 입력 UI 추가
- [x] `content.ts`에서 `mouseup`(드래그) 이벤트 핸들러 제거.
- [x] Popup에 텍스트 입력창(textarea) 추가 — 단어/문장 붙여넣기 및 직접 입력 지원.
- [x] 입력 후 "해석하기" 버튼 클릭 또는 Enter 키로 AI 번역 요청.

#### Step 4.2 — 입력 번역 결과 UI
- [x] 단어 입력 시: 의미 + 학술적 설명 카드 표시.
- [x] 문장 입력 시: 전체 번역 + 핵심 용어 하이라이트 표시.
- [x] 입력 히스토리 기능 (최근 검색 목록, chrome.storage 저장).

---

### Phase 5: AI 엔진 안정화 및 에러 처리

#### Step 5.1 — API 통신 안정화
- [x] API 호출 재시도 로직 추가 (최대 2회, exponential backoff).
- [x] Rate limiting 방지를 위한 in-flight 요청 추적.
- [x] AbortController 기반 타임아웃 처리 (10초).

#### Step 5.2 — 에러 UX 개선
- [x] API 키 미설정 시 사용자 친화적 에러 메시지.
- [x] 번역 실패 시 재시도 버튼 제공.
- [x] 네트워크 오류/타임아웃 시 명확한 안내 메시지.

---

### Phase 6: 캐싱 영구화 및 성능 최적화

#### Step 6.1 — chrome.storage 기반 영구 캐싱
- [x] 메모리 캐시(Map) + `chrome.storage.local` 이중 캐싱 구조.
- [x] 캐시 TTL 설정 (7일) 및 자동 정리.
- [x] 최대 캐시 크기 제한 (1000 단어).

#### Step 6.2 — 성능 최적화
- [x] 호버 이벤트 디바운싱 최적화.
- [x] 동일 단어 중복 API 호출 방지 (in-flight 요청 추적).
- [x] Content Script 메모리 누수 방지 (`beforeunload` 이벤트 리스너 정리).

---

### Phase 7: Popup UI 고도화

#### Step 7.1 — UI/UX 개선
- [x] Tailwind CSS 적용으로 일관된 디자인 시스템.
- [x] 로딩/빈 상태(Empty State) 안내 문구.
- [x] 검색 필터링 및 결과 애니메이션.

#### Step 7.2 — 설정 페이지
- [x] `options.tsx` — API 키 입력/관리 UI (런타임 설정 가능).
- [x] 호버 딜레이 시간 조절 옵션 (100ms~1000ms).
- [x] `chrome.storage.onChanged` 리스너로 실시간 설정 반영.

---

### Phase 8: 품질 보증 및 마무리

#### Step 8.1 — 테스트
- [x] 프로덕션 빌드 검증 (`plasmo build` 성공).
- [ ] 실제 학술 사이트(PubMed, arXiv, Google Scholar)에서 수동 테스트.

#### Step 8.2 — 빌드 및 배포 준비
- [x] 프로덕션 빌드 검증 완료.
- [ ] Chrome Web Store 배포용 패키징 (`plasmo package`).
- [x] README 최종 업데이트.

---

## 7. 실행 방법 (How to Run)

### 개발 모드
```bash
npm run dev
```
Chrome에서 `chrome://extensions` → "개발자 모드" 활성화 → "압축해제된 확장 프로그램을 로드합니다" → `build/chrome-mv3-dev` 폴더 선택.

### 프로덕션 빌드
```bash
npm run build
```

### 환경 변수
```bash
cp .env.example .env
# .env 파일에 OpenAI API 키 입력
# 또는 확장 프로그램 설정 페이지에서 직접 입력 가능
```

---

## 8. 프로젝트 구조 (Project Structure)

```
├── popup.tsx           # Popup UI (홈, 텍스트 입력 번역, PDF 결과)
├── options.tsx          # 설정 페이지 (API 키, 호버 딜레이)
├── content.ts           # Content Script (호버 감지, Shadow DOM 툴팁)
├── background.ts        # Background Worker (Gemini API, 캐싱, PDF 파싱)
├── style.css            # Tailwind CSS 엔트리포인트
├── tailwind.config.js   # Tailwind 설정
├── postcss.config.js    # PostCSS 설정
├── tsconfig.json        # TypeScript 설정
├── .prettierrc          # Prettier 설정
├── .env.example         # 환경 변수 템플릿
└── package.json         # 의존성 및 스크립트
```