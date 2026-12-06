// Bloqueador de anúncios e rastreadores embutido, ligado por perfil.
//
// Por que embutido: o uBlock Origin clássico (Manifest V2) saiu da Chrome Web
// Store, e as versões novas (Manifest V3, como o uBlock Origin Lite) dependem
// de uma API (declarativeNetRequest) que o Electron não tem. Então o Fluxo
// usa o mecanismo do Ghostery, com as mesmas listas (EasyList etc.).
//
// Limite do Electron: só um "ouvinte" de rede por sessão. Com o bloqueador
// ligado, extensões que dependem de chrome.webRequest naquele perfil não
// recebem esses eventos. Gerenciadores de senha não dependem disso para
// preencher logins.
const { app, ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');

let blockerPromise = null;
const enabled = new Map(); // session -> preloadId
let handlersReady = false;

function blocker() {
  if (!blockerPromise) {
    const { ElectronBlocker } = require('@ghostery/adblocker-electron');
    const cache = path.join(app.getPath('userData'), 'adblock-engine.bin');
    blockerPromise = ElectronBlocker.fromPrebuiltAdsAndTracking(fetch, {
      path: cache,
      read: fs.promises.readFile,
      write: fs.promises.writeFile,
    }).catch((err) => {
      console.error('[fluxo] bloqueador: falha ao baixar as listas', err);
      blockerPromise = null;
      throw err;
    });
  }
  return blockerPromise;
}

// A biblioteca registra estes canais uma vez por sessão (e quebra com mais de
// um perfil). Aqui eles são registrados uma vez só e servem todos os perfis.
function registerHandlers(b) {
  if (handlersReady) return;
  handlersReady = true;
  ipcMain.handle('@ghostery/adblocker/inject-cosmetic-filters', (e, url, msg) => (enabled.has(e.sender.session) ? b.onInjectCosmeticFilters(e, url, msg) : undefined));
  ipcMain.handle('@ghostery/adblocker/is-mutation-observer-enabled', (e) => (enabled.has(e.sender.session) ? b.onIsMutationObserverEnabled(e) : false));
}

async function setEnabled(ses, on) {
  if (on === enabled.has(ses)) return true;
  if (!on) {
    ses.webRequest.onHeadersReceived(null);
    ses.webRequest.onBeforeRequest(null);
    const id = enabled.get(ses);
    if (id) ses.unregisterPreloadScript(id);
    enabled.delete(ses);
    return true;
  }
  let b;
  try { b = await blocker(); } catch { return false; }
  if (enabled.has(ses)) return true;
  registerHandlers(b);
  const id = ses.registerPreloadScript({ type: 'frame', filePath: require.resolve('@ghostery/adblocker-electron-preload') });
  ses.webRequest.onHeadersReceived({ urls: ['<all_urls>'] }, (d, cb) => b.onHeadersReceived(d, cb));
  ses.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, (d, cb) => b.onBeforeRequest(d, cb));
  enabled.set(ses, id);
  return true;
}

module.exports = { setEnabled };
