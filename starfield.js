/* CZH 小站 · 旋转星空背景
 * 在科幻字符流之后（z-index:-2）绘制缓慢旋转的星野 + 星云，让背景更明显。
 * 无依赖，深浅主题自适应，页面隐藏时暂停，窗口缩放自动重排。
 */
(function () {
  'use strict';
  if (window.__czhStarfield) return;
  window.__czhStarfield = true;

  var canvas = document.createElement('canvas');
  canvas.id = 'czh-starfield';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText =
    'position:fixed;left:0;top:0;width:100%;height:100%;' +
    'z-index:-2;pointer-events:none;display:block;';
  document.body.appendChild(canvas);

  var ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) return;

  var dpr = Math.min(window.devicePixelRatio || 1, 2);
  var W = 0, H = 0, R = 0;
  var stars = [];
  var nebulas = [];
  var angle = 0;
  var last = 0;
  var raf = 0;
  var dark = false;

  function rand(a, b) { return a + Math.random() * (b - a); }

  function makeStars() {
    // 半径取屏幕对角线一半的 1.05 倍，旋转时不露黑边
    R = Math.sqrt(W * W + H * H) * 0.53;
    var n = Math.min(520, Math.max(160, Math.round(W * H / 3200)));
    stars = [];
    for (var i = 0; i < n; i++) {
      var rr = Math.sqrt(Math.random()) * R;         // 均匀铺满圆面
      var th = Math.random() * Math.PI * 2;
      stars.push({
        x: Math.cos(th) * rr,
        y: Math.sin(th) * rr,
        r: Math.random() < 0.06 ? rand(1.3, 2.1) : rand(0.4, 1.1),
        base: rand(0.35, 1),
        phase: rand(0, Math.PI * 2),
        speed: rand(0.4, 1.6),
        tone: Math.random() < 0.18 ? 'violet' : (Math.random() < 0.3 ? 'warm' : 'white')
      });
    }
    nebulas = [];
    var hues = dark ? ['96,165,250', '139,92,246', '56,189,248', '236,72,153']
                    : ['147,197,253', '167,139,250', '125,211,252', '244,114,182'];
    for (var k = 0; k < 5; k++) {
      var nr = rand(0.25, 0.9) * R;
      var nt = rand(0, Math.PI * 2);
      nebulas.push({
        x: Math.cos(nt) * nr,
        y: Math.sin(nt) * nr,
        r: rand(0.18, 0.42) * R,
        c: hues[k % hues.length],
        a: dark ? rand(0.10, 0.20) : rand(0.06, 0.13)
      });
    }
  }

  function resize() {
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.max(1, Math.round(W * dpr));
    canvas.height = Math.max(1, Math.round(H * dpr));
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    makeStars();
  }

  function readTheme() {
    dark = document.documentElement.classList.contains('dark') ||
           document.body.classList.contains('dark');
  }

  function draw(now) {
    raf = requestAnimationFrame(draw);
    if (!canvas.isConnected) document.body.appendChild(canvas);
    if (document.hidden) { last = now; return; }
    if (now - last < 40) return;                     // ~25fps
    var dt = Math.min((now - last) / 1000, 0.1);
    last = now;

    // 完整一圈约 240 秒，缓慢到不干扰阅读
    angle = (angle + dt * (Math.PI * 2 / 240)) % (Math.PI * 2);
    var t = now / 1000;

    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.rotate(angle);

    // 星云：柔和径向渐变
    for (var i = 0; i < nebulas.length; i++) {
      var nb = nebulas[i];
      var g = ctx.createRadialGradient(nb.x, nb.y, 0, nb.x, nb.y, nb.r);
      g.addColorStop(0, 'rgba(' + nb.c + ',' + nb.a + ')');
      g.addColorStop(1, 'rgba(' + nb.c + ',0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(nb.x, nb.y, nb.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 星点：闪烁
    for (var j = 0; j < stars.length; j++) {
      var s = stars[j];
      var tw = 0.6 + 0.4 * Math.sin(t * s.speed + s.phase);
      var a = s.base * tw * (dark ? 1 : 0.75);
      var col = s.tone === 'violet' ? '167,139,250'
              : s.tone === 'warm' ? '253,224,71' : '226,240,255';
      ctx.fillStyle = 'rgba(' + col + ',' + a.toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
      if (s.r > 1.3) {
        ctx.fillStyle = 'rgba(' + col + ',' + (a * 0.22).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r * 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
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
