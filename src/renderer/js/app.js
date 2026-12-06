// Liga a interface, a camada de páginas e os comandos vindos do processo principal.
import { html, render } from '../../../node_modules/htm/preact/standalone.module.js';
import * as A from './state.js';
import { WebviewLayer } from './webviews.js';
import { App } from './ui.js';
import { paneSearch } from './search.js';

const pagesRoot = document.getElementById('pages');

const layer = new WebviewLayer(pagesRoot, {
  ready: () => {},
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

layer.ensureFor = (tid) => {
  const t = A.tab(tid);
  if (!t || !A.space(t.spaceId)) return null;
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
// Link aberto em outro app (Fluxo como navegador padrão): nova aba no Space atual.
window.fluxo.onExternalUrl((url) => {
  if (A.rt.overlay) A.closeOverlay();
  const t = A.openTab(url, { spaceId: A.d().current });
  if (t) A.fx.focus(t.id);
});
window.fluxo.onFullscreen((on) => { A.rt.fullscreen = on; A.commit({ save: false }); });

// Reposiciona as páginas quando a janela muda de tamanho.
new ResizeObserver(() => layer.sync()).observe(document.body);

// Arquivamento automático das abas soltas paradas há 12 h.
setInterval(() => { A.autoArchive(); }, 5 * 60 * 1000);

await A.load();
if (!A.space().view) A.rt.inlineFocus++;
render(html`<${App} layer=${layer} />`, document.getElementById('root'));
const firstTab = A.focusedTabId();
if (firstTab) A.fx.focus(firstTab);
window.fluxo.uiReady();
