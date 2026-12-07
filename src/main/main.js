// Processo principal do Fluxo.
// Cria a janela, o menu com os atalhos, cuida das páginas (webviews) e
// guarda o estado em disco. Toda a interface vive no renderer.
const {
  app, BrowserWindow, Menu, MenuItem, ipcMain, webContents, session, clipboard, shell, nativeTheme, screen,
} = require('electron');
const fs = require('fs');
const path = require('path');
const { Store } = require('./store');
const extensions = require('./extensions');
const adblock = require('./adblock');
const importer = require('./importer');
const updater = require('./updater');

const isMac = process.platform === 'darwin';
const isWin = process.platform === 'win32';
const PARTITION_PREFIX = 'persist:fluxo-';

app.setName('Fluxo');

// Um erro solto no processo principal (ex.: o programa auxiliar de uma
// extensão fecha no meio da conversa) não pode derrubar o app nem abrir o
// diálogo de erro do Electron. Fica registrado em <Logs>/Fluxo/erros.log.
function logError(kind, err) {
  const line = `[${new Date().toISOString()}] ${kind}: ${(err && err.stack) || err}\n`;
  console.error('[fluxo]', line.trim());
  try {
    const file = path.join(app.getPath('logs'), 'erros.log');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, line);
  } catch { /* sem onde gravar */ }
}
process.on('uncaughtException', (err) => logError('uncaughtException', err));
process.on('unhandledRejection', (reason) => logError('unhandledRejection', reason));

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
    else revealWindow();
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
  { id: 'find-next', label: 'Próximo resultado', key: 'g' },
  { id: 'find-prev', label: 'Resultado anterior', key: 'g', shift: true },
  { id: 'history', label: 'Histórico', key: 'y' },
  { id: 'downloads', label: 'Downloads', key: 'j', shift: true },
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
const winStore = new Store(app.getPath('userData'), 'fluxo-window.json');
// Cores do tema da última vez: a janela já nasce com elas, sem piscar a cor
// clara antes da interface aparecer (no Vidro escuro isso destoava muito).
const lookStore = new Store(app.getPath('userData'), 'fluxo-look.json');
const look = { bg: '#E6E8F8', fg: '#232A66', dark: false, ...(lookStore.load() || {}) };
const okColor = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);

// ---------- Sessão: histórico de cada aba ----------
// O estado das abas (Spaces, fixadas, split) é salvo pela interface. Aqui
// guardamos o que só o Chromium sabe: o Voltar/Avançar de cada aba, a posição
// de rolagem e o que estava digitado nos formulários. Ao reabrir o app, a aba
// volta exatamente onde estava.
const navStore = new Store(app.getPath('userData'), 'fluxo-tabs.json');
const navData = navStore.load() || {};
const guestTabs = new Map(); // webContents id -> tabId
const attachQueue = [];
const NAV_MAX_ENTRIES = 30;
const NAV_MAX_STATE = 64 * 1024;
// Endereço inicial que a interface dá a cada página: diz qual é a aba, o
// endereço e se ela deve voltar com o histórico salvo.
const TAB_SRC = /^about:blank#fluxo-tab=([\w-]+)&r=([01])&url=(.*)$/;
const scrolls = new Map(); // tabId -> posição de rolagem da página atual
let quitting = false;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Lê a rolagem num "mundo isolado": a página não vê nem interfere.
async function captureScroll() {
  await Promise.all([...guestTabs].map(async ([wcId, tid]) => {
    const wc = webContents.fromId(wcId);
    if (!wc || wc.isDestroyed() || wc.isLoading()) return;
    try {
      const y = await Promise.race([wc.executeJavaScriptInIsolatedWorld(1999, [{ code: 'Math.round(scrollY)' }]), wait(500)]);
      if (typeof y === 'number') scrolls.set(tid, { y, url: wc.getURL() });
    } catch { /* página fechando */ }
  }));
}

function restoreScroll(guest, y) {
  if (!(y > 0)) return;
  const go = () => {
    if (guest.isDestroyed()) return;
    guest.executeJavaScriptInIsolatedWorld(1999, [{ code: `scrollY < ${y} - 4 && scrollTo(0, ${y})` }]).catch(() => {});
  };
  go();
  // Páginas que montam o conteúdo depois do carregamento: tenta de novo.
  setTimeout(go, 700);
  setTimeout(go, 2000);
}

function captureNav() {
  const live = new Set(Object.keys(store.last?.tabs || {}));
  for (const [wcId, tid] of guestTabs) {
    const wc = webContents.fromId(wcId);
    if (!wc || wc.isDestroyed()) { guestTabs.delete(wcId); continue; }
    try {
      const h = wc.navigationHistory;
      let entries = h.getAllEntries();
      let index = h.getActiveIndex();
      if (!entries.length || index < 0) continue;
      const start = Math.max(0, Math.min(index - NAV_MAX_ENTRIES + 5, entries.length - NAV_MAX_ENTRIES));
      entries = entries.slice(start, start + NAV_MAX_ENTRIES).map((e) => ({
        url: e.url, title: e.title, ...(e.pageState && e.pageState.length <= NAV_MAX_STATE ? { pageState: e.pageState } : {}),
      }));
      index -= start;
      const sc = scrolls.get(tid);
      const scroll = sc && sc.url === wc.getURL() ? sc.y : 0;
      if (entries.every((e) => /^https?:/i.test(e.url) || e.url.startsWith('about:'))) navData[tid] = { entries, index, scroll };
    } catch { /* página fechando */ }
  }
  // Abas que não existem mais saem do arquivo.
  if (live.size) for (const tid of Object.keys(navData)) if (!live.has(tid)) delete navData[tid];
  navStore.save(navData);
}
setInterval(() => captureScroll().finally(captureNav), 15 * 1000).unref?.();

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
        { label: 'Procurar atualizações…', click: () => { sendCmd('check-updates'); } },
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
        byId('find'), byId('find-next'), byId('find-prev'), byId('copy-url'),
      ],
    },
    {
      label: 'Visualizar',
      submenu: [
        byId('toggle-sidebar'), byId('split'), byId('history'), byId('downloads'), { type: 'separator' },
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

// Tamanho e posição da janela voltam como estavam. Se o monitor onde ela
// estava sumiu, abre no tamanho salvo, centralizada no monitor principal.
function savedBounds() {
  try { return checkBounds(winStore.load()); } catch (err) {
    console.error('[fluxo] posição da janela inválida:', err);
    return { width: 1440, height: 900 };
  }
}
function checkBounds(b) {
  if (!b || !(b.width > 300) || !(b.height > 300)) return { width: 1440, height: 900 };
  const fits = typeof b.x === 'number' && screen.getAllDisplays().some(({ workArea: a }) => (
    b.x < a.x + a.width - 80 && b.x + b.width > a.x + 80 && b.y >= a.y - 20 && b.y < a.y + a.height - 80));
  if (fits) return b;
  // O monitor onde ela estava sumiu: tamanho salvo, cabendo no monitor principal.
  const a = screen.getPrimaryDisplay().workArea;
  return { width: Math.min(b.width, a.width), height: Math.min(b.height, a.height), maximized: b.maximized };
}

function trackBounds(initial) {
  let normal = 'x' in initial ? initial : win.getBounds();
  const save = () => {
    if (!win || win.isDestroyed()) return;
    const max = win.isMaximized();
    const full = win.isFullScreen();
    // Maximizada ou em tela cheia: guarda o tamanho "normal" para quando sair.
    if (!max && !full && !win.isMinimized()) normal = win.getBounds();
    const b = normal;
    winStore.save({ x: b.x, y: b.y, width: b.width, height: b.height, maximized: max, fullscreen: full });
  };
  for (const ev of ['resize', 'move', 'maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen']) win.on(ev, save);
  // Fechar a janela: lê a rolagem das abas antes (no máximo 0,7 s). Ao sair
  // do app isso já foi feito no before-quit.
  let closing = false;
  win.on('close', (e) => {
    save();
    winStore.flush();
    if (closing || quitting) { captureNav(); navStore.flush(); store.flush(); return; }
    e.preventDefault();
    closing = true;
    sendCmd('save-now');
    const w = win;
    Promise.race([captureScroll(), wait(700)]).finally(() => {
      captureNav();
      navStore.flush();
      if (!w.isDestroyed()) w.close();
    });
  });
}

function createWindow() {
  // Sempre claro: o tema do Fluxo não muda o modo claro/escuro dos sites.
  nativeTheme.themeSource = 'light';
  const bounds = savedBounds();
  win = new BrowserWindow({
    ...('x' in bounds ? { x: bounds.x, y: bounds.y } : {}),
    width: bounds.width,
    height: bounds.height,
    minWidth: 760,
    minHeight: 520,
    show: false,
    title: 'Fluxo',
    backgroundColor: look.bg,
    ...(isMac ? { titleBarStyle: 'hiddenInset', trafficLightPosition: LIGHTS } : {}),
    ...(!isMac ? { titleBarStyle: 'hidden', titleBarOverlay: { color: look.bg, symbolColor: look.fg, height: 44 } } : {}),
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      webviewTag: true,
      contextIsolation: true,
      nodeIntegration: false,
      // A interface é local e confiável; sem sandbox o preload pode carregar
      // o elemento dos ícones de extensões (<browser-action-list>).
      sandbox: false,
      spellcheck: true,
    },
  });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  // A janela aparece quando a interface pinta o primeiro quadro. Se isso não
  // acontecer (interface travada, erro), aparece assim mesmo em 2,5 s: o app
  // nunca fica aberto sem janela. Tela cheia não é restaurada de propósito:
  // no Mac ela abre noutra mesa e parecia que nada tinha aberto.
  const w = win;
  let shown = false;
  const firstShow = () => {
    if (shown || w.isDestroyed()) return;
    shown = true;
    if (bounds.maximized) w.maximize();
    w.show();
    w.focus();
  };
  w.once('ready-to-show', firstShow);
  setTimeout(firstShow, 2500);
  // Se a interface quebrar, recarrega em vez de deixar a janela vazia.
  w.webContents.on('render-process-gone', (_e, d) => {
    console.error('[fluxo] interface caiu:', d.reason);
    if (d.reason !== 'clean-exit' && !w.isDestroyed()) setTimeout(() => !w.isDestroyed() && w.reload(), 300);
  });
  trackBounds(bounds);
  win.on('closed', () => { win = null; });
  for (const ev of ['show', 'focus', 'blur', 'resize', 'leave-full-screen']) win.on(ev, placeLights);
  win.on('enter-full-screen', () => win.webContents.send('fullscreen', true));
  win.on('leave-full-screen', () => win.webContents.send('fullscreen', false));

  // Segurança: toda página roda sem Node, sem preload e num perfil do Fluxo.
  win.webContents.on('will-attach-webview', (event, prefs, params) => {
    delete prefs.preload;
    prefs.nodeIntegration = false;
    prefs.contextIsolation = true;
    prefs.sandbox = true;
    if (!params.partition || !params.partition.startsWith(PARTITION_PREFIX)) { event.preventDefault(); return; }
    const m = TAB_SRC.exec(params.src || '');
    let restore = null;
    if (m) {
      const [, tid, r, url] = m;
      let target = '';
      try { target = decodeURIComponent(url); } catch { /* endereço inválido */ }
      if (r === '1' && navData[tid]) { restore = navData[tid]; params.src = ''; } else params.src = target || 'about:blank';
      attachQueue.push({ tid, restore });
    } else attachQueue.push(null);
    // Liga as extensões do perfil antes da primeira página dele carregar.
    extensions.ensure(params.partition.slice(PARTITION_PREFIX.length));
    if (params.src && /^(file|javascript):/i.test(params.src)) params.src = 'about:blank';
  });
  // Chega na mesma ordem do will-attach-webview: liga a página à aba e, se
  // for o caso, devolve o histórico salvo (Voltar/Avançar, rolagem).
  win.webContents.on('did-attach-webview', (_e, guest) => {
    const job = attachQueue.shift();
    if (!job) return;
    guestTabs.set(guest.id, job.tid);
    guest.once('destroyed', () => guestTabs.delete(guest.id));
    if (job.restore) {
      const { entries, index, scroll } = job.restore;
      guest.navigationHistory.restore({ entries, index }).then(() => restoreScroll(guest, scroll)).catch(() => {
        const last = job.restore.entries[job.restore.index];
        if (last && guest.getURL() === '') guest.loadURL(last.url).catch(() => {});
      });
    }
  });

  // A própria interface nunca navega para fora.
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
}

// ---------- Páginas (webviews) ----------
app.on('web-contents-created', (_e, contents) => {
  if (contents.getType() !== 'webview') return;
  extensions.trackTab(contents);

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
        { label: 'Baixar link', click: () => contents.downloadURL(params.linkURL) },
        { type: 'separator' },
      );
    }
    if (params.hasImageContents && params.srcURL) {
      items.push(
        { label: 'Abrir imagem em nova aba', click: send('open-link', { url: params.srcURL }) },
        { label: 'Copiar imagem', click: () => contents.copyImageAt(params.x, params.y) },
        { label: 'Salvar imagem em Downloads', click: () => contents.downloadURL(params.srcURL) },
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
    const menu = Menu.buildFromTemplate(items);
    const extItems = extensions.contextMenuItems(contents, params);
    if (extItems.length) {
      menu.insert(0, new MenuItem({ type: 'separator' }));
      extItems.slice().reverse().forEach((it) => menu.insert(0, it));
    }
    menu.popup({ window: win });
  });
});

// ---------- Downloads ----------
// Tudo vai direto para a pasta Downloads, sem janela de "Salvar como". Nome
// repetido ganha " (1)", " (2)"... O progresso aparece na barra lateral e no
// ícone do app (Dock no Mac, barra de tarefas no Windows).
const downloads = new Map(); // id -> { item, info }
const reserved = new Set();
let dlSeq = 0;

function safeName(name) {
  const n = String(name || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '').trim();
  return n.slice(0, 180) || 'download';
}

function uniquePath(dir, name) {
  const ext = path.extname(name);
  const base = name.slice(0, name.length - ext.length);
  for (let i = 0; i < 1000; i++) {
    const file = path.join(dir, i ? `${base} (${i})${ext}` : name);
    if (!reserved.has(file) && !fs.existsSync(file)) return file;
  }
  return path.join(dir, `${base} ${Date.now()}${ext}`);
}

function updateProgressBar() {
  if (!win || win.isDestroyed()) return;
  let got = 0;
  let total = 0;
  let active = 0;
  for (const { item } of downloads.values()) {
    if (item.getState() !== 'progressing') continue;
    active++;
    got += item.getReceivedBytes();
    total += item.getTotalBytes();
  }
  if (!active) win.setProgressBar(-1);
  else win.setProgressBar(total > 0 ? Math.min(1, got / total) : 2); // 2 = indeterminado
}

function attachDownloads(s) {
  s.on('will-download', (_e, item) => {
    const id = 'd' + Date.now().toString(36) + (dlSeq++).toString(36);
    const file = uniquePath(app.getPath('downloads'), safeName(item.getFilename()));
    reserved.add(file);
    item.setSavePath(file);
    const info = {
      id, url: item.getURL(), name: path.basename(file), path: file, at: Date.now(),
      state: 'progressing', paused: false, received: 0, total: item.getTotalBytes(),
    };
    downloads.set(id, { item, info });
    const send = () => {
      info.received = item.getReceivedBytes();
      info.total = item.getTotalBytes();
      info.paused = item.isPaused();
      if (win && !win.isDestroyed()) win.webContents.send('download', { ...info });
      updateProgressBar();
    };
    let last = 0;
    item.on('updated', (_ev, state) => {
      info.state = state === 'interrupted' ? 'progressing' : state;
      const now = Date.now();
      if (now - last < 200) return;
      last = now;
      send();
    });
    item.once('done', (_ev, state) => {
      info.state = state; // completed | cancelled | interrupted
      reserved.delete(file);
      send();
      downloads.delete(id);
      updateProgressBar();
      if (state === 'completed' && isMac && app.dock) app.dock.downloadFinished(file);
    });
    send();
  });
}
app.on('session-created', attachDownloads);

ipcMain.on('download:action', (_e, id, action) => {
  const d = downloads.get(id);
  if (!d) return;
  if (action === 'cancel') d.item.cancel();
  if (action === 'pause') d.item.pause();
  if (action === 'resume' && d.item.canResume()) d.item.resume();
});
// Só abre arquivos que o próprio Fluxo baixou para a pasta Downloads.
const inDownloads = (p) => typeof p === 'string' && path.resolve(p).startsWith(path.resolve(app.getPath('downloads')) + path.sep);
ipcMain.handle('download:open', async (_e, p) => {
  if (!inDownloads(p) || !fs.existsSync(p)) return false;
  return (await shell.openPath(p)) === '';
});
ipcMain.handle('download:show', (_e, p) => {
  if (!inDownloads(p)) return false;
  if (fs.existsSync(p)) { shell.showItemInFolder(p); return true; }
  shell.openPath(app.getPath('downloads'));
  return false;
});
ipcMain.on('download:folder', () => shell.openPath(app.getPath('downloads')));
ipcMain.handle('download:exists', (_e, paths) => (Array.isArray(paths) ? paths.map((p) => inDownloads(p) && fs.existsSync(p)) : []));

// ---------- IPC ----------
ipcMain.handle('state:load', () => store.load());
ipcMain.on('state:save', (_e, data) => store.save(data));
ipcMain.on('state:save-now', (_e, data) => { store.save(data); store.flush(); });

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

ipcMain.on('win:theme', (_e, { bg, fg, dark } = {}) => {
  if (!win || !okColor(bg) || !okColor(fg)) return;
  if (bg !== look.bg || fg !== look.fg || !!dark !== look.dark) {
    Object.assign(look, { bg, fg, dark: !!dark });
    lookStore.save(look);
  }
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
  await extensions.dropProfile(profileId);
  return true;
});

// ---------- Extensões, bloqueador e importação ----------
const okProfile = (id) => typeof id === 'string' && /^[\w-]+$/.test(id);
// A interface informa os perfis ao abrir: as extensões de todos já carregam.
// Responde quando as extensões já carregaram, para as páginas abrirem depois.
ipcMain.handle('ext:profiles', async (_e, list) => {
  const ids = [];
  for (const p of Array.isArray(list) ? list : []) {
    if (!okProfile(p?.id)) continue;
    const ctx = extensions.ensure(p.id);
    if (ctx) { adblock.setEnabled(ctx.ses, p.adblock !== false); ids.push(p.id); }
  }
  await Promise.all(ids.map((id) => extensions.whenReady(id)));
  return true;
});
ipcMain.handle('ext:list', (_e, profileId) => (okProfile(profileId) ? extensions.list(profileId) : []));
ipcMain.handle('ext:install-folder', (_e, profileId) => (okProfile(profileId) ? extensions.installFolder(profileId) : { ok: false }));
ipcMain.handle('ext:remove', (_e, profileId, id) => (okProfile(profileId) ? extensions.remove(profileId, String(id)) : false));
ipcMain.on('ext:active', (_e, wcId) => extensions.setActive(Number(wcId)));
ipcMain.on('ext:answer', (_e, reqId, res) => extensions.answer(reqId, res));
ipcMain.handle('adblock:set', async (_e, profileId, on) => {
  if (!okProfile(profileId)) return false;
  const ctx = extensions.ensure(profileId);
  return ctx ? adblock.setEnabled(ctx.ses, !!on) : false;
});
ipcMain.handle('import:sources', () => importer.sources());
ipcMain.handle('import:run', (_e, opts) => importer.run(opts || {}, { extensions, partitionPrefix: PARTITION_PREFIX }));

ipcMain.handle('app:info', () => ({ platform: process.platform, version: app.getVersion(), partitionPrefix: PARTITION_PREFIX }));

// A interface carregou o estado e já pode abrir os links que chegaram antes.
ipcMain.on('ui:ready', () => {
  uiReady = true;
  const links = pendingLinks.splice(0);
  for (const url of links) win.webContents.send('external-url', url);
});
ipcMain.handle('browser:is-default', () => isDefaultBrowser());
ipcMain.handle('update:check', () => updater.check({ manual: true }));
ipcMain.handle('update:state', () => updater.getState());
ipcMain.on('update:restart', () => updater.restartToUpdate());
ipcMain.on('update:releases', () => updater.openReleases());
ipcMain.on('browser:make-default', () => makeDefaultBrowser());

// Traz a janela para a frente; se não existir (fechada com ⌘W no Mac, por
// exemplo), cria uma nova.
function revealWindow() {
  if (!app.isReady()) return;
  if (!win || win.isDestroyed()) {
    try { createWindow(); } catch (err) { console.error('[fluxo] falha ao criar a janela:', err); }
    return;
  }
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

// ---------- Ciclo de vida ----------
app.whenReady().then(() => {
  if (!gotLock) return;
  extensions.setup({ getWindow: () => win, send: (ch, arg) => { if (win && !win.isDestroyed()) win.webContents.send(ch, arg); } });
  buildMenu();
  createWindow();
  updater.setup({ send: (ch, arg) => { if (win && !win.isDestroyed()) win.webContents.send(ch, arg); } });
  app.on('activate', () => revealWindow());
});

// Ao sair, lê a rolagem de cada aba antes de fechar (no máximo 0,7 s).
app.on('before-quit', (e) => {
  store.flush();
  lookStore.flush();
  if (quitting) return;
  e.preventDefault();
  quitting = true;
  // A interface grava em momentos ociosos; pede a gravação pendente agora.
  sendCmd('save-now');
  Promise.race([captureScroll(), wait(700)]).finally(() => {
    captureNav();
    navStore.flush();
    app.quit();
  });
});
// Versão nova já baixada: instala ao sair (abre atualizado da próxima vez).
app.on('will-quit', () => { updater.installOnQuit(); });
app.on('window-all-closed', () => {
  store.flush();
  if (!isMac) app.quit();
});
