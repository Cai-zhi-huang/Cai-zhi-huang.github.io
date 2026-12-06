/* 评论区 —— 依赖 cloud-auth.js 的统一 SDK 会话（手机号验证码登录）。
   仅登录用户可发表；作者自动取会话昵称，user_id = 当前 uid（RLS 校验）。
   表 public.comments: page / author / content / user_id / created_at。
   所有用户内容用 textContent 渲染，杜绝 XSS。兼容 Fuwari 的 Swup 无刷新切换。 */
(function () {
  'use strict';

  var MAX_CONTENT = 500;
  var cloud = null;
  var mountedPage = null;

  function pageKey() { return location.pathname.replace(/\/+$/, '') || '/'; }
  function auth() { return window.CZHAuth; }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text; // 永不 innerHTML 用户内容
    return n;
  }
  function timeStr(ts) {
    try {
      var d = new Date(ts);
      return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' +
             String(d.getDate()).padStart(2,'0') + ' ' + String(d.getHours()).padStart(2,'0') + ':' +
             String(d.getMinutes()).padStart(2,'0');
    } catch (e) { return ''; }
  }

  function ensureStyle() {
    if (document.getElementById('czh-comments-style')) return;
    var css = document.createElement('style');
    css.id = 'czh-comments-style';
    css.textContent =
      '.czh-comments{--cc-fg:#1f2937;--cc-sub:#6b7280;--cc-line:rgba(0,0,0,.16);--cc-field:rgba(0,0,0,.04);--cc-item:rgba(0,0,0,.045);' +
      'margin:38px 0 8px;padding:24px;border-radius:16px;' +
      'background:rgba(127,127,127,.06);border:1px solid var(--cc-line);' +
      'font-family:system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif;color:var(--cc-fg)}' +
      '.dark .czh-comments{--cc-fg:#e8eaf0;--cc-sub:#9aa3b2;--cc-line:rgba(255,255,255,.18);--cc-field:rgba(255,255,255,.06);--cc-item:rgba(255,255,255,.07)}' +
      '.czh-comments h3{font-size:17px;margin:0 0 4px;font-weight:700;color:var(--cc-fg)}' +
      '.czh-comments .cc-sub{font-size:12px;color:var(--cc-sub);margin-bottom:18px;opacity:1}' +
      '.czh-comments .cc-list{display:flex;flex-direction:column;gap:14px;margin-bottom:20px}' +
      '.czh-comments .cc-item{padding:12px 14px;border-radius:10px;background:var(--cc-item)}' +
      '.czh-comments .cc-meta{font-size:12px;color:var(--cc-sub);margin-bottom:5px;display:flex;gap:10px;opacity:1}' +
      '.czh-comments .cc-author{font-weight:700;color:var(--cc-fg)}' +
      '.czh-comments .cc-body{font-size:14px;line-height:1.7;white-space:pre-wrap;word-break:break-word;color:var(--cc-fg)}' +
      '.czh-comments .cc-form{display:flex;flex-direction:column;gap:10px}' +
      '.czh-comments textarea{width:100%;box-sizing:border-box;padding:10px 12px;border-radius:9px;' +
      'border:1px solid var(--cc-line);background:var(--cc-field);color:var(--cc-fg);' +
      'font-size:14px;font-family:inherit;outline:none;min-height:88px;resize:vertical}' +
      '.czh-comments textarea::placeholder{color:var(--cc-sub);opacity:.85}' +
      '.czh-comments textarea:focus{border-color:#60a5fa}' +
      '.czh-comments .cc-row{display:flex;align-items:center;gap:12px;flex-wrap:wrap}' +
      '.czh-comments .cc-btn{padding:9px 20px;border:none;border-radius:9px;cursor:pointer;' +
      'background:linear-gradient(135deg,#3b82f6,#8b5cf6);color:#fff;font-size:14px;font-weight:600}' +
      '.czh-comments .cc-btn:disabled{opacity:.5;cursor:not-allowed}' +
      '.czh-comments .cc-msg{font-size:12px;color:var(--cc-sub);opacity:1}' +
      '.czh-comments .cc-empty{font-size:13px;color:var(--cc-sub);opacity:1;padding:6px 0}' +
      '.czh-comments .cc-as{font-size:12px;color:var(--cc-sub);opacity:1}' +
      '.czh-comments .cc-login{padding:10px 16px;border:none;border-radius:9px;cursor:pointer;' +
      'background:rgba(96,165,250,.16);color:#60a5fa;font-size:14px;font-weight:600}';
    document.head.appendChild(css);
  }

  function mount() {
    // 首页用 #czh-comments-host 指定挂载点；博客文章页沿用 .markdown-content
    var host = document.getElementById('czh-comments-host') || document.querySelector('.markdown-content');
    if (!host) { mountedPage = null; return; }
    var key = pageKey();
    if (mountedPage === key && document.getElementById('czh-comments-box')) return;
    mountedPage = key;
    var old = document.getElementById('czh-comments-box');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    ensureStyle();

    var box = el('div', 'czh-comments');
    box.id = 'czh-comments-box';
    box.setAttribute('data-page', key);
    box.appendChild(el('h3', '', '评论'));
    var sub = el('div', 'cc-sub', '登录后可留言 · 手机号验证码登录，不公开手机号');
    box.appendChild(sub);

    var list = el('div', 'cc-list');
    box.appendChild(list);

    // 登录提示区（未登录显示）
    var loginArea = el('div', 'cc-form');
    var loginBtn = el('button', 'cc-login', '登录后发表评论');
    loginBtn.type = 'button';
    loginBtn.addEventListener('click', function () { auth() && auth().openLogin(); });
    loginArea.appendChild(loginBtn);
    box.appendChild(loginArea);

    // 发表区（已登录显示）
    var form = el('form', 'cc-form');
    form.style.display = 'none';
    var asLine = el('div', 'cc-as', '');
    var ta = el('textarea'); ta.placeholder = '说点什么…（最多 ' + MAX_CONTENT + ' 字）';
    ta.maxLength = MAX_CONTENT; ta.setAttribute('aria-label', '评论内容');
    var row = el('div', 'cc-row');
    var btn = el('button', 'cc-btn', '发表评论'); btn.type = 'submit';
    var msg = el('span', 'cc-msg', '');
    row.appendChild(btn); row.appendChild(msg);
    form.appendChild(asLine); form.appendChild(ta); form.appendChild(row);
    box.appendChild(form);

    function syncAuth(s) {
      if (!box.isConnected) return;
      var signed = !!(s && s.signedIn);
      loginArea.style.display = signed ? 'none' : '';
      form.style.display = signed ? '' : 'none';
      if (signed) asLine.textContent = '以 ' + (s.nickname || '用户') + ' 的身份发表';
    }

    function render(rows) {
      if (!box.isConnected) return;
      list.textContent = '';
      if (!rows || !rows.length) {
        list.appendChild(el('div', 'cc-empty', '还没有评论，来抢沙发吧。'));
        return;
      }
      rows.slice().sort(function (a, b) {
        return new Date(a.created_at) - new Date(b.created_at);
      }).forEach(function (r) {
        var item = el('div', 'cc-item');
        var meta = el('div', 'cc-meta');
        meta.appendChild(el('span', 'cc-author', r.author));
        meta.appendChild(el('span', '', timeStr(r.created_at)));
        item.appendChild(meta);
        item.appendChild(el('div', 'cc-body', r.content));
        list.appendChild(item);
      });
    }

    function load() {
      if (!cloud) return;
      try {
        cloud.database.from('comments').select('*').eq('page', key)
          .order('created_at', { ascending: true })
          .then(function (res) { render(res && res.data ? res.data : []); },
                function () { if (box.isConnected) list.appendChild(el('div','cc-empty','评论加载失败，请稍后刷新。')); });
      } catch (e) {}
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var s = auth() && auth().getState();
      if (!s || !s.signedIn) { loginArea.style.display = ''; form.style.display = 'none'; return; }
      var content = ta.value.trim();
      if (!content) { msg.textContent = '请填写评论内容'; return; }
      btn.disabled = true; msg.textContent = '发表中…';
      try {
        cloud.database.from('comments').insert({
          page: key,
          author: (s.nickname || '用户').slice(0, 24),
          content: content.slice(0, MAX_CONTENT),
          user_id: s.uid
        }).then(function (res) {
          if (res && res.error) { msg.textContent = '发表失败，请重试'; btn.disabled = false; return; }
          if (!box.isConnected) return;
          ta.value = ''; msg.textContent = '已发表'; btn.disabled = false; load();
        }, function () { msg.textContent = '发表失败，请重试'; btn.disabled = false; });
      } catch (e) { msg.textContent = '发表失败'; btn.disabled = false; }
    });

    if (host.id === 'czh-comments-host') { host.appendChild(box); }
    else { host.parentNode.insertBefore(box, host.nextSibling); }
    load();
    if (auth()) {
      auth().onAuthChange(syncAuth);
      syncAuth(auth().getState());
    }

    // 登录成功后 reload 一次，确保新评论可见（onAuthChange 在 openLogin 登录里已触发 syncAuth）
  }

  function start() {
    var a = auth();
    if (!a) { setTimeout(start, 200); return; }
    a.ready.then(function () {
      cloud = a.cloud();
      mount();
      document.addEventListener('swup:page:view', mount);
      if (window.swup && window.swup.hooks && window.swup.hooks.on) {
        window.swup.hooks.on('page:view', mount);
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
