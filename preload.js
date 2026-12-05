// 앱 안 화면에 '앱으로 실행 중' 표시만 넘김 (비밀번호·키는 다루지 않음)
const { contextBridge } = require('electron');
contextBridge.exposeInMainWorld('frontierApp', { isApp: true, version: process.env.npm_package_version || '' });
