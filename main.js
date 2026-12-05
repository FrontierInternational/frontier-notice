/* Frontier 업무 알림 (Windows 데스크톱 앱)
 * - 직원 업무 알림 화면(sb-staff-notice.html)을 작은 창으로 띄우고, 다른 프로그램 위에 항상 고정
 * - 컴퓨터를 켜면 자동 실행, 닫기(X)를 누르면 오른쪽 아래 트레이로 숨김
 * - 새 알림은 Windows 알림(소리 포함)으로 뜨고, 누르면 직원관리 화면이 기본 브라우저에서 열림
 * - 새 버전이 GitHub에 올라오면 자동으로 받아 다음 실행 때 적용
 * 비밀번호·키는 저장하지 않음. 로그인은 화면 안에서 직원이 직접 함.
 */
const { app, BrowserWindow, Tray, Menu, shell, nativeImage, powerMonitor, session, dialog } = require('electron');
const path = require('path');
const fs = require('fs');

const SITE = 'https://www.gokoreastudy.co.kr';
const START_URL = SITE + '/sb-staff-notice.html?app=1';
const ALLOWED_HOSTS = ['www.gokoreastudy.co.kr', 'gokoreastudy.co.kr'];
const ICON = path.join(__dirname, 'build', 'icon.png');

let win = null, tray = null, quitting = false;
const statePath = () => path.join(app.getPath('userData'), 'window-state.json');
function loadState() { try { return JSON.parse(fs.readFileSync(statePath(), 'utf8')); } catch (_) { return {}; } }
function saveState(patch) { const s = Object.assign(loadState(), patch); try { fs.writeFileSync(statePath(), JSON.stringify(s)); } catch (_) {} return s; }

if (!app.requestSingleInstanceLock()) { app.quit(); }
app.on('second-instance', () => showWindow());
app.setAppUserModelId('kr.co.gokoreastudy.notice'); // Windows 알림에 앱 이름이 나오게

function showWindow() { if (!win) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); }

function createWindow() {
  const st = loadState();
  const pinned = st.pinned !== false;
  win = new BrowserWindow({
    width: st.width || 400, height: st.height || 620, x: st.x, y: st.y,
    minWidth: 300, minHeight: 360,
    title: 'Frontier 업무 알림', icon: ICON, autoHideMenuBar: true,
    alwaysOnTop: pinned, show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  if (pinned) win.setAlwaysOnTop(true, 'floating');
  win.loadURL(START_URL);
  win.once('ready-to-show', () => { if (!process.argv.includes('--hidden')) win.show(); });

  const remember = () => { if (!win || win.isMinimized() || win.isMaximized()) return; const b = win.getBounds(); saveState({ x: b.x, y: b.y, width: b.width, height: b.height }); };
  win.on('moved', remember); win.on('resized', remember);
  // X를 누르면 끄지 않고 트레이로 숨김 (알림은 계속 받음)
  win.on('close', (e) => { if (!quitting) { e.preventDefault(); win.hide(); } });

  // 새 창 열기(알림 클릭 → 직원관리 등)는 기본 브라우저로
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  // 우리 사이트 밖으로 이동하려 하면 브라우저로 넘김
  win.webContents.on('will-navigate', (e, url) => {
    try { const u = new URL(url); if (!ALLOWED_HOSTS.includes(u.hostname)) { e.preventDefault(); shell.openExternal(url); } } catch (_) { e.preventDefault(); }
  });
  // 인터넷이 끊겼다가 돌아오면 다시 불러오기
  win.webContents.on('did-fail-load', (_e, code) => { if (code !== -3) setTimeout(() => win && win.loadURL(START_URL), 15000); });
}

function buildTray() {
  tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }));
  tray.setToolTip('Frontier 업무 알림');
  const refresh = () => {
    const st = loadState();
    const login = app.getLoginItemSettings();
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: '알림 창 열기', click: showWindow },
      { label: '항상 위에 고정', type: 'checkbox', checked: st.pinned !== false, click: (m) => { saveState({ pinned: m.checked }); if (win) win.setAlwaysOnTop(m.checked, 'floating'); refresh(); } },
      { label: '컴퓨터 켤 때 자동 실행', type: 'checkbox', checked: !!login.openAtLogin, click: (m) => { app.setLoginItemSettings({ openAtLogin: m.checked, args: ['--hidden'] }); refresh(); } },
      { type: 'separator' },
      { label: '새로고침', click: () => win && win.loadURL(START_URL) },
      { label: '직원관리 화면 열기 (브라우저)', click: () => shell.openExternal(SITE + '/sb-internal-staff-dashboard.html') },
      { label: '업데이트 확인', click: () => checkUpdates(true) },
      { type: 'separator' },
      { label: '버전 ' + app.getVersion(), enabled: false },
      { label: '종료', click: () => { quitting = true; app.quit(); } }
    ]));
  };
  refresh();
  tray.on('click', () => { if (win && win.isVisible() && win.isFocused()) win.hide(); else showWindow(); });
}

let updater = null;
function checkUpdates(manual) {
  try {
    if (!updater) {
      updater = require('electron-updater').autoUpdater;
      updater.autoDownload = true; updater.autoInstallOnAppQuit = true;
      updater.on('update-downloaded', (info) => {
        dialog.showMessageBox({ type: 'info', title: '업데이트', message: '새 버전 ' + info.version + '을 받았습니다.', detail: '지금 다시 시작해서 적용할까요?', buttons: ['지금 적용', '나중에'] })
          .then((r) => { if (r.response === 0) { quitting = true; updater.quitAndInstall(); } });
      });
      if (manual) updater.on('update-not-available', () => dialog.showMessageBox({ type: 'info', title: '업데이트', message: '지금 최신 버전입니다. (' + app.getVersion() + ')' }));
    }
    updater.checkForUpdates().catch(() => { if (manual) dialog.showMessageBox({ type: 'warning', title: '업데이트', message: '업데이트를 확인하지 못했습니다. 인터넷 연결을 확인해 주세요.' }); });
  } catch (_) {}
}

app.whenReady().then(() => {
  // 알림(바탕화면 알림) 권한은 우리 사이트에만 허용
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb, details) => {
    try { const host = new URL(details.requestingUrl || wc.getURL()).hostname; cb(perm === 'notifications' && ALLOWED_HOSTS.includes(host)); } catch (_) { cb(false); }
  });
  // 처음 설치했을 때는 자동 실행을 켜 둠
  const st = loadState();
  if (!st.firstRunDone) { app.setLoginItemSettings({ openAtLogin: true, args: ['--hidden'] }); saveState({ firstRunDone: true, pinned: true }); }
  createWindow();
  buildTray();
  // 절전에서 깨어나면 알림 다시 연결
  powerMonitor.on('resume', () => setTimeout(() => win && win.loadURL(START_URL), 5000));
  if (app.isPackaged) { setTimeout(() => checkUpdates(false), 30000); setInterval(() => checkUpdates(false), 6 * 60 * 60 * 1000); }
});
app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', (e) => { /* 트레이에 남겨 둠 */ });
