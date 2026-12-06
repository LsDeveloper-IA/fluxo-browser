// Extensões do Chrome, por perfil.
//
// Cada perfil do Fluxo é uma partição (persist:fluxo-<id>) e tem a própria
// pasta de extensões em <userData>/Extensions/<id>. Uma extensão instalada no
// perfil "Trabalho" não enxerga nada do perfil "Pessoal".
//
// O Electron sozinho só entende uma parte das APIs de extensão. Duas
// bibliotecas completam o que falta:
//  - electron-chrome-extensions: chrome.action (ícone e popup), chrome.tabs,
//    chrome.windows, menus de contexto etc.
//  - electron-chrome-web-store: o botão "Usar no Chrome" da Chrome Web Store.
const { app, BrowserWindow, dialog, session: electronSession, webContents } = require('electron');
const fs = require('fs');
const path = require('path');
const { ElectronChromeExtensions } = require('electron-chrome-extensions');
const { installChromeWebStore, uninstallExtension } = require('electron-chrome-web-store');

const PARTITION_PREFIX = 'persist:fluxo-';
const profiles = new Map(); // profileId -> { ses, ext, ready, dir }
const sessionToProfile = new WeakMap();
let deps = { getWindow: () => null, send: () => {} };
let quiet = 0; // > 0 enquanto o próprio Fluxo avisa a biblioteca de uma troca de aba

const validId = (id) => typeof id === 'string' && /^[\w-]+$/.test(id);
const dirOf = (profileId) => path.join(app.getPath('userData'), 'Extensions', profileId);

// Mede o tamanho que o conteúdo do popup pede, como o Chrome faz: largura do
// <body> (ou a largura natural do conteúdo, se o body ocupa a janela toda) e
// altura do conteúdo, respeitando min-height da página.
const MEASURE_POPUP = `(() => {
  const d = document.documentElement, b = document.body;
  if (!b) return null;
  let w = b.getBoundingClientRect().width;
  if (w >= innerWidth - 1) {
    const old = d.style.width;
    d.style.width = 'max-content';
    w = d.getBoundingClientRect().width;
    d.style.width = old;
  }
  const cs = getComputedStyle(b);
  const h = Math.max(
    b.getBoundingClientRect().bottom + (parseFloat(cs.marginBottom) || 0),
    parseFloat(getComputedStyle(d).minHeight) || 0,
  );
  return { w: Math.ceil(w), h: Math.ceil(h) };
})()`;

function setup(options) {
  deps = { ...deps, ...options };
  // Os ícones das extensões (crx://) aparecem na interface, que usa a sessão padrão.
  ElectronChromeExtensions.handleCRXProtocol(electronSession.defaultSession);
}

// Pedidos que a biblioteca faz quando uma extensão chama chrome.tabs.create etc.
// O renderer cria a aba no Space certo e responde com o id da página.
let reqSeq = 0;
const pending = new Map();
function ask(kind, payload, timeout = 15000) {
  const reqId = ++reqSeq;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(reqId); reject(new Error('sem resposta da interface')); }, timeout);
    pending.set(reqId, (res) => { clearTimeout(timer); pending.delete(reqId); resolve(res); });
    deps.send('ext-request', { reqId, kind, ...payload });
  });
}
function answer(reqId, res) {
  const fn = pending.get(reqId);
  if (fn) fn(res);
}

function ensure(profileId) {
  if (!validId(profileId)) return null;
  let p = profiles.get(profileId);
  if (p) return p;
  const ses = electronSession.fromPartition(PARTITION_PREFIX + profileId);
  const dir = dirOf(profileId);
  const ext = new ElectronChromeExtensions({
    session: ses,
    async createTab(details) {
      const res = await ask('create-tab', { profileId, url: details.url || '', active: details.active !== false });
      const wc = res?.wcId && webContents.fromId(res.wcId);
      if (!wc) throw new Error('não foi possível abrir a aba');
      return [wc, deps.getWindow()];
    },
    selectTab(wc) {
      if (quiet) return;
      deps.send('ext-request', { kind: 'select-tab', wcId: wc.id });
    },
    removeTab(wc) {
      deps.send('ext-request', { kind: 'remove-tab', wcId: wc.id });
    },
    createWindow(details) {
      // Ex.: a janela solta do Bitwarden ou o login do 1Password.
      const win = new BrowserWindow({
        width: details.width || 420,
        height: details.height || 640,
        x: details.left,
        y: details.top,
        title: 'Fluxo',
        autoHideMenuBar: true,
        webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false },
      });
      const url = Array.isArray(details.url) ? details.url[0] : details.url;
      if (url) win.loadURL(url).catch(() => {});
      return win;
    },
    removeWindow(win) { if (!win.isDestroyed()) win.close(); },
  });
  ext.on('browser-action-popup-created', (popup) => {
    deps.send('ext-popup');
    // O Chromium quase nunca avisa o tamanho da página do popup no Electron.
    // O popup carrega escondido em 800x600 (o máximo do Chrome), para a página
    // ver espaço de sobra; aqui medimos o conteúdo, ajustamos e mostramos.
    // Repete algumas vezes porque muitas extensões montam a tela depois.
    let last = '';
    const fit = async () => {
      if (popup.isDestroyed() || !popup.browserWindow || popup.lastPreferredSize) return;
      try {
        const r = await popup.browserWindow.webContents.executeJavaScript(MEASURE_POPUP);
        if (popup.isDestroyed() || !r) return;
        const key = r.w + 'x' + r.h;
        if (key !== last) {
          last = key;
          popup.setSize({ width: r.w, height: r.h });
          popup.updatePosition();
        }
        if (popup.hidden) popup.show();
      } catch { /* popup fechou */ }
    };
    popup.whenReady().then(() => {
      if (!popup.hidden) return; // o Chromium já deu o tamanho
      for (const t of [80, 400, 1000, 2000]) setTimeout(fit, t);
    });
  });
  sessionToProfile.set(ses, profileId);
  p = { ses, ext, dir, ready: null };
  p.ready = installChromeWebStore({
    session: ses,
    extensionsPath: dir,
    allowUnpackedExtensions: true,
    autoUpdate: true,
    async beforeInstall({ localizedName, manifest, browserWindow }) {
      const name = localizedName || manifest?.name || 'esta extensão';
      const { response } = await dialog.showMessageBox(browserWindow || deps.getWindow(), {
        type: 'question',
        buttons: ['Adicionar', 'Cancelar'],
        defaultId: 0,
        cancelId: 1,
        message: `Adicionar “${name}” ao Fluxo?`,
        detail: [incompatibility(manifest) && `Atenção: ${incompatibility(manifest)}`,
          'Ela fica só neste perfil. Os outros Spaces com perfis diferentes não a enxergam.'].filter(Boolean).join('\n\n'),
      });
      if (response === 0) setTimeout(() => deps.send('ext-changed', profileId), 1500);
      return { action: response === 0 ? 'allow' : 'deny' };
    },
  }).catch((err) => console.error('[fluxo] extensões:', err)).then(() => {
    keepWorkers(p);
    deps.send('ext-changed', profileId);
  });
  profiles.set(profileId, p);
  return p;
}

// O "background" das extensões MV3 é um service worker. A biblioteca não sabe
// acordá-lo para entregar eventos, então o Fluxo o mantém de pé: tenta logo
// depois de carregar (na abertura do app às vezes falha) e confere de tempos
// em tempos.
async function startAll(p) {
  const running = new Set(Object.values(p.ses.serviceWorkers.getAllRunning()).map((w) => w.scope));
  for (const e of p.ses.extensions.getAllExtensions()) {
    if (e.manifest.manifest_version !== 3 || !e.manifest.background?.service_worker) continue;
    const scope = `chrome-extension://${e.id}/`;
    if (!running.has(scope)) await p.ses.serviceWorkers.startWorkerForScope(scope).catch(() => {});
  }
}
function keepWorkers(p) {
  if (p.keepTimer) return;
  [400, 1500, 4000].forEach((ms) => setTimeout(() => startAll(p), ms));
  p.keepTimer = setInterval(() => startAll(p), 20000);
}

// Resolve quando as extensões do perfil já estão carregadas (ou depois de um
// tempo máximo), para a primeira página já receber os scripts delas.
function whenReady(profileId, max = 2500) {
  const p = ensure(profileId);
  if (!p) return Promise.resolve(false);
  return Promise.race([p.ready.then(() => true), new Promise((r) => setTimeout(() => r(false), max))]);
}

function profileOfContents(wc) {
  try { return sessionToProfile.get(wc.session) || null; } catch { return null; }
}

// Toda página nova de um perfil entra na lista de abas que as extensões enxergam.
function trackTab(wc) {
  const pid = profileOfContents(wc);
  const p = pid && profiles.get(pid);
  const win = deps.getWindow();
  if (!p || !win) return;
  quiet++;
  try { p.ext.addTab(wc, win); } catch (err) { console.warn('[fluxo] addTab', err); } finally { quiet--; }
}

// A interface avisa qual aba está em foco (para o popup agir nela).
function setActive(wcId) {
  const wc = wcId && webContents.fromId(wcId);
  if (!wc || wc.isDestroyed()) return;
  const pid = profileOfContents(wc);
  const p = pid && profiles.get(pid);
  if (!p) return;
  quiet++;
  try { p.ext.selectTab(wc); } catch { /* aba ainda não registrada */ } finally { quiet--; }
}

function contextMenuItems(wc, params) {
  const pid = profileOfContents(wc);
  const p = pid && profiles.get(pid);
  if (!p) return [];
  try { return p.ext.getContextMenuItems(wc, params); } catch { return []; }
}

function iconOf(ext) {
  const icons = ext.manifest?.icons || {};
  const sizes = Object.keys(icons).map(Number).sort((a, b) => a - b);
  const best = sizes.find((s) => s >= 32) || sizes[sizes.length - 1];
  if (!best) return '';
  try {
    const file = path.join(ext.path, icons[best]);
    const buf = fs.readFileSync(file);
    const type = file.endsWith('.svg') ? 'image/svg+xml' : 'image/png';
    return `data:${type};base64,${buf.toString('base64')}`;
  } catch { return ''; }
}

function localized(ext, value) {
  // Nomes como "__MSG_appName__" vêm do arquivo de traduções da extensão.
  const m = /^__MSG_(\w+)__$/.exec(value || '');
  if (!m) return value;
  const locales = [app.getLocale().replace('-', '_'), app.getLocale().split('-')[0], ext.manifest?.default_locale, 'en'].filter(Boolean);
  for (const loc of locales) {
    try {
      const msgs = JSON.parse(fs.readFileSync(path.join(ext.path, '_locales', loc, 'messages.json'), 'utf8'));
      const hit = Object.entries(msgs).find(([k]) => k.toLowerCase() === m[1].toLowerCase());
      if (hit) return hit[1].message;
    } catch { /* próxima língua */ }
  }
  return value;
}

// Recursos de extensão que o Electron não tem. Extensões que dependem deles
// instalam, mas não funcionam (ex.: uBlock Origin Lite e outros bloqueadores
// MV3 usam declarativeNetRequest). Avisamos em vez de deixar o popup em branco.
function incompatibility(manifest) {
  const perms = manifest?.permissions || [];
  if (perms.some((x) => String(x).startsWith('declarativeNetRequest'))) {
    return 'Usa um recurso de bloqueio (declarativeNetRequest) que o Fluxo ainda não tem, então pode não funcionar. Para anúncios, use o bloqueador embutido.';
  }
  return '';
}

async function list(profileId) {
  const p = ensure(profileId);
  if (!p) return [];
  await p.ready;
  return p.ses.extensions.getAllExtensions().map((e) => {
    const action = e.manifest.action || e.manifest.browser_action;
    const options = e.manifest.options_ui?.page || e.manifest.options_page;
    return {
      id: e.id,
      name: localized(e, e.manifest.name) || e.name,
      version: e.version,
      icon: iconOf(e),
      hasAction: !!action,
      options: options ? `chrome-extension://${e.id}/${options.replace(/^\//, '')}` : '',
      mv: e.manifest.manifest_version,
      warning: incompatibility(e.manifest),
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

async function startWorker(ses, ext) {
  if (ext?.manifest?.manifest_version === 3 && ext.manifest.background?.service_worker) {
    await ses.serviceWorkers.startWorkerForScope(`chrome-extension://${ext.id}/`).catch(() => {});
  }
}

// Instala a cópia de uma pasta (extensão "descompactada", modo desenvolvedor).
async function installFolder(profileId, folder) {
  const p = ensure(profileId);
  if (!p) return { ok: false, error: 'Perfil inválido' };
  await p.ready;
  if (!folder) {
    const r = await dialog.showOpenDialog(deps.getWindow(), {
      title: 'Escolha a pasta da extensão (com o manifest.json)',
      properties: ['openDirectory'],
    });
    if (r.canceled || !r.filePaths[0]) return { ok: false, canceled: true };
    folder = r.filePaths[0];
  }
  let manifest;
  try { manifest = JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8')); } catch {
    return { ok: false, error: 'Essa pasta não tem um manifest.json de extensão.' };
  }
  const slug = (path.basename(folder).replace(/[^\w.-]+/g, '-') || 'extensao').slice(0, 60);
  const dest = path.join(p.dir, 'unpacked', slug);
  await fs.promises.rm(dest, { recursive: true, force: true });
  await fs.promises.mkdir(path.dirname(dest), { recursive: true });
  await fs.promises.cp(folder, dest, { recursive: true });
  try {
    const ext = await p.ses.extensions.loadExtension(dest);
    await startWorker(p.ses, ext);
    keepWorkers(p);
    deps.send('ext-changed', profileId);
    return { ok: true, name: localized(ext, manifest.name) };
  } catch (err) {
    await fs.promises.rm(dest, { recursive: true, force: true });
    return { ok: false, error: String(err.message || err) };
  }
}

// Copia extensões já instaladas em outro navegador (pastas <id>/<versão>).
async function importFrom(profileId, extensionsDir) {
  const p = ensure(profileId);
  if (!p) return { added: [], failed: [] };
  await p.ready;
  const added = [];
  const failed = [];
  let ids = [];
  try { ids = await fs.promises.readdir(extensionsDir); } catch { return { added, failed }; }
  for (const id of ids) {
    if (!/^[a-p]{32}$/.test(id) || p.ses.extensions.getExtension(id)) continue;
    let versions = [];
    try { versions = (await fs.promises.readdir(path.join(extensionsDir, id))).filter((v) => !v.startsWith('.')); } catch { continue; }
    const cmp = (a, b) => {
      const pa = a.split(/[._]/).map(Number);
      const pb = b.split(/[._]/).map(Number);
      for (let i = 0; i < Math.max(pa.length, pb.length); i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
      return 0;
    };
    const version = versions.sort(cmp).pop();
    if (!version) continue;
    const src = path.join(extensionsDir, id, version);
    let manifest;
    try { manifest = JSON.parse(fs.readFileSync(path.join(src, 'manifest.json'), 'utf8')); } catch { continue; }
    const name = manifest.name || id;
    // Sem "key", o Electron daria outro id à extensão e ela perderia o vínculo com a loja.
    if (!manifest.key) { failed.push({ id, name, reason: 'sem chave da loja' }); continue; }
    const dest = path.join(p.dir, id, version);
    try {
      await fs.promises.mkdir(path.dirname(dest), { recursive: true });
      await fs.promises.cp(src, dest, { recursive: true });
      // Arquivos de assinatura do Chrome não servem aqui e às vezes atrapalham.
      await fs.promises.rm(path.join(dest, '_metadata'), { recursive: true, force: true });
      const ext = await p.ses.extensions.loadExtension(dest);
      await startWorker(p.ses, ext);
      added.push({ id, name: localized(ext, name) });
    } catch (err) {
      await fs.promises.rm(path.join(p.dir, id), { recursive: true, force: true }).catch(() => {});
      failed.push({ id, name, reason: String(err.message || err).slice(0, 140) });
    }
  }
  if (added.length) deps.send('ext-changed', profileId);
  return { added, failed };
}

async function remove(profileId, id) {
  const p = ensure(profileId);
  if (!p || !/^[a-p]{32}$/.test(id)) return false;
  await p.ready;
  const ext = p.ses.extensions.getExtension(id);
  if (!ext) return false;
  const inStore = path.resolve(ext.path).startsWith(path.resolve(p.dir, id) + path.sep);
  if (inStore) {
    await uninstallExtension(id, { session: p.ses, extensionsPath: p.dir }).catch(() => p.ses.extensions.removeExtension(id));
  } else {
    p.ses.extensions.removeExtension(id);
    if (path.resolve(ext.path).startsWith(path.resolve(p.dir) + path.sep)) {
      await fs.promises.rm(ext.path, { recursive: true, force: true }).catch(() => {});
    }
  }
  deps.send('ext-changed', profileId);
  return true;
}

// Ao excluir um perfil, as extensões dele vão junto.
async function dropProfile(profileId) {
  if (!validId(profileId)) return;
  const p = profiles.get(profileId);
  if (p) for (const e of p.ses.extensions.getAllExtensions()) p.ses.extensions.removeExtension(e.id);
  await fs.promises.rm(dirOf(profileId), { recursive: true, force: true }).catch(() => {});
}

module.exports = {
  PARTITION_PREFIX, setup, ensure, whenReady, trackTab, setActive, contextMenuItems, list, installFolder, importFrom, remove, dropProfile, answer, profileOfContents,
};
