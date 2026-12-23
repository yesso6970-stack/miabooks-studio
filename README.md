# 미아북스 AI 책 편집기 v3 (BYOK 웹앱)

1인 출판사를 위한 **책 한 권 만들기 편집기**입니다.
기획 → 초안 → 교정 → 조판·표지 → 판권지 → 내보내기를 한 화면에서 처리하고,
**사용자 본인의 AI 키(BYOK)** 로 실제 교정·초안·빠른 다듬기를 돌립니다.
서버도, API 비용도 0원입니다.

> © MIA BOOKS (미아북스) · 무단 복제 및 재배포 금지

---

## v3에서 새로 생긴 것 (2026-12-23)

| # | 기능 | 위치 |
| --- | --- | --- |
| 1 | **EPUB 3 전자책(.epub) 바로 다운로드** — 외부 라이브러리·CDN 없이 브라우저에서 ZIP(store+CRC32)을 직접 만들어 100% 오프라인 동작. `mimetype`(첫 항목·무압축) · `META-INF/container.xml` · `content.opf` · `nav.xhtml` · `toc.ncx` · 표제지 · 판권지 · 장별 XHTML · CSS | 5번 내보내기 |
| 2 | **원고 품질 리포트 (무료·실시간)** — 원고지 200자 매수(공모전 제출용), 조용히 읽는 시간 / 소리 내어 읽는 시간, 긴 문장(80자 이상) 경고, 자주 쓴 단어 TOP 5, 반복 어미 TOP 5. 항목을 누르면 그 줄로 커서가 이동 | 2번 원고·교정 |
| 3 | **AI 빠른 다듬기 (인라인 변환)** — 선택 구간 또는 커서가 있는 장에 한 번 클릭: **이어 쓰기 / 쉽게 풀기(4060용) / 문장 줄이기 / 소제목 추천**. 결과는 `[원고에 적용]` / `[버리기]` 로 먼저 확인 — 원고가 저절로 덮이지 않음 | 2번 원고·교정 |
| 4 | **버전 스냅샷** — 수동 저장 + 큰 AI 작업(교정·빠른 다듬기 적용·복원) 전 자동 저장. 최근 8개까지 `localStorage`에 보관, `[복원]`으로 되돌리기 | 2번 원고·교정 왼쪽 |
| 5 | **장 순서 바꾸기 (↑/↓)** — 목차 카드에서 장을 위·아래로 옮기기 | 1번 기획·초안 |
| 6 | **고정 용어·인물·문체 규칙 메모** — 한 번 적어 두면 AI 목차·초안·교정·빠른 다듬기·표지 컨셉 프롬프트에 **자동으로 함께 전달** | 1번 기획·초안 |

v2 기능(1번~5번 흐름, AI 교정 제안 `[수락/거절/되돌리기]`, 무료 맞춤법 점검, 조판·책등 계산, 펼침표지, 판권지, 출간 체크리스트, TXT/MD/인쇄 HTML/PDF/프로젝트 백업)은 그대로입니다.

---

## 1. 바로 쓰기

빌드 도구가 필요 없습니다. 폴더를 통째로 열고 `index.html` 을 브라우저로 열면 끝입니다.

```
miabooks_editor_web/
├── index.html          화면(마크업)
├── styles.css          디자인
├── og-image.png        카카오톡·SNS 링크 미리보기 이미지 (1200×630, 미아북스 공식 컬러)
├── assets/             미아북스 공식 로고·파비콘 (miabooks-logo.png, favicon, apple-touch-icon)
├── .nojekyll           GitHub Pages 에서 파일을 그대로 서빙
├── GITHUB_RESEARCH.md  v3에 참고한 공개 저장소 조사 노트
├── js/
│   ├── aiClient.js     AI 연결 어댑터 (BYOK 지금 / 프록시 나중)
│   ├── epub.js         EPUB 3 생성기 (ZIP store+CRC32 직접 구현)
│   └── app.js          화면 조작·저장·분석·스냅샷·내보내기
└── README.md
```

- PC·태블릿·휴대폰 모두 됩니다. (390px 폭까지 확인)
- 인터넷에 올리지 않아도 `file://` 로 그대로 동작합니다.
  (Gemini·OpenAI는 브라우저에서 직접 호출하는 방식이라 `file://` 에서도 됩니다.)

## 2. AI 연결 (BYOK)

1. 오른쪽 위 **[AI 연결 설정]** 을 누릅니다.
2. 기본값인 **Google Gemini** 를 그대로 두고, 안내에 따라 무료 키를 발급합니다.
   → https://aistudio.google.com/apikey
3. 키를 붙여 넣고 **[저장]** → **[연결 테스트]**.
4. 초록색 `AI 연결됨 · Gemini` 로 바뀌면 끝입니다.

| 항목 | 내용 |
| --- | --- |
| 키 저장 위치 | 이 브라우저의 `localStorage` 한 곳 (`miabooks_ai_v2`) |
| 서버 전송 | 없음. 미아북스 서버로 키가 가지 않습니다. |
| 비용 | Gemini 무료 등급 범위 안에서 0원. 초과하면 구글 정책에 따릅니다. |
| OpenAI | 카드 등록이 필요하고 사용한 만큼 과금됩니다. |
| Anthropic(Claude) | 브라우저 직접 호출은 CORS로 막히는 경우가 많아 앱에서도 경고를 띄웁니다. |

키가 없을 때는 **샘플 모드**로 동작합니다. 목차·원고·품질 리포트·판권지·표지 미리보기·EPUB/TXT/HTML 내보내기는 모두 쓸 수 있고, AI 버튼만 "키를 넣어 주세요" 안내를 냅니다.

### 모델
- Gemini: `gemini-2.5-flash` (기본), `gemini-2.0-flash`
- OpenAI: `gpt-4o-mini` (기본), `gpt-4o`
- Claude: `claude-sonnet-4-5`, `claude-3-5-haiku-latest`

## 3. 화면 구성

| 단계 | 하는 일 |
| --- | --- |
| **1번 기획·초안** | 책 정보·**고정 용어·문체 규칙 메모** 입력 → `AI 목차 자동 생성` → 장 순서 ↑/↓ → 장마다 `AI 초안 바로 쓰기` (2번 원고로 바로 들어감) |
| **2번 원고·교정** | TXT/MD 가져오기, 무료 서식 정리, 무료 맞춤법 점검, **품질 리포트**, **AI 빠른 다듬기(`[원고에 적용]/[버리기]`)**, **버전 스냅샷**, `AI 자동 교정·첨삭` → 제안 카드 `수락`/`거절` → 원고에 즉시 반영 |
| **3번 조판·표지** | 판형·종이 두께·쪽수 → 책등/펼침표지 자동 계산, 표지 미리보기, `AI 표지 컨셉·뒷표지 소개글` |
| **4번 판권지·출간** | 판권지 자동 생성(주소·전화·생년월일 제외), 출간 준비 10항목 체크리스트 |
| **5번 내보내기** | **`.epub` (EPUB 3)**, `.txt`, `.md`, 인쇄·PDF용 조판 HTML, 프로젝트 백업(.json) |

### 교정 제안이 원고에 반영되는 방식
- AI는 `{ original, suggestion, reason, category }` JSON 배열로만 답합니다.
- `original` 이 실제 원고에 **없으면 자동으로 버립니다.** (엉뚱한 치환 방지)
- `수락` → 그 자리의 문자열만 바꿔 넣고, 같은 구간을 보고 있던 다른 제안의 위치를 다시 계산합니다.
- `거절` → 원고는 그대로, 카드만 처리 상태로 바뀝니다.
- `모두 수락` / `모두 거절` / `되돌리기` 지원.
- JSON이 깨져 오면 코드블록·군더더기를 걷어내고, 그래도 안 되면 "형식이 조금 어긋났어요" 안내 후 다시 시도할 수 있게 합니다.

### AI 빠른 다듬기 (v3)
- 원고에서 **10자 이상 선택**하면 그 구간이 대상이 됩니다. 선택이 없으면 **커서가 있는 장**(없으면 전체 원고)이 대상입니다.
- 버튼: `이어 쓰기` · `쉽게 풀기(4060용)` · `문장 줄이기` · `소제목 추천`
- 결과는 오렌지 테두리 상자에 먼저 표시되고, `[원고에 적용]`을 눌러야만 원고가 바뀝니다. `[버리기]`는 원고를 건드리지 않습니다.
- `이어 쓰기`는 대상 끝에, 나머지는 대상 구간을 교체합니다. 결과를 만든 뒤 원고가 바뀌었으면 적용을 멈추고 다시 받도록 안내합니다.
- **적용 직전 원고는 자동 스냅샷**으로 저장되고, 대상이 6,000자를 넘으면 선택 구간·장 단위로 좁혀 달라고 안내합니다.

### 원고 품질 리포트 (v3, 무료)
- **원고지 200자 매수**: 공백 포함 글자수 ÷ 200 (`2.6매`처럼 소수 첫째 자리까지)
- **조용히 읽는 시간**(500자/분) / **소리 내어 읽는 시간**(300자/분)
- **긴 문장**: 80자 이상 문장 개수와 목록 — 누르면 그 줄로 이동
- **자주 쓴 단어 TOP 5**(조사·상투어 제외, 2회 이상) / **반복 어미 TOP 5**(`~습니다·-ㅂ니다`, `~합니다`, `~해요`, `~이에요`, `~입니다`, `~이다` 등 문장 끝맺음과 비율)
- 한 어미에 45% 이상 쏠리면 아래에 리듬 경고 문구를 띄웁니다.

### 버전 스냅샷 (v3)
- 2번 왼쪽 **[스냅샷 저장]** 으로 지금 원고를 저장합니다. (시간·글자수 표시)
- 자동 저장 시점: AI 교정을 시작하기 전, 빠른 다듬기 `[원고에 적용]` 직전, 스냅샷 `[복원]` 직전
- 최근 8개까지 보관하며 9개째부터 오래된 것부터 지워집니다. `[복원]`·`✕`(삭제) 지원.
- 저장 위치: `localStorage` (`miabooks_editor_v3_snapshots`). 프로젝트 파일(.json)에는 들어가지 않습니다.

### EPUB 3 내보내기 (v3)
- 5번 `[받기]` → `제목.epub`
- 구성: `mimetype`(첫 항목, 무압축) → `META-INF/container.xml` → `OEBPS/content.opf` → `nav.xhtml` + `toc.ncx` → `text/titlepage.xhtml` · `text/copyright.xhtml`(4번 판권지) → 장별 `text/ch001.xhtml…` → `css/style.css`
- 원고의 `1. 제목` / `# 제목` 줄을 장으로, `1.1. 소제목` / `## 소제목` 줄을 절 제목으로 나눕니다.
- 식별자: `urn:uuid:…` + ISBN(전자책 ISBN이 있으면 그것, 없으면 종이책 ISBN)
- ZIP(store)은 `js/epub.js` 에서 직접 구현 — 외부 라이브러리·CDN 호출이 없습니다.

### 긴 원고
한 번에 약 6,000자씩, 최대 4묶음(약 24,000자)까지 나눠서 교정합니다.
그보다 길면 앞부분만 점검했다고 알려 주고, 범위를 `지금 커서가 있는 장` / `선택한 부분만` 으로 줄이도록 안내합니다.

## 4. 저장되는 것 / 안 되는 것

- 자동 저장: 기획·목차·원고·판형·판권지·체크리스트 → `localStorage` (`miabooks_editor_v2_project`, v2 프로젝트와 호환)
- 버전 스냅샷: `localStorage` (`miabooks_editor_v3_snapshots`, 최근 8개)
- 프로젝트 파일(.json)로 내보내면 다른 PC에서도 이어서 작업할 수 있습니다.
- **프로젝트 파일에는 AI 키·스냅샷이 들어가지 않습니다.**
- 브라우저 저장소를 지우면 원고·스냅샷도 지워집니다. 중요한 원고는 5번에서 백업하세요.

## 5. 2단계(서버 크레딧 방식)로 확장하는 방법

화면 코드는 손대지 않고 `js/aiClient.js` 만 바꾸면 됩니다.

```js
// 지금 (1단계)
AIClient.setConfig({ mode: 'byok' });

// 나중 (2단계) — 운영자 서버가 키를 갖고, 쓴 만큼 크레딧을 차감
AIClient.setConfig({
  mode: 'proxy',
  proxyUrl: 'https://api.miabooks.example/ai'
});
```

프록시 서버가 받는 요청/응답 형식은 `callProxy()` 에 그대로 적혀 있습니다.

```json
// 요청
{ "provider": "gemini", "model": "gemini-2.5-flash",
  "system": "...", "prompt": "...", "json": true, "maxTokens": 4096 }

// 응답 (둘 중 하나)
{ "text": "AI가 만든 글" }
{ "candidates": [ { "content": { "parts": [ { "text": "..." } ] } } ] }
```

`callProxy()` 에 로그인 토큰·크레딧 차감·사용량 기록을 붙이면 2단계 완성입니다.

## 6. 배포

### GitHub Pages (공개 주소)
- 주소: https://yesso6970-stack.github.io/miabooks-ai-editor/
- 저장소: `yesso6970-stack/miabooks-ai-editor` (Public), 브랜치 `main`, 폴더 `/ (root)`.
- 링크 미리보기(OG) 이미지: `og-image.png`, 주소는 `index.html` 의 `og:image` 에 절대 주소로 적혀 있습니다.
- 직접 올릴 때: 이 폴더 내용을 저장소 루트에 올리고 Settings → Pages → Branch: `main`, 폴더: `/ (root)`.
- 경로가 바뀌어도 상대 경로라 그대로 동작합니다. 단, `og:image`·`og:url` 은 주소가 바뀌면 함께 고쳐 주세요.

### Vercel
1. 저장소를 연결하고 Framework Preset 을 **Other** 로 둡니다.
2. Build Command 는 비우고, Output Directory 는 `.` 로 지정합니다.
3. 배포 후 도메인을 연결하면 끝.

정적 파일만 있으므로 별도 서버·DB가 필요 없습니다.

## 7. 손보고 싶을 때

| 바꾸고 싶은 것 | 위치 |
| --- | --- |
| 색·글꼴·버튼 크기 | `styles.css` 맨 위 `:root` 변수 |
| AI 서비스·모델 목록 | `js/aiClient.js` 의 `PROVIDERS` |
| 무료 맞춤법 규칙 | `js/app.js` 의 `RULES` |
| 품질 리포트 기준(긴 문장 80자, 읽기 속도, 불용어, 어미 목록) | `js/app.js` 의 `QUALITY_LONG` · `QUALITY_STOP` · `QUALITY_ENDINGS` |
| 빠른 다듬기 버튼·프롬프트 | `js/app.js` 의 `QUICK_ACTIONS` · `quickPrompt()` |
| 스냅샷 개수 | `js/app.js` 의 `MAX_SNAPS` (기본 8) |
| EPUB 표지·CSS·머리말 | `js/epub.js` 의 `STYLE_CSS` · `titlePageXhtml()` · `contentOpf()` |
| 출간 체크리스트 10항목 | `js/app.js` 의 `CHECKLIST` |
| 판형 프리셋 | `js/app.js` 의 `PRESETS` |
| 샘플 목차·샘플 원고 | `js/app.js` 의 `SAMPLE_OUTLINE`, `SAMPLE_MANUSCRIPT` |
| 판권지 문구 | `js/app.js` 의 `buildColophon()` |

## 8. v3에 참고한 공개 저장소 (아이디어·규격만, 코드 복사 없음)

자세한 표는 [`GITHUB_RESEARCH.md`](GITHUB_RESEARCH.md) 참고.
- AI 편집기: `yuanbw2025/storyforge`(★1,115, MIT), `EthanYoQ/Pagekin`(★3,487, GPL-3.0), `qnbs/WorldScript-Studio`(★31, MIT), `parkjui92/paper-proofread`(★8, MIT)
- EPUB·조판: `pagedjs/pagedjs`(★1,589, MIT), `bbottema/js-epub-maker`(★55, MIT), `lelinhtinh/jEpub`(★54, ISC), `milmazz/bupe`(★91, Apache-2.0), `sqqihao/EPubBuilder`(★422, MIT)
- 한국어 교정·가독성: `parkjui92/paper-proofread`(MIT), `textlint-ja/textlint-rule-preset-ai-writing`(★1,170, MIT), `guijinSON/Korean_Readability_Assessment`(MIT)
- **PubGrid / bookdamda / goldenbookai**: 공개 GitHub 저장소 없음(비공개·상용). 참고 소스 없음.

## 9. 개인정보 원칙

- 판권지·표지·내보내기 파일(EPUB 포함)에 **집 주소·휴대폰 번호·생년월일을 넣지 않습니다.**
- 코드와 기본값에 실제 API 키가 들어 있지 않습니다.
- AI에게 보내는 요청에는 사용자가 입력한 책 정보·원고·용어 메모만 담깁니다.
- 공용 컴퓨터에서 쓴 뒤에는 [AI 연결 설정] → **[키 삭제]** 를 눌러 주세요.
