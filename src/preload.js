// Ponte mínima e segura entre a interface (renderer) e o processo principal.
const { contextBridge, ipcRenderer } = require('electron');

// Define o elemento <browser-action-list> (ícones e popups das extensões).
try {
  require('electron-chrome-extensions/browser-action').injectBrowserAction();
} catch (err) {
  console.warn('[fluxo] ícones de extensões indisponíveis:', err);
}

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
  checkUpdates: () => ipcRenderer.invoke('update:check'),
  updateState: () => ipcRenderer.invoke('update:state'),
  restartToUpdate: () => ipcRenderer.send('update:restart'),
  openReleases: () => ipcRenderer.send('update:releases'),
  onUpdateState: on('update-state'),
  onExternalUrl: on('external-url'),
  // Extensões, bloqueador e importação
  extProfiles: (list) => ipcRenderer.invoke('ext:profiles', list),
  extList: (profileId) => ipcRenderer.invoke('ext:list', profileId),
  extInstallFolder: (profileId) => ipcRenderer.invoke('ext:install-folder', profileId),
  extRemove: (profileId, id) => ipcRenderer.invoke('ext:remove', profileId, id),
  extActive: (wcId) => ipcRenderer.send('ext:active', wcId),
  extAnswer: (reqId, res) => ipcRenderer.send('ext:answer', reqId, res),
  setAdblock: (profileId, on) => ipcRenderer.invoke('adblock:set', profileId, on),
  importSources: () => ipcRenderer.invoke('import:sources'),
  importRun: (opts) => ipcRenderer.invoke('import:run', opts),
  onExtRequest: on('ext-request'),
  onExtChanged: on('ext-changed'),
  onExtPopup: on('ext-popup'),
  onCommand: on('cmd'),
  onGuestFocus: on('guest-focus'),
  onOpenUrl: on('open-url'),
  onFullscreen: on('fullscreen'),
  onDownload: on('download'),
});
