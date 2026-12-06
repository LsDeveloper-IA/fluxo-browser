// Liga a interface, a camada de páginas e os comandos vindos do processo principal.
import { html, render } from '../../../node_modules/htm/preact/standalone.module.js';
import * as A from './state.js';
import { WebviewLayer } from './webviews.js';
import { App } from './ui.js';
import { paneSearch } from './search.js';

const pagesRoot = document.getElementById('pages');

const layer = new WebviewLayer(pagesRoot, {
  ready: () => syncActiveTab(),
  attached: () => syncActiveTab(),
  title: (tid, title) => {
    A.updateTab(tid, { title });
    const t = A.tab(tid);
    if (t) A.addHistory(tid, t.url, title);
  },
  favicon: (tid, favicon) => A.updateTab(tid, { favicon }),
  navigate: (tid, url) => {
    A.updateTab(tid, { url });
    const t = A.tab(tid);
    A.addHistory(tid, url, t?.title);
  },
  loading: (tid, on) => {
    if (!!A.rt.loading[tid] === on) return;
    A.rt.loading[tid] = on;
    A.commit({ save: false });
  },
  nav: (tid, nav) => {
    const old = A.rt.nav[tid];
    if (old && old.back === nav.back && old.forward === nav.forward) return;
    A.rt.nav[tid] = nav;
    A.commit({ save: false });
  },
  found: (tid, result) => window.__fluxoFound?.(tid, result),
  focus: (tid) => onGuestFocus(tid),
});

// Páginas de um perfil só nascem depois que as extensões dele carregaram
// (no máximo ~2,5 s na abertura); assim o gerenciador de senhas já age nelas.
const profileReady = new Set();
layer.ensureFor = (tid) => {
  const t = A.tab(tid);
  if (!t || !A.space(t.spaceId)) return null;
  if (!profileReady.has(A.space(t.spaceId).profileId)) return null;
  return layer.ensure(t, A.partitionOf(t.spaceId));
};

// Efeitos que o estado pede para as páginas.
Object.assign(A.fx, {
  destroy: (tid) => { layer.destroy(tid); delete A.rt.loading[tid]; delete A.rt.nav[tid]; },
  navigate: (tid, url) => { if (layer.has(tid)) layer.navigate(tid, url); },
  focus: (tid) => setTimeout(() => { if (!A.rt.overlay) layer.focus(tid); }, 30),
  goBack: (tid) => layer.call(tid, (wv) => wv.goBack()),
  goForward: (tid) => layer.call(tid, (wv) => wv.goForward()),
  reload: (tid) => {
    if (layer.has(tid)) layer.call(tid, (wv) => wv.reload());
  },
});
window.__fluxoFocus = (tid) => A.fx.focus(tid);
window.__fluxoHasView = (tid) => layer.has(tid);
window.__fluxoDevtools = (tid) => {
  const v = layer.views.get(tid);
  if (v?.wcId) window.fluxo.openDevTools(v.wcId);
};

// Clicar dentro de uma página do split passa o foco para aquele painel.
function onGuestFocus(tid) {
  if (!tid) return;
  const t = A.tab(tid);
  if (!t || t.spaceId !== A.d().current) return;
  const g = A.splitOfTab(tid);
  if (g && A.space().view === g.id) A.focusPane(g.id, g.panes.indexOf(tid));
  A.markActive(tid);
}

function zoom(delta) {
  const tid = A.focusedTabId();
  layer.call(tid, (wv, v) => {
    v.zoom = delta === 0 ? 0 : Math.max(-5, Math.min(7, (v.zoom || 0) + delta));
    wv.setZoomLevel(v.zoom);
    A.showToast(`Zoom ${Math.round(100 * 1.2 ** v.zoom)}%`);
    A.commit({ save: false });
  });
}

const COMMANDS = {
  'new-tab': () => A.openOverlay({ type: 'search', mode: 'new' }),
  'open-location': () => A.openOverlay({ type: 'search', mode: A.focusedTabId() ? 'location' : 'new' }),
  'command-bar': () => A.openOverlay({ type: 'search', mode: 'command' }),
  'archive-tab': () => (A.rt.overlay ? A.closeOverlay() : A.archiveFocused()),
  'restore-last': () => A.restoreLast(),
  'toggle-sidebar': () => A.toggleSidebar(),
  split: () => (A.space().view ? paneSearch() : A.openOverlay({ type: 'search', mode: 'new' })),
  'pin-tab': () => A.togglePin(),
  'favorite-tab': () => A.toggleFavorite(),
  'copy-url': () => {
    const t = A.tab(A.focusedTabId());
    if (t) { window.fluxo.copyText(t.url); A.showToast('Endereço copiado'); A.commit({ save: false }); }
  },
  find: () => { if (A.focusedTabId()) A.openOverlay({ type: 'find' }); },
  reload: () => A.fx.reload(A.focusedTabId()),
  back: () => A.fx.goBack(A.focusedTabId()),
  forward: () => A.fx.goForward(A.focusedTabId()),
  'zoom-in': () => zoom(0.5),
  'zoom-out': () => zoom(-0.5),
  'zoom-reset': () => zoom(0),
  'next-space': () => A.cycleSpace(1),
  'prev-space': () => A.cycleSpace(-1),
  'archive-today': () => A.archiveToday(),
  devtools: () => window.__fluxoDevtools(A.focusedTabId()),
  'open-archive': () => A.openOverlay({ type: 'archive' }),
  'new-space': () => A.openOverlay({ type: 'space', mode: 'new' }),
  'escape-in-page': () => { if (A.rt.overlay) A.closeOverlay(); },
  'open-link': ({ url, wcId }) => {
    const from = layer.tabByWcId(wcId);
    const t = A.tab(from);
    A.openTab(url, { spaceId: t?.spaceId, after: from });
  },
  'open-link-split': ({ url, wcId }) => A.openInSplit(url, layer.tabByWcId(wcId)),
  'search-text': ({ text, wcId }) => {
    const from = layer.tabByWcId(wcId);
    A.openTab(text, { spaceId: A.tab(from)?.spaceId, after: from });
  },
};
for (let i = 1; i <= 9; i++) COMMANDS['space-' + i] = () => A.goSpaceIndex(i - 1);

window.fluxo.onCommand((id, arg) => {
  const fn = COMMANDS[id];
  if (fn) fn(arg || {});
});
window.fluxo.onGuestFocus((wcId) => onGuestFocus(layer.tabByWcId(wcId)));
window.fluxo.onOpenUrl(({ url, wcId, background }) => {
  const from = layer.tabByWcId(wcId);
  const t = A.tab(from);
  A.openTab(url, { spaceId: t?.spaceId || A.d().current, after: from, background: background || (t && t.spaceId !== A.d().current) });
});
window.fluxo.onFullscreen((on) => { A.rt.fullscreen = on; A.commit({ save: false }); });

// ---------- Extensões ----------
// Avisa o processo principal qual página está em foco: é nela que o popup da
// extensão age (ex.: o Bitwarden preenche o login da aba à vista).
let lastActiveWc = null;
function syncActiveTab() {
  const tid = A.focusedTabId();
  const wcId = tid ? layer.views.get(tid)?.wcId : null;
  if (wcId !== A.rt.activeWc) { A.rt.activeWc = wcId; A.commit({ save: false }); }
  if (wcId && wcId !== lastActiveWc) { lastActiveWc = wcId; window.fluxo.extActive(wcId); }
}
A.subscribe(() => queueMicrotask(syncActiveTab));

// Perfis novos (Space novo) ligam as extensões e o bloqueador na hora.
const knownProfiles = new Set();
function syncProfiles() {
  const fresh = Object.values(A.d().profiles).filter((p) => !knownProfiles.has(p.id));
  if (!fresh.length) return;
  fresh.forEach((p) => knownProfiles.add(p.id));
  window.fluxo.extProfiles(fresh.map((p) => ({ id: p.id, adblock: p.adblock !== false })))
    .catch(() => {})
    .then(() => {
      fresh.forEach((p) => profileReady.add(p.id));
      layer.sync();
      const ft = A.focusedTabId();
      if (ft && !A.rt.overlay && document.activeElement?.id !== 'iq') A.fx.focus(ft);
    });
  fresh.forEach((p) => A.refreshExtensions(p.id));
}
A.subscribe(syncProfiles);

// Uma extensão pediu para abrir, mostrar ou fechar uma aba.
window.fluxo.onExtRequest(async (req) => {
  if (req.kind === 'create-tab') {
    const D = A.d();
    const sp = A.space().profileId === req.profileId ? A.space() : D.spaces.find((x) => x.profileId === req.profileId);
    if (!sp) { window.fluxo.extAnswer(req.reqId, null); return; }
    const t = A.openTab(req.url || 'about:blank', { spaceId: sp.id, background: !req.active || sp.id !== D.current });
    if (!t) { window.fluxo.extAnswer(req.reqId, null); return; }
    layer.ensureFor(t.id);
    const wcId = await layer.whenAttached(t.id);
    window.fluxo.extAnswer(req.reqId, { wcId });
    if (req.active && sp.id !== D.current) A.revealTab(t.id);
  } else if (req.kind === 'select-tab') {
    const tid = layer.tabByWcId(req.wcId);
    if (tid) A.revealTab(tid);
  } else if (req.kind === 'remove-tab') {
    const tid = layer.tabByWcId(req.wcId);
    if (tid) A.archiveTab(tid, { toast: false });
  }
});
window.fluxo.onExtChanged((pid) => A.refreshExtensions(pid));

// Reposiciona as páginas quando a janela muda de tamanho.
new ResizeObserver(() => layer.sync()).observe(document.body);

// Arquivamento automático das abas soltas paradas há 12 h.
setInterval(() => { A.autoArchive(); }, 5 * 60 * 1000);

await A.load();
syncProfiles();
if (!A.space().view) A.rt.inlineFocus++;
render(html`<${App} layer=${layer} />`, document.getElementById('root'));
const firstTab = A.focusedTabId();
if (firstTab) A.fx.focus(firstTab);
