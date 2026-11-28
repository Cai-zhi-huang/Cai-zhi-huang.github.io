/* 匿名访问 / 下载统计 —— 基于 @tencent-ai/workbuddy-cloud-sdk（CDN IIFE 形态）。
   数据表 site_events 只允许 anon 写入 kind∈{view,download}、target<=64；
   读取仅取 count，不暴露明细。任何失败都静默降级，绝不影响页面本身。 */
(function () {
  'use strict';

  var CFG = window.CZH_CLOUD_CONFIG;
  if (!CFG || !CFG.endpoint || !CFG.publishableKey) return;

  var SDK_URLS = [
    'https://cdn.jsdelivr.net/npm/@tencent-ai/workbuddy-cloud-sdk@dev/lib/index.global.js',
    'https://unpkg.com/@tencent-ai/workbuddy-cloud-sdk@dev/lib/index.global.js'
  ];

  var cloud = null;

  function loadSdk(i) {
    if (i >= SDK_URLS.length) return;                 // 全部失败 → 静默降级
    var s = document.createElement('script');
    s.src = SDK_URLS[i];
    s.onload = function () {
      if (window.WorkBuddyCloud && window.WorkBuddyCloud.createWorkBuddyCloud) {
        try { init(); } catch (e) { /* 降级 */ }
      } else {
        loadSdk(i + 1);
      }
    };
    s.onerror = function () { loadSdk(i + 1); };
    document.head.appendChild(s);
  }

  function pageTarget() {
    var p = location.pathname.toLowerCase();
    if (p.indexOf('/downloads') !== -1) return 'downloads';
    if (p.indexOf('/blog') !== -1) return 'blog';
    return 'home';
  }

  function track(kind, target) {
    if (!cloud) return;
    try {
      cloud.database.from('site_events')
        .insert({ kind: kind, target: String(target).slice(0, 64) })
        .then(function () {}, function () {});           // 写入失败不影响页面
    } catch (e) {}
  }

  function readCount(kind, target) {
    if (!cloud) return Promise.resolve(null);
    try {
      return cloud.database.from('site_events')
        .select('*', { count: 'exact', head: true })
        .eq('kind', kind)
        .eq('target', target)
        .then(function (r) { return (r && typeof r.count === 'number') ? r.count : null; },
              function () { return null; });
    } catch (e) { return Promise.resolve(null); }
  }

  function paint(el, views, downloads) {
    if (!el) return;
    var parts = [];
    if (views !== null) parts.push('本站浏览 ' + views);
    if (downloads !== null) parts.push('下载 ' + downloads);
    if (parts.length) el.textContent = parts.join(' · ');
  }

  function init() {
    cloud = window.WorkBuddyCloud.createWorkBuddyCloud({
      endpoint: CFG.endpoint,
      oauthRelayBaseUrl: CFG.oauthRelayBaseUrl,
      publishableKey: CFG.publishableKey
    });

    var target = pageTarget();
    track('view', target);

    // 页面上的计数挂载点：<span id="cloud-stats"></span>
    var el = document.getElementById('cloud-stats');
    if (el) {
      Promise.all([
        readCount('view', 'home'),
        readCount('download', 'downloads')
      ]).then(function (r) { paint(el, r[0], r[1]); });
    }

    // 供下载按钮调用：window.CZHStats.download('setup')
    window.CZHStats = {
      download: function (name) { track('download', name || 'file'); }
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { loadSdk(0); });
  } else {
    loadSdk(0);
  }
})();
