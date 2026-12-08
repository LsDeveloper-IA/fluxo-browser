// Interface do Fluxo (Preact + htm, sem etapa de build).
import { html, useState, useEffect, useRef, useLayoutEffect } from '../../../node_modules/htm/preact/standalone.module.js';
import * as A from './state.js';
import { suggestions, paneSearch, openWebStore } from './search.js';
import { MOD, SHIFT, isMac, prettyUrl, titleOf, initial, timeAgo, matches, hostOf } from './util.js';

// ---------- Ícones (traço simples, originais) ----------
const PATHS = {
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  sidebar: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  back: '<path d="M15 6l-6 6 6 6"/>',
  fwd: '<path d="M9 6l6 6-6 6"/>',
  reload: '<path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5"/>',
  split: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M12 4v16"/>',
  archive: '<rect x="3" y="4" width="18" height="5" rx="1.5"/><path d="M5 9v10h14V9M10 13h4"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  users: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><path d="M16 5.2a3 3 0 0 1 0 5.6M17.5 13.6A5.5 5.5 0 0 1 20.5 19"/>',
  star: '<path d="M12 4l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 16.4l-4.8 2.5.9-5.4-3.9-3.8 5.4-.8z"/>',
  pin: '<path d="M9 4h6l-1 5 3 3v2H7v-2l3-3zM12 14v6"/>',
  cmd: '<path d="M9 6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3z"/>',
  restore: '<path d="M4 12a8 8 0 1 0 2.3-5.6M4 4v5h5"/>',
  puzzle: '<path d="M9 4.5a2 2 0 0 1 4 0V6h3a1 1 0 0 1 1 1v3h-1.5a2 2 0 0 0 0 4H17v3a1 1 0 0 1-1 1h-3v-1.5a2 2 0 0 0-4 0V18H6a1 1 0 0 1-1-1v-3h1.5a2 2 0 0 0 0-4H5V7a1 1 0 0 1 1-1h3z"/>',
  shield: '<path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6z"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  history: '<path d="M4 12a8 8 0 1 0 2.3-5.6M4 4v5h5"/><path d="M12 8v4.5l3 2"/>',
  folderOpen: '<path d="M3.5 17V7.5a2 2 0 0 1 2-2h4l2 2.2h6a2 2 0 0 1 2 2v1"/><path d="M3.5 17l2.3-5.6a1.5 1.5 0 0 1 1.4-.9h13.1a1 1 0 0 1 .9 1.4L19 17.6a2 2 0 0 1-1.8 1.4H5.5a2 2 0 0 1-2-2z"/>',
  chevron: '<path d="M9 6l6 6-6 6"/>',
  folder: '<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.2h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
  pause: '<path d="M9 6v12M15 6v12"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z"/>',
  trash: '<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/>',
};
const Icon = ({ n, s = 16, w = 1.9 }) => html`<svg aria-hidden="true" width=${s} height=${s} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width=${w} stroke-linecap="round" stroke-linejoin="round" dangerouslySetInnerHTML=${{ __html: PATHS[n] }}></svg>`;

function Favicon({ src, label, size = 18, solid }) {
  const [badSrc, setBadSrc] = useState(null);
  if (src && badSrc !== src) return html`<img class="fav" src=${src} width=${size} height=${size} alt="" onError=${() => setBadSrc(src)} />`;
  return html`<span class=${'fav letter' + (solid ? ' solid' : '')} style=${{ width: size, height: size }} aria-hidden="true">${initial(label)}</span>`;
}

// ---------- Hook: re-renderiza quando o estado muda ----------
function useStore() {
  const [, setN] = useState(0);
  useEffect(() => A.subscribe(() => setN((n) => n + 1)), []);
}

// ---------- App ----------
export function App({ layer }) {
  useStore();
  const D = A.d();
  const sp = A.space();
  const c = A.themed(A.colorOf(sp));
  const ov = A.rt.overlay;

  const dark = A.theme() === 'vidro';
  useEffect(() => { window.fluxo?.setTheme({ bg: c.tint, fg: c.ink, dark }); }, [c.tint, c.ink, dark]);
  // Mac: os botões da janela só aparecem com a barra lateral à vista.
  const lights = !D.sidebarHidden || A.rt.peek;
  useEffect(() => { window.fluxo?.setTrafficLights?.(lights); }, [lights]);
  // Posiciona as páginas uma vez por renderização (sem laço a cada quadro).
  useLayoutEffect(() => { layer.sync(); });

  // Esconder/fixar a barra: o layout muda de uma vez (as páginas são
  // redimensionadas uma só vez) e o deslocamento é animado só com transform.
  const prevHidden = useRef(D.sidebarHidden);
  useLayoutEffect(() => {
    if (prevHidden.current === D.sidebarHidden) return;
    prevHidden.current = D.sidebarHidden;
    const content = document.querySelector('.content');
    const pages = document.getElementById('pages');
    const side = document.querySelector('.sidebar');
    const dx = (side?.offsetWidth || 272) + 8;
    const from = D.sidebarHidden ? dx : -dx;
    for (const el of [content, pages]) {
      if (!el) continue;
      el.getAnimations().forEach((a) => a.cancel());
      el.animate([{ transform: `translateX(${from}px)` }, { transform: 'translateX(0)' }],
        { duration: 150, easing: 'cubic-bezier(.16, 1, .3, 1)' });
    }
  }, [D.sidebarHidden]);

  const cls = ['app', 'theme-' + A.theme(), isMac ? 'mac' : 'win', D.sidebarHidden ? 'sidebar-hidden' : '', A.rt.peek ? 'peek' : '', A.rt.fullscreen ? 'fullscreen' : ''].join(' ');
  return html`
    <div class=${cls} style=${{ '--accent': c.accent, '--tint': c.tint, '--ink': c.ink }}>
      <${Sidebar} />
      ${D.sidebarHidden && html`<div class="edge" onMouseEnter=${() => { A.rt.peek = true; A.commit({ save: false }); }}></div>`}
      <${Content} />
      ${ov?.type === 'search' && html`<${SearchOverlay} key=${'s' + ov.mode} ov=${ov} />`}
      ${ov?.type === 'archive' && html`<${ArchiveOverlay} />`}
      ${ov?.type === 'history' && html`<${HistoryOverlay} key=${'h' + (ov.query || '')} ov=${ov} />`}
      ${ov?.type === 'downloads' && html`<${DownloadsPanel} />`}
      ${ov?.type === 'space' && html`<${SpaceOverlay} key=${ov.mode + (ov.id || '')} ov=${ov} />`}
      ${ov?.type === 'find' && html`<${FindBar} key=${'f' + A.focusedTabId()} layer=${layer} ov=${ov} />`}
      ${ov?.type === 'extensions' && html`<${ExtensionsOverlay} />`}
      ${ov?.type === 'import' && html`<${ImportOverlay} />`}
      ${ov?.type === 'welcome' && html`<${Welcome} />`}
      ${A.rt.toast && html`<${Toast} key=${A.rt.toast.id} t=${A.rt.toast} />`}
    </div>`;
}

// ---------- Barra lateral ----------
function Sidebar() {
  const D = A.d();
  const sp = A.space();
  const prof = A.profileOf(sp);
  const ftid = A.focusedTabId(sp);
  const ft = A.tab(ftid);
  const sharers = D.spaces.filter((x) => x.profileId === sp.profileId && x.id !== sp.id);
  const leave = useRef(0);

  const onLeave = () => {
    if (!D.sidebarHidden) return;
    clearTimeout(leave.current);
    leave.current = setTimeout(() => { A.rt.peek = false; A.commit({ save: false }); }, 280);
  };
  const onEnter = () => clearTimeout(leave.current);
  const pane = useRef(null);
  const swipe = useRef({ dx: 0, end: 0, lock: 0 });

  // Dois dedos na horizontal sobre a barra trocam de Space. A lista segue os
  // dedos só com transform (sem renderizar nada); ao soltar, troca ou volta.
  const onWheel = (e) => {
    const st = swipe.current;
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) * 1.2 && !st.dx) return;
    if (st.lock) { clearTimeout(st.lock); st.lock = setTimeout(() => { st.lock = 0; }, 250); return; } // inércia depois de trocar
    const el = pane.current;
    if (!el || D.spaces.length < 2) return;
    st.dx += e.deltaX;
    const w = el.clientWidth || 240;
    const shown = Math.max(-w, Math.min(w, st.dx));
    el.style.transition = 'none';
    el.style.transform = `translateX(${-shown}px)`;
    el.style.opacity = String(1 - Math.min(0.5, Math.abs(shown) / w));
    clearTimeout(st.end);
    st.end = setTimeout(() => {
      const go = Math.abs(st.dx) > w * 0.28 ? Math.sign(st.dx) : 0;
      st.dx = 0;
      el.style.transition = 'transform .12s ease-out, opacity .12s ease-out';
      el.style.transform = '';
      el.style.opacity = '';
      if (go) { st.lock = setTimeout(() => { st.lock = 0; }, 250); A.cycleSpace(go); }
    }, 90);
  };

  return html`
    <aside class="sidebar" aria-label="Barra lateral" onMouseLeave=${onLeave} onMouseEnter=${onEnter} onWheel=${onWheel}>
      <div class="side-top drag">
        <div class="lights-space"></div>
        <div class="grow"></div>
        <button class="icon-btn" aria-label=${'Voltar'} disabled=${!A.rt.nav[ftid]?.back} onClick=${() => A.fx.goBack(ftid)}><${Icon} n="back" /></button>
        <button class="icon-btn" aria-label=${'Avançar'} disabled=${!A.rt.nav[ftid]?.forward} onClick=${() => A.fx.goForward(ftid)}><${Icon} n="fwd" /></button>
        <button class="icon-btn" aria-label=${'Recarregar'} disabled=${!ft} onClick=${() => A.fx.reload(ftid)}><${Icon} n="reload" s=${15} /></button>
        <button class="icon-btn" aria-label=${`${D.sidebarHidden ? 'Fixar' : 'Esconder'} barra lateral (${MOD}S)`} title=${`${MOD}S`} onClick=${A.toggleSidebar}><${Icon} n="sidebar" s=${17} /></button>
      </div>

      <button class="url-btn" onClick=${() => A.openOverlay({ type: 'search', mode: ft ? 'location' : 'new' })} title="Editar endereço (${MOD}L)">
        <${Icon} n="search" s=${14} w=${2.2} />
        <span class="url-text">${ft ? prettyUrl(ft.url) : 'Buscar ou digitar endereço'}</span>
        ${ft && A.zoomOf(ft.url) !== 1 && html`<span class="zoom-chip" role="button" tabindex="0" title=${`Zoom deste site. Clique para voltar a 100% (${MOD}0)`}
          onClick=${(e) => { e.stopPropagation(); window.__fluxoZoom?.(0); }}>${Math.round(A.zoomOf(ft.url) * 100)}%</span>`}
        ${A.rt.loading[ftid] && html`<span class="spinner" aria-label="Carregando"></span>`}
        <kbd>${MOD}T</kbd>
      </button>

      <${ExtensionBar} prof=${prof} />

      <${Favorites} prof=${prof} />

      <div class="side-scroll">
        <div class="space-pane" key=${sp.id} ref=${pane}>
          <${PinnedSection} sp=${sp} />
          <${TodaySection} sp=${sp} />
        </div>
      </div>

      <button class="profile-chip" title="Contas, cookies, histórico e favoritos deste Space" onClick=${() => A.openOverlay({ type: 'space', mode: 'edit', id: sp.id })}>
        <${Icon} n=${sharers.length ? 'users' : 'lock'} s=${12} />
        <span class="grow ellipsis"><strong>${sp.name}</strong> · ${prof.name}</span>
        <span class="tag">${sharers.length ? 'compartilhado' : 'isolado'}</span>
      </button>

      <${UpdateChip} />

      <div class="side-foot">
        <button class="foot-ico" aria-label=${`Arquivo${D.archive.length ? ` (${D.archive.length})` : ''}`} title="Arquivo" onClick=${() => A.openOverlay({ type: 'archive' })}>
          <${Icon} n="archive" s=${15} />${D.archive.length > 0 && html`<span class="badge"></span>`}
        </button>
        <${SpaceSwitcher} />
        <${DownloadsButton} />
        <button class="foot-ico" aria-label="Novo Space" title="Novo Space" onClick=${() => A.openOverlay({ type: 'space', mode: 'new' })}><${Icon} n="plus" s=${15} w=${2.1} /></button>
      </div>
    </aside>`;
}

// Versão nova já baixada: um chip discreto acima do rodapé.
function UpdateChip() {
  const u = A.rt.update;
  if (!u || u.status !== 'ready') return null;
  return html`
    <button class="update-chip" title=${`Fecha e abre o Fluxo ${u.version}. Suas abas e Spaces continuam onde estão.`} onClick=${() => window.fluxo.restartToUpdate()}>
      <span class="update-dot"></span>
      <span class="grow ellipsis">Versão ${u.version} pronta</span>
      <span class="update-go">Reiniciar</span>
    </button>`;
}

function Favorites({ prof }) {
  const [over, setOver] = useState(false);
  const dragTab = drag.id && A.tab(drag.id);
  if (!prof.favorites.length && !dragTab) return null;
  const drop = {
    onDragOver: (e) => { if (!A.tab(drag.id)) return; e.preventDefault(); e.stopPropagation(); setOver(true); },
    onDragLeave: () => setOver(false),
    onDrop: (e) => { e.preventDefault(); e.stopPropagation(); setOver(false); const id = drag.id; drag.id = null; if (A.tab(id)) A.favoriteTab(id); },
  };
  const menu = async (e, f) => {
    e.preventDefault();
    const id = await window.fluxo.popupMenu([{ id: 'open', label: 'Abrir' }, { id: 'copy', label: 'Copiar endereço' }, { type: 'separator' }, { id: 'rm', label: 'Remover dos favoritos' }]);
    if (id === 'open') A.openFavorite(f);
    if (id === 'copy') window.fluxo.copyText(f.url);
    if (id === 'rm') A.removeFavorite(f.id);
  };
  // Sem favoritos ainda: a área de soltar flutua por cima, sem empurrar a lista.
  if (!prof.favorites.length) return html`
    <div class="favs-ghost"><div class=${'drop-hint favs-drop' + (over ? ' drop-into' : '')} ...${drop}>Solte aqui para favoritar</div></div>`;
  return html`
    <div class=${'favs' + (over ? ' drop-into' : '')} role="list" aria-label="Favoritos do perfil" ...${drop}>
      ${prof.favorites.map((f) => html`
        <button role="listitem" key=${f.id} class="fav-tile" title=${f.title + '\n' + prettyUrl(f.url)} aria-label=${f.title} onClick=${() => A.openFavorite(f)} onContextMenu=${(e) => menu(e, f)}>
          <${Favicon} src=${f.favicon} label=${f.title || hostOf(f.url)} size=${20} />
        </button>`)}
    </div>`;
}

// Arrastar e soltar entre Fixadas (e suas pastas), Hoje, Favoritos e Spaces.
const drag = { id: null };
// Mostra as áreas de soltar logo depois do início (mexer no DOM durante o
// dragstart cancela o arraste no Chromium).
const dragBegan = () => setTimeout(() => A.commit({ save: false }), 0);
// Se a aba arrastada some da tela (o Space trocou no meio), o dragend não
// chega; o primeiro movimento do mouse sem botão encerra o arraste.
window.addEventListener('mousemove', (e) => { if (drag.id && e.buttons === 0) { drag.id = null; A.commit({ save: false }); } });
function dropProps(zone, index, setOver, folder = null, key = index) {
  return {
    onDragOver: (e) => { if (!drag.id) return; e.preventDefault(); e.stopPropagation(); setOver?.(key); },
    onDragLeave: () => setOver?.(null),
    onDrop: (e) => { e.preventDefault(); e.stopPropagation(); setOver?.(null); if (drag.id) A.moveItem(drag.id, zone, index, folder); drag.id = null; },
  };
}

// Campo de renomear no lugar do nome (Enter salva, Esc cancela, vazio volta ao título da página).
function RenameInput({ id, value }) {
  const ref = useRef(null);
  const done = useRef(false);
  // O valor entra só ao abrir: renderizações seguintes (páginas carregando) não apagam o que foi digitado.
  useLayoutEffect(() => { const el = ref.current; if (!el) return; el.value = value; el.focus(); el.select(); }, []);
  const finish = (v) => { if (done.current) return; done.current = true; A.finishRename(id, v); };
  return html`<input ref=${ref} class="rename-input" aria-label="Novo nome" spellcheck="false"
    onClick=${(e) => e.stopPropagation()} onDblClick=${(e) => e.stopPropagation()}
    onKeyDown=${(e) => { e.stopPropagation(); if (e.key === 'Enter') finish(e.currentTarget.value); if (e.key === 'Escape') finish(null); }}
    onBlur=${(e) => finish(e.currentTarget.value)} />`;
}

// Fixadas em árvore: pastas (até 5 níveis) e abas. Pasta fechada ainda
// mostra a aba que está na tela, como no Arc.
function PinnedSection({ sp }) {
  const [over, setOver] = useState(null);
  const show = sp.pinned.length > 0 || drag.id;
  if (!show) return null;
  const shown = A.visiblePanes(sp).map((p) => p.id);
  const rows = [];
  const walk = (parent, depth) => {
    for (const id of A.childrenOf(sp, parent)) {
      const f = A.folder(id);
      if (!f) { rows.push(html`<${TabRow} key=${id} tid=${id} sp=${sp} pinned zone="pinned" index=${sp.pinned.indexOf(id)} depth=${depth} folderId=${parent} over=${over === id} setOver=${setOver} />`); continue; }
      rows.push(html`<${FolderRow} key=${id} f=${f} sp=${sp} depth=${depth} over=${over} setOver=${setOver} />`);
      if (f.open) walk(id, depth + 1);
      else for (const tid of A.folderTabs(id)) if (shown.includes(tid)) rows.push(html`<${TabRow} key=${tid} tid=${tid} sp=${sp} pinned zone="pinned" index=${sp.pinned.indexOf(tid)} depth=${depth + 1} folderId=${A.parentOf(tid)} over=${over === tid} setOver=${setOver} />`);
    }
  };
  walk(null, 0);
  return html`
    <section class="sec" ...${dropProps('pinned', sp.pinned.length, setOver, null, 'end')}
      onContextMenu=${async (e) => { e.preventDefault(); if (await window.fluxo.popupMenu([{ id: 'nf', label: 'Nova pasta' }]) === 'nf') A.createFolder({ spaceId: sp.id }); }}>
      <div class="sec-head"><span>Fixadas</span><span class="grow"></span>
        <button class="text-btn hover-only" title="Nova pasta" aria-label="Nova pasta" onClick=${() => A.createFolder({ spaceId: sp.id })}><${Icon} n="plus" s=${12} w=${2.2} /></button>
      </div>
      ${rows}
      ${!sp.pinned.length && html`<div class="drop-hint">Solte aqui para fixar neste Space</div>`}
    </section>`;
}

async function folderMenu(e, f, sp) {
  e.preventDefault();
  e.stopPropagation();
  const id = await window.fluxo.popupMenu([
    { id: 'ren', label: 'Renomear pasta' },
    { id: 'sub', label: 'Nova subpasta', enabled: A.folderPath(f.id).length < A.MAX_FOLDER_DEPTH },
    { id: 'unload', label: 'Descarregar abas da pasta' },
    { type: 'separator' },
    { id: 'unpack', label: 'Desagrupar pasta' },
    { id: 'del', label: 'Excluir pasta (abas vão para o arquivo)' },
  ]);
  if (id === 'ren') A.startRename(f.id);
  if (id === 'sub') A.createFolder({ spaceId: sp.id, parent: f.id });
  if (id === 'unload') A.unloadFolder(f.id);
  if (id === 'unpack') A.unpackFolder(f.id);
  if (id === 'del') A.deleteFolder(f.id);
}

function FolderRow({ f, sp, depth, over, setOver }) {
  const renaming = A.rt.renaming === f.id;
  const into = 'in:' + f.id;
  return html`
    <div class=${'row folder-row' + (over === f.id ? ' drop-over' : '') + (over === into ? ' drop-into' : '')} style=${{ '--depth': depth }}
      draggable=${renaming ? 'false' : 'true'}
      onDragStart=${(e) => { drag.id = f.id; e.dataTransfer.effectAllowed = 'move'; }}
      onDragEnd=${() => { drag.id = null; setOver?.(null); A.commit({ save: false }); }}
      ...${dropProps('pinned', sp.pinned.length, setOver, f.id, into)}
      onContextMenu=${(e) => folderMenu(e, f, sp)}>
      <button class="row-main" aria-expanded=${f.open} onClick=${() => !renaming && A.toggleFolder(f.id)} title=${f.name}>
        <span class="row-ico folder-ico"><${Icon} n=${f.open ? 'folderOpen' : 'folder'} s=${16} /></span>
        ${renaming
          ? html`<${RenameInput} id=${f.id} value=${f.name} />`
          : html`<span class="grow ellipsis" onDblClick=${(e) => { e.stopPropagation(); A.startRename(f.id); }}>${f.name}</span>`}
      </button>
    </div>`;
}

function TodaySection({ sp }) {
  const [over, setOver] = useState(null);
  const empty = sp.items.length === 0;
  return html`
    <section class="sec grow-sec" ...${dropProps('items', sp.items.length, setOver)}>
      <div class="sec-head">
        <span>Hoje</span><span class="grow"></span>
        ${!empty && html`<button class="text-btn" onClick=${A.archiveToday} title=${`${MOD}${SHIFT}K`}>Arquivar tudo</button>`}
      </div>
      <button class="row new-row" onClick=${() => A.openOverlay({ type: 'search', mode: 'new' })}>
        <span class="row-ico"><${Icon} n="plus" s=${15} w=${2.2} /></span><span class="grow">Nova aba</span><kbd class="hover-kbd">${MOD}T</kbd>
      </button>
      ${sp.items.map((id, i) => (A.split(id)
        ? html`<${SplitRow} key=${id} g=${A.split(id)} sp=${sp} index=${i} over=${over === i} setOver=${setOver} />`
        : html`<${TabRow} key=${id} tid=${id} sp=${sp} zone="items" index=${i} over=${over === i} setOver=${setOver} />`))}
      ${empty && html`<div class="empty-note">Nada aberto hoje. ${MOD}W manda a aba para o arquivo: nada se perde.</div>`}
    </section>`;
}

async function tabMenu(e, tid, sp) {
  e.preventDefault();
  const t = A.tab(tid);
  if (!t) return;
  const pinned = sp.pinned.includes(tid);
  const others = A.d().spaces.filter((x) => x.id !== sp.id);
  const folders = Object.values(A.d().folders).filter((f) => f.spaceId === sp.id && f.id !== t.folder);
  const changed = pinned && A.pinChanged(t);
  const id = await window.fluxo.popupMenu([
    ...(changed ? [
      { id: 'reset', label: 'Voltar ao endereço fixado' },
      { id: 'keep', label: 'Fixar este endereço' },
      { type: 'separator' },
    ] : []),
    { id: 'pin', label: pinned ? 'Desafixar' : 'Fixar neste Space' },
    { id: 'rename', label: 'Renomear' },
    { id: 'newfolder', label: pinned ? 'Nova pasta com esta aba' : 'Fixar numa pasta nova' },
    ...(folders.length || t.folder ? [{ label: 'Mover para a pasta', submenu: [
      ...(t.folder ? [{ id: 'unfolder', label: 'Fora das pastas' }] : []),
      ...folders.map((f) => ({ id: 'folder:' + f.id, label: A.folderPath(f.id).map((x) => A.folder(x).name).join(' › ') })),
    ] }] : []),
    { id: 'fav', label: A.isFavorite(t.url, sp) ? 'Remover dos favoritos' : 'Favoritar (vale para o perfil)' },
    { type: 'separator' },
    { id: 'split', label: 'Abrir ao lado (split view)' },
    { id: 'dup', label: 'Duplicar' },
    { id: 'copy', label: 'Copiar endereço' },
    ...(others.length ? [{ label: 'Enviar para o Space', submenu: others.map((x) => ({ id: 'move:' + x.id, label: x.name })) }] : []),
    { type: 'separator' },
    { id: 'archive', label: pinned ? `Descarregar (${MOD}W)` : `Arquivar (${MOD}W)` },
  ]);
  if (id === 'pin') A.togglePin(tid);
  if (id === 'reset') A.resetPinned(tid);
  if (id === 'keep') A.pinCurrentUrl(tid);
  if (id === 'rename') A.startRename(tid);
  if (id === 'newfolder') A.createFolder({ spaceId: sp.id, tabs: [tid], before: pinned ? tid : null, parent: pinned ? t.folder || null : null });
  if (id === 'unfolder') A.moveItem(tid, 'pinned', sp.pinned.length, null);
  if (id && id.startsWith('folder:')) A.moveItem(tid, 'pinned', sp.pinned.length, id.slice(7));
  if (id === 'fav') A.toggleFavorite(tid);
  if (id === 'split') A.openInSplit(t.url, A.focusedTabId(sp) !== tid ? A.focusedTabId(sp) : tid);
  if (id === 'dup') A.duplicateTab(tid);
  if (id === 'copy') window.fluxo.copyText(t.url);
  if (id === 'archive') A.archiveTab(tid);
  if (id && id.startsWith('move:')) A.moveTabToSpace(tid, id.slice(5));
}

function TabRow({ tid, sp, pinned, zone, index, over, setOver, depth = 0, folderId = null }) {
  const t = A.tab(tid);
  if (!t) return null;
  const active = A.visiblePanes(sp).some((p) => p.id === tid) && !A.currentSplit(sp);
  const inView = A.visiblePanes(sp).some((p) => p.id === tid);
  const loaded = !pinned || inView || window.__fluxoHasView?.(tid);
  const renaming = A.rt.renaming === tid;
  // Fixada que saiu do endereço original: o ícone vira "voltar" e aparece uma barra antes do nome.
  const changed = pinned && A.pinChanged(t);
  const icon = A.rt.loading[tid] ? html`<span class="spinner small"></span>` : html`<${Favicon} src=${t.favicon} label=${titleOf(t)} />`;
  return html`
    <div class=${'row tab-row' + (active || (pinned && inView) ? ' active' : '') + (over ? ' drop-over' : '') + (loaded ? '' : ' unloaded') + (changed ? ' pin-changed' : '')}
      style=${depth ? { '--depth': depth } : null}
      draggable=${renaming ? 'false' : 'true'}
      onDragStart=${(e) => { drag.id = tid; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', t.url); dragBegan(); }}
      onDragEnd=${() => { drag.id = null; setOver?.(null); A.commit({ save: false }); }}
      ...${dropProps(zone, index, setOver, folderId, pinned ? tid : index)}
      onContextMenu=${(e) => tabMenu(e, tid, sp)}>
      <button class="row-main" onClick=${() => !renaming && A.revealTab(tid)} title=${titleOf(t) + '\n' + prettyUrl(t.url)}>
        ${changed
          ? html`<span class="row-ico pin-reset" role="button" tabindex="-1" aria-label="Voltar ao endereço fixado"
              title=${`Voltar ao endereço fixado\n${MOD}-clique: a página atual continua numa aba nova`}
              onClick=${(e) => { e.stopPropagation(); A.resetPinned(tid, { separate: e.metaKey || e.ctrlKey }); }}>
              <span class="pin-fav">${icon}</span><span class="pin-back"><${Icon} n="restore" s=${14} w=${2.2} /></span></span>
            <span class="pin-slash" aria-hidden="true">/</span>`
          : html`<span class="row-ico">${icon}</span>`}
        ${renaming
          ? html`<${RenameInput} id=${tid} value=${titleOf(t)} />`
          : html`<span class="grow ellipsis" onDblClick=${(e) => { e.stopPropagation(); A.startRename(tid); }}>${titleOf(t)}</span>`}
      </button>
      <button class="row-x" aria-label=${(pinned ? 'Descarregar ' : 'Arquivar ') + titleOf(t)} title=${(pinned ? 'Descarregar' : 'Arquivar') + ` (${MOD}W)`} onClick=${() => A.archiveTab(tid)}>
        <${Icon} n="x" s=${13} w=${2.2} />
      </button>
    </div>`;
}

function SplitRow({ g, sp, index, over, setOver }) {
  const active = sp.view === g.id;
  const tabs = g.panes.map((id) => A.tab(id)).filter(Boolean);
  return html`
    <div class=${'row split-row' + (active ? ' active' : '') + (over ? ' drop-over' : '')}
      draggable="true"
      onDragStart=${() => { drag.id = g.id; }}
      onDragEnd=${() => { drag.id = null; setOver?.(null); }}
      ...${dropProps('items', index, setOver)}
      onContextMenu=${async (e) => {
        e.preventDefault();
        const id = await window.fluxo.popupMenu([{ id: 'un', label: 'Desfazer split' }, { id: 'arch', label: 'Arquivar todas as abas do split' }]);
        if (id === 'un') A.dissolveSplit(g.id);
        if (id === 'arch') g.panes.filter(Boolean).forEach((tid) => A.archiveTab(tid, { toast: false }));
      }}>
      <button class="row-main" onClick=${() => A.showItem(g.id)}>
        <span class="row-ico split-ico"><${Icon} n="split" s=${12} w=${2.4} /></span>
        <span class="split-favs">${tabs.map((t) => html`<${Favicon} key=${t.id} src=${t.favicon} label=${titleOf(t)} size=${16} />`)}</span>
        <span class="grow ellipsis">${tabs.map((t) => titleOf(t)).join('  ·  ') || 'Split'}</span>
        <span class="muted small">${g.panes.length}</span>
      </button>
      <button class="row-x" aria-label="Desfazer split" title="Desfazer split" onClick=${() => A.dissolveSplit(g.id)}><${Icon} n="x" s=${13} w=${2.2} /></button>
    </div>`;
}

function SpaceSwitcher() {
  const D = A.d();
  const [over, setOver] = useState(null);
  const hover = useRef(0);
  const menu = async (e, x, i) => {
    e.preventDefault();
    const id = await window.fluxo.popupMenu([
      { id: 'edit', label: 'Editar Space…' },
      { id: 'left', label: 'Mover para a esquerda', enabled: i > 0 },
      { id: 'right', label: 'Mover para a direita', enabled: i < D.spaces.length - 1 },
      { type: 'separator' },
      { id: 'del', label: 'Excluir Space…', enabled: D.spaces.length > 1 },
    ]);
    if (id === 'edit') A.openOverlay({ type: 'space', mode: 'edit', id: x.id });
    if (id === 'left') A.moveSpace(x.id, -1);
    if (id === 'right') A.moveSpace(x.id, 1);
    if (id === 'del') {
      const shared = D.spaces.some((y) => y.id !== x.id && y.profileId === x.profileId);
      const msg = `Excluir o Space “${x.name}”? As abas dele somem${shared ? '.' : ' e os dados do perfil (logins, cookies, histórico) são apagados.'}`;
      if (window.confirm(msg)) A.deleteSpace(x.id);
    }
  };
  return html`
    <div class="spaces" role="group" aria-label="Spaces">
      ${D.spaces.map((x, i) => {
        const c = A.themed(A.colorOf(x));
        const on = x.id === D.current;
        return html`<button key=${x.id} class=${'space-dot' + (on ? ' on' : '') + (over === x.id ? ' drop-into' : '')} style=${{ '--sc': c.accent }}
          onDragOver=${(e) => {
            if (!A.tab(drag.id)) return;
            e.preventDefault();
            if (over !== x.id) setOver(x.id);
            // Parar em cima do pontinho troca de Space; aí dá para soltar no lugar exato da lista.
            if (!on && !hover.current) hover.current = setTimeout(() => { hover.current = 0; A.goSpace(x.id); }, 450);
          }}
          onDragLeave=${() => { clearTimeout(hover.current); hover.current = 0; setOver(null); }}
          onDrop=${(e) => { e.preventDefault(); clearTimeout(hover.current); hover.current = 0; setOver(null); const id = drag.id; drag.id = null; if (A.tab(id)) A.moveTabToSpace(id, x.id); }}
          aria-label=${`Space ${x.name}${i < 9 ? ` (${MOD}${i + 1})` : ''}`} aria-pressed=${on} title=${`${x.name}${i < 9 ? ` · ${MOD}${i + 1}` : ''}`}
          onClick=${() => A.goSpace(x.id)} onContextMenu=${(e) => menu(e, x, i)}><span class="pip"></span></button>`;
      })}
    </div>`;
}

// ---------- Área das páginas ----------
function Content() {
  const D = A.d();
  const sp = A.space();
  const g = A.currentSplit(sp);
  const panes = A.visiblePanes(sp);
  const n = panes.length;
  const cols = n <= 1 ? '1fr' : n === 4 ? '1fr 1fr' : `repeat(${n}, minmax(0, 1fr))`;
  const rows = n === 4 ? '1fr 1fr' : '1fr';
  return html`
    <main class="content">
      <div class="drag-strip drag" aria-hidden="true"></div>
      ${n === 0
        ? html`<${EmptySpace} sp=${sp} />`
        : html`<div class=${'panes n' + n} style=${{ gridTemplateColumns: cols, gridTemplateRows: rows }}>
            ${panes.map((p) => html`<${Pane} key=${(p.id || 'empty') + ':' + p.i} p=${p} g=${g} n=${n} />`)}
          </div>`}
    </main>`;
}

function EmptySpace({ sp }) {
  return html`
    <div class="empty-space">
      <div class="empty-title">${sp.name}</div>
      <${InlineSearch} key=${sp.id} />
      <div class="muted small">Este Space usa o perfil “${A.profileOf(sp).name}”.</div>
    </div>`;
}

// Barra da tela inicial do Space: digita-se nela mesma, e as sugestões abrem
// logo abaixo. Sem sobreposição: ela só faz sentido quando já há um site aberto.
function InlineSearch() {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const [focused, setFocused] = useState(false);
  const input = useRef(null);
  const listRef = useRef(null);
  const typed = q.trim();
  const results = typed ? suggestions('new', q) : [];
  const open = focused && results.length > 0;

  // Pedidos de foco: abrir o app, trocar de Space, ⌘T, clicar na barra lateral.
  useEffect(() => { input.current?.focus(); }, [A.rt.inlineFocus]);
  useEffect(() => setSel(0), [q]);
  useEffect(() => { listRef.current?.querySelector('.res.sel')?.scrollIntoView({ block: 'nearest' }); }, [sel]);

  const pick = (r) => {
    if (!r) return;
    setQ('');
    r.run();
    A.commit({ save: false });
  };
  const onKey = (e) => {
    if (e.key === 'ArrowDown' || (e.key === 'n' && e.ctrlKey)) { e.preventDefault(); setSel((x) => Math.min(x + 1, results.length - 1)); }
    else if (e.key === 'ArrowUp' || (e.key === 'p' && e.ctrlKey)) { e.preventDefault(); setSel((x) => Math.max(x - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); if (typed) pick(results[sel]); }
    else if (e.key === 'Escape') { e.preventDefault(); if (q) setQ(''); else e.currentTarget.blur(); }
  };

  return html`
    <div class=${'inline-search' + (open ? ' open' : '') + (focused ? ' focused' : '')}>
      <div class="big-search as-input" onMouseDown=${(e) => { if (e.target !== input.current) { e.preventDefault(); input.current?.focus(); } }}>
        <${Icon} n="search" s=${17} w=${2.1} />
        <label for="iq" class="sr">Buscar ou digitar endereço</label>
        <input id="iq" ref=${input} class="grow" value=${q} placeholder="Buscar ou digitar endereço" autocomplete="off" spellcheck="false"
          onInput=${(e) => setQ(e.currentTarget.value)} onKeyDown=${onKey}
          onFocus=${() => setFocused(true)} onBlur=${() => setFocused(false)} />
        ${!focused && html`<kbd>${MOD}T</kbd>`}
      </div>
      ${open && html`
        <div class="inline-results results" ref=${listRef} role="listbox" onMouseDown=${(e) => e.preventDefault()}>
          ${results.map((r, i) => html`
            <button key=${i} role="option" aria-selected=${i === sel} class=${'res' + (i === sel ? ' sel' : '')}
              onMouseMove=${() => sel !== i && setSel(i)} onClick=${() => pick(r)}>
              <span class="res-kind">${r.kind}</span>
              ${r.icon !== undefined && html`<${Favicon} src=${r.icon} label=${r.label.replace(/^.*?: /, '')} size=${16} />`}
              <span class="res-label ellipsis">${r.label}${r.sub && html`<span class="res-sub"> ${r.sub}</span>`}</span>
              ${r.key && html`<kbd>${r.key}</kbd>`}
            </button>`)}
        </div>`}
    </div>`;
}

// Painel sem barra própria: a página ocupa tudo. O endereço fica só na barra
// lateral; no split, o painel em foco ganha só uma borda na cor do Space.
function Pane({ p, g, n }) {
  const t = A.tab(p.id);
  const split = n > 1;
  const focus = () => { if (g) A.focusPane(g.id, p.i); };
  return html`
    <section class=${'pane' + (p.focused ? ' focused' : '') + (split ? ' in-split' : '')} aria-label=${t ? titleOf(t) : 'Painel vazio'} onMouseDown=${focus}>
      ${t
        ? html`<div class="slot" data-tab=${t.id}></div>`
        : html`<div class="slot empty-slot">
            <button class="big-search small" onClick=${(e) => { e.stopPropagation(); focus(); A.openOverlay({ type: 'search', mode: 'pane' }); }}>
              <${Icon} n="search" s=${16} /><span class="grow">O que abrir neste painel?</span>
            </button>
          </div>`}
      ${split && A.rt.loading[p.id] && html`<div class="pane-progress"></div>`}
    </section>`;
}

// ---------- Barra de pesquisa (nova aba, endereço, painel, comandos) ----------
function SearchOverlay({ ov }) {
  const ft = A.tab(A.focusedTabId());
  const [q, setQ] = useState(ov.mode === 'location' && ft ? ft.url : (ov.query || ''));
  const [sel, setSel] = useState(0);
  const input = useRef(null);
  const listRef = useRef(null);
  const results = suggestions(ov.mode, ov.mode === 'location' && ft && q === ft.url ? '' : q);

  useEffect(() => {
    const el = input.current;
    if (!el) return;
    el.focus();
    if (ov.mode === 'location') el.select();
  }, []);
  useEffect(() => setSel(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector('.res.sel')?.scrollIntoView({ block: 'nearest' });
  }, [sel]);

  const pick = (r) => {
    if (!r) return;
    const mode = ov.mode;
    A.rt.overlay = null;
    r.run();
    if (!A.rt.overlay && mode === 'pane') A.dropEmptyPane();
    A.commit({ save: false });
    if (!A.rt.overlay) { const tid = A.focusedTabId(); if (tid) A.fx.focus(tid); }
  };
  const onKey = (e) => {
    if (e.key === 'ArrowDown' || (e.key === 'n' && e.ctrlKey)) { e.preventDefault(); setSel((s) => Math.min(s + 1, results.length - 1)); }
    else if (e.key === 'ArrowUp' || (e.key === 'p' && e.ctrlKey)) { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      if (ov.mode === 'location' && ft && q === ft.url) { A.closeOverlay(); return; }
      if (!q.trim() && ov.mode !== 'command' && !results[sel]) return;
      pick(results[sel]);
    } else if (e.key === 'Escape') { e.preventDefault(); A.closeOverlay(); }
  };

  const ph = { new: 'Buscar, digitar endereço ou comando…', location: 'Digite um endereço ou busca…', pane: 'O que abrir neste painel?', command: 'Digite um comando…' }[ov.mode];
  const foot = {
    new: 'A aba só nasce quando você aperta Enter ou escolhe um resultado. Esc fecha sem deixar aba vazia.',
    location: 'Enter abre aqui mesmo, na aba atual.',
    pane: 'Esc fecha o painel vazio. O split aparece como uma aba só na barra lateral.',
    command: 'Tudo que o Fluxo faz está aqui. Digite para filtrar.',
  }[ov.mode];

  return html`
    <div class="scrim" onMouseDown=${(e) => { if (e.target === e.currentTarget) A.closeOverlay(); }}>
      <div class="palette" role="dialog" aria-label="Barra de pesquisa">
        <div class="palette-input">
          <${Icon} n=${ov.mode === 'command' ? 'cmd' : 'search'} s=${18} w=${2.1} />
          <label for="q" class="sr">${ph}</label>
          <input id="q" ref=${input} value=${q} placeholder=${ph} autocomplete="off" spellcheck="false"
            onInput=${(e) => setQ(e.currentTarget.value)} onKeyDown=${onKey} />
          <button class="esc" onClick=${A.closeOverlay}>Esc</button>
        </div>
        ${results.length > 0 && html`
          <div class="results" ref=${listRef} role="listbox">
            ${results.map((r, i) => html`
              <button key=${i} role="option" aria-selected=${i === sel} class=${'res' + (i === sel ? ' sel' : '')}
                onMouseMove=${() => sel !== i && setSel(i)} onClick=${() => pick(r)}>
                <span class="res-kind">${r.kind}</span>
                ${r.icon !== undefined && html`<${Favicon} src=${r.icon} label=${r.label.replace(/^.*?: /, '')} size=${16} />`}
                <span class="res-label ellipsis">${r.label}${r.sub && html`<span class="res-sub"> ${r.sub}</span>`}</span>
                ${r.key && html`<kbd>${r.key}</kbd>`}
              </button>`)}
          </div>`}
        <div class="palette-foot">${foot}</div>
      </div>
    </div>`;
}

// ---------- Arquivo ----------
function ArchiveOverlay() {
  const [q, setQ] = useState('');
  const input = useRef(null);
  useEffect(() => input.current?.focus(), []);
  const D = A.d();
  const list = D.archive.filter((a) => !q.trim() || matches(q, a.title, a.url, A.space(a.spaceId)?.name));
  const day = (ts) => {
    const d0 = new Date(); d0.setHours(0, 0, 0, 0);
    if (ts >= d0.getTime()) return 'Hoje';
    if (ts >= d0.getTime() - 86400000) return 'Ontem';
    if (ts >= d0.getTime() - 6 * 86400000) return 'Esta semana';
    return 'Mais antigas';
  };
  let last = null;
  return html`
    <div class="scrim" onMouseDown=${(e) => { if (e.target === e.currentTarget) A.closeOverlay(); }}>
      <div class="palette archive" role="dialog" aria-label="Arquivo" onKeyDown=${(e) => { if (e.key === 'Escape') A.closeOverlay(); }}>
        <div class="palette-input">
          <strong class="dlg-title">Arquivo</strong>
          <label for="aq" class="sr">Pesquisar no arquivo</label>
          <input id="aq" ref=${input} class="boxed" value=${q} placeholder="Pesquisar abas arquivadas…" onInput=${(e) => setQ(e.currentTarget.value)}
            onKeyDown=${(e) => { if (e.key === 'Enter' && list[0]) A.restoreArchived(list[0].id); }} />
          <button class="esc" onClick=${A.closeOverlay}>Esc</button>
        </div>
        <div class="results">
          ${list.slice(0, 300).map((a) => {
            const g = day(a.at);
            const head = g !== last ? html`<div class="group-head">${g}</div>` : null;
            last = g;
            const sp = A.space(a.spaceId);
            return html`${head}<div class="arch-row" key=${a.id}>
              <span class="dot" style=${{ background: sp ? A.themed(A.colorOf(sp)).accent : '#999' }} title=${sp?.name || ''}></span>
              <${Favicon} src=${a.favicon} label=${a.title} size=${16} />
              <span class="grow arch-text"><span class="ellipsis">${a.title}</span><span class="res-sub ellipsis">${sp?.name || 'Space excluído'} · ${prettyUrl(a.url)} · ${timeAgo(a.at)}</span></span>
              <button class="soft-btn" onClick=${() => A.restoreArchived(a.id)}><${Icon} n="restore" s=${13} />Restaurar</button>
            </div>`;
          })}
          ${!list.length && html`<div class="empty-note pad">${D.archive.length ? 'Nenhuma aba arquivada com esse nome.' : 'O arquivo está vazio. Abas que você fecha com ' + MOD + 'W aparecem aqui.'}</div>`}
        </div>
        <div class="palette-foot">${MOD}W arquiva em vez de fechar. Abas soltas sem uso entram aqui sozinhas depois de 12 h. ${MOD}${SHIFT}T reabre a última.</div>
      </div>
    </div>`;
}

// ---------- Novo Space / Editar Space ----------
function SpaceOverlay({ ov }) {
  const D = A.d();
  const editing = ov.mode === 'edit' ? A.space(ov.id) : null;
  const [name, setName] = useState(editing?.name || '');
  const [color, setColor] = useState(editing?.color || A.COLORS[D.spaces.length % A.COLORS.length].id);
  const [profile, setProfile] = useState('new');
  const input = useRef(null);
  useEffect(() => input.current?.focus(), []);
  const c = A.themed(A.COLORS.find((x) => x.id === color));

  const seen = new Set();
  const reuse = D.spaces.filter((x) => (seen.has(x.profileId) ? false : seen.add(x.profileId))).map((x) => ({
    key: x.profileId,
    label: `Usar o perfil “${D.profiles[x.profileId].name}”`,
    sub: `Já usado por: ${D.spaces.filter((y) => y.profileId === x.profileId).map((y) => y.name).join(', ')}. Logins e favoritos ficam compartilhados.`,
  }));
  const opts = [{ key: 'new', label: 'Perfil novo, isolado (recomendado)', sub: 'Logins, cookies, histórico e extensões só deste Space. Nenhuma conta vaza.' }, ...reuse];

  const submit = (e) => {
    e?.preventDefault();
    if (editing) { A.updateSpace(editing.id, { name, color }); A.closeOverlay(); } else A.createSpace({ name, color, profile });
  };
  const sharers = editing ? D.spaces.filter((y) => y.profileId === editing.profileId && y.id !== editing.id) : [];

  return html`
    <div class="scrim" onMouseDown=${(e) => { if (e.target === e.currentTarget) A.closeOverlay(); }}>
      <form class="dialog" role="dialog" aria-label=${editing ? 'Editar Space' : 'Novo Space'} onSubmit=${submit} onKeyDown=${(e) => { if (e.key === 'Escape') A.closeOverlay(); }} style=${{ '--accent': c.accent, '--tint': c.tint }}>
        <strong class="dlg-title big">${editing ? 'Editar Space' : 'Novo Space'}</strong>
        <div class="field">
          <label for="ns-name">Nome</label>
          <input id="ns-name" ref=${input} value=${name} placeholder="Ex.: Estudos" onInput=${(e) => setName(e.currentTarget.value)} />
        </div>
        <div class="field">
          <span class="label">Cor</span>
          <div class="swatches" role="group" aria-label="Cor do Space">
            ${A.COLORS.map((x) => html`<button type="button" key=${x.id} class=${'swatch' + (x.id === color ? ' on' : '')} style=${{ background: A.themed(x).accent }} aria-label=${x.name} aria-pressed=${x.id === color} onClick=${() => setColor(x.id)}></button>`)}
          </div>
        </div>
        <div class="field">
          <span class="label">Perfil (contas, cookies, histórico, favoritos)</span>
          ${editing
            ? html`<div class="opt on static"><span class="radio"></span><span><span class="opt-label">${D.profiles[editing.profileId].name}</span>
                <span class="opt-sub">${sharers.length ? `Compartilhado com: ${sharers.map((y) => y.name).join(', ')}.` : 'Isolado: só este Space usa este perfil.'} O perfil é escolhido ao criar o Space.</span></span></div>`
            : opts.map((o) => html`<button type="button" key=${o.key} class=${'opt' + (profile === o.key ? ' on' : '')} aria-pressed=${profile === o.key} onClick=${() => setProfile(o.key)}>
                <span class="radio"></span><span><span class="opt-label">${o.label}</span><span class="opt-sub">${o.sub}</span></span>
              </button>`)}
        </div>
        <div class="dlg-actions">
          <button type="button" class="soft-btn lg" onClick=${A.closeOverlay}>Cancelar</button>
          <button type="submit" class="primary-btn">${editing ? 'Salvar' : 'Criar Space'}</button>
        </div>
      </form>
    </div>`;
}

// ---------- Buscar na página ----------
// Buscar na página (⌘F). Lembra a última busca; ⌘G / ⌘⇧G andam entre os
// resultados mesmo com o foco dentro da página.
function FindBar({ layer, ov }) {
  const tid = A.focusedTabId();
  const [q, setQ] = useState(A.rt.findQuery || '');
  const [res, setRes] = useState(null);
  const input = useRef(null);
  const qRef = useRef(q);
  qRef.current = q;

  // Electron: findNext true começa uma busca nova; false vai para o próximo.
  const find = (text, { next = false, forward = true } = {}) => {
    if (!text) { layer.call(tid, (wv) => wv.stopFindInPage('clearSelection')); setRes(null); return; }
    layer.call(tid, (wv) => wv.findInPage(text, { findNext: !next, forward }));
  };
  useEffect(() => {
    const el = input.current;
    el?.focus();
    el?.select();
    window.__fluxoFound = (id, r) => { if (id === tid) setRes(r); };
    window.__fluxoFindFocus = () => { input.current?.focus(); input.current?.select(); };
    window.__fluxoFindStep = (forward) => {
      if (!qRef.current) { input.current?.focus(); return; }
      find(qRef.current, { next: true, forward });
    };
    if (q) {
      find(q);
      if (ov?.step) setTimeout(() => find(q, { next: true, forward: ov.step > 0 }), 60);
    }
    return () => {
      window.__fluxoFound = null;
      window.__fluxoFindFocus = null;
      window.__fluxoFindStep = null;
      layer.call(tid, (wv) => wv.stopFindInPage('keepSelection'));
    };
  }, []);

  const none = res && q && res.matches === 0;
  return html`
    <div class=${'findbar' + (none ? ' none' : '')} role="search">
      <${Icon} n="search" s=${14} w=${2.2} />
      <label for="fq" class="sr">Buscar na página</label>
      <input id="fq" ref=${input} value=${q} placeholder="Buscar na página" autocomplete="off" spellcheck="false"
        onInput=${(e) => { const v = e.currentTarget.value; setQ(v); A.rt.findQuery = v; find(v); }}
        onKeyDown=${(e) => {
          if (e.key === 'Enter') { e.preventDefault(); find(q, { next: true, forward: !e.shiftKey }); }
          if (e.key === 'Escape') { e.preventDefault(); A.closeOverlay(); }
        }} />
      <span class="find-count" aria-live="polite">${!q || !res ? '' : none ? 'Nada' : `${res.activeMatchOrdinal || 0} de ${res.matches}`}</span>
      <button class="icon-btn" aria-label="Anterior" title=${`Anterior (${MOD}${SHIFT}G)`} disabled=${!q} onClick=${() => find(q, { next: true, forward: false })}><${Icon} n="back" s=${14} /></button>
      <button class="icon-btn" aria-label="Próximo" title=${`Próximo (${MOD}G)`} disabled=${!q} onClick=${() => find(q, { next: true, forward: true })}><${Icon} n="fwd" s=${14} /></button>
      <button class="icon-btn" aria-label="Fechar" title="Esc" onClick=${A.closeOverlay}><${Icon} n="x" s=${14} /></button>
    </div>`;
}

// ---------- Histórico ----------
function dayLabel(ts) {
  const d0 = new Date(); d0.setHours(0, 0, 0, 0);
  const t0 = d0.getTime();
  if (ts >= t0) return 'Hoje';
  if (ts >= t0 - 86400000) return 'Ontem';
  const d = new Date(ts);
  const opts = ts >= t0 - 6 * 86400000 ? { weekday: 'long' } : { weekday: 'short', day: 'numeric', month: 'long', ...(d.getFullYear() !== d0.getFullYear() ? { year: 'numeric' } : {}) };
  return d.toLocaleDateString('pt-BR', opts);
}
const hhmm = (ts) => new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

function HistoryOverlay({ ov }) {
  const [q, setQ] = useState(ov.query || '');
  const [sel, setSel] = useState(0);
  const input = useRef(null);
  const listRef = useRef(null);
  useEffect(() => { input.current?.focus(); input.current?.select(); }, []);
  useEffect(() => setSel(0), [q]);
  useEffect(() => { listRef.current?.querySelector('.arch-row.sel')?.scrollIntoView({ block: 'nearest' }); }, [sel]);
  const sp = A.space();
  const prof = A.profileOf(sp);
  const all = A.historyOf(sp);
  const list = (q.trim() ? all.filter((h) => matches(q, h.title, h.url)) : all).slice(0, 400);
  const open = (h, where) => {
    A.rt.overlay = null;
    if (where === 'split') A.openInSplit(h.url);
    else { const t = A.openTab(h.url); if (t) window.__fluxoFocus?.(t.id); }
    A.commit({ save: false });
  };
  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel((x) => Math.min(x + 1, list.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((x) => Math.max(x - 1, 0)); }
    else if (e.key === 'Enter' && list[sel]) { e.preventDefault(); open(list[sel], e.shiftKey ? 'split' : 'tab'); }
    else if (e.key === 'Escape') { e.preventDefault(); A.closeOverlay(); }
    else if ((e.key === 'Backspace' || e.key === 'Delete') && (e.metaKey || e.ctrlKey) && list[sel]) { e.preventDefault(); A.removeHistory(list[sel].url, sp); }
  };
  const clear = () => {
    if (window.confirm(`Apagar todo o histórico do perfil “${prof.name}”? Logins e cookies continuam.`)) A.clearHistory(sp);
  };
  let last = null;
  return html`
    <div class="scrim" onMouseDown=${(e) => { if (e.target === e.currentTarget) A.closeOverlay(); }}>
      <div class="palette archive" role="dialog" aria-label="Histórico">
        <div class="palette-input">
          <strong class="dlg-title">Histórico</strong>
          <label for="hq" class="sr">Pesquisar no histórico</label>
          <input id="hq" ref=${input} class="boxed" value=${q} placeholder="Pesquisar por título ou endereço…" autocomplete="off" spellcheck="false"
            onInput=${(e) => setQ(e.currentTarget.value)} onKeyDown=${onKey} />
          <button class="esc" onClick=${A.closeOverlay}>Esc</button>
        </div>
        <div class="results" ref=${listRef} role="listbox">
          ${list.map((h, i) => {
            const g = dayLabel(h.at);
            const head = g !== last ? html`<div class="group-head">${g}</div>` : null;
            last = g;
            return html`${head}<div key=${h.url} role="option" aria-selected=${i === sel} class=${'arch-row hist-row' + (i === sel ? ' sel' : '')}
              onMouseMove=${() => sel !== i && setSel(i)} onClick=${() => open(h)}>
              <${Favicon} label=${hostOf(h.url)} size=${16} />
              <span class="grow arch-text"><span class="ellipsis">${h.title || prettyUrl(h.url)}</span><span class="res-sub ellipsis">${prettyUrl(h.url)}</span></span>
              <span class="res-sub hist-time">${hhmm(h.at)}</span>
              <button class="row-x show" aria-label=${'Apagar do histórico: ' + (h.title || h.url)} title="Apagar do histórico"
                onClick=${(e) => { e.stopPropagation(); A.removeHistory(h.url, sp); }}><${Icon} n="x" s=${12} w=${2.2} /></button>
            </div>`;
          })}
          ${!list.length && html`<div class="empty-note pad">${all.length ? 'Nada no histórico com esse texto.' : 'O histórico deste perfil está vazio.'}</div>`}
        </div>
        <div class="palette-foot hist-foot">
          <span class="grow">Perfil “${prof.name}”. Enter abre numa aba nova; ${SHIFT}Enter abre ao lado.</span>
          ${all.length > 0 && html`<button class="text-btn" onClick=${clear}>Limpar histórico</button>`}
        </div>
      </div>
    </div>`;
}

// ---------- Downloads ----------
const MB = 1024 * 1024;
function size(n) {
  if (!(n > 0)) return '';
  if (n < 1024) return `${n} B`;
  if (n < MB) return `${Math.round(n / 1024)} KB`;
  if (n < 1024 * MB) return `${(n / MB).toFixed(n < 10 * MB ? 1 : 0).replace('.', ',')} MB`;
  return `${(n / 1024 / MB).toFixed(1).replace('.', ',')} GB`;
}

function dlProgress() {
  const active = A.d().downloads.filter((x) => x.state === 'progressing');
  if (!active.length) return null;
  const total = active.reduce((a, x) => a + (x.total || 0), 0);
  const got = active.reduce((a, x) => a + (x.received || 0), 0);
  return { n: active.length, ratio: total > 0 ? Math.min(1, got / total) : null };
}

function DownloadsButton() {
  const D = A.d();
  if (!D.downloads.length) return null;
  const p = dlProgress();
  const R = 7.5;
  const C = 2 * Math.PI * R;
  return html`
    <button class=${'foot-ico dl-btn' + (p ? ' active' : '')} aria-label=${p ? `Downloads: ${p.n} em andamento` : 'Downloads'} title=${`Downloads (${MOD}${SHIFT}J)`}
      onClick=${() => A.openOverlay({ type: 'downloads' })}>
      ${p && html`<svg class=${'dl-ring' + (p.ratio === null ? ' spin' : '')} width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
        <circle cx="11" cy="11" r=${R} class="track" />
        <circle cx="11" cy="11" r=${R} class="bar" stroke-dasharray=${C} stroke-dashoffset=${C * (1 - (p.ratio ?? 0.25))} />
      </svg>`}
      <${Icon} n="download" s=${p ? 11 : 15} w=${p ? 2.4 : 1.9} />
      ${!p && A.rt.dlUnseen && html`<span class="badge"></span>`}
    </button>`;
}

function DownloadsPanel() {
  const D = A.d();
  useEffect(() => { A.rt.dlUnseen = false; window.__fluxoCheckDownloads?.(); }, []);
  const list = D.downloads;
  const status = (x) => {
    if (x.state === 'progressing') {
      const pct = x.total > 0 ? ` · ${Math.round((100 * x.received) / x.total)}%` : '';
      return x.paused ? `Pausado · ${size(x.received)}${x.total ? ' de ' + size(x.total) : ''}` : `${size(x.received) || '0 KB'}${x.total ? ' de ' + size(x.total) : ''}${pct}`;
    }
    if (x.state === 'completed') return x.missing ? 'Arquivo apagado ou movido' : `${size(x.total || x.received)}${x.total || x.received ? ' · ' : ''}${timeAgo(x.at)}`;
    if (x.state === 'cancelled') return 'Cancelado';
    return 'Falhou';
  };
  const ext = (name) => (/\.([a-z0-9]{1,4})$/i.exec(name || '')?.[1] || '').toUpperCase();
  return html`
    <div class="scrim clear" onMouseDown=${(e) => { if (e.target === e.currentTarget) A.closeOverlay(); }}
      onKeyDown=${(e) => { if (e.key === 'Escape') A.closeOverlay(); }}>
      <div class="dl-panel" role="dialog" aria-label="Downloads" tabindex="-1" ref=${(el) => el && !el.contains(document.activeElement) && el.focus()}>
        <div class="dl-head">
          <strong class="grow">Downloads</strong>
          <button class="icon-btn" aria-label="Abrir a pasta Downloads" title="Abrir a pasta Downloads" onClick=${() => window.fluxo.openDownloadsFolder()}><${Icon} n="folder" s=${15} /></button>
          ${list.some((x) => x.state !== 'progressing') && html`<button class="text-btn" onClick=${A.clearDownloads}>Limpar</button>`}
        </div>
        <div class="dl-list">
          ${list.map((x) => {
            const going = x.state === 'progressing';
            const ok = x.state === 'completed' && !x.missing;
            const pct = going && x.total > 0 ? (100 * x.received) / x.total : null;
            return html`<div key=${x.id} class=${'dl-row' + (ok ? ' ok' : '') + (going ? ' going' : '') + (!going && !ok ? ' off' : '')}
              title=${x.name + '\n' + (x.url || '')}
              onClick=${() => ok && A.openDownload(x)}>
              <span class="dl-ico">${ext(x.name) || html`<${Icon} n="download" s=${13} />`}</span>
              <span class="grow dl-text">
                <span class="ellipsis">${x.name}</span>
                <span class="res-sub ellipsis">${status(x)}</span>
                ${going && html`<span class=${'dl-bar' + (pct === null ? ' indet' : '')}><span style=${{ width: pct === null ? '30%' : pct + '%' }}></span></span>`}
              </span>
              ${going && html`<button class="row-x show" aria-label=${x.paused ? 'Continuar' : 'Pausar'} title=${x.paused ? 'Continuar' : 'Pausar'}
                onClick=${(e) => { e.stopPropagation(); window.fluxo.downloadAction(x.id, x.paused ? 'resume' : 'pause'); }}><${Icon} n=${x.paused ? 'play' : 'pause'} s=${12} w=${2.2} /></button>`}
              ${going && html`<button class="row-x show" aria-label="Cancelar download" title="Cancelar"
                onClick=${(e) => { e.stopPropagation(); window.fluxo.downloadAction(x.id, 'cancel'); }}><${Icon} n="x" s=${12} w=${2.2} /></button>`}
              ${ok && html`<button class="row-x" aria-label="Mostrar na pasta" title=${isMac ? 'Mostrar no Finder' : 'Mostrar na pasta'}
                onClick=${(e) => { e.stopPropagation(); window.fluxo.showDownload(x.path); }}><${Icon} n="folder" s=${13} /></button>`}
              ${!going && html`<button class="row-x" aria-label="Tirar da lista" title="Tirar da lista (o arquivo fica)"
                onClick=${(e) => { e.stopPropagation(); A.removeDownload(x.id); }}><${Icon} n="x" s=${12} w=${2.2} /></button>`}
            </div>`;
          })}
          ${!list.length && html`<div class="empty-note pad">Nada baixado ainda. Os arquivos vão direto para a pasta Downloads.</div>`}
        </div>
      </div>
    </div>`;
}

function Toast({ t }) {
  return html`
    <div class="toast" role="status">
      <span>${t.text}</span>
      ${t.action && html`<button onClick=${() => { A.rt.toast = null; t.action.run(); }}>${t.action.label}</button>`}
    </div>`;
}

// ---------- Extensões ----------
// Ícones das extensões do perfil, logo abaixo do endereço (sem barra superior).
// Clicar abre o popup da extensão ao lado; o botão de peça abre a lista.
function ExtensionBar({ prof }) {
  const list = A.rt.ext[prof.id] || [];
  if (!list.length) return null;
  return html`
    <div class="ext-bar" role="toolbar" aria-label="Extensões">
      <browser-action-list key=${prof.id} class="ext-actions" partition=${'persist:fluxo-' + prof.id} tab=${A.rt.activeWc || -1} alignment="bottom right"></browser-action-list>
      <span class="grow"></span>
      <button class="icon-btn ext-more" aria-label="Extensões deste perfil" title="Extensões deste perfil" onClick=${() => A.openOverlay({ type: 'extensions' })}><${Icon} n="puzzle" s=${15} w=${1.8} /></button>
    </div>`;
}

const SUGGESTED = [
  { name: 'Bitwarden', url: 'https://chromewebstore.google.com/detail/nngceckbapebfimnlniiiahkandclblb' },
  { name: '1Password', url: 'https://chromewebstore.google.com/detail/aeblfdkhhhdcdjpifhhbdiojplfjncoa' },
];

function ExtensionsOverlay() {
  const D = A.d();
  const sp = A.space();
  const prof = A.profileOf(sp);
  const list = A.rt.ext[prof.id];
  const users = D.spaces.filter((x) => x.profileId === prof.id).map((x) => x.name);
  useEffect(() => { A.refreshExtensions(prof.id); }, [prof.id]);

  const addFolder = async () => {
    const r = await window.fluxo.extInstallFolder(prof.id);
    if (r?.ok) A.showToast(`“${r.name}” adicionada ao perfil “${prof.name}”`);
    else if (r && !r.canceled) A.showToast(r.error || 'Não deu para adicionar essa extensão');
    A.refreshExtensions(prof.id);
  };
  const remove = async (e) => {
    if (!window.confirm(`Remover “${e.name}” do perfil “${prof.name}”? Os dados dela neste perfil são apagados.`)) return;
    await window.fluxo.extRemove(prof.id, e.id);
    A.showToast(`“${e.name}” removida`);
    A.refreshExtensions(prof.id);
  };
  const open = (url) => { A.closeOverlay(); const t = A.openTab(url); if (t) window.__fluxoFocus?.(t.id); };

  return html`
    <div class="scrim" onMouseDown=${(e) => { if (e.target === e.currentTarget) A.closeOverlay(); }}>
      <div class="dialog ext-dialog" role="dialog" aria-label="Extensões" tabindex="-1" ref=${(el) => el && !el.contains(document.activeElement) && el.focus()}
        onKeyDown=${(e) => { if (e.key === 'Escape') A.closeOverlay(); }}>
        <div>
          <strong class="dlg-title big">Extensões</strong>
          <div class="muted small dlg-sub">Perfil “${prof.name}” · vale para ${users.length > 1 ? 'os Spaces ' : 'o Space '}${users.join(', ')}. Outros perfis não enxergam estas extensões.</div>
        </div>

        <div class="ext-actions-row">
          <button class="soft-btn lg" onClick=${() => { A.closeOverlay(); openWebStore(); }}><${Icon} n="plus" s=${14} />Chrome Web Store</button>
          <button class="soft-btn lg" onClick=${addFolder}>De uma pasta…</button>
          <button class="soft-btn lg" onClick=${() => A.openOverlay({ type: 'import', preset: 'extensions' })}><${Icon} n="download" s=${14} />Do Dia ou Chrome</button>
        </div>

        <div class="ext-list">
          ${list === undefined && html`<div class="empty-note">Carregando…</div>`}
          ${list && !list.length && html`
            <div class="empty-note">
              Nenhuma extensão neste perfil. Para começar, um gerenciador de senhas:
              ${SUGGESTED.map((x) => html` <button class="link-btn" key=${x.name} onClick=${() => open(x.url)}>${x.name}</button>`)}.
            </div>`}
          ${(list || []).map((e) => html`
            <div class="ext-row" key=${e.id}>
              <${Favicon} src=${e.icon} label=${e.name} size=${24} />
              <span class="grow arch-text">
                <span class="ellipsis">${e.name}</span>
                <span class="res-sub ellipsis">versão ${e.version}${e.hasAction ? '' : ' · sem ícone na barra lateral'}</span>
                ${e.warning && html`<span class="res-sub ext-warn" title=${e.warning}>Não compatível: ${e.warning}</span>`}
              </span>
              ${e.options && html`<button class="soft-btn" onClick=${() => open(e.options)}>Opções</button>`}
              <button class="soft-btn" onClick=${() => remove(e)}>Remover</button>
            </div>`)}
        </div>

        <button class=${'opt toggle-opt' + (prof.adblock ? ' on' : '')} aria-pressed=${!!prof.adblock} onClick=${() => A.setAdblock(prof.id, !prof.adblock)}>
          <span class="row-ico"><${Icon} n="shield" s=${18} /></span>
          <span class="grow"><span class="opt-label">Bloqueador de anúncios e rastreadores</span>
            <span class="opt-sub">Embutido no Fluxo, com as listas do uBlock (EasyList e outras). O uBlock Origin em si não roda mais em navegadores Chromium.</span></span>
          <span class=${'switch' + (prof.adblock ? ' on' : '')} aria-hidden="true"></span>
        </button>

        <div class="muted small">Ícone no topo da barra lateral: clique para abrir a extensão, clique direito para opções. Atalhos de teclado das extensões ainda não funcionam no Fluxo.</div>
      </div>
    </div>`;
}

// ---------- Importar de outro navegador ----------
const WHAT = [
  { id: 'bookmarks', label: 'Favoritos', sub: 'Aparecem na pesquisa (⌘T e ⌘K) como “Favorito”.' },
  { id: 'history', label: 'Histórico', sub: 'Os 1.500 sites mais recentes, para a pesquisa completar endereços.' },
  { id: 'cookies', label: 'Continuar logado nos sites', sub: 'Copia as sessões (cookies). O Mac pede sua senha para liberar a chave do navegador.', needs: 'canCookies' },
  { id: 'extensions', label: 'Extensões', sub: 'Copia as extensões instaladas. Você entra nelas de novo (o gerenciador de senhas pede login).', needs: 'hasExtensions' },
];

function ImportOverlay() {
  const D = A.d();
  const ov = A.rt.overlay;
  const [sources, setSources] = useState(null);
  const [src, setSrc] = useState(null);
  const [pid, setPid] = useState(A.profileOf().id);
  const [what, setWhat] = useState(ov.preset === 'extensions' ? { extensions: true } : { bookmarks: true, history: true, cookies: true, extensions: true });
  const [step, setStep] = useState('pick'); // pick | running | done
  const [result, setResult] = useState(null);

  useEffect(() => {
    window.fluxo.importSources().then((list) => {
      setSources(list);
      setSrc((list.find((x) => x.id.startsWith('dia:')) || list[0])?.id || null);
    });
  }, []);
  const cur = sources?.find((x) => x.id === src);
  const avail = (w) => !w.needs || cur?.[w.needs];
  const chosen = WHAT.filter((w) => what[w.id] && avail(w));

  const seenP = new Set();
  const profs = D.spaces.filter((x) => (seenP.has(x.profileId) ? false : seenP.add(x.profileId))).map((x) => ({
    id: x.profileId, name: D.profiles[x.profileId].name, spaces: D.spaces.filter((y) => y.profileId === x.profileId).map((y) => y.name).join(', '),
  }));

  const run = async () => {
    setStep('running');
    const flags = Object.fromEntries(chosen.map((w) => [w.id, true]));
    const res = await window.fluxo.importRun({ sourceId: src, profileId: pid, what: flags });
    const merged = res.error ? {} : A.mergeImport(pid, res);
    setResult({ ...res, merged });
    setStep('done');
    if (flags.extensions) A.refreshExtensions(pid);
  };
  const close = () => A.closeOverlay();

  return html`
    <div class="scrim" onMouseDown=${(e) => { if (e.target === e.currentTarget && step !== 'running') close(); }}>
      <div class="dialog" role="dialog" aria-label="Importar de outro navegador" tabindex="-1" ref=${(el) => el && !el.contains(document.activeElement) && el.focus()}
        onKeyDown=${(e) => { if (e.key === 'Escape' && step !== 'running') close(); }}>
        <strong class="dlg-title big">Importar de outro navegador</strong>
        ${step === 'pick' && html`
          ${sources === null && html`<div class="empty-note">Procurando navegadores…</div>`}
          ${sources && !sources.length && html`<div class="empty-note">Não encontrei Dia, Arc, Chrome, Brave nem Edge neste computador.</div>`}
          ${sources?.length > 0 && html`
            <div class="field">
              <span class="label">De onde</span>
              ${sources.map((x) => html`<button type="button" key=${x.id} class=${'opt' + (src === x.id ? ' on' : '')} aria-pressed=${src === x.id} onClick=${() => setSrc(x.id)}>
                <span class="radio"></span><span><span class="opt-label">${x.browser}</span><span class="opt-sub">${x.profile}</span></span></button>`)}
            </div>
            <div class="field">
              <span class="label">O que trazer</span>
              ${WHAT.map((w) => html`<button type="button" key=${w.id} disabled=${!avail(w)} class=${'opt' + (what[w.id] && avail(w) ? ' on' : '')} aria-pressed=${!!what[w.id] && avail(w)}
                onClick=${() => setWhat({ ...what, [w.id]: !what[w.id] })}>
                <span class="check">${what[w.id] && avail(w) && html`<${Icon} n="check" s=${12} w=${3} />`}</span>
                <span><span class="opt-label">${w.label}</span><span class="opt-sub">${avail(w) ? w.sub : 'Não disponível para este navegador neste sistema.'}</span></span></button>`)}
            </div>
            <div class="field">
              <span class="label">Para qual perfil</span>
              ${profs.map((p) => html`<button type="button" key=${p.id} class=${'opt' + (pid === p.id ? ' on' : '')} aria-pressed=${pid === p.id} onClick=${() => setPid(p.id)}>
                <span class="radio"></span><span><span class="opt-label">${p.name}</span><span class="opt-sub">Spaces: ${p.spaces}</span></span></button>`)}
            </div>
            <div class="muted small">Senhas salvas não vêm junto: o Fluxo não guarda senhas. Exporte as senhas do ${cur?.browser || 'navegador'} para o Bitwarden ou o 1Password e use a extensão dele aqui.</div>`}
          <div class="dlg-actions">
            <button type="button" class="soft-btn lg" onClick=${close}>Cancelar</button>
            <button type="button" class="primary-btn" disabled=${!cur || !chosen.length} onClick=${run}>Importar</button>
          </div>`}
        ${step === 'running' && html`<div class="import-running"><span class="spinner"></span><span>Importando do ${cur?.browser}… ${what.cookies && cur?.canCookies ? 'Se o Mac pedir, clique em “Permitir”.' : ''}</span></div>`}
        ${step === 'done' && result && html`
          <ul class="import-summary">
            ${result.error && html`<li>${result.error}</li>`}
            ${result.bookmarks && html`<li><strong>${result.merged.bookmarks ?? 0}</strong> favoritos novos (de ${result.bookmarks.length}).</li>`}
            ${result.history && html`<li><strong>${result.merged.history ?? 0}</strong> endereços no histórico.</li>`}
            ${result.historyError && html`<li>Histórico: não deu para ler (${result.historyError}).</li>`}
            ${result.cookies && html`<li>${result.cookies.ok ? html`Sessões: <strong>${result.cookies.count}</strong> cookies copiados. Recarregue os sites abertos.` : 'Sessões: ' + result.cookies.error}</li>`}
            ${result.extensions && html`<li>Extensões: ${result.extensions.added.length ? html`<strong>${result.extensions.added.map((x) => x.name).join(', ')}</strong>` : 'nenhuma nova'}.
              ${result.extensions.failed.length > 0 && html` Não carregaram: ${result.extensions.failed.map((x) => x.name).join(', ')}.`}</li>`}
          </ul>
          <div class="dlg-actions"><button type="button" class="primary-btn" onClick=${close}>Pronto</button></div>`}
      </div>
    </div>`;
}

// ---------- Boas-vindas ----------
// Aparece no primeiro uso (e pelo ⌘K, "Ver boas-vindas"). Uma abertura curta
// com a marca desenhando as ondas do Fluxo e depois três passos úteis: o
// visual, trazer as coisas do outro navegador e virar o navegador padrão.
// Tudo pulável (Esc ou "Pular"); só transform e opacity nas animações.
const WELCOME_STEPS = 5; // abertura, visual, importar, padrão, atalhos

function WaveMark({ size = 96 }) {
  // As mesmas três ondas do ícone do app, desenhadas uma depois da outra.
  const d = [
    'M300 410 C 400 330, 500 330, 560 400 S 690 480, 740 400',
    'M284 540 C 384 460, 484 460, 544 530 S 674 610, 724 530',
    'M300 670 C 400 590, 500 590, 560 660 S 690 740, 740 660',
  ];
  return html`
    <svg class="w-mark" width=${size} height=${size} viewBox="100 100 824 824" aria-hidden="true">
      <rect class="w-mark-bg" x="100" y="100" width="824" height="824" rx="186" />
      ${d.map((p, i) => html`<path class=${'w-wave w' + i} d=${p} pathLength="1" />`)}
    </svg>`;
}

function ThemeCard({ id, name, on, onPick }) {
  return html`
    <button type="button" class=${'w-theme' + (on ? ' on' : '')} onClick=${onPick} aria-pressed=${on}>
      <span class=${'w-mini mini-' + id}>
        <span class="mini-side"><i></i><i></i><i></i><i></i></span>
        <span class="mini-page"><i></i><i></i></span>
      </span>
      <span class="w-theme-name">${on && html`<${Icon} n="check" s=${13} w=${2.4} />`}${name}</span>
    </button>`;
}

function Welcome() {
  const [step, setStep] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [source, setSource] = useState(undefined); // undefined: procurando; null: nenhum
  const [wantImport, setWantImport] = useState(false);
  const [isDefault, setIsDefault] = useState(false);
  const [asked, setAsked] = useState(false);
  const root = useRef(null);
  const theme = A.theme();

  useEffect(() => { root.current?.focus(); }, []);
  useEffect(() => {
    window.fluxo.importSources?.().then((list) => {
      const best = (list || []).find((x) => x.id.startsWith('dia:')) || (list || []).find((x) => x.id.startsWith('arc:')) || (list || [])[0];
      setSource(best || null);
    }).catch(() => setSource(null));
    window.fluxo.isDefaultBrowser?.().then((v) => setIsDefault(!!v)).catch(() => {});
  }, []);
  // Depois de pedir para virar padrão, o sistema pergunta ao usuário: confere
  // algumas vezes até a resposta aparecer.
  useEffect(() => {
    if (!asked || isDefault) return undefined;
    let n = 0;
    const timer = setInterval(() => {
      if (++n > 20) { clearInterval(timer); return; }
      window.fluxo.isDefaultBrowser?.().then((v) => { if (v) { setIsDefault(true); clearInterval(timer); } });
    }, 1000);
    return () => clearInterval(timer);
  }, [asked, isDefault]);

  const finish = (thenImport = wantImport) => {
    if (leaving) return;
    setLeaving(true);
    setTimeout(() => {
      A.closeOverlay();
      if (thenImport && source) A.openOverlay({ type: 'import' });
      else if (!A.space().view) { A.rt.inlineFocus++; A.commit({ save: false }); }
    }, 120);
  };
  const go = (n) => setStep(Math.max(0, Math.min(WELCOME_STEPS - 1, n)));
  const next = () => (step === WELCOME_STEPS - 1 ? finish() : go(step + 1));

  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); finish(false); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); next(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(step - 1); }
    else if (e.key === 'Enter' && e.target === root.current) { e.preventDefault(); next(); }
  };

  const pos = (i) => (i === step ? 'now' : i < step ? 'past' : 'next');
  const sourceName = source ? source.browser || 'seu navegador' : null;
  const keys = [
    { k: MOD + 'T', t: 'Nova aba', d: 'Só uma barra de pesquisa. A aba nasce quando você vai a algum lugar.' },
    { k: MOD + 'K', t: 'Comandos', d: 'Abas, Spaces, temas e ajustes num só lugar.' },
    { k: MOD + '\\', t: 'Split view', d: 'Até quatro páginas lado a lado.' },
    { k: MOD + 'S', t: 'Esconder a barra', d: 'A página fica com a tela toda.' },
  ];

  return html`
    <div ref=${root} class=${'welcome' + (leaving ? ' leaving' : '')} role="dialog" aria-modal="true" aria-label="Boas-vindas ao Fluxo" tabindex="-1" onKeyDown=${onKey}>
      <div class="w-bg" aria-hidden="true"><span class="w-blob b1"></span><span class="w-blob b2"></span><span class="w-blob b3"></span></div>
      ${step > 0 && html`<button type="button" class="w-back" onClick=${() => go(step - 1)} aria-label="Voltar"><${Icon} n="back" s=${15} /></button>`}
      <button type="button" class="w-skip" onClick=${() => finish(false)}>Pular</button>

      <div class="w-stage">
        <section class=${'w-step intro ' + pos(0)} aria-hidden=${step !== 0}>
          <${WaveMark} size=${104} />
          <h1 class="w-title">Fluxo</h1>
          <p class="w-sub">Navegar sem atrito, no seu ritmo.</p>
          <button type="button" class="primary-btn w-cta" onClick=${next}>Começar</button>
        </section>

        <section class=${'w-step ' + pos(1)} aria-hidden=${step !== 1}>
          <p class="w-kicker">1 de 3</p>
          <h2 class="w-h">Escolha o visual</h2>
          <p class="w-p">Dá para trocar quando quiser pelo ${MOD}K. Os sites continuam como são.</p>
          <div class="w-themes">
            ${A.THEMES.map((th) => html`<${ThemeCard} key=${th.id} id=${th.id} name=${th.name} on=${theme === th.id} onPick=${() => A.setTheme(th.id)} />`)}
          </div>
          <button type="button" class="primary-btn w-cta" onClick=${next}>Continuar</button>
        </section>

        <section class=${'w-step ' + pos(2)} aria-hidden=${step !== 2}>
          <p class="w-kicker">2 de 3</p>
          <h2 class="w-h">Traga o que é seu</h2>
          <p class="w-p">${source === undefined ? 'Procurando outros navegadores neste computador…'
            : source ? html`Encontramos o <strong>${sourceName}</strong>. Favoritos, histórico, logins abertos e extensões vêm junto. Senhas não.`
              : 'Nenhum outro navegador encontrado. Você pode importar depois pelo ' + MOD + 'K.'}</p>
          <div class="w-actions">
            ${source && html`<button type="button" class="primary-btn w-cta" onClick=${() => { setWantImport(true); next(); }}>Importar do ${sourceName}</button>`}
            <button type="button" class=${source ? 'w-link' : 'primary-btn w-cta'} onClick=${() => { setWantImport(false); next(); }}>${source ? 'Agora não' : 'Continuar'}</button>
          </div>
        </section>

        <section class=${'w-step ' + pos(3)} aria-hidden=${step !== 3}>
          <p class="w-kicker">3 de 3</p>
          <h2 class="w-h">Links abrindo no Fluxo</h2>
          <p class="w-p">Torne o Fluxo o navegador padrão e os links de outros apps abrem numa aba nova do Space atual.</p>
          <div class="w-actions">
            ${isDefault
              ? html`<div class="w-done"><${Icon} n="check" s=${15} w=${2.4} />O Fluxo já é o navegador padrão</div>
                <button type="button" class="primary-btn w-cta" onClick=${next}>Continuar</button>`
              : html`<button type="button" class="primary-btn w-cta" onClick=${() => { window.fluxo.makeDefaultBrowser?.(); setAsked(true); }}>${asked ? 'Confirme no aviso do sistema…' : 'Tornar padrão'}</button>
                <button type="button" class="w-link" onClick=${next}>${asked ? 'Continuar' : 'Agora não'}</button>`}
          </div>
        </section>

        <section class=${'w-step ' + pos(4)} aria-hidden=${step !== 4}>
          <h2 class="w-h">Quatro atalhos para começar</h2>
          <div class="w-keys">
            ${keys.map((x, i) => html`<div class="w-key" style=${{ '--i': i }}><kbd>${x.k}</kbd><strong>${x.t}</strong><span>${x.d}</span></div>`)}
          </div>
          <button type="button" class="primary-btn w-cta" onClick=${() => finish()}>${wantImport && source ? 'Importar e começar' : 'Começar a navegar'}</button>
        </section>
      </div>

      <div class="w-dots" role="tablist" aria-label="Passos">
        ${Array.from({ length: WELCOME_STEPS }, (_, i) => html`<button type="button" role="tab" aria-selected=${i === step} aria-label=${'Passo ' + (i + 1)} class=${'w-dot' + (i === step ? ' on' : '')} onClick=${() => go(i)}></button>`)}
      </div>
    </div>`;
}
