/* CZH 小站 · 用户登录/注册（手机号验证码，WorkBuddy Cloud Auth）
 * 暴露 window.CZHAuth：cloud / ready / getSession / getNickname / onAuthChange /
 *                      openLogin / signOut / refresh
 * 会话昵称存 public.profiles（user_id = auth.uid()）；未设置时用脱敏手机号。
 * 左上角提供登录入口按钮，登录后可发表评论、进入个人中心 /me/。
 * 所有用户可见文本用 textContent，杜绝 XSS。
 */
(function () {
  'use strict';
  if (window.__czhAuthBooted) return;
  window.__czhAuthBooted = true;

  var CFG = window.CZH_CLOUD_CONFIG;
  var SDK_URLS = [
    '/cloud-sdk.global.js',
    'https://cdn.jsdelivr.net/npm/@tencent-ai/workbuddy-cloud-sdk@dev/lib/index.global.js',
    'https://unpkg.com/@tencent-ai/workbuddy-cloud-sdk@dev/lib/index.global.js'
  ];
  var cloud = null;
  var listeners = [];
  var state = { user: null, uid: '', nickname: '' };
  var sdkPromise = null;
  var MAX_NICK = 24;

  // ---------- SDK 加载（全局单例，评论/个人中心复用） ----------
  function loadSdk() {
    if (sdkPromise) return sdkPromise;
    sdkPromise = new Promise(function (resolve, reject) {
      if (window.WorkBuddyCloud && window.WorkBuddyCloud.createWorkBuddyCloud) { resolve(); return; }
      function next(i) {
        if (i >= SDK_URLS.length) { reject(new Error('SDK 加载失败')); return; }
        var s = document.createElement('script');
        s.src = SDK_URLS[i];
        s.onload = function () {
          if (window.WorkBuddyCloud && window.WorkBuddyCloud.createWorkBuddyCloud) resolve();
          else next(i + 1);
        };
        s.onerror = function () { next(i + 1); };
        document.head.appendChild(s);
      }
      next(0);
    });
    return sdkPromise;
  }

  // ---------- 工具 ----------
  function uidOf(user) {
    if (!user) return '';
    return String(user.id || user.uid || user.sub || '');
  }
  function maskPhone(p) {
    if (typeof p === 'string' && p.length === 11) return p.slice(0, 3) + '****' + p.slice(7);
    return p || '用户';
  }
  function emit() {
    listeners.forEach(function (cb) { try { cb(getState()); } catch (e) {} });
  }
  function getState() {
    return {
      signedIn: !!state.user,
      user: state.user,
      uid: state.uid,
      nickname: state.nickname,
      phone: state.user ? (state.user.phoneNumber || state.user.phone || '') : ''
    };
  }

  // ---------- 昵称资料 ----------
  async function ensureProfile(user, phoneFallback) {
    var uid = uidOf(user);
    if (!uid || !cloud) return maskPhone(phoneFallback);
    try {
      var res = await cloud.database.from('profiles').select('*').eq('user_id', uid);
      var row = res && res.data && res.data[0];
      if (row && row.nickname) return row.nickname;
      var nick = maskPhone(phoneFallback);
      if (!row) {
        await cloud.database.from('profiles').insert({
          user_id: uid, nickname: nick, phone: phoneFallback || ''
        });
      }
      return nick;
    } catch (e) {
      return maskPhone(phoneFallback);
    }
  }

  async function setNickname(nick) {
    var uid = state.uid;
    if (!uid) return { error: new Error('未登录') };
    var clean = String(nick || '').trim().slice(0, MAX_NICK);
    if (!clean) return { error: new Error('昵称不能为空') };
    try {
      var res = await cloud.database.from('profiles')
        .update({ nickname: clean }).eq('user_id', uid);
      if (res && res.error) return { error: res.error };
      state.nickname = clean;
      emit();
      return { data: clean };
    } catch (e) {
      return { error: e };
    }
  }

  // ---------- 会话 ----------
  async function applySession(session, fallbackPhone) {
    var user = session && (session.user || session) ? (session.user || session) : null;
    state.user = user;
    state.uid = uidOf(user);
    if (user) {
      state.nickname = await ensureProfile(user, fallbackPhone || user.phoneNumber || user.phone);
    } else {
      state.nickname = '';
    }
    emit();
    return getState();
  }

  async function getSession() {
    if (!cloud) return null;
    try {
      var r = await cloud.auth.getSession();
      var s = r && r.data ? (r.data.session || r.data) : null;
      if (s && (s.user || s.id)) return s;
    } catch (e) {}
    return null;
  }

  async function signOut() {
    if (!cloud) return;
    try { await cloud.auth.signOut(); } catch (e) {}
    state.user = null; state.uid = ''; state.nickname = '';
    emit();
  }

  // ---------- 登录弹窗 UI ----------
  function ensureStyle() {
    if (document.getElementById('czh-auth-style')) return;
    var css = document.createElement('style');
    css.id = 'czh-auth-style';
    css.textContent =
      '.czh-auth-trigger{position:fixed;z-index:60;top:14px;left:14px;' +
      'padding:8px 14px;border-radius:10px;border:1px solid rgba(127,127,127,.28);' +
      'background:var(--card-bg,rgba(127,127,127,.12));color:var(--page-fg,#e8eaf0);' +
      'font:600 13px/1.2 system-ui,-apple-system,"Microsoft YaHei",sans-serif;' +
      'cursor:pointer;backdrop-filter:blur(8px);box-shadow:0 2px 12px rgba(0,0,0,.18)}' +
      '.czh-auth-trigger:hover{border-color:#60a5fa}' +
      '.dark .czh-auth-trigger{color:#e8eaf0}' +
      '#czh-auth-mask{position:fixed;inset:0;z-index:100;display:flex;align-items:center;' +
      'justify-content:center;background:rgba(0,0,0,.55);backdrop-filter:blur(4px)}' +
      '#czh-auth-mask[hidden]{display:none}' +
      '.czh-auth-card{width:min(92vw,380px);padding:26px;border-radius:18px;' +
      'background:var(--card-bg,#1c1f2a);color:var(--page-fg,#e8eaf0);' +
      'border:1px solid rgba(127,127,127,.25);box-shadow:0 18px 60px rgba(0,0,0,.45);' +
      'font-family:system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif}' +
      '.czh-auth-card h3{margin:0 0 6px;font-size:19px;font-weight:700}' +
      '.czh-auth-card .ca-sub{margin:0 0 18px;font-size:12px;opacity:.7;line-height:1.6}' +
      '.czh-auth-card input{width:100%;box-sizing:border-box;margin-bottom:12px;padding:11px 13px;' +
      'border-radius:10px;border:1px solid rgba(127,127,127,.3);background:rgba(127,127,127,.08);' +
      'color:inherit;font-size:14px;font-family:inherit;outline:none}' +
      '.czh-auth-card input:focus{border-color:#60a5fa}' +
      '.czh-auth-card input::placeholder{opacity:.6}' +
      '.czh-auth-card button{width:100%;padding:11px;border:none;border-radius:10px;cursor:pointer;' +
      'background:linear-gradient(135deg,#3b82f6,#8b5cf6);color:#fff;font:600 14px system-ui,' +
      '"Microsoft YaHei",sans-serif;margin-bottom:10px}' +
      '.czh-auth-card button:disabled{opacity:.5;cursor:not-allowed}' +
      '.czh-auth-card .ca-code-row{display:flex;gap:8px}' +
      '.czh-auth-card .ca-code-row input{flex:1}' +
      '.czh-auth-card .ca-code-row button{width:auto;white-space:nowrap;margin:0 0 12px;' +
      'background:rgba(127,127,127,.18);color:inherit}' +
      '.czh-auth-card .ca-close{width:auto;background:transparent;color:inherit;opacity:.6;' +
      'border:1px solid rgba(127,127,127,.3);margin:0}' +
      '.czh-auth-card .ca-msg{font-size:12px;min-height:18px;margin:2px 0 8px;color:#f87171}' +
      '.czh-auth-card .ca-msg.ok{color:#4ade80}';
    document.head.appendChild(css);
  }

  function buildDialog() {
    var mask = document.getElementById('czh-auth-mask');
    if (mask) return mask;
    ensureStyle();
    mask = document.createElement('div');
    mask.id = 'czh-auth-mask';
    mask.hidden = true;

    var card = document.createElement('div');
    card.className = 'czh-auth-card';
    var h = document.createElement('h3'); h.textContent = '登录 / 注册';
    var sub = document.createElement('p'); sub.className = 'ca-sub';
    sub.textContent = '手机号验证码登录，新号码自动注册。登录后即可发表评论。';
    card.appendChild(h); card.appendChild(sub);

    var phone = document.createElement('input');
    phone.type = 'tel'; phone.placeholder = '手机号（11 位）'; phone.maxLength = 11;
    phone.setAttribute('inputmode', 'numeric'); phone.setAttribute('aria-label', '手机号');
    card.appendChild(phone);

    var codeRow = document.createElement('div'); codeRow.className = 'ca-code-row';
    var code = document.createElement('input');
    code.type = 'text'; code.placeholder = '验证码'; code.maxLength = 6;
    code.setAttribute('inputmode', 'numeric'); code.setAttribute('aria-label', '验证码');
    var getCode = document.createElement('button'); getCode.type = 'button';
    getCode.textContent = '获取验证码'; codeRow.appendChild(code); codeRow.appendChild(getCode);
    card.appendChild(codeRow);

    var msg = document.createElement('div'); msg.className = 'ca-msg';
    card.appendChild(msg);

    var submit = document.createElement('button'); submit.type = 'button';
    submit.textContent = '登录 / 注册'; card.appendChild(submit);

    var close = document.createElement('button'); close.type = 'button';
    close.className = 'ca-close'; close.textContent = '关闭'; card.appendChild(close);

    mask.appendChild(card);
    document.body.appendChild(mask);

    var pending = null; // { phone, verificationId, isExistingUser }
    var counting = 0;

    function say(text, ok) {
      msg.textContent = text || '';
      msg.className = 'ca-msg' + (ok ? ' ok' : '');
    }

    close.addEventListener('click', function () { mask.hidden = true; });
    mask.addEventListener('click', function (e) { if (e.target === mask) mask.hidden = true; });

    getCode.addEventListener('click', async function () {
      var p = phone.value.trim();
      if (!/^1\d{10}$/.test(p)) { say('请输入正确的 11 位手机号'); return; }
      if (counting > 0) return;
      getCode.disabled = true; say('正在发送验证码…');
      try {
        var sent = await cloud.auth.sendOtp({ phone: p });
        if (sent && sent.error) { say(sent.error.message || '验证码发送失败'); getCode.disabled = false; return; }
        var d = sent && sent.data ? sent.data : {};
        pending = { phone: p, verificationId: d.verificationId, isExistingUser: d.isExistingUser };
        say('验证码已发送，请查收短信', true);
        counting = 60;
        var timer = setInterval(function () {
          counting--;
          if (counting <= 0) { clearInterval(timer); getCode.textContent = '重新获取'; getCode.disabled = false; }
          else { getCode.textContent = counting + 's 后重发'; }
        }, 1000);
        getCode.textContent = counting + 's 后重发';
      } catch (e) {
        say('验证码发送失败：' + (e && e.message ? e.message : '请稍后重试'));
        getCode.disabled = false;
      }
    });

    submit.addEventListener('click', async function () {
      var token = code.value.trim();
      if (!pending) { say('请先获取验证码'); return; }
      if (phone.value.trim() !== pending.phone) { say('手机号已修改，请重新获取验证码'); return; }
      if (!token) { say('请输入验证码'); return; }
      submit.disabled = true; say('正在登录…');
      try {
        var done = await cloud.auth.verifyOtp({
          phone: pending.phone,
          verificationId: pending.verificationId,
          isExistingUser: pending.isExistingUser,
          token: token
        });
        if (done && done.error) { say(done.error.message || '登录失败，请检查验证码'); submit.disabled = false; return; }
        var dd = done && done.data ? done.data : {};
        var session = dd.session || dd;
        pending = null;
        await applySession(session, phone.value.trim());
        mask.hidden = true;
        say('登录成功', true);
      } catch (e) {
        say('登录失败：' + (e && e.message ? e.message : '请重试'));
      }
      submit.disabled = false;
    });

    return mask;
  }

  function openLogin() {
    if (!cloud) return;
    buildDialog().hidden = false;
  }

  var triggerPainter = null;
  function ensureTrigger() {
    var btn = document.getElementById('czh-auth-trigger');
    if (!btn) {
      ensureStyle();
      btn = document.createElement('button');
      btn.id = 'czh-auth-trigger'; btn.className = 'czh-auth-trigger';
      btn.type = 'button';
      document.body.appendChild(btn);
    }
    if (!triggerPainter) {
      triggerPainter = function (s) {
        if (!btn.isConnected) { ensureTrigger(); btn = document.getElementById('czh-auth-trigger'); }
        btn.textContent = s.signedIn ? (s.nickname || '我的账户') : '登录 / 注册';
        btn.onclick = s.signedIn
          ? function () { location.href = '/me/' + (location.search || ''); }
          : openLogin;
      };
      listeners.push(triggerPainter);
    }
    triggerPainter(getState());
  }
  // Swup 无刷新换页会替换 body：重建入口按钮与弹窗
  document.addEventListener('swup:page:view', function () { ensureTrigger(); buildDialog(); });
  if (window.swup && window.swup.hooks && window.swup.hooks.on) {
    window.swup.hooks.on('page:view', function () { ensureTrigger(); buildDialog(); });
  }

  // ---------- 启动 ----------
  var ready = (async function () {
    if (!CFG || !CFG.endpoint || !CFG.publishableKey) return getState();
    await loadSdk();
    cloud = window.WorkBuddyCloud.createWorkBuddyCloud({
      endpoint: CFG.endpoint,
      oauthRelayBaseUrl: CFG.oauthRelayBaseUrl,
      publishableKey: CFG.publishableKey
    });
    window.CZHCloud = cloud;
    var session = await getSession();
    await applySession(session);
    ensureTrigger();
    if (cloud.auth.onAuthStateChange) {
      try {
        cloud.auth.onAuthStateChange(function () {
          getSession().then(function (s) { applySession(s); });
        });
      } catch (e) {}
    }
    return getState();
  })();

  window.CZHAuth = {
    cloud: function () { return cloud; },
    ready: ready,
    getState: getState,
    getSession: getSession,
    getNickname: function () { return state.nickname; },
    onAuthChange: function (cb) { listeners.push(cb); if (state.user) cb(getState()); },
    openLogin: openLogin,
    signOut: signOut,
    setNickname: setNickname,
    refresh: async function () { var s = await getSession(); return applySession(s); }
  };
})();
