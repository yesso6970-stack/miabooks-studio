/* ============================================================================
   미아북스 AI 출판 스튜디오 — js/app.js
   화면 조작·품질 리포트·빠른 다듬기·스냅샷·출간·유통·내보내기 전부.
   AI는 js/aiClient.js, EPUB 은 js/epub.js 를 통해서만 부릅니다.
   ========================================================================== */
(function () {
  'use strict';

  var AI = window.AIClient;
  var LIC = window.StudioLicense;

  // 이용권 코드 잠금 (js/license.js): 없으면 모달을 열고 false — 실제 AI 실행·파일 내려받기만 잠급니다.
  function requireLicense(feature) {
    return LIC ? LIC.require(feature) : true;
  }

  /* ------------------------------------------------------------- 도우미 */

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function on(el, ev, fn) { if (el) el.addEventListener(ev, fn); }
  function byId(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }

  function num(v, d) {
    var n = parseFloat(v);
    return isFinite(n) ? n : d;
  }

  function clamp(n, a, b) { return Math.min(b, Math.max(a, n)); }

  function uid() { return 'x' + Math.random().toString(36).slice(2, 9); }

  function debounce(fn, ms) {
    var t = null;
    return function () {
      var args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms);
    };
  }

  var toastTimer = null;
  function toast(msg, isErr) {
    var t = byId('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.toggle('err', !!isErr);
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, isErr ? 5200 : 2600);
  }

  function copyText(text, okMsg) {
    var done = function (ok) {
      if (ok) toast(okMsg || '복사했어요');
      else toast('복사가 안 됐어요. 글자를 길게 눌러 직접 복사해 주세요.', true);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { fallbackCopy(text, done); });
      return;
    }
    fallbackCopy(text, done);
  }

  function fallbackCopy(text, cb) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.left = '-1000px';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    cb(ok);
  }

  function download(filename, content, mime) {
    var blob = (typeof Blob !== 'undefined' && content instanceof Blob)
      ? content
      : new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      URL.revokeObjectURL(url);
      if (a.parentNode) a.parentNode.removeChild(a);
    }, 1200);
  }

  function safeFileName(extra) {
    var base = (state.plan.title || '미아북스_원고').replace(/[\\/:*?"<>|\n\r\t]/g, '_').replace(/\s+/g, ' ').trim();
    if (base.length > 48) base = base.slice(0, 48);
    return base + (extra || '');
  }

  function setBusy(btn, busy, busyLabel) {
    if (!btn) return;
    if (busy) {
      if (!btn.dataset.origHtml) btn.dataset.origHtml = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = '<span class="spin" aria-hidden="true"></span>' + esc(busyLabel || '처리 중');
    } else {
      btn.disabled = false;
      if (btn.dataset.origHtml) {
        btn.innerHTML = btn.dataset.origHtml;
        delete btn.dataset.origHtml;
      }
    }
  }

  function setHint(el, msg, kind) {
    if (!el) return;
    el.textContent = msg;
    el.style.color = kind === 'err' ? 'var(--bad)' : (kind === 'ok' ? 'var(--ok)' : '');
  }

  /* ------------------------------------------------------------- 원고 글자 크기 (A− / A+) */

  var FONT_SIZE_KEY = 'miabooks_editor_font_size';
  var FONT_SIZE_MIN = 13, FONT_SIZE_MAX = 24, FONT_SIZE_DEFAULT = 15;

  function loadEditorFontSize() {
    try {
      var v = parseInt(localStorage.getItem(FONT_SIZE_KEY), 10);
      if (isFinite(v)) return clamp(v, FONT_SIZE_MIN, FONT_SIZE_MAX);
    } catch (e) {}
    return FONT_SIZE_DEFAULT;
  }

  var editorFontSize = loadEditorFontSize();

  function applyEditorFontSize() {
    document.documentElement.style.setProperty('--ms-font-size', editorFontSize + 'px');
    var ta = byId('f_manuscript');
    if (ta) ta.style.setProperty('--ms-font-size', editorFontSize + 'px');
    var val = byId('msFontSizeVal');
    if (val) val.textContent = editorFontSize + 'px';
    var minus = byId('btnFontMinus');
    var plus = byId('btnFontPlus');
    if (minus) minus.disabled = editorFontSize <= FONT_SIZE_MIN;
    if (plus) plus.disabled = editorFontSize >= FONT_SIZE_MAX;
  }

  function changeEditorFontSize(delta) {
    var next = clamp(editorFontSize + delta, FONT_SIZE_MIN, FONT_SIZE_MAX);
    if (next === editorFontSize) { applyEditorFontSize(); return; }
    editorFontSize = next;
    try { localStorage.setItem(FONT_SIZE_KEY, String(editorFontSize)); } catch (e) {}
    applyEditorFontSize();
  }

  /* ------------------------------------------------------------- 저장소 */

  var PROJECT_KEY = 'miabooks_editor_v2_project';
  var TAB_KEY = 'miabooks_editor_v2_tab';
  var SNAP_KEY = 'miabooks_editor_v3_snapshots';
  var MAX_SNAPS = 8;

  function blankState() {
    return {
      plan: {
        title: '', sub: '', author: '', publisher: '미아북스',
        genre: '실용서', tone: '친근한 구어체', chapters: 6,
        lang: 'ko',
        reader: '', targetPages: 160, keywords: '', note: '', styleMemo: ''
      },
      outline: [],
      outlineSource: '',
      manuscript: '',
      layout: {
        preset: 'A5', paper: '0.125', pages: 160, bleed: 3,
        fontSize: 10.5, lineH: 1.75,
        mIn: 20, mOut: 15, mTop: 18, mBot: 18,
        coverColor: '#500724', backText: '',
        coverTemplate: 'solid', coverAccent: '#D4AF37', coverTextColor: '#FFFDF8',
        coverFont: 'serif', coverTitleScale: 100, coverTitlePos: 'top',
        coverTitleAlign: 'left', coverAuthorPos: 'left', coverLogoPos: 'right', coverBarcodePos: 'left',
        coverImage: '', coverImageName: '', coverImageMode: 'front', coverImageDark: 0, coverImageIsFull: false,
        barcodeImage: '', barcodeImageName: ''
      },
      colophon: { date: '', price: '', isbnP: '', isbnE: '', reg: '', email: '' },
      checklist: {},
      publish: { checks: {} },
      suggestions: []
    };
  }

  var state = blankState();
  var meta = { aiVerified: false };

  function todayISO() {
    var d = new Date();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
  }

  var saveBadgeTimer = null;
  function markSaved() {
    var el = byId('saveBadge');
    if (!el) return;
    var d = new Date();
    el.textContent = '자동 저장 ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    clearTimeout(saveBadgeTimer);
    saveBadgeTimer = setTimeout(function () { }, 1000);
  }

  var quotaWarned = false;
  function handleQuotaError() {
    if (quotaWarned) return;
    quotaWarned = true;
    toast('표지 이미지가 커서 브라우저 자동 저장(localStorage) 공간이 모자랄 수 있어요. 화면에는 그대로 남아 있으니 [5번 → 프로젝트 JSON 저장]으로 파일로도 보관해 주세요.', true);
  }

  function tryPersist() {
    try {
      localStorage.setItem(PROJECT_KEY, JSON.stringify(serializeProject()));
      markSaved();
      quotaWarned = false;
      return true;
    } catch (e) {
      handleQuotaError();
      return false;
    }
  }

  var persistProject = debounce(function () {
    tryPersist();
  }, 400);

  function save(immediate) {
    if (document.getElementById('panel-publish')) renderPublish();
    if (immediate) {
      tryPersist();
      return;
    }
    persistProject();
  }

  function serializeProject() {
    return {
      tool: 'miabooks-editor-v2',
      version: 3,
      savedAt: new Date().toISOString(),
      plan: state.plan,
      outline: state.outline,
      outlineSource: state.outlineSource,
      manuscript: state.manuscript,
      layout: state.layout,
      colophon: state.colophon,
      checklist: state.checklist,
      publish: state.publish
    };
  }

  function applyProject(data) {
    if (!data || typeof data !== 'object') throw new Error('프로젝트 파일을 읽을 수 없어요.');
    if (data.tool && data.tool !== 'miabooks-editor-v2') throw new Error('이 편집기에서 만든 파일이 아니에요.');

    var base = blankState();
    var plan = Object.assign(base.plan, data.plan || {});
    var layout = Object.assign(base.layout, data.layout || {});
    var colophon = Object.assign(base.colophon, data.colophon || {});

    state.plan = plan;
    state.layout = layout;
    state.colophon = colophon;
    state.outline = Array.isArray(data.outline) ? data.outline.map(normalizeChapter) : [];
    state.outlineSource = typeof data.outlineSource === 'string' ? data.outlineSource : (state.outline.length ? 'file' : '');
    state.manuscript = typeof data.manuscript === 'string' ? data.manuscript : '';
    state.checklist = (data.checklist && typeof data.checklist === 'object') ? data.checklist : {};
    var pubRaw = (data.publish && typeof data.publish === 'object') ? data.publish.checks : null;
    state.publish = { checks: (pubRaw && typeof pubRaw === 'object') ? Object.assign({}, pubRaw) : {} };
    state.suggestions = [];
    if (typeof state.plan.styleMemo !== 'string') state.plan.styleMemo = '';
  }

  function restoreProject() {
    var raw = null;
    try { raw = localStorage.getItem(PROJECT_KEY); } catch (e) { raw = null; }
    if (!raw) return false;
    try {
      var data = JSON.parse(raw);
      applyProject(data);
      return true;
    } catch (e) {
      return false;
    }
  }

  /* ------------------------------------------------------------- 탭 */

  function switchTab(name) {
    var tab = document.querySelector('.tab[data-tab="' + name + '"]');
    if (!tab) return;
    $all('.tab').forEach(function (b) {
      var active = b === tab;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    $all('.panel').forEach(function (p) {
      p.classList.toggle('active', p.id === 'panel-' + name);
    });
    try { sessionStorage.setItem(TAB_KEY, name); } catch (e) {}
    if (name === 'layout') { renderCover(); }
    if (name === 'export') { updateExportStats(); renderPdfMakerWarnings(); if (byId('pdfCalcResult') && !byId('pdfCalcResult').hidden) renderPdfPreviewInfo(); }
    if (name === 'publish') { renderPublish(); }
    if (name === 'edit') { updateQuickTargetLabel(); }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ------------------------------------------------------------- AI 상태 UI */

  function renderAIStatus() {
    var summary = AI.getSummary();
    var el = byId('aiStatusBtn');
    var label = byId('aiStatusLabel');
    if (!el || !label) return;
    if (!summary.hasKey) {
      el.classList.remove('ok');
      label.textContent = '무료 AI 키 연결 필요';
      el.title = '눌러서 무료 AI 키를 연결해 보세요';
    } else {
      el.classList.add('ok');
      label.textContent = (meta.aiVerified ? 'AI 연결됨 · ' : 'AI 키 저장됨 · ') + summary.providerLabel;
      el.title = summary.providerLabel + ' · ' + summary.model + ' · ' + summary.maskedKey;
    }
    var cnt = byId('aiCallCount');
    if (cnt) cnt.textContent = String(AI.getCallCount());
  }

  /* ------------------------------------------------------------- AI 설정 모달 */

  function fillProviderSelect() {
    var sel = byId('aiProvider');
    if (!sel) return;
    sel.innerHTML = Object.keys(AI.PROVIDERS).map(function (k) {
      var p = AI.PROVIDERS[k];
      return '<option value="' + k + '">' + esc(p.label) + '</option>';
    }).join('');
  }

  function fillModelSelect(providerId) {
    var sel = byId('aiModel');
    if (!sel) return;
    var prov = AI.getProvider(providerId);
    var cfg = AI.getConfig();
    sel.innerHTML = prov.models.map(function (m) {
      return '<option value="' + esc(m.id) + '">' + esc(m.label) + '</option>';
    }).join('');
    var wanted = (providerId === cfg.provider && cfg.model) ? cfg.model : prov.models[0].id;
    var exists = prov.models.some(function (m) { return m.id === wanted; });
    sel.value = exists ? wanted : prov.models[0].id;
  }

  function syncModalFromConfig() {
    var cfg = AI.getConfig();
    fillProviderSelect();
    byId('aiProvider').value = cfg.provider;
    fillModelSelect(cfg.provider);
    byId('aiModel').value = cfg.model;
    byId('aiKey').value = (cfg.keys && cfg.keys[cfg.provider]) || '';
    byId('aiKey').type = 'password';
    byId('btnToggleKey').textContent = '보기';
    byId('btnToggleKey').setAttribute('aria-pressed', 'false');
    byId('aiKey').placeholder = AI.getProvider(cfg.provider).keyHint;
    updateGuideVisibility(cfg.provider);
    var result = byId('aiTestResult');
    result.className = 'test-result hidden';
    result.textContent = '';
    renderAIStatus();
  }

  function updateGuideVisibility(providerId) {
    byId('geminiGuide').hidden = providerId !== 'gemini';
    byId('openaiGuide').hidden = providerId !== 'openai';
    byId('anthropicGuide').hidden = providerId !== 'anthropic';
  }

  var lastFocused = null;

  function openAIModal() {
    lastFocused = document.activeElement;
    syncModalFromConfig();
    var modal = byId('aiModal');
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    setTimeout(function () { byId('aiKey').focus(); }, 40);
  }

  function closeAIModal() {
    var modal = byId('aiModal');
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    syncBodyScrollLock();
    if (lastFocused && typeof lastFocused.focus === 'function') lastFocused.focus();
  }

  /* ------------------------------------------------------------- 약관·정책 모달 */

  var LEGAL_MODALS = { terms: 'legalModalTerms', privacy: 'legalModalPrivacy', copyright: 'legalModalCopyright' };

  function openLegalModal(kind) {
    var el = byId(LEGAL_MODALS[kind]);
    if (!el) return;
    el.hidden = false;
    document.body.style.overflow = 'hidden';
    var body = el.querySelector('.modal-body');
    if (body) body.scrollTop = 0;
    var closeBtn = el.querySelector('[data-legal-close]');
    if (closeBtn) setTimeout(function () { try { closeBtn.focus({ preventScroll: true }); } catch (e) { closeBtn.focus(); } }, 30);
  }

  function closeLegalModal(bd) {
    if (!bd || bd.hidden) return;
    bd.hidden = true;
    syncBodyScrollLock();
  }

  function closeAllLegalModals() {
    $all('.legal-backdrop').forEach(function (bd) { bd.hidden = true; });
    syncBodyScrollLock();
  }

  /* ------------------------------------------------------------- 첫 접속 환영 안내 */

  var WELCOME_KEY = 'miabooks_welcome_seen';

  function welcomeIsSeen() {
    try { return localStorage.getItem(WELCOME_KEY) === '1'; } catch (e) { return false; }
  }

  function syncBodyScrollLock() {
    var ids = ['welcomeModal', 'aiModal', 'legalModalTerms', 'legalModalPrivacy', 'legalModalCopyright'];
    var open = ids.some(function (id) { var el = byId(id); return !!el && !el.hidden; });
    document.body.style.overflow = open ? 'hidden' : '';
  }

  function openWelcomeModal() {
    var w = byId('welcomeModal');
    if (!w) return;
    var cb = byId('welcomeDontShow');
    if (cb) cb.checked = true;
    w.hidden = false;
    document.body.style.overflow = 'hidden';
    var body = w.querySelector('.modal-body');
    if (body) body.scrollTop = 0;
    var dlg = w.querySelector('.welcome-modal');
    if (dlg) setTimeout(function () { try { dlg.focus({ preventScroll: true }); } catch (e) { dlg.focus(); } }, 40);
  }

  function closeWelcomeModal(restoreFocus) {
    var w = byId('welcomeModal');
    if (!w || w.hidden) return;
    var cb = byId('welcomeDontShow');
    try {
      if (cb && cb.checked) localStorage.setItem(WELCOME_KEY, '1');
      else localStorage.removeItem(WELCOME_KEY);
    } catch (e) {}
    w.hidden = true;
    syncBodyScrollLock();
    if (restoreFocus !== false) {
      var opener = byId('btnOpenWelcome');
      if (opener) setTimeout(function () { try { opener.focus({ preventScroll: true }); } catch (e) {} }, 30);
    }
  }

  function maybeOpenWelcome() {
    if (!welcomeIsSeen()) openWelcomeModal();
  }

  function showTestResult(kind, text) {
    var el = byId('aiTestResult');
    el.className = 'test-result ' + kind;
    el.textContent = text;
  }

  function handleProviderChange() {
    var p = byId('aiProvider').value;
    AI.setProvider(p);
    fillModelSelect(p);
    byId('aiKey').value = (AI.getConfig().keys || {})[p] || '';
    byId('aiKey').placeholder = AI.getProvider(p).keyHint;
    updateGuideVisibility(p);
    var result = byId('aiTestResult');
    result.className = 'test-result hidden';
    result.textContent = '';
  }

  function saveKeyFromModal() {
    var p = byId('aiProvider').value;
    var m = byId('aiModel').value;
    var key = byId('aiKey').value.trim();
    AI.setProvider(p);
    AI.setModel(m);
    AI.saveKey(key);
    meta.aiVerified = false;
    renderAIStatus();
    if (!key) {
      toast('키를 비웠어요. 무료 AI 키 연결이 필요해요.', true);
      return;
    }
    toast('키를 이 브라우저에만 저장했어요. [연결 테스트]로 확인해 보세요.');
  }

  async function testKey() {
    var btn = byId('btnTestKey');
    var p = byId('aiProvider').value;
    var m = byId('aiModel').value;
    var key = byId('aiKey').value.trim();
    AI.setProvider(p);
    AI.setModel(m);
    if (key) AI.saveKey(key);

    if (!AI.hasKey()) {
      showTestResult('bad', '키가 비어 있어요. 위 칸에 API 키를 붙여 넣어 주세요.');
      return;
    }

    setBusy(btn, true, '확인 중');
    showTestResult('wait', '연결을 확인하고 있어요…');
    try {
      var res = await AI.testConnection();
      meta.aiVerified = true;
      showTestResult('ok', '연결됐어요! ' + res.provider + ' · ' + res.model + ' (약 ' + Math.max(1, Math.round(res.ms / 100) / 10) + '초)');
      toast('AI 연결 확인 완료!');
      renderAIStatus();
    } catch (e) {
      meta.aiVerified = false;
      showTestResult('bad', AI.friendlyMessage(e));
      renderAIStatus();
    } finally {
      setBusy(btn, false);
      var cnt = byId('aiCallCount');
      if (cnt) cnt.textContent = String(AI.getCallCount());
    }
  }

  function deleteKeyFromModal() {
    AI.clearKey();
    byId('aiKey').value = '';
    meta.aiVerified = false;
    var result = byId('aiTestResult');
    result.className = 'test-result hidden';
    result.textContent = '';
    renderAIStatus();
    toast('저장된 키를 지웠어요');
  }

  /* ------------------------------------------------------------- 1번 · 기획 */

  var PLAN_FIELDS = {
    f_title: 'title', f_sub: 'sub', f_author: 'author', f_publisher: 'publisher',
    f_genre: 'genre', f_tone: 'tone', f_chapters: 'chapters', f_lang: 'lang', f_reader: 'reader',
    f_targetPages: 'targetPages', f_keywords: 'keywords', f_note: 'note', f_styleMemo: 'styleMemo'
  };

  var LAYOUT_FIELDS = {
    l_preset: 'preset', l_paper: 'paper', l_pages: 'pages', l_bleed: 'bleed',
    l_fontSize: 'fontSize', l_lineH: 'lineH', l_mIn: 'mIn', l_mOut: 'mOut',
    l_mTop: 'mTop', l_mBot: 'mBot'
  };

  var COLOPHON_FIELDS = {
    k_date: 'date', k_price: 'price', k_isbnP: 'isbnP', k_isbnE: 'isbnE', k_reg: 'reg', k_email: 'email'
  };

  function readPlan() {
    var p = state.plan;
    p.title = byId('f_title').value.trim();
    p.sub = byId('f_sub').value.trim();
    p.author = byId('f_author').value.trim();
    p.publisher = byId('f_publisher').value.trim();
    p.genre = byId('f_genre').value;
    p.tone = byId('f_tone').value;
    p.chapters = clamp(Math.round(num(byId('f_chapters').value, 6)), 2, 20);
    p.lang = byId('f_lang') ? String(byId('f_lang').value || 'ko') : (p.lang || 'ko');
    p.reader = byId('f_reader').value.trim();
    p.targetPages = clamp(Math.round(num(byId('f_targetPages').value, 160)), 20, 800);
    p.keywords = byId('f_keywords').value.trim();
    p.note = byId('f_note').value.trim();
    p.styleMemo = byId('f_styleMemo') ? byId('f_styleMemo').value.trim() : '';
    return p;
  }

  /** 1번의 고정 용어·인물·문체 규칙 메모를 모든 AI 프롬프트에 공통으로 넣습니다. */
  function styleMemoBlock() {
    var m = String((state.plan && state.plan.styleMemo) || '').trim();
    if (!m) return '';
    return [
      '[고정 용어·인물·문체 규칙] (지은이가 정한 규칙 — 반드시 지키고 임의로 바꾸지 마세요)',
      m.slice(0, 1200)
    ].join('\n');
  }

  function readLayout() {
    var l = state.layout;
    l.preset = byId('l_preset').value;
    l.paper = byId('l_paper').value;
    l.pages = clamp(Math.round(num(byId('l_pages').value, 160)), 20, 900);
    l.bleed = clamp(Math.round(num(byId('l_bleed').value, 3) * 10) / 10, 0, 10);
    l.fontSize = clamp(num(byId('l_fontSize').value, 10.5), 8, 14);
    l.lineH = clamp(num(byId('l_lineH').value, 1.75), 1.2, 2.4);
    l.mIn = clamp(Math.round(num(byId('l_mIn').value, 20)), 5, 50);
    l.mOut = clamp(Math.round(num(byId('l_mOut').value, 15)), 5, 50);
    l.mTop = clamp(Math.round(num(byId('l_mTop').value, 18)), 5, 50);
    l.mBot = clamp(Math.round(num(byId('l_mBot').value, 18)), 5, 50);
    return l;
  }

  function readColophon() {
    var c = state.colophon;
    c.date = byId('k_date').value;
    c.price = byId('k_price').value.trim();
    c.isbnP = byId('k_isbnP').value.trim();
    c.isbnE = byId('k_isbnE').value.trim();
    c.reg = byId('k_reg').value.trim();
    c.email = byId('k_email').value.trim();
    return c;
  }

  function fillFormFromState() {
    Object.keys(PLAN_FIELDS).forEach(function (id) {
      var el = byId(id);
      if (el) el.value = state.plan[PLAN_FIELDS[id]];
    });
    Object.keys(LAYOUT_FIELDS).forEach(function (id) {
      var el = byId(id);
      if (el) el.value = state.layout[LAYOUT_FIELDS[id]];
    });
    Object.keys(COLOPHON_FIELDS).forEach(function (id) {
      var el = byId(id);
      if (el) el.value = state.colophon[COLOPHON_FIELDS[id]];
    });
    byId('f_manuscript').value = state.manuscript;
    byId('c_backText').value = state.layout.backText || '';
    $all('#swatches .swatch').forEach(function (sw) {
      sw.classList.toggle('active', sw.dataset.c === state.layout.coverColor);
    });
    syncCoverControls();
  }

  /* ------------------------------------------------------------- 목차 */

  function normalizeChapter(raw, idx) {
    var ch = raw && typeof raw === 'object' ? raw : { title: String(raw || '') };
    var sections = Array.isArray(ch.sections) ? ch.sections : [];
    return {
      id: ch.id || uid(),
      title: String(ch.title || (idx != null ? (idx + 1) + '장' : '')).replace(/^\s*\d+[.)]\s*/, '').trim(),
      summary: String(ch.summary || ''),
      sections: sections.map(function (s) {
        var t = (s && typeof s === 'object') ? (s.title || s.name || '') : s;
        return { id: uid(), title: String(t || '').replace(/^\s*\d+(\.\d+)*[.)]?\s*/, '').trim() };
      }).filter(function (s) { return s.title; }),
      drafted: !!ch.drafted,
      status: ch.status === 'working' ? '' : (ch.status || ''),
      error: ''
    };
  }

  function renderChapters() {
    var list = byId('chapterList');
    var tools = byId('outlineTools');
    var badge = byId('outlineBadge');

    if (!state.outline.length) {
      list.innerHTML = '<div class="empty-box" id="chapterEmpty">아직 목차가 없어요.<br>[AI 목차 자동 생성]을 누르면 장·절 목차가 여기에 생겨요.</div>';
      tools.classList.add('hidden');
      badge.textContent = '아직 없음';
      badge.className = 'badge';
      return;
    }

    tools.classList.remove('hidden');

    if (state.outlineSource === 'ai') {
      badge.textContent = 'AI 목차 · ' + state.outline.length + '장';
      badge.className = 'badge brand';
    } else if (state.outlineSource === 'sample') {
      badge.textContent = '샘플 목차 · ' + state.outline.length + '장';
      badge.className = 'badge warn';
    } else {
      badge.textContent = state.outline.length + '장';
      badge.className = 'badge';
    }

    var html = state.outline.map(function (ch, i) {
      var secHtml = ch.sections.map(function (s, si) {
        return '<div class="section-row">' +
          '<span class="section-bullet">' + (i + 1) + '.' + (si + 1) + '</span>' +
          '<input class="section-title" type="text" data-idx="' + i + '" data-sidx="' + si + '"' +
          ' value="' + esc(s.title) + '" placeholder="절 제목" aria-label="' + (i + 1) + '장 ' + (si + 1) + '절 제목">' +
          '<button type="button" class="icon-btn mini" data-act="delsec" data-idx="' + i + '" data-sidx="' + si + '" title="이 절 지우기" aria-label="이 절 지우기">✕</button>' +
          '</div>';
      }).join('');

      var statusText = '';
      var statusCls = '';
      if (ch.status === 'working') { statusText = 'AI가 쓰고 있어요…'; statusCls = ''; }
      else if (ch.status === 'error') { statusText = ch.error || '초안을 쓰지 못했어요'; statusCls = 'err'; }
      else if (ch.drafted) { statusText = '2번 원고에 들어감'; statusCls = 'ok'; }
      else { statusText = '아직 초안 없음'; }

      var gotoBtn = ch.drafted
        ? '<button type="button" class="btn xs ghost" data-act="goto" data-idx="' + i + '">2번에서 보기</button>'
        : '';

      return '<div class="chapter' + (ch.drafted ? ' drafted' : '') + (ch.status === 'working' ? ' working' : '') + '" data-idx="' + i + '">' +
        '<div class="chapter-head">' +
          '<span class="chapter-no">' + (i + 1) + '</span>' +
          '<input class="chapter-title" type="text" data-idx="' + i + '" value="' + esc(ch.title) + '"' +
          ' placeholder="' + (i + 1) + '장 제목" aria-label="' + (i + 1) + '장 제목">' +
          '<button type="button" class="icon-btn mini" data-act="up" data-idx="' + i + '" title="이 장을 위로 옮기기" aria-label="' + (i + 1) + '장 위로 옮기기"' + (i === 0 ? ' disabled' : '') + '>↑</button>' +
          '<button type="button" class="icon-btn mini" data-act="down" data-idx="' + i + '" title="이 장을 아래로 옮기기" aria-label="' + (i + 1) + '장 아래로 옮기기"' + (i === state.outline.length - 1 ? ' disabled' : '') + '>↓</button>' +
          '<button type="button" class="icon-btn mini" data-act="del" data-idx="' + i + '" title="이 장 지우기" aria-label="이 장 지우기">✕</button>' +
        '</div>' +
        '<div class="section-list">' + secHtml +
          '<button type="button" class="btn xs ghost" data-act="addsec" data-idx="' + i + '" style="align-self:flex-start;margin-top:2px;">+ 절 추가</button>' +
        '</div>' +
        '<div class="chapter-foot">' +
          '<button type="button" class="btn sm primary" data-act="draft" data-idx="' + i + '"' + (ch.status === 'working' ? ' disabled' : '') + '>' +
            (ch.status === 'working' ? '<span class="spin" aria-hidden="true"></span>쓰는 중' : (ch.drafted ? '다시 쓰기' : 'AI 초안 바로 쓰기')) +
          '</button>' +
          gotoBtn +
          '<span class="chapter-status ' + statusCls + '">' + esc(statusText) + '</span>' +
        '</div>' +
      '</div>';
    }).join('');

    list.innerHTML = html;
  }

  function applyOutline(chapters, source) {
    state.outline = chapters.map(normalizeChapter);
    state.outlineSource = source || 'ai';
    renderChapters();
    updateCoverTitles();
    save();
    if (state.outline.length) {
      toast(source === 'sample'
        ? '샘플 목차 ' + state.outline.length + '장을 만들었어요 · 샘플이 채워졌어요(AI 키 연결 시 맞춤 생성)'
        : 'AI 목차 ' + state.outline.length + '장을 만들었어요');
    }
  }

  function outlinePrompt(plan) {
    return [
      '아래 책 기획에 맞춰 목차를 설계해 주세요.',
      '',
      '- 책 제목: ' + (plan.title || '(미정)'),
      '- 부제: ' + (plan.sub || '(없음)'),
      '- 장르: ' + plan.genre,
      '- 문체: ' + plan.tone,
      '- 핵심 독자: ' + (plan.reader || '(미정)'),
      '- 본문 장 수: ' + plan.chapters + '장',
      '- 목표 쪽수: 약 ' + plan.targetPages + '쪽',
      '- 꼭 담을 내용: ' + (plan.keywords || '(없음)'),
      plan.note ? '- 참고 메모:\n' + plan.note.slice(0, 1500) : '',
      styleMemoBlock(),
      '',
      '[규칙]',
      '1. 본문 장 ' + plan.chapters + '개만 만드세요. 프롤로그·에필로그는 넣지 마세요.',
      '2. 장마다 절을 2~4개 넣으세요.',
      '3. 장 제목은 12자 안팎, 절 제목은 18자 안팎으로 짧고 구체적으로 쓰세요.',
      '4. 제목 앞에 번호(1., 2.)를 붙이지 마세요. 번호는 앱이 붙입니다.',
      '5. 같은 말을 반복하지 말고, 실제로 쓸 수 있는 내용만 담으세요.',
      '6. 독자가 이 목차만 봐도 책의 흐름을 알 수 있게 순서를 잡으세요.',
      '',
      '[출력] 아래 JSON 형식만, 설명 없이 출력하세요.',
      '{"chapters":[{"title":"장 제목","summary":"이 장에서 다루는 내용 한 줄","sections":["절 제목","절 제목"]}]}'
    ].filter(Boolean).join('\n');
  }

  var OUTLINE_SYSTEM = '당신은 대한민국 1인 출판사 미아북스의 기획 편집자입니다. 책 기획을 받아 실제로 쓸 수 있는 목차를 설계하고, 요청한 JSON만 출력합니다.';

  async function generateOutline() {
    if (!requireLicense('AI 목차 자동 생성')) return;
    var plan = readPlan();
    if (!plan.title) {
      toast('책 제목을 먼저 넣어 주세요', true);
      byId('f_title').focus();
      return;
    }
    var btn = byId('btnGenOutline');

    if (!AI.hasKey()) {
      applyOutline(SAMPLE_OUTLINE, 'sample');
      fillPlanIfEmpty(plan);
      if (!byId('f_manuscript').value.trim()) {
        byId('f_manuscript').value = SAMPLE_MANUSCRIPT;
        updateManuscriptViews();
      }
      setHint(byId('outlineHint'), '지금은 샘플 목차예요. 실제 AI가 만든 목차를 쓰려면 오른쪽 위 [AI 연결 설정]에서 무료 Gemini 키를 넣어 주세요.', 'err');
      toast('샘플이 채워졌어요(AI 키 연결 시 맞춤 생성)');
      return;
    }

    setBusy(btn, true, '목차 만드는 중');
    setHint(byId('outlineHint'), 'AI가 기획을 읽고 목차를 만들고 있어요…');
    try {
      var res = await AI.generate({
        system: OUTLINE_SYSTEM,
        prompt: outlinePrompt(plan),
        json: true,
        maxTokens: 2600,
        temperature: 0.7
      });
      var data = parseJsonLoose(res.text);
      var chapters = extractChapters(data);
      if (!chapters.length) {
        throw AI.AIError('parse', AI.MESSAGES.parse, '장을 찾지 못함');
      }
      chapters = chapters.slice(0, 20);
      applyOutline(chapters, 'ai');
      setHint(byId('outlineHint'), '마음에 안 드는 제목은 그 자리에서 고쳐 쓰세요. 장마다 [AI 초안 바로 쓰기]를 누르면 2번 원고로 들어가요.', 'ok');
    } catch (e) {
      setHint(byId('outlineHint'), '목차를 만들지 못했어요: ' + AI.friendlyMessage(e), 'err');
      handleAIError(e);
    } finally {
      setBusy(btn, false);
      renderAIStatus();
    }
  }

  function extractChapters(data) {
    var arr = null;
    if (Array.isArray(data)) arr = data;
    else if (data && Array.isArray(data.chapters)) arr = data.chapters;
    else if (data && Array.isArray(data.outline)) arr = data.outline;
    else if (data && Array.isArray(data.result)) arr = data.result;
    else if (data && data.chapters && typeof data.chapters === 'object') {
      arr = Object.keys(data.chapters).map(function (k) { return data.chapters[k]; });
    }
    if (!arr) return [];
    return arr.filter(function (c) { return c && (typeof c === 'string' || c.title || c.name); })
      .map(function (c, i) { return normalizeChapter(c, i); })
      .filter(function (c) { return c.title; });
  }

  function fillPlanIfEmpty(plan) {
    if (!plan.author) byId('f_author').value = '유서진';
    if (!plan.reader) byId('f_reader').value = 'AI가 처음인 4060세대와 1인 사업자';
    if (!plan.keywords) byId('f_keywords').value = '스마트폰 사진 정리, 병원·여행 예약, 정부 지원사업 찾기, 내 경험으로 책 쓰기';
    if (!plan.sub) byId('f_sub').value = '오늘 배워 바로 쓰는 생활 속 AI';
    readPlan();
    save();
  }

  function addChapter() {
    if (!state.outline.length) state.outlineSource = state.outlineSource || 'file';
    state.outline.push(normalizeChapter({ title: '', sections: [{ title: '' }, { title: '' }] }, state.outline.length));
    renderChapters();
    save();
    var inputs = $all('#chapterList .chapter-title');
    var last = inputs[inputs.length - 1];
    if (last) { last.focus(); last.select(); }
    toast('장을 하나 추가했어요');
  }

  function deleteChapter(i) {
    if (!state.outline[i]) return;
    state.outline.splice(i, 1);
    renderChapters();
    save();
    toast('장을 지웠어요');
  }

  function moveChapter(i, dir) {
    var j = i + dir;
    if (j < 0 || j >= state.outline.length) return;
    var tmp = state.outline[i];
    state.outline[i] = state.outline[j];
    state.outline[j] = tmp;
    renderChapters();
    save();
    toast((i + 1) + '장을 ' + (j + 1) + '장 자리로 옮겼어요');
  }

  function draftPrompt(plan, ch, idx, total) {
    var secList = ch.sections.length
      ? ch.sections.map(function (s, si) { return (idx + 1) + '.' + (si + 1) + '. ' + s.title; }).join('\n')
      : '(절 없이 한 편으로)';
    var target = Math.max(900, Math.round(plan.targetPages * 600 / Math.max(1, total) * 0.9));
    return [
      '아래 책의 ' + (idx + 1) + '장 원고를 새로 써 주세요.',
      '',
      '[책]',
      '- 제목: ' + (plan.title || '(미정)'),
      '- 부제: ' + (plan.sub || '(없음)'),
      '- 장르: ' + plan.genre,
      '- 문체: ' + plan.tone,
      '- 핵심 독자: ' + (plan.reader || '(미정)'),
      '- 꼭 담을 내용: ' + (plan.keywords || '(없음)'),
      styleMemoBlock(),
      '',
      '[이번 장]',
      '- ' + (idx + 1) + '장 제목: ' + (ch.title || '(제목 없음)'),
      ch.summary ? '- 이 장의 요점: ' + ch.summary : '',
      '- 절 목록:',
      secList,
      '',
      '[분량과 형식]',
      '- 약 ' + target + '자, 6~10문단.',
      '- 첫 줄부터 바로 본문을 쓰세요. 인사말, 제목 반복, "네, 알겠습니다" 같은 말은 넣지 마세요.',
      '- 절이 바뀌는 자리에만 "' + (idx + 1) + '.1. 절 제목" 형식의 줄을 넣고, 그 아래에 본문을 이어 쓰세요.',
      '- 문단은 빈 줄로 구분하세요.',
      '',
      '[원칙]',
      '- 읽는 사람이 바로 따라 할 수 있게 쉬운 말과 구체적인 예를 쓰세요.',
      '- 확인되지 않은 통계, 연구 결과, 실제 인물의 사례를 지어내지 마세요. 예시가 필요하면 "예를 들어"로 시작하는 가상의 상황을 쓰세요.',
      '- 주소, 전화번호, 생년월일 같은 개인정보는 절대 넣지 마세요.',
      '- 기존 책·블로그 문장을 베끼지 말고 100% 새로 쓰세요.'
    ].filter(Boolean).join('\n');
  }

  var DRAFT_SYSTEM = '당신은 대한민국 1인 출판사 미아북스의 대필 작가입니다. 지은이의 문체와 독자 눈높이에 맞춰, 실제로 책에 실을 수 있는 원고를 씁니다. 설명이나 머리말 없이 본문만 출력합니다.';

  async function draftChapter(i) {
    if (!requireLicense('AI 초안 바로 쓰기')) return;
    var ch = state.outline[i];
    if (!ch) return;
    var plan = readPlan();

    if (!AI.hasKey()) {
      toast('AI 키가 있어야 초안을 쓸 수 있어요. [AI 연결 설정]을 열어 주세요.', true);
      openAIModal();
      return;
    }
    if (ch.status === 'working') return;

    ch.status = 'working';
    ch.error = '';
    renderChapters();

    try {
      var res = await AI.generate({
        system: DRAFT_SYSTEM,
        prompt: draftPrompt(plan, ch, i, state.outline.length),
        maxTokens: 4096,
        temperature: 0.8
      });
      var body = normalizeDraftBody(res.text, i, ch);
      if (!body || body.length < 40) {
        throw AI.AIError('empty', 'AI가 쓴 내용이 너무 짧아요. 다시 시도해 주세요.');
      }
      upsertChapterDraft(i, ch, body);
      ch.drafted = true;
      ch.status = 'done';
      renderChapters();
      updateManuscriptViews();
      save(true);
      toast((i + 1) + '장 초안을 2번 원고에 넣었어요' + (res.truncated ? ' (분량이 길어 일부만 들어갔어요)' : ''));
    } catch (e) {
      ch.status = 'error';
      ch.error = AI.friendlyMessage(e);
      renderChapters();
      handleAIError(e);
    } finally {
      renderAIStatus();
    }
  }

  function normalizeDraftBody(text, chIdx, ch) {
    var t = String(text || '').replace(/^\uFEFF/, '').trim();
    if (!t) return '';
    t = t.replace(/^```[a-zA-Z]*\s*/m, '').replace(/```\s*$/m, '').trim();

    var lines = t.split(/\r?\n/);
    // AI가 장 제목을 그대로 다시 쓴 경우 첫 줄 제거
    while (lines.length && !lines[0].trim()) lines.shift();
    if (lines.length) {
      var first = lines[0].trim();
      var looksHeading = /^(#+\s*)/.test(first) ||
        new RegExp('^' + (chIdx + 1) + '\\.\\s*').test(first) ||
        /^제?\s*\d+\s*장/.test(first) ||
        (ch.title && first.replace(/^#+\s*/, '').trim() === ch.title);
      if (looksHeading && !/^\d+\.\d+/.test(first)) {
        lines.shift();
        while (lines.length && !lines[0].trim()) lines.shift();
      }
    }

    var secCount = 0;
    var out = lines.map(function (line) {
      var l = line.replace(/\s+$/, '');
      var m = l.match(/^\s*#{1,4}\s*(.+)$/);
      if (m) {
        secCount += 1;
        return (chIdx + 1) + '.' + secCount + '. ' + m[1].replace(/^\d+(\.\d+)*[.)]?\s*/, '').trim();
      }
      var m2 = l.match(/^\s*(\d+)\.(\d+)\.?\s*(.+)$/);
      if (m2) {
        secCount += 1;
        return (chIdx + 1) + '.' + secCount + '. ' + m2[3].trim();
      }
      return l;
    });

    return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  function chapterBoundaries(lines) {
    var bounds = [];
    lines.forEach(function (line, idx) {
      if (/^\s*\d+\.\s*(?!\d)/.test(line) || /^\s*#\s+\S/.test(line)) {
        bounds.push({ line: idx, num: parseInt(String(line).replace(/^\s*#?\s*(\d+)\..*$/, '$1'), 10) || null });
      }
    });
    return bounds;
  }

  function upsertChapterDraft(i, ch, body) {
    var head = (i + 1) + '. ' + (ch.title || (i + 1) + '장');
    var block = head + '\n\n' + body;
    var lines = state.manuscript.split('\n');
    var bounds = chapterBoundaries(lines);

    var target = null;
    for (var k = 0; k < bounds.length; k++) {
      if (bounds[k].num === i + 1) { target = bounds[k]; break; }
    }

    if (target) {
      var start = target.line;
      var end = lines.length;
      for (var j = k + 1; j < bounds.length; j++) { end = bounds[j].line; break; }
      // 앞뒤 빈 줄은 남겨 두기
      var before = lines.slice(0, start);
      var after = lines.slice(end);
      var newLines = before.concat(block.split('\n'));
      if (after.length) newLines = newLines.concat(['']);
      state.manuscript = newLines.concat(after).join('\n').replace(/\n{3,}/g, '\n\n');
    } else {
      var base = state.manuscript.replace(/\s+$/, '');
      state.manuscript = (base ? base + '\n\n' : '') + block + '\n';
    }
    byId('f_manuscript').value = state.manuscript;
  }

  function sendOutlineToEditor() {
    if (!state.outline.length) { toast('목차가 아직 없어요', true); return; }
    var lines = [];
    state.outline.forEach(function (ch, i) {
      lines.push((i + 1) + '. ' + (ch.title || (i + 1) + '장'));
      ch.sections.forEach(function (s, si) {
        lines.push((i + 1) + '.' + (si + 1) + '. ' + (s.title || ''));
      });
      lines.push('');
    });
    var text = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
    state.manuscript = state.manuscript && state.manuscript.trim() ? state.manuscript.trimEnd() + '\n\n' + text : text;
    byId('f_manuscript').value = state.manuscript;
    updateManuscriptViews();
    save();
    switchTab('edit');
    toast('목차를 2번 원고로 보냈어요');
  }

  /* ------------------------------------------------------------- 2번 · 원고 */

  function updateManuscriptViews() {
    parseManuscriptView();
    updateCoverTitles();
    updateExportStats();
  }

  /* --------- 장(章) 제목 판정 — 번호 목록과 구분 (js/epub.js와 같은 규칙) --------- */
  var RE_CH_WORD = /^제\s*\d+\s*장(?:\s|:|\.|\]|$)/;
  var RE_CH_EN = /^chapter\s+\d+\b/i;
  var RE_NUM_ITEM = /^(\d+)\.\s*(?!\d)\S/;

  /**
   * 줄마다 "이 줄이 장(chapter) 제목인지"를 판정합니다.
   * - `# 제목`, `제1장 ...`, `Chapter 1 ...` → 항상 장 제목
   * - `1. 제목` 숫자 줄 → 바로 아래에 같은 번호의 절(`1.1 ...`)이나 본문이 이어질 때만 장 제목.
   *   `1. 사과` / `2. 배` 처럼 내용 없이 번호만 나열한 목록은 장으로 자르지 않습니다.
   */
  function markManuscriptChapterLines(lines) {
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

  function parseManuscriptView() {
    var txt = byId('f_manuscript').value;
    state.manuscript = txt;

    var lines = txt.split(/\r?\n/);
    var marks = markManuscriptChapterLines(lines);
    var heads = [];
    var paras = 0;

    lines.forEach(function (raw, idx) {
      var l = raw.trim();
      if (!l) return;
      if (marks[idx]) heads.push({ lv: 1, text: l.replace(/^#\s+/, ''), line: idx });
      else if (/^#{2,}\s+\S/.test(l)) heads.push({ lv: 2, text: l.replace(/^#+\s+/, ''), line: idx });
      else if (/^\d+\.\d+\.?\s*\S/.test(l)) heads.push({ lv: 2, text: l, line: idx });
      else paras += 1;
    });

    var chars = txt.replace(/\r?\n/g, '').length;
    byId('stChars').textContent = chars.toLocaleString('ko-KR');
    byId('stParas').textContent = paras.toLocaleString('ko-KR');
    byId('stHeads').textContent = heads.length.toLocaleString('ko-KR');
    byId('stPages').textContent = Math.max(0, Math.ceil(chars / 600)) + '쪽';

    renderOutlineList(heads, lines);
    renderQuality();
    updateExportStats();
    refreshSuggestionLocations();
  }

  /* --------- 원고 품질 리포트 (무료·실시간) --------- */

  var QUALITY_LONG = 80;

  var QUALITY_STOP = {
    '그리고': 1, '그런데': 1, '하지만': 1, '그래서': 1, '그러면': 1, '그러나': 1, '또한': 1, '또는': 1, '및': 1, '등': 1,
    '것': 1, '수': 1, '때': 1, '중': 1, '더': 1, '또': 1, '잘': 1, '안': 1, '못': 1, '한': 1, '두': 1, '세': 1, '네': 1,
    '하나': 1, '둘': 1, '셋': 1, '이제': 1, '오늘': 1, '지금': 1, '다시': 1, '함께': 1, '모두': 1, '많은': 1, '어떤': 1,
    '이번': 1, '다음': 1, '가장': 1, '조금': 1, '바로': 1, '이미': 1, '아직': 1, '먼저': 1, '나중': 1, '물론': 1,
    '우리': 1, '여러분': 1, '저는': 1, '제가': 1, '내가': 1, '그것': 1, '이것': 1, '저것': 1, '정말': 1, '아주': 1, '너무': 1,
    '매우': 1, '위해': 1, '통해': 1, '대한': 1, '때문': 1, '있어요': 1, '있습니다': 1, '합니다': 1, '됩니다': 1, '입니다': 1,
    '습니다': 1, '해요': 1, '이에요': 1, '예요': 1, '없어요': 1, '없습니다': 1, '있었다': 1, '한다': 1, '된다': 1, '이다': 1,
    '였다': 1, '같다': 1, '보다': 1, '하다': 1, '되다': 1, '있는': 1, '없는': 1, '하는': 1, '되는': 1, '하고': 1, '되고': 1,
    '이런': 1, '그런': 1, '저런': 1, '여기': 1, '거기': 1, '저기': 1, '예를': 1, '들어': 1
  };

  var QUALITY_ENDINGS = [
    '습니다', '합니다', '입니다', '됩니다', '입니까', '습니까',
    '하세요', '이에요', '겠어요', '는군요', '더군요', '잖아요',
    '해요', '예요', '어요', '아요', '여요', '네요', '지요', '이죠', '하죠',
    '한다', '된다', '이다', '였다', '았다', '었다', '겠다', '있다', '없다', '같다', '보다', '군요',
    '죠', '요'
  ];

  function fmtDuration(sec) {
    sec = Math.max(0, Math.round(sec));
    if (sec < 60) return sec + '초';
    var m = Math.floor(sec / 60);
    var s = sec % 60;
    if (m >= 60) {
      var h = Math.floor(m / 60);
      m = m % 60;
      return h + '시간' + (m ? ' ' + m + '분' : '');
    }
    return m + '분' + (s ? ' ' + s + '초' : '');
  }

  function splitSentences(lineText) {
    // 3.5 같은 소수점은 문장 끝으로 보지 않습니다.
    var safe = lineText.replace(/(\d)\.(\d)/g, '$1\u2024$2');
    var out = [];
    var re = /[^.!?\u2026]+[.!?\u2026]+[”"')]*|[^.!?\u2026]+$/g;
    var m;
    while ((m = re.exec(safe)) !== null) {
      var t = m[0].replace(/\u2024/g, '.').trim();
      if (t.length >= 2) out.push(t);
    }
    return out;
  }

  function endingOf(sentence) {
    var t = String(sentence || '').replace(/[\s"'”’)\]}.,!?\u2026]+$/g, '');
    var m = t.match(/[가-힣]+$/);
    if (!m) return null;
    var word = m[0];
    for (var i = 0; i < QUALITY_ENDINGS.length; i++) {
      var e = QUALITY_ENDINGS[i];
      if (word.length >= e.length && word.slice(-e.length) === e) return e;
    }
    // ‘-ㅂ니다’(떠오릅니다·지칩니다 …)는 앞 글자 받침이 ㅂ(종성 17)인지로 판별
    if (word.length >= 3 && word.slice(-2) === '니다') {
      var code = word.charCodeAt(word.length - 3);
      if (code >= 0xAC00 && code <= 0xD7A3 && ((code - 0xAC00) % 28) === 17) return 'ㅂ니다';
    }
    return null;
  }

  function endingLabel(e) {
    return e === 'ㅂ니다' ? '습니다·ㅂ니다' : e;
  }

  function analyzeQuality(txt) {
    txt = String(txt || '');
    var lines = txt.split(/\r?\n/);
    var chars = txt.replace(/\r?\n/g, '').length;
    var bodyLines = [];

    lines.forEach(function (raw, idx) {
      var t = raw.trim();
      if (!t) return;
      if (/^#\s+\S/.test(t) || /^\d+\.\s*(?!\d)/.test(t)) return;
      if (/^#{2,}\s+\S/.test(t) || /^\d+\.\d+\.?\s*\S/.test(t)) return;
      bodyLines.push({ text: t, line: idx });
    });

    var sentences = [];
    bodyLines.forEach(function (bl) {
      splitSentences(bl.text).forEach(function (s) { sentences.push({ text: s, line: bl.line }); });
    });

    var longSentences = sentences.filter(function (s) { return s.text.length >= QUALITY_LONG; })
      .map(function (s) { return { text: s.text, len: s.text.length, line: s.line }; });

    // 반복 어미
    var endingCounts = Object.create(null);
    var endingFirst = Object.create(null);
    var endingTotal = 0;
    sentences.forEach(function (s) {
      var e = endingOf(s.text);
      if (!e) return;
      endingTotal += 1;
      endingCounts[e] = (endingCounts[e] || 0) + 1;
      if (endingFirst[e] == null) endingFirst[e] = s.line;
    });
    var topEndings = Object.keys(endingCounts).map(function (e) {
      return { e: e, c: endingCounts[e], line: endingFirst[e], pct: endingTotal ? Math.round(endingCounts[e] * 100 / endingTotal) : 0 };
    }).sort(function (a, b) { return b.c - a.c || b.e.length - a.e.length; }).slice(0, 5);

    // 자주 쓴 단어
    var wordCounts = Object.create(null);
    var wordFirst = Object.create(null);
    bodyLines.forEach(function (bl) {
      var toks = bl.text.match(/[가-힣A-Za-z]{2,}/g) || [];
      toks.forEach(function (w) {
        if (QUALITY_STOP[w]) return;
        if (w.length < 2) return;
        wordCounts[w] = (wordCounts[w] || 0) + 1;
        if (wordFirst[w] == null) wordFirst[w] = bl.line;
      });
    });
    var topWords = Object.keys(wordCounts).filter(function (w) { return wordCounts[w] >= 2; })
      .map(function (w) { return { w: w, c: wordCounts[w], line: wordFirst[w] }; })
      .sort(function (a, b) { return b.c - a.c || b.w.length - a.w.length; }).slice(0, 5);

    return {
      chars: chars,
      pages200: chars / 200,
      readSilentSec: chars / 500 * 60,
      readAloudSec: chars / 300 * 60,
      sentenceCount: sentences.length,
      longSentences: longSentences,
      topWords: topWords,
      topEndings: topEndings,
      endingTotal: endingTotal
    };
  }

  function qItemBtn(text, meta, line, title) {
    return '<button type="button" class="qitem" data-line="' + line + '" title="' + esc(title || '이 줄로 이동') + '">' +
      '<span class="qtext">' + esc(text) + '</span>' +
      '<span class="qmeta">' + esc(meta) + '</span>' +
      '</button>';
  }

  function renderQuality() {
    var box = byId('qPages200');
    if (!box) return;
    var q = analyzeQuality(byId('f_manuscript').value);

    byId('qPages200').textContent = (q.pages200 > 0 ? q.pages200.toFixed(1) : '0') + '매';
    byId('qRead').textContent = fmtDuration(q.readSilentSec);
    byId('qReadAloud').textContent = fmtDuration(q.readAloudSec);
    byId('qLongCount').textContent = q.longSentences.length.toLocaleString('ko-KR') + '개';

    if (q.longSentences.length) {
      byId('qLongList').innerHTML = q.longSentences.slice(0, 5).map(function (s) {
        var short = s.text.length > 34 ? s.text.slice(0, 34) + '…' : s.text;
        return qItemBtn(short, s.len + '자', s.line, '눌러서 이 문장이 있는 줄로 이동');
      }).join('') + (q.longSentences.length > 5 ? '<div class="qmore">외 ' + (q.longSentences.length - 5) + '개 더</div>' : '');
    } else {
      byId('qLongList').innerHTML = '<div class="muted">' + QUALITY_LONG + '자 넘는 긴 문장이 없어요.</div>';
    }

    if (q.topWords.length) {
      byId('qWordList').innerHTML = q.topWords.map(function (w) {
        return qItemBtn(w.w, w.c + '회', w.line, '눌러서 처음 나온 줄로 이동');
      }).join('');
    } else {
      byId('qWordList').innerHTML = '<div class="muted">두 번 이상 쓴 단어가 없어요.</div>';
    }

    if (q.topEndings.length) {
      byId('qEndingList').innerHTML = q.topEndings.map(function (e) {
        return qItemBtn(endingLabel(e.e), e.c + '회 · ' + e.pct + '%', e.line, '눌러서 처음 나온 문장 줄로 이동');
      }).join('');
    } else {
      byId('qEndingList').innerHTML = '<div class="muted">문장을 조금 더 쓰면 여기에 보여요.</div>';
    }

    var hint = byId('qHint');
    if (!q.chars) {
      hint.textContent = '원고를 넣으면 원고지 매수·예상 독서 시간·긴 문장·반복 단어를 바로 계산해요.';
      hint.style.color = '';
    } else if (q.topEndings.length && q.endingTotal >= 6 && q.topEndings[0].pct >= 45) {
      hint.textContent = '문장 끝맺음이 “' + endingLabel(q.topEndings[0].e) + '” 하나에 ' + q.topEndings[0].pct + '% 집중돼 있어요. 두세 가지로 섞으면 리듬이 살아나요.';
      hint.style.color = 'var(--warn)';
    } else if (q.longSentences.length) {
      hint.textContent = '긴 문장 ' + q.longSentences.length + '개를 눌러 그 줄로 이동해 한 번 끊어 보세요. 원고지 매수는 공백 포함 200자 기준이에요.';
      hint.style.color = '';
    } else {
      hint.textContent = '원고를 고치면 바로 다시 계산돼요. 원고지 매수는 공백 포함 200자 기준이에요.';
      hint.style.color = '';
    }
  }

  /* --------- 버전 스냅샷 --------- */

  var snaps = null;

  function loadSnaps() {
    if (snaps) return snaps;
    snaps = [];
    try {
      var raw = localStorage.getItem(SNAP_KEY);
      if (raw) {
        var arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          snaps = arr.filter(function (s) { return s && typeof s.text === 'string' && typeof s.at === 'number'; }).slice(0, MAX_SNAPS);
        }
      }
    } catch (e) { snaps = []; }
    return snaps;
  }

  function persistSnaps() {
    try { localStorage.setItem(SNAP_KEY, JSON.stringify(snaps || [])); } catch (e) {
      toast('스냅샷 저장 공간이 부족해요. 오래된 스냅샷을 지워 주세요.', true);
    }
  }

  function fmtSnapTime(ts) {
    var d = new Date(ts);
    return String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + ' ' +
      String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function saveSnapshot(auto, label) {
    var ta = byId('f_manuscript');
    var text = ta ? ta.value : (state.manuscript || '');
    if (!text.trim()) {
      if (!auto) toast('저장할 원고가 없어요', true);
      return false;
    }
    loadSnaps();
    if (snaps.length && snaps[0].text === text) {
      if (!auto) toast('방금 저장한 내용과 같아요');
      return false;
    }
    snaps.unshift({
      id: uid(),
      at: Date.now(),
      chars: text.replace(/\r?\n/g, '').length,
      title: state.plan.title || '',
      auto: !!auto,
      label: label || '',
      text: text
    });
    if (snaps.length > MAX_SNAPS) snaps = snaps.slice(0, MAX_SNAPS);
    persistSnaps();
    renderSnaps();
    if (!auto) toast('스냅샷을 저장했어요 (' + snaps[0].chars.toLocaleString('ko-KR') + '자)');
    return true;
  }

  function findSnapshot(id) {
    loadSnaps();
    for (var i = 0; i < snaps.length; i++) if (snaps[i].id === id) return snaps[i];
    return null;
  }

  function restoreSnapshot(id) {
    var s = findSnapshot(id);
    if (!s) return;
    saveSnapshot(true, '복원 전 자동 저장');
    byId('f_manuscript').value = s.text;
    state.manuscript = s.text;
    updateManuscriptViews();
    save(true);
    renderSnaps();
    toast('스냅샷을 복원했어요 (' + fmtSnapTime(s.at) + ' · ' + s.chars.toLocaleString('ko-KR') + '자)');
  }

  function deleteSnapshot(id) {
    loadSnaps();
    snaps = snaps.filter(function (s) { return s.id !== id; });
    persistSnaps();
    renderSnaps();
    toast('스냅샷을 지웠어요');
  }

  function renderSnaps() {
    var box = byId('snapList');
    if (!box) return;
    loadSnaps();
    var cnt = byId('snapCount');
    if (cnt) cnt.textContent = snaps.length + ' / ' + MAX_SNAPS;
    if (!snaps.length) {
      box.innerHTML = '<div class="muted">저장된 스냅샷이 없어요.</div>';
      return;
    }
    box.innerHTML = snaps.map(function (s) {
      return '<div class="snap" data-id="' + s.id + '">' +
        '<div class="snap-top">' +
          '<span class="snap-time">' + fmtSnapTime(s.at) + '</span>' +
          (s.auto ? '<span class="snap-tag auto">자동</span>' : '<span class="snap-tag">수동</span>') +
        '</div>' +
        '<div class="snap-meta">' + s.chars.toLocaleString('ko-KR') + '자' + (s.label ? ' · ' + esc(s.label) : '') + '</div>' +
        '<div class="snap-acts">' +
          '<button type="button" class="btn xs" data-act="restore" data-id="' + s.id + '">복원</button>' +
          '<button type="button" class="icon-btn mini" data-act="delsnap" data-id="' + s.id + '" title="이 스냅샷 지우기" aria-label="이 스냅샷 지우기">✕</button>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  /* --------- AI 빠른 다듬기 (인라인 변환) --------- */

  var QUICK_MAX = 6000;
  var QUICK_HINT_DEFAULT = '원고에서 글을 선택하면 그 부분을, 선택이 없으면 커서가 있는 장을 다듬어요. 결과는 먼저 확인한 뒤 [원고에 적용]을 눌러야 반영돼요.';
  var QUICK_SYSTEM = '당신은 대한민국 1인 출판사 미아북스의 편집자이자 대필 작가입니다. 지은이의 뜻과 문체를 지키면서 요청한 한 가지 일만 정확히 합니다. 설명이나 머리말, 따옴표 감싸기는 하지 말고 결과 본문만 출력합니다.';

  var QUICK_ACTIONS = {
    continue: { label: '이어 쓰기', mode: 'append' },
    easy: { label: '쉽게 풀기(4060용)', mode: 'replace' },
    shorten: { label: '문장 줄이기', mode: 'replace' },
    subhead: { label: '소제목 추천', mode: 'replace' }
  };

  var quickState = null;
  var quickBusy = false;

  function chapterRangeAt(text, pos) {
    var lines = text.split('\n');
    var starts = [];
    var acc = 0;
    lines.forEach(function (l) { starts.push(acc); acc += l.length + 1; });
    var cur = lines.length - 1;
    for (var i = 0; i < lines.length; i++) { if (starts[i] <= pos) cur = i; else break; }
    var head = -1;
    for (var j = cur; j >= 0; j--) {
      if (/^\s*(\d+\.\s*(?!\d)|#\s+\S)/.test(lines[j])) { head = j; break; }
    }
    if (head < 0) return null;
    var endLine = lines.length;
    for (var k = head + 1; k < lines.length; k++) {
      if (/^\s*(\d+\.\s*(?!\d)|#\s+\S)/.test(lines[k])) { endLine = k; break; }
    }
    var startPos = starts[head];
    var endPos = endLine < lines.length ? starts[endLine] : text.length;
    return { start: startPos, end: endPos, text: text.slice(startPos, endPos), label: lines[head].trim() };
  }

  function resolveQuickTarget() {
    var ta = byId('f_manuscript');
    var text = ta.value;
    if (!text.trim()) return { error: '원고가 비어 있어요. 먼저 원고를 넣어 주세요.' };
    var s = ta.selectionStart, e = ta.selectionEnd;
    if (typeof s === 'number' && typeof e === 'number' && e > s && (e - s) >= 10) {
      return { mode: 'selection', start: s, end: e, text: text.slice(s, e), label: '선택 구간 ' + (e - s).toLocaleString('ko-KR') + '자' };
    }
    // 커서를 어딘가에 두었을 때만 '현재 장'으로 좁힙니다. (커서가 맨 앞 0이면 전체 원고)
    if (typeof s === 'number' && s > 0 && e === s) {
      var cr = chapterRangeAt(text, s);
      if (cr && cr.text.trim().length >= 20) {
        return { mode: 'chapter', start: cr.start, end: cr.end, text: cr.text, label: cr.label };
      }
    }
    return { mode: 'all', start: 0, end: text.length, text: text, label: '전체 원고' };
  }

  function updateQuickTargetLabel() {
    var el = byId('quickTarget');
    if (!el) return;
    var t = resolveQuickTarget();
    var lbl = t.error ? '원고 없음' : (t.mode === 'all' ? '전체 원고' : t.label);
    if (lbl.length > 28) lbl = lbl.slice(0, 28) + '…';
    el.textContent = '대상: ' + lbl;
  }

  function quickPrompt(action, target) {
    var plan = state.plan;
    var ctx = [
      '[책]',
      '- 제목: ' + (plan.title || '(미정)'),
      '- 장르: ' + (plan.genre || ''),
      '- 문체: ' + (plan.tone || ''),
      '- 핵심 독자: ' + (plan.reader || '(미정)'),
      styleMemoBlock()
    ].filter(Boolean).join('\n');

    var body;
    if (action === 'continue') {
      var tail = target.text.length > 3000 ? target.text.slice(-3000) : target.text;
      body = [
        '아래 글의 바로 다음 내용을 자연스럽게 이어 써 주세요.', '',
        '[요청]',
        '1. 약 400~600자, 2~3문단 분량으로 이어 쓰세요.',
        '2. 앞 글의 문체·시제·호흡을 그대로 잇고, 새 장 제목이나 번호는 넣지 마세요.',
        '3. 마지막 문장을 반복하지 말고 바로 다음 문장부터 쓰세요.',
        '4. 지어낸 통계·연구 결과·실제 인물 사례는 쓰지 마세요. 예시가 필요하면 “예를 들어”로 시작하는 가상의 상황을 쓰세요.',
        '', '[이어 쓸 앞글]', '"""', tail, '"""'
      ].join('\n');
    } else if (action === 'easy') {
      body = [
        '아래 글을 4060 세대가 처음 읽어도 바로 이해되게 쉽게 풀어 써 주세요.', '',
        '[요청]',
        '1. 어려운 한자어·외래어·전문용어는 쉬운 우리말로 바꾸세요. (꼭 필요한 말은 괄호로 짧게 풀이)',
        '2. 40자를 넘는 긴 문장은 둘로 나누고, 한 문단은 3~4문장 안으로 정리하세요.',
        '3. 뜻과 사실, 예시, 숫자는 그대로 유지하고, 말투는 친근한 구어체(~해요)로 다듬으세요.',
        '4. 장·절 제목 줄(숫자나 #으로 시작하는 줄)은 바꾸지 말고 그대로 두세요.',
        '5. 다듬은 본문 전체만 출력하세요.',
        '', '[다듬을 글]', '"""', target.text, '"""'
      ].join('\n');
    } else if (action === 'shorten') {
      body = [
        '아래 글의 문장을 짧고 또렷하게 다듬어 주세요.', '',
        '[요청]',
        '1. 한 문장은 40자 안팎으로 줄이고, 길게 이어진 문장은 두 문장으로 나누세요.',
        '2. 군더더기, 겹치는 말, 습관적으로 반복되는 어미를 덜어 내세요.',
        '3. 내용과 사실, 고유명사, 말투는 그대로 유지하세요.',
        '4. 장·절 제목 줄(숫자나 #으로 시작하는 줄)은 바꾸지 말고 그대로 두세요.',
        '5. 다듬은 본문 전체만 출력하세요.',
        '', '[다듬을 글]', '"""', target.text, '"""'
      ].join('\n');
    } else {
      var chapNo = 1;
      var m = /^(\d+)\.\s/.exec(target.label || '');
      if (m) chapNo = parseInt(m[1], 10);
      body = [
        '아래 글(장 또는 구간)에 어울리는 소제목을 2~4개 넣어 주세요.', '',
        '[요청]',
        '1. 본문 문단은 한 글자도 바꾸지 말고 그대로 두세요.',
        '2. 소제목을 넣을 문단 묶음 앞에 새 줄로 "' + chapNo + '.1. 소제목" 형식의 줄을 추가하세요. (순번은 1부터)',
        '3. 소제목은 18자 안팎으로 짧고 구체적으로 쓰세요. 번호 외에 기호는 넣지 마세요.',
        '4. 첫 줄의 장 제목 줄(예: "' + chapNo + '. 제목")은 바꾸지 말고 그대로 두세요.',
        '5. 결과 본문 전체만 출력하세요.',
        '', '[글]', '"""', target.text, '"""'
      ].join('\n');
    }
    return ctx + '\n\n' + body;
  }

  function cleanQuickText(text) {
    var t = String(text || '').replace(/^\uFEFF/, '').trim();
    t = t.replace(/^```[a-zA-Z]*\s*/m, '').replace(/```\s*$/m, '').trim();
    if (/^"""[\s\S]*"""$/.test(t)) t = t.slice(3, -3).trim();
    return t.replace(/\n{3,}/g, '\n\n').trim();
  }

  function showQuickResult() {
    if (!quickState) return;
    var box = byId('quickResultBox');
    byId('quickResultTitle').textContent = quickState.label + ' · 대상: ' + quickState.targetLabel;
    byId('quickResultText').textContent = quickState.result;
    var newChars = quickState.result.replace(/\s+/g, '').length;
    byId('quickResultNote').textContent = quickState.mode === 'append'
      ? '적용하면 대상 끝에 이어 붙어요. (새 내용 ' + newChars.toLocaleString('ko-KR') + '자)'
      : '적용하면 대상 ' + quickState.origLen.toLocaleString('ko-KR') + '자를 이 내용으로 바꿔요. (새 내용 ' + newChars.toLocaleString('ko-KR') + '자)';
    box.classList.remove('hidden');
    try { box.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) {}
  }

  async function runQuickAction(action) {
    if (quickBusy) return;
    if (!requireLicense('AI 빠른 다듬기')) return;
    var def = QUICK_ACTIONS[action];
    if (!def) return;
    var target = resolveQuickTarget();
    if (target.error) { toast(target.error, true); return; }
    if (target.text.length > QUICK_MAX) {
      toast('글이 길어요(' + QUICK_MAX.toLocaleString('ko-KR') + '자 초과). 구간을 선택하거나 장 안쪽에 커서를 두고 다시 눌러 주세요.', true);
      return;
    }
    if (!AI.hasKey()) {
      toast('AI 키가 있어야 빠른 다듬기를 할 수 있어요. [AI 연결 설정]을 열어 드릴게요.', true);
      openAIModal();
      return;
    }

    var btns = $all('.quick-row [data-quick]');
    var clicked = btns.filter(function (b) { return b.dataset.quick === action; })[0];
    quickBusy = true;
    btns.forEach(function (b) { b.disabled = true; });
    setBusy(clicked, true, '다듬는 중');
    setHint(byId('quickHint'), 'AI가 “' + def.label + '” 결과를 만들고 있어요… (' + target.label + ')');

    try {
      var res = await AI.generate({
        system: QUICK_SYSTEM,
        prompt: quickPrompt(action, target),
        maxTokens: 4096,
        temperature: action === 'continue' ? 0.85 : 0.45
      });
      var out = cleanQuickText(res.text);
      if (!out || out.length < 2) throw AI.AIError('empty', 'AI가 빈 답을 보냈어요. 다시 시도해 주세요.');
      quickState = {
        action: action,
        label: def.label,
        mode: def.mode,
        start: target.start,
        end: target.end,
        origText: target.text,
        origLen: target.text.length,
        result: out,
        targetLabel: target.label
      };
      showQuickResult();
      setHint(byId('quickHint'), '결과를 확인하고 [원고에 적용] 또는 [버리기]를 눌러 주세요. 적용 전 원고는 자동 스냅샷으로 저장돼요.', 'ok');
      toast('“' + def.label + '” 결과가 나왔어요. 확인 후 적용해 주세요.');
    } catch (e) {
      setHint(byId('quickHint'), '빠른 다듬기를 하지 못했어요: ' + AI.friendlyMessage(e), 'err');
      handleAIError(e);
    } finally {
      quickBusy = false;
      btns.forEach(function (b) { b.disabled = false; });
      setBusy(clicked, false);
      renderAIStatus();
    }
  }

  function applyQuickResult() {
    if (!quickState) return;
    var ta = byId('f_manuscript');
    var text = ta.value;
    var start = clamp(quickState.start, 0, text.length);
    var end = clamp(quickState.end, 0, text.length);
    if (text.slice(start, end) !== quickState.origText) {
      toast('결과를 만든 뒤 원고가 바뀌었어요. 다시 눌러 새 결과를 받아 주세요.', true);
      return;
    }
    saveSnapshot(true, '빠른 다듬기 적용 전');

    var next;
    if (quickState.mode === 'append') {
      var before = text.slice(0, end).replace(/\s+$/, '');
      var after = text.slice(end).replace(/^\s+/, '');
      next = before + '\n\n' + quickState.result + (after ? '\n\n' + after : '\n');
    } else {
      next = text.slice(0, start) + quickState.result + text.slice(end);
    }

    ta.value = next;
    state.manuscript = next;
    updateManuscriptViews();
    save(true);

    var label = quickState.label;
    quickState = null;
    byId('quickResultBox').classList.add('hidden');
    setHint(byId('quickHint'), '“' + label + '” 결과를 원고에 반영했어요. 마음에 안 들면 왼쪽 [버전 스냅샷]에서 [복원]을 눌러요.', 'ok');
    updateQuickTargetLabel();
    toast('“' + label + '” 결과를 원고에 반영했어요');
  }

  function discardQuickResult() {
    if (!quickState) return;
    quickState = null;
    byId('quickResultBox').classList.add('hidden');
    setHint(byId('quickHint'), QUICK_HINT_DEFAULT, '');
    toast('결과를 버렸어요. 원고는 그대로예요.');
  }

  function renderOutlineList(heads, lines) {
    var box = byId('outlineList');
    if (!heads.length) {
      box.innerHTML = '<div class="muted">장·절 제목이 아직 없어요.<br><code>1. 제목</code> 형식으로 쓰면 자동으로 잡혀요.</div>';
      return;
    }
    box.innerHTML = heads.map(function (h) {
      return '<button type="button" class="outline-item ' + (h.lv === 1 ? 'h1' : 'h2') + '" data-line="' + h.line + '">' + esc(h.text) + '</button>';
    }).join('');
  }

  function focusManuscriptAt(lineIdx) {
    var ta = byId('f_manuscript');
    var lines = ta.value.split('\n');
    var pos = 0;
    for (var i = 0; i < Math.min(lineIdx, lines.length); i++) pos += lines[i].length + 1;
    ta.focus();
    ta.setSelectionRange(pos, pos);
    var ratio = pos / Math.max(1, ta.value.length);
    ta.scrollTop = Math.max(0, ta.scrollHeight * ratio - ta.clientHeight / 2);
    switchTab('edit');
  }

  function importFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var text = String(reader.result || '');
      state.manuscript = text;
      byId('f_manuscript').value = text;
      updateManuscriptViews();
      save(true);
      toast(file.name + ' 을(를) 불러왔어요');
    };
    reader.onerror = function () { toast('파일을 읽지 못했어요. 다른 파일로 해보세요.', true); };
    reader.readAsText(file, 'utf-8');
  }

  function cleanFormat() {
    var txt = byId('f_manuscript').value;
    if (!txt.trim()) { toast('정리할 원고가 없어요', true); return; }
    var before = txt;
    var fixed = 0;
    function rep(re, to) {
      var m = txt.match(re);
      if (m) fixed += m.length;
      txt = txt.replace(re, to);
    }
    rep(/[ \t]{2,}/g, ' ');
    rep(/^[ \t]+/gm, '');
    rep(/[ \t]+$/gm, '');
    rep(/[ \t]+([,.!?;:])/g, '$1');
    rep(/([,.!?])(?=[^\s\d])/g, '$1 ');
    rep(/[ \t]+([)\]}"'])/g, '$1');
    rep(/([(\[{])[ \t]+/g, '$1');
    rep(/([.?!]){4,}/g, '$1$1$1');
    rep(/\n{3,}/g, '\n\n');
    txt = txt.replace(/\u00A0/g, ' ').replace(/\t/g, ' ');

    if (txt === before) { toast('정리할 서식이 없었어요. 깔끔해요!'); return; }
    byId('f_manuscript').value = txt;
    updateManuscriptViews();
    save();
    toast('서식 ' + fixed + '곳을 무료로 정리했어요');
  }

  var RULES = [
    { cat: '띄어쓰기', find: '이럴때', to: '이럴 때', why: '“때”는 앞말과 띄어 씁니다.' },
    { cat: '띄어쓰기', find: '그럴때', to: '그럴 때', why: '“때”는 앞말과 띄어 씁니다.' },
    { cat: '띄어쓰기', find: '할때', to: '할 때', why: '“때”는 앞말과 띄어 씁니다.' },
    { cat: '띄어쓰기', find: '될때', to: '될 때', why: '“때”는 앞말과 띄어 씁니다.' },
    { cat: '띄어쓰기', find: '볼때', to: '볼 때', why: '“때”는 앞말과 띄어 씁니다.' },
    { cat: '띄어쓰기', find: '수있', to: '수 있', why: '“수”는 의존명사라서 앞뒤를 띄어 씁니다.' },
    { cat: '띄어쓰기', find: '수없', to: '수 없', why: '“수”는 의존명사라서 앞뒤를 띄어 씁니다.' },
    { cat: '띄어쓰기', find: '것같', to: '것 같', why: '“것”과 “같다”는 띄어 씁니다.' },
    { cat: '띄어쓰기', find: '거같', to: '거 같', why: '“같다”는 앞말과 띄어 씁니다.' },
    { cat: '띄어쓰기', find: '할수록', to: '할수록', why: '' },
    { cat: '맞춤법', find: '되도록이면', to: '되도록', why: '“되도록”이 표준어입니다.' },
    { cat: '맞춤법', find: '웬지', to: '왠지', why: '“왜인지”의 준말이라 “왠지”가 맞습니다.' },
    { cat: '맞춤법', find: '몇일', to: '며칠', why: '날짜와 날수를 뜻할 때는 언제나 “며칠”입니다.' },
    { cat: '맞춤법', find: '금새', to: '금세', why: '“금시에”의 준말이라 “금세”가 맞습니다.' },
    { cat: '맞춤법', find: '어떻해', to: '어떡해', why: '“어떻게 해”의 준말은 “어떡해”입니다.' },
    { cat: '맞춤법', find: '오랫만', to: '오랜만', why: '“오랜만”이 표준어입니다.' },
    { cat: '맞춤법', find: '역활', to: '역할', why: '“역할”이 맞습니다.' },
    { cat: '맞춤법', find: '어의없', to: '어이없', why: '“어이없다”가 맞습니다.' },
    { cat: '맞춤법', find: '설겆이', to: '설거지', why: '“설거지”가 맞습니다.' },
    { cat: '맞춤법', find: '곰곰히', to: '곰곰이', why: '부사 뒤에는 “-이”를 붙입니다.' },
    { cat: '맞춤법', find: '틈틈히', to: '틈틈이', why: '부사 뒤에는 “-이”를 붙입니다.' },
    { cat: '맞춤법', find: '갯수', to: '개수', why: '“개수”가 맞습니다.' },
    { cat: '맞춤법', find: '않되', to: '안 돼', why: '“안”은 띄어 쓰고 “되어”는 “돼”로 적습니다.' },
    { cat: '맞춤법', find: '안되요', to: '안 돼요', why: '“되어요”의 준말이라 “돼요”가 맞습니다.' },
    { cat: '맞춤법', find: '되요', to: '돼요', why: '“되어요”의 준말이라 “돼요”가 맞습니다.' },
    { cat: '맞춤법', find: '할께', to: '할게', why: '“-ㄹ게”로 적습니다.' },
    { cat: '맞춤법', find: '갈께', to: '갈게', why: '“-ㄹ게”로 적습니다.' },
    { cat: '맞춤법', find: '줄께', to: '줄게', why: '“-ㄹ게”로 적습니다.' },
    { cat: '맞춤법', find: '했슴니다', to: '했습니다', why: '“-습니다”로 적습니다.' },
    { cat: '맞춤법', find: '하슴니다', to: '합니다', why: '“-ㅂ니다”로 적습니다.' }
  ].filter(function (r) { return r.why; });

  function countOccurrences(text, find) {
    if (!find) return 0;
    var n = 0, idx = 0;
    while (true) {
      var at = text.indexOf(find, idx);
      if (at < 0) break;
      n += 1;
      idx = at + find.length;
    }
    return n;
  }

  function runRuleProof() {
    var text = byId('f_manuscript').value;
    if (!text.trim()) { toast('원고가 비어 있어요', true); return; }

    var added = 0;
    RULES.forEach(function (r) {
      var c = countOccurrences(text, r.find);
      if (!c) return;
      var exists = state.suggestions.some(function (s) {
        return s.source === 'rule' && s.original === r.find && s.status === 'pending';
      });
      if (exists) return;
      state.suggestions.push({
        id: uid(),
        source: 'rule',
        category: r.cat,
        original: r.find,
        suggestion: r.to,
        reason: r.why + (c > 1 ? ' (' + c + '곳)' : ''),
        count: c,
        status: 'pending'
      });
      added += 1;
    });

    renderSuggestions();
    if (added) {
      toast('무료 점검으로 ' + added + '가지를 찾았어요');
      switchTab('edit');
      setTimeout(function () { byId('suggList').scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 120);
    } else {
      toast('규칙 점검에서 걸리는 곳이 없었어요. 깔끔해요!');
    }
    save();
  }

  /* --------- AI 교정 --------- */

  var CHUNK_CHARS = 6000;
  var MAX_CHUNKS = 4;

  function getScope() {
    var mode = byId('scopeSel').value;
    var ta = byId('f_manuscript');
    var text = ta.value;
    if (!text.trim()) return null;

    if (mode === 'selection') {
      var s = ta.selectionStart;
      var e = ta.selectionEnd;
      if (e - s < 10) return { error: '고칠 부분을 원고에서 먼저 선택해 주세요. (10자 이상)' };
      return { mode: mode, start: s, end: e, text: text.slice(s, e) };
    }

    if (mode === 'chapter') {
      var pos = ta.selectionStart || 0;
      var lines = text.split('\n');
      var starts = [];
      var acc = 0;
      lines.forEach(function (l) { starts.push(acc); acc += l.length + 1; });

      var cur = lines.length - 1;
      for (var i = 0; i < lines.length; i++) {
        if (starts[i] <= pos) cur = i; else break;
      }
      var head = -1;
      for (var j = cur; j >= 0; j--) {
        if (/^\s*(\d+\.\s*(?!\d)|#\s+\S)/.test(lines[j])) { head = j; break; }
      }
      if (head < 0) return { error: '커서가 장 제목 아래에 있지 않아요. 원고에서 장 안쪽을 한 번 눌러 주세요.' };
      var endLine = lines.length;
      for (var k = head + 1; k < lines.length; k++) {
        if (/^\s*(\d+\.\s*(?!\d)|#\s+\S)/.test(lines[k])) { endLine = k; break; }
      }
      var startPos = starts[head];
      var endPos = endLine < lines.length ? starts[endLine] : text.length;
      var piece = text.slice(startPos, endPos);
      if (piece.trim().length < 10) return { error: '이 장에 내용이 거의 없어요.' };
      return { mode: mode, start: startPos, end: endPos, text: piece, label: lines[head].trim() };
    }

    return { mode: 'all', start: 0, end: text.length, text: text };
  }

  function splitChunks(text) {
    if (text.length <= CHUNK_CHARS) return [text];
    var chunks = [];
    var rest = text;
    while (rest.length && chunks.length < MAX_CHUNKS) {
      if (rest.length <= CHUNK_CHARS) { chunks.push(rest); rest = ''; break; }
      var cut = rest.lastIndexOf('\n\n', CHUNK_CHARS);
      if (cut < CHUNK_CHARS * 0.5) cut = rest.lastIndexOf('\n', CHUNK_CHARS);
      if (cut < CHUNK_CHARS * 0.5) cut = CHUNK_CHARS;
      chunks.push(rest.slice(0, cut));
      rest = rest.slice(cut);
    }
    return chunks;
  }

  function proofOptions() {
    return {
      voice: byId('optVoice').checked,
      head: byId('optHead').checked,
      fact: byId('optFact').checked,
      level: byId('proofLevel').value
    };
  }

  function proofPrompt(text, opts, label) {
    var level = opts.level === 'basic'
      ? '맞춤법·띄어쓰기·문장부호만 고칩니다.'
      : (opts.level === 'read'
        ? '맞춤법·띄어쓰기·문장부호를 고치고, 읽다가 걸리는 문장은 읽기 쉽게 다듬습니다.'
        : '맞춤법·띄어쓰기·문장부호를 고치고, 읽기 쉽게 다듬으며, 어색한 표현과 반복되는 단어도 정리합니다.');

    return [
      '아래는 책 원고의 일부' + (label ? ' (' + label + ')' : '') + '입니다. 출판사 교열자처럼 “꼭 고칠 곳”만 골라 주세요.',
      '',
      '[이번에 할 일]',
      '- ' + level,
      '- 지은이의 말투와 구어체 살리기: ' + (opts.voice ? '예 — 문장을 새로 쓰지 말고 최소한만 손봅니다.' : '아니오 — 자연스럽게 정리해도 됩니다.'),
      '- 장·절 제목(숫자나 #으로 시작하는 줄)은 고치지 않기: ' + (opts.head ? '예' : '아니오'),
      '- 내용과 사실 바꾸지 않기: ' + (opts.fact ? '예 — 뜻이 달라지면 안 됩니다.' : '아니오'),
      styleMemoBlock(),
      '',
      '[규칙]',
      '1. original은 아래 원고에 실제로 들어 있는 문자열을 글자 그대로 복사합니다. 띄어쓰기까지 똑같이 맞춰야 합니다.',
      '2. original은 짧게(5~25자) 잡고, 잘못된 부분이 꼭 들어가게 합니다.',
      '3. suggestion은 original 자리에 그대로 넣을 수 있는 문자열입니다.',
      '4. 같은 문제를 두 번 넣지 마세요. 최대 25개.',
      '5. 고칠 곳이 없으면 [] 만 출력합니다.',
      '6. 고정 용어·인물·문체 규칙이 적혀 있으면 그 표기와 규칙을 그대로 따릅니다.',
      '',
      '[출력] 설명 없이 JSON 배열만 출력하세요.',
      '[{"original":"원문 그대로","suggestion":"고친 문장","reason":"왜 고치는지 쉬운 말로 한 문장","category":"맞춤법"}]',
      'category는 맞춤법 / 띄어쓰기 / 문장부호 / 가독성 / 표현 중 하나입니다.',
      '',
      '[원고]',
      '"""',
      text,
      '"""'
    ].join('\n');
  }

  var PROOF_SYSTEM = '당신은 20년 경력의 한국어 출판 교열자입니다. 지은이의 문체를 지키면서 최소한만 고치고, 요청한 JSON 배열 하나만 출력합니다.';

  async function runAIProof() {
    if (!requireLicense('AI 자동 교정·첨삭 받기')) return;
    var scope = getScope();
    if (!scope) { toast('원고가 비어 있어요. 먼저 원고를 넣어 주세요.', true); return; }
    if (scope.error) { toast(scope.error, true); return; }

    if (!AI.hasKey()) {
      toast('AI 키가 있어야 교정을 할 수 있어요. [AI 연결 설정]을 열어 드릴게요.', true);
      openAIModal();
      return;
    }

    var btn = byId('btnAIProof');
    var hint = byId('proofHint');
    var opts = proofOptions();
    var chunks = splitChunks(scope.text);
    var truncatedByChunks = scope.text.length > CHUNK_CHARS * MAX_CHUNKS;

    if (truncatedByChunks) {
      chunks = splitChunks(scope.text.slice(0, CHUNK_CHARS * MAX_CHUNKS));
    }

    setBusy(btn, true, '교정 중');
    setHint(hint, 'AI가 ' + chunks.length + '묶음으로 나눠 원고를 읽고 있어요…');
    saveSnapshot(true, 'AI 교정 전');

    var total = 0;
    var offset = scope.start;
    var failures = [];

    try {
      for (var i = 0; i < chunks.length; i++) {
        var chunk = chunks[i];
        var chunkStart = offset;
        setHint(hint, 'AI가 원고를 읽고 있어요… (' + (i + 1) + '/' + chunks.length + ')');
        try {
          var res = await AI.generate({
            system: PROOF_SYSTEM,
            prompt: proofPrompt(chunk, opts, scope.label),
            json: true,
            maxTokens: 4096,
            temperature: 0.35
          });
          var list = parseSuggestionPayload(res.text, chunk);
          list.forEach(function (item) {
            var at = chunk.indexOf(item.original);
            state.suggestions.push({
              id: uid(),
              source: 'ai',
              category: item.category,
              original: item.original,
              suggestion: item.suggestion,
              reason: item.reason,
              status: 'pending',
              start: chunkStart + at,
              end: chunkStart + chunk.length
            });
            total += 1;
          });
        } catch (e) {
          failures.push(AI.friendlyMessage(e));
        }
        offset += chunk.length;
      }

      renderSuggestions();

      if (total) {
        setHint(hint, '제안 ' + total + '개를 찾았어요. 카드에서 [수락]을 누르면 원고에 바로 반영돼요.', 'ok');
        toast('AI가 제안 ' + total + '개를 찾았어요');
        byId('suggList').scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else if (failures.length) {
        setHint(hint, '교정을 마치지 못했어요: ' + failures[0], 'err');
        toast(failures[0], true);
      } else {
        setHint(hint, 'AI가 “고칠 곳이 없다”고 했어요. 원고가 이미 깔끔해요!', 'ok');
        toast('고칠 곳이 없다고 해요. 깔끔해요!');
      }

      if (truncatedByChunks) {
        toast('원고가 길어 앞부분 ' + (CHUNK_CHARS * MAX_CHUNKS).toLocaleString('ko-KR') + '자까지만 점검했어요. 나머지는 범위를 나눠서 해 주세요.', true);
      }
    } catch (e) {
      handleAIError(e);
      setHint(hint, '교정을 하지 못했어요: ' + AI.friendlyMessage(e), 'err');
    } finally {
      setBusy(btn, false);
      save();
      renderAIStatus();
    }
  }

  /* --------- AI 응답 파싱 --------- */

  function parseJsonLoose(text) {
    var raw = String(text || '').trim();
    if (!raw) throw AI.AIError('parse', AI.MESSAGES.parse, '빈 답');

    raw = raw.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();

    var first = raw.search(/[[{]/);
    if (first < 0) throw AI.AIError('parse', AI.MESSAGES.parse, 'JSON 없음');
    var slice = raw.slice(first);

    var attempts = [slice];
    var lastBracketObj = slice.lastIndexOf('}');
    var lastBracketArr = slice.lastIndexOf(']');
    var cut = Math.max(lastBracketObj, lastBracketArr);
    if (cut > 0) attempts.push(slice.slice(0, cut + 1));

    for (var i = 0; i < attempts.length; i++) {
      try { return JSON.parse(attempts[i]); } catch (e) {}
      try {
        var cleaned = attempts[i]
          .replace(/,\s*}/g, '}')
          .replace(/,\s*]/g, ']')
          .replace(/[\u201C\u201D]/g, '"');
        return JSON.parse(cleaned);
      } catch (e2) {}
    }
    throw AI.AIError('parse', AI.MESSAGES.parse, '형식 어긋남');
  }

  function parseSuggestionPayload(text, sourceText) {
    var data;
    try {
      data = parseJsonLoose(text);
    } catch (e) {
      throw AI.AIError('parse', AI.MESSAGES.parse, '교정 JSON 아님');
    }

    var arr = null;
    if (Array.isArray(data)) arr = data;
    else if (data && Array.isArray(data.suggestions)) arr = data.suggestions;
    else if (data && Array.isArray(data.corrections)) arr = data.corrections;
    else if (data && Array.isArray(data.items)) arr = data.items;
    else if (data && data.suggestions && typeof data.suggestions === 'object') {
      arr = Object.keys(data.suggestions).map(function (k) { return data.suggestions[k]; });
    }

    if (!arr) throw AI.AIError('parse', AI.MESSAGES.parse, '목록 아님');

    var out = [];
    var seen = {};
    arr.forEach(function (it) {
      if (!it || typeof it !== 'object') return;
      var original = String(it.original || it.from || it.before || '').trim();
      var suggestion = String(it.suggestion || it.to || it.corrected || it.after || '').trim();
      if (!original || !suggestion) return;
      if (original === suggestion) return;
      if (sourceText.indexOf(original) < 0) return;      // 원고에 없는 문자열이면 버립니다
      if (seen[original]) return;
      seen[original] = 1;
      var cat = String(it.category || it.type || '교정').trim();
      out.push({
        original: original,
        suggestion: suggestion,
        reason: String(it.reason || it.why || '문장을 다듬었어요.').trim(),
        category: cat.length > 8 ? '교정' : cat
      });
    });

    return out.slice(0, 40);
  }

  /* --------- 제안 목록 그리기 / 수락 / 거절 --------- */

  function pendingCount() {
    return state.suggestions.filter(function (s) { return s.status === 'pending'; }).length;
  }
  function acceptedCount() {
    return state.suggestions.filter(function (s) { return s.status === 'accepted'; }).length;
  }

  /* --------- 첨삭 제안 위치(줄 번호·장/절 제목) 계산 & 이동 --------- */

  function isManuscriptHeadingLine(l) {
    return /^#{1}\s+\S/.test(l) || /^\d+\.\s*(?!\d)/.test(l) ||
      /^#{2,}\s+\S/.test(l) || /^\d+\.\d+\.?\s*\S/.test(l);
  }

  function manuscriptHeadingLabel(l) {
    if (/^#{1}\s+\S/.test(l)) return l.replace(/^#{1}\s+/, '').replace(/\s+/g, ' ').trim();
    if (/^#{2,}\s+\S/.test(l)) return l.replace(/^#{2,}\s+/, '').replace(/\s+/g, ' ').trim();
    return l.replace(/\s+/g, ' ').trim();
  }

  function buildManuscriptLocator(text) {
    text = String(text == null ? '' : text);
    var lineStarts = [0];
    var i;
    for (i = 0; i < text.length; i++) {
      if (text.charCodeAt(i) === 10) lineStarts.push(i + 1);
    }
    var lineCount = lineStarts.length;
    var marks = markManuscriptChapterLines(text.split('\n'));
    var heads = [];
    for (var li = 0; li < lineCount; li++) {
      var start = lineStarts[li];
      var end = li + 1 < lineCount ? lineStarts[li + 1] - 1 : text.length;
      var raw = text.slice(start, end).replace(/\r$/, '').trim();
      if (!raw) continue;
      if (marks[li] || /^#{2,}\s+\S/.test(raw) || /^\d+\.\d+\.?\s*\S/.test(raw)) {
        heads.push({ line: li, text: manuscriptHeadingLabel(raw) });
      }
    }
    return { text: text, lineStarts: lineStarts, heads: heads };
  }

  function lineIndexAtPos(ctx, pos) {
    var p = (typeof pos === 'number' && isFinite(pos)) ? pos : 0;
    p = Math.max(0, Math.min(p, ctx.text.length));
    var lo = 0, hi = ctx.lineStarts.length - 1;
    while (lo < hi) {
      var mid = Math.ceil((lo + hi) / 2);
      if (ctx.lineStarts[mid] <= p) lo = mid; else hi = mid - 1;
    }
    return lo;
  }

  function headingForLine(ctx, lineIdx) {
    var h = null;
    for (var i = 0; i < ctx.heads.length; i++) {
      if (ctx.heads[i].line <= lineIdx) h = ctx.heads[i]; else break;
    }
    return h ? h.text : '';
  }

  function findOccurrenceNear(text, phrase, hintPos) {
    if (!phrase) return -1;
    var first = text.indexOf(phrase);
    if (first < 0) return -1;
    if (typeof hintPos !== 'number' || !isFinite(hintPos)) return first;
    var best = first;
    var bestDist = Math.abs(first - hintPos);
    var at = first;
    while (true) {
      at = text.indexOf(phrase, at + 1);
      if (at < 0) break;
      var d = Math.abs(at - hintPos);
      if (d < bestDist) { best = at; bestDist = d; }
    }
    return best;
  }

  /**
   * 제안이 가리키는 원고 속 위치를 찾습니다.
   * - 저장된 start 가 실제로 같은 문자열이면 그대로 쓰고,
   * - 아니면 원고에서 원문을 찾되 저장 위치와 가장 가까운 곳을 고릅니다.
   * - 이미 수락한 제안은 바뀐(제안) 문장이 들어간 자리를 가리킵니다.
   */
  function resolveSuggestionSpan(text, s) {
    if (!s) return null;
    text = String(text == null ? '' : text);

    if (s.status === 'accepted') {
      if (s.applied && Array.isArray(s.applied.spans) && s.applied.spans.length) {
        var sp0 = s.applied.spans[0];
        var apFrom = s.applied.from || s.suggestion || '';
        if (sp0.start >= 0 && apFrom && text.substr(sp0.start, sp0.end - sp0.start) === apFrom) {
          return { start: sp0.start, end: sp0.end, text: apFrom, accepted: true };
        }
      }
      if (s.source === 'rule') {
        var rAt = text.indexOf(s.suggestion);
        if (rAt >= 0) return { start: rAt, end: rAt + s.suggestion.length, text: s.suggestion, accepted: true };
      } else if (s.applied && typeof s.applied.idx === 'number') {
        var aAt = s.applied.idx;
        if (aAt >= 0 && text.substr(aAt, s.applied.from.length) === s.applied.from) {
          return { start: aAt, end: aAt + s.applied.from.length, text: s.applied.from, accepted: true };
        }
        var aNear = findOccurrenceNear(text, s.applied.from, aAt);
        if (aNear >= 0) return { start: aNear, end: aNear + s.applied.from.length, text: s.applied.from, accepted: true };
      }
    }

    var orig = s.original || '';
    if (!orig) return null;
    if (typeof s.start === 'number' && s.start >= 0 && text.substr(s.start, orig.length) === orig) {
      return { start: s.start, end: s.start + orig.length, text: orig };
    }
    var at = findOccurrenceNear(text, orig, s.start);
    if (at < 0) return null;
    return { start: at, end: at + orig.length, text: orig };
  }

  function suggestionLocationInfo(s, ctx) {
    var span = resolveSuggestionSpan(ctx.text, s);
    if (!span) return null;
    var lineIdx = lineIndexAtPos(ctx, span.start);
    return { line: lineIdx + 1, heading: headingForLine(ctx, lineIdx), span: span };
  }

  function locBadgeInnerHtml(loc) {
    if (!loc) {
      return '<span class="loc-pin" aria-hidden="true">📍</span> ' +
        '<span class="loc-missing">원고에서 찾지 못함</span> ' +
        '<span class="loc-go">이동 ↗</span>';
    }
    return '<span class="loc-pin" aria-hidden="true">📍</span> ' +
      '<span class="loc-line">' + loc.line + '번째 줄</span>' +
      (loc.heading
        ? ' <span class="loc-sep" aria-hidden="true">·</span> <span class="loc-head">' + esc(loc.heading) + '</span>'
        : '') +
      ' <span class="loc-go">이동 ↗</span>';
  }

  function suggestionLocateButtonHtml(s, loc) {
    var title = loc
      ? (loc.line + '번째 줄' + (loc.heading ? ' · ' + loc.heading : '') + ' 위치로 이동')
      : '원고에서 위치를 찾지 못했어요';
    var aria = loc
      ? (loc.line + '번째 줄' + (loc.heading ? ', ' + loc.heading : '') + ' 위치로 이동')
      : '원고에서 위치를 찾지 못했어요';
    return '<button type="button" class="sugg-loc' + (loc ? '' : ' is-missing') + '"' +
      ' data-act="locate" data-id="' + esc(s.id) + '"' +
      (loc ? ' data-line="' + loc.line + '"' + (loc.heading ? ' data-head="' + esc(loc.heading) + '"' : '') : '') +
      ' title="' + esc(title) + '" aria-label="' + esc(aria) + '">' +
      locBadgeInnerHtml(loc) + '</button>';
  }

  /** 원고가 바뀌었을 때 카드의 줄 번호·장/절 제목만 제자리에서 다시 계산합니다. */
  function refreshSuggestionLocations() {
    var list = byId('suggList');
    if (!list) return;
    var cards = list.querySelectorAll('.sugg[data-id]');
    if (!cards.length) return;
    var ctx = buildManuscriptLocator(byId('f_manuscript').value);
    Array.prototype.forEach.call(cards, function (card) {
      var s = findSuggestion(card.getAttribute('data-id'));
      var btn = card.querySelector('.sugg-loc');
      if (!s || !btn) return;
      var loc = suggestionLocationInfo(s, ctx);
      btn.classList.toggle('is-missing', !loc);
      if (loc) {
        btn.setAttribute('data-line', String(loc.line));
        if (loc.heading) btn.setAttribute('data-head', loc.heading); else btn.removeAttribute('data-head');
        btn.title = loc.line + '번째 줄' + (loc.heading ? ' · ' + loc.heading : '') + ' 위치로 이동';
        btn.setAttribute('aria-label', loc.line + '번째 줄' + (loc.heading ? ', ' + loc.heading : '') + ' 위치로 이동');
      } else {
        btn.removeAttribute('data-line');
        btn.removeAttribute('data-head');
        btn.title = '원고에서 위치를 찾지 못했어요';
        btn.setAttribute('aria-label', '원고에서 위치를 찾지 못했어요');
      }
      btn.innerHTML = locBadgeInnerHtml(loc);
    });
  }

  /**
   * textarea 안에서 pos 문자가 놓인 줄의 위쪽 좌표(px)를 측정합니다.
   * 글자 크기·줄간격·들여쓰기·줄바꿈 규칙을 그대로 복제한 숨은 미러 div로 재어
   * 한글 줄바꿈(keep-all)과 자동 줄바꿈이 섞여도 실제 위치와 맞습니다.
   */
  function measureTextareaLineTop(ta, pos) {
    var cs = window.getComputedStyle(ta);
    var mirror = document.createElement('div');
    var props = ['boxSizing', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
      'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontVariant', 'lineHeight',
      'letterSpacing', 'wordSpacing', 'textIndent', 'textTransform', 'tabSize', 'textAlign',
      'direction'];
    mirror.setAttribute('aria-hidden', 'true');
    mirror.style.position = 'absolute';
    mirror.style.visibility = 'hidden';
    mirror.style.top = '0';
    mirror.style.left = '-9999px';
    mirror.style.pointerEvents = 'none';
    mirror.style.margin = '0';
    mirror.style.border = '0';
    mirror.style.height = 'auto';
    mirror.style.minHeight = '0';
    mirror.style.maxHeight = 'none';
    mirror.style.overflow = 'hidden';
    mirror.style.width = ta.clientWidth + 'px';
    for (var i = 0; i < props.length; i++) {
      var p = props[i];
      if (cs[p] != null && cs[p] !== '') mirror.style[p] = cs[p];
    }
    mirror.style.boxSizing = 'border-box';
    mirror.style.whiteSpace = 'pre-wrap';
    mirror.style.wordBreak = cs.wordBreak || 'keep-all';
    mirror.style.overflowWrap = cs.overflowWrap || 'break-word';

    var text = ta.value;
    var at = Math.max(0, Math.min(typeof pos === 'number' && isFinite(pos) ? pos : 0, text.length));
    mirror.textContent = text.slice(0, at);
    var mark = document.createElement('span');
    mark.textContent = text.slice(at, at + 1) || '\u200b';
    mirror.appendChild(mark);
    document.body.appendChild(mirror);
    var top = mark.getBoundingClientRect().top - mirror.getBoundingClientRect().top;
    document.body.removeChild(mirror);
    return top;
  }

  function jumpToSuggestion(id) {
    var s = findSuggestion(id);
    var ta = byId('f_manuscript');
    if (!s || !ta) return;
    var span = resolveSuggestionSpan(ta.value, s);
    if (!span) {
      toast('현재 원고에서 이 문장을 찾지 못했어요.');
      return;
    }

    // 모바일처럼 편집기가 화면 밖에 있으면 편집기로 부드럽게 올라갑니다.
    var rect = ta.getBoundingClientRect();
    var vh = window.innerHeight || document.documentElement.clientHeight || 900;
    if (rect.top < 70 || rect.top > vh * 0.45 || rect.bottom > vh - 20) {
      try { ta.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
      catch (e) { ta.scrollIntoView(); }
    }

    try { ta.focus({ preventScroll: true }); } catch (e) { ta.focus(); }
    ta.setSelectionRange(span.start, span.end);

    // 텍스트 영역 안에서 해당 줄이 위쪽 1/3 지점에 오도록 스크롤
    var lineTop = measureTextareaLineTop(ta, span.start);
    var cs = window.getComputedStyle(ta);
    var lineH = parseFloat(cs.lineHeight);
    if (!isFinite(lineH) || lineH <= 0) lineH = (parseFloat(cs.fontSize) || 15) * 1.75;
    var maxScroll = Math.max(0, ta.scrollHeight - ta.clientHeight);
    var target = lineTop - ta.clientHeight * 0.33 - lineH * 0.5;
    ta.scrollTop = clamp(Math.round(target), 0, maxScroll);
  }

  function renderSuggestions() {
    var list = byId('suggList');
    var showHandled = byId('btnShowHandled').getAttribute('aria-pressed') === 'true';
    var items = state.suggestions.filter(function (s) { return showHandled || s.status === 'pending'; });

    byId('remainCount').textContent = String(pendingCount());
    byId('doneCount').textContent = String(acceptedCount());

    if (!items.length) {
      list.innerHTML = '<div class="muted">' +
        (state.suggestions.length
          ? '남은 제안이 없어요. [처리한 것 보기]를 누르면 지난 제안을 볼 수 있어요.'
          : '아직 제안이 없어요.<br>위에서 [무료 맞춤법 점검]이나 [AI 자동 교정·첨삭]을 눌러 보세요.') +
        '</div>';
      return;
    }

    var locCtx = buildManuscriptLocator(byId('f_manuscript').value);

    list.innerHTML = items.map(function (s) {
      var stateLabel = s.status === 'accepted' ? '<span class="sugg-state">✔ 반영됨</span>'
        : (s.status === 'rejected' ? '<span class="sugg-state">거절함</span>' : '');
      var actions;
      if (s.status === 'pending') {
        actions = '<div class="sugg-actions">' +
          '<button type="button" class="btn sm ok" data-act="accept" data-id="' + s.id + '">수락</button>' +
          '<button type="button" class="btn sm danger" data-act="reject" data-id="' + s.id + '">거절</button>' +
          '</div>';
      } else {
        actions = '<div class="sugg-actions">' +
          '<button type="button" class="btn sm" data-act="undo" data-id="' + s.id + '">되돌리기</button>' +
          '</div>';
      }
      return '<div class="sugg ' + s.status + '" data-id="' + s.id + '">' +
        '<div class="sugg-top">' +
          '<span class="sugg-cat ' + (s.source === 'rule' ? 'rule' : '') + '">' + esc(s.category) + '</span>' +
          (s.source === 'rule' ? '<span class="badge brand">무료 점검</span>' : '<span class="badge accent">AI</span>') +
          stateLabel +
        '</div>' +
        suggestionLocateButtonHtml(s, suggestionLocationInfo(s, locCtx)) +
        '<div class="diff"><span class="old">' + esc(s.original) + '</span><span class="arrow">→</span><span class="new">' + esc(s.suggestion) + '</span></div>' +
        '<div class="sugg-reason">' + esc(s.reason) + '</div>' +
        actions +
      '</div>';
    }).join('');
  }

  function findSuggestion(id) {
    for (var i = 0; i < state.suggestions.length; i++) {
      if (state.suggestions[i].id === id) return state.suggestions[i];
    }
    return null;
  }

  /**
   * 수락으로 원고가 바뀐 자리(여러 곳일 수 있음)를 기록해 두고,
   * 다른 제안들의 위치 표시를 그만큼 밀어 줍니다.
   */
  function shiftSuggestionsAfterApply(skip, spans, fromLen, toLen) {
    var delta = toLen - fromLen;
    if (!delta || !spans.length) return;
    function shiftPos(p) {
      if (typeof p !== 'number') return p;
      var d = 0;
      for (var i = 0; i < spans.length; i++) {
        if (p > spans[i].origStart) d += delta;
      }
      return p + d;
    }
    state.suggestions.forEach(function (o) {
      if (o === skip) return;
      if (typeof o.start === 'number') o.start = shiftPos(o.start);
      if (typeof o.end === 'number') o.end = shiftPos(o.end);
      if (o.applied && Array.isArray(o.applied.spans)) {
        o.applied.spans.forEach(function (sp) {
          sp.start = shiftPos(sp.start);
          sp.end = shiftPos(sp.end);
        });
        if (typeof o.applied.idx === 'number' && o.applied.spans.length) o.applied.idx = o.applied.spans[0].start;
      }
    });
  }

  function shiftSuggestionsAfterUndo(skip, spans, fromLen, toLen) {
    var delta = toLen - fromLen;
    if (!delta || !spans.length) return;
    function shiftPos(p) {
      if (typeof p !== 'number') return p;
      var d = 0;
      for (var i = 0; i < spans.length; i++) {
        if (p > spans[i].start) d += delta;
      }
      return p + d;
    }
    state.suggestions.forEach(function (o) {
      if (o === skip) return;
      if (typeof o.start === 'number') o.start = shiftPos(o.start);
      if (typeof o.end === 'number') o.end = shiftPos(o.end);
      if (o.applied && Array.isArray(o.applied.spans)) {
        o.applied.spans.forEach(function (sp) {
          sp.start = shiftPos(sp.start);
          sp.end = shiftPos(sp.end);
        });
        if (typeof o.applied.idx === 'number' && o.applied.spans.length) o.applied.idx = o.applied.spans[0].start;
      }
    });
  }

  function applySuggestion(s) {
    var ms = byId('f_manuscript').value;
    var beforeText = ms;
    var from = s.original;
    var to = s.suggestion;
    if (!from) return false;

    var spans = [];
    var out = '';
    var fromPos = 0;
    var at;

    if (s.source === 'rule') {
      // 규칙 교정은 원고에 나오는 같은 오류를 모두 바꾸되,
      // 바꾼 자리를 하나하나(origStart·start·end) 기록해 되돌리기가 그 자리만 정확히 복원하게 합니다.
      while ((at = ms.indexOf(from, fromPos)) >= 0) {
        out += ms.slice(fromPos, at);
        var st = out.length;
        out += to;
        spans.push({ start: st, end: out.length, origStart: at });
        fromPos = at + from.length;
      }
      if (!spans.length) return false;
      out += ms.slice(fromPos);
    } else {
      var start = typeof s.start === 'number' ? s.start : 0;
      var end = typeof s.end === 'number' ? s.end : ms.length;
      var idx = ms.indexOf(from, start);
      if (idx < 0 || idx >= end) {
        idx = ms.indexOf(from);
        if (idx < 0) return false;
      }
      out = ms.slice(0, idx) + to + ms.slice(idx + from.length);
      spans.push({ start: idx, end: idx + to.length, origStart: idx });
    }

    byId('f_manuscript').value = out;
    state.manuscript = out;
    // 되돌리기를 정확히 하기 위해 바뀐 자리마다 전후 문맥(앞뒤 20자)을 함께 저장합니다.
    spans.forEach(function (sp) {
      sp.prefix = out.slice(Math.max(0, sp.start - UNDO_CONTEXT), sp.start);
      sp.suffix = out.slice(sp.end, sp.end + UNDO_CONTEXT);
    });
    s.applied = {
      idx: spans[0].start,
      from: to,            // 지금 원고에 들어가 있는 글자(되돌릴 때 지울 글자)
      to: from,            // 되돌리면 복원할 원래 글자
      count: s.count || 0,
      spans: spans,
      beforeText: beforeText,
      afterText: out
    };

    // 같은 구간을 보고 있는 다른 제안들의 위치를 밀어 줍니다.
    shiftSuggestionsAfterApply(s, spans, from.length, to.length);
    return true;
  }

  var UNDO_CONTEXT = 20; // 되돌리기용 앞뒤 문맥 글자 수

  /** 전후 문맥(prefix + 찾을 글자 + suffix)이 일치하는 모든 위치(찾을 글자의 시작 위치)를 돌려줍니다. */
  function findContextStarts(text, needle, prefixLen) {
    var out = [];
    if (!needle) return out;
    var at = text.indexOf(needle);
    while (at >= 0) {
      out.push(at + prefixLen);
      at = text.indexOf(needle, at + 1);
    }
    return out;
  }

  function undoAccept(s) {
    if (!s.applied) return false;
    var ap = s.applied;
    var ms = byId('f_manuscript').value;
    var from = ap.from;
    var to = ap.to;
    if (!from) return false;

    var newText = null;
    var undoSpans = [];

    // 1) 수락 직후 원고 그대로면 → 그때 저장해 둔 이전 원고 스냅샷으로 100% 원복 ("금새 일어났다. 금세 웃었다.")
    if (typeof ap.beforeText === 'string' && typeof ap.afterText === 'string' && ms === ap.afterText) {
      newText = ap.beforeText;
    }

    // 2) 그 사이 다른 편집이 있었다면(글을 앞에 끼워 넣었다면) → 바뀐 자리의 전후 문맥이
    //    일치하는 유일한 위치를 찾아 그 자리만 정확히 원래 글자로 되돌립니다.
    if (newText == null && Array.isArray(ap.spans) && ap.spans.length) {
      var located = [];
      var seen = {};
      var allFound = true;
      ap.spans.forEach(function (sp) {
        var pf = typeof sp.prefix === 'string' ? sp.prefix : '';
        var sf = typeof sp.suffix === 'string' ? sp.suffix : '';
        if (!pf && !sf) { allFound = false; return; }
        var cands = findContextStarts(ms, pf + from + sf, pf.length);
        // 같은 문맥이 여러 곳이면, 저장해 둔 위치와 정확히 같은 후보가 딱 하나 있을 때만 고릅니다.
        if (cands.length > 1) {
          var exact = cands.filter(function (p) { return p === sp.start; });
          cands = exact.length === 1 ? exact : [];
        }
        if (cands.length !== 1 || seen[cands[0]]) { allFound = false; return; }
        seen[cands[0]] = 1;
        located.push({ start: cands[0], end: cands[0] + from.length });
      });
      if (allFound && located.length === ap.spans.length) {
        located.sort(function (a, b) { return a.start - b.start; });
        var t = ms;
        for (var i = located.length - 1; i >= 0; i--) {
          t = t.slice(0, located[i].start) + to + t.slice(located[i].end);
        }
        newText = t;
        undoSpans = located;
      }
    }

    // 3) 문맥 검색으로 찾지 못했다면 → 저장해 둔 자리 그대로에 '바뀐 글자(afterWord) + 앞뒤 문맥'이
    //    모두 온전히 남아 있고, 그 문맥이 원고에서 유일할 때만 그 자리를 되돌립니다.
    //    문맥이 하나라도 어긋나면(예: 교정한 문장을 지운 뒤 같은 위치에 다른 '금세 웃었다.'가 온 경우)
    //    절대 수정하지 않고 false를 돌려 원고를 그대로 둡니다.
    if (newText == null && Array.isArray(ap.spans) && ap.spans.length) {
      var spans = ap.spans.slice().sort(function (a, b) { return b.start - a.start; });
      var allMatch = spans.every(function (sp) {
        var pf = typeof sp.prefix === 'string' ? sp.prefix : '';
        var sf = typeof sp.suffix === 'string' ? sp.suffix : '';
        if (!pf && !sf) return false; // 문맥이 없으면 확인할 수 없으므로 수정하지 않음
        if (sp.start < pf.length || sp.end > ms.length || sp.end + sf.length > ms.length) return false;
        if (ms.substr(sp.start, sp.end - sp.start) !== from) return false;
        if (pf && ms.substr(sp.start - pf.length, pf.length) !== pf) return false;
        if (sf && ms.substr(sp.end, sf.length) !== sf) return false;
        var occ = findContextStarts(ms, pf + from + sf, pf.length);
        return occ.length === 1 && occ[0] === sp.start;
      });
      if (allMatch && spans.length) {
        var t2 = ms;
        spans.forEach(function (sp) { t2 = t2.slice(0, sp.start) + to + t2.slice(sp.end); });
        newText = t2;
        undoSpans = ap.spans.map(function (sp) { return { start: sp.start, end: sp.end }; });
      }
    }

    // 4) 전후 문맥도, 위치도 맞지 않아 어디를 되돌려야 할지 모호하면 → 안전하게 원복 불가(false)
    //    (위치만 같다는 이유로 원고의 다른 정상 단어를 바꾸지 않습니다.)
    if (newText == null) return false;

    if (!undoSpans.length) {
      undoSpans = Array.isArray(ap.spans) && ap.spans.length
        ? ap.spans.slice().sort(function (a, b) { return a.start - b.start; })
        : [{ start: ap.idx || 0, end: (ap.idx || 0) + from.length }];
    } else {
      undoSpans = undoSpans.slice().sort(function (a, b) { return a.start - b.start; });
    }

    byId('f_manuscript').value = newText;
    state.manuscript = newText;
    shiftSuggestionsAfterUndo(s, undoSpans, from.length, to.length);
    s.applied = null;
    return true;
  }

  function handleSuggestionAction(act, id) {
    var s = findSuggestion(id);
    if (!s) return;
    if (act === 'locate') {
      jumpToSuggestion(id);
      return;
    }
    if (act === 'accept') {
      var ok = applySuggestion(s);
      if (!ok) {
        s.status = 'rejected';
        renderSuggestions();
        toast('원고에서 그 부분을 찾지 못해 넘어갔어요', true);
        return;
      }
      s.status = 'accepted';
      renderSuggestions();
      parseManuscriptView();
      save();
      toast('반영: ' + s.suggestion);
    } else if (act === 'reject') {
      s.status = 'rejected';
      renderSuggestions();
      save();
    } else if (act === 'undo') {
      if (s.status === 'rejected') {
        s.status = 'pending';
        renderSuggestions();
        save();
        toast('다시 검토할 제안으로 되돌렸어요');
        return;
      }
      if (undoAccept(s)) {
        s.status = 'pending';
        renderSuggestions();
        parseManuscriptView();
        save();
        toast('되돌렸어요');
      } else {
        toast('교정한 문장이 수정·삭제되어 되돌릴 수 없어요', true);
      }
    }
  }

  function acceptAll() {
    var pend = state.suggestions.filter(function (s) { return s.status === 'pending'; });
    if (!pend.length) { toast('수락할 제안이 없어요'); return; }
    var n = 0;
    pend.forEach(function (s) {
      if (applySuggestion(s)) { s.status = 'accepted'; n += 1; }
    });
    renderSuggestions();
    parseManuscriptView();
    save();
    toast(n + '개를 한 번에 반영했어요');
  }

  function rejectAll() {
    var pend = state.suggestions.filter(function (s) { return s.status === 'pending'; });
    if (!pend.length) { toast('거절할 제안이 없어요'); return; }
    pend.forEach(function (s) { s.status = 'rejected'; });
    renderSuggestions();
    save();
    toast(pend.length + '개를 거절했어요');
  }

  function copyProofPrompt() {
    var scope = getScope();
    if (!scope || scope.error) { toast((scope && scope.error) || '원고가 비어 있어요', true); return; }
    var text = scope.text.slice(0, CHUNK_CHARS);
    copyText(proofPrompt(text, proofOptions(), scope.label), '교정 프롬프트를 복사했어요. AI 채팅창에 붙여 넣으세요.');
  }

  /* ------------------------------------------------------------- 3번 · 조판·표지 */

  var PRESETS = {
    A5: {
      w: 148, h: 210, label: 'A5 (148×210mm)', name: 'A5',
      standard: { fontSize: 10.5, lineH: 1.75, mIn: 20, mOut: 15, mTop: 18, mBot: 18, bleed: 3 }
    },
    SHIN: {
      w: 152, h: 225, label: '신국판 (152×225mm)', name: '신국판',
      standard: { fontSize: 10.5, lineH: 1.8, mIn: 22, mOut: 17, mTop: 20, mBot: 20, bleed: 3 }
    },
    B5: {
      w: 182, h: 257, label: 'B5 (182×257mm)', name: 'B5',
      standard: { fontSize: 11, lineH: 1.7, mIn: 22, mOut: 18, mTop: 20, mBot: 20, bleed: 3 }
    },
    A4: {
      w: 210, h: 297, label: 'A4 (210×297mm)', name: 'A4',
      standard: { fontSize: 11, lineH: 1.7, mIn: 22, mOut: 20, mTop: 20, mBot: 20, bleed: 3 }
    },
    SQ: {
      w: 200, h: 200, label: '정방형 (200×200mm)', name: '정방형',
      standard: { fontSize: 13, lineH: 1.85, mIn: 20, mOut: 20, mTop: 20, mBot: 20, bleed: 3 }
    },
    KDP: {
      w: 152.4, h: 228.6, label: 'KDP 6×9 (152.4×228.6mm)', name: 'KDP 6×9',
      standard: { fontSize: 10.5, lineH: 1.7, mIn: 20, mOut: 16, mTop: 18, mBot: 18, bleed: 3.2 }
    }
  };

  function layoutNumbers() {
    var l = readLayout();
    var pr = PRESETS[l.preset] || PRESETS.A5;
    var spine = Math.max(2, Math.round((l.pages / 2) * num(l.paper, 0.125) * 10) / 10);
    var totalW = Math.round((pr.w * 2 + spine + l.bleed * 2) * 10) / 10;
    var totalH = Math.round((pr.h + l.bleed * 2) * 10) / 10;
    return { pr: pr, spine: spine, totalW: totalW, totalH: totalH, l: l };
  }

  /* --------- 판형별 한국 출판 표준 자동 세팅 --------- */

  function trimStandard(presetKey) {
    var key = PRESETS[presetKey] ? presetKey : 'A5';
    var pr = PRESETS[key];
    return { key: key, pr: pr, standard: pr.standard };
  }

  function layoutMatchesTrimStandard(l, presetKey) {
    var st = trimStandard(presetKey || l.preset).standard;
    return Math.abs(l.fontSize - st.fontSize) < 0.001 &&
      Math.abs(l.lineH - st.lineH) < 0.001 &&
      l.mIn === st.mIn && l.mOut === st.mOut && l.mTop === st.mTop && l.mBot === st.mBot &&
      Math.abs(l.bleed - st.bleed) < 0.001;
  }

  function syncTrimStandardUi(l) {
    var key = (l && l.preset) || byId('l_preset').value;
    var info = trimStandard(key);
    var matched = layoutMatchesTrimStandard(l || readLayout(), key);
    var badge = byId('trimAutoBadge');
    var note = byId('trimPresetNote');
    if (badge) {
      badge.textContent = matched ? '표준 자동 적용됨' : '직접 수정됨';
      badge.classList.toggle('manual', !matched);
    }
    if (note) {
      note.textContent = matched
        ? info.pr.name + ' 표준값 자동 세팅됨 · 그대로 쓰시면 돼요'
        : '직접 수정 중 · 헷갈리면 [표준값 자동 맞추기]를 눌러 되돌려요';
    }
  }

  function applyTrimPreset(presetKey, announce) {
    var info = trimStandard(presetKey);
    var st = info.standard;
    byId('l_preset').value = info.key;
    byId('l_fontSize').value = String(st.fontSize);
    byId('l_lineH').value = String(st.lineH);
    byId('l_mIn').value = String(st.mIn);
    byId('l_mOut').value = String(st.mOut);
    byId('l_mTop').value = String(st.mTop);
    byId('l_mBot').value = String(st.mBot);
    byId('l_bleed').value = String(st.bleed);
    readLayout();
    renderCover();
    renderColophon();
    updateExportStats();
    save();
    if (announce) toast(info.pr.name + ' 표준 여백·글자 크기로 자동 세팅했어요');
  }

  var COVER_TEMPLATES = ['solid', 'gradient', 'band', 'frame', 'minimal'];
  var TEMPLATE_DEFAULT_TEXT = {
    solid: '#FFFDF8', gradient: '#FFFDF8', band: '#FFFDF8',
    frame: '#3A1029', minimal: '#3A1029'
  };
  // 한국 출판 표준 느낌: 단색·그라데이션·띠지는 제목 왼쪽, 액자·시집 여백형은 가운데
  var TEMPLATE_DEFAULT_TITLE_ALIGN = {
    solid: 'left', gradient: 'left', band: 'left', frame: 'center', minimal: 'center'
  };
  var COVER_H_POS = ['left', 'center', 'right'];
  var COVER_H_POS_HIDE = ['left', 'center', 'right', 'hide'];
  var FONT_SERIF = '"Hahmlet", "Nanum Myeongjo", "Noto Serif KR", "Noto Serif CJK KR", Batang, 바탕, Georgia, serif';
  var FONT_SANS = '"Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", "Noto Sans CJK KR", "Malgun Gothic", system-ui, sans-serif';
  var COVER_MAX_W = 3600;
  var COVER_MAX_H = 4800;
  var COVER_MAX_PIXELS = 12000000; // 약 1200만 화소 상한 — 300dpi 펼침표지(3620×2551 약 924만)를 덮으면서 브라우저 메모리 보호
  var PRINT_DPI = 300;

  function mmToPrintPx(mm) { return Math.max(1, Math.round(mm * PRINT_DPI / 25.4)); }

  function safeColor(v, fallback) {
    return /^#[0-9a-fA-F]{6}$/.test(String(v || '')) ? String(v) : fallback;
  }

  function syncCoverControls() {
    var l = state.layout;
    if (COVER_TEMPLATES.indexOf(l.coverTemplate) < 0) l.coverTemplate = 'solid';
    l.coverColor = safeColor(l.coverColor, '#500724');
    l.coverAccent = safeColor(l.coverAccent, '#D4AF37');
    l.coverTextColor = safeColor(l.coverTextColor, TEMPLATE_DEFAULT_TEXT[l.coverTemplate] || '#FFFDF8');
    if (l.coverFont !== 'sans') l.coverFont = 'serif';
    if (['top', 'center', 'bottom'].indexOf(l.coverTitlePos) < 0) l.coverTitlePos = 'top';
    if (COVER_H_POS.indexOf(l.coverTitleAlign) < 0) l.coverTitleAlign = TEMPLATE_DEFAULT_TITLE_ALIGN[l.coverTemplate] || 'left';
    if (COVER_H_POS_HIDE.indexOf(l.coverAuthorPos) < 0) l.coverAuthorPos = 'left';
    if (COVER_H_POS_HIDE.indexOf(l.coverLogoPos) < 0) l.coverLogoPos = 'right';
    if (COVER_H_POS_HIDE.indexOf(l.coverBarcodePos) < 0) l.coverBarcodePos = 'left';
    l.coverTitleScale = clamp(Math.round(num(l.coverTitleScale, 100)), 70, 140);
    l.coverImageDark = clamp(Math.round(num(l.coverImageDark, 0)), 0, 70);
    l.coverImageMode = l.coverImageMode === 'spread' ? 'spread' : 'front';
    l.coverImageIsFull = !!l.coverImageIsFull;
    l.coverImage = typeof l.coverImage === 'string' ? l.coverImage : '';
    if (!l.coverImage) l.coverImageName = '';
    l.barcodeImage = typeof l.barcodeImage === 'string' ? l.barcodeImage : '';
    if (!l.barcodeImage) l.barcodeImageName = '';

    var cc = byId('c_coverColor'); if (cc) cc.value = l.coverColor;
    var cv = byId('c_coverColorVal'); if (cv) cv.textContent = l.coverColor.toUpperCase();
    var ac = byId('c_coverAccent'); if (ac) ac.value = l.coverAccent;
    var av = byId('c_coverAccentVal'); if (av) av.textContent = l.coverAccent.toUpperCase();
    var tc = byId('c_coverTextColor'); if (tc) tc.value = l.coverTextColor;
    var tv = byId('c_coverTextColorVal'); if (tv) tv.textContent = l.coverTextColor.toUpperCase();

    $all('#swatches .swatch').forEach(function (sw) {
      sw.classList.toggle('active', String(sw.dataset.c).toLowerCase() === l.coverColor.toLowerCase());
    });
    $all('#coverTemplates .tpl-card').forEach(function (b) {
      var on = b.dataset.tpl === l.coverTemplate;
      b.classList.toggle('active', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    var ff = byId('c_fontFamily'); if (ff) ff.value = l.coverFont;
    var ts = byId('c_titleScale'); if (ts) ts.value = String(l.coverTitleScale);
    var tsv = byId('c_titleScaleVal'); if (tsv) tsv.textContent = l.coverTitleScale + '%';
    $all('#coverTitlePos .seg-btn').forEach(function (b) {
      var on = b.dataset.pos === l.coverTitlePos;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    $all('#coverTitleAlign .seg-btn').forEach(function (b) {
      var on = b.dataset.align === l.coverTitleAlign;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var ap = byId('c_authorPos'); if (ap) ap.value = l.coverAuthorPos;
    var lp = byId('c_logoPos'); if (lp) lp.value = l.coverLogoPos;
    var bp = byId('c_barcodePos'); if (bp) bp.value = l.coverBarcodePos;
    $all('#coverImgMode .seg-btn').forEach(function (b) {
      var on = b.dataset.mode === l.coverImageMode;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var dk = byId('c_imgDark'); if (dk) dk.value = String(l.coverImageDark);
    var dkv = byId('c_imgDarkVal'); if (dkv) dkv.textContent = l.coverImageDark + '%';
    var full = byId('c_imgFull'); if (full) full.checked = l.coverImageIsFull;
    var info = byId('coverImgInfo');
    if (info) {
      info.classList.toggle('hidden', !l.coverImage);
      if (l.coverImage) {
        var nm = byId('coverImgName'); if (nm) nm.textContent = l.coverImageName || '내 표지 이미지';
        var sz = byId('coverImgSize'); if (sz) sz.textContent = '약 ' + Math.max(1, Math.round(l.coverImage.length * 0.75 / 1024)) + 'KB';
      }
    }
    var clr = byId('btnClearCoverImg'); if (clr) clr.disabled = !l.coverImage;
    syncBarcodeControls();
  }

  /** 실제 ISBN 바코드 파일 입력 상태 표시 */
  function syncBarcodeControls() {
    var l = state.layout;
    var info = byId('barcodeImgInfo');
    if (info) {
      info.classList.toggle('hidden', !l.barcodeImage);
      if (l.barcodeImage) {
        var nm = byId('barcodeImgName'); if (nm) nm.textContent = l.barcodeImageName || '실제 바코드 이미지';
        var sz = byId('barcodeImgSize'); if (sz) sz.textContent = '약 ' + Math.max(1, Math.round(l.barcodeImage.length * 0.75 / 1024)) + 'KB';
      }
    }
    var clr = byId('btnClearBarcodeImg'); if (clr) clr.disabled = !l.barcodeImage;
    var note = byId('barcodeNote');
    if (note) {
      note.textContent = l.barcodeImage
        ? '✅ 실제 바코드 이미지가 적용됐어요. 미리보기와 [펼침표지 PNG로 받기]에 함께 그려져요.'
        : '※ 기본 바코드는 위치 확인용 모형이에요. 실제 인쇄소 제출 전엔 국립중앙도서관에서 받은 바코드 파일을 올려 주세요!';
      note.classList.toggle('is-ok', !!l.barcodeImage);
    }
  }

  var barcodeImgEl = null;
  var barcodeImgSrc = '';

  function loadBarcodeImageEl(src, cb) {
    if (!src) { cb(null); return; }
    if (barcodeImgEl && barcodeImgSrc === src && barcodeImgEl.complete && barcodeImgEl.naturalWidth) { cb(barcodeImgEl); return; }
    var img = new Image();
    img.onload = function () { barcodeImgEl = img; barcodeImgSrc = src; cb(img); };
    img.onerror = function () { cb(null); };
    img.src = src;
  }

  function handleBarcodeFile(file) {
    if (!file) return;
    var okType = /^image\/(png|jpeg|svg\+xml)$/.test(file.type || '') || /\.(png|jpe?g|svg)$/i.test(file.name || '');
    if (!okType) {
      toast('바코드 파일은 PNG · JPG · SVG 이미지만 올릴 수 있어요.', true);
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast('바코드 파일이 2MB보다 커요. 작은 PNG나 JPG로 올려 주세요.', true);
      return;
    }
    var reader = new FileReader();
    reader.onerror = function () { toast('바코드 파일을 읽지 못했어요. 다른 파일로 다시 시도해 주세요.', true); };
    reader.onload = function () {
      var dataUrl = String(reader.result || '');
      var probe = new Image();
      probe.onload = function () {
        state.layout.barcodeImage = dataUrl;
        state.layout.barcodeImageName = file.name || '바코드 이미지';
        barcodeImgEl = probe;
        barcodeImgSrc = dataUrl;
        syncBarcodeControls();
        renderCover();
        save();
        toast('실제 바코드 이미지를 넣었어요. 미리보기와 펼침표지 PNG에 함께 그려져요');
      };
      probe.onerror = function () { toast('바코드 이미지를 열지 못했어요. PNG · JPG 파일로 다시 시도해 주세요.', true); };
      probe.src = dataUrl;
    };
    reader.readAsDataURL(file);
  }

  function clearBarcodeImage() {
    state.layout.barcodeImage = '';
    state.layout.barcodeImageName = '';
    barcodeImgEl = null;
    barcodeImgSrc = '';
    var inp = byId('c_barcodeImage'); if (inp) inp.value = '';
    syncBarcodeControls();
    renderCover();
    save();
    toast('바코드를 지우고 기본 모형으로 되돌렸어요');
  }

  function renderCover() {
    var n = layoutNumbers();
    byId('spSize').textContent = n.pr.w + '×' + n.pr.h;
    byId('spSpine').textContent = n.spine.toFixed(1) + 'mm';
    byId('spTotal').textContent = n.totalW.toFixed(1) + '×' + n.totalH.toFixed(1);
    byId('spreadNote').textContent = '도련 ' + n.l.bleed + 'mm 포함 펼침표지 ' + n.totalW.toFixed(1) + ' × ' + n.totalH.toFixed(1) + ' mm · 책등 ' + n.spine.toFixed(1) + 'mm · 인쇄 300dpi ' + mmToPrintPx(n.totalW) + '×' + mmToPrintPx(n.totalH) + 'px';

    var spread = byId('coverSpread');
    var l = state.layout;
    spread.style.aspectRatio = n.totalW + ' / ' + n.totalH;
    var spinePct = clamp((n.spine / n.totalW) * 100, 1.2, 12);
    byId('cbSpine').style.width = spinePct + '%';

    // 템플릿·글자 설정은 CSS 변수로, 색·템플릿·글씨체·배치를 한곳에서 바꾼다
    spread.style.setProperty('--cov-bg', l.coverColor || '#500724');
    spread.style.setProperty('--cov-accent', l.coverAccent || '#D4AF37');
    spread.style.setProperty('--cov-text', l.coverTextColor || '#FFFDF8');
    spread.style.setProperty('--cov-scale', String(clamp(num(l.coverTitleScale, 100), 70, 140) / 100));
    spread.dataset.tpl = COVER_TEMPLATES.indexOf(l.coverTemplate) >= 0 ? l.coverTemplate : 'solid';
    spread.dataset.pos = ['top', 'center', 'bottom'].indexOf(l.coverTitlePos) >= 0 ? l.coverTitlePos : 'top';
    spread.dataset.titleAlign = COVER_H_POS.indexOf(l.coverTitleAlign) >= 0 ? l.coverTitleAlign : 'left';
    spread.dataset.font = l.coverFont === 'sans' ? 'sans' : 'serif';

    // 내 표지 이미지 (앞표지 / 전체 펼침표지 / 어둡기 / 완성본)
    var hasImg = !!l.coverImage;
    var useSpread = hasImg && l.coverImageMode === 'spread';
    var useFront = hasImg && !useSpread;
    var dark = clamp(num(l.coverImageDark, 0), 0, 70) / 100;
    spread.classList.toggle('has-spread-img', useSpread);
    byId('cbFront').classList.toggle('has-front-img', useFront);
    spread.classList.toggle('is-full', hasImg && !!l.coverImageIsFull);
    var overlay = 'linear-gradient(rgba(0,0,0,' + dark + '), rgba(0,0,0,' + dark + ')), url("' + (l.coverImage || '') + '")';
    byId('coverSpreadImg').style.backgroundImage = useSpread ? overlay : 'none';
    byId('coverFrontImg').style.backgroundImage = useFront ? overlay : 'none';

    byId('cbSpine').textContent = (state.plan.title || '책 제목').slice(0, 24);
    byId('pvTitle').textContent = state.plan.title || '책 제목';
    byId('pvSub').textContent = state.plan.sub || '';
    byId('pvKicker').textContent = (state.plan.genre || '책') + ' · ' + (state.plan.publisher || '미아북스');
    byId('pvAuthor').textContent = state.plan.author ? state.plan.author + ' 지음' : '';
    byId('pvBackText').textContent = byId('c_backText').value || '뒷표지 소개글이 여기에 들어갑니다.';

    // 저자명·출판사 로고·바코드 위치 (안전 여백 안에서만 움직입니다)
    function placeCoverBottomItem(el, pos, stacked) {
      if (!el) return;
      el.classList.remove('pos-left', 'pos-center', 'pos-right');
      if (pos === 'hide') { el.hidden = true; return; }
      el.hidden = false;
      el.classList.add('pos-' + (COVER_H_POS.indexOf(pos) >= 0 ? pos : 'left'));
      el.style.bottom = stacked ? '1.45em' : '';
    }
    var bottomSameSlot = (l.coverAuthorPos !== 'hide' && l.coverLogoPos !== 'hide' && l.coverAuthorPos === l.coverLogoPos);
    placeCoverBottomItem(byId('pvAuthor'), l.coverAuthorPos, bottomSameSlot);
    placeCoverBottomItem(byId('pvLogo'), l.coverLogoPos, false);
    var bc = byId('pvBarcode');
    bc.dataset.pos = COVER_H_POS_HIDE.indexOf(l.coverBarcodePos) >= 0 ? l.coverBarcodePos : 'left';
    bc.style.alignSelf = l.coverBarcodePos === 'hide' ? 'auto'
      : (l.coverBarcodePos === 'center' ? 'center' : (l.coverBarcodePos === 'right' ? 'flex-end' : 'flex-start'));

    var bcOut = byId('pvBarcode');
    if (state.layout.barcodeImage) {
      bcOut.classList.add('has-barcode-img');
      bcOut.innerHTML = '<img src="' + esc(state.layout.barcodeImage) + '" alt="실제 ISBN 바코드 이미지">';
    } else {
      bcOut.classList.remove('has-barcode-img');
      var isbn = byId('k_isbnP').value.trim() || '979-11-00000-00-7';
      var price = byId('k_price').value.trim() || '15,000원';
      bcOut.innerHTML = '<div class="bars"></div>ISBN ' + esc(isbn) + '<br>' + esc(price);
    }

    // 본문 조판 미리보기 — 문단(<p>)마다 호흡을 살려 실제 책 페이지처럼 보여 줍니다.
    renderTypesetPreview(n.l);
    syncTrimStandardUi(n.l);
  }

  function typesetParagraphs(text, maxParas, maxChars) {
    var rawLines = String(text || '').split(/\r?\n/);
    var marks = markManuscriptChapterLines(rawLines);
    var out = [];
    var chars = 0;
    for (var i = 0; i < rawLines.length; i++) {
      var t = rawLines[i].replace(/\s+/g, ' ').trim();
      if (!t) continue;
      if (marks[i] || /^#{2,}\s+\S/.test(t) || /^\d+\.\d+\.?\s*\S/.test(t)) continue;
      if (/^-{3,}$/.test(t)) continue;
      out.push(t);
      chars += t.length;
      if (out.length >= (maxParas || 10) || chars >= (maxChars || 1600)) break;
    }
    return out;
  }

  function renderTypesetPreview(l) {
    var prev = byId('typesetPreview');
    if (!prev) return;
    // 종이의 pt를 화면 px(96dpi)로 옮겨 판형별 글자 크기 차이가 눈에 보이게 합니다.
    var px = clamp(l.fontSize * (96 / 72), 11, 22);
    prev.style.fontSize = px.toFixed(1) + 'px';
    prev.style.lineHeight = String(l.lineH);
    prev.innerHTML = '';

    var paras = typesetParagraphs(state.manuscript, 10, 1600);
    if (!paras.length) {
      var ph = document.createElement('p');
      ph.className = 'tp-placeholder';
      ph.textContent = '본문 조판 미리보기입니다. 원고를 넣으면 문단 모양 그대로 이 자리에 보여요. 판형을 바꾸면 글자 크기·줄간격·여백이 자동으로 맞춰집니다.';
      prev.appendChild(ph);
      return;
    }
    paras.forEach(function (t) {
      var p = document.createElement('p');
      p.textContent = t;
      prev.appendChild(p);
    });
  }

  function shadeHex(hex, pct) {
    var h = String(hex || '#000000').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    if (!isFinite(n)) return hex;
    var r = clamp(((n >> 16) & 255) + pct, 0, 255);
    var g = clamp(((n >> 8) & 255) + pct, 0, 255);
    var b = clamp((n & 255) + pct, 0, 255);
    return '#' + [r, g, b].map(function (x) { return Math.round(x).toString(16).padStart(2, '0'); }).join('');
  }

  /* ---------------------------------------------------- 표지 이미지·캔버스 렌더 */

  var coverImgEl = null;
  var coverImgSrc = '';

  function loadCoverImageEl(src, cb) {
    if (!src) { cb(null); return; }
    if (coverImgEl && coverImgSrc === src && coverImgEl.complete && coverImgEl.naturalWidth) { cb(coverImgEl); return; }
    var img = new Image();
    img.onload = function () { coverImgEl = img; coverImgSrc = src; cb(img); };
    img.onerror = function () { cb(null); };
    img.src = src;
  }

  function handleCoverImageFile(file) {
    if (!file) return;
    if (!/^image\//.test(file.type || '')) {
      toast('이미지 파일(JPG·PNG·WebP)만 올릴 수 있어요.', true);
      return;
    }
    var reader = new FileReader();
    reader.onerror = function () { toast('이미지를 읽지 못했어요. 다른 파일로 다시 시도해 주세요.', true); };
    reader.onload = function () {
      var dataUrl = String(reader.result || '');
      var img = new Image();
      img.onload = function () {
        try {
          var w = img.naturalWidth || img.width;
          var h = img.naturalHeight || img.height;
          var pixelScale = Math.sqrt(COVER_MAX_PIXELS / Math.max(1, w * h));
          var scale = Math.min(1, COVER_MAX_W / w, COVER_MAX_H / h, pixelScale);
          var outW = Math.max(1, Math.round(w * scale));
          var outH = Math.max(1, Math.round(h * scale));
          var out = dataUrl;
          if (scale < 1) {
            var cv = document.createElement('canvas');
            cv.width = outW; cv.height = outH;
            var cx = cv.getContext('2d');
            cx.fillStyle = '#FFFFFF';
            cx.fillRect(0, 0, outW, outH);
            cx.imageSmoothingQuality = 'high';
            cx.drawImage(img, 0, 0, outW, outH);
            out = cv.toDataURL('image/jpeg', 0.85);
          }
          state.layout.coverImage = out;
          state.layout.coverImageName = file.name || '내 표지 이미지';
          coverImgEl = img;
          coverImgSrc = out;
          syncCoverControls();
          renderCover();
          save();
          toast('표지 이미지를 넣었어요' + (scale < 1 ? ' (인쇄용 고해상도 기준 ' + outW + '×' + outH + 'px로 줄였어요)' : ''));
        } catch (err) {
          toast('이미지를 표지에 넣지 못했어요: ' + (err.message || ''), true);
        }
      };
      img.onerror = function () { toast('이미지 파일을 열지 못했어요. JPG·PNG 파일로 다시 시도해 주세요.', true); };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  }

  function clearCoverImage() {
    state.layout.coverImage = '';
    state.layout.coverImageName = '';
    coverImgEl = null;
    coverImgSrc = '';
    var inp = byId('c_coverImage'); if (inp) inp.value = '';
    syncCoverControls();
    renderCover();
    save();
    toast('표지 이미지를 지웠어요');
  }

  function dataUrlBytes(dataUrl) {
    var m = String(dataUrl || '').match(/^data:([^;,]+)?(;base64)?,([\s\S]*)$/);
    if (!m) return new Uint8Array(0);
    if (m[2]) {
      var bin = atob(m[3]);
      var arr = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      return arr;
    }
    var txt = decodeURIComponent(m[3]);
    var out = new Uint8Array(txt.length);
    for (var j = 0; j < txt.length; j++) out[j] = txt.charCodeAt(j) & 255;
    return out;
  }

  function wrapCanvasText(ctx, text, maxWidth, maxLines) {
    var lines = [];
    var paras = String(text || '').split(/\n+/);
    paras.forEach(function (para) {
      var t = para.trim();
      if (!t) return;
      var words = t.split(/\s+/);
      var line = '';
      words.forEach(function (word) {
        var test = line ? line + ' ' + word : word;
        if (ctx.measureText(test).width <= maxWidth) { line = test; return; }
        if (line) { lines.push(line); line = ''; }
        var cur = '';
        for (var i = 0; i < word.length; i++) {
          var ch = word.charAt(i);
          if (!cur || ctx.measureText(cur + ch).width <= maxWidth) cur += ch;
          else { lines.push(cur); cur = ch; }
        }
        line = cur;
      });
      if (line) lines.push(line);
    });
    if (maxLines && lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      var last = lines[maxLines - 1];
      while (last.length && ctx.measureText(last + '…').width > maxWidth) last = last.slice(0, -1);
      lines[maxLines - 1] = last + '…';
    }
    return lines;
  }

  function drawImageCoverFit(ctx, img, x, y, w, h) {
    var iw = img.naturalWidth || img.width || 0;
    var ih = img.naturalHeight || img.height || 0;
    if (!iw || !ih) return;
    var sr = iw / ih, tr = w / h;
    var sx, sy, sw, sh;
    if (sr > tr) { sw = ih * tr; sh = ih; sx = (iw - sw) / 2; sy = 0; }
    else { sw = iw; sh = iw / tr; sx = 0; sy = (ih - sh) / 2; }
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  }

  function coverMetrics(mode, targetMM) {
    var n = layoutNumbers();
    var pr = n.pr, l = n.l, bleed = l.bleed;
    var W, H;
    // 인쇄·전자책용 표지는 모두 mm를 300dpi 픽셀로 환산합니다: px = round(mm × 300 / 25.4)
    // targetMM을 주면(예: PDF 전자책 완성기) 판형 대신 그 크기(mm)에 맞춰 그립니다.
    if (targetMM && num(targetMM.w, 0) > 0 && num(targetMM.h, 0) > 0) { W = mmToPrintPx(num(targetMM.w, pr.w)); H = mmToPrintPx(num(targetMM.h, pr.h)); }
    else if (mode === 'spread') { W = mmToPrintPx(n.totalW); H = mmToPrintPx(n.totalH); }
    else if (mode === 'fronttrim') { W = mmToPrintPx(pr.w); H = mmToPrintPx(pr.h); }
    else { W = mmToPrintPx(pr.w + bleed * 2); H = mmToPrintPx(pr.h + bleed * 2); }
    return { W: W, H: H, pr: pr, l: l, bleed: bleed, spineMm: n.spine, totalW: n.totalW, totalH: n.totalH };
  }

  function buildCoverCanvas(mode, img, barcodeImg, targetMM) {
    mode = (mode === 'front' || mode === 'fronttrim') ? mode : 'spread';
    var m = coverMetrics(mode, targetMM);
    var W = m.W, H = m.H, l = m.l, pr = m.pr, bleed = m.bleed;
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var ctx = cv.getContext('2d');
    var tpl = COVER_TEMPLATES.indexOf(l.coverTemplate) >= 0 ? l.coverTemplate : 'solid';
    var bg = l.coverColor || '#500724';
    var accent = l.coverAccent || '#D4AF37';
    var textColor = l.coverTextColor || '#FFFDF8';
    var scale = clamp(num(l.coverTitleScale, 100), 70, 140) / 100;
    var fontFamily = l.coverFont === 'sans' ? FONT_SANS : FONT_SERIF;
    var pos = l.coverTitlePos || 'top';
    var titleAlign = COVER_H_POS.indexOf(l.coverTitleAlign) >= 0 ? l.coverTitleAlign : 'left';
    var authorPos = COVER_H_POS_HIDE.indexOf(l.coverAuthorPos) >= 0 ? l.coverAuthorPos : 'left';
    var logoPos = COVER_H_POS_HIDE.indexOf(l.coverLogoPos) >= 0 ? l.coverLogoPos : 'right';
    var barcodePos = COVER_H_POS_HIDE.indexOf(l.coverBarcodePos) >= 0 ? l.coverBarcodePos : 'left';
    var hasImg = !!img && !!l.coverImage;
    var imgMode = l.coverImageMode === 'spread' ? 'spread' : 'front';
    var isFull = hasImg && !!l.coverImageIsFull;
    var dark = clamp(num(l.coverImageDark, 0), 0, 70) / 100;

    var spinePx = mode === 'spread' ? Math.max(2, Math.round((m.spineMm / m.totalW) * W)) : 0;
    var faceW = mode === 'spread' ? (W - spinePx) / 2 : W;
    var backX = 0;
    var spineX = faceW;
    var frontX = mode === 'spread' ? faceW + spinePx : 0;
    var spreadImageActive = hasImg && imgMode === 'spread' && mode === 'spread';

    function setFont(px, weight, family) {
      ctx.font = (weight || 400) + ' ' + Math.max(1, px).toFixed(1) + 'px ' + (family || fontFamily);
    }

    function drawLines(lines, x, y, lh, color, alpha, align) {
      ctx.save();
      ctx.fillStyle = color;
      if (alpha != null) ctx.globalAlpha = alpha;
      ctx.textBaseline = 'top';
      ctx.textAlign = align || 'left';
      lines.forEach(function (line, i) { ctx.fillText(line, x, y + i * lh); });
      ctx.restore();
    }

    function fillTemplate(x, w, isSpine) {
      ctx.save();
      ctx.beginPath(); ctx.rect(x, 0, w, H); ctx.clip();
      if (tpl === 'gradient') {
        var g = isSpine ? ctx.createLinearGradient(x, 0, x, H) : ctx.createLinearGradient(x, 0, x + w, H);
        g.addColorStop(0, bg); g.addColorStop(1, accent);
        ctx.fillStyle = g; ctx.fillRect(x, 0, w, H);
      } else if (tpl === 'band') {
        ctx.fillStyle = bg; ctx.fillRect(x, 0, w, H);
        ctx.fillStyle = accent;
        ctx.fillRect(x, H * 0.62, w, H * 0.016);
        ctx.fillRect(x, H * 0.66, w, H * 0.34);
      } else if (tpl === 'frame') {
        ctx.fillStyle = '#FFFDF8'; ctx.fillRect(x, 0, w, H);
        var u = Math.max(1, W / 560);
        ctx.strokeStyle = bg; ctx.lineWidth = Math.max(2, u * 2);
        ctx.strokeRect(x + u, u, w - u * 2, H - u * 2);
        ctx.strokeStyle = accent; ctx.lineWidth = Math.max(1, u);
        ctx.strokeRect(x + u * 2.6, u * 2.6, w - u * 5.2, H - u * 5.2);
        ctx.strokeRect(x + u * 10.6, u * 10.6, w - u * 21.2, H - u * 21.2);
      } else if (tpl === 'minimal') {
        ctx.fillStyle = '#FBF8F1'; ctx.fillRect(x, 0, w, H);
        if (!isSpine) {
          ctx.fillStyle = accent;
          ctx.fillRect(x + w * 0.16, H * 0.16, w * 0.68, Math.max(2, H * 0.004));
        }
      } else {
        ctx.fillStyle = bg; ctx.fillRect(x, 0, w, H);
      }
      ctx.restore();
    }

    function drawBarcode(faceX) {
      if (barcodePos === 'hide') return;
      var isbnEl = byId('k_isbnP');
      var priceEl = byId('k_price');
      var isbn = (isbnEl && isbnEl.value.trim()) || '979-11-00000-00-7';
      var price = (priceEl && priceEl.value.trim()) || '15,000원';
      var bPadX = faceW * (tpl === 'frame' ? 0.062 : 0.045);
      var bw = Math.min(faceW - bPadX * 2, faceW * 0.42);
      var bh = H * 0.1;
      var y = H - H * 0.032 - bh;
      var bpad = bw * 0.055;
      var bx = faceX + bPadX;
      if (barcodePos === 'center') bx = faceX + (faceW - bw) / 2;
      else if (barcodePos === 'right') bx = faceX + faceW - bPadX - bw;
      ctx.save();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(bx, y, bw, bh);
      // 실제 바코드 이미지가 올라와 있으면 흰 안전 박스 안에 비율을 유지해 그립니다.
      if (barcodeImg && barcodeImg.complete && barcodeImg.naturalWidth) {
        var pad = Math.max(2, bpad * 0.7);
        var boxW = bw - pad * 2;
        var boxH = bh - pad * 2;
        var sc = Math.min(boxW / barcodeImg.naturalWidth, boxH / barcodeImg.naturalHeight);
        var dw = Math.max(1, Math.round(barcodeImg.naturalWidth * sc));
        var dh = Math.max(1, Math.round(barcodeImg.naturalHeight * sc));
        var dx = bx + (bw - dw) / 2;
        var dy = y + (bh - dh) / 2;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(barcodeImg, dx, dy, dw, dh);
        ctx.restore();
        return;
      }
      var barsH = bh * 0.4;
      var unit = Math.max(1, (bw - bpad * 2) / 90);
      var end = bx + bw - bpad;
      ctx.fillStyle = '#111111';
      for (var bx0 = bx + bpad; bx0 < end; bx0 += unit * 6) {
        ctx.fillRect(bx0, y + bpad * 0.7, Math.min(unit, end - bx0), barsH);
        if (bx0 + unit * 2 < end) ctx.fillRect(bx0 + unit * 2, y + bpad * 0.7, Math.min(unit * 2, end - (bx0 + unit * 2)), barsH);
      }
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      var ty = y + bpad * 0.7 + barsH + bh * 0.05;
      setFont(faceW * 0.028, 700, FONT_SANS);
      ctx.fillText('ISBN ' + isbn, bx + bw / 2, ty);
      setFont(faceW * 0.024, 600, FONT_SANS);
      ctx.fillText(price, bx + bw / 2, ty + bh * 0.2);
      ctx.restore();
    }

    function drawBack(x) {
      var padX = faceW * (tpl === 'frame' ? 0.062 : 0.045);
      var padTop = H * (tpl === 'minimal' ? 0.062 : (tpl === 'frame' ? 0.046 : 0.032));
      var innerW = faceW - padX * 2;
      if (!isFull) {
        var kickerPx = faceW * 0.028;
        var backPx = faceW * 0.032;
        var lightTpl = (tpl === 'frame' || tpl === 'minimal');
        ctx.save();
        ctx.globalAlpha = lightTpl ? 0.72 : 0.9;
        setFont(kickerPx, 500);
        ctx.fillStyle = lightTpl ? textColor : accent;
        ctx.textBaseline = 'top'; ctx.textAlign = 'left';
        ctx.fillText('지은이의 말', x + padX, padTop);
        ctx.restore();

        var backText = (byId('c_backText') && byId('c_backText').value) || '뒷표지 소개글이 여기에 들어갑니다.';
        var barcodeTop = barcodePos === 'hide' ? (H - H * 0.032) : (H - H * 0.032 - H * 0.1);
        var textTop = padTop + kickerPx * 1.8;
        var avail = barcodeTop - textTop - H * 0.02;
        setFont(backPx, 400);
        var maxLines = Math.max(1, Math.floor(avail / (backPx * 1.55)));
        var backLines = wrapCanvasText(ctx, backText, innerW, maxLines);
        drawLines(backLines, x + padX, textTop, backPx * 1.55, textColor, 0.95);
      }
      drawBarcode(x);
    }

    function drawSpine(x) {
      if (isFull) return;
      var title = (state.plan.title || '책 제목').slice(0, 24);
      var fs = Math.max(6, Math.min(spinePx * 0.5, faceW * 0.032));
      setFont(fs, 700);
      ctx.save();
      ctx.fillStyle = textColor;
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      var chars = title.split('');
      var step = fs * 1.12;
      var maxChars = Math.max(1, Math.floor((H - 16) / step));
      if (chars.length > maxChars) chars = chars.slice(0, maxChars);
      var startY = Math.max(6, (H - chars.length * step) / 2);
      var cx = x + spinePx / 2;
      chars.forEach(function (ch, i) { ctx.fillText(ch, cx, startY + i * step); });
      ctx.restore();
    }

    function drawFront(x, withImage) {
      var isFrame = tpl === 'frame';
      var padX = faceW * (isFrame ? 0.062 : 0.045);
      var padTop = H * (tpl === 'minimal' ? 0.072 : (isFrame ? 0.05 : 0.032));
      var padBottom = H * 0.035;
      var innerW = faceW - padX * 2;

      if (withImage && hasImg) {
        drawImageCoverFit(ctx, img, x, 0, faceW, H);
        if (dark > 0) { ctx.fillStyle = 'rgba(0,0,0,' + dark + ')'; ctx.fillRect(x, 0, faceW, H); }
      }
      if (isFull) return;

      var title = state.plan.title || '책 제목';
      var sub = state.plan.sub || '';
      var kicker = (state.plan.genre || '책') + ' · ' + (state.plan.publisher || '미아북스');
      var author = state.plan.author ? state.plan.author + ' 지음' : '';
      var lightTpl = (tpl === 'frame' || tpl === 'minimal');
      var kColor = lightTpl ? textColor : accent;

      var kickerPx = faceW * 0.029;
      var titlePx = faceW * 0.072 * scale;
      var subPx = faceW * 0.035;
      var smallPx = faceW * 0.033;

      setFont(kickerPx, 500);
      var kickerLines = wrapCanvasText(ctx, kicker, innerW, 1);
      setFont(titlePx, 700);
      var titleLines = wrapCanvasText(ctx, title, innerW, 4);
      var subLines = [];
      if (sub) { setFont(subPx, 400); subLines = wrapCanvasText(ctx, sub, innerW, 2); }

      var gap = faceW * 0.018;
      var kickerH = kickerPx * 1.2;
      var titleLH = titlePx * 1.32;
      var subLH = subPx * 1.45;
      var blockH = kickerH + gap + titleLines.length * titleLH + (subLines.length ? gap + subLines.length * subLH : 0);
      var bottomH = smallPx * 1.4;
      var bottomRowStep = bottomH + 1;
      var bottomStack = (author && authorPos !== 'hide' && logoPos !== 'hide' && authorPos === logoPos) ? 2 : 1;
      var bottomTotalH = bottomH + (bottomStack - 1) * bottomRowStep;
      var topY;
      if (pos === 'center') topY = (H - blockH) / 2;
      else if (pos === 'bottom') topY = H - padBottom - bottomTotalH - gap * 2 - blockH;
      else topY = padTop;
      topY = Math.max(H * 0.03, topY);

      // 제목 가로 정렬: 왼쪽 / 가운데 / 오른쪽 모두 안전 여백(padX) 안쪽에서만 그립니다.
      var alignX = titleAlign === 'center' ? (x + faceW / 2)
        : (titleAlign === 'right' ? (x + faceW - padX) : (x + padX));

      ctx.save();
      ctx.globalAlpha = lightTpl ? 0.72 : 0.9;
      setFont(kickerPx, 500);
      drawLines(kickerLines, alignX, topY, kickerH, kColor, null, titleAlign);
      ctx.restore();

      var ty = topY + kickerH + gap;
      setFont(titlePx, 700);
      drawLines(titleLines, alignX, ty, titleLH, textColor, 1, titleAlign);
      ty += titleLines.length * titleLH;
      if (subLines.length) {
        ty += gap;
        setFont(subPx, 400);
        drawLines(subLines, alignX, ty, subLH, textColor, 0.9, titleAlign);
      }

      // 저자명·출판사 로고: 슬롯(왼쪽/가운데/오른쪽)별로 배치, 같은 슬롯이면 위아래로 쌓습니다.
      var by = H - padBottom - bottomH;
      var bottomSlots = {};
      function addBottomItem(text, slot, fontPx, weight) {
        if (!text || slot === 'hide') return;
        if (!bottomSlots[slot]) bottomSlots[slot] = [];
        bottomSlots[slot].push({ text: text, fontPx: fontPx, weight: weight });
      }
      addBottomItem(author, authorPos, smallPx, 500);
      addBottomItem('MIA BOOKS', logoPos, smallPx * 0.95, 800);
      Object.keys(bottomSlots).forEach(function (slot) {
        var items = bottomSlots[slot];
        var bx = slot === 'center' ? (x + faceW / 2) : (slot === 'right' ? (x + faceW - padX) : (x + padX));
        var align = slot === 'center' ? 'center' : (slot === 'right' ? 'right' : 'left');
        ctx.save();
        ctx.fillStyle = textColor; ctx.textBaseline = 'top'; ctx.textAlign = align;
        items.forEach(function (it, idx) {
          var rowY = by - (items.length - 1 - idx) * bottomRowStep;
          setFont(it.fontPx, it.weight);
          ctx.fillText(it.text, bx, rowY);
        });
        ctx.restore();
      });
    }

    function drawSpreadImageFrontCrop() {
      var offW = 3600;
      var offH = Math.round(offW * m.totalH / m.totalW);
      var off = document.createElement('canvas');
      off.width = offW; off.height = offH;
      var o = off.getContext('2d');
      drawImageCoverFit(o, img, 0, 0, offW, offH);
      var startFrac = (pr.w + bleed + m.spineMm) / m.totalW;
      var wFrac = (pr.w + bleed) / m.totalW;
      ctx.drawImage(off, offW * startFrac, 0, offW * wFrac, offH, 0, 0, W, H);
    }

    if (spreadImageActive) {
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
      drawImageCoverFit(ctx, img, 0, 0, W, H);
      if (dark > 0) { ctx.fillStyle = 'rgba(0,0,0,' + dark + ')'; ctx.fillRect(0, 0, W, H); }
      drawBack(backX);
      drawSpine(spineX);
      drawFront(frontX, false);
    } else if (mode === 'spread') {
      fillTemplate(backX, faceW, false);
      fillTemplate(spineX, spinePx, true);
      fillTemplate(frontX, faceW, false);
      drawBack(backX);
      drawSpine(spineX);
      drawFront(frontX, hasImg && imgMode === 'front');
    } else {
      fillTemplate(0, faceW, false);
      if (hasImg && imgMode === 'spread') {
        drawSpreadImageFrontCrop();
        if (dark > 0) { ctx.fillStyle = 'rgba(0,0,0,' + dark + ')'; ctx.fillRect(0, 0, W, H); }
        drawFront(0, false);
      } else {
        drawFront(0, hasImg && imgMode === 'front');
      }
    }

    return cv;
  }

  function coverDataUrl(mode, img, mime, quality) {
    try {
      return buildCoverCanvas(mode, img).toDataURL(mime || 'image/png', quality);
    } catch (e) {
      return '';
    }
  }

  /* --------- PNG 300dpi(pHYs) · JPEG 300dpi(JFIF) 메타 넣기 --------- */

  function crc32Bytes(u8) {
    if (window.MiaEpub && typeof window.MiaEpub.crc32 === 'function') return window.MiaEpub.crc32(u8);
    var crc = 0xFFFFFFFF;
    for (var i = 0; i < u8.length; i++) {
      crc ^= u8[i];
      for (var k = 0; k < 8; k++) crc = (crc & 1) ? (0xEDB88320 ^ (crc >>> 1)) : (crc >>> 1);
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  /** PNG IHDR 바로 뒤에 pHYs(1m당 픽셀 수) 청크를 끼워 넣어 300dpi 정보를 기록합니다. */
  function pngWithDpi(u8, dpi) {
    try {
      if (!u8 || u8.length < 33) return u8;
      var sig = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
      for (var s = 0; s < 8; s++) if (u8[s] !== sig[s]) return u8;
      var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
      var ihdrLen = dv.getUint32(8);
      var insertAt = 8 + 4 + 4 + ihdrLen + 4; // IHDR 청크 끝
      if (insertAt > u8.length) return u8;
      var ppm = Math.round(dpi / 0.0254); // 300dpi → 11811 px/m
      var chunk = new Uint8Array(4 + 4 + 9 + 4);
      var cv = new DataView(chunk.buffer);
      cv.setUint32(0, 9);
      chunk[4] = 0x70; chunk[5] = 0x48; chunk[6] = 0x59; chunk[7] = 0x73; // "pHYs"
      cv.setUint32(8, ppm);
      cv.setUint32(12, ppm);
      chunk[16] = 1; // 단위: m
      cv.setUint32(17, crc32Bytes(chunk.subarray(4, 17)));
      var out = new Uint8Array(u8.length + chunk.length);
      out.set(u8.subarray(0, insertAt), 0);
      out.set(chunk, insertAt);
      out.set(u8.subarray(insertAt), insertAt + chunk.length);
      return out;
    } catch (e) { return u8; }
  }

  /** JPEG의 JFIF APP0 헤더에 300dpi 해상도(units=1, 300×300)를 기록합니다.
   *  이미 들어 있는 JFIF APP0 세그먼트(FF E0 … "JFIF\0")의 해상도 바이트를
   *  제자리에서(in-place) 바꿉니다. APP0를 앞에 또 끼워 넣지 않습니다. */
  function jpegWithDpi(u8, dpi) {
    try {
      if (!u8 || u8.length < 4 || u8[0] !== 0xFF || u8[1] !== 0xD8) return u8;
      // SOI(FF D8) 뒤의 세그먼트를 차례로 보며 "JFIF\0" APP0를 찾습니다.
      var pos = 2;
      while (pos + 4 <= u8.length) {
        if (u8[pos] !== 0xFF) break;
        var marker = u8[pos + 1];
        if (marker === 0xFF) { pos += 1; continue; }
        if (marker === 0xD8 || marker === 0x01 || (marker >= 0xD0 && marker <= 0xD7)) { pos += 2; continue; }
        if (marker === 0xDA || marker === 0xD9) break;
        var segLen = (u8[pos + 2] << 8) | u8[pos + 3];
        if (segLen < 2) break;
        if (marker === 0xE0 && segLen >= 16 &&
            u8[pos + 4] === 0x4A && u8[pos + 5] === 0x46 && u8[pos + 6] === 0x49 &&
            u8[pos + 7] === 0x46 && u8[pos + 8] === 0x00) {
          var out = new Uint8Array(u8);
          var dv = new DataView(out.buffer, out.byteOffset, out.byteLength);
          out[pos + 11] = 1;            // density units: 1 = dots per inch
          dv.setUint16(pos + 12, dpi);  // Xdensity (big-endian)
          dv.setUint16(pos + 14, dpi);  // Ydensity (big-endian)
          return out;
        }
        pos += 2 + segLen;
      }
      // JFIF APP0가 없을 때만 SOI(FF D8) 바로 뒤에 JFIF APP0 18바이트를 끼워 넣습니다.
      var app0 = new Uint8Array([
        0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00,
        0x01, 0x01, 0x01, (dpi >> 8) & 255, dpi & 255, (dpi >> 8) & 255, dpi & 255, 0x00, 0x00
      ]);
      var res = new Uint8Array(u8.length + app0.length);
      res.set(u8.subarray(0, 2), 0);
      res.set(app0, 2);
      res.set(u8.subarray(2), 2 + app0.length);
      return res;
    } catch (e) { return u8; }
  }

  function canvasToPngBlobAtDpi(cv, dpi) {
    return new Promise(function (resolve) {
      function finish(blob) {
        if (!blob) { resolve(null); return; }
        if (blob.arrayBuffer) {
          blob.arrayBuffer().then(function (buf) {
            var withDpi = pngWithDpi(new Uint8Array(buf), dpi);
            resolve(new Blob([withDpi], { type: 'image/png' }));
          }).catch(function () { resolve(blob); });
        } else resolve(blob);
      }
      if (cv.toBlob) cv.toBlob(finish, 'image/png');
      else finish(new Blob([pngWithDpi(dataUrlBytes(cv.toDataURL('image/png')), dpi)], { type: 'image/png' }));
    });
  }

  function canvasToJpegBlobAtDpi(cv, quality, dpi) {
    return new Promise(function (resolve) {
      function finish(blob) {
        if (!blob) { resolve(null); return; }
        if (blob.arrayBuffer) {
          blob.arrayBuffer().then(function (buf) {
            var withDpi = jpegWithDpi(new Uint8Array(buf), dpi);
            resolve(new Blob([withDpi], { type: 'image/jpeg' }));
          }).catch(function () { resolve(blob); });
        } else resolve(blob);
      }
      if (cv.toBlob) cv.toBlob(finish, 'image/jpeg', quality);
      else finish(new Blob([jpegWithDpi(dataUrlBytes(cv.toDataURL('image/jpeg', quality)), dpi)], { type: 'image/jpeg' }));
    });
  }

  function exportCoverPng() {
    if (!requireLicense('펼침표지 PNG로 받기')) return;
    readLayout();
    readPlan();
    readColophon();
    var btn = byId('btnDlCoverPng');
    if (btn) btn.disabled = true;
    loadCoverImageEl(state.layout.coverImage, function (img) {
      loadBarcodeImageEl(state.layout.barcodeImage, function (bimg) {
        var cv;
        try { cv = buildCoverCanvas('spread', img, bimg); }
        catch (e) { if (btn) btn.disabled = false; toast('펼침표지를 그리지 못했어요: ' + (e.message || ''), true); return; }
        var name = safeFileName('_펼침표지.png');
        canvasToPngBlobAtDpi(cv, PRINT_DPI).then(function (blob) {
          if (btn) btn.disabled = false;
          if (!blob) { toast('PNG를 만들지 못했어요. 다시 시도해 주세요.', true); return; }
          download(name, blob, 'image/png');
          toast('펼침표지 PNG를 내려받았어요 (' + cv.width + '×' + cv.height + 'px · 300dpi · 인쇄용)');
        });
      });
    });
  }

  /** 전자책 표지용 앞표지 JPG (앞표지만 · 도련 없음 · 재단 판형 비율 · 300dpi) */
  function exportFrontCoverJpg() {
    if (!requireLicense('앞표지 JPG 따로 받기')) return;
    readLayout();
    readPlan();
    readColophon();
    var btn = byId('btnDlFrontJpg');
    if (btn) btn.disabled = true;
    loadCoverImageEl(state.layout.coverImage, function (img) {
      var cv;
      try { cv = buildCoverCanvas('fronttrim', img); }
      catch (e) { if (btn) btn.disabled = false; toast('앞표지를 그리지 못했어요: ' + (e.message || ''), true); return; }
      var name = safeFileName('_앞표지.jpg');
      canvasToJpegBlobAtDpi(cv, 0.92, PRINT_DPI).then(function (blob) {
        if (btn) btn.disabled = false;
        if (!blob) { toast('JPG를 만들지 못했어요. 다시 시도해 주세요.', true); return; }
        download(name, blob, 'image/jpeg');
        toast('앞표지 JPG를 내려받았어요 (' + cv.width + '×' + cv.height + 'px · 300dpi · 전자책 표지용)');
      });
    });
  }

  function updateCoverTitles() {
    byId('pvTitle').textContent = state.plan.title || '책 제목';
    byId('pvSub').textContent = state.plan.sub || '';
    byId('pvAuthor').textContent = state.plan.author ? state.plan.author + ' 지음' : '';
    byId('pvKicker').textContent = (state.plan.genre || '책') + ' · ' + (state.plan.publisher || '미아북스');
    byId('cbSpine').textContent = (state.plan.title || '책 제목').slice(0, 24);
  }

  function coverPrompt() {
    var plan = state.plan;
    var excerpt = (state.manuscript || '').replace(/\s+/g, ' ').slice(0, 900);
    return [
      '아래 책의 표지 컨셉과 뒷표지 소개글을 만들어 주세요.',
      '',
      '[책]',
      '- 제목: ' + (plan.title || '(미정)'),
      '- 부제: ' + (plan.sub || '(없음)'),
      '- 장르: ' + plan.genre,
      '- 문체: ' + plan.tone,
      '- 독자: ' + (plan.reader || '(미정)'),
      '- 꼭 담을 내용: ' + (plan.keywords || '(없음)'),
      styleMemoBlock(),
      excerpt ? '- 원고 일부: ' + excerpt : '',
      '',
      '[요청]',
      '1. 뒷표지 소개글: 4~6문장, 200~320자. 과장 없이 이 책으로 무엇을 얻는지 분명하게. 문단 2개.',
      '2. 한 줄 카피: 20자 안팎.',
      '3. 표지 컨셉: 색·분위기·글자 배치를 한 문단으로.',
      '4. 추천 색 3가지(16진수).',
      '5. 표지 그림 아이디어: 한국어 한 문단.',
      '6. 이미지 생성용 영어 프롬프트: 1~2문장, 글자 없이 그림만.',
      '7. 제목 후보 3개.',
      '',
      '[출력] 설명 없이 JSON만:',
      '{"tagline":"","concept":"","colors":["#500724","#B83280","#D4AF37"],"imageIdea":"","imagePrompt":"","titleIdeas":["","",""],"backCopy":""}'
    ].filter(Boolean).join('\n');
  }

  var COVER_SYSTEM = '당신은 대한민국 1인 출판사 미아북스의 북디자이너 겸 카피라이터입니다. 책에 어울리는 담백하고 신뢰감 있는 표지 컨셉과 소개글을 쓰고, 요청한 JSON만 출력합니다.';

  async function generateCoverConcept() {
    if (!requireLicense('AI 표지 컨셉·뒷표지 소개글 만들기')) return;
    readPlan();
    if (!state.plan.title) { toast('책 제목을 먼저 넣어 주세요', true); switchTab('plan'); byId('f_title').focus(); return; }
    if (!AI.hasKey()) {
      toast('AI 키가 있어야 표지 컨셉을 만들 수 있어요. [AI 연결 설정]을 열어 드릴게요.', true);
      openAIModal();
      return;
    }
    var btn = byId('btnAICover');
    setBusy(btn, true, '만드는 중');
    try {
      var res = await AI.generate({
        system: COVER_SYSTEM,
        prompt: coverPrompt(),
        json: true,
        maxTokens: 1800,
        temperature: 0.85
      });
      var data = parseJsonLoose(res.text);
      renderCoverConcept(data);
      byId('coverBadge').textContent = 'AI 컨셉';
      byId('coverBadge').className = 'badge accent';
      toast('표지 컨셉과 소개글을 만들었어요');
      byId('coverResultCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
      save();
    } catch (e) {
      handleAIError(e);
    } finally {
      setBusy(btn, false);
      renderAIStatus();
    }
  }

  function renderCoverConcept(d) {
    var box = byId('coverResult');
    if (!d || typeof d !== 'object') return;

    var colors = Array.isArray(d.colors) ? d.colors.filter(function (c) {
      return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(String(c).trim());
    }) : [];

    var titleIdeas = Array.isArray(d.titleIdeas) ? d.titleIdeas : (Array.isArray(d.titles) ? d.titles : []);
    var backCopy = String(d.backCopy || d.back_cover_copy || d.blurb || '').trim();
    var tagline = String(d.tagline || d.oneLiner || '').trim();
    var concept = String(d.concept || d.conceptNote || '').trim();
    var imageIdea = String(d.imageIdea || d.visualIdea || '').trim();
    var imagePrompt = String(d.imagePrompt || d.prompt || '').trim();

    var html = '';
    if (tagline) {
      html += '<div class="concept-block"><div class="k">한 줄 카피</div><div class="v">' + esc(tagline) + '</div></div>';
    }
    if (titleIdeas.length) {
      html += '<div class="concept-block"><div class="k">제목 후보</div><div class="v">' +
        titleIdeas.filter(Boolean).map(function (t) { return '· ' + esc(t); }).join('<br>') +
        '</div><div class="btn-row"><button type="button" class="btn xs" data-act="useTitle">첫 번째 후보를 제목으로</button></div></div>';
    }
    if (concept) {
      html += '<div class="concept-block"><div class="k">표지 컨셉</div><div class="v">' + esc(concept) + '</div></div>';
    }
    if (colors.length) {
      html += '<div class="concept-block"><div class="k">추천 색 (눌러서 적용)</div><div class="color-chips">' +
        colors.map(function (c) {
          var v = String(c).trim();
          return '<button type="button" class="color-chip" data-color="' + esc(v) + '"><i style="background:' + esc(v) + '"></i>' + esc(v) + '</button>';
        }).join('') + '</div></div>';
    }
    if (imageIdea) {
      html += '<div class="concept-block"><div class="k">표지 그림 아이디어</div><div class="v">' + esc(imageIdea) + '</div></div>';
    }
    if (imagePrompt) {
      html += '<div class="concept-block"><div class="k">이미지 생성용 영어 프롬프트</div><div class="v" style="font-family:var(--mono);font-size:12px;">' + esc(imagePrompt) + '</div>' +
        '<div class="btn-row"><button type="button" class="btn xs" data-act="copyImagePrompt">프롬프트 복사</button></div></div>';
    }
    if (backCopy) {
      html += '<div class="concept-block"><div class="k">뒷표지 소개글</div><div class="v">' + esc(backCopy) + '</div>' +
        '<div class="btn-row"><button type="button" class="btn xs primary" data-act="useBack">뒷표지에 넣기</button></div></div>';
    }

    box.innerHTML = html || '<div class="muted">AI가 만든 내용을 읽지 못했어요. 다시 시도해 주세요.</div>';
    box.classList.remove('hidden');
    byId('coverResultCard').classList.remove('hidden');
    box.dataset.back = backCopy;
    box.dataset.title = titleIdeas.filter(Boolean)[0] || '';
    box.dataset.imagePrompt = imagePrompt;
    box.dataset.color = colors[0] || '';
  }

  /* ------------------------------------------------------------- 4번 · 판권지 */

  function formatDateKR(iso) {
    if (!iso) return '발행일 미정';
    var m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return iso;
    return m[1] + '년 ' + parseInt(m[2], 10) + '월 ' + parseInt(m[3], 10) + '일';
  }

  /** 판권지에 찍을 ISBN 문구 — 비어 있으면 emptyText, 형식이 틀리면 '(미확인/오류)', 유효하면 입력값 그대로 */
  function colophonIsbn(value, emptyText) {
    var raw = String(value == null ? '' : value).trim();
    if (!raw) return emptyText;
    return isValidIsbn13(raw) ? raw : '(미확인/오류)';
  }

  function buildColophon() {
    var p = state.plan;
    var c = readColophon();
    var n = layoutNumbers();
    var year = (c.date || '').slice(0, 4) || String(new Date().getFullYear());
    var author = p.author || '지은이';

    var lines = [
      '도서명 | ' + (p.title || '제목 미정'),
      p.sub ? '부제 | ' + p.sub : '',
      '지은이 | ' + author,
      '펴낸곳 | ' + (p.publisher || '미아북스'),
      c.reg ? '출판 등록 | ' + c.reg : '',
      '발행일 | ' + formatDateKR(c.date),
      '판형 | ' + n.pr.label + ' · ' + n.l.pages + '쪽',
      '정가 | ' + (c.price || '정가 미정'),
      '종이책 ISBN: ' + colophonIsbn(c.isbnP, '발급 예정'),
      c.isbnE ? '전자책 ISBN: ' + colophonIsbn(c.isbnE, '') : '',
      c.email ? '문의 | ' + c.email : '',
      '',
      '© ' + year + ' ' + author + '. All rights reserved.',
      '이 책의 전부 또는 일부를 무단으로 복제·배포하거나 상업적으로 이용, AI 학습에 사용할 수 없습니다.'
    ];
    return lines.filter(function (l) { return l !== ''; }).join('\n');
  }

  /* --------- ISBN-13 검증 (978/979 + 13자리 + 가중치 1·3 체크디지트) --------- */

  function isbnDigits(v) { return String(v == null ? '' : v).replace(/[\s\-–—]/g, '').toUpperCase(); }

  function isValidIsbn13(v) {
    var s = isbnDigits(v);
    if (!/^(978|979)\d{10}$/.test(s)) return false;
    var sum = 0;
    for (var i = 0; i < 13; i++) sum += (i % 2 === 0 ? 1 : 3) * (s.charCodeAt(i) - 48);
    return sum % 10 === 0;
  }

  var ISBN_INVALID_MSG = '올바른 ISBN-13(13자리·검증번호)을 입력해 주세요';

  function isbnStatus(v) {
    var raw = String(v == null ? '' : v).trim();
    if (!raw) return { state: 'empty', ok: false };
    return isValidIsbn13(raw) ? { state: 'valid', ok: true } : { state: 'invalid', ok: false };
  }

  function renderIsbnFieldMsg(inputId, msgEl) {
    var inp = byId(inputId);
    if (!inp || !msgEl) return;
    var st = isbnStatus(inp.value);
    inp.classList.toggle('is-invalid', st.state === 'invalid');
    inp.setAttribute('aria-invalid', st.state === 'invalid' ? 'true' : 'false');
    if (st.state === 'invalid') {
      msgEl.textContent = '❌ ' + ISBN_INVALID_MSG;
      msgEl.className = 'field-msg err';
      msgEl.hidden = false;
    } else if (st.state === 'valid') {
      msgEl.textContent = '✅ 올바른 ISBN-13이에요 (13자리·검증번호 통과)';
      msgEl.className = 'field-msg ok';
      msgEl.hidden = false;
    } else {
      msgEl.textContent = '';
      msgEl.className = 'field-msg';
      msgEl.hidden = true;
    }
  }

  /* --------- 원고에 붙인 판권지 블록 찾기 / 떼어 내기 (내보내기 중복 방지) --------- */

  var RE_COLOPHON_FIRST = /^도서명\s*\|/;
  var RE_COLOPHON_RIGHTS = /^©\s*\d{4}.*All rights reserved/i;

  function findColophonRange(text) {
    var lines = String(text == null ? '' : text).split('\n');
    for (var i = 0; i < lines.length; i++) {
      if (!RE_COLOPHON_FIRST.test(lines[i].trim())) continue;
      for (var j = i + 1; j < Math.min(lines.length, i + 20); j++) {
        if (!RE_COLOPHON_RIGHTS.test(lines[j].trim())) continue;
        var endLine = j + 1;
        for (var k = j + 1; k < Math.min(lines.length, j + 4); k++) {
          if (/사용할 수 없습니다/.test(lines[k])) { endLine = k + 1; break; }
        }
        return { startLine: i, endLine: endLine };
      }
    }
    return null;
  }

  function textHasColophon(text) {
    return !!findColophonRange(text);
  }

  function stripColophonsOnce(text) {
    var r = findColophonRange(text);
    if (!r) return { text: String(text == null ? '' : text), removed: false };
    var lines = String(text).split('\n');
    var before = lines.slice(0, r.startLine);
    var after = lines.slice(r.endLine);
    while (before.length && !before[before.length - 1].trim()) before.pop();
    if (before.length && /^-{3,}$/.test(before[before.length - 1].trim())) before.pop();
    while (before.length && !before[before.length - 1].trim()) before.pop();
    while (after.length && !after[0].trim()) after.shift();
    return { text: before.concat(after).join('\n').replace(/\s+$/, ''), removed: true };
  }

  function stripColophons(text) {
    var cur = String(text == null ? '' : text);
    var removed = false;
    for (var guard = 0; guard < 10; guard++) {
      var r = stripColophonsOnce(cur);
      if (!r.removed) break;
      cur = r.text;
      removed = true;
    }
    return { text: cur, removed: removed };
  }

  function renderColophon() {
    byId('colophonOut').textContent = buildColophon();
    renderIsbnFieldMsg('k_isbnP', byId('k_isbnPMsg'));
    renderIsbnFieldMsg('k_isbnE', byId('k_isbnEMsg'));
    var sameWarn = byId('k_isbnSameWarn');
    if (sameWarn) sameWarn.hidden = !sameIsbnPair(byId('k_isbnP') ? byId('k_isbnP').value : '', byId('k_isbnE') ? byId('k_isbnE').value : '');
    renderPdfMakerWarnings();
  }

  /** 3번 바코드 위치 옆 안내 → 4번 판권지·출간의 ISBN 칸으로 이동해 바로 입력하게 합니다. */
  function jumpToIsbnField() {
    switchTab('colophon');
    var el = byId('k_isbnP');
    if (!el) return;
    setTimeout(function () {
      try { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { el.scrollIntoView(); }
      try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
      el.classList.add('isbn-focus-flash');
      setTimeout(function () { el.classList.remove('isbn-focus-flash'); }, 1300);
    }, 90);
  }

  /** 3번 옆 [ISBN 복사] — 입력된 ISBN을 복사하고, 비어 있으면 4번 ISBN 칸으로 안내합니다. */
  function copyIsbnFromEditor() {
    var isbn = byId('k_isbnP').value.trim() || byId('k_isbnE').value.trim();
    if (!isbn) {
      toast('4번 판권지·출간에서 ISBN을 먼저 입력해 주세요');
      jumpToIsbnField();
      return;
    }
    copyText(isbn, 'ISBN을 복사했어요');
  }

  var CHECKLIST = [
    '원고 전체를 소리 내어 읽으며 오탈자와 문장 흐름을 확인했다',
    '외부 검수나 지인 1명의 지적 사항을 모두 반영했다',
    '판권지에 집 주소·휴대폰 번호·생년월일이 들어가지 않았다',
    'ISBN(종이책·전자책)을 발급받아 판권지와 표지에 반영했다',
    '공식 바코드(ISBN)를 뒷표지에 넣었다',
    '도련(3mm)과 책등 폭을 인쇄 규격에 맞췄다',
    '표지·내지 이미지는 300dpi 이상이다',
    '저작권 고지(무단 복제·재배포 금지)를 넣었다',
    '판형·쪽수·정가가 실제 인쇄 견적과 같다',
    'PDF로 만들어 첫 장·마지막 장·빈 쪽을 직접 확인했다'
  ];

  function renderChecklist() {
    var box = byId('pubChecklist');
    box.innerHTML = CHECKLIST.map(function (label, i) {
      var checked = !!state.checklist[i];
      return '<label class="chk' + (checked ? ' done' : '') + '" data-idx="' + i + '">' +
        '<input type="checkbox" data-idx="' + i + '"' + (checked ? ' checked' : '') + '>' +
        '<span class="num">' + (i + 1) + '</span>' +
        '<span>' + esc(label) + '</span>' +
        '</label>';
    }).join('');
    updateChecklistProgress();
  }

  function updateChecklistProgress() {
    var done = Object.keys(state.checklist).filter(function (k) { return state.checklist[k]; }).length;
    byId('checkCount').textContent = done + ' / 10';
    byId('checkProgress').style.width = (done * 10) + '%';
  }

  /* ------------------------------------------------------------- 5번 · 내보내기 */

  function updateExportStats() {
    var chars = (state.manuscript || '').replace(/\r?\n/g, '').length;
    byId('exChapters').textContent = String(state.outline.length);
    byId('exChars').textContent = chars.toLocaleString('ko-KR');
    byId('exPages').textContent = Math.max(0, Math.ceil(chars / 600)) + '쪽';
  }

  /* ------------------------------------------------------------- 6번 · 출간·유통 */

  var PUB_CHECK_KEYS = ['bookk_prep', 'bookk_submit', 'upaper_prep', 'upaper_submit', 'kdp_prep', 'kdp_submit', 'nl_done'];

  /** 1번 기획의 목차(state.outline) */
  function planningChapters() {
    var list = [];
    if (state.outline && state.outline.length) {
      state.outline.forEach(function (ch, i) {
        list.push({
          title: (i + 1) + '. ' + String(ch.title || ((i + 1) + '장')).trim(),
          sections: (ch.sections || []).map(function (s) { return String((s && s.title) || '').trim(); }).filter(Boolean)
        });
      });
    }
    return list;
  }

  /** 2번 원고에서 실제로 읽어 낸 목차 */
  function manuscriptChapters() {
    var list = [];
    var cur = null;
    var msLines = String(state.manuscript || '').split(/\r?\n/);
    var marks = markManuscriptChapterLines(msLines);
    msLines.forEach(function (line, idx) {
      var t = line.trim();
      if (!t) return;
      if (marks[idx]) {
        cur = { title: t.replace(/^#\s+/, ''), sections: [] };
        list.push(cur);
      } else if (cur && /^(?:#{2,}\s+|\d+\.\d+\.?\s*\S)/.test(t)) {
        cur.sections.push(t.replace(/^#+\s+/, ''));
      }
    });
    return list;
  }

  /** 6번 등록 문구·[목차만 복사]용 목차 — 실제 원고 목차를 먼저 쓰고, 원고에 장 제목이 없을 때만 기획 목차를 씁니다. */
  function publishChapters() {
    var ms = manuscriptChapters();
    if (ms.length) return ms;
    return planningChapters();
  }

  /** 목차 비교용 제목 정규화 — `#`, 앞 번호(`1.` · `1.1.`), 공백 차이는 같은 제목으로 봅니다. */
  function normTocTitle(s) {
    return String(s == null ? '' : s).trim()
      .replace(/^#+\s*/, '')
      .replace(/^\d+(?:\.\d+)*\.?\s*/, '')
      .replace(/\s+/g, ' ')
      .toLowerCase();
  }

  function tocSignature(list) {
    return list.map(function (ch) {
      return normTocTitle(ch.title) + ' {' + (ch.sections || []).map(normTocTitle).join(' / ') + '}';
    }).join('\n');
  }

  /** 기획 목차와 실제 원고 목차가 둘 다 있고 서로 다르면 true */
  function hasTocMismatch() {
    var plan = planningChapters();
    var ms = manuscriptChapters();
    if (!plan.length || !ms.length) return false;
    return tocSignature(plan) !== tocSignature(ms);
  }

  /** 종이책·전자책 ISBN이 둘 다 유효한데 숫자가 같으면 true (서로 다른 ISBN을 써야 함) */
  function sameIsbnPair(pVal, eVal) {
    var a = String(pVal == null ? '' : pVal).trim();
    var b = String(eVal == null ? '' : eVal).trim();
    if (!a || !b) return false;
    if (!isValidIsbn13(a) || !isValidIsbn13(b)) return false;
    return isbnDigits(a) === isbnDigits(b);
  }

  function buildBookDesc() {
    return String(state.layout.backText || '').trim();
  }

  function buildTocText() {
    var chapters = publishChapters();
    if (!chapters.length) return '';
    var lines = [];
    chapters.forEach(function (ch) {
      lines.push(ch.title);
      ch.sections.forEach(function (s) { lines.push('  · ' + s); });
    });
    return lines.join('\n');
  }

  /** 6번 탭 등록 문구용 ISBN — 빈칸이면 emptyText, ISBN-13 검증을 통과하지 못하면 원문 대신 '(올바른 ISBN-13 입력 필요)' */
  var PUB_ISBN_NEED_TEXT = '(올바른 ISBN-13 입력 필요)';
  var PUB_TOC_NOTE = '※ 등록용 목차는 실제 내보낸 EPUB/원고 목차와 일치하는지 최종 확인해 주세요.';

  function publishIsbnText(value, emptyText) {
    var raw = String(value == null ? '' : value).trim();
    if (!raw) return emptyText || '';
    return isValidIsbn13(raw) ? raw : PUB_ISBN_NEED_TEXT;
  }

  function buildIsbnText() {
    var p = String(state.colophon.isbnP || '').trim();
    var e = String(state.colophon.isbnE || '').trim();
    var pTxt = p ? publishIsbnText(p, '') : '';
    var eTxt = e ? publishIsbnText(e, '') : '';
    if (pTxt && eTxt) return '종이책 ISBN: ' + pTxt + '\n전자책 ISBN: ' + eTxt;
    return pTxt || eTxt || '';
  }

  function buildPublishMeta() {
    var p = state.plan, c = state.colophon, l = state.layout;
    var n = layoutNumbers();
    var lines = [];
    lines.push('제목: ' + (p.title || '(제목 미정)'));
    if (p.sub) lines.push('부제: ' + p.sub);
    lines.push('지은이: ' + (p.author || '(지은이 미정)'));
    lines.push('출판사: ' + (p.publisher || '미아북스'));
    lines.push('장르: ' + (p.genre || ''));
    lines.push('판형·쪽수: ' + n.pr.name + ' (' + n.pr.w + '×' + n.pr.h + 'mm) · ' + l.pages + '쪽');
    lines.push('종이책 ISBN: ' + publishIsbnText(c.isbnP, '미발급'));
    lines.push('전자책 ISBN: ' + publishIsbnText(c.isbnE, '없음'));
    lines.push('');
    lines.push('■ 책 소개글');
    lines.push(buildBookDesc() || '(뒷표지 소개글이 아직 없어요 — 3번 조판·표지에서 입력할 수 있어요.)');
    lines.push('');
    lines.push('■ 목차');
    lines.push(buildTocText() || '(목차가 아직 없어요 — 1번 기획·초안에서 목차를 만들어 보세요.)');
    return lines.join('\n');
  }

  function updatePubBadge(el, ok, okText, warnText) {
    if (!el) return;
    el.textContent = (ok ? '✅ ' : '⚠️ ') + (ok ? okText : warnText);
    el.classList.remove('ok', 'warn', 'bad', 'is-long');
    el.classList.add(ok ? 'ok' : 'warn');
  }

  function updatePubBadgeBad(el, text) {
    if (!el) return;
    el.textContent = '❌ ' + text;
    el.classList.remove('ok', 'warn', 'bad', 'is-long');
    el.classList.add('bad', 'is-long');
  }

  function renderPublish() {
    if (!byId('panel-publish')) return;
    var p = state.plan, c = state.colophon, l = state.layout;
    if (!state.publish) state.publish = { checks: {} };
    if (!state.publish.checks) state.publish.checks = {};
    var n = layoutNumbers();
    var okCount = 0, totalCount = 0;

    // ----- 종이책 (POD · 인쇄용 PDF)
    totalCount++; okCount++; // 판형은 프리셋 중 하나로 항상 정해져 있습니다
    byId('pubPaperTrim').textContent = n.pr.name + ' (' + n.pr.w + '×' + n.pr.h + 'mm)';
    updatePubBadge(byId('pubPaperTrimBadge'), true, '준비됨', '확인 필요');

    var std = trimStandard(l.preset).standard;
    var bleedStd = num(std.bleed, 3);
    var bleedOk = num(l.bleed, 0) + 0.001 >= bleedStd;
    totalCount++; if (bleedOk) okCount++;
    byId('pubPaperBleed').textContent = l.bleed + 'mm' + (bleedOk ? ' (표준 ' + bleedStd + 'mm)' : ' — 표준 ' + bleedStd + 'mm로 맞춰 주세요');
    updatePubBadge(byId('pubPaperBleedBadge'), bleedOk, '준비됨', '확인 필요');

    var spineOk = n.spine > 0;
    totalCount++; if (spineOk) okCount++;
    byId('pubPaperSpine').textContent = n.spine.toFixed(1) + 'mm (' + l.pages + '쪽 · ' + l.paper + 'mm 종이 기준 자동 계산)';
    updatePubBadge(byId('pubPaperSpineBadge'), spineOk, '준비됨', '확인 필요');

    var spreadOk = n.totalW > 0 && n.totalH > 0;
    totalCount++; if (spreadOk) okCount++;
    byId('pubPaperSpread').textContent = n.totalW.toFixed(1) + ' × ' + n.totalH.toFixed(1) + 'mm (도련 포함 · PNG는 3번에서 내려받기)';
    updatePubBadge(byId('pubPaperSpreadBadge'), spreadOk, 'PNG 준비됨', '확인 필요');

    var isbnP = String(c.isbnP || '').trim();
    var stP = isbnStatus(isbnP);
    totalCount++; if (stP.ok) okCount++;
    var isbnPBadge = byId('pubPaperIsbnBadge');
    if (stP.state === 'empty') {
      byId('pubPaperIsbn').textContent = '아직 없음';
      updatePubBadge(isbnPBadge, false, '준비됨', '아직 없음 — 확인 필요');
    } else if (stP.state === 'invalid') {
      byId('pubPaperIsbn').textContent = isbnP + ' — 형식 오류';
      updatePubBadgeBad(isbnPBadge, ISBN_INVALID_MSG);
    } else {
      byId('pubPaperIsbn').textContent = isbnP + ' · 검증번호 통과';
      updatePubBadge(isbnPBadge, true, '준비됨', '확인 필요');
    }

    // ----- 전자책 (EPUB 3)
    totalCount++; okCount++; // 리플로우어블 EPUB 3는 앱이 항상 만들어 줍니다
    updatePubBadge(byId('pubEbookReflowBadge'), true, 'EPUB 3', '확인 필요');

    var hasCoverImg = !!l.coverImage;
    var hasTitle = !!String(p.title || '').trim();
    var coverOk = hasCoverImg || hasTitle;
    totalCount++; if (coverOk) okCount++;
    byId('pubEbookCover').textContent = hasCoverImg
      ? ('내 표지 이미지: ' + (l.coverImageName || '업로드됨'))
      : (coverOk ? '제목·표지 디자인으로 자동 생성 (5번 EPUB 포함)' : '제목을 먼저 입력해 주세요');
    var coverBadge = byId('pubEbookCoverBadge');
    updatePubBadge(coverBadge, coverOk, '준비됨', '확인 필요');
    if (coverBadge) coverBadge.dataset.jump = (coverOk ? 'layout' : 'plan');

    var isbnE = String(c.isbnE || '').trim();
    var stE = isbnStatus(isbnE);
    totalCount++; if (stE.ok) okCount++;
    var isbnEBadge = byId('pubEbookIsbnBadge');
    if (stE.state === 'empty') {
      byId('pubEbookIsbn').textContent = '아직 없음';
      updatePubBadge(isbnEBadge, false, '준비됨', '아직 없음 — 확인 필요');
    } else if (stE.state === 'invalid') {
      byId('pubEbookIsbn').textContent = isbnE + ' — 형식 오류';
      updatePubBadgeBad(isbnEBadge, ISBN_INVALID_MSG);
    } else {
      byId('pubEbookIsbn').textContent = isbnE + ' · 검증번호 통과';
      updatePubBadge(isbnEBadge, true, '준비됨', '확인 필요');
    }

    var chapters = publishChapters();
    var tocOk = chapters.length > 0;
    totalCount++; if (tocOk) okCount++;
    byId('pubEbookToc').textContent = tocOk ? (chapters.length + '장 · 목차 있음') : '아직 없음';
    updatePubBadge(byId('pubEbookTocBadge'), tocOk, '준비됨', '확인 필요');

    var specBadge = byId('pubSpecBadge');
    if (specBadge) {
      specBadge.textContent = okCount + ' / ' + totalCount + ' 준비됨';
      specBadge.className = 'badge ' + (okCount === totalCount ? 'ok' : (okCount >= totalCount - 2 ? 'brand' : 'warn'));
    }

    // ----- 채널별 진행 체크박스
    $all('[data-pub-chk]').forEach(function (inp) {
      var k = inp.dataset.pubChk;
      var onState = !!state.publish.checks[k];
      inp.checked = onState;
      var lbl = inp.closest('.pub-check');
      if (lbl) lbl.classList.toggle('done', onState);
    });
    var doneN = PUB_CHECK_KEYS.filter(function (k) { return !!state.publish.checks[k]; }).length;
    var chBadge = byId('pubChannelBadge');
    if (chBadge) {
      chBadge.textContent = doneN + ' / ' + PUB_CHECK_KEYS.length + ' 완료';
      chBadge.className = 'badge ' + (doneN === PUB_CHECK_KEYS.length ? 'ok' : 'brand');
    }

    // ----- 등록용 책 정보 미리보기
    var prev = byId('pubMetaPreview');
    if (prev) prev.textContent = buildPublishMeta();

    // ----- 기획 목차 ↔ 실제 원고 목차 불일치 경고
    var tocWarn = byId('pubTocMismatchWarn');
    if (tocWarn) tocWarn.hidden = !hasTocMismatch();

    // ----- 한국어(ko) 선택 시 Amazon KDP 언어 안내 경고
    var kdpWarn = byId('pubKdpLangWarn');
    if (kdpWarn) {
      var curLang = String(byId('f_lang') ? byId('f_lang').value : (p.lang || 'ko')) || 'ko';
      kdpWarn.hidden = curLang !== 'ko';
    }

    // ----- 종이책·전자책 동일 ISBN 경고
    var sameIsbnWarn = byId('pubIsbnSameWarn');
    if (sameIsbnWarn) sameIsbnWarn.hidden = !sameIsbnPair(c.isbnP, c.isbnE);
  }

  function jumpFromPublish(target) {
    if (!target) return;
    if (target === 'plan' || target === 'layout' || target === 'colophon') {
      switchTab(target);
      if (target === 'layout') {
        setTimeout(function () {
          var el = byId('coverPreview');
          if (el) { try { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { el.scrollIntoView(); } }
        }, 90);
      }
      return;
    }
    if (target === 'k_isbnP' || target === 'k_isbnE') {
      switchTab('colophon');
      var field = byId(target);
      if (!field) return;
      setTimeout(function () {
        try { field.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { field.scrollIntoView(); }
        try { field.focus({ preventScroll: true }); } catch (e) { field.focus(); }
        field.classList.add('isbn-focus-flash');
        setTimeout(function () { field.classList.remove('isbn-focus-flash'); }, 1300);
      }, 90);
    }
  }

  function manuscriptToPlain() {
    var body = stripColophons(state.manuscript || '').text.trim();
    return body ? body + '\n\n────────────────\n\n' + buildColophon() + '\n' : buildColophon() + '\n';
  }

  function manuscriptToMarkdown() {
    var p = state.plan;
    var head = '# ' + (p.title || '제목 미정') + '\n\n';
    if (p.sub) head += '> ' + p.sub + '\n\n';
    if (p.author) head += p.author + ' 지음 · ' + (p.publisher || '미아북스') + '\n\n';

    var msLines = stripColophons(state.manuscript || '').text.split(/\r?\n/);
    var marks = markManuscriptChapterLines(msLines);
    var body = msLines.map(function (line, idx) {
      var t = line.trim();
      if (!t) return '';
      if (marks[idx]) return '## ' + t.replace(/^#\s+/, '');
      if (/^\d+\.\d+\.?\s*\S/.test(t)) return '### ' + t.replace(/^#+\s*/, '');
      if (/^#+\s*\S/.test(t)) return '### ' + t.replace(/^#+\s*/, '');
      return t;
    }).join('\n');

    return head + body.trim() + '\n\n---\n\n```\n' + buildColophon() + '\n```\n';
  }

  function buildPrintHtml(coverImgEl) {
    var p = state.plan;
    var n = layoutNumbers();
    var l = n.l;
    var colophon = buildColophon();
    var title = p.title || '제목 미정';
    var coverSrc = coverDataUrl('front', coverImgEl || null, 'image/jpeg', 0.88);

    var msStripped = stripColophons(state.manuscript || '').text;
    var lines = msStripped.split(/\r?\n/);
    var chapterMarks = markManuscriptChapterLines(lines);
    var bodyHtml = '';
    var chapterNo = 0;
    var buffer = [];

    function flush() {
      if (!buffer.length) return;
      bodyHtml += buffer.map(function (t) { return '<p>' + esc(t) + '</p>'; }).join('\n');
      buffer = [];
    }

    lines.forEach(function (line, idx) {
      var t = line.trim();
      if (!t) { flush(); return; }
      if (chapterMarks[idx]) {
        flush();
        chapterNo += 1;
        bodyHtml += '<h1 class="ch">' + esc(t.replace(/^#\s+/, '')) + '</h1>\n';
        return;
      }
      if (/^#{2,}\s+\S/.test(t) || /^\d+\.\d+\.?\s*\S/.test(t)) {
        flush();
        bodyHtml += '<h2 class="sec">' + esc(t.replace(/^#+\s+/, '')) + '</h2>\n';
        return;
      }
      buffer.push(t);
    });
    flush();

    var css = [
      '@page { size: ' + n.pr.w + 'mm ' + n.pr.h + 'mm; margin: ' + l.mTop + 'mm ' + l.mOut + 'mm ' + l.mBot + 'mm ' + l.mIn + 'mm; }',
      '@page cover { size: ' + n.pr.w + 'mm ' + n.pr.h + 'mm; margin: 0; }',
      '* { box-sizing: border-box; }',
      'html, body { margin: 0; padding: 0; height: 100%; }',
      'body { font-family: "Hahmlet", "Nanum Myeongjo", "Noto Serif KR", "Noto Serif CJK KR", Batang, 바탕, AppleMyungjo, Georgia, serif;',
      '  font-size: ' + l.fontSize + 'pt; line-height: ' + l.lineH + '; color: #111; word-break: keep-all; overflow-wrap: break-word; }',
      '.coverpage { page: cover; page-break-after: always; width: ' + n.pr.w + 'mm; height: ' + n.pr.h + 'mm; overflow: hidden; }',
      '.coverpage img { display: block; width: 100%; height: 100%; object-fit: cover; }',
      '.titlepage { page-break-after: always; text-align: center; height: 100%; display: flex; flex-direction: column; align-items: center; padding-top: 6mm; box-sizing: border-box; }',
      '.titlepage .kicker { font-size: 9pt; letter-spacing: .24em; color: #555; }',
      '.titlepage .block { margin-top: 30%; }',
      '.titlepage h1 { font-size: 25pt; line-height: 1.32; margin: 0 0 8mm; font-weight: 700; letter-spacing: -0.02em; }',
      '.titlepage .sub { font-size: 11.5pt; color: #444; line-height: 1.65; }',
      '.titlepage .who { margin-top: 16mm; font-size: 11pt; letter-spacing: .02em; }',
      '.titlepage .pub { margin-top: auto; padding-bottom: 12mm; font-size: 9pt; letter-spacing: .16em; color: #666; }',
      '.colophon { page-break-after: always; font-size: 9pt; line-height: 1.9; white-space: pre-wrap; }',
      '.colophon h2 { font-size: 11pt; margin: 0 0 6mm; letter-spacing: .08em; }',
      'h1.ch { page-break-before: always; font-size: 17pt; margin: 0 0 9mm; line-height: 1.4; letter-spacing: -0.01em; }',
      'h1.ch:first-of-type { page-break-before: always; }',
      'h2.sec { font-size: 11.5pt; margin: 8mm 0 3mm; page-break-after: avoid; }',
      'p { margin: 0 0 0.75em; text-indent: 0.9em; orphans: 2; widows: 2; }',
      '.footmark { font-size: 8pt; color: #777; text-align: center; margin-top: 12mm; }'
    ].join('\n');

    return [
      '<!doctype html>',
      '<html lang="ko"><head><meta charset="utf-8">',
      '<title>' + esc(title) + '</title>',
      '<style>' + css + '</style></head><body>',
      coverSrc ? '<section class="coverpage"><img src="' + esc(coverSrc) + '" alt="앞표지 — ' + esc(title) + '"></section>' : '',
      '<section class="titlepage">',
      '<div class="kicker">' + esc((p.publisher || '미아북스')) + '</div>',
      '<div class="block">',
      '<h1>' + esc(title) + '</h1>',
      p.sub ? '<div class="sub">' + esc(p.sub) + '</div>' : '',
      '</div>',
      '<div class="who">' + esc(p.author || '') + (p.author ? ' 지음' : '') + '</div>',
      '<div class="pub">' + esc(p.publisher || '미아북스') + '</div>',
      '</section>',
      '<section class="colophon"><h2>판권</h2>' + esc(colophon) + '</section>',
      bodyHtml || '<p style="color:#888;">아직 원고가 없습니다.</p>',
      '</body></html>'
    ].join('\n');
  }

  /* ------------------------------------------------------------- 5번 · PDF 전자책 완성기 */

  var pdfState = { bytes: null, name: '', info: null };
  var pdfBusy = false;

  function readPdfOptions() {
    // 1번 옵션은 「기존 첫 페이지(표지) 빼고 + 스튜디오 앞표지 붙이기」를 한 번에 합니다.
    var replaceCover = !!(byId('pdfOptCover') && byId('pdfOptCover').checked);
    return {
      addCover: replaceCover,
      removeFirst: replaceCover,
      removeLast: !!(byId('pdfOptLast') && byId('pdfOptLast').checked),
      addColophon: !!(byId('pdfOptColophon') && byId('pdfOptColophon').checked)
    };
  }

  /** 예상 쪽수 계산: 원본 N쪽 − 마지막 1쪽 + 전자책 판권지 1쪽 = 총 N쪽 (미리보기 무료) */
  function computePdfPlan() {
    if (!pdfState.bytes || !pdfState.info) return null;
    var o = readPdfOptions();
    var base = pdfState.info.pageCount;
    var bodyCount = base - (o.removeFirst ? 1 : 0) - (o.removeLast ? 1 : 0);
    var parts = ['원본 ' + base + '쪽'];
    var total = base;
    if (o.removeFirst) { parts.push('− 기존 첫 페이지(표지) 1쪽'); total -= 1; }
    if (o.removeLast) { parts.push('− 기존 마지막 1쪽'); total -= 1; }
    if (o.addCover) { parts.push('+ 스튜디오 앞표지 1쪽'); total += 1; }
    if (o.addColophon) { parts.push('+ 전자책 판권지 1쪽'); total += 1; }
    return {
      options: o,
      base: base,
      bodyCount: bodyCount,
      total: total,
      formula: parts.join(' ') + ' = 총 ' + total + '쪽',
      valid: bodyCount >= 1 && total >= 1
    };
  }

  /** 전자책 판권지 1쪽에 들어갈 값 — 4번 탭의 제목·지은이·출판사·발행일·전자책 ISBN·연관 종이책 ISBN·전자책 정가·저작권 안내만 사용 (개인정보 제외) */
  function buildEbookColophonData() {
    var p = state.plan;
    var c = readColophon();
    var year = (c.date || '').slice(0, 4) || String(new Date().getFullYear());
    var isbnE = String(c.isbnE || '').trim();
    var isbnP = String(c.isbnP || '').trim();
    return {
      title: String(p.title || '').trim() || '제목 미정',
      sub: String(p.sub || '').trim(),
      author: String(p.author || '').trim() || '지은이',
      publisher: String(p.publisher || '').trim() || '미아북스',
      dateText: formatDateKR(c.date),
      price: String(c.price || '').trim() || '정가 미정',
      isbnE: isbnE ? colophonIsbn(isbnE, '') : '',
      isbnP: isbnP ? colophonIsbn(isbnP, '') : '',
      year: year
    };
  }

  /** 전자책 판권지 1쪽을 HTML5 Canvas에 그림 (한글 깨짐 없이 300dpi JPEG로 PDF에 넣습니다) */
  function buildEbookColophonCanvas(mmW, mmH, d) {
    var W = Math.max(1, Math.round(num(mmW, 210) / 25.4 * PRINT_DPI));
    var H = Math.max(1, Math.round(num(mmH, 297) / 25.4 * PRINT_DPI));
    var cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    var ctx = cv.getContext('2d');
    var ptW = num(mmW, 210) / 25.4 * 72;
    var ptH = num(mmH, 297) / 25.4 * 72;
    var u = W / ptW;                       // 1pt당 픽셀 수 (300dpi → 4.1667)
    function P(pt) { return pt * u; }
    var ink = '#241822', ink2 = '#4A3B52', ink3 = '#7A6A82';
    var plum = '#500724', gold = '#B08D2A', paper = '#FFFDF8';

    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, W, H);

    // 종이 가장자리 얇은 테두리
    var frame = P(Math.max(16, Math.min(ptW, ptH) * 0.045));
    ctx.strokeStyle = 'rgba(80, 7, 36, 0.16)';
    ctx.lineWidth = Math.max(1, P(0.6));
    ctx.strokeRect(frame, frame, W - frame * 2, H - frame * 2);

    var mx = P(ptW * 0.13);
    var innerW = W - mx * 2;
    var topY = P(ptH * 0.115);

    // 머리말
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillStyle = plum;
    ctx.font = '700 ' + P(8.5).toFixed(1) + 'px ' + FONT_SANS;
    ctx.fillText('전자책 판권지', mx, topY);
    ctx.textAlign = 'right';
    ctx.fillStyle = ink3;
    ctx.fillText(d.publisher, W - mx, topY);

    var ruleY = topY + P(19);
    ctx.fillStyle = 'rgba(80, 7, 36, 0.22)';
    ctx.fillRect(mx, ruleY, innerW, Math.max(1, P(0.8)));
    ctx.fillStyle = gold;
    ctx.fillRect(mx, ruleY, P(42), Math.max(2, P(2.2)));

    // 책 제목
    var y = ruleY + P(ptH * 0.055);
    var titleSize = d.title.length > 26 ? 18 : (d.title.length > 15 ? 21 : 24);
    ctx.font = '700 ' + P(titleSize).toFixed(1) + 'px ' + FONT_SERIF;
    ctx.fillStyle = ink;
    ctx.textAlign = 'left';
    var titleMaxLines = ptH < 650 ? 2 : 3;
    var titleLines = wrapCanvasText(ctx, d.title, innerW, titleMaxLines);
    var tLH = P(titleSize * 1.38);
    titleLines.forEach(function (line, i) { ctx.fillText(line, mx, y + i * tLH); });
    y += titleLines.length * tLH;
    if (d.sub) {
      y += P(7);
      ctx.font = '400 ' + P(11).toFixed(1) + 'px ' + FONT_SERIF;
      ctx.fillStyle = ink2;
      var subLines = wrapCanvasText(ctx, d.sub, innerW, 2);
      var sLH = P(11 * 1.5);
      subLines.forEach(function (line, i) { ctx.fillText(line, mx, y + i * sLH); });
      y += subLines.length * sLH;
    }

    // 도서 정보 표
    var rows = [
      { k: '지은이', v: d.author },
      { k: '펴낸곳', v: d.publisher },
      { k: '발행일', v: d.dateText },
      { k: '전자책 정가', v: d.price }
    ];
    if (d.isbnE) rows.push({ k: '전자책 ISBN', v: d.isbnE });
    if (d.isbnP) rows.push({ k: '연관 종이책 ISBN', v: d.isbnP });

    var infoTop = Math.max(y + P(ptH * 0.065), H * 0.42);
    var rowH = P(25);
    var labelW = P(104);
    var vmax = innerW - labelW;
    rows.forEach(function (r, i) {
      var ry = infoTop + i * rowH;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = '600 ' + P(8.5).toFixed(1) + 'px ' + FONT_SANS;
      ctx.fillStyle = ink3;
      ctx.fillText(r.k, mx, ry + rowH / 2);
      var isIsbn = r.k.indexOf('ISBN') >= 0;
      ctx.font = (isIsbn ? '600 ' : '500 ') + P(isIsbn ? 10 : 10.5).toFixed(1) + 'px ' + (isIsbn ? FONT_SANS : FONT_SERIF);
      ctx.fillStyle = ink;
      var vl = wrapCanvasText(ctx, r.v, vmax, 1);
      ctx.fillText((vl && vl[0]) || '', mx + labelW, ry + rowH / 2);
      if (i < rows.length - 1) {
        ctx.fillStyle = 'rgba(80, 7, 36, 0.10)';
        ctx.fillRect(mx, ry + rowH, innerW, Math.max(1, P(0.5)));
      }
    });

    // 꼬리말 — 브랜드 + 저작권 안내
    var bottomY = H - P(ptH * 0.115);
    ctx.textBaseline = 'top';
    ctx.textAlign = 'center';
    ctx.fillStyle = gold;
    if ('letterSpacing' in ctx) { try { ctx.letterSpacing = P(2.5).toFixed(1) + 'px'; } catch (e) {} }
    ctx.font = '700 ' + P(7.5).toFixed(1) + 'px ' + FONT_SANS;
    ctx.fillText('MIA BOOKS', W / 2, bottomY - P(10));
    if ('letterSpacing' in ctx) { try { ctx.letterSpacing = '0px'; } catch (e) {} }

    var rightsSize = 8.5;
    var rLH = P(rightsSize * 1.6);
    ctx.font = '400 ' + P(rightsSize).toFixed(1) + 'px ' + FONT_SANS;
    ctx.fillStyle = ink2;
    ctx.textAlign = 'center';
    var rights2 = '이 책의 전부 또는 일부를 무단으로 복제·배포하거나 상업적으로 이용, AI 학습에 사용할 수 없습니다.';
    var rights2Lines = wrapCanvasText(ctx, rights2, innerW, 2);
    var r2Top = bottomY - P(24) - rights2Lines.length * rLH;
    var r1Top = r2Top - P(5) - rLH;
    ctx.fillStyle = 'rgba(80, 7, 36, 0.14)';
    ctx.fillRect(mx, r1Top - P(12), innerW, Math.max(1, P(0.6)));
    ctx.fillStyle = ink;
    ctx.font = '600 ' + P(9).toFixed(1) + 'px ' + FONT_SANS;
    ctx.fillText('© ' + d.year + ' ' + d.author + '. All rights reserved.', W / 2, r1Top);
    ctx.fillStyle = ink2;
    ctx.font = '400 ' + P(rightsSize).toFixed(1) + 'px ' + FONT_SANS;
    rights2Lines.forEach(function (line, i) { ctx.fillText(line, W / 2, r2Top + i * rLH); });

    return cv;
  }

  function canvasToJpegBytes(cv, quality) {
    return new Promise(function (resolve, reject) {
      function fromDataUrl() {
        try { resolve(dataUrlBytes(cv.toDataURL('image/jpeg', quality || 0.92))); }
        catch (e) { reject(e); }
      }
      function finish(blob) {
        if (!blob) { fromDataUrl(); return; }
        if (blob.arrayBuffer) {
          blob.arrayBuffer().then(function (buf) { resolve(new Uint8Array(buf)); }, fromDataUrl);
        } else fromDataUrl();
      }
      try {
        if (cv.toBlob) cv.toBlob(finish, 'image/jpeg', quality || 0.92);
        else fromDataUrl();
      } catch (e) { fromDataUrl(); }
    });
  }

  function readFileBytes(file) {
    if (file.arrayBuffer) return file.arrayBuffer().then(function (b) { return new Uint8Array(b); });
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(new Uint8Array(r.result)); };
      r.onerror = function () { reject(new Error('파일을 읽지 못했어요.')); };
      r.readAsArrayBuffer(file);
    });
  }

  /** 내려받을 파일 이름: 원본 PDF 파일명_전자책_완성.pdf */
  function pdfOutputName() {
    var base = String(pdfState.name || '전자책').replace(/\.pdf$/i, '')
      .replace(/[\\/:*?"<>|\n\r\t]/g, '_').replace(/\s+/g, ' ').trim();
    if (!base) base = '전자책';
    if (base.length > 60) base = base.slice(0, 60);
    return base + '_전자책_완성.pdf';
  }

  function renderPdfSourceInfo() {
    var box = byId('pdfSourceInfo');
    if (!box) return;
    var info = pdfState.info;
    var clr = byId('btnPdfClear');
    if (!info) {
      box.hidden = true;
      if (clr) clr.hidden = true;
      return;
    }
    byId('pdfFileName').textContent = pdfState.name || '-';
    byId('pdfPageCount').textContent = info.pageCount + '쪽';
    byId('pdfPageSize').textContent = info.sizeLabel;
    box.hidden = false;
    if (clr) clr.hidden = false;
  }

  /** 잘못된 ISBN·종이/전자 동일 ISBN 경고 (4번 판권지 경고와 같은 문구) */
  function renderPdfMakerWarnings() {
    var box = byId('pdfIsbnWarn');
    var txt = byId('pdfIsbnWarnText');
    if (!box || !txt) return;
    var p = (byId('k_isbnP') ? byId('k_isbnP').value : '').trim();
    var e = (byId('k_isbnE') ? byId('k_isbnE').value : '').trim();
    var msgs = [];
    if (e && !isValidIsbn13(e)) msgs.push('전자책 ISBN이 올바른 ISBN-13(13자리·검증번호)이 아니에요. 잘못된 값은 전자책 판권지에 넣지 않고 「(미확인/오류)」로 표시해요.');
    if (p && !isValidIsbn13(p)) msgs.push('종이책 ISBN이 올바른 ISBN-13이 아니에요. 잘못된 값은 전자책 판권지에 「(미확인/오류)」로 표시해요.');
    if (sameIsbnPair(p, e)) msgs.push('종이책과 전자책은 서로 다른 ISBN을 써야 해요.');
    if (!msgs.length) { box.hidden = true; txt.innerHTML = ''; return; }
    txt.innerHTML = msgs.map(esc).join('<br>');
    box.hidden = false;
  }

  /** [📄 완성 PDF 미리보기 정보 확인] — 누구나 무료 (이용권 코드 없이 동작) */
  function renderPdfPreviewInfo(builtInfo) {
    var box = byId('pdfCalcResult');
    if (!box) return;
    var plan = computePdfPlan();
    if (!plan) { box.hidden = true; box.innerHTML = ''; return; }
    var info = pdfState.info;
    if (!plan.valid) {
      box.innerHTML = '<div class="pdf-calc-main bad">⚠️ 원본 쪽수가 모자라요. (' + esc(plan.formula) + ')</div>' +
        '<div class="pdf-calc-sub">빼기 옵션을 조정해 주세요. (예: [기존 마지막 페이지 빼기]를 풀면 돼요.)</div>';
      box.hidden = false;
      return;
    }
    var notes = [];
    if (plan.options.addCover) notes.push('기존 첫 페이지(표지)를 빼고 스튜디오 앞표지 1쪽을 맨 앞에 붙여요');
    if (plan.options.removeLast) notes.push('기존 마지막 1쪽을 빼요');
    if (plan.options.addColophon) notes.push('전자책 판권지 1쪽을 맨 뒤에 붙여요');
    var html = '';
    html += '<div class="pdf-calc-main">' + esc(plan.formula) + '</div>';
    html += '<div class="pdf-calc-sub">페이지 크기: ' + esc(info.sizeLabel) + ' (원본 쪽 크기를 그대로 유지해요)</div>';
    html += '<div class="pdf-calc-sub">' + esc(notes.length ? notes.join(' · ') : '추가하거나 빼는 쪽 없이 원본 그대로예요') + '</div>';
    if (plan.options.addColophon) {
      var d = buildEbookColophonData();
      html += '<div class="pdf-calc-sub">전자책 판권지 내용: ' + esc(d.title) + (d.sub ? ' — ' + esc(d.sub) : '') +
        ' · ' + esc(d.author) + ' · ' + esc(d.publisher) + ' · ' + esc(d.dateText) +
        ' · 전자책 정가 ' + esc(d.price) +
        (d.isbnE ? ' · 전자책 ISBN ' + esc(d.isbnE) : ' · 전자책 ISBN 없음') +
        (d.isbnP ? ' · 연관 종이책 ISBN ' + esc(d.isbnP) : '') + '</div>';
    }
    if (builtInfo && builtInfo.pageCount) {
      html += '<div class="pdf-calc-sub pdf-calc-ok">✅ 방금 만든 완성 PDF: 총 ' + builtInfo.pageCount + '쪽 · ' + esc(builtInfo.sizeLabel) + '</div>';
    }
    html += '<div class="pdf-calc-sub">원본 PDF는 서버로 전송되지 않아요. 브라우저 안에서만 합쳐집니다.</div>';
    box.innerHTML = html;
    box.hidden = false;
  }

  function clearPdfSource(silent) {
    pdfState.bytes = null; pdfState.name = ''; pdfState.info = null;
    var inp = byId('filePdfSrc'); if (inp) inp.value = '';
    var err = byId('pdfFileErr'); if (err) { err.hidden = true; err.textContent = ''; }
    var calc = byId('pdfCalcResult'); if (calc) { calc.hidden = true; calc.innerHTML = ''; }
    renderPdfSourceInfo();
    if (!silent) toast('고른 PDF를 지웠어요');
  }

  function handlePdfFile(file) {
    if (!file || pdfBusy) return;
    var errEl = byId('pdfFileErr');
    function fail(msg) {
      if (errEl) { errEl.textContent = '❌ ' + msg; errEl.hidden = false; }
      pdfState.bytes = null; pdfState.name = ''; pdfState.info = null;
      renderPdfSourceInfo();
      var calc = byId('pdfCalcResult'); if (calc) { calc.hidden = true; calc.innerHTML = ''; }
      var inp = byId('filePdfSrc'); if (inp) inp.value = '';
      toast(msg, true);
    }
    if (!/\.pdf$/i.test(file.name || '') && file.type !== 'application/pdf') {
      fail('PDF 파일(.pdf)만 올릴 수 있어요.');
      return;
    }
    if (!window.StudioPdfMaker) {
      fail('PDF 도구를 불러오지 못했어요. 페이지를 새로고침한 뒤 다시 시도해 주세요.');
      return;
    }
    pdfBusy = true;
    if (errEl) { errEl.hidden = true; errEl.textContent = ''; }
    readFileBytes(file).then(function (bytes) {
      return window.StudioPdfMaker.analyze(bytes).then(function (info) {
        pdfState.bytes = bytes;
        pdfState.name = file.name || 'PDF';
        pdfState.info = info;
        renderPdfSourceInfo();
        var calc = byId('pdfCalcResult');
        if (calc && !calc.hidden) renderPdfPreviewInfo();
        toast('PDF를 읽었어요 (' + info.pageCount + '쪽 · ' + info.sizeLabel + ')');
      });
    }).catch(function (e) {
      fail((e && e.message) || 'PDF 파일을 읽지 못했어요.');
    }).then(function () { pdfBusy = false; });
  }

  /** [전자책용 완성 PDF 내려받기] — 이용권 코드 잠금! */
  function exportCompletedPdf() {
    if (!requireLicense('PDF 전자책 완성기')) return;
    var btn = byId('btnPdfBuild');
    if (pdfBusy) return;
    if (!window.StudioPdfMaker) { toast('PDF 도구를 불러오지 못했어요. 페이지를 새로고침한 뒤 다시 시도해 주세요.', true); return; }
    if (!pdfState.bytes || !pdfState.info) {
      toast('먼저 [PDF 파일 선택]으로 PDF를 골라 주세요.', true);
      try { var inp = byId('filePdfSrc'); if (inp && inp.closest) inp.closest('.pdf-step').scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
      return;
    }
    readPlan(); readLayout(); readColophon();
    var plan = computePdfPlan();
    if (!plan.valid) {
      toast('원본 쪽수가 모자라 완성 PDF를 만들 수 없어요. 빼기 옵션을 조정해 주세요.', true);
      renderPdfPreviewInfo();
      return;
    }
    pdfBusy = true;
    setBusy(btn, true, '완성 PDF 만드는 중');
    var sizeMM = { w: pdfState.info.mmW, h: pdfState.info.mmH };
    var coverJpeg = null;
    var colophonJpeg = null;
    function done() { pdfBusy = false; setBusy(btn, false); }

    loadCoverImageEl(state.layout.coverImage, function (img) {
      loadBarcodeImageEl(state.layout.barcodeImage, function (bimg) {
        var chain = Promise.resolve();
        if (plan.options.addCover) {
          chain = chain.then(function () {
            var cv;
            try { cv = buildCoverCanvas('fronttrim', img, bimg, sizeMM); }
            catch (e) { throw new Error('스튜디오 앞표지를 그리지 못했어요: ' + (e.message || '')); }
            return canvasToJpegBytes(cv, 0.92).then(function (b) { coverJpeg = b; });
          });
        }
        if (plan.options.addColophon) {
          chain = chain.then(function () {
            var data = buildEbookColophonData();
            var cv;
            try { cv = buildEbookColophonCanvas(sizeMM.w, sizeMM.h, data); }
            catch (e) { throw new Error('전자책 판권지를 그리지 못했어요: ' + (e.message || '')); }
            return canvasToJpegBytes(cv, 0.92).then(function (b) { colophonJpeg = b; });
          });
        }
        chain.then(function () {
          return window.StudioPdfMaker.build({
            pdfBytes: pdfState.bytes,
            options: plan.options,
            coverJpeg: coverJpeg,
            colophonJpeg: colophonJpeg,
            meta: { title: state.plan.title || '', author: state.plan.author || '' }
          });
        }).then(function (res) {
          var out = new Blob([res.bytes], { type: 'application/pdf' });
          var fname = pdfOutputName();
          download(fname, out, 'application/pdf');
          done();
          toast('전자책용 완성 PDF를 내려받았어요 (' + fname + ' · 총 ' + res.pageCount + '쪽 · ' + res.sizeLabel + ')');
          renderPdfPreviewInfo(res);
        }).catch(function (e) {
          done();
          toast((e && e.message) || '완성 PDF를 만들지 못했어요. 다시 시도해 주세요.', true);
        });
      });
    });
  }

  /* ------------------------------------------------------------- EPUB 3 내보내기 */

  function exportEpub() {
    if (!requireLicense('전자책 EPUB 3 받기')) return;
    readPlan();
    readLayout();
    readColophon();
    var p = state.plan;
    var c = state.colophon;
    if (!String(state.manuscript || '').trim()) {
      toast('원고가 비어 있어요. 먼저 원고를 넣어 주세요.', true);
      return;
    }
    if (!window.MiaEpub) {
      toast('EPUB 생성기를 불러오지 못했어요. 페이지를 새로고침해 주세요.', true);
      return;
    }
    var year = (c.date || '').slice(0, 4) || String(new Date().getFullYear());
    var rights = '© ' + year + ' ' + (p.author || '지은이') + '. All rights reserved. ' +
      '이 책의 전부 또는 일부를 무단으로 복제·배포하거나 상업적으로 이용, AI 학습에 사용할 수 없습니다.';
    // EPUB 3 dc:identifier에는 검증을 통과한 전자책 ISBN만 넣습니다. 잘못된 값이면 urn:uuid:로 대체합니다.
    var isbnE = String(c.isbnE || '').trim();
    var isbnEOk = isValidIsbn13(isbnE);
    var isbnEWarn = !!isbnE && !isbnEOk;
    loadCoverImageEl(state.layout.coverImage, function (img) {
      var coverSrc = coverDataUrl('front', img, 'image/jpeg', 0.9);
      var res = window.MiaEpub.build({
        title: p.title,
        sub: p.sub,
        author: p.author,
        publisher: p.publisher || '미아북스',
        genre: p.genre,
        description: state.layout.backText || '',
        date: c.date,
        isbn: isbnEOk ? isbnE : '',
        language: p.lang || 'ko',
        rights: rights,
        colophonText: buildColophon(),
        manuscript: stripColophons(state.manuscript || '').text,
        coverImage: coverSrc ? { dataUrl: coverSrc, ext: 'jpg', mime: 'image/jpeg' } : null
      });
      download(safeFileName('.epub'), res.blob, 'application/epub+zip');
      updateExportStats();
      var warnMsg = isbnEWarn ? ' · 전자책 ISBN 형식이 올바르지 않아 고유 식별자(UUID)로 대신 기록했어요' : '';
      toast('EPUB 3 전자책을 내려받았어요 (장 ' + res.chapters + '개 · 파일 ' + res.files.length + '개' + (res.hasCover ? ' · 표지 포함' : '') + ')' + warnMsg, isbnEWarn);
    });
  }

  /* ------------------------------------------------------------- 공통 오류 */

  function handleAIError(e) {
    var kind = e && e.kind;
    var msg = AI.friendlyMessage(e);
    if (kind === 'nokey' || kind === 'proxy') {
      toast(msg, true);
      openAIModal();
      return;
    }
    toast(msg, true);
    if (kind === 'key') { meta.aiVerified = false; renderAIStatus(); }
  }

  /* ------------------------------------------------------------- 이벤트 연결 */

  function bindEvents() {
    // 탭
    $all('.tab').forEach(function (t) {
      on(t, 'click', function () { switchTab(t.dataset.tab); });
    });

    // AI 모달
    on(byId('btnOpenAISettings'), 'click', openAIModal);
    on(byId('aiStatusBtn'), 'click', openAIModal);
    on(byId('btnCloseAIModal'), 'click', closeAIModal);
    on(byId('btnCloseAIModal2'), 'click', closeAIModal);
    on(byId('aiModal'), 'click', function (e) { if (e.target === byId('aiModal')) closeAIModal(); });
    on(document, 'keydown', function (e) {
      if (e.key !== 'Escape') return;
      var welcome = byId('welcomeModal');
      if (welcome && !welcome.hidden) { closeWelcomeModal(); return; }
      if (!byId('aiModal').hidden) closeAIModal();
      closeAllLegalModals();
    });
    on(byId('aiProvider'), 'change', handleProviderChange);
    on(byId('aiModel'), 'change', function () { AI.setModel(byId('aiModel').value); });
    on(byId('btnToggleKey'), 'click', function () {
      var inp = byId('aiKey');
      var show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      byId('btnToggleKey').textContent = show ? '숨기기' : '보기';
      byId('btnToggleKey').setAttribute('aria-pressed', show ? 'true' : 'false');
    });
    on(byId('btnSaveKey'), 'click', saveKeyFromModal);
    on(byId('btnTestKey'), 'click', testKey);
    on(byId('btnDeleteKey'), 'click', deleteKeyFromModal);

    // 약관·정책 모달 (푸터 링크)
    $all('.footer-legal-link').forEach(function (b) {
      on(b, 'click', function () { openLegalModal(b.dataset.legal); });
    });
    $all('.legal-backdrop').forEach(function (bd) {
      on(bd, 'click', function (e) { if (e.target === bd) closeLegalModal(bd); });
      $all('[data-legal-close]', bd).forEach(function (b) {
        on(b, 'click', function () { closeLegalModal(bd); });
      });
    });

    // 첫 접속 환영 · 사용 안내 모달
    on(byId('btnOpenWelcome'), 'click', openWelcomeModal);
    on(byId('btnCloseWelcome'), 'click', function () { closeWelcomeModal(); });
    on(byId('btnWelcomeLater'), 'click', function () { closeWelcomeModal(); });
    on(byId('btnWelcomeConnect'), 'click', function () {
      closeWelcomeModal(false);
      openAIModal();
    });
    on(byId('welcomeModal'), 'click', function (e) {
      if (e.target === byId('welcomeModal')) closeWelcomeModal();
    });

    // 2번 · 원고 글자 크기 A− / A+
    on(byId('btnFontMinus'), 'click', function () { changeEditorFontSize(-1); });
    on(byId('btnFontPlus'), 'click', function () { changeEditorFontSize(1); });

    // 1번
    Object.keys(PLAN_FIELDS).forEach(function (id) {
      var el = byId(id);
      if (!el) return;
      on(el, el.tagName === 'SELECT' ? 'change' : 'input', function () {
        readPlan();
        updateCoverTitles();
        renderCover();
        save();
      });
    });
    on(byId('btnGenOutline'), 'click', generateOutline);
    on(byId('btnSampleOutline'), 'click', function () {
      if (state.outline.length && state.outlineSource !== 'sample' &&
          !confirm('이미 만든 목차가 있어요. 샘플 목차(4장)로 바꾸면 지금 목차는 사라져요. 계속할까요?')) return;
      fillPlanIfEmpty(readPlan());
      applyOutline(SAMPLE_OUTLINE, 'sample');
      setHint(byId('outlineHint'), '샘플 목차예요. 실제 AI로 만들려면 [AI 연결 설정]에서 무료 Gemini 키를 넣어 주세요.', '');
      if (!byId('f_manuscript').value.trim()) {
        byId('f_manuscript').value = SAMPLE_MANUSCRIPT;
        updateManuscriptViews();
        save();
      }
      toast('샘플이 채워졌어요(AI 키 연결 시 맞춤 생성)');
    });
    on(byId('btnAddChapter'), 'click', addChapter);
    on(byId('btnSendOutline'), 'click', sendOutlineToEditor);
    on(byId('btnClearOutline'), 'click', function () {
      if (!state.outline.length) return;
      state.outline = [];
      state.outlineSource = '';
      renderChapters();
      updateExportStats();
      save();
      toast('목차를 지웠어요');
    });

    on(byId('chapterList'), 'click', function (e) {
      var btn = e.target.closest('[data-act]');
      if (!btn) return;
      var act = btn.dataset.act;
      var i = parseInt(btn.dataset.idx, 10);
      if (act === 'draft') draftChapter(i);
      else if (act === 'del') deleteChapter(i);
      else if (act === 'up') moveChapter(i, -1);
      else if (act === 'down') moveChapter(i, 1);
      else if (act === 'goto') {
        switchTab('edit');
        var line = 0;
        state.manuscript.split('\n').some(function (l, idx) {
          if (new RegExp('^\\s*' + (i + 1) + '\\.\\s').test(l)) { line = idx; return true; }
          return false;
        });
        setTimeout(function () { focusManuscriptAt(line); }, 60);
      } else if (act === 'addsec') {
        state.outline[i].sections.push({ id: uid(), title: '' });
        renderChapters();
        save();
        var rows = $all('#chapterList .chapter[data-idx="' + i + '"] .section-title');
        if (rows.length) rows[rows.length - 1].focus();
      } else if (act === 'delsec') {
        state.outline[i].sections.splice(parseInt(btn.dataset.sidx, 10), 1);
        renderChapters();
        save();
      }
    });

    on(byId('chapterList'), 'input', function (e) {
      var el = e.target;
      if (el.classList.contains('chapter-title')) {
        var i = parseInt(el.dataset.idx, 10);
        state.outline[i].title = el.value;
        save();
        renderCover();
      } else if (el.classList.contains('section-title')) {
        var ci = parseInt(el.dataset.idx, 10);
        var si = parseInt(el.dataset.sidx, 10);
        state.outline[ci].sections[si].title = el.value;
        save();
      }
    });

    // 2번
    on(byId('fileImport'), 'change', function (e) {
      importFile(e.target.files && e.target.files[0]);
      e.target.value = '';
    });
    on(byId('btnLoadSample'), 'click', function () {
      var cur = byId('f_manuscript').value;
      var hasExisting = !!cur.trim() && cur.trim() !== SAMPLE_MANUSCRIPT.trim();
      if (hasExisting) {
        if (!confirm('이미 쓰고 있는 원고가 있어요. 샘플 원고로 바꾸면 지금 원고를 [버전 스냅샷]에 자동 저장한 뒤 샘플로 바꿉니다. 계속할까요?')) return;
        saveSnapshot(true, '샘플 불러오기 전 자동 저장');
      }
      byId('f_manuscript').value = SAMPLE_MANUSCRIPT;
      updateManuscriptViews();
      save();
      toast(hasExisting
        ? '샘플 원고를 불러왔어요 · 이전 원고는 버전 스냅샷에 자동 저장했어요'
        : '샘플 원고를 불러왔어요 · 샘플이 채워졌어요(AI 키 연결 시 맞춤 생성)');
    });
    on(byId('btnClearAll'), 'click', function () {
      if (!byId('f_manuscript').value.trim()) { toast('이미 비어 있어요'); return; }
      if (!confirm('원고를 모두 지울까요? 지운 원고는 되돌릴 수 없어요.')) return;
      byId('f_manuscript').value = '';
      state.suggestions = [];
      updateManuscriptViews();
      renderSuggestions();
      save(true);
      toast('원고를 비웠어요');
    });
    on(byId('btnCleanFormat'), 'click', cleanFormat);
    on(byId('btnRuleProof'), 'click', runRuleProof);
    on(byId('btnAIProof'), 'click', runAIProof);
    on(byId('btnProofPrompt'), 'click', copyProofPrompt);
    on(byId('btnAcceptAll'), 'click', acceptAll);
    on(byId('btnRejectAll'), 'click', rejectAll);
    on(byId('btnShowHandled'), 'click', function () {
      var b = byId('btnShowHandled');
      var pressed = b.getAttribute('aria-pressed') === 'true';
      b.setAttribute('aria-pressed', pressed ? 'false' : 'true');
      b.textContent = pressed ? '처리한 것 보기' : '처리한 것 숨기기';
      renderSuggestions();
    });

    on(byId('f_manuscript'), 'input', debounce(function () {
      updateManuscriptViews();
      save();
    }, 250));

    on(byId('outlineList'), 'click', function (e) {
      var b = e.target.closest('.outline-item');
      if (!b) return;
      focusManuscriptAt(parseInt(b.dataset.line, 10));
    });

    // 품질 리포트: 누르면 해당 줄로 이동
    on(document.querySelector('.quality-card'), 'click', function (e) {
      var b = e.target.closest('.qitem');
      if (!b) return;
      focusManuscriptAt(parseInt(b.dataset.line, 10));
    });

    // 버전 스냅샷
    on(byId('btnSnapSave'), 'click', function () { saveSnapshot(false, ''); });
    on(byId('snapList'), 'click', function (e) {
      var b = e.target.closest('[data-act]');
      if (!b) return;
      var id = b.dataset.id;
      if (b.dataset.act === 'restore') restoreSnapshot(id);
      else if (b.dataset.act === 'delsnap') deleteSnapshot(id);
    });

    // AI 빠른 다듬기
    on(document.querySelector('.quick-row'), 'click', function (e) {
      var b = e.target.closest('[data-quick]');
      if (!b || b.disabled) return;
      runQuickAction(b.dataset.quick);
    });
    on(byId('btnQuickApply'), 'click', applyQuickResult);
    on(byId('btnQuickDiscard'), 'click', discardQuickResult);
    ['mouseup', 'keyup', 'select', 'focus', 'touchend'].forEach(function (ev) {
      on(byId('f_manuscript'), ev, function () { setTimeout(updateQuickTargetLabel, 0); });
    });

    on(byId('optVoice'), 'change', function () {
      byId('voiceBadge').textContent = byId('optVoice').checked ? '말투 유지 켜짐' : '말투 유지 꺼짐';
      byId('voiceBadge').className = byId('optVoice').checked ? 'badge' : 'badge warn';
    });

    on(byId('suggList'), 'click', function (e) {
      var b = e.target.closest('[data-act]');
      if (!b) return;
      handleSuggestionAction(b.dataset.act, b.dataset.id);
    });

    // 3번
    Object.keys(LAYOUT_FIELDS).forEach(function (id) {
      if (id === 'l_preset') return; // 판형은 아래 전용 핸들러에서 표준값과 함께 처리
      var el = byId(id);
      if (!el) return;
      on(el, el.tagName === 'SELECT' ? 'change' : 'input', function () {
        readLayout();
        renderCover();
        renderColophon();
        save();
      });
    });
    on(byId('l_preset'), 'change', function () {
      applyTrimPreset(byId('l_preset').value, true);
    });
    on(byId('btnApplyTrimPreset'), 'click', function () {
      applyTrimPreset(byId('l_preset').value, true);
    });

    $all('#swatches .swatch').forEach(function (sw) {
      on(sw, 'click', function () {
        state.layout.coverColor = sw.dataset.c;
        syncCoverControls();
        renderCover();
        save();
      });
    });

    function onCoverControl(id, evName, fn) {
      var el = byId(id);
      if (el) on(el, evName, fn);
    }

    onCoverControl('c_coverColor', 'input', function () {
      state.layout.coverColor = safeColor(byId('c_coverColor').value, state.layout.coverColor);
      syncCoverControls();
      renderCover();
      save();
    });
    onCoverControl('c_coverAccent', 'input', function () {
      state.layout.coverAccent = safeColor(byId('c_coverAccent').value, state.layout.coverAccent);
      syncCoverControls();
      renderCover();
      save();
    });
    onCoverControl('c_coverTextColor', 'input', function () {
      state.layout.coverTextColor = safeColor(byId('c_coverTextColor').value, state.layout.coverTextColor);
      syncCoverControls();
      renderCover();
      save();
    });

    on(byId('coverTextPresets'), 'click', function (e) {
      var b = e.target.closest('[data-textc]');
      if (!b) return;
      state.layout.coverTextColor = safeColor(b.dataset.textc, state.layout.coverTextColor);
      syncCoverControls();
      renderCover();
      save();
      toast('글자색을 바꿨어요');
    });

    on(byId('coverTemplates'), 'click', function (e) {
      var b = e.target.closest('[data-tpl]');
      if (!b) return;
      var prev = state.layout.coverTemplate;
      var next = b.dataset.tpl;
      if (COVER_TEMPLATES.indexOf(next) < 0 || prev === next) return;
      if (String(state.layout.coverTextColor).toLowerCase() === String(TEMPLATE_DEFAULT_TEXT[prev] || '').toLowerCase()) {
        state.layout.coverTextColor = TEMPLATE_DEFAULT_TEXT[next] || state.layout.coverTextColor;
      }
      if (String(state.layout.coverTitleAlign) === String(TEMPLATE_DEFAULT_TITLE_ALIGN[prev] || 'left')) {
        state.layout.coverTitleAlign = TEMPLATE_DEFAULT_TITLE_ALIGN[next] || 'left';
      }
      state.layout.coverTemplate = next;
      syncCoverControls();
      renderCover();
      save();
    });

    onCoverControl('c_fontFamily', 'change', function () {
      state.layout.coverFont = byId('c_fontFamily').value === 'sans' ? 'sans' : 'serif';
      renderCover();
      save();
    });

    onCoverControl('c_titleScale', 'input', function () {
      state.layout.coverTitleScale = clamp(Math.round(num(byId('c_titleScale').value, 100)), 70, 140);
      var v = byId('c_titleScaleVal'); if (v) v.textContent = state.layout.coverTitleScale + '%';
      renderCover();
      save();
    });

    on(byId('coverTitlePos'), 'click', function (e) {
      var b = e.target.closest('[data-pos]');
      if (!b) return;
      state.layout.coverTitlePos = ['top', 'center', 'bottom'].indexOf(b.dataset.pos) >= 0 ? b.dataset.pos : 'top';
      syncCoverControls();
      renderCover();
      save();
    });

    on(byId('coverTitleAlign'), 'click', function (e) {
      var b = e.target.closest('[data-align]');
      if (!b) return;
      state.layout.coverTitleAlign = COVER_H_POS.indexOf(b.dataset.align) >= 0 ? b.dataset.align : 'left';
      syncCoverControls();
      renderCover();
      save();
    });

    ['c_authorPos', 'c_logoPos', 'c_barcodePos'].forEach(function (id) {
      onCoverControl(id, 'change', function () {
        var el = byId(id);
        if (!el) return;
        var val = COVER_H_POS_HIDE.indexOf(el.value) >= 0 ? el.value : null;
        if (!val) return;
        if (id === 'c_authorPos') state.layout.coverAuthorPos = val;
        else if (id === 'c_logoPos') state.layout.coverLogoPos = val;
        else state.layout.coverBarcodePos = val;
        syncCoverControls();
        renderCover();
        save();
      });
    });

    on(byId('c_coverImage'), 'change', function (e) {
      var file = e.target.files && e.target.files[0];
      if (file) handleCoverImageFile(file);
      e.target.value = '';
    });

    on(byId('coverImgMode'), 'click', function (e) {
      var b = e.target.closest('[data-mode]');
      if (!b) return;
      state.layout.coverImageMode = b.dataset.mode === 'spread' ? 'spread' : 'front';
      syncCoverControls();
      renderCover();
      save();
    });

    onCoverControl('c_imgDark', 'input', function () {
      state.layout.coverImageDark = clamp(Math.round(num(byId('c_imgDark').value, 0)), 0, 70);
      var v = byId('c_imgDarkVal'); if (v) v.textContent = state.layout.coverImageDark + '%';
      renderCover();
      save();
    });

    onCoverControl('c_imgFull', 'change', function () {
      state.layout.coverImageIsFull = !!byId('c_imgFull').checked;
      renderCover();
      save();
    });

    on(byId('btnClearCoverImg'), 'click', clearCoverImage);
    on(byId('btnDlCoverPng'), 'click', exportCoverPng);
    on(byId('btnDlFrontJpg'), 'click', exportFrontCoverJpg);
    on(byId('c_barcodeImage'), 'change', function (e) {
      var file = e.target.files && e.target.files[0];
      if (file) handleBarcodeFile(file);
      e.target.value = '';
    });
    on(byId('btnClearBarcodeImg'), 'click', clearBarcodeImage);

    on(byId('c_backText'), 'input', function () {
      state.layout.backText = byId('c_backText').value;
      renderCover();
      save();
    });

    on(byId('btnAICover'), 'click', generateCoverConcept);

    on(byId('coverResult'), 'click', function (e) {
      var b = e.target.closest('[data-act]');
      var chip = e.target.closest('.color-chip');
      if (chip) {
        var color = chip.dataset.color;
        state.layout.coverColor = safeColor(color, state.layout.coverColor);
        syncCoverControls();
        renderCover();
        save();
        toast('표지 색을 ' + color + ' 로 바꿨어요');
        return;
      }
      if (!b) return;
      var act = b.dataset.act;
      var box = byId('coverResult');
      if (act === 'useBack') {
        byId('c_backText').value = box.dataset.back || '';
        state.layout.backText = byId('c_backText').value;
        renderCover();
        save();
        toast('뒷표지 소개글을 넣었어요');
      } else if (act === 'useTitle') {
        if (!box.dataset.title) return;
        byId('f_title').value = box.dataset.title;
        readPlan();
        updateCoverTitles();
        renderCover();
        renderColophon();
        save();
        toast('제목을 바꿨어요');
      } else if (act === 'copyImagePrompt') {
        copyText(box.dataset.imagePrompt || '', '이미지 프롬프트를 복사했어요');
      }
    });

    // 4번
    Object.keys(COLOPHON_FIELDS).forEach(function (id) {
      var el = byId(id);
      if (!el) return;
      on(el, el.tagName === 'SELECT' || el.type === 'date' ? 'change' : 'input', function () {
        readColophon();
        renderColophon();
        renderCover();
        save();
      });
    });
    on(byId('btnIsbnJump'), 'click', jumpToIsbnField);
    on(byId('btnCopyIsbnTab3'), 'click', copyIsbnFromEditor);
    on(byId('btnCopyColophon'), 'click', function () { copyText(buildColophon(), '판권지를 복사했어요'); });
    on(byId('btnAppendColophon'), 'click', function () {
      var cur = byId('f_manuscript').value;
      var had = textHasColophon(cur);
      var base = stripColophons(cur).text.replace(/\s+$/, '');
      byId('f_manuscript').value = (base ? base + '\n\n---\n\n' : '') + buildColophon() + '\n';
      updateManuscriptViews();
      save();
      toast(had ? '원고 맨 뒤의 판권지를 최신 내용으로 바꿨어요 (중복 없음)' : '원고 맨 뒤에 판권지를 붙였어요');
    });
    on(byId('pubChecklist'), 'change', function (e) {
      var inp = e.target;
      if (inp.type !== 'checkbox') return;
      var i = parseInt(inp.dataset.idx, 10);
      state.checklist[i] = inp.checked;
      var label = inp.closest('.chk');
      if (label) label.classList.toggle('done', inp.checked);
      updateChecklistProgress();
      save();
    });

    // 5번
    on(byId('btnDlEpub'), 'click', exportEpub);
    on(byId('btnDlTxt'), 'click', function () {
      if (!requireLicense('원고 텍스트(.txt) 받기')) return;
      download(safeFileName('.txt'), manuscriptToPlain(), 'text/plain;charset=utf-8');
      toast('TXT 파일로 내려받았어요');
    });
    on(byId('btnDlMd'), 'click', function () {
      if (!requireLicense('마크다운(.md) 받기')) return;
      download(safeFileName('.md'), manuscriptToMarkdown(), 'text/markdown;charset=utf-8');
      toast('Markdown 파일로 내려받았어요');
    });
    on(byId('btnDlHtml'), 'click', function () {
      if (!requireLicense('인쇄·PDF 저장용 HTML 받기')) return;
      readLayout();
      loadCoverImageEl(state.layout.coverImage, function (img) {
        download(safeFileName('_인쇄용.html'), buildPrintHtml(img), 'text/html;charset=utf-8');
        toast('인쇄용 HTML을 내려받았어요. 브라우저에서 열고 인쇄 → PDF 저장을 누르세요.');
      });
    });
    // 5번 · PDF 전자책 완성기
    on(byId('filePdfSrc'), 'change', function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      handlePdfFile(file);
    });
    on(byId('btnPdfClear'), 'click', function () { clearPdfSource(false); });
    ['pdfOptCover', 'pdfOptLast', 'pdfOptColophon'].forEach(function (id) {
      on(byId(id), 'change', function () {
        if (byId('pdfCalcResult') && !byId('pdfCalcResult').hidden) renderPdfPreviewInfo();
      });
    });
    on(byId('btnPdfPreviewInfo'), 'click', function () {
      if (!pdfState.bytes) {
        toast('먼저 [PDF 파일 선택]으로 PDF를 골라 주세요.', true);
        try { var fi = byId('filePdfSrc'); if (fi && fi.closest) fi.closest('.pdf-step').scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
        return;
      }
      readPlan(); readColophon();
      renderPdfPreviewInfo();
    });
    on(byId('btnPdfBuild'), 'click', exportCompletedPdf);
    on(byId('btnSaveProject'), 'click', function () {
      if (!requireLicense('프로젝트 파일(.json) 저장')) return;
      var data = serializeProject();
      download(safeFileName('_프로젝트.json'), JSON.stringify(data, null, 2), 'application/json;charset=utf-8');
      save(true);
      toast('프로젝트 파일을 저장했어요');
    });
    on(byId('fileProject'), 'change', function (e) {
      var file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var data = JSON.parse(String(reader.result || '{}'));
          applyProject(data);
          fillFormFromState();
          renderChapters();
          updateManuscriptViews();
          renderSuggestions();
          renderChecklist();
          renderCover();
          renderColophon();
          updateExportStats();
          save(true);
          toast('프로젝트를 불러왔어요: ' + (state.plan.title || '제목 없음'));
        } catch (err) {
          toast('프로젝트 파일을 불러오지 못했어요: ' + (err.message || ''), true);
        }
      };
      reader.readAsText(file, 'utf-8');
    });
    on(byId('btnResetAll'), 'click', function () {
      var btn = byId('btnResetAll');
      if (!btn.dataset.confirm) {
        btn.dataset.confirm = '1';
        btn.textContent = '한 번 더 누르면 모두 지워져요';
        setTimeout(function () {
          delete btn.dataset.confirm;
          btn.textContent = '빈 책으로 새로 시작';
        }, 4000);
        return;
      }
      delete btn.dataset.confirm;
      btn.textContent = '빈 책으로 새로 시작';
      try { localStorage.removeItem(PROJECT_KEY); } catch (e) {}
      state = blankState();
      state.colophon.date = todayISO();
      quickState = null;
      if (byId('quickResultBox')) byId('quickResultBox').classList.add('hidden');
      fillFormFromState();
      renderChapters();
      renderSuggestions();
      renderChecklist();
      renderCover();
      renderColophon();
      updateManuscriptViews();
      switchTab('plan');
      save(true);
      toast('빈 책으로 새로 시작해요');
    });

    // 6번 · 출간·유통
    on(byId('panel-publish'), 'click', function (e) {
      var b = e.target.closest('[data-jump]');
      if (b) jumpFromPublish(b.dataset.jump);
    });
    on(byId('panel-publish'), 'change', function (e) {
      var inp = e.target.closest('[data-pub-chk]');
      if (!inp) return;
      if (!state.publish) state.publish = { checks: {} };
      if (!state.publish.checks) state.publish.checks = {};
      state.publish.checks[inp.dataset.pubChk] = !!inp.checked;
      var lbl = inp.closest('.pub-check');
      if (lbl) lbl.classList.toggle('done', !!inp.checked);
      save(true);
    });
    on(byId('btnPubCopyAll'), 'click', function () {
      copyText(buildPublishMeta() + '\n\n' + PUB_TOC_NOTE, '등록용 책 정보를 복사했어요');
    });
    on(byId('btnPubCopyDesc'), 'click', function () {
      var desc = buildBookDesc();
      if (!desc) {
        toast('3번 조판·표지의 뒷표지 소개글을 먼저 입력해 주세요');
        switchTab('layout');
        return;
      }
      copyText(desc, '책 소개글을 복사했어요');
    });
    on(byId('btnPubCopyToc'), 'click', function () {
      var toc = buildTocText();
      if (!toc) {
        toast('목차가 아직 없어요. 1번 기획·초안에서 목차를 만들어 주세요');
        switchTab('plan');
        return;
      }
      copyText(toc, '목차를 복사했어요');
    });
    on(byId('btnPubCopyIsbn'), 'click', function () {
      var isbn = buildIsbnText();
      if (!isbn) {
        toast('4번 판권지·출간에서 ISBN을 먼저 입력해 주세요');
        jumpFromPublish('k_isbnP');
        return;
      }
      copyText(isbn, 'ISBN을 복사했어요');
    });
  }

  /* ------------------------------------------------------------- 샘플 자료 */

  var SAMPLE_OUTLINE = [
    { title: 'AI, 어디서부터 시작할까요', summary: 'AI가 낯선 사람도 오늘 한 가지만 해보면 시작할 수 있다는 것을 보여 줍니다.', sections: ['AI는 생각보다 가까이 있어요', '처음 10분에 할 세 가지'] },
    { title: '하루를 가볍게 하는 AI 습관', summary: '사진·메모·일정 정리를 AI로 가볍게 처리합니다.', sections: ['쌓인 사진 정리하기', '말로 하는 메모와 일정'] },
    { title: '병원·여행·행정, 말로 해결하기', summary: '전화와 검색으로 지치던 일을 AI에게 정리시키는 방법.', sections: ['예약과 길 찾기', '정부 지원사업 찾아보기'] },
    { title: '내 경험이 책이 되는 과정', summary: '쓴 글을 모아 한 권의 책으로 만드는 전체 흐름.', sections: ['하루 한 문단 쓰기', '목차에서 책으로'] }
  ];

  var SAMPLE_MANUSCRIPT = [
    '1. AI, 어디서부터 시작할까요',
    '',
    '1.1. AI는 생각보다 가까이 있어요',
    'AI라는 말을 들으면 거창한 연구실이 떠오릅니다. 그런데 우리가 매일 쓰는 검색창도, 사진을 정리해 주는 앱도 이미 AI예요.',
    '',
    '처음부터 모든 걸 배우려고 하면 금방 지칩니다. 오늘 한 가지만 해보는 편이 훨씬 오래갑니다. 이럴때 필요한 것이 작은 성공 경험이에요.',
    '',
    '1.2. 처음 10분에 할 세 가지',
    '첫째, 스마트폰 사진첩에서 지울 사진을 골라 달라고 부탁하기. 둘째, 다음 주 일정을 정리해 달라고 하기. 셋째, 궁금한 것을 한 문장으로 물어보기.',
    '',
    '2. 하루를 가볍게 하는 AI 습관',
    '',
    '2.1. 쌓인 사진 정리하기',
    '저장 공간이 가득 차면 휴대폰이 느려집니다 . 이럴때 AI에게 기준을 맡기면 정리가 훨씬 빨라집니다.',
    '',
    '2.2. 말로 하는 메모와 일정',
    '머릿속에 떠오른 일은 그 자리에서 말해 두는 것이 가장 안전합니다.'
  ].join('\n');

  /* ------------------------------------------------------------- 시작 */

  function init() {
    var restored = restoreProject();

    if (!state.plan.publisher) state.plan.publisher = '미아북스';
    if (!state.colophon.date) state.colophon.date = todayISO();

    fillFormFromState();
    applyEditorFontSize();
    fillProviderSelect();
    fillModelSelect(AI.getConfig().provider);
    renderAIStatus();
    renderChapters();
    parseManuscriptView();
    renderSuggestions();
    renderChecklist();
    renderCover();
    renderColophon();
    updateExportStats();
    renderPublish();
    renderSnaps();
    updateQuickTargetLabel();
    bindEvents();

    try {
      var lastTab = sessionStorage.getItem(TAB_KEY);
      if (lastTab && document.getElementById('panel-' + lastTab) && restored) switchTab(lastTab);
    } catch (e) {}

    if (!restored) {
      setHint(byId('outlineHint'), '책 제목과 독자를 적고 [AI 목차 자동 생성]을 누르면 목차가 생겨요. AI 키가 없으면 샘플로 먼저 둘러볼 수 있어요.');
    }
    markSaved();
    maybeOpenWelcome();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
