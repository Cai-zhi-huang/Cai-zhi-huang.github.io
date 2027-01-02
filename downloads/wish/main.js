const { app, BrowserWindow, Menu, dialog, shell, protocol, net, session, Notification, screen } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');

const ROOT = __dirname;
const SITE = path.join(ROOT, 'pick');
const ICON = path.join(ROOT, 'wish_icon.ico');
const APP_TITLE = '原神祈愿模拟器';
const APP_VERSION = '1.1.0';
const APP_ID = 'com.czh.genshinwish';

// 抽卡演出音效是脚本触发的，放开自动播放限制，避免无手势时被拦截
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// 关闭「窗口被遮挡即降频」，切到别的窗口时动画/计时器依然流畅
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
app.setAppUserModelId(APP_ID);

// 自定义安全协议：ES modules / localStorage / 音视频都能在独立窗口里正常工作
protocol.registerSchemesAsPrivileged([
  { scheme: 'wish', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }
]);

const MIN_W = 960;
const MIN_H = 620;
const ZOOM_MIN = 0.6;
const ZOOM_MAX = 2;
const DEFAULT_STATE = { x: null, y: null, width: 1280, height: 800, maximized: false, zoom: 1 };

let win = null;
let state = { ...DEFAULT_STATE };
let saveTimer = null;
let loadRetries = 0;

/* ---------- 窗口状态持久化 ---------- */

function stateFile() {
  return path.join(app.getPath('userData'), 'window-state.json');
}

function clampNum(v, min, max, dflt) {
  const n = Number(v);
  if (!Number.isFinite(n)) return dflt;
  return Math.min(max, Math.max(min, n));
}

function isFiniteNum(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

// 保存的位置是否还落在某个显示器里（换过屏幕/拔掉外接屏时自动回落到居中）
function boundsVisible(b) {
  const needX = 120;
  const needY = 60;
  return screen.getAllDisplays().some(({ workArea }) => {
    const a = workArea;
    return (
      b.x + b.width - needX > a.x &&
      b.x + needX < a.x + a.width &&
      b.y + b.height - needY > a.y &&
      b.y + 40 < a.y + a.height
    );
  });
}

function loadState() {
  try {
    const raw = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
    if (raw && typeof raw === 'object') state = { ...DEFAULT_STATE, ...raw };
  } catch {
    /* 首次启动没有状态文件，使用默认值 */
  }
  state.width = clampNum(state.width, MIN_W, 4096, DEFAULT_STATE.width);
  state.height = clampNum(state.height, MIN_H, 3072, DEFAULT_STATE.height);
  state.zoom = clampNum(state.zoom, ZOOM_MIN, ZOOM_MAX, 1);
  state.maximized = !!state.maximized;
  if (!isFiniteNum(state.x) || !isFiniteNum(state.y) || !boundsVisible(state)) {
    state.x = null;
    state.y = null;
  }
}

function captureState() {
  if (!win || win.isDestroyed()) return;
  const b = win.getNormalBounds();
  state.x = b.x;
  state.y = b.y;
  state.width = b.width;
  state.height = b.height;
  state.maximized = win.isMaximized();
}

function saveStateNow() {
  clearTimeout(saveTimer);
  saveTimer = null;
  captureState();
  try {
    fs.mkdirSync(path.dirname(stateFile()), { recursive: true });
    fs.writeFileSync(stateFile(), JSON.stringify(state));
  } catch {
    /* 写入失败不影响使用 */
  }
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveStateNow, 350);
}

/* ---------- 界面动作 ---------- */

function reload() {
  if (win && !win.isDestroyed()) win.webContents.reload();
}

function toggleFullscreen() {
  if (win && !win.isDestroyed()) win.setFullScreen(!win.isFullScreen());
}

function applyZoom() {
  if (win && !win.isDestroyed()) win.webContents.setZoomFactor(state.zoom);
}

function setZoom(z) {
  state.zoom = clampNum(Math.round(z * 10) / 10, ZOOM_MIN, ZOOM_MAX, 1);
  applyZoom();
  scheduleSave();
}

function notify(title, body) {
  try {
    if (!Notification.isSupported()) return;
    new Notification({ title, body, icon: ICON }).show();
  } catch {
    /* 通知失败忽略 */
  }
}

async function showAbout() {
  const dataDir = app.getPath('userData');
  const res = await dialog.showMessageBox(win, {
    type: 'info',
    title: '关于 ' + APP_TITLE,
    message: `${APP_TITLE}  v${APP_VERSION}`,
    detail: [
      `一比一还原原神卡池的祈愿模拟器桌面版（Chromium ${process.versions.chrome}）`,
      '',
      '快捷键',
      '  F11 / Alt + Enter      切换全屏',
      '  F1                     打开本页',
      '  Ctrl + = / - / 0       放大 / 缩小 / 恢复缩放',
      '  Ctrl + R / F5          重新载入',
      '  Ctrl + W               关闭窗口',
      '  鼠标右键               复制 / 粘贴 / 刷新菜单',
      '',
      '祈愿记录保存在本机（不会上传云端）：',
      '  ' + dataDir
    ].join('\n'),
    buttons: ['确定', '打开数据目录'],
    defaultId: 0,
    cancelId: 0,
    noLink: true
  });
  if (res.response === 1) shell.openPath(dataDir);
}

function showContextMenu(params) {
  const items = [];
  if (params.isEditable) {
    items.push(
      { label: '撤销', role: 'undo', enabled: params.editFlags.canUndo },
      { label: '重做', role: 'redo', enabled: params.editFlags.canRedo },
      { type: 'separator' },
      { label: '剪切', role: 'cut', enabled: params.editFlags.canCut },
      { label: '复制', role: 'copy', enabled: params.editFlags.canCopy },
      { label: '粘贴', role: 'paste', enabled: params.editFlags.canPaste },
      { label: '全选', role: 'selectAll' }
    );
  } else {
    if (params.selectionText && params.selectionText.trim()) {
      items.push({ label: '复制', role: 'copy' }, { type: 'separator' });
    }
    items.push(
      { label: '重新载入', click: reload },
      { label: win.isFullScreen() ? '退出全屏 (F11)' : '进入全屏 (F11)', click: toggleFullscreen },
      { type: 'separator' },
      { label: '缩放重置 (Ctrl+0)', click: () => setZoom(1) },
      { label: '关于 (F1)', click: showAbout }
    );
  }
  Menu.buildFromTemplate(items).popup({ window: win });
}

function handleShortcut(event, input) {
  if (input.type !== 'keyDown' || !win || win.isDestroyed()) return false;
  const key = input.key || '';
  const code = input.code || '';
  const ctrl = input.control || input.meta;
  const lower = key.toLowerCase();

  if (key === 'F11' || (input.alt && key === 'Enter')) {
    event.preventDefault();
    toggleFullscreen();
    return true;
  }
  if (key === 'F1') {
    event.preventDefault();
    if (!input.isAutoRepeat) showAbout();
    return true;
  }
  if (key === 'Escape' && win.isFullScreen()) {
    event.preventDefault();
    toggleFullscreen();
    return true;
  }
  if (key === 'F5' || (ctrl && lower === 'r')) {
    event.preventDefault();
    reload();
    return true;
  }
  if (ctrl && (key === '=' || key === '+' || code === 'Equal' || code === 'NumpadAdd')) {
    event.preventDefault();
    setZoom(state.zoom + 0.1);
    return true;
  }
  if (ctrl && (key === '-' || key === '_' || code === 'Minus' || code === 'NumpadSubtract')) {
    event.preventDefault();
    setZoom(state.zoom - 0.1);
    return true;
  }
  if (ctrl && (code === 'Digit0' || code === 'Numpad0')) {
    event.preventDefault();
    setZoom(1);
    return true;
  }
  if (ctrl && lower === 'w') {
    event.preventDefault();
    win.close();
    return true;
  }
  return false;
}

function errorPage(detail) {
  const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<title>${APP_TITLE}</title>
<body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#10131b;color:#e6e6e6;font-family:'Microsoft YaHei',system-ui,sans-serif">
<div style="text-align:center;max-width:560px;padding:24px">
<div style="font-size:44px;margin-bottom:12px">✦</div>
<div style="font-size:20px;font-weight:700;margin-bottom:10px">页面加载失败</div>
<div style="color:#9aa0a6;font-size:13px;line-height:1.8;word-break:break-all">${String(detail || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')}</div>
<button onclick="location.href='wish://app/index.html'" style="margin-top:22px;padding:10px 26px;border:0;border-radius:10px;background:#4f8cff;color:#fff;font-size:14px;cursor:pointer">重新载入</button>
</div></body></html>`;
  return 'data:text/html;charset=utf-8,' + encodeURIComponent(html);
}

/* ---------- 窗口 ---------- */

function createWindow() {
  const opts = {
    width: state.width,
    height: state.height,
    minWidth: MIN_W,
    minHeight: MIN_H,
    title: APP_TITLE,
    icon: ICON,
    backgroundColor: '#10131b',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: true,
      sandbox: true,
      devTools: false,
      backgroundThrottling: false,
      spellcheck: false
    }
  };
  if (state.x !== null && state.y !== null) {
    opts.x = Math.round(state.x);
    opts.y = Math.round(state.y);
  }

  win = new BrowserWindow(opts);
  Menu.setApplicationMenu(null);

  // 首次绘制完成后直接显示，避免白屏闪烁；兜底 2.5s 必显
  let shown = false;
  const doShow = () => {
    if (shown || !win || win.isDestroyed()) return;
    shown = true;
    if (state.maximized) win.maximize();
    win.show();
    win.focus();
  };
  win.once('ready-to-show', doShow);
  setTimeout(doShow, 2500);

  win.on('page-title-updated', (e) => {
    e.preventDefault();
    win.setTitle(APP_TITLE);
  });

  ['resize', 'move', 'maximize', 'unmaximize'].forEach((ev) => win.on(ev, scheduleSave));

  win.webContents.on('before-input-event', handleShortcut);
  win.webContents.on('context-menu', (_e, params) => showContextMenu(params));

  win.webContents.on('did-finish-load', () => {
    loadRetries = 0;
    applyZoom();
  });

  win.webContents.on('did-fail-load', (_e, code, desc, _url, isMainFrame) => {
    if (!isMainFrame || code === -3) return; // -3: 主动中止
    if (loadRetries < 2) {
      loadRetries += 1;
      setTimeout(() => {
        if (win && !win.isDestroyed()) win.loadURL('wish://app/index.html');
      }, 450 * loadRetries);
      return;
    }
    if (win && !win.isDestroyed()) win.loadURL(errorPage(`${desc} (${code})`));
  });

  win.webContents.on('render-process-gone', (_e, details) => {
    if (win && !win.isDestroyed() && details.reason !== 'clean-exit') {
      win.webContents.reload();
    }
  });

  // 外链交给系统默认浏览器打开，应用窗口自身不跳转
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('wish://app/') && !url.startsWith('data:text/html')) {
      e.preventDefault();
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    }
  });

  win.on('close', saveStateNow);
  win.on('closed', () => {
    win = null;
  });

  win.loadURL('wish://app/index.html');
}

/* ---------- 应用生命周期 ---------- */

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!win || win.isDestroyed()) {
      createWindow();
      return;
    }
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  });

  app.whenReady().then(() => {
    loadState();

    // wish://app/* → 本地 pick 目录
    protocol.handle('wish', (req) => {
      const u = new URL(req.url);
      let rel = decodeURIComponent(u.pathname).replace(/^\/+/, '');
      if (!rel || rel.endsWith('/')) rel += 'index.html';
      const target = path.resolve(SITE, rel);
      if (target !== SITE && !target.startsWith(SITE + path.sep)) {
        return new Response('Forbidden', { status: 403 });
      }
      return net.fetch(pathToFileURL(target).toString());
    });

    // 只放行剪贴板 / 全屏等必要权限，其余一律拒绝
    const ALLOW = new Set(['clipboard-sanitized-write', 'clipboard-read', 'fullscreen', 'pointerLock']);
    session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(ALLOW.has(permission)));

    // 下载（例如游戏内截图导出）：弹出系统保存对话框，保存完成后发系统通知
    session.defaultSession.on('will-download', (_event, item) => {
      const name = (item.getFilename() || '未命名文件').replace(/[\\/:*?"<>|]/g, '_');
      const ext = path.extname(name).toLowerCase();
      const isImage = ['.png', '.jpg', '.jpeg', '.webp', '.bmp'].includes(ext);
      const baseDir = isImage ? app.getPath('pictures') : app.getPath('downloads');
      const filters = ext
        ? [
            { name: isImage ? '图片' : ext.slice(1).toUpperCase() + ' 文件', extensions: [ext.slice(1)] },
            { name: '所有文件', extensions: ['*'] }
          ]
        : [];
      try {
        item.setSaveDialogOptions({
          title: isImage ? '保存图片' : '保存文件',
          defaultPath: path.join(baseDir, name),
          filters
        });
      } catch {
        /* 旧版本不支持时退回默认行为 */
      }
      item.once('done', (_e, st) => {
        if (st === 'completed') {
          const p = item.getSavePath();
          notify('保存完成', `${path.basename(p)} → ${path.dirname(p)}`);
        }
      });
    });

    createWindow();
    app.on('activate', () => {
      if (!win) createWindow();
    });
  });

  app.on('before-quit', saveStateNow);
  app.on('window-all-closed', () => {
    saveStateNow();
    app.quit();
  });
}
