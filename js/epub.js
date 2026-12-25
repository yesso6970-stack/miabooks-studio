/* ============================================================================
   미아북스 AI 책 편집기 v3 — js/epub.js
   ----------------------------------------------------------------------------
   서버·CDN 없이 브라우저에서 바로 만드는 EPUB 3 생성기 (100% 오프라인 동작).

   - ZIP 컨테이너: 저장(store, 무압축) 방식 + CRC32 를 직접 구현 (외부 라이브러리 0개)
   - mimetype 이 첫 번째 항목, 무압축으로 들어가야 EPUB 규격에 맞습니다.
   - 결과물: META-INF/container.xml, OEBPS/content.opf, OEBPS/nav.xhtml,
     OEBPS/toc.ncx, OEBPS/css/style.css, 표제지·판권지·장별 XHTML

   ※ 아이디어 참고: pagedjs/pagedjs (MIT), bbottema/js-epub-maker (MIT),
     lelinhtinh/jEpub (ISC), milmazz/bupe (Apache-2.0) — 코드는 모두 직접 작성.
   ========================================================================== */
(function (global) {
  'use strict';

  /* ------------------------------------------------------------ 문자열 도우미 */

  function xmlEsc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[m];
    });
  }

  function enc(text) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text);
    // 아주 오래된 브라우저용 대체 (UTF-8)
    var utf8 = unescape(encodeURIComponent(text));
    var arr = new Uint8Array(utf8.length);
    for (var i = 0; i < utf8.length; i++) arr[i] = utf8.charCodeAt(i);
    return arr;
  }

  function dataUrlBytes(dataUrl) {
    var m = String(dataUrl || '').match(/^data:([^;,]+)?(;base64)?,([\s\S]*)$/);
    if (!m) return new Uint8Array(0);
    if (m[2]) {
      var bin = atob(m[3]);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return bytes;
    }
    var txt = decodeURIComponent(m[3]);
    var out = new Uint8Array(txt.length);
    for (var j = 0; j < txt.length; j++) out[j] = txt.charCodeAt(j) & 255;
    return out;
  }

  function uuidLike(seed) {
    // crypto.randomUUID 가 있으면 그대로, 없으면 seed 기반 고정 UUID (RFC 4122 v4 형태)
    try {
      if (global.crypto && typeof global.crypto.randomUUID === 'function') return global.crypto.randomUUID();
    } catch (e) {}
    var h1 = 0x811c9dc5, h2 = 0x1b873593, h3 = 0xcc9e2d51, h4 = 0x85ebca6b;
    var s = String(seed || 'miabooks');
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
      h2 = Math.imul(h2 ^ c, 2246822519) >>> 0;
      h3 = Math.imul(h3 ^ c, 3266489917) >>> 0;
      h4 = Math.imul(h4 ^ c, 668265263) >>> 0;
    }
    function hex(n) { return ('00000000' + n.toString(16)).slice(-8); }
    var a = hex(h1), b = hex(h2), c2 = hex(h3), d = hex(h4);
    var v = a + b + c2 + d; // 32 hex
    var variant = ((parseInt(v.charAt(16), 16) & 0x3) | 0x8).toString(16);
    return v.slice(0, 8) + '-' + v.slice(8, 12) + '-4' + v.slice(13, 16) + '-' +
      variant + v.slice(17, 20) + '-' + v.slice(20, 32);
  }

  function pad2(n) { return String(n).padStart(2, '0'); }

  function isoDate(d) {
    var dt = d instanceof Date ? d : new Date();
    return dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate());
  }

  function isoStamp(d) {
    // EPUB 3 dcterms:modified는 현지 시각이 아니라 실제 UTC(ISO 8601, 초 단위 Z)여야 합니다.
    var dt = d instanceof Date ? d : new Date();
    return dt.toISOString().replace(/\.\d{3}Z$/, 'Z');
  }

  /* ------------------------------------------------------------ CRC32 + ZIP(store) */

  var CRC_TABLE = null;
  function crcTable() {
    if (CRC_TABLE) return CRC_TABLE;
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    CRC_TABLE = t;
    return t;
  }

  function crc32(bytes) {
    var t = crcTable();
    var crc = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) crc = t[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  /** files: [{name, data: Uint8Array}] — 들어온 순서 그대로 ZIP 에 기록 */
  function zipStore(files) {
    var now = new Date();
    var dosTime = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) & 0xFFFF;
    var dosDate = (((Math.max(1980, now.getFullYear()) - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xFFFF;

    var parts = [];
    var central = [];
    var offset = 0;
    var cdSize = 0;

    files.forEach(function (f) {
      var nameBytes = enc(f.name);
      var data = f.data;
      var crc = crc32(data);

      // Local file header (30 + name)
      var lh = new Uint8Array(30 + nameBytes.length);
      var dv = new DataView(lh.buffer);
      dv.setUint32(0, 0x04034b50, true);
      dv.setUint16(4, 20, true);      // version needed
      dv.setUint16(6, 0x0800, true);  // UTF-8 파일 이름
      dv.setUint16(8, 0, true);       // method 0 = store
      dv.setUint16(10, dosTime, true);
      dv.setUint16(12, dosDate, true);
      dv.setUint32(14, crc, true);
      dv.setUint32(18, data.length, true);
      dv.setUint32(22, data.length, true);
      dv.setUint16(26, nameBytes.length, true);
      dv.setUint16(28, 0, true);      // extra len
      lh.set(nameBytes, 30);

      parts.push(lh, data);

      // Central directory header (46 + name)
      var ch = new Uint8Array(46 + nameBytes.length);
      var cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);      // version made by
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);      // extra
      cv.setUint16(32, 0, true);      // comment
      cv.setUint16(34, 0, true);      // disk
      cv.setUint16(36, 0, true);      // internal attr
      cv.setUint32(38, 0, true);      // external attr
      cv.setUint32(42, offset, true); // local header offset
      ch.set(nameBytes, 46);

      central.push(ch);
      cdSize += ch.length;
      offset += lh.length + data.length;
    });

    // End of central directory (22)
    var eocd = new Uint8Array(22);
    var ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    var chunks = parts.concat(central, [eocd]);
    var total = 0;
    chunks.forEach(function (c) { total += c.length; });
    var out = new Uint8Array(total);
    var pos = 0;
    chunks.forEach(function (c) { out.set(c, pos); pos += c.length; });
    return out;
  }

  /* ------------------------------------------------------------ 원고 해석 */

  var RE_CH_WORD = /^제\s*\d+\s*장(?:\s|:|\.|\]|$)/;
  var RE_CH_EN = /^chapter\s+\d+\b/i;
  var RE_NUM_ITEM = /^(\d+)\.\s*(?!\d)\S/;
  var RE_SEC = /^(?:#{2,}\s+\S|\d+\.\d+\.?\s*\S)/;

  /**
   * 줄마다 "이 줄이 장(chapter) 제목인지"를 판정합니다.
   * - `# 제목`, `제1장 ...`, `Chapter 1 ...` → 항상 장 제목
   * - `1. 제목` 숫자 줄 → 바로 아래에 같은 번호의 절(`1.1 ...`)이나 본문이 이어질 때만 장 제목.
   *   `1. 사과` / `2. 배` 처럼 내용 없이 번호만 나열한 목록은 장 경계로 자르지 않습니다.
   * (js/app.js의 markManuscriptChapterLines와 같은 규칙)
   */
  function markChapterHeadLines(lines) {
    var n = lines.length;
    var mark = new Array(n);
    var i;
    for (i = 0; i < n; i++) mark[i] = false;
    // 원고에 명시적 장 제목(`# …`, `제N장`, `Chapter N`)이 하나라도 있으면
    // `N. …` 줄은 하위 절(`N.1 …`)이 뒤따르지 않는 한 일반 본문(번호 목록)으로 봅니다.
    var hasExplicit = false;
    for (i = 0; i < n; i++) {
      var tt = String(lines[i] == null ? '' : lines[i]).trim();
      if (tt && (/^#\s+\S/.test(tt) || RE_CH_WORD.test(tt) || RE_CH_EN.test(tt))) { hasExplicit = true; break; }
    }
    for (i = 0; i < n; i++) {
      var t = String(lines[i] == null ? '' : lines[i]).trim();
      if (!t) continue;
      if (/^#\s+\S/.test(t) || RE_CH_WORD.test(t) || RE_CH_EN.test(t)) { mark[i] = true; continue; }
      var m = RE_NUM_ITEM.exec(t);
      if (!m) continue;
      var no = m[1];
      // 명시적 장 제목이 있는 원고에서는 `N. …` 줄이 `N.1 …` 절을 거느릴 때만 장 제목입니다.
      // ("1. 첫 번째 포인트 / 설명이 붙어 있습니다" 같은 번호 목록을 장으로 오인하지 않게 합니다.)
      if (hasExplicit) {
        var je = i + 1;
        while (je < n && !String(lines[je] == null ? '' : lines[je]).trim()) je++;
        if (je < n && new RegExp('^' + no + '\\.\\d+\\.?\\s*\\S').test(String(lines[je]).trim())) mark[i] = true;
        continue;
      }
      // (0) 바로 위(빈 줄 제외 직전 비공백 줄)가 (N-1). 번호 목록 항목이면 이 줄도 목록의 연속입니다.
      //     "1. 사과 / 2. 배 / (빈 줄) / 오늘은 기분이 좋다." 에서 '2. 배'가 장 제목으로 잘못 잡히지 않게 합니다.
      var k = i - 1;
      while (k >= 0 && !String(lines[k] == null ? '' : lines[k]).trim()) k--;
      if (k >= 0) {
        var pm = RE_NUM_ITEM.exec(String(lines[k]).trim());
        if (pm && parseInt(pm[1], 10) === parseInt(no, 10) - 1) continue;
      }
      var j = i + 1;
      while (j < n && !String(lines[j] == null ? '' : lines[j]).trim()) j++;
      if (j >= n) continue;
      var next = String(lines[j]).trim();
      // (1) 같은 번호의 절(1.1 ...)이 이어지면 장 제목
      if (new RegExp('^' + no + '\\.\\d+\\.?\\s*\\S').test(next)) { mark[i] = true; continue; }
      // (2) 다음 줄이 또 다른 번호 항목·목록 기호·다른 제목이면 일반 목록으로 봅니다. (1. 사과 / 2. 배)
      if (RE_NUM_ITEM.test(next)) continue;
      if (/^(?:[-*•·]\s+|\d+[)\]]\s*\S)/.test(next)) continue;
      if (/^#\s+\S/.test(next) || RE_CH_WORD.test(next) || RE_CH_EN.test(next)) continue;
      if (/^#{2,}\s+\S/.test(next) || /^\d+\.\d+\.?\s*\S/.test(next)) continue;
      // (3) 바로 아래에 본문이 이어지면 장 제목
      mark[i] = true;
    }
    return mark;
  }

  function parseChapters(manuscript) {
    var lines = String(manuscript || '').split(/\r?\n/);
    var headMark = markChapterHeadLines(lines);
    var chapters = [];
    var cur = null;

    lines.forEach(function (raw, idx) {
      var t = raw.trim();
      if (!t) { if (cur) cur.lines.push(''); return; }
      if (headMark[idx]) {
        if (cur) chapters.push(cur);
        cur = { title: t.replace(/^#\s+/, '').trim(), lines: [] };
        return;
      }
      if (!cur) cur = { title: '본문', lines: [], untitled: true };
      cur.lines.push(raw);
    });
    if (cur) chapters.push(cur);

    chapters = chapters.filter(function (c) { return c.title || c.lines.join('').trim(); });
    if (!chapters.length) {
      chapters = [{ title: '본문', lines: [], untitled: true }];
    }
    return chapters;
  }

  function chapterBodyXhtml(ch) {
    var out = [];
    var hasText = false;
    ch.lines.forEach(function (raw) {
      var t = raw.trim();
      if (!t) return;
      if (RE_SEC.test(t)) {
        out.push('      <h2 class="sec">' + xmlEsc(t.replace(/^#+\s+/, '')) + '</h2>');
        hasText = true;
        return;
      }
      // 일반 번호 목록(1. 사과 / 2. 배)은 본문 문단으로 둡니다.
      out.push('      <p>' + xmlEsc(t) + '</p>');
      hasText = true;
    });
    if (!hasText) out.push('      <p class="empty">(내용 없음)</p>');
    return out.join('\n');
  }

  /* ------------------------------------------------------------ XHTML 문서들 */

  var XHTML_NS = 'xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"';

  /** 책 언어(ko·en·ja·de…)에 맞춘 <html> 시작 태그 */
  function xhtmlOpen(lang) {
    var lg = xmlEsc(lang || 'ko');
    return '<html ' + XHTML_NS + ' xml:lang="' + lg + '" lang="' + lg + '">';
  }

  /** XHTML <head>. cssHref 는 이 문서에서 CSS 파일까지의 상대 경로입니다.
   *  OEBPS/text/*.xhtml → "../css/style.css", OEBPS/nav.xhtml → "css/style.css" */
  function head(title, cssHref) {
    return '<head>\n    <meta charset="utf-8"/>\n    <title>' + xmlEsc(title) + '</title>\n' +
      '    <link rel="stylesheet" type="text/css" href="' + xmlEsc(cssHref || '../css/style.css') + '"/>\n  </head>';
  }

  function coverXhtml(b, coverHref) {
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<!DOCTYPE html>',
      xhtmlOpen(b.lang),
      '  ' + head('표지'),
      '  <body class="cover-body">',
      '    <section class="cover" epub:type="cover">',
      '      <img src="../' + xmlEsc(coverHref) + '" alt="' + xmlEsc(b.title || '표지') + '"/>',
      '    </section>',
      '  </body>',
      '</html>'
    ].join('\n');
  }

  function titlePageXhtml(b) {
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<!DOCTYPE html>',
      xhtmlOpen(b.lang),
      '  ' + head(b.title || '제목 미정'),
      '  <body>',
      '    <section class="titlepage" epub:type="titlepage">',
      '      <p class="kicker">' + xmlEsc(b.publisher || '미아북스') + '</p>',
      '      <h1 class="book-title">' + xmlEsc(b.title || '제목 미정') + '</h1>',
      b.sub ? '      <p class="sub">' + xmlEsc(b.sub) + '</p>' : '',
      b.author ? '      <p class="author">' + xmlEsc(b.author) + ' 지음</p>' : '',
      '      <p class="pub">' + xmlEsc(b.publisher || '미아북스') + '</p>',
      '    </section>',
      '  </body>',
      '</html>'
    ].filter(Boolean).join('\n');
  }

  /* ------------------------------------------------------------ ISBN 검증 / 판권지 정리 */

  function isbnDigits(v) { return String(v == null ? '' : v).replace(/[\s\-–—]/g, '').toUpperCase(); }

  function isValidIsbn13(v) {
    var s = isbnDigits(v);
    if (!/^(978|979)\d{10}$/.test(s)) return false;
    var sum = 0;
    for (var i = 0; i < 13; i++) sum += (i % 2 === 0 ? 1 : 3) * (s.charCodeAt(i) - 48);
    return sum % 10 === 0;
  }

  function colophonIsbn(value, emptyText) {
    var raw = String(value == null ? '' : value).trim();
    if (!raw) return emptyText;
    return isValidIsbn13(raw) ? raw : '(미확인/오류)';
  }

  /**
   * 판권지의 ISBN 줄을 `종이책 ISBN:` / `전자책 ISBN:`으로 판본별 구분해 정리합니다.
   * (예전 형식 `ISBN(종이책) | …`도 함께 바꾸고, 형식이 틀린 값은 `(미확인/오류)`로 표기합니다.)
   */
  function normalizeColophonIsbns(text) {
    return String(text || '').split(/\r?\n/).map(function (line) {
      var t = line.trim();
      if (!t) return '';
      var m = /^(?:ISBN\s*\(\s*종이책\s*\)|종이책\s*ISBN)\s*[|:]\s*(.*)$/.exec(t);
      if (m) return '종이책 ISBN: ' + colophonIsbn(m[1], '발급 예정');
      m = /^(?:ISBN\s*\(\s*전자책\s*\)|전자책\s*ISBN)\s*[|:]\s*(.*)$/.exec(t);
      if (m) return m[1].trim() ? '전자책 ISBN: ' + colophonIsbn(m[1], '') : '';
      return line;
    }).filter(function (l) { return l && l.trim(); }).join('\n');
  }

  function copyrightXhtml(b) {
    var lines = normalizeColophonIsbns(b.colophonText).split(/\r?\n/).filter(function (l) { return l.trim(); });
    var ps = lines.map(function (l) {
      if (/^©/.test(l.trim())) return '      <p class="cp rights">' + xmlEsc(l.trim()) + '</p>';
      return '      <p class="cp">' + xmlEsc(l.trim()) + '</p>';
    }).join('\n');
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<!DOCTYPE html>',
      xhtmlOpen(b.lang),
      '  ' + head('판권'),
      '  <body>',
      '    <section class="colophon" epub:type="copyright-page">',
      '      <h1 class="colophon-title">판권</h1>',
      ps,
      '    </section>',
      '  </body>',
      '</html>'
    ].join('\n');
  }

  function chapterXhtml(ch, docTitle, lang) {
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<!DOCTYPE html>',
      xhtmlOpen(lang),
      '  ' + head(ch.title + ' — ' + docTitle),
      '  <body>',
      '    <section class="chapter" epub:type="chapter">',
      (ch.untitled ? '' : '      <h1 class="ch">' + xmlEsc(ch.title) + '</h1>'),
      chapterBodyXhtml(ch),
      '    </section>',
      '  </body>',
      '</html>'
    ].filter(function (l) { return l !== ''; }).join('\n');
  }

  function navXhtml(b, chapters, coverImage) {
    var items = chapters.map(function (ch, i) {
      return '      <li><a href="text/ch' + String(i + 1).padStart(3, '0') + '.xhtml">' + xmlEsc(ch.title) + '</a></li>';
    }).join('\n');
    var coverLandmark = coverImage
      ? '        <li><a epub:type="cover" href="text/cover.xhtml">표지</a></li>\n'
      : '';
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<!DOCTYPE html>',
      xhtmlOpen(b.lang),
      '  ' + head('목차', 'css/style.css'),
      '  <body>',
      '    <nav epub:type="toc" id="toc" role="doc-toc">',
      '      <h1>목차</h1>',
      '      <ol>',
      items,
      '      </ol>',
      '    </nav>',
      '    <nav epub:type="landmarks" hidden="hidden">',
      '      <h2>시작 위치</h2>',
      '      <ol>',
      coverLandmark + '        <li><a epub:type="titlepage" href="text/titlepage.xhtml">표제지</a></li>',
      '        <li><a epub:type="copyright-page" href="text/copyright.xhtml">판권지</a></li>',
      '        <li><a epub:type="bodymatter" href="text/ch001.xhtml">본문</a></li>',
      '      </ol>',
      '    </nav>',
      '  </body>',
      '</html>'
    ].join('\n');
  }

  function ncx(b, chapters, uid, coverImage) {
    var order = 0;
    var points = [];
    if (coverImage) {
      order += 1;
      points.push(
        '    <navPoint id="navPoint-' + order + '" playOrder="' + order + '">\n' +
        '      <navLabel><text>표지</text></navLabel>\n' +
        '      <content src="text/cover.xhtml"/>\n' +
        '    </navPoint>'
      );
    }
    order += 1;
    points.push(
      '    <navPoint id="navPoint-' + order + '" playOrder="' + order + '">\n' +
      '      <navLabel><text>표제지</text></navLabel>\n' +
      '      <content src="text/titlepage.xhtml"/>\n' +
      '    </navPoint>'
    );
    chapters.forEach(function (ch, i) {
      order += 1;
      points.push(
        '    <navPoint id="navPoint-' + order + '" playOrder="' + order + '">\n' +
        '      <navLabel><text>' + xmlEsc(ch.title) + '</text></navLabel>\n' +
        '      <content src="text/ch' + String(i + 1).padStart(3, '0') + '.xhtml"/>\n' +
        '    </navPoint>'
      );
    });
    var bookId = b.isbn ? b.isbn : ('urn:uuid:' + uid);
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1" xml:lang="' + xmlEsc(b.lang) + '">',
      '  <head>',
      '    <meta name="dtb:uid" content="' + xmlEsc(bookId) + '"/>',
      '    <meta name="dtb:depth" content="1"/>',
      '    <meta name="dtb:totalPageCount" content="0"/>',
      '    <meta name="dtb:maxPageNumber" content="0"/>',
      '  </head>',
      '  <docTitle><text>' + xmlEsc(b.title || '제목 미정') + '</text></docTitle>',
      '  <navMap>',
      points.join('\n'),
      '  </navMap>',
      '</ncx>'
    ].join('\n');
  }

  function contentOpf(b, chapters, uid, coverImage) {
    var items = [
      '    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
      '    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>',
      '    <item id="css" href="css/style.css" media-type="text/css"/>'
    ];
    if (coverImage) {
      items.push('    <item id="cover-image" href="' + xmlEsc(coverImage.href) + '" media-type="' + xmlEsc(coverImage.mime) + '" properties="cover-image"/>');
      items.push('    <item id="coverpage" href="text/cover.xhtml" media-type="application/xhtml+xml"/>');
    }
    items.push('    <item id="titlepage" href="text/titlepage.xhtml" media-type="application/xhtml+xml"/>');
    items.push('    <item id="copyright" href="text/copyright.xhtml" media-type="application/xhtml+xml"/>');
    var spine = [];
    if (coverImage) spine.push('    <itemref idref="coverpage"/>');
    spine.push('    <itemref idref="titlepage"/>');
    spine.push('    <itemref idref="copyright"/>');
    chapters.forEach(function (ch, i) {
      var id = 'ch' + String(i + 1).padStart(3, '0');
      items.push('    <item id="' + id + '" href="text/' + id + '.xhtml" media-type="application/xhtml+xml"/>');
      spine.push('    <itemref idref="' + id + '"/>');
    });

    // EPUB 3 식별자: 전자책 ISBN이 있으면 그것만, 없으면 urn:uuid:… 를 씁니다.
    // (종이책 ISBN은 EPUB에 넣지 않습니다 — app.js에서 전자책 ISBN만 넘깁니다.)
    var bookId = b.isbn ? b.isbn : ('urn:uuid:' + uid);
    var meta = [
      '    <dc:identifier id="pub-id">' + xmlEsc(bookId) + '</dc:identifier>'
    ];
    meta.push('    <dc:title id="main-title">' + xmlEsc(b.title || '제목 미정') + '</dc:title>');
    if (b.sub) {
      meta.push('    <dc:title id="subtitle">' + xmlEsc(b.sub) + '</dc:title>');
      meta.push('    <meta refines="#subtitle" property="title-type">subtitle</meta>');
    }
    if (b.author) meta.push('    <dc:creator id="creator">' + xmlEsc(b.author) + '</dc:creator>');
    meta.push('    <dc:language>' + xmlEsc(b.lang) + '</dc:language>');
    meta.push('    <dc:publisher>' + xmlEsc(b.publisher || '미아북스') + '</dc:publisher>');
    meta.push('    <dc:date>' + xmlEsc(b.date) + '</dc:date>');
    meta.push('    <dc:rights>' + xmlEsc(b.rights) + '</dc:rights>');
    if (b.genre) meta.push('    <dc:subject>' + xmlEsc(b.genre) + '</dc:subject>');
    if (b.description) meta.push('    <dc:description>' + xmlEsc(b.description) + '</dc:description>');
    meta.push('    <meta property="dcterms:modified">' + xmlEsc(b.modified) + '</meta>');

    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="pub-id" xml:lang="' + xmlEsc(b.lang) + '">',
      '  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">',
      meta.join('\n'),
      '  </metadata>',
      '  <manifest>',
      items.join('\n'),
      '  </manifest>',
      '  <spine toc="ncx">',
      spine.join('\n'),
      '  </spine>',
      '</package>'
    ].join('\n');
  }

  var STYLE_CSS = [
    'html { font-size: 100%; }',
    'body { margin: 0 1em; font-family: "Nanum Myeongjo", "Noto Serif KR", serif; line-height: 1.75; color: #111; }',
    'h1.ch { font-size: 1.5em; line-height: 1.4; margin: 1.2em 0 1.1em; page-break-before: always; }',
    'h2.sec { font-size: 1.15em; margin: 1.5em 0 0.45em; page-break-after: avoid; }',
    'p { margin: 0 0 0.7em; text-indent: 0; }',
    'p.subline { font-weight: bold; }',
    'p.empty { color: #888; }',
    '.titlepage { text-align: center; padding-top: 28%; }',
    '.titlepage .kicker { font-size: 0.85em; letter-spacing: 0.24em; color: #666; }',
    '.titlepage .book-title { font-size: 2em; line-height: 1.35; margin: 0.8em 0 0.6em; }',
    '.titlepage .sub { font-size: 1.05em; color: #444; }',
    '.titlepage .author { margin-top: 2.2em; }',
    '.titlepage .pub { margin-top: 4em; font-size: 0.85em; letter-spacing: 0.16em; color: #666; }',
    '.colophon { font-size: 0.9em; line-height: 1.9; page-break-before: always; }',
    '.colophon-title { font-size: 1.2em; margin: 1em 0 1em; letter-spacing: 0.08em; }',
    '.colophon p.cp { margin: 0 0 0.35em; }',
    '.colophon p.rights { margin-top: 1.2em; }',
    '.cover-body { margin: 0; padding: 0; }',
    '.cover { margin: 0; padding: 0; text-align: center; page-break-after: always; }',
    '.cover img { max-width: 100%; max-height: 100vh; object-fit: contain; }'
  ].join('\n');

  /* ------------------------------------------------------------ 조립 */

  /**
   * opts = {
   *   title, sub, author, publisher, genre, description,
   *   date (YYYY-MM-DD), isbn, rights, colophonText, manuscript
   * }
   * @returns {{ blob: Blob, fileName: string, chapters: number, files: string[] }}
   */
  function build(opts) {
    opts = opts || {};
    var now = new Date();
    var rawIsbn = String(opts.isbn || '').trim();
    var isbnValid = isValidIsbn13(rawIsbn);
    var b = {
      title: String(opts.title || '제목 미정').trim() || '제목 미정',
      sub: String(opts.sub || '').trim(),
      author: String(opts.author || '').trim(),
      publisher: String(opts.publisher || '미아북스').trim() || '미아북스',
      genre: String(opts.genre || '').trim(),
      description: String(opts.description || '').trim(),
      date: /^\d{4}-\d{2}-\d{2}$/.test(opts.date || '') ? opts.date : isoDate(now),
      // 검증(ISBN-13 체크디지트)을 통과한 전자책 ISBN만 dc:identifier에 씁니다.
      // 잘못된 값(000·abc 등)은 빈 값으로 두어 content.opf/ncx가 urn:uuid:…로 대체하게 합니다.
      isbn: isbnValid ? rawIsbn.replace(/[^0-9Xx\-]/g, '').trim() : '',
      lang: (function (v) {
        var s = String(v || '').trim();
        return /^[a-zA-Z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/.test(s) ? s : 'ko';
      })(opts.language),
      rights: String(opts.rights || '').trim() || '© ' + now.getFullYear() + ' ' + (opts.author || '지은이') + '. All rights reserved. 무단 복제·배포·상업적 이용·AI 학습을 금지합니다.',
      modified: isoStamp(now),
      colophonText: opts.colophonText || ''
    };
    var uid = uuidLike([b.title, b.author, b.date, String(opts.manuscript || '').length].join('|'));

    var chapters = parseChapters(opts.manuscript);
    var docTitle = b.title;

    var coverImage = null;
    var coverOpt = opts.coverImage;
    if (coverOpt && coverOpt.dataUrl) {
      var cBytes = dataUrlBytes(coverOpt.dataUrl);
      if (cBytes && cBytes.length) {
        var ext = coverOpt.ext === 'png' ? 'png' : 'jpg';
        coverImage = {
          name: 'OEBPS/images/cover.' + ext,
          href: 'images/cover.' + ext,
          mime: coverOpt.mime || (ext === 'png' ? 'image/png' : 'image/jpeg'),
          bytes: cBytes
        };
      }
    }

    var files = [];
    // 1) mimetype — 반드시 첫 항목, 무압축(store), 여분 필드 없음
    files.push({ name: 'mimetype', data: enc('application/epub+zip') });
    files.push({
      name: 'META-INF/container.xml',
      data: enc([
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">',
        '  <rootfiles>',
        '    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>',
        '  </rootfiles>',
        '</container>'
      ].join('\n'))
    });
    files.push({ name: 'OEBPS/content.opf', data: enc(contentOpf(b, chapters, uid, coverImage)) });
    files.push({ name: 'OEBPS/nav.xhtml', data: enc(navXhtml(b, chapters, coverImage)) });
    files.push({ name: 'OEBPS/toc.ncx', data: enc(ncx(b, chapters, uid, coverImage)) });
    files.push({ name: 'OEBPS/css/style.css', data: enc(STYLE_CSS) });
    if (coverImage) {
      files.push({ name: coverImage.name, data: coverImage.bytes });
      files.push({ name: 'OEBPS/text/cover.xhtml', data: enc(coverXhtml(b, coverImage.href)) });
    }
    files.push({ name: 'OEBPS/text/titlepage.xhtml', data: enc(titlePageXhtml(b)) });
    files.push({ name: 'OEBPS/text/copyright.xhtml', data: enc(copyrightXhtml(b)) });
    chapters.forEach(function (ch, i) {
      files.push({
        name: 'OEBPS/text/ch' + String(i + 1).padStart(3, '0') + '.xhtml',
        data: enc(chapterXhtml(ch, docTitle, b.lang))
      });
    });

    var zipBytes = zipStore(files);
    var blob = new Blob([zipBytes], { type: 'application/epub+zip' });
    return {
      blob: blob,
      bytes: zipBytes,
      uid: uid,
      chapters: chapters.length,
      hasCover: !!coverImage,
      isbnFallback: !!rawIsbn && !isbnValid,
      files: files.map(function (f) { return f.name; })
    };
  }

  global.MiaEpub = {
    build: build,
    crc32: crc32,
    zipStore: zipStore,
    parseChapters: parseChapters,
    markChapterHeadLines: markChapterHeadLines,
    isValidIsbn13: isValidIsbn13
  };
})(window);
