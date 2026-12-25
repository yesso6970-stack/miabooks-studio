/* ============================================================================
   미아북스 AI 출판 스튜디오 — js/license.js
   「미리보기 무료 + 실제 AI 실행·파일 내보내기 이용권 코드 잠금」

   · 화면 구경, 샘플 불러오기, 입력·편집, 미리보기, 출간·유통 안내는 코드 없이 무료
   · AI 실행(목차·초안·빠른 다듬기·교정·표지 컨셉)과 파일 내려받기(EPUB·표지·원고·백업)만
     이용권 코드가 있어야 열립니다.

   이용권 3종
     · 마스터  : MIA-MASTER-XXXX-XXXX-XXXX      서진 님 전용 · 영구·무제한
     · 10일 체험: MIA-T10-YYYYMMDD-XXXX-XXXX-XXXX  YYYYMMDD = 만료일(마지막 사용일) · 발급일+10일
     · 정식 평생: MIA-LIFE-XXXX-XXXX-XXXX        영구

   검증 방식
     · SHA-256 / HMAC-SHA256 을 이 파일 안에서 직접 계산합니다(외부 라이브러리 없음, file:// 동작).
     · 코드 원문은 저장소에 없습니다. 저장소에는 HMAC 결과 "태그"(MASTER_TAG 등)만 있습니다.
     · 코드를 한 번 입력하면 이 브라우저 localStorage(miabooks_license_v1)에 저장되어
       다음부터는 바로 통과합니다. 체험 코드는 만료일이 지나면 자동으로 잠깁니다.

   ※ 정직한 한계
     이 저장소는 공개(Public) GitHub Pages 이고, 검증이 브라우저(클라이언트)에서만 이뤄집니다.
     검증 키가 JS 안에 있어 소스만 읽으면 코드를 만들어 낼 수 있는 이론적 가능성이 있습니다.
     (화면의 잠금을 잠깐 돌아가기 위한 장치일 뿐, 상용 보안의 최종 수단이 아닙니다.)
     정식 유료 판매를 본격 확대할 때는 비공개 저장소 + Vercel 서버 검증(코드·결제 확인)으로
     옮기는 것을 권장합니다. README 「이용권 코드 잠금」 절 참고.
   ========================================================================== */
(function (global) {
  'use strict';

  var STORE_KEY = 'miabooks_license_v1';
  var EXPIRED_NOTICE_KEY = 'miabooks_license_expired_notice';
  var TRIAL_DAYS = 10;

  /* ------------------------------------------------------------------ 상수 */

  // 코드 글자표: 숫자 0·1 과 헷갈리는 글자 I·O 를 뺀 32글자 (5비트/글자)
  var ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

  // 검증용 키 (공개 저장소에 들어가는 검증 상수입니다 — 이용권 코드 원문은 아닙니다)
  var KEY_BYTES = [
    0x23, 0x09, 0x54, 0xac, 0x1e, 0x65, 0xbe, 0x43,
    0xcd, 0xce, 0xe5, 0xc1, 0x3a, 0xf8, 0x28, 0xd1,
    0x5c, 0xe9, 0xe1, 0xc4, 0x25, 0x73, 0xea, 0x02,
    0x5b, 0x37, 0xa4, 0xc2, 0x48, 0x33, 0x7a, 0x5e
  ];

  // MIA-MASTER 코드의 HMAC 태그 앞 20글자(100비트) — 코드 원문은 저장하지 않습니다.
  var MASTER_TAG = 'NWBHE838MABBPZRJ456X';
  var MASTER_TAG_LEN = 20;
  var TOKEN_TAG_LEN = 8;

  var EXPIRED_MSG = '체험 기간(10일)이 끝났어요. 정식 이용권으로 이어서 쓰실 수 있어요!';

  /* ------------------------------------------------------------------ SHA-256 / HMAC-SHA256 */

  var SHA_K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];
  var SHA_H0 = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];

  function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }

  function utf8Bytes(str) {
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        var c2 = str.charCodeAt(++i);
        var cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
        out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
      } else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
  }

  function sha256(bytes) {
    var msg = bytes.slice();
    var bitLen = msg.length * 8;
    msg.push(0x80);
    while (msg.length % 64 !== 56) msg.push(0);
    var hi = Math.floor(bitLen / 0x100000000);
    var lo = bitLen >>> 0;
    msg.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255);
    msg.push((lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);

    var H = SHA_H0.slice();
    var w = new Array(64);
    for (var off = 0; off < msg.length; off += 64) {
      var i;
      for (i = 0; i < 16; i++) {
        w[i] = ((msg[off + i * 4] << 24) | (msg[off + i * 4 + 1] << 16) | (msg[off + i * 4 + 2] << 8) | msg[off + i * 4 + 3]) | 0;
      }
      for (i = 16; i < 64; i++) {
        var s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        var s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (i = 0; i < 64; i++) {
        var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        var ch = (e & f) ^ (~e & g);
        var t1 = (h + S1 + ch + SHA_K[i] + w[i]) | 0;
        var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0;
        d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    var out = [];
    for (var k = 0; k < 8; k++) {
      out.push((H[k] >>> 24) & 255, (H[k] >>> 16) & 255, (H[k] >>> 8) & 255, H[k] & 255);
    }
    return out;
  }

  function hmacSha256(key, message) {
    var k = key.slice();
    if (k.length > 64) k = sha256(k);
    while (k.length < 64) k.push(0);
    var inner = [], outer = [];
    for (var i = 0; i < 64; i++) {
      inner.push(k[i] ^ 0x36);
      outer.push(k[i] ^ 0x5c);
    }
    var innerHash = sha256(inner.concat(utf8Bytes(message)));
    return sha256(outer.concat(innerHash));
  }

  /** 바이트 → 32글자 알파벳 base32 앞 length 글자 */
  function b32(bytes, length) {
    var bits = 0, val = 0, out = '';
    for (var i = 0; i < bytes.length && out.length < length; i++) {
      val = (val << 8) | bytes[i];
      bits += 8;
      while (bits >= 5 && out.length < length) {
        bits -= 5;
        out += ALPHABET[(val >> bits) & 31];
      }
      val &= (bits > 0 ? ((1 << bits) - 1) : 0);
    }
    return out;
  }

  function hmacB32(message, length) {
    return b32(hmacSha256(KEY_BYTES, message), length);
  }

  /* ------------------------------------------------------------------ 코드 해석 */

  function stripCode(s) {
    return String(s == null ? '' : s)
      .replace(/[\u2010-\u2015\u2212]/g, '-')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
  }

  function group12(prefix, suffix) {
    if (suffix.length !== 12) return '';
    return prefix + suffix.slice(0, 4) + '-' + suffix.slice(4, 8) + '-' + suffix.slice(8, 12);
  }

  /** 입력을 정규 형식(MIA-....-XXXX-XXXX-XXXX)으로 바꿉니다. 모양이 안 맞으면 '' */
  function normalize(input) {
    var raw = stripCode(input);
    if (!raw) return '';
    if (raw.indexOf('MIAMASTER') === 0) return group12('MIA-MASTER-', raw.slice(9));
    if (raw.indexOf('MIALIFE') === 0) return group12('MIA-LIFE-', raw.slice(7));
    if (raw.indexOf('MIAT10') === 0) {
      var rest = raw.slice(6);
      if (rest.length !== 20) return '';
      var d = rest.slice(0, 8), s = rest.slice(8);
      return 'MIA-T10-' + d + '-' + s.slice(0, 4) + '-' + s.slice(4, 8) + '-' + s.slice(8, 12);
    }
    return '';
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function dateKeyFromYmd(y, m, d) { return Date.UTC(y, m, d); }

  function parseDate8(s) {
    if (!/^\d{8}$/.test(s)) return null;
    var y = parseInt(s.slice(0, 4), 10), m = parseInt(s.slice(4, 6), 10), d = parseInt(s.slice(6, 8), 10);
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    var t = new Date(Date.UTC(y, m - 1, d));
    if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
    return { y: y, m: m, d: d, key: t.getTime(), iso: y + '-' + pad2(m) + '-' + pad2(d) };
  }

  function todayLocalKey(now) {
    var dt = now instanceof Date ? now : new Date();
    return dateKeyFromYmd(dt.getFullYear(), dt.getMonth(), dt.getDate());
  }

  var MSG_EMPTY = '이용권 코드를 넣어 주세요.';
  var MSG_FORMAT = '코드 모양이 맞지 않아요. 받은 코드를 그대로 붙여 넣어 주세요. (MIA- 로 시작해요)';
  var MSG_INVALID = '이 코드는 맞지 않아요. 코드를 한 글자씩 다시 확인해 주세요.';

  /**
   * @returns {{ok:boolean, type?:string, exp?:string|null, daysLeft?:number|null, code?:string, reason?:string, message?:string}}
   */
  function parseCode(input, now) {
    var code = normalize(input);
    if (!code) {
      return { ok: false, reason: stripCode(input) ? 'format' : 'empty', message: stripCode(input) ? MSG_FORMAT : MSG_EMPTY };
    }
    var today = todayLocalKey(now);

    if (code.indexOf('MIA-MASTER-') === 0) {
      var msuf = code.slice('MIA-MASTER-'.length).replace(/-/g, '');
      if (hmacB32('MASTER|' + msuf, MASTER_TAG_LEN) === MASTER_TAG) {
        return { ok: true, type: 'master', exp: null, daysLeft: null, code: code };
      }
      return { ok: false, reason: 'invalid', message: MSG_INVALID };
    }

    if (code.indexOf('MIA-LIFE-') === 0) {
      var lsuf = code.slice('MIA-LIFE-'.length).replace(/-/g, '');
      var payload = lsuf.slice(0, 4), tag = lsuf.slice(4);
      if (hmacB32('LIFE|' + payload, TOKEN_TAG_LEN) === tag) {
        return { ok: true, type: 'life', exp: null, daysLeft: null, code: code };
      }
      return { ok: false, reason: 'invalid', message: MSG_INVALID };
    }

    if (code.indexOf('MIA-T10-') === 0) {
      var m = /^MIA-T10-(\d{8})-([A-Z0-9]{4})-([A-Z0-9]{4})-([A-Z0-9]{4})$/.exec(code);
      if (!m) return { ok: false, reason: 'format', message: MSG_FORMAT };
      var exp8 = m[1], tpay = m[2], ttag = m[3] + m[4];
      if (hmacB32('T10|' + exp8 + '|' + tpay, TOKEN_TAG_LEN) !== ttag) {
        return { ok: false, reason: 'invalid', message: MSG_INVALID };
      }
      var expiry = parseDate8(exp8);
      if (!expiry) return { ok: false, reason: 'invalid', message: MSG_INVALID };
      var daysLeft = Math.round((expiry.key - today) / 86400000);
      if (daysLeft < 0) {
        return { ok: false, reason: 'expired', exp: expiry.iso, message: EXPIRED_MSG, code: code };
      }
      return { ok: true, type: 'trial', exp: expiry.iso, daysLeft: daysLeft, code: code };
    }

    return { ok: false, reason: 'invalid', message: MSG_INVALID };
  }

  /* ------------------------------------------------------------------ 저장소 */

  function readSaved() {
    try {
      var raw = global.localStorage.getItem(STORE_KEY);
      if (!raw) return null;
      var o = JSON.parse(raw);
      if (o && typeof o.code === 'string' && o.code) return o;
      return null;
    } catch (e) { return null; }
  }

  function saveCode(code) {
    try {
      global.localStorage.setItem(STORE_KEY, JSON.stringify({ code: code, savedAt: new Date().toISOString() }));
    } catch (e) {}
  }

  function removeSaved() {
    try { global.localStorage.removeItem(STORE_KEY); } catch (e) {}
  }

  function hasExpiredNotice() {
    try { return global.localStorage.getItem(EXPIRED_NOTICE_KEY) === '1'; } catch (e) { return false; }
  }

  function setExpiredNotice(on) {
    try {
      if (on) global.localStorage.setItem(EXPIRED_NOTICE_KEY, '1');
      else global.localStorage.removeItem(EXPIRED_NOTICE_KEY);
    } catch (e) {}
  }

  /* ------------------------------------------------------------------ 상태 */

  var state = { active: false, type: null, exp: null, daysLeft: null, code: null, expiredNotice: false };
  var notifiedExpired = false;

  function lockedState(expiredNotice) {
    return { active: false, type: null, exp: null, daysLeft: null, code: null, expiredNotice: !!expiredNotice };
  }

  function fromVerify(v) {
    return v.ok
      ? { active: true, type: v.type, exp: v.exp || null, daysLeft: (v.type === 'trial' ? v.daysLeft : null), code: v.code, expiredNotice: false }
      : lockedState(false);
  }

  /** 저장된 이용권을 지금 시각 기준으로 다시 검사합니다. 만료됐으면 자동으로 잠급니다. */
  function getState() {
    var saved = readSaved();
    if (!saved) {
      state = lockedState(hasExpiredNotice());
      updateUI();
      return state;
    }
    var v = parseCode(saved.code);
    if (v.ok) {
      if (hasExpiredNotice()) setExpiredNotice(false);
      state = fromVerify(v);
      updateUI();
      return state;
    }
    removeSaved();
    if (v.reason === 'expired') {
      setExpiredNotice(true);
      state = lockedState(true);
      if (!notifiedExpired) { notifiedExpired = true; showToast(EXPIRED_MSG, true); }
    } else {
      state = lockedState(hasExpiredNotice());
    }
    updateUI();
    return state;
  }

  function isActive() { return !!getState().active; }

  /* ------------------------------------------------------------------ 글자 도우미 */

  function dayLabel(daysLeft) {
    if (daysLeft == null) return '';
    return daysLeft > 0 ? ('D-' + daysLeft + ' 남음') : '오늘까지';
  }

  function badgeLabel(st) {
    if (st.active) {
      if (st.type === 'master') return '이용권 적용됨 (마스터)';
      if (st.type === 'life') return '이용권 적용됨 (정식 평생)';
      if (st.type === 'trial') return '이용권 적용됨 (10일 체험 · ' + dayLabel(st.daysLeft) + ')' ;
      return '이용권 적용됨';
    }
    return '미리보기 모드 (이용권 입력)';
  }

  function badgeIco(st) { return st.active ? '✅' : '🔒'; }

  /* ------------------------------------------------------------------ 화면 (배지·모달) */

  var toastTimer = null;

  function showToast(msg, isErr) {
    var t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.toggle('err', !!isErr);
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, isErr ? 5200 : 3200);
  }

  function byId(id) { return document.getElementById(id); }

  function updateUI() {
    var st = state;

    var badge = byId('licenseBadgeBtn');
    if (badge) {
      var ico = byId('licenseBadgeIco');
      var lbl = byId('licenseBadgeLabel');
      if (ico) ico.textContent = badgeIco(st);
      if (lbl) lbl.textContent = badgeLabel(st);
      badge.classList.toggle('locked', !st.active);
      badge.classList.toggle('ok', !!st.active);
      badge.setAttribute('aria-label', '이용권 상태: ' + badgeLabel(st) + '. 눌러서 이용권 코드를 입력하거나 상태를 확인합니다.');
      badge.title = st.active ? '적용된 이용권을 확인하거나 다른 코드를 넣으려면 누르세요' : '이용권 코드를 입력하려면 누르세요 (화면 구경·샘플은 무료)';
    }

    // 모달 상태 상자
    var sIco = byId('licenseStatusIco');
    var sTitle = byId('licenseStatusTitle');
    var sDesc = byId('licenseStatusDesc');
    if (sTitle) {
      if (st.active) {
        if (sIco) sIco.textContent = '✅';
        if (st.type === 'master') {
          sTitle.textContent = '마스터 이용권이 적용돼 있어요';
          sDesc.textContent = '서진 님 전용 · 기간 제한 없이 계속 쓸 수 있어요.';
        } else if (st.type === 'life') {
          sTitle.textContent = '정식 평생 이용권이 적용돼 있어요';
          sDesc.textContent = '기간 제한 없이 계속 쓸 수 있어요.';
        } else {
          sTitle.textContent = '10일 체험 이용권이 적용돼 있어요';
          sDesc.textContent = '만료일 ' + st.exp + ' · ' + dayLabel(st.daysLeft) + ' — 만료되면 자동으로 미리보기 모드로 돌아가요.';
        }
      } else {
        if (sIco) sIco.textContent = '🔒';
        sTitle.textContent = '지금은 미리보기 모드예요';
        sDesc.textContent = '아직 이용권 코드가 입력되지 않았어요. 받은 코드를 아래 칸에 넣고 [적용]을 눌러 주세요.';
      }
    }
    var statusBox = byId('licenseStatus');
    if (statusBox) statusBox.classList.toggle('ok', !!st.active);

    var clearBtn = byId('btnClearLicense');
    if (clearBtn) clearBtn.hidden = !st.active;

    var expBox = byId('licenseExpiredNotice');
    if (expBox) expBox.hidden = !(st.expiredNotice && !st.active);
  }

  function showMsg(text, kind) {
    var el = byId('licenseMsg');
    if (!el) return;
    if (!text) { el.hidden = true; el.textContent = ''; el.className = 'test-result hidden'; return; }
    el.textContent = text;
    el.className = 'test-result ' + (kind === 'ok' ? 'ok' : kind === 'wait' ? 'wait' : 'bad');
    el.hidden = false;
  }

  function isOpen() {
    var m = byId('licenseModal');
    return !!m && !m.hidden;
  }

  function openModal(reasonText) {
    var modal = byId('licenseModal');
    if (!modal) return;
    getState();
    var reason = byId('licenseReason');
    var reasonTextEl = byId('licenseReasonText');
    if (reason && reasonTextEl) {
      if (reasonText) {
        reason.hidden = false;
        reasonTextEl.textContent = reasonText;
      } else {
        reason.hidden = true;
        reasonTextEl.textContent = '';
      }
    }
    showMsg('', 'bad');
    var input = byId('licenseInput');
    if (input) input.value = '';
    updateUI();
    modal.hidden = false;
    setTimeout(function () { try { if (input) input.focus(); } catch (e) {} }, 30);
  }

  function closeModal() {
    var modal = byId('licenseModal');
    if (modal) modal.hidden = true;
  }

  /** 코드 적용. 성공하면 저장하고 모달을 닫습니다. */
  function applyCode(inputValue) {
    var v = parseCode(inputValue);
    if (!v.ok) {
      if (v.reason === 'expired') {
        setExpiredNotice(true);
        state = lockedState(true);
      }
      updateUI();
      showMsg(v.message || MSG_INVALID, 'bad');
      return v;
    }
    saveCode(v.code);
    setExpiredNotice(false);
    notifiedExpired = false;
    state = fromVerify(v);
    updateUI();
    var okMsg;
    if (v.type === 'master') okMsg = '마스터 이용권이 적용됐어요. 기간 제한 없이 계속 쓸 수 있어요.';
    else if (v.type === 'life') okMsg = '정식 평생 이용권이 적용됐어요. 기간 제한 없이 계속 쓸 수 있어요.';
    else okMsg = '10일 체험 이용권이 적용됐어요. ' + v.exp + '까지 쓸 수 있어요 (' + dayLabel(v.daysLeft) + ').';
    showToast(okMsg);
    closeModal();
    return v;
  }

  /** 이용권 해제(로그아웃) — 이 브라우저에서 저장된 코드만 지웁니다. */
  function clearLicense() {
    removeSaved();
    setExpiredNotice(false);
    notifiedExpired = false;
    state = lockedState(false);
    updateUI();
    showMsg('이용권을 해제했어요. 다시 미리보기 모드가 됐어요.', 'wait');
    showToast('이용권을 해제했어요. 다시 미리보기 모드가 됐어요.');
  }

  /** 잠긴 기능을 실행하려 할 때 부르는 관문. 활성이면 true, 아니면 모달을 열고 false. */
  function requireLicense(featureLabel) {
    var st = getState();
    if (st.active) return true;
    openModal('🔒 이용권 코드가 필요해요: ' + (featureLabel || '이 기능'));
    return false;
  }

  /* ------------------------------------------------------------------ 초기화 */

  function init() {
    var badge = byId('licenseBadgeBtn');
    if (badge) badge.addEventListener('click', function () { openModal(''); });

    var close1 = byId('btnCloseLicense');
    var close2 = byId('btnCloseLicense2');
    if (close1) close1.addEventListener('click', closeModal);
    if (close2) close2.addEventListener('click', closeModal);

    var modal = byId('licenseModal');
    if (modal) modal.addEventListener('click', function (e) { if (e.target === modal) closeModal(); });

    var applyBtn = byId('btnApplyLicense');
    var input = byId('licenseInput');
    if (applyBtn) applyBtn.addEventListener('click', function () { applyCode(input ? input.value : ''); });
    if (input) {
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); applyCode(input.value); }
      });
      input.addEventListener('input', function () {
        var pos = input.selectionStart;
        var up = input.value.toUpperCase().replace(/[\u2010-\u2015\u2212]/g, '-');
        if (up !== input.value) {
          input.value = up;
          try { input.setSelectionRange(pos, pos); } catch (e) {}
        }
        showMsg('', 'bad');
      });
    }

    var clearBtn = byId('btnClearLicense');
    if (clearBtn) clearBtn.addEventListener('click', clearLicense);

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && isOpen()) closeModal();
    });

    getState();
  }

  var api = {
    normalize: normalize,
    verify: parseCode,
    getState: getState,
    isActive: isActive,
    require: requireLicense,
    open: openModal,
    close: closeModal,
    apply: applyCode,
    clear: clearLicense,
    EXPIRED_MSG: EXPIRED_MSG,
    TRIAL_DAYS: TRIAL_DAYS
  };

  global.StudioLicense = api;

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
