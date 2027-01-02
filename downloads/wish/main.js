const { app, BrowserWindow, Menu, protocol, net, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = __dirname;
const SITE = path.join(ROOT, 'pick');
const ICON = path.join(ROOT, 'wish_icon.ico');

// 自定义安全协议：让 ES modules / localStorage / 音视频在独立窗口内正常工作
protocol.registerSchemesAsPrivileged([
  { scheme: 'wish', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }
]);

let win = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    title: '原神祈愿模拟器',
    icon: ICON,
    backgroundColor: '#10131b',
    autoHideMenuBar: true,
    show: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: true,
      devTools: false
    }
  });

  Menu.setApplicationMenu(null);
  win.on('page-title-updated', (e) => {
    e.preventDefault();
    win.setTitle('原神祈愿模拟器');
  });
  win.loadURL('wish://app/index.html');
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('wish://app/')) e.preventDefault();
  });
  win.on('closed', () => { win = null; });
}

app.whenReady().then(() => {
  protocol.handle('wish', (req) => {
    const u = new URL(req.url);
    let rel = decodeURIComponent(u.pathname).replace(/^\/+/, '');
    if (!rel || rel.endsWith('/')) rel += 'index.html';
    const target = path.resolve(SITE, rel);
    if (!target.startsWith(SITE)) return new Response('Forbidden', { status: 403 });
    return net.fetch(pathToFileURL(target).toString());
  });
  createWindow();
  app.on('activate', () => { if (!win) createWindow(); });
});

app.on('window-all-closed', () => app.quit());
