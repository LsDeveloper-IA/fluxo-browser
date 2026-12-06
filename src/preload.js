// Ponte mínima e segura entre a interface (renderer) e o processo principal.
const { contextBridge, ipcRenderer } = require('electron');

const on = (channel) => (fn) => {
  const handler = (_e, ...args) => fn(...args);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

contextBridge.exposeInMainWorld('fluxo', {
  platform: process.platform,
  loadState: () => ipcRenderer.invoke('state:load'),
  saveState: (data) => ipcRenderer.send('state:save', data),
  saveStateNow: (data) => ipcRenderer.send('state:save-now', data),
  downloadAction: (id, action) => ipcRenderer.send('download:action', id, action),
  openDownload: (p) => ipcRenderer.invoke('download:open', p),
  showDownload: (p) => ipcRenderer.invoke('download:show', p),
  openDownloadsFolder: () => ipcRenderer.send('download:folder'),
  downloadsExist: (paths) => ipcRenderer.invoke('download:exists', paths),
  popupMenu: (items) => ipcRenderer.invoke('menu:popup', items),
  setTheme: (theme) => ipcRenderer.send('win:theme', theme),
  setTrafficLights: (show) => ipcRenderer.send('win:lights', !!show),
  openDevTools: (wcId) => ipcRenderer.send('guest:devtools', wcId),
  copyText: (text) => ipcRenderer.send('clipboard:write', text),
  clearProfile: (id) => ipcRenderer.invoke('profile:clear', id),
  info: () => ipcRenderer.invoke('app:info'),
  uiReady: () => ipcRenderer.send('ui:ready'),
  isDefaultBrowser: () => ipcRenderer.invoke('browser:is-default'),
  makeDefaultBrowser: () => ipcRenderer.send('browser:make-default'),
  onExternalUrl: on('external-url'),
  onCommand: on('cmd'),
  onGuestFocus: on('guest-focus'),
  onOpenUrl: on('open-url'),
  onFullscreen: on('fullscreen'),
  onDownload: on('download'),
});
