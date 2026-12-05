/* CZH 小站 · 顶部遮挡 + 主内容渐隐
 * 顶栏 fixed 且半透明，滚上去的内容会从顶栏上方缝隙和顶栏背后透出来。
 * 铺一层 fixed 遮罩：顶栏区(0~SOLID)用不透明底色彻底挡住内容，
 * 下方(SOLID~SOLID+FADE)渐变到透明，内容向上滚时逐渐变浅消失。
 * 背景色直接写在初始样式里（不依赖 place，避免找不到容器时遮罩透明失效）。
 * z-index 40 < 顶栏 50，遮罩盖住内容但不盖顶栏；默认全宽，place 再收窄到主列。
 */
(function () {
  if (window.__czhTopFade) return;
  window.__czhTopFade = true;

  var SOLID = 90;   // 不透明区高度：覆盖顶栏(14px 起)+上方缝隙
  var FADE = 96;    // 渐变区高度：内容在此段逐渐显现
  var GRAD = 'linear-gradient(to bottom,' +
    'var(--page-bg) 0px,var(--page-bg) ' + SOLID + 'px,' +
    'transparent ' + (SOLID + FADE) + 'px)';

  var mask = document.createElement('div');
  mask.setAttribute('aria-hidden', 'true');
  // 背景直接内联，确保即使后续 place 失败也立即生效
  mask.style.cssText =
    'position:fixed;pointer-events:none;z-index:40;top:0;left:0;width:100%;' +
    'height:' + (SOLID + FADE) + 'px;background:' + GRAD + ';';

  function place() {
    // 铺满整行宽度：主内容 + 侧栏滚上去的内容都要渐隐，不能只盖主列
    mask.style.left = '0px';
    mask.style.width = '100%';
    // 主题切换时 --page-bg 会变，重新赋值触发重绘
    mask.style.background = '';
    mask.style.background = GRAD;
  }

  document.body.appendChild(mask);
  place();
  window.addEventListener('resize', place, { passive: true });
  if (window.swup && window.swup.hooks) {
    window.swup.hooks.on('page:view', place);
  }
  // 主题切换按钮点击后重绘（Fuwari 的 data-theme 切换）
  document.addEventListener('click', function () {
    setTimeout(function () { mask.style.background = ''; mask.style.background = GRAD; }, 60);
  }, { passive: true });
})();
