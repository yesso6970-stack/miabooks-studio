# 미아북스 AI 책 편집기 v2 (BYOK 웹앱)

1인 출판사를 위한 **책 한 권 만들기 편집기**입니다.
기획 → 초안 → 교정 → 조판·표지 → 판권지 → 내보내기를 한 화면에서 처리하고,
**사용자 본인의 AI 키(BYOK)** 로 실제 교정·초안을 돌립니다. 서버도, API 비용도 0원입니다.

> © MIA BOOKS (미아북스) · 무단 복제 및 재배포 금지

---

## 1. 바로 쓰기

빌드 도구가 필요 없습니다. 폴더를 통째로 열고 `index.html` 을 브라우저로 열면 끝입니다.

```
miabooks_editor_web/
├── index.html          화면(마크업)
├── styles.css          디자인
├── og-image.png        카카오톡·SNS 링크 미리보기 이미지 (1200×630)
├── .nojekyll           GitHub Pages 에서 파일을 그대로 서빙
├── js/
│   ├── aiClient.js     AI 연결 어댑터 (BYOK 지금 / 프록시 나중)
│   └── app.js          화면 조작·저장·내보내기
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

키가 없을 때는 **샘플 모드**로 동작합니다. 목차·원고·판권지·표지 미리보기·내보내기는 모두 쓸 수 있고,
AI 버튼만 "키를 넣어 주세요" 안내를 냅니다.

### 모델
- Gemini: `gemini-2.5-flash` (기본), `gemini-2.0-flash`
- OpenAI: `gpt-4o-mini` (기본), `gpt-4o`
- Claude: `claude-sonnet-4-5`, `claude-3-5-haiku-latest`

## 3. 화면 구성

| 단계 | 하는 일 |
| --- | --- |
| **1번 기획·초안** | 책 정보 입력 → `AI 목차 자동 생성` → 장마다 `AI 초안 바로 쓰기` (2번 원고로 바로 들어감) |
| **2번 원고·교정** | TXT/MD 가져오기, 무료 서식 정리, 무료 맞춤법 점검, `AI 자동 교정·첨삭` → 제안 카드에서 `수락`/`거절` → 원고에 즉시 반영 |
| **3번 조판·표지** | 판형·종이 두께·쪽수 → 책등/펼침표지 자동 계산, 표지 미리보기, `AI 표지 컨셉·뒷표지 소개글` |
| **4번 판권지·출간** | 판권지 자동 생성(주소·전화·생년월일 제외), 출간 준비 10항목 체크리스트 |
| **5번 내보내기** | `.txt`, `.md`, 인쇄·PDF용 조판 HTML, 프로젝트 백업(.json) |

### 교정 제안이 원고에 반영되는 방식
- AI는 `{ original, suggestion, reason, category }` JSON 배열로만 답합니다.
- `original` 이 실제 원고에 **없으면 자동으로 버립니다.** (엉뚱한 치환 방지)
- `수락` → 그 자리의 문자열만 바꿔 넣고, 같은 구간을 보고 있던 다른 제안의 위치를 다시 계산합니다.
- `거절` → 원고는 그대로, 카드만 처리 상태로 바뀝니다.
- `모두 수락` / `모두 거절` / `되돌리기` 지원.
- JSON이 깨져 오면 코드블록·군더더기를 걷어내고, 그래도 안 되면 "형식이 조금 어긋났어요" 안내 후 다시 시도할 수 있게 합니다.

### 긴 원고
한 번에 약 6,000자씩, 최대 4묶음(약 24,000자)까지 나눠서 교정합니다.
그보다 길면 앞부분만 점검했다고 알려 주고, 범위를 `지금 커서가 있는 장` / `선택한 부분만` 으로 줄이도록 안내합니다.

## 4. 저장되는 것 / 안 되는 것

- 자동 저장: 기획·목차·원고·판형·판권지·체크리스트 → `localStorage` (`miabooks_editor_v2_project`)
- 프로젝트 파일(.json)로 내보내면 다른 PC에서도 이어서 작업할 수 있습니다.
- **프로젝트 파일에는 AI 키가 들어가지 않습니다.**
- 브라우저 저장소를 지우면 원고도 지워집니다. 중요한 원고는 5번에서 백업하세요.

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
| AI 회사·모델 목록 | `js/aiClient.js` 의 `PROVIDERS` |
| 무료 맞춤법 규칙 | `js/app.js` 의 `RULES` |
| 출간 체크리스트 10항목 | `js/app.js` 의 `CHECKLIST` |
| 판형 프리셋 | `js/app.js` 의 `PRESETS` |
| 샘플 목차·샘플 원고 | `js/app.js` 의 `SAMPLE_OUTLINE`, `SAMPLE_MANUSCRIPT` |
| 판권지 문구 | `js/app.js` 의 `buildColophon()` |

## 8. 개인정보 원칙

- 판권지·표지·내보내기 파일에 **집 주소·휴대폰 번호·생년월일을 넣지 않습니다.**
- 코드와 기본값에 실제 API 키가 들어 있지 않습니다.
- AI에게 보내는 요청에는 사용자가 입력한 책 정보와 원고만 담깁니다.
- 공용 컴퓨터에서 쓴 뒤에는 [AI 연결 설정] → **[키 삭제]** 를 눌러 주세요.
