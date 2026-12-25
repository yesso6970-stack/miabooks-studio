/* ============================================================================
   미아북스 AI 출판 스튜디오 — js/pdfmaker.js
   「📄 PDF 전자책 완성기」 코어 (100% 브라우저 안에서 처리 · 서버 업로드 없음)

   · analyze(bytes)  : 원본 PDF 쪽수·첫 페이지 크기(mm·판형 이름) 읽기
   · build(opts)     : 원본 쪽 복사 + (스튜디오 앞표지 JPG, 맨 앞) + (전자책 판권지 JPG, 맨 뒤)
   · 쪽 크기는 원본 PDF 첫 페이지의 실제 포인트(pt) 크기를 그대로 씁니다.
     (A4면 A4, B5면 B5, A5면 A5)
   · 한글 글자가 깨지지 않도록 앞표지·판권지는 HTML5 Canvas에서 300dpi JPEG로 그려
     pdfDoc.embedJpg()로 넣습니다. (pdf-lib 기본 폰트는 한글을 못 그립니다.)

   의존: js/vendor/pdf-lib.min.js (pdf-lib 1.17.1, MIT) → window.PDFLib
   ========================================================================== */
(function (global) {
  'use strict';

  var PT_TO_MM = 25.4 / 72;

  // 자주 쓰는 판형 (가로·세로 어느 쪽이든 이름을 찾습니다)
  var PAPER_SIZES = [
    { name: 'A3', w: 297, h: 420 },
    { name: 'A4', w: 210, h: 297 },
    { name: 'A5', w: 148, h: 210 },
    { name: 'A6', w: 105, h: 148 },
    { name: 'B4', w: 257, h: 364 },
    { name: 'B5', w: 182, h: 257 },       // 스튜디오 B5 표준
    { name: 'B6', w: 128, h: 182 },
    { name: '신국판', w: 152, h: 225 },
    { name: '정방형', w: 200, h: 200 },
    { name: 'KDP 6×9', w: 152.4, h: 228.6 },
    { name: 'Letter', w: 215.9, h: 279.4 },
    { name: 'Legal', w: 215.9, h: 355.6 }
  ];

  function lib() {
    var L = global.PDFLib;
    if (!L || !L.PDFDocument) {
      var err = new Error('PDF 도구를 불러오지 못했어요. 페이지를 새로고침한 뒤 다시 시도해 주세요.');
      err.code = 'nolib';
      throw err;
    }
    return L;
  }

  function round1(v) { return Math.round(v * 10) / 10; }
  function isWhole(v) { return Math.abs(v - Math.round(v)) < 0.06; }
  function fmtMm(v) { return isWhole(v) ? String(Math.round(v)) : round1(v).toFixed(1); }

  function paperName(mmW, mmH) {
    var lo = Math.min(mmW, mmH), hi = Math.max(mmW, mmH);
    for (var i = 0; i < PAPER_SIZES.length; i++) {
      var p = PAPER_SIZES[i];
      var plo = Math.min(p.w, p.h), phi = Math.max(p.w, p.h);
      if (Math.abs(lo - plo) <= 1.5 && Math.abs(hi - phi) <= 1.5) return p.name;
    }
    return '';
  }

  /** 예: "210×297mm (A4)" — 판형 이름을 모르면 "210×297mm" */
  function sizeLabel(mmW, mmH) {
    var name = paperName(mmW, mmH);
    var base = fmtMm(mmW) + '×' + fmtMm(mmH) + 'mm';
    if (!name) return base;
    var landscape = mmW > mmH + 0.5;
    return base + ' (' + name + (landscape ? ' 가로' : '') + ')';
  }

  /** /Rotate가 90·270이면 보이는 쪽 크기는 가로·세로가 바뀝니다. */
  function visualSize(page) {
    var size = page.getSize();
    var angle = 0;
    try { angle = page.getRotation().angle || 0; } catch (e) { angle = 0; }
    angle = ((angle % 360) + 360) % 360;
    if (angle === 90 || angle === 270) return { w: size.height, h: size.width };
    return { w: size.width, h: size.height };
  }

  function friendlyLoadError(e) {
    var msg = String((e && e.message) || e || '');
    if (/encrypt/i.test(msg)) {
      var err1 = new Error('암호가 걸린 PDF예요. 암호를 푼 PDF를 다시 저장한 뒤 올려 주세요.');
      err1.code = 'encrypted';
      return err1;
    }
    var err2 = new Error('PDF 파일을 열지 못했어요. 올바른 PDF인지 확인해 주세요.');
    err2.code = 'badpdf';
    return err2;
  }

  /**
   * 원본 PDF 읽기 (파일을 수정하지 않고 쪽수·첫 페이지 크기만 확인)
   * @param {Uint8Array} bytes
   * @returns {Promise<{pageCount:number, ptW:number, ptH:number, mmW:number, mmH:number, paper:string, sizeLabel:string}>}
   */
  async function analyze(bytes) {
    var L = lib();
    var src;
    try {
      src = await L.PDFDocument.load(bytes, { updateMetadata: false });
    } catch (e) {
      throw friendlyLoadError(e);
    }
    var count = src.getPageCount();
    if (!count) {
      var err = new Error('쪽이 없는 PDF예요.');
      err.code = 'empty';
      throw err;
    }
    var sz = visualSize(src.getPage(0));
    var mmW = round1(sz.w * PT_TO_MM);
    var mmH = round1(sz.h * PT_TO_MM);
    return {
      pageCount: count,
      ptW: sz.w,
      ptH: sz.h,
      mmW: mmW,
      mmH: mmH,
      paper: paperName(mmW, mmH),
      sizeLabel: sizeLabel(mmW, mmH)
    };
  }

  /**
   * 완성 PDF 만들기
   * @param {object} opts
   * @param {Uint8Array} opts.pdfBytes        원본 PDF 바이트
   * @param {object} opts.options             { addCover, removeFirst, removeLast, addColophon }
   * @param {Uint8Array} [opts.coverJpeg]     스튜디오 앞표지 JPEG 바이트 (addCover일 때)
   * @param {Uint8Array} [opts.colophonJpeg]  전자책 판권지 JPEG 바이트 (addColophon일 때)
   * @param {object} [opts.meta]              { title, author }
   * @returns {Promise<{bytes:Uint8Array, pageCount:number, bodyCount:number, addedCount:number, mmW:number, mmH:number, sizeLabel:string}>}
   */
  async function build(opts) {
    var L = lib();
    var src;
    try {
      src = await L.PDFDocument.load(opts.pdfBytes, { updateMetadata: false });
    } catch (e) {
      throw friendlyLoadError(e);
    }

    var count = src.getPageCount();
    var o = opts.options || {};
    var removeFirst = !!o.removeFirst;
    var removeLast = !!o.removeLast;
    var addCover = !!o.addCover && !!(opts.coverJpeg && opts.coverJpeg.length);
    var addColophon = !!o.addColophon && !!(opts.colophonJpeg && opts.colophonJpeg.length);

    // 원본에서 남길 쪽 번호 (0부터)
    var start = removeFirst ? 1 : 0;
    var end = removeLast ? count - 1 : count; // 끝은 포함하지 않음
    var indices = [];
    for (var i = start; i < end; i++) indices.push(i);
    if (!indices.length) {
      var err = new Error('원본 쪽수가 모자라요. 빼기 옵션을 조정해 주세요.');
      err.code = 'nopages';
      throw err;
    }

    // 새로 붙이는 표지·판권지 쪽은 원본 첫 페이지의 실제 크기를 그대로 씁니다.
    var firstSz = visualSize(src.getPage(0));
    var pageW = firstSz.w;
    var pageH = firstSz.h;

    var out = await L.PDFDocument.create();

    // 1) 스튜디오 앞표지 (맨 앞)
    if (addCover) {
      var coverImg = await out.embedJpg(opts.coverJpeg);
      var coverPage = out.addPage([pageW, pageH]);
      coverPage.drawImage(coverImg, { x: 0, y: 0, width: pageW, height: pageH });
    }

    // 2) 원본 쪽 복사 (원본의 크기·회전·내용 그대로)
    var copied = await out.copyPages(src, indices);
    for (var c = 0; c < copied.length; c++) out.addPage(copied[c]);

    // 3) 전자책 판권지 (맨 뒤)
    if (addColophon) {
      var colImg = await out.embedJpg(opts.colophonJpeg);
      var colPage = out.addPage([pageW, pageH]);
      colPage.drawImage(colImg, { x: 0, y: 0, width: pageW, height: pageH });
    }

    // 문서 정보(제목·지은이·만든 도구)
    var meta = opts.meta || {};
    try {
      if (meta.title) out.setTitle(String(meta.title));
      if (meta.author) out.setAuthor(String(meta.author));
      out.setCreator('미아북스 AI 출판 스튜디오');
      out.setProducer('미아북스 AI 출판 스튜디오 (pdf-lib)');
    } catch (e) {}

    var bytes = await out.save();
    var mmW = round1(pageW * PT_TO_MM);
    var mmH = round1(pageH * PT_TO_MM);
    return {
      bytes: bytes,
      pageCount: out.getPageCount(),
      bodyCount: indices.length,
      addedCount: (addCover ? 1 : 0) + (addColophon ? 1 : 0),
      mmW: mmW,
      mmH: mmH,
      sizeLabel: sizeLabel(mmW, mmH)
    };
  }

  global.StudioPdfMaker = {
    VERSION: '1.0.0',
    PAPER_SIZES: PAPER_SIZES,
    PT_TO_MM: PT_TO_MM,
    fmtMm: fmtMm,
    paperName: paperName,
    sizeLabel: sizeLabel,
    analyze: analyze,
    build: build
  };
})(window);
