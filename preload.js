// 앱 안 화면과 앱(메인)이 주고받는 최소 통로. 비밀번호·키는 다루지 않음
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('frontierApp', {
  isApp: true,
  openMain: () => ipcRenderer.send('fa:open-main'),
  onCount: (fn) => ipcRenderer.on('fa:count', (_e, n) => fn(n)),
  onDing: (fn) => ipcRenderer.on('fa:ding', () => fn()),
  ready: () => ipcRenderer.send('fa:mini-ready')
});
