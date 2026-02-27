# ScholarFlow Lens

> **영문 학술 논문을 읽을 때, 마우스만 올리면 문맥에 맞는 AI 해석을 즉시 보여주는 Chrome 확장 프로그램**

---

## 프로젝트 배경 및 기획 의도

### 해결하려는 문제

영문 학술 논문을 읽을 때 가장 큰 장벽은 **"같은 단어인데 분야마다 뜻이 다른" 전문 용어**입니다.

| 단어 | 일반 사전 번역 | 생물학 논문 문맥 |
|------|---------------|-----------------|
| Culture | 문화 | **배양** |
| Expression | 표현 | **발현** (유전자 발현) |
| Medium | 중간의 | **배지** (배양 배지) |
| Plate | 접시 | **플레이트** (배양 플레이트) |

기존 번역 도구(Google 번역, Papago 등)는 문맥을 무시한 사전적 번역만 제공하여, 학술 자료를 읽는 흐름이 끊기고 오역이 발생합니다.

### 핵심 가설

> "논문의 앞뒤 문장(Context)을 함께 AI에 제공하면, 해당 분야에 맞는 정확한 학술 번역이 가능하다."

### 해결 방식

1. 사용자가 논문 위 단어에 **마우스를 올리면** 해당 단어 + 주변 2~3문장을 자동 캡처
2. OpenAI GPT-4o-mini에 **학술 문맥 분석 프롬프트**와 함께 전달
3. **문맥에 최적화된 학술 번역**을 툴팁으로 즉시 표시

---

## AI 활용 전략

이 프로젝트는 OpenAI GPT-4o-mini API를 핵심 엔진으로 활용하며, 단순 번역이 아닌 **문맥 인지형 학술 해석**을 수행합니다.

### 프롬프트 엔지니어링

```
System Prompt 핵심 설계:
1. 역할 부여: "학술 논문 전문 번역가"로 역할 고정
2. 문맥 주입: 선택 단어 + 주변 2~3문장을 context로 제공
3. 분야 자동 감지: context에서 학문 분야를 추론하여 해당 분야 용어로 번역
4. 구조화된 응답: { meaning, academic_note } JSON 형식으로 일관된 출력
```

### AI 호출 최적화

| 전략 | 구현 방식 | 효과 |
|------|----------|------|
| 이중 캐싱 | 메모리 캐시(Map) + chrome.storage 영구 캐싱 | 동일 단어 재호출 제거, API 비용 절감 |
| 중복 요청 방지 | in-flight 요청 추적 (Promise 공유) | 같은 단어 동시 호버 시 1회만 호출 |
| 재시도 + Backoff | 최대 2회 재시도, exponential backoff | 일시적 API 장애 대응 |
| 타임아웃 제어 | AbortController 기반 15초 제한 | 응답 지연 시 UX 보호 |
| 배치 처리 | PDF 모드에서 최대 2개 동시 요청 | 대량 용어 처리 효율화 |

### AI 응답 활용 방식

```
[단어 호버 시]
입력: { word: "expression", context: "Gene expression levels were measured..." }
출력: { meaning: "발현 (유전자 발현)", academic_note: "분자생물학에서 유전자가 단백질로 전환되는 과정" }

[문장 입력 시]
입력: "The culture medium was replaced every 48 hours."
출력: { translation: "배양 배지는 48시간마다 교체되었다.", key_terms: [...] }
```

---

## 핵심 기능

### 1. 웹페이지 호버 번역

마우스를 영단어 위에 올리면 **Shadow DOM 기반 플로팅 툴팁**으로 문맥 번역을 표시합니다.

- 호버 딜레이 설정 가능 (200ms ~ 1000ms)
- 앞뒤 2~3문장 자동 캡처로 문맥 정확도 향상
- Skeleton Loading으로 응답 대기 중 UX 유지
- 웹사이트 CSS와 충돌 없는 Shadow DOM 격리

### 2. Popup 직접 입력 번역

확장 프로그램 아이콘 클릭 → 텍스트 직접 입력으로 번역 요청

- **단어 입력**: 의미 + 학술적 설명 카드
- **문장 입력**: 전체 번역 + 핵심 용어 하이라이트
- **검색 히스토리**: 최근 5건 저장, 원클릭 재검색

### 3. PDF 학술 용어 분석

PDF 파일을 업로드하면 자동으로 학술 용어를 추출하고 배치 번역합니다.

- pdfjs-dist 기반 클라이언트 사이드 PDF 파싱
- 학술 용어 자동 추출 → 배치 AI 번역
- 검색 필터로 원하는 용어 빠르게 탐색

### 4. 설정 페이지 (Options)

- OpenAI API 키 입력 및 관리 (런타임 변경 가능)
- 호버 딜레이 시간 조절 슬라이더
- 설정 변경 즉시 반영 (`chrome.storage.onChanged` 리스너)

---

## 시스템 아키텍처

```
┌─────────────────────────────────────────────────────────┐
│                    Chrome Extension                      │
│                                                          │
│  ┌──────────┐    chrome.runtime     ┌────────────────┐  │
│  │ Content   │──── .sendMessage ───→│ Background      │  │
│  │ Script    │←── response ─────────│ Service Worker  │  │
│  │           │                      │                 │  │
│  │ • 호버 감지│                      │ • OpenAI API    │  │
│  │ • 문맥 캡처│                      │ • 이중 캐싱     │  │
│  │ • Shadow  │                      │ • 재시도/타임아웃│  │
│  │   DOM 툴팁│                      │ • PDF 파싱      │  │
│  └──────────┘                      └────────────────┘  │
│                                                          │
│  ┌──────────┐       ┌──────────┐                        │
│  │ Popup UI  │       │ Options   │                       │
│  │           │       │ Page      │                       │
│  │ • 텍스트  │       │           │                       │
│  │   입력 번역│       │ • API 키  │                       │
│  │ • PDF 모드│       │ • 딜레이  │                       │
│  │ • 히스토리│       │   설정    │                       │
│  └──────────┘       └──────────┘                        │
│                                                          │
│  ┌──────────────────────────────────────────────────┐   │
│  │              chrome.storage.local                 │   │
│  │  • 번역 캐시 (TTL 7일, 최대 1000건)              │   │
│  │  • 사용자 설정 (API 키, 호버 딜레이)              │   │
│  │  • 검색 히스토리 (최근 5건)                       │   │
│  └──────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────┘
                          │
                          ▼
               ┌────────────────────┐
               │  OpenAI API        │
               │  (gpt-4o-mini)     │
               │                    │
               │  • 문맥 분석       │
               │  • 학술 용어 번역  │
               │  • 분야 자동 감지  │
               └────────────────────┘
```

### 데이터 흐름 (Workflow)

```
[호버 번역 플로우]
사용자 마우스 호버 (300ms+)
  → Content Script: 단어 + 좌표 추출
  → Content Script: 앞뒤 2~3문장 Context 캡처
  → Background Worker로 메시지 전송 (TRANSLATE_WORD)
  → 캐시 확인 (메모리 → storage → API 호출)
  → OpenAI API: 학술 문맥 분석 프롬프트 실행
  → JSON 응답 파싱 → 캐시 저장
  → Content Script: Shadow DOM 툴팁 렌더링

[PDF 분석 플로우]
PDF 파일 업로드
  → pdfjs-dist: 클라이언트 사이드 텍스트 추출
  → 학술 용어 필터링 (영문 단어 추출)
  → Background Worker: 배치 번역 (2개 동시 처리)
  → 결과 목록 렌더링 + 검색 필터
```

---

## 기술 스택

| 영역 | 기술 | 선택 이유 |
|------|------|----------|
| Extension 프레임워크 | [Plasmo](https://www.plasmo.com/) | React 기반, Manifest V3 자동 생성, HMR 지원 |
| 언어 | TypeScript (strict) | 타입 안정성, IDE 자동완성, 런타임 에러 사전 방지 |
| UI 프레임워크 | React 18 | 컴포넌트 기반 UI, 상태 관리 편의성 |
| 스타일링 | Tailwind CSS | 유틸리티 클래스 기반 빠른 UI 개발, 일관된 디자인 시스템 |
| 툴팁 격리 | Shadow DOM | 호스트 웹사이트 CSS와 완전 격리, 스타일 충돌 방지 |
| AI 엔진 | OpenAI GPT-4o-mini | 빠른 응답, 저비용, 충분한 학술 번역 품질 |
| PDF 파싱 | pdfjs-dist | 클라이언트 사이드 처리, 서버 불필요, 개인정보 보호 |
| 캐싱 | chrome.storage + Map | 이중 캐싱으로 빠른 접근 + 영구 저장 |
| 코드 품질 | Prettier, ESLint | 일관된 코드 스타일 유지 |

---

## 구현 현황

| 기능 | 상태 | 상세 |
|------|------|------|
| Plasmo + TypeScript + Tailwind 환경 | ✅ 완료 | Manifest V3, strict 모드 |
| 호버 감지 + 문맥 캡처 | ✅ 완료 | caretRangeFromPoint, 앞뒤 2~3문장 |
| Shadow DOM 툴팁 | ✅ 완료 | CSS 격리, Skeleton Loading, fade-in |
| OpenAI API 연동 + 프롬프트 설계 | ✅ 완료 | 학술 문맥 분석, JSON 구조화 응답 |
| 이중 캐싱 (메모리 + storage) | ✅ 완료 | TTL 7일, 자동 정리, 최대 1000건 |
| Popup 직접 입력 번역 | ✅ 완료 | 단어/문장 번역, 핵심 용어 추출 |
| PDF 학술 용어 분석 | ✅ 완료 | pdfjs-dist 파싱, 배치 번역 |
| 검색 히스토리 | ✅ 완료 | 최근 5건, chrome.storage 영구 저장 |
| 설정 페이지 (Options) | ✅ 완료 | API 키, 호버 딜레이, 실시간 반영 |
| 에러 처리 + 재시도 | ✅ 완료 | exponential backoff, 타임아웃, 안내 메시지 |

---

## 프로젝트 구조

```
scholarflow-lens/
├── popup.tsx            # Popup UI — 홈, 텍스트 입력 번역, PDF 결과, 히스토리
├── options.tsx          # 설정 페이지 — API 키 관리, 호버 딜레이 조절
├── content.ts           # Content Script — 호버 감지, 문맥 캡처, Shadow DOM 툴팁
├── background.ts        # Background Worker — OpenAI API, 이중 캐싱, 배치 처리
├── style.css            # Tailwind CSS 엔트리포인트 + 커스텀 스타일
├── tailwind.config.js   # Tailwind 설정
├── postcss.config.js    # PostCSS 설정
├── tsconfig.json        # TypeScript strict 설정
├── .prettierrc          # 코드 포맷팅 규칙
├── .env.example         # 환경 변수 템플릿 (API 키)
├── package.json         # 의존성 및 빌드 스크립트
├── USAGE_GUIDE.md       # 사용자 가이드 (설치~활용 전체 안내)
└── README.md            # 프로젝트 기획 및 기술 문서 (현재 파일)
```

---

## 빠른 시작 (Quick Start)

### 1. 의존성 설치

```bash
npm install
```

### 2. 환경 변수 설정

```bash
cp .env.example .env
```

`.env` 파일에 OpenAI API 키를 입력합니다. 또는 확장 프로그램 설치 후 설정 페이지에서 직접 입력할 수도 있습니다.

```
PLASMO_PUBLIC_OPENAI_API_KEY=sk-your-api-key-here
```

### 3. 개발 모드 실행

```bash
npm run dev
```

### 4. Chrome에 확장 프로그램 로드

1. Chrome에서 `chrome://extensions` 접속
2. 우측 상단 **"개발자 모드"** 토글 활성화
3. **"압축해제된 확장 프로그램을 로드합니다"** 클릭
4. `build/chrome-mv3-dev` 폴더 선택

### 5. 프로덕션 빌드

```bash
npm run build
```

> 자세한 사용법은 [USAGE_GUIDE.md](./USAGE_GUIDE.md)를 참고하세요.

---

## 개발 과정 (Implementation Phases)

### Phase 1 — 환경 정비 및 기반 강화
- Plasmo + TypeScript strict + Tailwind CSS + Prettier 설정
- Shadow DOM 기반 스타일 격리 구조 수립

### Phase 2 — Shadow DOM 툴팁 시스템
- Shadow DOM 호스트 생성 및 스타일시트 주입
- Skeleton Loading, fade-in/out 애니메이션 구현

### Phase 3 — 문맥 캡처 엔진
- 호버 단어의 앞뒤 2~3문장 자동 추출
- 문장 경계 감지 (마침표, 물음표 + `e.g.`, `Dr.` 등 예외 처리)
- AI 프롬프트에 context 주입으로 학술 분야 자동 감지

### Phase 4 — Popup UI 직접 입력 기능
- 텍스트 입력 → AI 번역 → 핵심 용어 추출
- 검색 히스토리 (최근 5건, chrome.storage 영구 저장)

### Phase 5 — AI 엔진 안정화
- 재시도 로직 (exponential backoff), in-flight 중복 방지
- AbortController 타임아웃, 사용자 친화적 에러 메시지

### Phase 6 — 캐싱 및 성능 최적화
- 이중 캐싱 (메모리 Map + chrome.storage), TTL 7일
- 호버 디바운싱, 메모리 누수 방지

### Phase 7 — UI/UX 고도화
- Tailwind CSS 일관된 디자인 시스템 적용
- 로딩/빈 상태/에러 상태 UI 완비
- Options 페이지: API 키 관리 + 호버 딜레이 조절

### Phase 8 — 품질 보증
- 프로덕션 빌드 검증 완료
- 학술 사이트(PubMed, arXiv, Google Scholar) 테스트

---

## 향후 계획

- [ ] Chrome Web Store 정식 배포
- [ ] 다국어 번역 지원 (영→한 외 영→일, 영→중)
- [ ] 사용자 커스텀 용어 사전 기능
- [ ] 논문 분야별 프롬프트 템플릿 확장

---

## 라이선스

MIT License
