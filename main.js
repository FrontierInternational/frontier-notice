/* Frontier 업무 알림 (Windows 데스크톱 앱) v1.0.11
 * - v1.0.11 (12/8): 홈페이지 🔔알림 버튼을 누르면 웹 창 대신 이 앱 알림 창이 열림 (frontier-notice:// 연결)
 * - 작은 "🔔 알림" 버튼(미니 창)이 모든 프로그램 위에 항상 떠 있음 (끌어서 위치 이동)
 * - 미니 창을 누르면 알림 목록 창이 열림 (sb-staff-notice.html)
 * - 새 알림이 오면: Windows 알림 + 소리, 미니 창·트레이 아이콘 깜빡임, 작업 표시줄 빨간 표시
 * - 컴퓨터를 켜면 자동 실행, X를 누르면 숨김(트레이), 새 버전 자동 업데이트
 * 비밀번호·키는 저장하지 않음. 로그인은 화면 안에서 직원이 직접 함.
 */
const { app, BrowserWindow, Tray, Menu, shell, nativeImage, powerMonitor, session, dialog, ipcMain, Notification, screen } = require('electron');
const path = require('path');
const fs = require('fs');

const SITE = 'https://www.gokoreastudy.co.kr';
const START_URL = SITE + '/sb-staff-notice.html?app=1';
const ALLOWED_HOSTS = ['www.gokoreastudy.co.kr', 'gokoreastudy.co.kr'];
const ICON = path.join(__dirname, 'build', 'icon.png');
const ICON_ALERT = path.join(__dirname, 'build', 'icon-alert.png');

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required'); // 알림 소리가 클릭 없이도 나게

let win = null, mini = null, tray = null, quitting = false, count = 0, blinkTimer = null, greet = '';
const statePath = () => path.join(app.getPath('userData'), 'window-state.json');
function loadState() { try { return JSON.parse(fs.readFileSync(statePath(), 'utf8')); } catch (_) { return {}; } }
function saveState(patch) { const s = Object.assign(loadState(), patch); try { fs.writeFileSync(statePath(), JSON.stringify(s)); } catch (_) {} return s; }

if (!app.requestSingleInstanceLock()) { app.quit(); }
// 진수 12/8: 홈페이지의 🔔알림 버튼이 frontier-notice://open 으로 이 앱을 부름
const PROTO = 'frontier-notice';
try { app.setAsDefaultProtocolClient(PROTO); } catch (_) {}
const fromProto = (argv) => (argv || []).some(a => String(a).toLowerCase().startsWith(PROTO + ':'));
let openOnReady = fromProto(process.argv);
app.on('second-instance', () => showWindow());
app.setAppUserModelId('kr.co.gokoreastudy.notice');

function showWindow() { if (!win) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
function onScreen(b) { // 모니터 구성이 바뀌어도 화면 밖으로 사라지지 않게
  if (b.x == null || b.y == null) return false;
  return screen.getAllDisplays().some(d => b.x >= d.workArea.x - 20 && b.y >= d.workArea.y - 20 && b.x < d.workArea.x + d.workArea.width - 40 && b.y < d.workArea.y + d.workArea.height - 30);
}

function createWindow() {
  const st = loadState();
  const pinned = st.winTop === true; // 알림 창은 기본으로 고정 안 함 (작은 버튼이 대신 알려 줌)
  const b = onScreen(st) ? st : {};
  win = new BrowserWindow({
    width: st.width || 420, height: st.height || 640, x: b.x, y: b.y,
    minWidth: 300, minHeight: 360,
    title: 'Frontier 업무 알림', icon: ICON, autoHideMenuBar: true,
    alwaysOnTop: pinned, show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false }
  });
  if (pinned) win.setAlwaysOnTop(true, 'floating');
  win.loadURL(START_URL);
  win.webContents.on('did-finish-load', () => { if (win) win.webContents.send('fa:pin', miniPinned()); });
  win.once('ready-to-show', () => { if (st.mini === false && !process.argv.includes('--hidden')) win.show(); });

  const remember = () => { if (!win || win.isMinimized() || win.isMaximized()) return; const r = win.getBounds(); saveState({ x: r.x, y: r.y, width: r.width, height: r.height }); };
  win.on('moved', remember); win.on('resized', remember);
  win.on('close', (e) => { if (!quitting) { e.preventDefault(); win.hide(); } });
  win.on('focus', () => win.flashFrame(false));

  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => {
    try { const u = new URL(url); if (!ALLOWED_HOSTS.includes(u.hostname)) { e.preventDefault(); shell.openExternal(url); } } catch (_) { e.preventDefault(); }
  });
  win.webContents.on('did-fail-load', (_e, code) => { if (code !== -3) setTimeout(() => win && win.loadURL(START_URL), 15000); });

  // 화면 제목 "(3) 업무 알림 · …" 에서 안 읽은 수를 읽어 깜빡임·소리·작업 표시줄 표시
  win.webContents.on('page-title-updated', (e, title) => {
    const m = /^\((\d+)\)/.exec(title || '');
    const n = m ? parseInt(m[1], 10) : 0;
    if (/님의 오늘을 응원합니다|Cheering|Chúc|为|өнөөдр|ယနေ့/.test(title)) greet = title.replace(/^\(\d+\)\s*/, '');
    e.preventDefault();
    win.setTitle((n ? '(' + n + ') ' : '') + (greet || 'Frontier 업무 알림'));
    setCount(n);
  });
}

function createMini() {
  const st = loadState();
  const wa = screen.getPrimaryDisplay().workArea;
  const pos = onScreen({ x: st.miniX, y: st.miniY }) ? { x: st.miniX, y: st.miniY } : { x: wa.x + wa.width - 150, y: wa.y + 80 };
  mini = new BrowserWindow({
    width: 140, height: 34, x: pos.x, y: pos.y, frame: false, resizable: false, transparent: false, backgroundColor: '#f0f9ff', skipTaskbar: true,
    alwaysOnTop: true, focusable: true, show: false, hasShadow: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  applyMiniPin();
  mini.setVisibleOnAllWorkspaces(true);
  mini.loadFile(path.join(__dirname, 'mini.html'));
  roundMini();
  mini.once('ready-to-show', () => { roundMini(); if (loadState().mini !== false) mini.showInactive(); });
  mini.on('moved', () => { const r = mini.getBounds(); saveState({ miniX: r.x, miniY: r.y }); });
  mini.on('close', (e) => { if (!quitting) { e.preventDefault(); mini.hide(); } });
}

/* v1.0.12 진수: 일부 PC에서 '투명 창'이 검정으로 보이는 문제 → 투명 기능 대신 창 자체를 버튼 모양(둥근 모서리)대로 잘라 냄.
   버튼 바깥(모서리 포함)은 창이 아예 없어서 아무 색도 보이지 않음 */
const MINI_R = 11;
function roundMini() {
  if (!mini || typeof mini.setShape !== 'function') return;
  const [w, h] = mini.getSize(); const r = Math.min(MINI_R, Math.floor(h / 2)); const rects = [];
  for (let y = 0; y < r; y++) {
    const dy = r - y - 0.5; const dx = Math.ceil(r - Math.sqrt(Math.max(0, r * r - dy * dy)));
    rects.push({ x: dx, y, width: w - 2 * dx, height: 1 }, { x: dx, y: h - 1 - y, width: w - 2 * dx, height: 1 });
  }
  rects.push({ x: 0, y: r, width: w, height: h - 2 * r });
  try { mini.setShape(rects); } catch (_) {}
}
function miniPinned() { return loadState().miniTop !== false; }
function applyMiniPin() {
  if (!mini) return; const on = miniPinned();
  if (on) mini.setAlwaysOnTop(true, 'screen-saver'); else mini.setAlwaysOnTop(false);
  mini.webContents.send('fa:pin', on);
  if (win) win.webContents.send('fa:pin', on); // 알림 창 안의 📌 핀도 같은 상태로
}
function setMiniPin(on) { saveState({ miniTop: on }); applyMiniPin(); if (on && mini && mini.isVisible()) mini.moveTop(); if (rebuildTray) rebuildTray(); }
let rebuildTray = null;
// 작은 버튼을 확실히 맨 위로: 다른 창 뒤에 깔려 있었으면 한 번 숨겼다가 다시 띄움 (Windows 창 순서 재배치)
function raiseMini(wasBehind) {
  if (!mini || loadState().mini === false) return;
  if (wasBehind && mini.isVisible()) mini.hide();
  mini.setAlwaysOnTop(true, 'screen-saver');
  mini.showInactive(); mini.moveTop();
  setTimeout(() => { if (mini && miniPinned()) { mini.setAlwaysOnTop(true, 'screen-saver'); mini.moveTop(); } }, 600);
}

function setCount(n) {
  const before = count; count = n;
  if (mini) mini.webContents.send('fa:count', n);
  if (win) win.setOverlayIcon(n ? nativeImage.createFromPath(ICON_ALERT).resize({ width: 16, height: 16 }) : null, n ? '새 알림 ' + n + '건' : '');
  if (tray) tray.setToolTip(n ? 'Frontier 업무 알림 - 안 읽음 ' + n + '건' : 'Frontier 업무 알림');
  clearInterval(blinkTimer); blinkTimer = null;
  if (tray) tray.setImage(trayImg(false));
  if (n > 0) {
    let on = false;
    blinkTimer = setInterval(() => { on = !on; if (tray) tray.setImage(trayImg(on)); }, 700);
  }
  if (n > before) {
    // 새 알림이 오면 핀을 다시 세우고(고정) 작은 버튼을 맨 위로 띄움
    const wasUnpinned = !miniPinned();
    if (wasUnpinned) setMiniPin(true);
    raiseMini(wasUnpinned);
    ding();
    // 큰 창이 닫혀 있을 때는 열지 않음 (작은 버튼만 띄움). flashFrame 은 숨은 창을 보이게 할 수 있어 보일 때만 사용
    const wasVisible = !!(win && win.isVisible());
    if (win && wasVisible && !win.isFocused()) win.flashFrame(true);
    if (win && !wasVisible) setTimeout(() => { if (win && win.isVisible() && !win.isFocused()) win.hide(); }, 300);
    if (Notification.isSupported()) {
      const t = new Notification({ title: 'Frontier 업무 알림', body: '새 업무 알림이 있습니다. (안 읽음 ' + n + '건)', icon: ICON, silent: true }); // 소리는 앱이 직접 냄(중복 방지)
      t.on('click', showWindow); t.show();
    }
  }
}
const VOL = { small: 0.35, normal: 0.7, big: 1 };
function ding() { const st = loadState(); if (st.sound === 'off') return; const v = VOL[st.sound || 'big'] || 1; if (mini) mini.webContents.send('fa:ding', v); }
function trayImg(alert) { return nativeImage.createFromPath(alert ? ICON_ALERT : ICON).resize({ width: 16, height: 16 }); }

function buildTray() {
  tray = new Tray(trayImg(false));
  tray.setToolTip('Frontier 업무 알림');
  const refresh = () => {
    const st = loadState();
    const login = app.getLoginItemSettings();
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: '알림 창 열기', click: showWindow },
      { label: '작은 알림 버튼 보이기', type: 'checkbox', checked: st.mini !== false, click: (m) => { saveState({ mini: m.checked }); if (mini) (m.checked ? mini.showInactive() : mini.hide()); refresh(); } },
      { label: '작은 알림 버튼 고정 (항상 위에 보이기)', type: 'checkbox', checked: st.miniTop !== false, click: (m) => setMiniPin(m.checked) },
      { label: '알림 창도 항상 위에 고정', type: 'checkbox', checked: st.winTop === true, click: (m) => { saveState({ winTop: m.checked }); if (win) win.setAlwaysOnTop(m.checked, 'floating'); refresh(); } },
      { label: '컴퓨터 켤 때 자동 실행', type: 'checkbox', checked: !!login.openAtLogin, click: (m) => { app.setLoginItemSettings({ openAtLogin: m.checked, args: ['--hidden'] }); refresh(); } },
      { type: 'separator' },
      { label: '새로고침', click: () => { if (win) { win.loadURL(START_URL); showWindow(); } } },
      { label: '작은 알림 버튼 위치 초기화', click: () => { const wa = screen.getPrimaryDisplay().workArea; if (mini) { mini.setPosition(wa.x + wa.width - 200, wa.y + 80); mini.showInactive(); } saveState({ miniX: null, miniY: null, mini: true }); refresh(); } },
      { label: '알림 소리', submenu: [['big', '크게'], ['normal', '보통'], ['small', '작게'], ['off', '끄기']].map(([k, l]) => ({ label: l, type: 'radio', checked: (st.sound || 'big') === k, click: () => { saveState({ sound: k }); refresh(); ding(); } })) },
      { label: '알림 소리 시험', click: () => ding() },
      { label: '직원관리 화면 열기 (브라우저)', click: () => shell.openExternal(SITE + '/sb-internal-staff-dashboard.html') },
      { label: '업데이트 확인', click: () => checkUpdates(true) },
      { type: 'separator' },
      { label: '버전 ' + app.getVersion(), enabled: false },
      { label: '종료', click: () => { quitting = true; app.quit(); } }
    ]));
  };
  rebuildTray = refresh;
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
    updater.checkForUpdates().catch(() => { if (manual) dialog.showMessageBox({ type: 'warning', title: '업데이트', message: '업데이트를 확인하지 못했습니다.', detail: '새 버전을 막 올린 경우 준비에 5분쯤 걸립니다. 잠시 후 다시 눌러 주세요. 계속 안 되면 인터넷 연결을 확인해 주세요.' }); });
  } catch (_) {}
}

ipcMain.on('fa:open-main', () => { if (win && win.isVisible() && win.isFocused()) win.hide(); else showWindow(); });
ipcMain.on('fa:mini-ready', () => { if (mini) { mini.webContents.send('fa:count', count); mini.webContents.send('fa:pin', miniPinned()); mini.webContents.send('fa:lang', loadState().lang || 'ko'); } });
const LANGS = ['ko', 'en', 'vi', 'zh', 'mn', 'my'];
ipcMain.on('fa:lang', (_e, l) => { if (!LANGS.includes(l)) return; saveState({ lang: l }); if (mini) mini.webContents.send('fa:lang', l); });
ipcMain.on('fa:mini-width', (_e, w) => { if (!mini) return; const ww = Math.max(100, Math.min(260, Math.round(w))); const [cw] = mini.getSize(); if (cw !== ww) { mini.setResizable(true); mini.setSize(ww, 34); mini.setResizable(false); } roundMini(); });
let dragFrom = null;
ipcMain.on('fa:drag', (_e, kind, dx, dy) => {
  if (!mini) return;
  if (kind === 'start') { const [x, y] = mini.getPosition(); dragFrom = { x, y }; return; }
  if (kind === 'move' && dragFrom) { mini.setPosition(Math.round(dragFrom.x + dx), Math.round(dragFrom.y + dy)); return; }
  if (kind === 'end') { dragFrom = null; const [x, y] = mini.getPosition(); saveState({ miniX: x, miniY: y }); }
});
ipcMain.on('fa:pin-toggle', () => setMiniPin(!miniPinned()));

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb, details) => {
    try { const host = new URL(details.requestingUrl || wc.getURL()).hostname; cb(perm === 'notifications' && ALLOWED_HOSTS.includes(host)); } catch (_) { cb(false); }
  });
  const st = loadState();
  if (!st.firstRunDone) { app.setLoginItemSettings({ openAtLogin: true, args: ['--hidden'] }); saveState({ firstRunDone: true }); }
  createWindow();
  createMini();
  buildTray();
  // 처음 설치했거나 로그인이 필요할 수 있으니 첫 실행에는 알림 창도 보여 줌
  if ((!st.firstRunDone || openOnReady) && win) win.once('ready-to-show', () => win.show());
  powerMonitor.on('resume', () => setTimeout(() => win && win.loadURL(START_URL), 5000));
  if (app.isPackaged) { setTimeout(() => checkUpdates(false), 30000); setInterval(() => checkUpdates(false), 6 * 60 * 60 * 1000); }
});
app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', () => { /* 트레이에 남겨 둠 */ });
