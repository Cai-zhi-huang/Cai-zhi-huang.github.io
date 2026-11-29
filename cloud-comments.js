/* 评论区 —— 基于 @tencent-ai/workbuddy-cloud-sdk（CDN IIFE）。
   表 public.comments: page / author / content / created_at。
   RLS: anon 可 INSERT（长度受限）、可 SELECT。所有用户内容用 textContent 渲染，杜绝 XSS。
   自动挂载到 .markdown-content 文章主体之后；兼容 Fuwari 的 Swup 无刷新切换。 */
(function () {
  'use strict';

  var CFG = window.CZH_CLOUD_CONFIG;
  if (!CFG || !CFG.endpoint || !CFG.publishableKey) return;

  // 优先本站（境内可达），境外 CDN 仅作备用
  var SDK_URLS = [
    '/cloud-sdk.global.js',
    'https://cdn.jsdelivr.net/npm/@tencent-ai/workbuddy-cloud-sdk@dev/lib/index.global.js',
    'https://unpkg.com/@tencent-ai/workbuddy-cloud-sdk@dev/lib/index.global.js'
  ];
  var cloud = null;
  var MAX_AUTHOR = 24, MAX_CONTENT = 500;

  function pageKey() { return location.pathname.replace(/\/+$/, '') || '/'; }

  function loadSdk(i) {
    if (i >= SDK_URLS.length) return;
    var s = document.createElement('script');
    s.src = SDK_URLS[i];
    s.onload = function () {
      if (window.WorkBuddyCloud && window.WorkBuddyCloud.createWorkBuddyCloud) {
        try { init(); } catch (e) {}
      } else { loadSdk(i + 1); }
    };
    s.onerror = function () { loadSdk(i + 1); };
    document.head.appendChild(s);
  }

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
      /* 浅色模式默认，深色模式（祖先 .dark）覆盖为亮字 */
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
      '.czh-comments input,.czh-comments textarea{width:100%;box-sizing:border-box;padding:10px 12px;' +
      'border-radius:9px;border:1px solid var(--cc-line);background:var(--cc-field);color:var(--cc-fg);' +
      'font-size:14px;font-family:inherit;outline:none}' +
      '.czh-comments input::placeholder,.czh-comments textarea::placeholder{color:var(--cc-sub);opacity:.85}' +
      '.czh-comments input:focus,.czh-comments textarea:focus{border-color:#60a5fa}' +
      '.czh-comments textarea{min-height:88px;resize:vertical}' +
      '.czh-comments .cc-row{display:flex;align-items:center;gap:12px;flex-wrap:wrap}' +
      '.czh-comments .cc-btn{padding:9px 20px;border:none;border-radius:9px;cursor:pointer;' +
      'background:linear-gradient(135deg,#3b82f6,#8b5cf6);color:#fff;font-size:14px;font-weight:600}' +
      '.czh-comments .cc-btn:disabled{opacity:.5;cursor:not-allowed}' +
      '.czh-comments .cc-msg{font-size:12px;color:var(--cc-sub);opacity:1}' +
      '.czh-comments .cc-empty{font-size:13px;color:var(--cc-sub);opacity:1;padding:6px 0}';
    document.head.appendChild(css);
  }

  function mount() {
    var host = document.querySelector('.markdown-content');
    if (!host) return; // 非文章页不挂载
    var key = pageKey();
    // 已挂载同一篇文章 → 跳过；不同文章 → 重建
    var old = document.getElementById('czh-comments-box');
    if (old && old.getAttribute('data-page') === key) return;
    if (old) old.parentNode.removeChild(old);
    ensureStyle();

    var box = el('div', 'czh-comments');
    box.id = 'czh-comments-box';
    box.setAttribute('data-page', key);
    box.appendChild(el('h3', '', '评论'));
    box.appendChild(el('div', 'cc-sub', '匿名留言 · 仅存昵称与内容，不收集个人信息'));

    var list = el('div', 'cc-list');
    box.appendChild(list);

    var form = el('form', 'cc-form');
    var input = el('input'); input.type = 'text'; input.placeholder = '昵称（最多 ' + MAX_AUTHOR + ' 字）';
    input.maxLength = MAX_AUTHOR; input.setAttribute('aria-label', '昵称');
    var ta = el('textarea'); ta.placeholder = '说点什么…（最多 ' + MAX_CONTENT + ' 字）';
    ta.maxLength = MAX_CONTENT; ta.setAttribute('aria-label', '评论内容');
    var row = el('div', 'cc-row');
    var btn = el('button', 'cc-btn', '发表评论'); btn.type = 'submit';
    var msg = el('span', 'cc-msg', '');
    row.appendChild(btn); row.appendChild(msg);
    form.appendChild(input); form.appendChild(ta); form.appendChild(row);
    box.appendChild(form);

    function render(rows) {
      if (!box.isConnected) return; // 页面已切换，丢弃过期结果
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
      try {
        cloud.database.from('comments').select('*').eq('page', key)
          .order('created_at', { ascending: true })
          .then(function (res) { render(res && res.data ? res.data : []); },
                function () { if (box.isConnected) list.appendChild(el('div','cc-empty','评论加载失败，请稍后刷新。')); });
      } catch (e) {}
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var author = input.value.trim(), content = ta.value.trim();
      if (!author) { msg.textContent = '请填写昵称'; return; }
      if (!content) { msg.textContent = '请填写评论内容'; return; }
      btn.disabled = true; msg.textContent = '发表中…';
      try {
        cloud.database.from('comments')
          .insert({ page: key, author: author.slice(0, MAX_AUTHOR), content: content.slice(0, MAX_CONTENT) })
          .then(function (res) {
            if (res && res.error) { msg.textContent = '发表失败，请重试'; btn.disabled = false; return; }
            if (!box.isConnected) return;
            input.value = ''; ta.value = ''; msg.textContent = '已发表';
            btn.disabled = false; load();
          }, function () { msg.textContent = '发表失败，请重试'; btn.disabled = false; });
      } catch (e) { msg.textContent = '发表失败'; btn.disabled = false; }
    });

    host.parentNode.insertBefore(box, host.nextSibling);
    load();
  }

  function init() {
    cloud = window.WorkBuddyCloud.createWorkBuddyCloud({
      endpoint: CFG.endpoint,
      oauthRelayBaseUrl: CFG.oauthRelayBaseUrl,
      publishableKey: CFG.publishableKey
    });
    mount();

    // Swup 无刷新切换：监听 DOM 事件 + swup 钩子，页面换完后重挂
    document.addEventListener('swup:page:view', mount);
    if (window.swup && window.swup.hooks && window.swup.hooks.on) {
      window.swup.hooks.on('page:view', mount);
    } else {
      // swup 尚未就绪时轮询一次
      var tries = 0;
      var t = setInterval(function () {
        tries++;
        if (window.swup && window.swup.hooks && window.swup.hooks.on) {
          window.swup.hooks.on('page:view', mount);
          clearInterval(t);
        }
        if (tries > 40) clearInterval(t);
      }, 250);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { loadSdk(0); });
  } else {
    loadSdk(0);
  }
})();
