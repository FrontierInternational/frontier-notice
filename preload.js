// 앱 안 화면과 앱(메인)이 주고받는 최소 통로. 비밀번호·키는 다루지 않음
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('frontierApp', {
  isApp: true,
  proto: true, // v1.0.11: 홈페이지 🔔알림 버튼으로 이 앱을 열 수 있음
  openMain: () => ipcRenderer.send('fa:open-main'),
  onCount: (fn) => ipcRenderer.on('fa:count', (_e, n) => fn(n)),
  onDing: (fn) => ipcRenderer.on('fa:ding', (_e, v) => fn(v)),
  togglePin: () => ipcRenderer.send('fa:pin-toggle'),
  onPin: (fn) => ipcRenderer.on('fa:pin', (_e, on) => fn(!!on)),
  setLang: (l) => ipcRenderer.send('fa:lang', String(l || '')),
  onLang: (fn) => ipcRenderer.on('fa:lang', (_e, l) => fn(l)),
  setMiniWidth: (w) => ipcRenderer.send('fa:mini-width', Number(w) || 0),
  dragStart: () => ipcRenderer.send('fa:drag', 'start'),
  dragMove: (dx, dy) => ipcRenderer.send('fa:drag', 'move', Number(dx) || 0, Number(dy) || 0),
  dragEnd: () => ipcRenderer.send('fa:drag', 'end'),
  ready: () => ipcRenderer.send('fa:mini-ready')
});
