/*
 * 博客页左上角「返回首页」按钮。
 * 注意：阅读博客不需要登录，只有创建个人博客和发表评论需要登录。
 * 只在 /blog/ 路径下生效（由注入位置保证）。
 */
(function () {
  'use strict';
  if (window.__czhHomeBtnLoaded) return;
  window.__czhHomeBtnLoaded = true;

  var homeHref = '/home/' + (location.search || '');
  var styleId = 'czh-home-btn-style';
  var btnId = 'czh-home-btn';

  function ensureStyle() {
    if (document.getElementById(styleId)) return;
    var s = document.createElement('style');
    s.id = styleId;
    s.textContent =
      '#' + btnId + '{position:fixed;z-index:60;top:14px;left:120px;' +
      'padding:8px 14px;border-radius:10px;border:1px solid rgba(127,127,127,.28);' +
      'background:var(--card-bg,rgba(127,127,127,.12));color:var(--page-fg,#e8eaf0);' +
      'font:600 13px/1.2 system-ui,-apple-system,"Microsoft YaHei",sans-serif;' +
      'text-decoration:none;cursor:pointer;backdrop-filter:blur(8px);box-shadow:0 2px 12px rgba(0,0,0,.18)}' +
      '#' + btnId + ':hover{border-color:#60a5fa}' +
      '.dark #' + btnId + '{color:#e8eaf0}' +
      '@media(max-width:520px){#' + btnId + '{left:auto;right:14px}}';
    document.head.appendChild(s);
  }

  function ensureBtn() {
    ensureStyle();
    if (!document.getElementById(btnId)) {
      var b = document.createElement('a');
      b.id = btnId;
      b.href = homeHref;
      b.textContent = '返回首页';
      document.body.appendChild(b);
    }
  }

  // WorkBuddy 应用内跳转必须透传 sharecode，否则返回 403「链接不完整」
  function attachPickLinks() {
    var m = location.search.match(/[?&](sharecode=[^&#]+)/);
    var suffix = m ? ('?' + m[1]) : '';
    var links = document.querySelectorAll('a[href="/pick/"], a[href="/pick"]');
    for (var i = 0; i < links.length; i++) {
      if (suffix && links[i].getAttribute('href').indexOf('sharecode=') === -1) {
        links[i].setAttribute('href', '/pick/' + suffix);
      }
    }
  }

  function start() {
    ensureBtn();
    attachPickLinks();
    // Swup 无刷新换页会替换 body，按钮与链接丢失后重建
    function rebuild() { ensureBtn(); attachPickLinks(); }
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
