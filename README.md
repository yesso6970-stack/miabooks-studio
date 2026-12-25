# 미아북스 AI 출판 스튜디오 (BYOK 웹앱)

1인 출판사를 위한 **책 한 권 만들기 스튜디오**입니다.
기획 → 초안 → 교정 → 조판·표지 → 판권지 → 내보내기 → **출간·유통(6번)** 을 한 화면에서 처리하고,
**사용자 본인의 AI 키(BYOK)** 로 실제 교정·초안·빠른 다듬기를 돌립니다.
서버도, API 비용도 0원입니다.

## 2026-12-25 (2차) — 출간 전 4대 버그 수정 + 보완 3가지

| # | 기능 | 위치 |
| --- | --- | --- |
| 1 | **교정 되돌리기 오류 수정** — 수락 시 바꾼 자리(`spans`·`beforeText`/`afterText`)를 기록해, 되돌리기가 그 자리만 정확히 복원. `"금새 일어났다. 금세 웃었다."` → 수락 → 되돌리기 시 뒤의 원래 맞는 `금세`까지 `금새`로 망가뜨리던 문제 해결 | `js/app.js` |
| 2 | **ISBN-13 검증번호 검사** — `978`/`979` 시작 13자리 + 가중치 1·3 합 % 10 === 0 체크디지트. 4번·6번 탭에서 `000`·`abc` 같은 잘못된 값은 빨간 배지 `올바른 ISBN-13(13자리·검증번호)을 입력해 주세요`, 빈칸은 `아직 없음 — 확인 필요`(노랑)로 구분. 유효한 ISBN만 `✅ 준비됨`(9/9) | `js/app.js`, `index.html`, `styles.css` |
| 3 | **인쇄용 표지 300dpi 출력** — `px = round(mm × 300 / 25.4)`: A5 72쪽 펼침표지 **3620×2551px**, 앞표지 JPG **1748×2480px**. PNG에 `pHYs`(300dpi), JPG에 JFIF 해상도(300dpi) 메타 기록, 3번 탭 안내·토스트에 해상도 표시. 표지 이미지 자동 축소 상한 1800px → **3600×4800px / 약 1200만 화소** | `js/app.js`, `index.html` |
| 4 | **판권지 중복 방지** — 4번에서 원고 맨 뒤에 판권지를 붙인 뒤 EPUB·TXT·MD·인쇄 HTML을 내보내도 판권지는 정확히 1회. 내보내기 때 원고 속 판권지 블록을 찾아 떼어 내고 판권지 1곳으로만 반영, `원고 맨 뒤에 붙이기`를 두 번 눌러도 최신 내용으로 교체 | `js/app.js`, `js/epub.js` |
| 5 | **번호 목록을 장 제목으로 오인하지 않음** — `1. 사과` / `2. 배` 같은 일반 목록은 장으로 자르지 않음. `# 제목`, `제1장`, `Chapter 1`은 항상 장, `1. 제목`은 같은 번호의 절(`1.1`)이나 본문이 이어질 때만 장으로 인식 (EPUB·인쇄 HTML·MD·6번 목차 공통) | `js/epub.js`, `js/app.js` |
| 6 | **샘플 불러오기 전 기존 원고 보호** — 이미 쓴 원고가 있으면 `confirm` 확인창 + 덮어쓰기 전 자동 스냅샷 저장(라벨 `샘플 불러오기 전 자동 저장`). 1번 샘플 목차도 기존 목차가 있으면 확인창 | `js/app.js` |
| 7 | **AI 데이터 전송·무료 등급 안내** — AI 연결 설정 모달에 "원고 일부/전체가 선택한 AI 서비스(Google/OpenAI/Anthropic)로 전송됩니다. 특히 Gemini 무료 등급은 서비스 개선에 입력 내용이 사용될 수 있으니 민감한 정보·개인정보는 빼고 사용해 주세요." 안내 추가 | `index.html` |

## 2026-12-25 — AI 모델 현행 교체(400 방지) · 3번 탭 버튼 잘림 수정 · 정리

| # | 기능 | 위치 |
| --- | --- | --- |
| 1 | **AI 모델 현행 교체** — Gemini `gemini-3.5-flash-lite`(기본·무료 등급) / `gemini-3.8-flash`(무료 등급), OpenAI `gpt-6-luna`(기본) / `gpt-6.1-terra`, Claude `claude-sonnet-5-6` / `claude-haiku-5-5`. 종료·폐기된 `gemini-2.5-flash`·`gemini-2.0-flash`, `gpt-4o-mini`·`gpt-4o`(2027-01-14 종료), `claude-sonnet-4-5`·`claude-3-5-haiku-latest` 제거. 예전 저장소에 남은 폐기 모델 ID는 열 때 자동으로 현행 기본 모델로 이동 | `js/aiClient.js` |
| 2 | **400 INVALID_ARGUMENT 방지** — Gemini 3.x 이상에는 `temperature`·`thinkingConfig.thinkingBudget`을 보내지 않음(3.5 Flash-Lite 기본 thinking MINIMAL, 3.8 Flash MEDIUM). OpenAI GPT-6 계열은 `max_tokens` 대신 `max_completion_tokens`, `temperature` 대신 `reasoning_effort: low`. Claude 4.7+·5세대는 `anthropic-version: 2026-10-21`로 `temperature` 제거 + `output_config.effort: low` | `js/aiClient.js` |
| 3 | **오류 안내 상세화** — `400 INVALID_ARGUMENT` 전용 안내 추가, AI가 보낸 원문(`detail`)을 모든 오류(종류를 모르는 `unknown` 포함)에 함께 표시. `MESSAGES.model` 예시 `gemini-3.8-flash`, `consoleUrl`을 `https://aistudio.google.com/api-keys`로 통일 | `js/aiClient.js` |
| 4 | **「전체 펼침표지」 버튼 글자 잘림·겹침 해결** — `이미지 넣을 곳` 줄을 한 줄 전체 폭(1열)으로 쌓아 1440 · 1280 · 1024 · 768 · 390px 모두 잘림 0px | `index.html`, `styles.css` |
| 5 | 환영 팝업 3단계 `4번 판권지·ISBN` → `4번 판권지·출간`(탭 이름과 통일), 샘플 목차·원고가 채워질 때 토스트로 `샘플이 채워졌어요(AI 키 연결 시 맞춤 생성)` 안내, EPUB `dcterms:modified`를 현지 시각이 아닌 실제 UTC로 기록 | `index.html`, `js/app.js`, `js/epub.js` |

## 2026-12-23 — 미아북스 AI 출판 스튜디오 리브랜딩 + 6번 출간·유통

| # | 기능 | 위치 |
| --- | --- | --- |
| 1 | **6번 출간·유통 탭** — 종이책 vs 전자책 규격 자동 점검표(판형·도련·책등·펼침표지 규격·종이책/전자책 ISBN·앞표지·목차, 1~4번 입력 라이브 반영) | 6번 출간·유통 |
| 2 | **개인 작가로 바로 출간하는 법 안내** — 부크크(무료 ISBN·인세 3.3% 원천징수)·유페이퍼(ISBN·UCI 발급 건당 U캐시 1,000원, 내 ISBN은 무료)·아마존 KDP(무료 KDP ISBN·W-8BEN) + 출판사 신고·납본 보상금 각주 | 6번 출간·유통 |
| 3 | **채널별 직링크 & 등록 순서 + 진행 체크박스** — 부크크·유페이퍼·아마존 KDP·국립중앙도서관 납본(로그인·업로드·최종 제출은 사람이 직접), 7개 체크는 localStorage·프로젝트 JSON에 저장 | 6번 출간·유통 |
| 4 | **등록용 책 정보 원클릭 복사** — 전체 등록 정보 / 책 소개글만 / 목차만 / ISBN 복사 (1~4번 입력 자동 반영) | 6번 출간·유통 |
| 5 | **실제 ISBN 바코드 이미지 업로드 (PNG/JPG/SVG)** — 올리면 미리보기와 펼침표지 PNG의 모형 바코드를 실제 이미지로 교체, [바코드 지우기]로 모형 복원 | 3번 조판·표지 |
| 6 | **[앞표지 JPG 따로 받기]** — 유페이퍼·교보·아마존 KDP 전자책 표지용. 앞표지만, 도련 없이 재단 판형 비율 300dpi(A5 1748×2480px), JPEG 0.92 | 3번 조판·표지 |
| 7 | **푸터 약관 3종 모달** — 이용약관 · 개인정보처리방침(서버 전송·저장 없음) · 저작권 안내 (X·배경 클릭·Escape로 닫기) | 푸터 |

> 리브랜딩: 타이틀·OG 메타·og-image를 **미아북스 AI 출판 스튜디오**로 통일(v2/v3 표기 제거). 6개 탭은 PC 한 줄, 모바일 2줄 × 3열 컴팩트 그리드로 가로 넘침 0.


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

## 2026-12-23 추가 — 표지 디자인 커스터마이저 · 원고 글자 크기

| # | 기능 | 위치 |
| --- | --- | --- |
| 1 | **표지 디자인 템플릿 5종** — 클래식 단색 / 감성 그라데이션 / 실용서 2단 띠지 / 미니멀 액자형 / 시집 여백형 | 3번 조판·표지 |
| 2 | **자유 컬러 피커** — 기존 브랜드 스와치 7색 + `배경 주색` · `보조·포인트 색` · `제목·부제 글자색`(흰색·크림·플럼·검정 빠른 선택 버튼) | 3번 조판·표지 |
| 3 | **제목 스타일·배치** — 명조/고딕, 제목 크기 70~140%, 제목 위치 위/가운데/아래 | 3번 조판·표지 |
| 4 | **내 표지 이미지 올리기** — 미리캔버스·AI 그림·사진(JPG/PNG/WebP)을 인쇄용 고해상도 기준(최대 3600×4800px, 약 1200만 화소)으로 자동 축소. 앞표지 그림 / 전체 펼침표지, 이미지 위 어둡기 0~70%, `이미지에 제목·글자도 이미 있음(미리캔버스 완성본)`, 이미지 지우기 | 3번 조판·표지 |
| 5 | **펼침표지 PNG로 받기 (300dpi)** — `px = round(mm × 300 / 25.4)` 캔버스(A5 72쪽 3620×2551px)에 뒷표지·책등·앞표지(ISBN 바코드·MIA BOOKS 포함)를 그대로 그려 `pHYs` 300dpi PNG 한 장으로 저장 | 3번 조판·표지 |
| 6 | **인쇄용 HTML·EPUB 3에 표지 반영** — 앞표지를 `@page cover`(여백 0) 페이지로 넣고, EPUB은 `OEBPS/images/cover.jpg`(`properties="cover-image"`) + `text/cover.xhtml`을 spine 첫 항목으로 넣습니다 | 5번 내보내기 |
| 7 | **원고 글자 크기 `A−` / `A+`** — 13~24px, 줄간격 1.75배 비례, `localStorage`(`miabooks_editor_font_size`)에 기억 | 2번 원고·교정 |

- 표지 이미지는 `localStorage`에 함께 저장되며, 용량이 모자라면 앱이 멈추지 않고 `[프로젝트 JSON 저장]`으로 파일 보관을 안내합니다.
- 파일 업로드·캔버스 렌더는 모두 브라우저 안에서 처리합니다. 서버 전송 없음, 비용 0원.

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
   → https://aistudio.google.com/api-keys
3. 키를 붙여 넣고 **[저장]** → **[연결 테스트]**.
4. 초록색 `AI 연결됨 · Gemini` 로 바뀌면 끝입니다.

| 항목 | 내용 |
| --- | --- |
| 키 저장 위치 | 이 브라우저의 `localStorage` 한 곳 (`miabooks_ai_v2`) |
| 서버 전송 | 없음. 미아북스 서버로 키가 가지 않습니다. |
| 비용 | Gemini 무료 등급 범위 안에서 0원. 초과하면 구글 정책에 따릅니다. |
| OpenAI | 카드 등록이 필요하고 사용한 만큼 과금됩니다. |
| Anthropic(Claude) | 브라우저 직접 호출은 CORS로 막히는 경우가 많아 앱에서도 경고를 띄웁니다. |

키가 없을 때는 **무료 AI 키 연결 필요** 상태로 동작합니다. 목차·원고·품질 리포트·판권지·표지 미리보기·EPUB/TXT/HTML 내보내기는 모두 쓸 수 있고, AI 버튼만 "키를 넣어 주세요" 안내를 냅니다.

### 모델 (2026-12-25 기준 현행 — 공식 문서 확인)

| 서비스 | 기본(추천) | 두 번째 | 공식 근거 |
| --- | --- | --- | --- |
| Google Gemini | `gemini-3.5-flash-lite` (무료 등급) | `gemini-3.8-flash` (무료 등급) | Gemini API 가격·모델 페이지(2026-12): 두 모델 모두 Free Tier `Free of charge` |
| OpenAI | `gpt-6-luna` | `gpt-6.1-terra` | OpenAI 모델·가격·Deprecations 페이지(2026-12): `gpt-4o`·`gpt-4o-mini`는 2027-01-14 종료, 권장 대체 `gpt-6-luna` |
| Anthropic Claude | `claude-sonnet-5-6` | `claude-haiku-5-5` | Claude Platform Models overview · release notes(2026-12-21 Sonnet 5.6, 2026-10-07 Haiku 5.5) |

- Gemini 3.x 이상은 `temperature`와 `thinkingConfig.thinkingBudget`을 보내면 `400 INVALID_ARGUMENT`가 날 수 있어 보내지 않습니다. (3.5 Flash-Lite 기본 thinking 단계 MINIMAL, 3.8 Flash MEDIUM)
- OpenAI GPT-6 계열은 `temperature`·`max_tokens`를 400으로 거절하므로 `reasoning_effort: low`와 `max_completion_tokens`를 씁니다.
- Claude 4.7+·5세대는 `anthropic-version: 2026-10-21`에서 `temperature`가 400으로 거절되어 보내지 않으며, `output_config.effort: low`로 사고량을 낮춥니다.
- 예전 버전에서 저장된 폐기 모델 ID는 앱을 열 때 자동으로 현행 기본 모델로 옮겨집니다.

## 3. 화면 구성

| 단계 | 하는 일 |
| --- | --- |
| **1번 기획·초안** | 책 정보·**고정 용어·문체 규칙 메모** 입력 → `AI 목차 자동 생성` → 장 순서 ↑/↓ → 장마다 `AI 초안 바로 쓰기` (2번 원고로 바로 들어감) |
| **2번 원고·교정** | TXT/MD 가져오기, 무료 서식 정리, 무료 맞춤법 점검, **품질 리포트**, **AI 빠른 다듬기(`[원고에 적용]/[버리기]`)**, **버전 스냅샷**, **원고 글자 크기 A−/A+**, `AI 자동 교정·첨삭` → 제안 카드 `수락`/`거절` → 원고에 즉시 반영 |
| **3번 조판·표지** | 판형·종이 두께·쪽수 → 책등/펼침표지 자동 계산, 표지 미리보기, **템플릿 5종·컬러 피커·제목 스타일·내 이미지 업로드**, **펼침표지 PNG 받기**, `AI 표지 컨셉·뒷표지 소개글` |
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
{ "provider": "gemini", "model": "gemini-3.5-flash-lite",
  "system": "...", "prompt": "...", "json": true, "maxTokens": 4096 }

// 응답 (둘 중 하나)
{ "text": "AI가 만든 글" }
{ "candidates": [ { "content": { "parts": [ { "text": "..." } ] } } ] }
```

`callProxy()` 에 로그인 토큰·크레딧 차감·사용량 기록을 붙이면 2단계 완성입니다.

## 6. 배포

### GitHub Pages (공개 주소)
- 주소: https://yesso6970-stack.github.io/miabooks-studio/
- 저장소: `yesso6970-stack/miabooks-studio` (Public), 브랜치 `main`, 폴더 `/ (root)`.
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
