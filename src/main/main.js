// Processo principal do Fluxo.
// Cria a janela, o menu com os atalhos, cuida das páginas (webviews) e
// guarda o estado em disco. Toda a interface vive no renderer.
const {
  app, BrowserWindow, Menu, ipcMain, webContents, session, clipboard, shell, nativeTheme,
} = require('electron');
const path = require('path');
const { Store } = require('./store');

const isMac = process.platform === 'darwin';
const isWin = process.platform === 'win32';
const PARTITION_PREFIX = 'persist:fluxo-';

app.setName('Fluxo');

// ---------- Links vindos de outros apps ----------
// O Fluxo pode ser o navegador padrão. Links de outros apps chegam:
// - no Mac, pelo evento 'open-url' (pode vir antes da janela existir);
// - no Windows/Linux, como argumento do processo (na primeira abertura) ou
//   pela segunda instância, que só repassa o link e fecha.
// Os links ficam numa fila até a interface avisar que está pronta.
const pendingLinks = [];
let uiReady = false;

function linkFromArg(arg) {
  if (typeof arg !== 'string') return null;
  return /^https?:\/\//i.test(arg) ? arg : null;
}

function handleExternalLink(url) {
  if (!url) return;
  if (!uiReady || !win || win.isDestroyed()) {
    pendingLinks.push(url);
    if (app.isReady() && !win) createWindow();
    return;
  }
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  win.webContents.send('external-url', url);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    const links = argv.map(linkFromArg).filter(Boolean);
    if (links.length) links.forEach(handleExternalLink);
    else if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
  });
}
app.on('open-url', (event, url) => { event.preventDefault(); handleExternalLink(url); });
// O Mac só lista como navegador quem também abre arquivos HTML. Por segurança
// as páginas não carregam arquivos locais, então por ora só trazemos a janela.
app.on('open-file', (event) => { event.preventDefault(); if (win) win.show(); });
if (!isMac) process.argv.slice(1).map(linkFromArg).filter(Boolean).forEach((u) => pendingLinks.push(u));

// ---------- Navegador padrão ----------
// Em desenvolvimento (npm start) o registro aponta para o Electron com o
// caminho do projeto; no app instalado, para o próprio Fluxo.
function protocolArgs() {
  return process.defaultApp && process.argv.length >= 2 ? [process.execPath, [path.resolve(process.argv[1])]] : [];
}
function isDefaultBrowser() {
  return ['http', 'https'].every((p) => app.isDefaultProtocolClient(p, ...protocolArgs()));
}
function makeDefaultBrowser() {
  if (isWin) {
    // No Windows 10/11 o próprio sistema precisa confirmar: abrimos a tela
    // de aplicativos padrão já no Fluxo (registrado pelo instalador).
    shell.openExternal('ms-settings:defaultapps?registeredAppUser=Fluxo').catch(() => shell.openExternal('ms-settings:defaultapps'));
    return;
  }
  // No Mac, o sistema mostra um aviso pedindo para confirmar a troca.
  for (const p of ['http', 'https']) app.setAsDefaultProtocolClient(p, ...protocolArgs());
}

// Alguns sites recusam o "Electron" no user agent (ex.: login do Google).
// Usamos o user agent do Chromium puro.
function cleanUA(ua) {
  return ua.replace(/\s?Electron\/\S+/i, '').replace(/\s?fluxo-browser\/\S+/i, '').replace(/\s?Fluxo\/\S+/i, '');
}
app.userAgentFallback = cleanUA(app.userAgentFallback);
app.on('session-created', (s) => s.setUserAgent(cleanUA(s.getUserAgent())));

// ---------- Atalhos ----------
// Um só lugar define os atalhos: o menu usa para os aceleradores e as páginas
// usam para interceptar a tecla antes do site (assim ⌘W funciona mesmo com o
// foco dentro da página).
const SHORTCUTS = [
  { id: 'new-tab', label: 'Nova aba', key: 't' },
  { id: 'open-location', label: 'Editar endereço', key: 'l' },
  { id: 'command-bar', label: 'Comandos', key: 'k' },
  { id: 'archive-tab', label: 'Arquivar aba', key: 'w' },
  { id: 'restore-last', label: 'Reabrir última arquivada', key: 't', shift: true },
  { id: 'toggle-sidebar', label: 'Mostrar/esconder barra lateral', key: 's' },
  { id: 'split', label: 'Split view / mais um painel', key: '\\' },
  { id: 'pin-tab', label: 'Fixar/desafixar aba', key: 'd' },
  { id: 'favorite-tab', label: 'Favoritar aba', key: 'd', shift: true },
  { id: 'copy-url', label: 'Copiar endereço', key: 'c', shift: true },
  { id: 'find', label: 'Buscar na página', key: 'f' },
  { id: 'reload', label: 'Recarregar', key: 'r' },
  { id: 'back', label: 'Voltar', key: '[' },
  { id: 'forward', label: 'Avançar', key: ']' },
  { id: 'zoom-in', label: 'Aumentar zoom', key: '=' },
  { id: 'zoom-out', label: 'Diminuir zoom', key: '-' },
  { id: 'zoom-reset', label: 'Zoom normal', key: '0' },
  { id: 'next-space', label: 'Próximo Space', key: 'ArrowRight', alt: true },
  { id: 'prev-space', label: 'Space anterior', key: 'ArrowLeft', alt: true },
  { id: 'archive-today', label: 'Arquivar abas de hoje', key: 'k', shift: true },
  { id: 'devtools', label: 'Ferramentas do desenvolvedor da página', key: 'i', alt: true },
  ...Array.from({ length: 9 }, (_, i) => ({ id: 'space-' + (i + 1), label: 'Space ' + (i + 1), key: String(i + 1), hidden: true })),
];

const ACCEL_KEYS = { '\\': '\\', '[': '[', ']': ']', '=': '=', '-': '-', ArrowRight: 'Right', ArrowLeft: 'Left' };
function accelerator(s) {
  const parts = ['CmdOrCtrl'];
  if (s.alt) parts.push('Alt');
  if (s.shift) parts.push('Shift');
  parts.push(ACCEL_KEYS[s.key] || s.key.toUpperCase());
  return parts.join('+');
}

function matchShortcut(input) {
  if (input.type !== 'keyDown') return null;
  const mod = isMac ? input.meta : input.control;
  if (!mod) return null;
  if (isMac && input.control) return null;
  const key = (input.key || '').length === 1 ? input.key.toLowerCase() : input.key;
  // Com Shift, algumas teclas mudam de caractere; o "code" resolve.
  const code = input.code || '';
  return SHORTCUTS.find((s) => {
    if (!!s.shift !== !!input.shift || !!s.alt !== !!input.alt) return false;
    if (key === s.key) return true;
    if (/^Digit\d$/.test(code) && s.key === code.slice(5)) return true;
    if (/^Key[A-Z]$/.test(code) && s.key === code.slice(3).toLowerCase()) return true;
    if (s.key === '\\' && code === 'Backslash') return true;
    if (s.key === '=' && (code === 'Equal' || key === '+')) return true;
    return false;
  }) || null;
}

// ---------- Janela ----------
let win = null;
const store = new Store(app.getPath('userData'));

function sendCmd(id, arg) {
  if (win && !win.isDestroyed()) win.webContents.send('cmd', id, arg);
}

function buildMenu() {
  const visible = SHORTCUTS.filter((s) => !s.hidden);
  const item = (s) => ({ label: s.label, accelerator: accelerator(s), click: () => sendCmd(s.id) });
  const byId = (id) => item(visible.find((s) => s.id === id) || SHORTCUTS.find((s) => s.id === id));
  const template = [
    ...(isMac ? [{
      label: 'Fluxo',
      submenu: [
        { role: 'about', label: 'Sobre o Fluxo' },
        { type: 'separator' },
        { label: 'Tornar o Fluxo o navegador padrão', click: () => makeDefaultBrowser() },
        { type: 'separator' },
        { role: 'hide', label: 'Ocultar Fluxo' },
        { role: 'hideOthers', label: 'Ocultar outros' },
        { role: 'unhide', label: 'Mostrar tudo' },
        { type: 'separator' },
        { role: 'quit', label: 'Sair do Fluxo' },
      ],
    }] : []),
    {
      label: 'Arquivo',
      submenu: [
        byId('new-tab'), byId('open-location'), byId('command-bar'), { type: 'separator' },
        byId('archive-tab'), byId('restore-last'), byId('archive-today'),
        { label: 'Abrir arquivo', click: () => sendCmd('open-archive') },
        { label: 'Novo Space', click: () => sendCmd('new-space') },
        ...(isMac ? [] : [
          { type: 'separator' },
          { label: 'Tornar o Fluxo o navegador padrão', click: () => makeDefaultBrowser() },
          { type: 'separator' }, { role: 'quit', label: 'Sair' },
        ]),
      ],
    },
    {
      label: 'Editar',
      submenu: [
        { role: 'undo', label: 'Desfazer' }, { role: 'redo', label: 'Refazer' }, { type: 'separator' },
        { role: 'cut', label: 'Recortar' }, { role: 'copy', label: 'Copiar' }, { role: 'paste', label: 'Colar' },
        { role: 'selectAll', label: 'Selecionar tudo' }, { type: 'separator' },
        byId('find'), byId('copy-url'),
      ],
    },
    {
      label: 'Visualizar',
      submenu: [
        byId('toggle-sidebar'), byId('split'), { type: 'separator' },
        byId('reload'), byId('back'), byId('forward'), { type: 'separator' },
        byId('zoom-in'), byId('zoom-out'), byId('zoom-reset'), { type: 'separator' },
        { role: 'togglefullscreen', label: 'Tela cheia' },
        byId('devtools'),
        { label: 'Ferramentas da interface do Fluxo', accelerator: 'CmdOrCtrl+Alt+Shift+I', click: () => win && win.webContents.openDevTools({ mode: 'detach' }) },
      ],
    },
    {
      label: 'Abas',
      submenu: [byId('pin-tab'), byId('favorite-tab')],
    },
    {
      label: 'Spaces',
      submenu: [
        byId('next-space'), byId('prev-space'), { type: 'separator' },
        ...SHORTCUTS.filter((s) => s.id.startsWith('space-')).map((s) => ({ ...item(s), label: s.label })),
      ],
    },
    { role: 'windowMenu', label: 'Janela' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// Posição fixa dos botões de semáforo do Mac, alinhados com os botões de
// navegação da barra lateral. O macOS volta os botões para o canto quando eles
// são mostrados de novo ou a janela muda de estado, então reaplicamos sempre.
const LIGHTS = { x: 18, y: 20 };
let lightsShown = true;
function placeLights() {
  if (!isMac || !win || win.isDestroyed() || !win.setWindowButtonPosition) return;
  try { win.setWindowButtonPosition(LIGHTS); } catch { /* versão sem suporte */ }
}

function createWindow() {
  nativeTheme.themeSource = 'light';
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 760,
    minHeight: 520,
    show: false,
    title: 'Fluxo',
    backgroundColor: '#E6E8F8',
    ...(isMac ? { titleBarStyle: 'hiddenInset', trafficLightPosition: LIGHTS } : {}),
    ...(!isMac ? { titleBarStyle: 'hidden', titleBarOverlay: { color: '#E6E8F8', symbolColor: '#232A66', height: 44 } } : {}),
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      webviewTag: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: true,
    },
  });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => { win = null; uiReady = false; });
  win.webContents.on('did-start-loading', () => { uiReady = false; });
  for (const ev of ['show', 'focus', 'blur', 'resize', 'leave-full-screen']) win.on(ev, placeLights);
  win.on('enter-full-screen', () => win.webContents.send('fullscreen', true));
  win.on('leave-full-screen', () => win.webContents.send('fullscreen', false));

  // Segurança: toda página roda sem Node, sem preload e num perfil do Fluxo.
  win.webContents.on('will-attach-webview', (event, prefs, params) => {
    delete prefs.preload;
    prefs.nodeIntegration = false;
    prefs.contextIsolation = true;
    prefs.sandbox = true;
    if (!params.partition || !params.partition.startsWith(PARTITION_PREFIX)) event.preventDefault();
    if (params.src && /^(file|javascript):/i.test(params.src)) params.src = 'about:blank';
  });

  // A própria interface nunca navega para fora.
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
}

// ---------- Páginas (webviews) ----------
app.on('web-contents-created', (_e, contents) => {
  if (contents.getType() !== 'webview') return;

  contents.on('before-input-event', (event, input) => {
    const s = matchShortcut(input);
    if (s) {
      event.preventDefault();
      sendCmd(s.id);
      return;
    }
    if (input.type === 'keyDown' && input.key === 'Escape') sendCmd('escape-in-page');
  });

  contents.on('focus', () => win && win.webContents.send('guest-focus', contents.id));

  contents.setWindowOpenHandler(({ url, disposition }) => {
    // Pop-ups de verdade (login com OAuth, por exemplo) precisam de window.opener.
    if (disposition === 'new-window') {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: { width: 520, height: 720, autoHideMenuBar: true, title: 'Fluxo' },
      };
    }
    if (win) win.webContents.send('open-url', { url, wcId: contents.id, background: disposition === 'background-tab' });
    return { action: 'deny' };
  });

  contents.on('context-menu', (_ev, params) => {
    const items = [];
    const send = (id, arg) => () => sendCmd(id, { ...arg, wcId: contents.id });
    if (params.linkURL) {
      items.push(
        { label: 'Abrir link em nova aba', click: send('open-link', { url: params.linkURL }) },
        { label: 'Abrir link em split view', click: send('open-link-split', { url: params.linkURL }) },
        { label: 'Copiar link', click: () => clipboard.writeText(params.linkURL) },
        { type: 'separator' },
      );
    }
    if (params.hasImageContents && params.srcURL) {
      items.push(
        { label: 'Abrir imagem em nova aba', click: send('open-link', { url: params.srcURL }) },
        { label: 'Copiar imagem', click: () => contents.copyImageAt(params.x, params.y) },
        { type: 'separator' },
      );
    }
    if (params.isEditable) {
      items.push({ role: 'cut', label: 'Recortar' }, { role: 'copy', label: 'Copiar' }, { role: 'paste', label: 'Colar' }, { type: 'separator' });
    } else if (params.selectionText) {
      const text = params.selectionText.trim().slice(0, 60);
      items.push(
        { role: 'copy', label: 'Copiar' },
        { label: `Pesquisar “${text}${params.selectionText.length > 60 ? '…' : ''}”`, click: send('search-text', { text: params.selectionText }) },
        { type: 'separator' },
      );
    }
    items.push(
      { label: 'Voltar', enabled: contents.navigationHistory.canGoBack(), click: () => contents.navigationHistory.goBack() },
      { label: 'Avançar', enabled: contents.navigationHistory.canGoForward(), click: () => contents.navigationHistory.goForward() },
      { label: 'Recarregar', click: () => contents.reload() },
      { type: 'separator' },
      { label: 'Inspecionar', click: () => contents.inspectElement(params.x, params.y) },
    );
    Menu.buildFromTemplate(items).popup({ window: win });
  });
});

// ---------- IPC ----------
ipcMain.handle('state:load', () => store.load());
ipcMain.on('state:save', (_e, data) => store.save(data));

ipcMain.handle('menu:popup', (_e, items) => new Promise((resolve) => {
  let chosen = null;
  const build = (list) => list.map((it) => (it.type === 'separator'
    ? { type: 'separator' }
    : {
      label: it.label,
      enabled: it.enabled !== false,
      ...(it.submenu ? { submenu: build(it.submenu) } : { click: () => { chosen = it.id; } }),
    }));
  Menu.buildFromTemplate(build(items)).popup({ window: win, callback: () => setTimeout(() => resolve(chosen), 0) });
}));

ipcMain.on('win:theme', (_e, { bg, fg }) => {
  if (!win) return;
  win.setBackgroundColor(bg);
  placeLights();
  if (!isMac && win.setTitleBarOverlay) {
    try { win.setTitleBarOverlay({ color: bg, symbolColor: fg }); } catch { /* sem overlay */ }
  }
});

ipcMain.on('win:lights', (_e, show) => {
  if (!isMac || !win || !win.setWindowButtonVisibility) return;
  if (show === lightsShown) { placeLights(); return; }
  lightsShown = show;
  win.setWindowButtonVisibility(show);
  // Mostrar de novo devolve os botões ao canto padrão: reposiciona na hora.
  placeLights();
});

ipcMain.on('guest:devtools', (_e, id) => {
  const wc = webContents.fromId(id);
  if (wc) wc.openDevTools({ mode: 'detach' });
});

ipcMain.on('clipboard:write', (_e, text) => clipboard.writeText(String(text || '')));
ipcMain.on('shell:open', (_e, url) => { if (/^https?:/i.test(url)) shell.openExternal(url); });

ipcMain.handle('profile:clear', async (_e, profileId) => {
  if (!/^[\w-]+$/.test(profileId)) return false;
  const s = session.fromPartition(PARTITION_PREFIX + profileId);
  await s.clearStorageData();
  await s.clearCache();
  return true;
});

ipcMain.handle('app:info', () => ({ platform: process.platform, version: app.getVersion(), partitionPrefix: PARTITION_PREFIX }));

// A interface carregou o estado e já pode abrir os links que chegaram antes.
ipcMain.on('ui:ready', () => {
  uiReady = true;
  const links = pendingLinks.splice(0);
  for (const url of links) win.webContents.send('external-url', url);
});
ipcMain.handle('browser:is-default', () => isDefaultBrowser());
ipcMain.on('browser:make-default', () => makeDefaultBrowser());

// ---------- Ciclo de vida ----------
app.whenReady().then(() => {
  if (!gotLock) return;
  buildMenu();
  createWindow();
  app.on('activate', () => { if (!win) createWindow(); });
});

app.on('before-quit', () => store.flush());
app.on('window-all-closed', () => {
  store.flush();
  if (!isMac) app.quit();
});
