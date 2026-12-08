// Liga a interface, a camada de páginas e os comandos vindos do processo principal.
import { html, render } from '../../../node_modules/htm/preact/standalone.module.js';
import * as A from './state.js';
import { WebviewLayer } from './webviews.js';
import { App } from './ui.js';
import { paneSearch } from './search.js';
import { hostOf, matches } from './util.js';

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

layer.zoomFor = (url) => A.zoomOf(url);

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
  focus: (tid) => setTimeout(() => { if (!A.rt.overlay && !A.rt.renaming) layer.focus(tid); }, 30),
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

// Zoom por site: ⌘+ / ⌘- / ⌘0 valem para o site inteiro e ficam salvos.
function zoom(dir) {
  const t = A.tab(A.focusedTabId());
  if (!t || !hostOf(t.url)) return;
  const cur = A.zoomOf(t.url);
  const steps = A.ZOOM_STEPS;
  let next = 1;
  if (dir > 0) next = steps.find((z) => z > cur + 0.001) || steps[steps.length - 1];
  if (dir < 0) next = [...steps].reverse().find((z) => z < cur - 0.001) || steps[0];
  A.setZoom(t.url, next);
  layer.applyZoomAll();
  A.showToast(`Zoom ${Math.round(next * 100)}% em ${hostOf(t.url)}`);
  A.commit({ save: false });
}
window.__fluxoZoom = zoom;

const COMMANDS = {
  'save-now': () => A.saveNow(true),
  'check-updates': () => checkUpdates(),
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
  // ⌘F com a busca já aberta só seleciona o texto para digitar outra coisa.
  find: () => {
    if (!A.focusedTabId()) return;
    if (A.rt.overlay?.type === 'find') window.__fluxoFindFocus?.();
    else A.openOverlay({ type: 'find' });
  },
  reload: () => A.fx.reload(A.focusedTabId()),
  back: () => A.fx.goBack(A.focusedTabId()),
  forward: () => A.fx.goForward(A.focusedTabId()),
  'zoom-in': () => zoom(1),
  'zoom-out': () => zoom(-1),
  'zoom-reset': () => zoom(0),
  history: () => A.openOverlay({ type: 'history' }),
  downloads: () => A.openOverlay({ type: 'downloads' }),
  'find-next': () => findStep(true),
  'find-prev': () => findStep(false),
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
// ⌘G / ⌘⇧G: próximo e anterior. Sem a barra aberta, reabre com a última busca.
function findStep(forward) {
  if (!A.focusedTabId()) return;
  if (A.rt.overlay?.type === 'find') window.__fluxoFindStep?.(forward);
  else if (A.rt.findQuery) A.openOverlay({ type: 'find', step: forward ? 1 : -1 });
}

for (let i = 1; i <= 9; i++) COMMANDS['space-' + i] = () => A.goSpaceIndex(i - 1);

window.__fluxoCmd = (id, arg) => COMMANDS[id]?.(arg || {});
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
// Atualização automática: o chip na barra lateral aparece quando a versão nova
// já está baixada. Pela busca manual, mostra o resultado num aviso.
function checkUpdates() {
  A.showToast('Procurando atualizações…');
  A.commit({ save: false });
  window.fluxo.checkUpdates();
}
window.fluxo.onUpdateState((st) => {
  A.rt.update = st;
  if (st.manual) {
    if (st.status === 'idle' && st.upToDate) A.showToast(`O Fluxo está atualizado (versão ${st.version})`);
    else if (st.status === 'downloading' && (st.progress === 0 || st.nudge)) A.showToast(`Baixando a versão ${st.version}…${st.nudge && st.progress > 0 ? ` ${st.progress}%` : ''}`);
    else if (st.status === 'ready') A.showToast(`Versão ${st.version} pronta`, { label: 'Reiniciar', run: () => window.fluxo.restartToUpdate() });
    else if (st.status === 'error') A.showToast(`Não deu para atualizar: ${st.message}`, { label: 'Ver versões', run: () => window.fluxo.openReleases() });
    else if (st.status === 'unsupported') {
      A.showToast(st.reason === 'dev'
        ? 'Atualização automática só funciona no app instalado'
        : 'Mova o Fluxo para a pasta Aplicativos para ele se atualizar sozinho', { label: 'Ver versões', run: () => window.fluxo.openReleases() });
    }
  }
  A.commit({ save: false });
});
window.fluxo.updateState().then((st) => { if (st && st.status === 'ready') { A.rt.update = st; A.commit({ save: false }); } });
window.fluxo.onFullscreen((on) => { A.rt.fullscreen = on; A.commit({ save: false }); });
window.fluxo.onDownload((info) => A.upsertDownload(info));

// Fechar a janela grava o estado na hora (sem esperar o intervalo).
window.addEventListener('beforeunload', () => A.saveNow(true));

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
      if (ft && !A.rt.overlay && !A.rt.renaming && document.activeElement?.id !== 'iq') A.fx.focus(ft);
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
// Também grava a hora: o tempo com o app fechado não conta para esse prazo.
setInterval(() => { A.autoArchive(); A.saveNow(false); }, 5 * 60 * 1000);

await A.load();
// Abas que vieram do disco voltam com Voltar/Avançar e rolagem.
for (const tid of Object.keys(A.d().tabs)) layer.restorable.add(tid);
checkDownloads();
syncProfiles();
// Prepara o texto do histórico e dos favoritos para a busca num momento ocioso:
// assim até a primeira tecla na barra de pesquisa responde sem espera.
(window.requestIdleCallback || setTimeout)(() => {
  for (const list of Object.values(A.d().history)) for (const h of list) matches('', h.title, h.url);
  for (const p of Object.values(A.d().profiles)) for (const b of p.bookmarks || []) matches('', b.title, b.url, b.folder);
});
// Primeiro uso: abre as boas-vindas por cima de tudo.
if (!A.d().welcomed) A.rt.overlay = { type: 'welcome' };
else if (!A.space().view) A.rt.inlineFocus++;
render(html`<${App} layer=${layer} />`, document.getElementById('root'));
const firstTab = A.focusedTabId();
if (firstTab) A.fx.focus(firstTab);

// Downloads concluídos cujo arquivo foi apagado ou movido aparecem assim na lista.
async function checkDownloads() {
  const done = A.d().downloads.filter((x) => x.state === 'completed');
  if (!done.length || !window.fluxo.downloadsExist) return;
  const exist = await window.fluxo.downloadsExist(done.map((x) => x.path));
  let changed = false;
  done.forEach((x, i) => { if (!!x.missing !== !exist[i]) { x.missing = !exist[i]; changed = true; } });
  if (changed) A.commit({ save: false });
}
window.__fluxoCheckDownloads = checkDownloads;

// Interface pronta: o processo principal já pode mandar os links que chegaram antes.
window.fluxo.uiReady();
