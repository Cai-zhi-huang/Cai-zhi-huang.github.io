/*
 * 博客登录门禁：未登录时覆盖整页，登录后显示内容。
 * 同时在左上角「登录 / 注册」按钮旁加「返回首页」按钮。
 * 只在 /blog/ 路径下生效（由注入位置保证）。
 */
(function () {
  'use strict';
  if (window.__czhBlogGateLoaded) return;
  window.__czhBlogGateLoaded = true;

  var path = location.pathname || '';
  if (path.indexOf('/blog') !== 0) return;

  var homeHref = '/home/' + (location.search || '');
  var gateStyleId = 'czh-gate-style';
  var gateId = 'czh-blog-gate';
  var homeBtnId = 'czh-home-btn';

  function ensureStyle() {
    if (document.getElementById(gateStyleId)) return;
    var s = document.createElement('style');
    s.id = gateStyleId;
    s.textContent =
      '#czh-home-btn{position:fixed;z-index:60;top:14px;left:120px;' +
      'padding:8px 14px;border-radius:10px;border:1px solid rgba(127,127,127,.28);' +
      'background:var(--card-bg,rgba(127,127,127,.12));color:var(--page-fg,#e8eaf0);' +
      'font:600 13px/1.2 system-ui,-apple-system,"Microsoft YaHei",sans-serif;' +
      'text-decoration:none;cursor:pointer;backdrop-filter:blur(8px);box-shadow:0 2px 12px rgba(0,0,0,.18)}' +
      '#czh-home-btn:hover{border-color:#60a5fa}' +
      '.dark #czh-home-btn{color:#e8eaf0}' +
      '@media(max-width:520px){#czh-home-btn{left:auto;right:14px}}' +
      '#' + gateId + '{position:fixed;inset:0;z-index:80;display:flex;align-items:center;' +
      'justify-content:center;background:rgba(8,11,20,.94);backdrop-filter:blur(10px);padding:20px}' +
      '#' + gateId + '[hidden]{display:none}' +
      '.czh-gate-card{width:min(92vw,420px);padding:34px 28px;border-radius:20px;text-align:center;' +
      'background:linear-gradient(160deg,rgba(30,41,59,.9),rgba(15,23,42,.95));' +
      'border:1px solid rgba(96,165,250,.35);box-shadow:0 20px 70px rgba(0,0,0,.55);' +
      'font-family:system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif;color:#e8eaf0}' +
      '.czh-gate-card .gate-mark{font-size:34px;font-weight:800;letter-spacing:.08em;' +
      'background:linear-gradient(135deg,#60a5fa,#a78bfa);-webkit-background-clip:text;' +
      'background-clip:text;color:transparent;margin-bottom:16px}' +
      '.czh-gate-card h2{font-size:20px;margin:0 0 10px}' +
      '.czh-gate-card p{font-size:13px;line-height:1.8;color:#a9b6cc;margin:0 0 22px}' +
      '.czh-gate-card button{width:100%;padding:12px;border:none;border-radius:11px;cursor:pointer;' +
      'background:linear-gradient(135deg,#3b82f6,#8b5cf6);color:#fff;font:700 14px system-ui,' +
      '"Microsoft YaHei",sans-serif;margin-bottom:10px}' +
      '.czh-gate-card a.gate-home{display:block;width:100%;box-sizing:border-box;padding:12px;' +
      'border-radius:11px;border:1px solid rgba(148,163,184,.3);color:#cbd5e1;' +
      'font:600 14px system-ui,"Microsoft YaHei",sans-serif;text-decoration:none}';
    document.head.appendChild(s);
  }

  function ensureHomeBtn() {
    ensureStyle();
    if (!document.getElementById(homeBtnId)) {
      var b = document.createElement('a');
      b.id = homeBtnId;
      b.href = homeHref;
      b.textContent = '返回首页';
      document.body.appendChild(b);
    }
  }

  function ensureGate() {
    ensureStyle();
    if (document.getElementById(gateId)) return;
    var g = document.createElement('div');
    g.id = gateId;
    var card = document.createElement('div');
    card.className = 'czh-gate-card';
    var mark = document.createElement('div');
    mark.className = 'gate-mark';
    mark.textContent = 'CZH 小站';
    var h2 = document.createElement('h2');
    h2.textContent = '登录后阅读博客';
    var p = document.createElement('p');
    p.textContent = '这个博客需要登录才能访问。用手机号验证码登录，或直接返回首页。';
    var login = document.createElement('button');
    login.type = 'button';
    login.textContent = '登录 / 注册';
    login.addEventListener('click', function () {
      if (window.CZHAuth && window.CZHAuth.openLogin) window.CZHAuth.openLogin();
    });
    var home = document.createElement('a');
    home.className = 'gate-home';
    home.href = homeHref;
    home.textContent = '返回首页';
    card.appendChild(mark); card.appendChild(h2); card.appendChild(p);
    card.appendChild(login); card.appendChild(home);
    g.appendChild(card);
    document.body.appendChild(g);
  }

  function apply(s) {
    ensureHomeBtn();
    var signedIn = !!(s && s.signedIn);
    if (signedIn) {
      var g = document.getElementById(gateId);
      if (g) g.hidden = true;
    } else {
      ensureGate();
      document.getElementById(gateId).hidden = false;
    }
  }

  function start() {
    if (!window.CZHAuth) { setTimeout(start, 120); return; }
    window.CZHAuth.ready.then(function (s) {
      apply(s || window.CZHAuth.getState());
      window.CZHAuth.onAuthChange(function (next) { apply(next); });
    }).catch(function () { apply(window.CZHAuth.getState()); });

    // Swup 无刷新换页后，gate 会在 body 替换时丢失，需重建
    function rebuild() {
      var g = document.getElementById(gateId);
      if (!g) {
        ensureGate();
        apply(window.CZHAuth.getState());
      }
    }
    document.addEventListener('swup:page:view', rebuild);
    if (window.swup && window.swup.hooks && window.swup.hooks.on) {
      window.swup.hooks.on('page:view', rebuild);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
