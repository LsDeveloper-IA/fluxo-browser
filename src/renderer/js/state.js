// Modelo de dados do Fluxo e todas as ações que mudam o estado.
//
// Conceitos:
//  - Perfil: contas, cookies, histórico e favoritos. Cada perfil é uma
//    partição de sessão do Chromium (persist:fluxo-<id>), isolada das outras.
//  - Space: aponta para um perfil e guarda a própria tela: abas fixadas,
//    abas de "Hoje", splits e o que está à vista.
//  - Split: até 4 abas lado a lado; aparece como uma entrada só na barra.
//  - Arquivo: para onde vão as abas fechadas (⌘W) e as soltas há 12 h.
import { uid, toUrl, titleOf, hostOf } from './util.js';

export const COLORS = [
  { id: 'anil', glow: '#9AA3F5', name: 'Anil', accent: '#4F5BD5', tint: '#E6E8F8', ink: '#232A66' },
  { id: 'verde', glow: '#5FD3A3', name: 'Verde', accent: '#1D7354', tint: '#DFF0E8', ink: '#0F3D2C' },
  { id: 'terracota', glow: '#F29A78', name: 'Terracota', accent: '#B04A25', tint: '#F6E7DF', ink: '#5A2410' },
  { id: 'roxo', glow: '#BC98EC', name: 'Roxo', accent: '#7444A8', tint: '#EEE7F7', ink: '#3A1F5C' },
  { id: 'petroleo', glow: '#62C6E2', name: 'Petróleo', accent: '#0F6A87', tint: '#E0EFF4', ink: '#0B3A4A' },
  { id: 'vinho', glow: '#EF8CB3', name: 'Vinho', accent: '#A3355F', tint: '#F6E3EB', ink: '#4D1530' },
  { id: 'ambar', glow: '#F0C25A', name: 'Âmbar', accent: '#8A5A00', tint: '#F5EEDC', ink: '#45300A' },
  { id: 'grafite', glow: '#BFC4CE', name: 'Grafite', accent: '#4A4F59', tint: '#EBECEE', ink: '#22252B' },
];
export const colorOf = (space) => COLORS.find((c) => c.id === space?.color) || COLORS[0];

// Temas da interface (a página do site nunca muda).
//  - claro: superfícies claras sobre a cor do Space.
//  - vidro: vidro escuro, tons de cinza e só um toque de cor (a do Space).
export const THEMES = [
  { id: 'claro', name: 'Claro' },
  { id: 'vidro', name: 'Vidro escuro' },
];
export const theme = () => (S.data?.theme === 'vidro' ? 'vidro' : 'claro');
// Cores do Space já ajustadas ao tema atual.
export function themed(c) {
  if (theme() !== 'vidro') return c;
  return { ...c, accent: c.glow, tint: '#121215', ink: '#E9E9EE' };
}

export const MAX_PANES = 4;
export const AUTO_ARCHIVE_MS = 12 * 60 * 60 * 1000;
const HISTORY_LIMIT = 3000;
const DOWNLOADS_LIMIT = 100;
const ARCHIVE_LIMIT = 1000;

function freshState() {
  const p1 = uid('p');
  const p2 = uid('p');
  const s1 = uid('sp');
  const s2 = uid('sp');
  return {
    v: 1,
    profiles: {
      [p1]: { id: p1, name: 'Perfil de Pessoal', favorites: [], bookmarks: [], adblock: true },
      [p2]: { id: p2, name: 'Perfil de Trabalho', favorites: [], bookmarks: [], adblock: true },
    },
    spaces: [
      { id: s1, name: 'Pessoal', color: 'anil', profileId: p1, pinned: [], items: [], view: null },
      { id: s2, name: 'Trabalho', color: 'verde', profileId: p2, pinned: [], items: [], view: null },
    ],
    tabs: {},
    splits: {},
    folders: {},
    archive: [],
    history: {},
    downloads: [],
    zoom: {},
    current: s1,
    sidebarHidden: false,
    theme: 'claro',
  };
}

// Corrige dados velhos ou quebrados ao carregar.
function sanitize(s) {
  if (!s || s.v !== 1 || !Array.isArray(s.spaces) || !s.spaces.length) return freshState();
  s.tabs ||= {};
  s.splits ||= {};
  s.folders = s.folders && typeof s.folders === 'object' ? s.folders : {};
  s.archive ||= [];
  s.history ||= {};
  s.profiles ||= {};
  s.downloads = Array.isArray(s.downloads) ? s.downloads : [];
  // Download que estava em andamento quando o app fechou foi interrompido.
  for (const dl of s.downloads) if (dl.state === 'progressing') dl.state = 'interrupted';
  s.zoom = s.zoom && typeof s.zoom === 'object' ? s.zoom : {};
  // O tempo com o app fechado não conta para o arquivamento automático:
  // fechar à noite e abrir de manhã traz tudo de volta como estava.
  if (s.savedAt) {
    const away = Date.now() - s.savedAt;
    if (away > 0) for (const t of Object.values(s.tabs)) t.lastActive = Math.min(Date.now(), (t.lastActive || 0) + away);
  }
  if (s.theme !== 'vidro') s.theme = 'claro';
  for (const p of Object.values(s.profiles)) {
    p.favorites ||= [];
    p.bookmarks ||= [];
    if (p.adblock !== false) p.adblock = true;
  }
  for (const sp of s.spaces) {
    if (!s.profiles[sp.profileId]) s.profiles[sp.profileId] = { id: sp.profileId, name: 'Perfil de ' + sp.name, favorites: [], bookmarks: [], adblock: true };
    sp.pinned = (sp.pinned || []).filter((id) => s.tabs[id] || s.folders[id]?.spaceId === sp.id);
    sp.items = (sp.items || []).filter((id) => s.tabs[id] || s.splits[id]);
  }
  // Pastas: só existem dentro das Fixadas do próprio Space.
  for (const f of Object.values(s.folders)) {
    const sp = s.spaces.find((x) => x.id === f.spaceId);
    if (!sp || !sp.pinned.includes(f.id)) { delete s.folders[f.id]; continue; }
    f.name ||= 'Pasta';
  }
  for (const f of Object.values(s.folders)) if (f.parent && !s.folders[f.parent]) f.parent = null;
  for (const t of Object.values(s.tabs)) {
    const f = t.folder && s.folders[t.folder];
    if (t.folder && (!f || f.spaceId !== t.spaceId || !s.spaces.find((x) => x.id === t.spaceId)?.pinned.includes(t.id))) delete t.folder;
  }
  for (const sp of Object.values(s.splits)) {
    sp.panes = sp.panes.filter((id) => id && s.tabs[id]);
    sp.focus = Math.min(sp.focus || 0, Math.max(0, sp.panes.length - 1));
  }
  // Split com menos de 2 painéis vira aba comum.
  for (const split of Object.values(s.splits)) {
    if (split.panes.length >= 2) continue;
    const space = s.spaces.find((x) => x.id === split.spaceId);
    delete s.splits[split.id];
    if (!space) continue;
    const i = space.items.indexOf(split.id);
    const keep = split.panes.filter((id) => !space.pinned.includes(id));
    if (i >= 0) space.items.splice(i, 1, ...keep);
    if (space.view === split.id) space.view = split.panes[0] || null;
  }
  for (const sp of s.spaces) {
    if (sp.view && !s.tabs[sp.view] && !s.splits[sp.view]) sp.view = null;
  }
  if (!s.spaces.find((x) => x.id === s.current)) s.current = s.spaces[0].id;
  return s;
}

// ---------- Store ----------
export const S = { data: freshState() };
// Estado de execução: não vai para o disco.
export const rt = {
  overlay: null, // { type: 'search'|'archive'|'history'|'downloads'|'space'|'find', ... }
  findQuery: '', // última busca na página (⌘G repete)
  update: null, // estado do atualizador automático (só no app instalado do Mac)
  dlUnseen: false, // download novo ainda não visto: pontinho no ícone
  loading: {}, // tabId -> bool
  nav: {}, // tabId -> { back, forward }
  toast: null,
  fullscreen: false,
  peek: false,
  renaming: null, // id da aba ou pasta com o nome em edição na barra
  inlineFocus: 0, // muda para pedir foco na barra da tela inicial do Space
  ext: {}, // profileId -> lista de extensões instaladas (vem do processo principal)
};

const listeners = new Set();
export const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
let saveTimer = null;
// Gravar copia o estado inteiro (histórico incluído) para o processo
// principal, o que pode levar alguns milissegundos. Por isso nunca acontece
// no meio de uma ação: espera 1 s sem mudanças e um momento ocioso.
const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 0));
const cancelIdle = window.cancelIdleCallback || clearTimeout;
let idleSave = 0;
export function commit({ save = true } = {}) {
  listeners.forEach((fn) => fn());
  if (save) {
    clearTimeout(saveTimer);
    cancelIdle(idleSave);
    saveTimer = setTimeout(() => { idleSave = idle(() => saveNow(false), { timeout: 3000 }); }, 1000);
  }
}

// immediate: grava no disco na hora (ao fechar a janela, por exemplo).
export function saveNow(immediate = true) {
  clearTimeout(saveTimer);
  cancelIdle(idleSave);
  S.data.savedAt = Date.now();
  if (immediate) window.fluxo?.saveStateNow(S.data);
  else window.fluxo?.saveState(S.data);
}

// Efeitos colaterais nas páginas, fornecidos por app.js.
export const fx = {
  destroy: () => {}, navigate: () => {}, focus: () => {}, goBack: () => {}, goForward: () => {}, reload: () => {},
};

export async function load() {
  const saved = await window.fluxo?.loadState();
  S.data = sanitize(saved);
  autoArchive();
  commit(); // grava já com a nova hora: abrir de novo não desconta o tempo duas vezes
}

// ---------- Leitura ----------
export const d = () => S.data;
export const space = (id = S.data.current) => S.data.spaces.find((x) => x.id === id);
export const profileOf = (sp = space()) => S.data.profiles[sp.profileId];
export const tab = (id) => S.data.tabs[id];
export const split = (id) => S.data.splits[id];
export const partitionOf = (spaceId) => 'persist:fluxo-' + space(spaceId).profileId;

export function currentSplit(sp = space()) {
  return sp.view && S.data.splits[sp.view] ? S.data.splits[sp.view] : null;
}

// A aba que recebe os comandos (a do painel em foco, se houver split).
export function focusedTabId(sp = space()) {
  const g = currentSplit(sp);
  if (g) return g.panes[g.focus] || null;
  return sp.view && S.data.tabs[sp.view] ? sp.view : null;
}

export function splitOfTab(tid) {
  return Object.values(S.data.splits).find((g) => g.panes.includes(tid)) || null;
}

export function spaceIsEmpty(sp) {
  return !sp.view && sp.items.length === 0 && sp.pinned.length === 0;
}

// Abas visíveis agora: [{ tabId|null, index }]
export function visiblePanes(sp = space()) {
  const g = currentSplit(sp);
  if (g) return g.panes.map((id, i) => ({ id, i, focused: i === g.focus }));
  if (sp.view) return [{ id: sp.view, i: 0, focused: true }];
  return [];
}

// ---------- Ações de abas ----------
function makeTab(spaceId, url, extra = {}) {
  const t = { id: uid('t'), spaceId, url, title: '', favicon: '', lastActive: Date.now(), ...extra };
  S.data.tabs[t.id] = t;
  return t;
}

function touch(tid) {
  const t = S.data.tabs[tid];
  if (t) t.lastActive = Date.now();
}

export function addHistory(tid, url, title) {
  const t = S.data.tabs[tid];
  if (!t || !/^https?:/.test(url)) return;
  const pid = space(t.spaceId)?.profileId;
  if (!pid) return;
  const list = (S.data.history[pid] ||= []);
  const i = list.findIndex((h) => h.url === url);
  const prev = i >= 0 ? list.splice(i, 1)[0] : null;
  list.unshift({ url, title: title || prev?.title || '', at: Date.now(), n: (prev?.n || 0) + 1 });
  if (list.length > HISTORY_LIMIT) list.length = HISTORY_LIMIT;
}

export function historyOf(sp = space()) {
  return S.data.history[sp.profileId] || [];
}

export function removeHistory(url, sp = space()) {
  const list = S.data.history[sp.profileId];
  if (!list) return;
  S.data.history[sp.profileId] = list.filter((h) => h.url !== url);
  commit();
}

export function clearHistory(sp = space()) {
  S.data.history[sp.profileId] = [];
  showToast(`Histórico do perfil “${profileOf(sp).name}” apagado`);
  commit();
}

// ---------- Downloads ----------
export function upsertDownload(info) {
  const list = S.data.downloads;
  const i = list.findIndex((x) => x.id === info.id);
  const prev = i >= 0 ? list[i] : null;
  const dl = { ...(prev || {}), ...info };
  if (i >= 0) list[i] = dl;
  else {
    list.unshift(dl);
    if (list.length > DOWNLOADS_LIMIT) list.length = DOWNLOADS_LIMIT;
  }
  const finished = prev && prev.state === 'progressing' && dl.state !== 'progressing';
  if (!prev) {
    rt.dlUnseen = true;
    if (S.data.sidebarHidden && !rt.peek) showToast(`Baixando “${dl.name}”`, { label: 'Ver', run: () => openOverlay({ type: 'downloads' }) });
  }
  if (finished && dl.state === 'completed') {
    rt.dlUnseen = true;
    showToast(`“${dl.name}” baixado`, { label: 'Abrir', run: () => openDownload(dl) });
  }
  if (finished && dl.state === 'interrupted') showToast(`O download de “${dl.name}” falhou`);
  // Progresso não precisa ir para o disco; começo e fim, sim.
  commit({ save: !prev || finished });
}

export async function openDownload(dl) {
  const ok = await window.fluxo?.openDownload(dl.path);
  if (!ok) { showToast('Arquivo não encontrado. Ele foi movido ou apagado?'); commit({ save: false }); }
}

export function removeDownload(id) {
  S.data.downloads = S.data.downloads.filter((x) => x.id !== id || x.state === 'progressing');
  commit();
}

export function clearDownloads() {
  S.data.downloads = S.data.downloads.filter((x) => x.state === 'progressing');
  commit();
}

// ---------- Zoom por site ----------
// Cada site lembra o próprio zoom, em todos os Spaces e depois de reabrir o app.
export const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];
export function zoomOf(url) {
  const h = hostOf(url);
  return (h && S.data.zoom[h]) || 1;
}
export function setZoom(url, factor) {
  const h = hostOf(url);
  if (!h) return;
  if (Math.abs(factor - 1) < 0.001) delete S.data.zoom[h];
  else S.data.zoom[h] = factor;
  commit();
}

// Abre uma aba nova no Space atual e mostra.
export function openTab(input, { spaceId = S.data.current, after = null, background = false } = {}) {
  const url = toUrl(input);
  if (!url) return null;
  const sp = space(spaceId);
  const t = makeTab(sp.id, url);
  const at = after ? sp.items.indexOf(itemOf(after, sp)) : -1;
  if (at >= 0) sp.items.splice(at + 1, 0, t.id);
  else sp.items.unshift(t.id);
  if (!background) sp.view = t.id;
  commit();
  return t;
}

// Item da barra (aba ou split) que contém a aba.
function itemOf(tid, sp) {
  const g = splitOfTab(tid);
  return g && sp.items.includes(g.id) ? g.id : tid;
}

export function navigateFocused(input) {
  const url = toUrl(input);
  const tid = focusedTabId();
  if (!url) return;
  if (!tid) { openTab(url); return; }
  S.data.tabs[tid].url = url;
  fx.navigate(tid, url);
  commit();
}

// Mostra uma aba (entra no split dela, se estiver num).
export function revealTab(tid) {
  const t = S.data.tabs[tid];
  if (!t) return;
  if (t.spaceId !== S.data.current) setCurrentSpace(t.spaceId);
  const sp = space(t.spaceId);
  const g = splitOfTab(tid);
  if (g) { sp.view = g.id; g.focus = g.panes.indexOf(tid); } else sp.view = tid;
  touch(tid);
  commit();
  fx.focus(tid);
}

export function showItem(itemId) {
  const sp = space();
  if (S.data.splits[itemId]) {
    sp.view = itemId;
    const g = S.data.splits[itemId];
    g.panes.forEach(touch);
    commit();
    fx.focus(g.panes[g.focus]);
  } else revealTab(itemId);
}

// ⌘W: arquiva. Aba fixada só volta ao endereço original e descarrega.
export function archiveTab(tid, { toast = true, auto = false } = {}) {
  const t = S.data.tabs[tid];
  if (!t) return;
  const sp = space(t.spaceId);
  if (sp.pinned.includes(tid)) {
    fx.destroy(tid);
    t.url = t.pinnedUrl || t.url;
    const g = splitOfTab(tid);
    if (g) removeFromSplit(g, tid, sp);
    else if (sp.view === tid) sp.view = nextView(sp, tid);
    commit();
    return;
  }
  const g = splitOfTab(tid);
  const nextAfter = g ? null : nextView(sp, tid);
  const index = sp.items.indexOf(g ? g.id : tid);
  if (g) removeFromSplit(g, tid, sp);
  sp.items = sp.items.filter((x) => x !== tid);
  if (!g && sp.view === tid) sp.view = nextAfter;
  const entry = { id: uid('a'), url: t.url, title: titleOf(t), favicon: t.favicon, spaceId: sp.id, profileId: sp.profileId, at: Date.now(), index: Math.max(0, index) };
  if (auto) entry.auto = true;
  S.data.archive.unshift(entry);
  if (S.data.archive.length > ARCHIVE_LIMIT) S.data.archive.length = ARCHIVE_LIMIT;
  delete S.data.tabs[tid];
  fx.destroy(tid);
  if (sp.id === S.data.current && !sp.view) rt.inlineFocus++;
  if (toast) showToast(`“${entry.title}” foi para o arquivo`, { label: 'Desfazer', run: () => restoreArchived(entry.id) });
  commit();
}

// Próxima coisa a mostrar quando a atual some: o vizinho de baixo na lista.
function nextView(sp, leaving) {
  const list = sp.items.filter((x) => x !== leaving);
  const i = sp.items.indexOf(leaving);
  if (i < 0) {
    const tabs = sp.pinned.filter((x) => S.data.tabs[x]);
    const pi = tabs.indexOf(leaving);
    return tabs.filter((x) => x !== leaving)[pi] || list[0] || null;
  }
  return list[Math.min(i, list.length - 1)] || null;
}

function removeFromSplit(g, tid, sp) {
  const i = g.panes.indexOf(tid);
  g.panes.splice(i, 1);
  g.focus = Math.max(0, Math.min(g.focus >= i ? g.focus - 1 : g.focus, g.panes.length - 1));
  if (g.panes.length < 2) dissolveSplit(g.id, sp);
}

export function archiveFocused() {
  const tid = focusedTabId();
  const sp = space();
  const g = currentSplit(sp);
  if (g && !tid) { closePane(g.id, g.focus); return; }
  if (tid) archiveTab(tid);
}

export function archiveToday() {
  const sp = space();
  const ids = [];
  for (const item of sp.items) {
    if (S.data.splits[item]) ids.push(...S.data.splits[item].panes.filter(Boolean));
    else ids.push(item);
  }
  const n = ids.length;
  ids.forEach((id) => archiveTab(id, { toast: false }));
  if (n) showToast(`${n} ${n === 1 ? 'aba foi' : 'abas foram'} para o arquivo`);
  commit();
}

export function restoreArchived(entryId, { intoSpace } = {}) {
  const i = S.data.archive.findIndex((a) => a.id === entryId);
  if (i < 0) return;
  const a = S.data.archive.splice(i, 1)[0];
  let target = intoSpace || a.spaceId;
  if (!space(target)) target = S.data.current;
  if (target !== S.data.current) setCurrentSpace(target);
  const t = makeTab(target, a.url, { title: a.title, favicon: a.favicon });
  const sp = space(target);
  // Volta para o lugar de onde saiu na lista (se ainda faz sentido).
  const at = target === a.spaceId && a.index ? Math.min(a.index, sp.items.length) : 0;
  sp.items.splice(at, 0, t.id);
  sp.view = t.id;
  rt.overlay = null;
  commit();
  fx.focus(t.id);
}

// ⌘⇧T: reabre a última aba que você fechou (as arquivadas sozinhas por
// tempo não entram na fila; essas ficam no arquivo).
export function restoreLast() {
  const a = S.data.archive.find((x) => !x.auto);
  if (a) restoreArchived(a.id);
  else { showToast('Nenhuma aba fechada para reabrir'); commit({ save: false }); }
}

export function togglePin(tid = focusedTabId()) {
  const t = S.data.tabs[tid];
  if (!t) return;
  const sp = space(t.spaceId);
  if (sp.pinned.includes(tid)) {
    sp.pinned = sp.pinned.filter((x) => x !== tid);
    if (!splitOfTab(tid)) sp.items.unshift(tid);
    delete t.pinnedUrl;
    delete t.folder;
    showToast('Aba desafixada');
  } else {
    sp.pinned.push(tid);
    sp.items = sp.items.filter((x) => x !== tid);
    t.pinnedUrl = t.url;
    showToast('Aba fixada neste Space');
  }
  commit();
}

export function isFavorite(url, sp = space()) {
  return !!profileOf(sp).favorites.find((f) => f.url === url);
}

export function toggleFavorite(tid = focusedTabId()) {
  const t = S.data.tabs[tid];
  if (!t) return;
  const prof = profileOf(space(t.spaceId));
  const i = prof.favorites.findIndex((f) => f.url === t.url);
  if (i >= 0) {
    prof.favorites.splice(i, 1);
    showToast('Removida dos favoritos');
  } else {
    prof.favorites.push({ id: uid('f'), url: t.url, title: titleOf(t), favicon: t.favicon });
    showToast(`Favorita em todos os Spaces do perfil “${prof.name}”`);
  }
  commit();
}

export function removeFavorite(fid) {
  const prof = profileOf();
  prof.favorites = prof.favorites.filter((f) => f.id !== fid);
  commit();
}

// Favorito: se já há uma aba desse site, vai até ela; se não, abre.
export function openFavorite(fav) {
  const sp = space();
  const host = (u) => { try { return new URL(u).host; } catch { return u; } };
  const all = [...sp.pinned, ...sp.items.flatMap((id) => (S.data.splits[id] ? S.data.splits[id].panes : [id]))].filter(Boolean);
  const hit = all.find((id) => S.data.tabs[id]?.url === fav.url) || all.find((id) => host(S.data.tabs[id]?.url) === host(fav.url));
  if (hit) revealTab(hit);
  else openTab(fav.url);
}

export function duplicateTab(tid) {
  const t = S.data.tabs[tid];
  if (t) openTab(t.url, { spaceId: t.spaceId, after: tid });
}

export function updateTab(tid, patch) {
  const t = S.data.tabs[tid];
  if (!t) return;
  let changed = false;
  for (const k of Object.keys(patch)) if (t[k] !== patch[k]) { t[k] = patch[k]; changed = true; }
  if (changed) commit();
}

// Reordenar arrastando: move uma aba para fixadas/hoje numa posição.
// folder: pasta de destino (só nas Fixadas). Pasta arrastada vira subpasta.
export function moveItem(itemId, zone, index, folder = null) {
  const sp = space();
  // Aba trazida de outro Space (arrastou, parou no pontinho e o Space trocou).
  const moving = S.data.tabs[itemId];
  if (moving && moving.spaceId !== sp.id) {
    const nid = moveTabToSpace(itemId, sp.id, { reveal: false });
    if (!nid) return;
    itemId = nid;
  } else if (!moving && (S.data.splits[itemId] || S.data.folders[itemId]) && (S.data.splits[itemId] || S.data.folders[itemId]).spaceId !== sp.id) return;
  const isSplit = !!S.data.splits[itemId];
  if (zone === 'pinned' && isSplit) return;
  const fo = S.data.folders[itemId];
  if (fo) {
    if (zone !== 'pinned') return;
    if (folder && (folder === itemId || folderPath(folder).includes(itemId))) return;
    if (folder && folderPath(folder).length + subtreeDepth(itemId) > MAX_FOLDER_DEPTH) { showToast('Limite de 5 níveis de pastas'); commit({ save: false }); return; }
    fo.parent = folder;
    const from = sp.pinned.indexOf(itemId);
    sp.pinned.splice(from, 1);
    sp.pinned.splice(Math.max(0, Math.min(from < index ? index - 1 : index, sp.pinned.length)), 0, itemId);
    commit();
    return;
  }
  const wasPinned = sp.pinned.includes(itemId);
  sp.pinned = sp.pinned.filter((x) => x !== itemId);
  sp.items = sp.items.filter((x) => x !== itemId);
  const list = zone === 'pinned' ? sp.pinned : sp.items;
  list.splice(Math.max(0, Math.min(index, list.length)), 0, itemId);
  const t = S.data.tabs[itemId];
  if (t && zone === 'pinned' && !wasPinned) t.pinnedUrl = t.url;
  if (t && zone !== 'pinned' && wasPinned) delete t.pinnedUrl;
  if (t) { if (zone === 'pinned' && folder) t.folder = folder; else delete t.folder; }
  commit();
}

// Leva uma aba para outro Space. Mesmo perfil: a página continua viva (mesma
// sessão). Perfil diferente: reabre lá com o mesmo endereço (os logins são
// outros) e a daqui vai para o arquivo. Devolve o id da aba no destino.
export function moveTabToSpace(tid, targetId, { reveal = true } = {}) {
  const t = S.data.tabs[tid];
  const from = t && space(t.spaceId);
  const to = space(targetId);
  if (!t || !to || !from || from.id === to.id) return null;
  let id = tid;
  if (from.profileId === to.profileId) {
    const g = splitOfTab(tid);
    if (g) removeFromSplit(g, tid, from);
    if (from.view === tid) from.view = nextView(from, tid);
    from.pinned = from.pinned.filter((x) => x !== tid);
    from.items = from.items.filter((x) => x !== tid);
    if (t.pinnedUrl) delete t.pinnedUrl;
    delete t.folder;
    t.spaceId = to.id;
    to.items.unshift(tid);
  } else {
    const url = t.url;
    const extra = { title: t.title, favicon: t.favicon, customTitle: t.customTitle };
    if (from.pinned.includes(tid)) { from.pinned = from.pinned.filter((x) => x !== tid); delete t.folder; delete t.pinnedUrl; from.items.unshift(tid); }
    archiveTab(tid, { toast: false });
    const nt = makeTab(to.id, url, extra);
    if (!nt.customTitle) delete nt.customTitle;
    to.items.unshift(nt.id);
    id = nt.id;
  }
  if (reveal) { if (S.data.current !== to.id) setCurrentSpace(to.id); revealTab(id); }
  else commit();
  showToast(`Aba enviada para “${to.name}”`);
  return id;
}

// Soltar uma aba nos Favoritos (fica favorita no perfil; a aba continua aberta).
export function favoriteTab(tid) {
  const t = S.data.tabs[tid];
  if (!t || isFavorite(t.url, space(t.spaceId))) { commit({ save: false }); return; }
  toggleFavorite(tid);
}

// ---------- Fixadas que saíram do endereço original ----------
const noHash = (u) => (u || '').split('#')[0];
export function pinChanged(t) {
  return !!(t?.pinnedUrl && noHash(t.url) !== noHash(t.pinnedUrl));
}

// Volta a fixada ao endereço dela. separate (⌘-clique): a página atual
// continua numa aba nova em Hoje, sem perder nada.
export function resetPinned(tid, { separate = false } = {}) {
  const t = S.data.tabs[tid];
  if (!t || !pinChanged(t)) return;
  if (separate) openTab(t.url, { spaceId: t.spaceId, background: true });
  t.url = t.pinnedUrl;
  fx.navigate(tid, t.url);
  if (separate) showToast('A página continua numa aba nova em Hoje');
  revealTab(tid);
}

export function pinCurrentUrl(tid) {
  const t = S.data.tabs[tid];
  if (!t || !t.pinnedUrl) return;
  t.pinnedUrl = t.url;
  showToast('Este passa a ser o endereço da aba fixada');
  commit();
}

// ---------- Renomear (aba ou pasta) ----------
export function startRename(id) { rt.renaming = id; commit({ save: false }); }
export function finishRename(id, value) {
  rt.renaming = null;
  const name = value == null ? null : value.replace(/\s+/g, ' ').trim();
  const t = S.data.tabs[id];
  const f = S.data.folders[id];
  if (name != null && t) {
    // Nome vazio volta a usar o título da página.
    if (name && name !== t.title) t.customTitle = name; else delete t.customTitle;
    commit();
    return;
  }
  if (name && f) { f.name = name; commit(); return; }
  commit({ save: false });
}

// ---------- Pastas (dentro das Fixadas) ----------
export const MAX_FOLDER_DEPTH = 5;
export const folder = (id) => S.data.folders[id];
// Pasta-mãe de um item das Fixadas (aba ou pasta).
export function parentOf(id) {
  const t = S.data.tabs[id];
  if (t) return t.folder || null;
  return S.data.folders[id]?.parent || null;
}
// Pastas de cima para baixo até esta (inclusive).
export function folderPath(fid) {
  const out = [];
  for (let f = S.data.folders[fid]; f && out.length < 50; f = S.data.folders[f.parent]) out.unshift(f.id);
  return out;
}
export function childrenOf(sp, parent) {
  return sp.pinned.filter((id) => parentOf(id) === parent);
}
function subtreeDepth(fid) {
  const sp = space(S.data.folders[fid].spaceId);
  const subs = childrenOf(sp, fid).filter((id) => S.data.folders[id]);
  return 1 + Math.max(0, ...subs.map(subtreeDepth));
}
// Abas da pasta e das subpastas.
export function folderTabs(fid) {
  const sp = space(S.data.folders[fid]?.spaceId);
  if (!sp) return [];
  return childrenOf(sp, fid).flatMap((id) => (S.data.folders[id] ? folderTabs(id) : [id]));
}

export function createFolder({ spaceId = S.data.current, tabs = [], before = null, parent = null } = {}) {
  const sp = space(spaceId);
  if (parent && folderPath(parent).length >= MAX_FOLDER_DEPTH) { showToast('Limite de 5 níveis de pastas'); commit({ save: false }); return null; }
  const f = { id: uid('f'), spaceId: sp.id, name: 'Nova pasta', open: true, parent };
  S.data.folders[f.id] = f;
  const at = before ? sp.pinned.indexOf(before) : -1;
  if (at >= 0) sp.pinned.splice(at, 0, f.id); else sp.pinned.push(f.id);
  for (const tid of tabs) {
    const t = S.data.tabs[tid];
    if (!t) continue;
    if (!sp.pinned.includes(tid)) {
      sp.items = sp.items.filter((x) => x !== tid);
      sp.pinned.push(tid);
      t.pinnedUrl = t.url;
    }
    t.folder = f.id;
  }
  rt.renaming = f.id;
  commit();
  return f.id;
}

export function toggleFolder(fid, open) {
  const f = S.data.folders[fid];
  if (!f) return;
  f.open = open ?? !f.open;
  commit();
}

// Desagrupar: o conteúdo sobe um nível, no lugar da pasta.
export function unpackFolder(fid) {
  const f = S.data.folders[fid];
  if (!f) return;
  const sp = space(f.spaceId);
  for (const id of childrenOf(sp, fid)) {
    if (S.data.tabs[id]) { if (f.parent) S.data.tabs[id].folder = f.parent; else delete S.data.tabs[id].folder; }
    else S.data.folders[id].parent = f.parent;
  }
  sp.pinned = sp.pinned.filter((x) => x !== fid);
  delete S.data.folders[fid];
  commit();
}

// Excluir: as abas vão para o arquivo (dá para reabrir de lá).
export function deleteFolder(fid) {
  const f = S.data.folders[fid];
  if (!f) return;
  const sp = space(f.spaceId);
  const tabs = folderTabs(fid);
  const subs = [];
  const walk = (id) => { subs.push(id); childrenOf(sp, id).filter((x) => S.data.folders[x]).forEach(walk); };
  walk(fid);
  for (const tid of tabs) {
    const t = S.data.tabs[tid];
    sp.pinned = sp.pinned.filter((x) => x !== tid);
    if (t.pinnedUrl) t.url = t.pinnedUrl;
    delete t.pinnedUrl;
    delete t.folder;
    sp.items.unshift(tid);
    archiveTab(tid, { toast: false });
  }
  sp.pinned = sp.pinned.filter((x) => !subs.includes(x));
  subs.forEach((id) => delete S.data.folders[id]);
  showToast(`Pasta “${f.name}” excluída${tabs.length ? `: ${tabs.length} ${tabs.length === 1 ? 'aba foi' : 'abas foram'} para o arquivo` : ''}`);
  commit();
}

// Descarrega as abas abertas da pasta (menos a que está na tela).
export function unloadFolder(fid) {
  const sp = space(S.data.folders[fid]?.spaceId);
  if (!sp) return;
  const shown = visiblePanes(sp).map((p) => p.id);
  for (const tid of folderTabs(fid)) if (!shown.includes(tid)) fx.destroy(tid);
  commit({ save: false });
}

// ---------- Split view ----------
// ⌘\: sem split, cria um com a aba atual + um painel vazio; com split, adiciona painel.
export function addPane() {
  const sp = space();
  let g = currentSplit(sp);
  if (g) {
    if (g.panes.length >= MAX_PANES) { showToast(`O split vai até ${MAX_PANES} painéis`); return false; }
    if (g.panes.includes(null)) { g.focus = g.panes.indexOf(null); commit(); return true; }
    g.panes.push(null);
    g.focus = g.panes.length - 1;
    commit();
    return true;
  }
  const cur = sp.view && S.data.tabs[sp.view] ? sp.view : null;
  if (!cur) return false;
  g = { id: uid('s'), spaceId: sp.id, panes: [cur, null], focus: 1 };
  S.data.splits[g.id] = g;
  const at = sp.items.indexOf(cur);
  if (at >= 0) sp.items.splice(at, 1, g.id);
  else sp.items.unshift(g.id);
  sp.view = g.id;
  commit();
  return true;
}

// Preenche o painel em foco (vazio ou não) com um endereço.
export function fillFocusedPane(input) {
  const sp = space();
  const g = currentSplit(sp);
  const url = toUrl(input);
  if (!g || !url) return openTab(input);
  const old = g.panes[g.focus];
  const t = makeTab(sp.id, url);
  g.panes[g.focus] = t.id;
  if (old) { const at = sp.items.indexOf(g.id); sp.items.splice(at + 1, 0, old); }
  commit();
  fx.focus(t.id);
  return t;
}

// Leva uma aba que já existe para o painel em foco.
export function placeTabInFocusedPane(tid) {
  const sp = space();
  const g = currentSplit(sp);
  if (!g || splitOfTab(tid) || !S.data.tabs[tid]) { revealTab(tid); return; }
  const old = g.panes[g.focus];
  g.panes[g.focus] = tid;
  sp.items = sp.items.filter((x) => x !== tid);
  if (old && !sp.pinned.includes(old)) sp.items.splice(sp.items.indexOf(g.id) + 1, 0, old);
  touch(tid);
  commit();
  fx.focus(tid);
}

// Abre um link ao lado da aba de origem.
export function openInSplit(input, fromTid = focusedTabId()) {
  const url = toUrl(input);
  if (!url) return;
  const src = S.data.tabs[fromTid];
  if (src && src.spaceId !== S.data.current) revealTab(fromTid);
  const sp = space();
  let g = currentSplit(sp);
  if (g && g.panes.length >= MAX_PANES) { openTab(url, { after: fromTid }); return; }
  if (!g) {
    if (!sp.view) { openTab(url); return; }
    addPane();
    g = currentSplit(sp);
  } else {
    g.panes.push(null);
    g.focus = g.panes.length - 1;
  }
  fillFocusedPane(url);
}

export function focusPane(splitId, i) {
  const g = S.data.splits[splitId];
  if (!g || g.focus === i) return;
  g.focus = i;
  if (g.panes[i]) touch(g.panes[i]);
  commit();
}

// Fecha o painel: a aba volta para a lista (não é arquivada).
export function closePane(splitId, i) {
  const g = S.data.splits[splitId];
  if (!g) return;
  const sp = space(g.spaceId);
  const tid = g.panes[i];
  g.panes.splice(i, 1);
  g.focus = Math.max(0, Math.min(g.focus > i ? g.focus - 1 : g.focus, g.panes.length - 1));
  if (tid && !sp.pinned.includes(tid)) {
    const at = sp.items.indexOf(g.id);
    sp.items.splice(at + 1, 0, tid);
  }
  if (g.panes.length < 2) dissolveSplit(g.id, sp);
  commit();
}

export function dissolveSplit(splitId, sp = space()) {
  const g = S.data.splits[splitId];
  if (!g) return;
  const keep = g.panes.filter((id) => id && !sp.pinned.includes(id));
  const at = sp.items.indexOf(g.id);
  if (at >= 0) sp.items.splice(at, 1, ...keep);
  if (sp.view === g.id) sp.view = g.panes[g.focus] || g.panes.find(Boolean) || null;
  delete S.data.splits[splitId];
  commit();
}

// Esc com painel vazio: o painel some (nada de aba vazia).
export function dropEmptyPane() {
  const sp = space();
  const g = currentSplit(sp);
  if (!g) return;
  const i = g.panes.indexOf(null);
  if (i >= 0) closePane(g.id, i);
}

// ---------- Spaces ----------
function setCurrentSpace(id) {
  S.data.current = id;
}

export function goSpace(id) {
  if (!space(id) || id === S.data.current) return;
  // Não deixa painel vazio para trás.
  dropEmptyPaneSilently();
  setCurrentSpace(id);
  const sp = space();
  rt.overlay = null;
  if (!sp.view) rt.inlineFocus++;
  commit();
  const tid = focusedTabId(sp);
  if (tid) { touch(tid); fx.focus(tid); }
}

function dropEmptyPaneSilently() {
  const g = currentSplit();
  if (g && g.panes.includes(null)) closePane(g.id, g.panes.indexOf(null));
}

export function goSpaceIndex(i) {
  const sp = S.data.spaces[i];
  if (sp) goSpace(sp.id);
}

export function cycleSpace(dir) {
  const n = S.data.spaces.length;
  const i = S.data.spaces.findIndex((x) => x.id === S.data.current);
  goSpace(S.data.spaces[(i + dir + n) % n].id);
}

// profile: 'new' cria um perfil isolado; ou o id de um perfil existente.
export function createSpace({ name, color, profile }) {
  const nm = (name || '').trim() || 'Novo Space';
  let pid = profile;
  if (!pid || pid === 'new' || !S.data.profiles[pid]) {
    pid = uid('p');
    S.data.profiles[pid] = { id: pid, name: 'Perfil de ' + nm, favorites: [], bookmarks: [], adblock: true };
  }
  const sp = { id: uid('sp'), name: nm, color: color || COLORS[S.data.spaces.length % COLORS.length].id, profileId: pid, pinned: [], items: [], view: null };
  S.data.spaces.push(sp);
  setCurrentSpace(sp.id);
  rt.overlay = null;
  rt.inlineFocus++;
  commit();
  return sp;
}

export function updateSpace(id, { name, color }) {
  const sp = space(id);
  if (!sp) return;
  if (name && name.trim()) sp.name = name.trim();
  if (color) sp.color = color;
  commit();
}

export async function deleteSpace(id) {
  if (S.data.spaces.length <= 1) { showToast('O Fluxo precisa de pelo menos um Space'); return; }
  const sp = space(id);
  if (!sp) return;
  const tabIds = Object.values(S.data.tabs).filter((t) => t.spaceId === id).map((t) => t.id);
  tabIds.forEach((tid) => { fx.destroy(tid); delete S.data.tabs[tid]; });
  Object.values(S.data.splits).filter((g) => g.spaceId === id).forEach((g) => delete S.data.splits[g.id]);
  Object.values(S.data.folders).filter((f) => f.spaceId === id).forEach((f) => delete S.data.folders[f.id]);
  S.data.archive = S.data.archive.filter((a) => a.spaceId !== id);
  S.data.spaces = S.data.spaces.filter((x) => x.id !== id);
  const orphan = !S.data.spaces.some((x) => x.profileId === sp.profileId);
  if (orphan) {
    delete S.data.profiles[sp.profileId];
    delete S.data.history[sp.profileId];
    window.fluxo?.clearProfile(sp.profileId);
  }
  if (S.data.current === id) S.data.current = S.data.spaces[0].id;
  showToast(`Space “${sp.name}” excluído${orphan ? ' com os dados do perfil' : ''}`);
  commit();
}

export function moveSpace(id, dir) {
  const i = S.data.spaces.findIndex((x) => x.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= S.data.spaces.length) return;
  const [sp] = S.data.spaces.splice(i, 1);
  S.data.spaces.splice(j, 0, sp);
  commit();
}

export function setTheme(id) {
  S.data.theme = id === 'vidro' ? 'vidro' : 'claro';
  commit();
}

export function toggleSidebar() {
  S.data.sidebarHidden = !S.data.sidebarHidden;
  rt.peek = false;
  commit();
}

// ---------- Arquivamento automático ----------
// Abas soltas (não fixadas) sem uso há 12 h vão para o arquivo.
export function autoArchive() {
  const now = Date.now();
  for (const sp of S.data.spaces) {
    const visible = new Set(visiblePanes(sp).map((p) => p.id));
    for (const item of [...sp.items]) {
      const ids = S.data.splits[item] ? S.data.splits[item].panes.filter(Boolean) : [item];
      const stale = ids.every((tid) => {
        const t = S.data.tabs[tid];
        return t && !visible.has(tid) && now - (t.lastActive || 0) > AUTO_ARCHIVE_MS;
      });
      if (stale && ids.length) ids.forEach((tid) => archiveTab(tid, { toast: false, auto: true }));
    }
  }
}

export function markActive(tid) { touch(tid); }

// ---------- Overlays e avisos ----------
// Sem aba à vista, a pesquisa acontece na própria barra central da tela do
// Space (no lugar), não numa sobreposição.
export function openOverlay(o) {
  if (o?.type === 'search' && (o.mode === 'new' || o.mode === 'location') && !space().view) {
    rt.overlay = null;
    rt.inlineFocus++;
  } else rt.overlay = o;
  commit({ save: false });
}
export function closeOverlay() {
  const o = rt.overlay;
  rt.overlay = null;
  if (o?.type === 'search' && o.mode === 'pane') dropEmptyPane();
  // Fechar as boas-vindas (concluindo ou pulando) marca como vistas.
  if (o?.type === 'welcome') { S.data.welcomed = Date.now(); commit(); } else commit({ save: false });
  const tid = focusedTabId();
  if (tid) fx.focus(tid);
}

let toastTimer = null;
export function showToast(text, action = null) {
  rt.toast = { text, action, id: Date.now() };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { rt.toast = null; commit({ save: false }); }, action ? 5000 : 2600);
}

// ---------- Extensões, bloqueador e importação ----------
export async function refreshExtensions(pid = profileOf().id) {
  if (!window.fluxo?.extList) return;
  rt.ext[pid] = await window.fluxo.extList(pid);
  commit({ save: false });
}

export async function setAdblock(pid, on) {
  const prof = S.data.profiles[pid];
  if (!prof) return;
  prof.adblock = !!on;
  commit();
  const ok = await window.fluxo?.setAdblock(pid, !!on);
  if (on && ok === false) showToast('Não deu para baixar as listas do bloqueador agora. Ele tenta de novo ao abrir o Fluxo.');
  else showToast(on ? `Bloqueador ligado no perfil “${prof.name}”. Recarregue a página para ver.` : `Bloqueador desligado no perfil “${prof.name}”`);
}

// Junta o que veio de outro navegador ao perfil, sem duplicar.
export function mergeImport(pid, res) {
  const prof = S.data.profiles[pid];
  if (!prof) return {};
  const out = {};
  if (res.bookmarks?.length) {
    const have = new Set([...prof.bookmarks.map((b) => b.url), ...prof.favorites.map((f) => f.url)]);
    let n = 0;
    for (const b of res.bookmarks) {
      if (have.has(b.url)) continue;
      have.add(b.url);
      prof.bookmarks.push({ id: uid('b'), url: b.url, title: b.title, folder: b.folder || '', from: res.browser });
      n++;
    }
    if (prof.bookmarks.length > 5000) prof.bookmarks.length = 5000;
    out.bookmarks = n;
  }
  if (res.history?.length) {
    const list = (S.data.history[pid] ||= []);
    const byUrl = new Map(list.map((h) => [h.url, h]));
    let n = 0;
    for (const h of res.history) {
      const prev = byUrl.get(h.url);
      if (prev) { prev.n = (prev.n || 0) + (h.n || 0); prev.at = Math.max(prev.at || 0, h.at || 0); prev.title ||= h.title; continue; }
      const entry = { url: h.url, title: h.title, at: h.at, n: h.n || 1 };
      list.push(entry);
      byUrl.set(h.url, entry);
      n++;
    }
    list.sort((a, b) => (b.at || 0) - (a.at || 0));
    if (list.length > HISTORY_LIMIT) list.length = HISTORY_LIMIT;
    out.history = n;
  }
  commit();
  return out;
}

export function removeBookmark(pid, bid) {
  const prof = S.data.profiles[pid];
  if (!prof) return;
  prof.bookmarks = prof.bookmarks.filter((b) => b.id !== bid);
  commit();
}
