/* ============================================================================
   미아북스 AI 책 편집기 v2 — js/aiClient.js
   ----------------------------------------------------------------------------
   AI 연결을 한 곳에 모아 둔 어댑터예요.

   1단계(지금)  : mode: 'byok'  — 사용자가 넣은 자기 API 키로 브라우저에서 직접 호출
                  (미아북스 서버 비용 0원, 키는 이 브라우저 localStorage에만 저장)
   2단계(나중)  : mode: 'proxy' — 운영자 서버(크레딧 차감)로 보내는 방식
                  setConfig({ mode:'proxy', proxyUrl:'https://.../api/ai' }) 만 바꾸면
                  화면 코드는 그대로 두고 갈아끼울 수 있어요.

   ※ 이 파일에는 어떤 실제 API 키도 들어 있지 않습니다.
   ========================================================================== */
(function (global) {
  'use strict';

  var STORE_KEY = 'miabooks_ai_v2';

  var PROVIDERS = {
    gemini: {
      id: 'gemini',
      label: 'Google Gemini (무료 키 발급 · 추천)',
      short: 'Gemini',
      keyHint: 'AIza...',
      consoleUrl: 'https://aistudio.google.com/api-keys',
      models: [
        { id: 'gemini-3.5-flash-lite', label: 'gemini-3.5-flash-lite · 무료 추천' },
        { id: 'gemini-3.8-flash', label: 'gemini-3.8-flash · 더 정교함 (무료)' }
      ]
    },
    openai: {
      id: 'openai',
      label: 'OpenAI (GPT · 결제 등록 필요)',
      short: 'OpenAI',
      keyHint: 'sk-...',
      consoleUrl: 'https://platform.openai.com/api-keys',
      models: [
        { id: 'gpt-6-luna', label: 'gpt-6-luna · 저렴하고 빠름 추천' },
        { id: 'gpt-6.1-terra', label: 'gpt-6.1-terra · 더 정교한 글쓰기' }
      ]
    },
    anthropic: {
      id: 'anthropic',
      label: 'Anthropic (Claude · 브라우저 직접 연결 제한)',
      short: 'Claude',
      keyHint: 'sk-ant-...',
      consoleUrl: 'https://console.anthropic.com/settings/keys',
      models: [
        { id: 'claude-sonnet-5-6', label: 'claude-sonnet-5-6 · 추천' },
        { id: 'claude-haiku-5-5', label: 'claude-haiku-5-5 · 가볍고 빠름' }
      ]
    }
  };

  var DEFAULTS = {
    mode: 'byok',
    provider: 'gemini',
    model: 'gemini-3.5-flash-lite',
    keys: { gemini: '', openai: '', anthropic: '' },
    proxyUrl: '',
    temperature: 0.7
  };

  /* ---------------------------------------------------------------- 상태 */

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function loadConfig() {
    var cfg = clone(DEFAULTS);
    try {
      var raw = global.localStorage.getItem(STORE_KEY);
      if (!raw) return cfg;
      var saved = JSON.parse(raw);
      if (!saved || typeof saved !== 'object') return cfg;
      if (saved.mode === 'proxy' || saved.mode === 'byok') cfg.mode = saved.mode;
      if (saved.provider && PROVIDERS[saved.provider]) cfg.provider = saved.provider;
      if (saved.model) cfg.model = String(saved.model);
      if (saved.keys && typeof saved.keys === 'object') {
        Object.keys(cfg.keys).forEach(function (p) {
          if (typeof saved.keys[p] === 'string') cfg.keys[p] = saved.keys[p];
        });
      }
      if (typeof saved.proxyUrl === 'string') cfg.proxyUrl = saved.proxyUrl;
      if (typeof saved.temperature === 'number') cfg.temperature = saved.temperature;
    } catch (e) { /* 저장소를 못 쓰는 브라우저면 기본값으로 */ }
    // 예전에 저장된 종료·폐기 모델 ID(gemini-2.5-flash, gpt-4o-mini, claude-sonnet-4-5 등)는
    // 지금 쓸 수 있는 모델 목록의 첫 모델(기본·추천)로 자동으로 옮깁니다.
    var list = (PROVIDERS[cfg.provider] || PROVIDERS.gemini).models;
    if (!list.some(function (m) { return m.id === cfg.model; })) {
      cfg.model = list[0].id;
    }
    return cfg;
  }

  var config = loadConfig();
  var callCount = 0;

  function persist() {
    try { global.localStorage.setItem(STORE_KEY, JSON.stringify(config)); } catch (e) {}
  }

  function getConfig() { return clone(config); }

  function setConfig(patch) {
    if (!patch) return;
    if (patch.mode === 'byok' || patch.mode === 'proxy') config.mode = patch.mode;
    if (patch.proxyUrl !== undefined) config.proxyUrl = String(patch.proxyUrl || '');
    if (patch.temperature !== undefined) config.temperature = Number(patch.temperature);
    persist();
  }

  function getProvider(id) { return PROVIDERS[id || config.provider] || PROVIDERS.gemini; }

  function setProvider(id) {
    if (!PROVIDERS[id]) return;
    config.provider = id;
    var models = PROVIDERS[id].models;
    var found = models.some(function (m) { return m.id === config.model; });
    if (!found) config.model = models[0].id;
    persist();
  }

  function setModel(id) {
    if (!id) return;
    config.model = String(id);
    persist();
  }

  function currentKey() {
    return (config.keys && config.keys[config.provider]) || '';
  }

  function saveKey(key) {
    var clean = String(key || '').trim();
    config.keys[config.provider] = clean;
    persist();
    return clean.length > 0;
  }

  function clearKey() {
    config.keys[config.provider] = '';
    persist();
  }

  function hasKey() {
    if (config.mode === 'proxy') return !!config.proxyUrl;
    return !!currentKey();
  }

  function maskKey(key) {
    var k = String(key || '');
    if (!k) return '';
    if (k.length <= 8) return '••••';
    return k.slice(0, 4) + '••••••' + k.slice(-4);
  }

  function getSummary() {
    return {
      mode: config.mode,
      provider: config.provider,
      providerLabel: getProvider().short,
      model: config.model,
      hasKey: hasKey(),
      maskedKey: maskKey(currentKey()),
      callCount: callCount
    };
  }

  /* -------------------------------------------------------------- 오류 */

  function AIError(kind, message, detail) {
    var err = new Error(message);
    err.name = 'AIError';
    err.kind = kind;
    err.detail = detail || '';
    return err;
  }

  var MESSAGES = {
    nokey: '먼저 오른쪽 위 [AI 연결 설정]에서 무료 AI 키를 넣어 주세요. 키를 연결하면 실제 AI가 바로 작동해요.',
    key: 'API 키가 올바르지 않은 것 같아요. 키를 다시 복사해 붙여 넣고 [연결 테스트]를 눌러 보세요.',
    quota: '무료 사용량을 다 썼거나 잠시 요청이 몰렸어요(429). 1~2분 뒤 다시 시도하고, 계속되면 구글 AI 스튜디오에서 사용량을 확인해 주세요.',
    model: '이 모델을 쓸 수 없다는 답이 왔어요. 모델을 gemini-3.8-flash처럼 다른 것으로 바꿔 보세요.',
    badrequest: 'AI가 이 요청을 거절했어요(400 잘못된 요청 · INVALID_ARGUMENT). 모델을 gemini-3.8-flash처럼 다른 것으로 바꾸거나, 잠시 뒤 다시 시도해 보세요.',
    network: 'AI 쪽으로 연결이 안 됐어요. 인터넷 연결을 확인하고, 계속되면 브라우저가 직접 연결을 막은 것일 수 있어요(CORS). Gemini로 다시 시도해 보세요.',
    safety: '이 내용은 AI가 답을 만들지 못했어요(안전 필터). 문장을 조금 바꾸거나 범위를 줄여서 다시 시도해 주세요.',
    long: '원고가 너무 길어 한 번에 보낼 수 없어요. 교정 범위를 [지금 커서가 있는 장]이나 [선택한 부분만]으로 줄여 주세요.',
    parse: 'AI가 답은 했지만 형식이 조금 어긋났어요. [다시 시도]를 누르면 다시 만들어요.',
    empty: 'AI가 빈 답을 보냈어요. 잠시 뒤 다시 시도해 주세요.',
    server: 'AI 서버가 잠시 불안정해요(500번대). 조금 뒤에 다시 시도해 주세요.',
    proxy: '2단계 서버 주소가 아직 설정되지 않았어요.',
    offline: '인터넷이 끊긴 것 같아요. 연결을 확인해 주세요.'
  };

  function friendlyMessage(err) {
    if (!err) return '알 수 없는 문제가 생겼어요.';
    var detail = err.detail ? String(err.detail) : '';
    if (err.name === 'AIError' && MESSAGES[err.kind]) {
      return MESSAGES[err.kind] + (detail ? ' (' + detail + ')' : '');
    }
    // 종류를 모르는 오류(unknown)라도 AI가 보내온 원문(detail)은 함께 보여 줍니다.
    var base = err.message || '알 수 없는 문제가 생겼어요.';
    if (detail && base.indexOf(detail) < 0) base += ' 상세: ' + detail;
    return base;
  }

  function extractApiMessage(bodyText) {
    try {
      var o = JSON.parse(bodyText);
      if (o && o.error && (o.error.message || o.error.status)) {
        var msg = String(o.error.message || '').slice(0, 200);
        var st = String(o.error.status || '');
        var full = (st && msg.indexOf(st) < 0) ? (st + ': ' + msg) : (msg || st);
        return full.slice(0, 240);
      }
      if (o && typeof o.message === 'string') return o.message.slice(0, 200);
      if (o && Array.isArray(o) && o[0] && o[0].error && o[0].error.message) {
        return String(o[0].error.message).slice(0, 200);
      }
    } catch (e) {}
    return String(bodyText || '').replace(/\s+/g, ' ').slice(0, 160);
  }

  function errorFromStatus(status, bodyText) {
    var detail = extractApiMessage(bodyText);
    var lower = (detail || '').toLowerCase();
    if (status === 401 || status === 403 ||
        lower.indexOf('api key not valid') >= 0 ||
        lower.indexOf('api_key_invalid') >= 0 ||
        lower.indexOf('invalid api key') >= 0 ||
        lower.indexOf('incorrect api key') >= 0 ||
        lower.indexOf('authentication') >= 0) {
      return AIError('key', MESSAGES.key, detail);
    }
    if (status === 429 || lower.indexOf('quota') >= 0 || lower.indexOf('rate limit') >= 0) {
      return AIError('quota', MESSAGES.quota, detail);
    }
    if (status === 404 || lower.indexOf('not found') >= 0 || (status === 400 && lower.indexOf('model') >= 0)) {
      return AIError('model', MESSAGES.model, detail);
    }
    if (status === 400 && (lower.indexOf('too long') >= 0 || lower.indexOf('token limit') >= 0 ||
        lower.indexOf('too many tokens') >= 0 || lower.indexOf('maximum context') >= 0 ||
        lower.indexOf('context length') >= 0 || lower.indexOf('exceeds the maximum') >= 0)) {
      return AIError('long', MESSAGES.long, detail);
    }
    // 400 INVALID_ARGUMENT — 지원하지 않는 파라미터·잘못된 요청. 원문(detail)을 함께 보여 줍니다.
    if (status === 400) {
      return AIError('badrequest', MESSAGES.badrequest, detail);
    }
    if (status >= 500) return AIError('server', MESSAGES.server, detail);
    return AIError('unknown', 'AI가 요청을 처리하지 못했어요. (' + status + ')', detail);
  }

  /* ------------------------------------------------------------ 요청 */

  function withTimeout(ms) {
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, ms);
    return {
      signal: ctrl.signal,
      done: function () { clearTimeout(timer); }
    };
  }

  async function postJson(url, headers, body, timeoutMs) {
    var t = withTimeout(timeoutMs || 60000);
    var res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: headers,
        body: JSON.stringify(body),
        signal: t.signal
      });
    } catch (e) {
      t.done();
      if (e && (e.name === 'AbortError')) {
        throw AIError('network', 'AI가 60초 안에 답하지 않았어요. 원고 범위를 줄여 다시 시도해 주세요.');
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw AIError('offline', MESSAGES.offline);
      }
      throw AIError('network', MESSAGES.network);
    }
    t.done();

    var text = '';
    try { text = await res.text(); } catch (e) { text = ''; }

    if (!res.ok) throw errorFromStatus(res.status, text);

    var data;
    try { data = text ? JSON.parse(text) : null; } catch (e) {
      throw AIError('parse', MESSAGES.parse, 'JSON 아님');
    }
    if (!data) throw AIError('empty', MESSAGES.empty);
    return data;
  }

  function isGeminiLegacy(model) {
    // gemini-2.5 이하 세대만 temperature·thinkingConfig.thinkingBudget를 받습니다.
    return /^gemini-(1|2)(\.|-)/.test(String(model || ''));
  }

  async function callGemini(req) {
    var model = config.model || 'gemini-3.5-flash-lite';
    var url = 'https://generativelanguage.googleapis.com/v1beta/models/' +
      encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(currentKey());

    var generationConfig = {
      maxOutputTokens: req.maxTokens || 4096
    };
    if (req.json) generationConfig.responseMimeType = 'application/json';
    if (isGeminiLegacy(model)) {
      generationConfig.temperature = typeof req.temperature === 'number' ? req.temperature : config.temperature;
      if (model.indexOf('gemini-2.5') === 0) {
        // 2.5 계열은 '생각' 기능이 켜져 있으면 느려지고 토큰을 잡아먹어서 꺼 둡니다.
        generationConfig.thinkingConfig = { thinkingBudget: 0 };
      }
    }
    // Gemini 3.x 이상은 temperature와 thinkingConfig.thinkingBudget을 보내면 400 INVALID_ARGUMENT가
    // 날 수 있어 아예 보내지 않습니다. (3.5 Flash-Lite 기본 thinking 단계 = MINIMAL, 3.8 Flash = MEDIUM)

    var body = {
      contents: [{ role: 'user', parts: [{ text: req.prompt }] }],
      generationConfig: generationConfig,
      safetySettings: []
    };
    if (req.system) body.systemInstruction = { parts: [{ text: req.system }] };

    var data = await postJson(url, { 'Content-Type': 'application/json' }, body, req.timeoutMs);

    if (data.promptFeedback && data.promptFeedback.blockReason) {
      throw AIError('safety', MESSAGES.safety, String(data.promptFeedback.blockReason));
    }
    var cand = (data.candidates || [])[0];
    if (!cand) throw AIError('empty', MESSAGES.empty);

    var parts = (cand.content && cand.content.parts) || [];
    var out = parts.map(function (p) { return p.text || ''; }).join('').trim();

    if (!out) {
      if (cand.finishReason === 'SAFETY') throw AIError('safety', MESSAGES.safety);
      throw AIError('empty', MESSAGES.empty, cand.finishReason || '');
    }
    if (cand.finishReason === 'MAX_TOKENS') {
      return { text: out, truncated: true };
    }
    return { text: out, truncated: false };
  }

  function isOpenAIReasoning(model) {
    // GPT-5·6 세대는 temperature·max_tokens를 400으로 거절하고 max_completion_tokens를 씁니다.
    return /^gpt-([5-9]|\d{2,})/.test(String(model || '')) || /^o\d/.test(String(model || ''));
  }

  async function callOpenAI(req) {
    var model = config.model || 'gpt-6-luna';
    var modern = isOpenAIReasoning(model);
    var body = {
      model: model,
      messages: []
    };
    if (modern) {
      body.max_completion_tokens = req.maxTokens || 4096;
      body.reasoning_effort = 'low';
    } else {
      body.temperature = typeof req.temperature === 'number' ? req.temperature : config.temperature;
      body.max_tokens = req.maxTokens || 4096;
    }
    if (req.system) body.messages.push({ role: 'system', content: req.system });
    body.messages.push({ role: 'user', content: req.prompt });
    if (req.json) body.response_format = { type: 'json_object' };

    var data = await postJson('https://api.openai.com/v1/chat/completions', {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + currentKey()
    }, body, req.timeoutMs);

    var choice = (data.choices || [])[0];
    var out = choice && choice.message && choice.message.content ? String(choice.message.content).trim() : '';
    if (!out) throw AIError('empty', MESSAGES.empty);
    return { text: out, truncated: choice.finish_reason === 'length' };
  }

  function isClaudeAdaptive(model) {
    // Claude 4.7 이후·5세대: API 2026-10-21에서 temperature가 400으로 거절되고, 적응형 사고가 기본입니다.
    var m = String(model || '');
    if (/^claude-(fable|mythos|opus-5|sonnet-5|haiku-5)/.test(m)) return true;
    return /^claude-(opus|sonnet)-(4-[7-9])/.test(m);
  }

  async function callAnthropic(req) {
    var model = config.model || 'claude-sonnet-5-6';
    var adaptive = isClaudeAdaptive(model);
    var body = {
      model: model,
      max_tokens: (req.maxTokens || 4096) + (adaptive ? 512 : 0),
      messages: [{ role: 'user', content: req.prompt }]
    };
    if (adaptive) {
      // 적응형 사고가 켜져 있으면 사고 토큰도 max_tokens를 나눠 쓰므로 effort를 낮춥니다.
      body.output_config = { effort: 'low' };
    } else {
      body.temperature = typeof req.temperature === 'number' ? req.temperature : config.temperature;
    }
    if (req.system) body.system = req.system;

    var data = await postJson('https://api.anthropic.com/v1/messages', {
      'Content-Type': 'application/json',
      'x-api-key': currentKey(),
      'anthropic-version': adaptive ? '2026-10-21' : '2023-06-01',
      // 브라우저에서 직접 부르려면 이 헤더가 필요하지만, 계정 설정에 따라 막히기도 합니다.
      'anthropic-dangerous-direct-browser-access': 'true'
    }, body, req.timeoutMs);

    var out = (data.content || [])
      .filter(function (c) { return c && c.type === 'text'; })
      .map(function (c) { return c.text; })
      .join('')
      .trim();
    if (!out) throw AIError('empty', MESSAGES.empty);
    return { text: out, truncated: data.stop_reason === 'max_tokens' };
  }

  /* 2단계 서버(프록시) — 화면은 그대로 두고 이 함수만 쓰입니다. */
  async function callProxy(req) {
    if (!config.proxyUrl) throw AIError('proxy', MESSAGES.proxy);
    var data = await postJson(config.proxyUrl, { 'Content-Type': 'application/json' }, {
      provider: config.provider,
      model: config.model,
      system: req.system || '',
      prompt: req.prompt,
      json: !!req.json,
      maxTokens: req.maxTokens || 4096
    }, req.timeoutMs);

    if (data && typeof data.text === 'string' && data.text.trim()) {
      return { text: data.text.trim(), truncated: !!data.truncated };
    }
    if (data && data.candidates) {
      var c = data.candidates[0];
      var t = ((c && c.content && c.content.parts) || []).map(function (p) { return p.text || ''; }).join('');
      if (t.trim()) return { text: t.trim(), truncated: false };
    }
    if (data && data.error) throw AIError('unknown', String(data.error.message || data.error));
    throw AIError('empty', MESSAGES.empty);
  }

  /**
   * AI에게 글을 부탁합니다.
   * @param {Object} req
   * @param {string} req.prompt   사용자 쪽 내용
   * @param {string} [req.system] 역할·규칙
   * @param {boolean} [req.json]  JSON으로만 답하게 할지
   * @param {number} [req.maxTokens]
   * @param {number} [req.temperature]
   * @returns {Promise<{text:string, truncated:boolean}>}
   */
  async function generate(req) {
    req = req || {};
    if (!req.prompt || !String(req.prompt).trim()) {
      throw AIError('empty', '보낼 내용이 없어요.');
    }
    if (config.mode === 'byok' && !currentKey()) throw AIError('nokey', MESSAGES.nokey);
    if (config.mode === 'proxy' && !config.proxyUrl) throw AIError('proxy', MESSAGES.proxy);

    callCount += 1;
    try {
      if (config.mode === 'proxy') return await callProxy(req);
      if (config.provider === 'gemini') return await callGemini(req);
      if (config.provider === 'openai') return await callOpenAI(req);
      if (config.provider === 'anthropic') return await callAnthropic(req);
      throw AIError('unknown', '지원하지 않는 AI 서비스예요.');
    } catch (e) {
      if (e && e.name === 'AIError') throw e;
      throw AIError('unknown', (e && e.message) || '알 수 없는 문제가 생겼어요.');
    }
  }

  /** 연결 테스트: 아주 짧은 질문을 보내 키·모델이 살아 있는지 확인합니다. */
  async function testConnection() {
    var started = Date.now();
    var res = await generate({
      system: '당신은 연결 확인용 도우미입니다. 인사는 짧게 한 단어로만 하세요.',
      prompt: '연결 확인. "연결됨"이라고만 답하세요.',
      // Gemini 3.8 Flash·Claude 5세대·GPT-6는 '생각' 토큰도 출력 한도에 들어가므로
      // 한 단어 답이어도 여유를 둡니다.
      maxTokens: 1024,
      temperature: 0
    });
    return {
      ok: true,
      ms: Date.now() - started,
      provider: getProvider().short,
      model: config.model,
      text: res.text
    };
  }

  /* ------------------------------------------------------------ 공개 */

  global.AIClient = {
    PROVIDERS: PROVIDERS,
    DEFAULTS: DEFAULTS,
    MESSAGES: MESSAGES,
    getConfig: getConfig,
    setConfig: setConfig,
    getProvider: getProvider,
    setProvider: setProvider,
    setModel: setModel,
    saveKey: saveKey,
    clearKey: clearKey,
    hasKey: hasKey,
    currentKey: currentKey,
    maskKey: maskKey,
    getSummary: getSummary,
    getCallCount: function () { return callCount; },
    generate: generate,
    testConnection: testConnection,
    friendlyMessage: friendlyMessage,
    AIError: AIError
  };
})(window);
