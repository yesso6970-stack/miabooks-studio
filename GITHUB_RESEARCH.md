# GitHub 조사 노트 — 미아북스 AI 책 편집기 v3 (2026-12-23)

> 목적: 공개된 AI 책 편집기·교정·EPUB 생성 도구를 조사해 v3 개선 아이디어를 얻고,
> 규격·아이디어만 참고해 **코드는 전부 직접(clean-room) 작성**했습니다.
> GPL·AGPL·비공개 코드는 한 줄도 복사하지 않았습니다.

## 0. PubGrid · bookdamda · goldenbookai 확인 결과

| 이름 | 확인 내용 | 공개 GitHub 저장소 |
| --- | --- | --- |
| **PubGrid / bookdamda** (`bookdamda.com`) | 로그인 화면만 있는 비공개 서비스. 타이틀 `로그인 - bookdamda`, 문구 "내 글이 책이 되는 공간" | **없음** — `gh search repos` PubGrid / bookdamda / pubgrid 모두 0건, GitHub 사용자도 없음 |
| **goldenbookai** (`goldenbookai.co.kr`) | 상용 AI 전자책 제작 플랫폼(키워드→목차→원고, EPUB2 다운로드 안내) | **없음** — 저장소·사용자 검색 0건 |

→ 두 서비스 모두 비공개/상용이며 공개 코드가 없어서 참고할 소스는 없었습니다.
아래 공개 저장소들의 **기능 아이디어·규격**만 참고했습니다.

## 1. AI 책·원고 편집기

| 저장소 | ★ | 라이선스 | 참고한 기능 아이디어 |
| --- | --- | --- | --- |
| [yuanbw2025/storyforge](https://github.com/yuanbw2025/storyforge) | 1,115 | MIT | AI 결과는 후보로 먼저 보여 주고 **작성자 확인 후에만 반영**(→ 빠른 다듬기 `[원고에 적용]/[버리기]`), 버전 보호·복원(→ 스냅샷) |
| [EthanYoQ/Pagekin](https://github.com/EthanYoQ/Pagekin) | 3,487 | GPL-3.0 | "AI는 내 글을 덮어쓰지 않는다", 단락 비교 후 선택, 장 블루프린트·인물/설정 일관성(→ 용어·인물·문체 규칙 메모) — 아이디어만 참고 |
| [ExplosiveCoderflome/AI-Novel-Writing-Assistant](https://github.com/ExplosiveCoderflome/AI-Novel-Writing-Assistant) | 3,811 | AGPL-3.0 | 구조화된 장 기획·집필 워크플로 (코드 미참고) |
| [qnbs/WorldScript-Studio](https://github.com/qnbs/WorldScript-Studio) | 31 | MIT | 원고 편집기 + 캐릭터·세계관(용어) 메모를 함께 관리 |
| [parkjui92/paper-proofread](https://github.com/parkjui92/paper-proofread) | 8 | MIT | 한국어 원고 교정교열: 문단 경계로 나눠 점검, **위치·원문·수정안·사유 표**, 용어 혼용·표기 통일 점검 |
| [airoasting/book-publishing](https://github.com/airoasting/book-publishing) | 39 | Apache-2.0 | 한국어 책 제작 파이프라인, **어미 검사**·규칙 검사·검수 게이트 |
| [Sigil-Ebook/Sigil](https://github.com/Sigil-Ebook/Sigil) | 7,109 | GPL-3.0 | 데스크톱 EPUB 편집기 (기능 범위 참고만) |

## 2. 브라우저 EPUB · 인쇄 조판

| 저장소 | ★ | 라이선스 | 참고한 기능 아이디어 |
| --- | --- | --- | --- |
| [pagedjs/pagedjs](https://github.com/pagedjs/pagedjs) | 1,589 | MIT | CSS Paged Media(@page·여백)로 인쇄용 쪽 나눔 — 기존 인쇄 HTML의 `@page` 방식과 같은 계열 |
| [sqqihao/EPubBuilder](https://github.com/sqqihao/EPubBuilder) | 422 | MIT | 온라인 EPUB 편집기(장·목차 구조) |
| [crowdagger/epub-builder](https://github.com/crowdagger/epub-builder) | 169 | MPL-2.0 | Rust EPUB 생성 라이브러리 |
| [milmazz/bupe](https://github.com/milmazz/bupe) | 91 | Apache-2.0 | EPUB 3 생성·파싱 |
| [bbottema/js-epub-maker](https://github.com/bbottema/js-epub-maker) | 55 | MIT | JS로 EPUB 생성, 섹션 `epub:type`·목차(TOC)·랜드마크 구성 |
| [lelinhtinh/jEpub](https://github.com/lelinhtinh/jEpub) | 54 | ISC | 브라우저에서 도는 간단한 EPUB 빌더 (JSZip 의존 → 우리는 의존성 없이 직접 ZIP 구현) |
| [jugyo/eeepub](https://github.com/jugyo/eeepub) | 221 | MIT | Ruby EPUB 생성기 |
| [yms6328/epubaccvalidator](https://github.com/yms6328/epubaccvalidator) | 0 | — | 한국어 EPUB 접근성 검증기 |

### v3에 적용한 EPUB 3 구조
- `mimetype` **첫 항목·무압축(store)·여분 필드 없음** → `META-INF/container.xml` → `OEBPS/content.opf`
- `OEBPS/nav.xhtml`(EPUB 3 목차, `properties="nav"`) + `OEBPS/toc.ncx`(호환용)
- `OEBPS/text/titlepage.xhtml`(표제지) · `copyright.xhtml`(판권지) · 장별 `ch001.xhtml…`
- `OEBPS/css/style.css`, `dcterms:modified`, `urn:uuid` 식별자 + ISBN(있으면)
- ZIP 은 외부 라이브러리 없이 **store 방식 + CRC32** 를 직접 구현 → CDN·서버 없이 100% 오프라인

## 3. 한국어 교정·문체 점검

| 저장소 | ★ | 라이선스 | 참고한 기능 아이디어 |
| --- | --- | --- | --- |
| [parkjui92/paper-proofread](https://github.com/parkjui92/paper-proofread) | 8 | MIT | 반복 오류·용어 통일·표기 혼용 점검, 위치·사유 기록 |
| [textlint-ja/textlint-rule-preset-ai-writing](https://github.com/textlint-ja/textlint-rule-preset-ai-writing) | 1,170 | MIT | 일본어 AI 문체 패턴 규칙(반복 어미·상투 표현) → **반복 어미 TOP 5** |
| [hannut91/korean-spell-checker-vs-code](https://github.com/hannut91/korean-spell-checker-vs-code) | 16 | — | 한국어 맞춤법 검사기 연동 방식 참고 |
| [Kangdyu/korean-grammar-check-action](https://github.com/Kangdyu/korean-grammar-check-action) | 9 | — | 마크다운 한국어 문법 검사 GitHub Action |
| [jenalab-com/jena-kodic](https://github.com/jenalab-com/jena-kodic) | 0 | Apache-2.0 | Kiwi 기반 한국어 맞춤법·띄어쓰기 교정 층 |
| [guijinSON/Korean_Readability_Assessment](https://github.com/guijinSON/Korean_Readability_Assessment) | 0 | MIT | 한국어 가독성 평가 지표 → **긴 문장 경고·예상 독서/낭독 시간** |
| [junhyeok-dev/korean-readability](https://github.com/junhyeok-dev/korean-readability) | 0 | MIT | 한국어 가독성 점수 계산 |

### v3에 적용한 무료 품질 리포트 (서버·AI 호출 0회)
- **원고지 200자 매수**(공백 포함 글자수 ÷ 200) — 공모전 제출용
- **예상 독서 시간**(조용히 500자/분) · **낭독 시간**(소리 내어 300자/분)
- **긴 문장 경고**(80자 이상) — 목록을 누르면 그 줄로 커서 이동
- **자주 쓴 단어 TOP 5** / **반복 어미 TOP 5**(`~습니다`·`-ㅂ니다`·`~해요` 등, 문장 끝 비율)
- 한 가지 어미가 45% 이상이면 리듬 경고 문구
