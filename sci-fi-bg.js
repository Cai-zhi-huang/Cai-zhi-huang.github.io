/* CZH 小站 · 科幻字符流背景
 * 每串固定 10 字符，自上而下漂浮；canvas 置于根背景之上、正文之下。
 * 无依赖，深浅主题自适应，页面隐藏时暂停，窗口缩放自动重排。
 */
(function () {
  if (window.__czhSciFiBg) return;
  window.__czhSciFiBg = true;

  var canvas = document.createElement('canvas');
  canvas.id = 'czh-scifi-bg';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText =
    'position:fixed;left:0;top:0;width:100%;height:100%;' +
    'z-index:-1;pointer-events:none;display:block;';
  document.body.appendChild(canvas);

  var ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) return;

  var CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<>[]{}=+*/\\|#$%&@:;';
  var GROUP = 10;              // 每串固定 10 个字符
  var FONT = 14;               // 字号
  var LINE = 20;               // 行距
  var COL_W = 56;              // 列间距（密集，用户偏好）
  var dpr = Math.min(window.devicePixelRatio || 1, 2);
  var W = 0, H = 0;
  var streams = [];
  var dark = false;
  var tick = 0;
  var last = 0;
  var raf = 0;

  function pick() { return CHARS[(Math.random() * CHARS.length) | 0]; }

  function makeStream(colIndex, initial) {
    var s = {
      x: colIndex * COL_W + 2 + Math.random() * 14,
      y: initial ? Math.random() * (H + 560) - 280 : -280 - Math.random() * 700,
      // 三档速度：慢 / 中 / 快，拉开层次
      speed: (function () {
        var r = Math.random();
        if (r < 0.3) return 9 + Math.random() * 13;         // 慢：9~22
        if (r < 0.75) return 30 + Math.random() * 26;       // 中：30~56
        return 78 + Math.random() * 62;                     // 快：78~140
      })(),
      hue: Math.random() < 0.22 ? 'violet' : 'cyan',
      chars: [],
      flipAt: 0
    };
    for (var i = 0; i < GROUP; i++) s.chars.push(pick());
    return s;
  }

  function resize() {
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.max(1, Math.round(W * dpr));
    canvas.height = Math.max(1, Math.round(H * dpr));
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    var cols = Math.max(2, Math.ceil(W / COL_W));
    streams = [];
    for (var c = 0; c < cols; c++) {
      var n = 3 + (Math.random() < 0.6 ? 1 : 0);   // 每列 3~4 串，错落分布
      for (var k = 0; k < n; k++) streams.push(makeStream(c, true));
    }
  }

  function readTheme() {
    dark = document.documentElement.classList.contains('dark') ||
           document.body.classList.contains('dark');
  }

  function draw(now) {
    raf = requestAnimationFrame(draw);
    // canvas 被 Swup 换页移除时重新挂回
    if (!canvas.isConnected) document.body.appendChild(canvas);
    if (document.hidden) { last = now; return; }
    if (now - last < 32) return;                    // ~30fps，省电
    var dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    if ((tick++ & 31) === 0) readTheme();

    ctx.clearRect(0, 0, W, H);
    ctx.font = '500 ' + FONT + 'px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.textBaseline = 'middle';

    var base = dark ? '34,211,238' : '8,145,178';
    var violet = dark ? '167,139,250' : '124,58,237';

    for (var i = 0; i < streams.length; i++) {
      var s = streams[i];
      s.y += s.speed * dt;
      if (s.y > H + GROUP * LINE + 40) {
        streams[i] = makeStream(Math.min(streams.length - 1, Math.floor(s.x / COL_W)), false);
        continue;
      }
      if (now > s.flipAt) {                        // 随机跳变一个字符，像数据流
        s.chars[(Math.random() * GROUP) | 0] = pick();
        s.flipAt = now + 90 + Math.random() * 260;
      }
      var rgb = s.hue === 'violet' ? violet : base;

      for (var j = 0; j < GROUP; j++) {
        var y = s.y + j * LINE;
        if (y < -LINE || y > H + LINE) continue;
        // 头部（最下方）最亮，向上依次衰减，形成拖尾
        var t = (j + 1) / GROUP;
        // 密集后降低单串亮度，避免盖过正文
        var alpha = (dark ? 0.07 : 0.05) + t * (dark ? 0.27 : 0.17);
        if (j === GROUP - 1) {
          ctx.shadowBlur = dark ? 12 : 6;
          ctx.shadowColor = 'rgba(' + rgb + ',.85)';
          ctx.fillStyle = 'rgba(' + rgb + ',' + Math.min(0.95, alpha + 0.32) + ')';
        } else {
          ctx.shadowBlur = 0;
          ctx.fillStyle = 'rgba(' + rgb + ',' + alpha.toFixed(3) + ')';
        }
        ctx.fillText(s.chars[j], s.x, y);
      }
      ctx.shadowBlur = 0;
    }
  }

  var rt;
  window.addEventListener('resize', function () {
    clearTimeout(rt);
    rt = setTimeout(resize, 150);
  }, { passive: true });

  readTheme();
  resize();
  raf = requestAnimationFrame(draw);
})();
