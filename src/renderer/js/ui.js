// Interface do Fluxo (Preact + htm, sem etapa de build).
import { html, useState, useEffect, useRef, useLayoutEffect } from '../../../node_modules/htm/preact/standalone.module.js';
import * as A from './state.js';
import { suggestions, paneSearch } from './search.js';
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
  const c = A.colorOf(sp);
  const ov = A.rt.overlay;

  useEffect(() => { window.fluxo?.setTheme({ bg: c.tint, fg: c.ink }); }, [c.tint]);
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
        { duration: 420, easing: 'cubic-bezier(.22, 1, .36, 1)' });
    }
  }, [D.sidebarHidden]);

  const cls = ['app', isMac ? 'mac' : 'win', D.sidebarHidden ? 'sidebar-hidden' : '', A.rt.peek ? 'peek' : '', A.rt.fullscreen ? 'fullscreen' : ''].join(' ');
  return html`
    <div class=${cls} style=${{ '--accent': c.accent, '--tint': c.tint, '--ink': c.ink }}>
      <${Sidebar} />
      ${D.sidebarHidden && html`<div class="edge" onMouseEnter=${() => { A.rt.peek = true; A.commit({ save: false }); }}></div>`}
      <${Content} />
      ${ov?.type === 'search' && html`<${SearchOverlay} key=${'s' + ov.mode} ov=${ov} />`}
      ${ov?.type === 'archive' && html`<${ArchiveOverlay} />`}
      ${ov?.type === 'space' && html`<${SpaceOverlay} key=${ov.mode + (ov.id || '')} ov=${ov} />`}
      ${ov?.type === 'find' && html`<${FindBar} layer=${layer} />`}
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

  return html`
    <aside class="sidebar" aria-label="Barra lateral" onMouseLeave=${onLeave} onMouseEnter=${onEnter}>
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
        ${A.rt.loading[ftid] && html`<span class="spinner" aria-label="Carregando"></span>`}
        <kbd>${MOD}T</kbd>
      </button>

      <${Favorites} prof=${prof} />

      <div class="side-scroll">
        <div class=${'space-pane slide-' + (A.rt.slide > 0 ? 'r' : A.rt.slide < 0 ? 'l' : 'n')} key=${sp.id}>
          <${PinnedSection} sp=${sp} />
          <${TodaySection} sp=${sp} />
        </div>
      </div>

      <div class="side-foot">
        <button class="foot-btn" onClick=${() => A.openOverlay({ type: 'archive' })}><${Icon} n="archive" s=${14} />Arquivo<span class="count">${D.archive.length || ''}</span></button>
        <button class="foot-btn" onClick=${() => A.openOverlay({ type: 'search', mode: 'command' })}><${Icon} n="cmd" s=${14} />Comandos<kbd>${MOD}K</kbd></button>
      </div>

      <button class="profile-chip" title="Contas, cookies, histórico e favoritos deste Space" onClick=${() => A.openOverlay({ type: 'space', mode: 'edit', id: sp.id })}>
        <${Icon} n=${sharers.length ? 'users' : 'lock'} s=${14} />
        <span class="grow ellipsis"><strong>${sp.name}</strong> · ${prof.name}</span>
        <span class="tag">${sharers.length ? 'compartilhado' : 'isolado'}</span>
      </button>

      <${SpaceSwitcher} />
    </aside>`;
}

function Favorites({ prof }) {
  if (!prof.favorites.length) return null;
  const menu = async (e, f) => {
    e.preventDefault();
    const id = await window.fluxo.popupMenu([{ id: 'open', label: 'Abrir' }, { id: 'copy', label: 'Copiar endereço' }, { type: 'separator' }, { id: 'rm', label: 'Remover dos favoritos' }]);
    if (id === 'open') A.openFavorite(f);
    if (id === 'copy') window.fluxo.copyText(f.url);
    if (id === 'rm') A.removeFavorite(f.id);
  };
  return html`
    <div class="favs" role="list" aria-label="Favoritos do perfil">
      ${prof.favorites.map((f) => html`
        <button role="listitem" key=${f.id} class="fav-tile" title=${f.title + '\n' + prettyUrl(f.url)} aria-label=${f.title} onClick=${() => A.openFavorite(f)} onContextMenu=${(e) => menu(e, f)}>
          <${Favicon} src=${f.favicon} label=${f.title || hostOf(f.url)} size=${20} />
        </button>`)}
    </div>`;
}

// Arrastar e soltar entre Fixadas e Hoje.
const drag = { id: null };
function dropProps(zone, index, setOver) {
  return {
    onDragOver: (e) => { if (!drag.id) return; e.preventDefault(); e.stopPropagation(); setOver?.(index); },
    onDragLeave: () => setOver?.(null),
    onDrop: (e) => { e.preventDefault(); e.stopPropagation(); setOver?.(null); if (drag.id) A.moveItem(drag.id, zone, index); drag.id = null; },
  };
}

function PinnedSection({ sp }) {
  const [over, setOver] = useState(null);
  const show = sp.pinned.length > 0 || drag.id;
  if (!show) return null;
  return html`
    <section class="sec" ...${dropProps('pinned', sp.pinned.length, setOver)}>
      <div class="sec-head"><span>Fixadas</span></div>
      ${sp.pinned.map((id, i) => html`<${TabRow} key=${id} tid=${id} sp=${sp} pinned zone="pinned" index=${i} over=${over === i} setOver=${setOver} />`)}
      ${!sp.pinned.length && html`<div class="drop-hint">Solte aqui para fixar neste Space</div>`}
    </section>`;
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
  const id = await window.fluxo.popupMenu([
    { id: 'pin', label: pinned ? 'Desafixar' : 'Fixar neste Space' },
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
  if (id === 'fav') A.toggleFavorite(tid);
  if (id === 'split') A.openInSplit(t.url, A.focusedTabId(sp) !== tid ? A.focusedTabId(sp) : tid);
  if (id === 'dup') A.duplicateTab(tid);
  if (id === 'copy') window.fluxo.copyText(t.url);
  if (id === 'archive') A.archiveTab(tid);
  if (id && id.startsWith('move:')) {
    // Outro Space pode ter outro perfil: abre lá com o mesmo endereço e arquiva aqui.
    const target = id.slice(5);
    A.archiveTab(tid, { toast: false });
    A.openTab(t.url, { spaceId: target, background: false });
    A.goSpace(target);
  }
}

function TabRow({ tid, sp, pinned, zone, index, over, setOver }) {
  const t = A.tab(tid);
  if (!t) return null;
  const active = A.visiblePanes(sp).some((p) => p.id === tid) && !A.currentSplit(sp);
  const inView = A.visiblePanes(sp).some((p) => p.id === tid);
  const loaded = !pinned || inView || window.__fluxoHasView?.(tid);
  return html`
    <div class=${'row tab-row' + (active || (pinned && inView) ? ' active' : '') + (over ? ' drop-over' : '') + (loaded ? '' : ' unloaded')}
      draggable="true"
      onDragStart=${(e) => { drag.id = tid; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', t.url); }}
      onDragEnd=${() => { drag.id = null; setOver?.(null); A.commit({ save: false }); }}
      ...${dropProps(zone, index, setOver)}
      onContextMenu=${(e) => tabMenu(e, tid, sp)}>
      <button class="row-main" onClick=${() => A.revealTab(tid)} title=${titleOf(t) + '\n' + prettyUrl(t.url)}>
        <span class="row-ico">${A.rt.loading[tid] ? html`<span class="spinner small"></span>` : html`<${Favicon} src=${t.favicon} label=${titleOf(t)} />`}</span>
        <span class="grow ellipsis">${titleOf(t)}</span>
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
        const c = A.colorOf(x);
        const on = x.id === D.current;
        return html`<button key=${x.id} class=${'space-btn' + (on ? ' on' : '')} style=${{ '--sc': c.accent }}
          aria-label=${`Space ${x.name}${i < 9 ? ` (${MOD}${i + 1})` : ''}`} aria-pressed=${on} title=${`${x.name}${i < 9 ? ` · ${MOD}${i + 1}` : ''}`}
          onClick=${() => A.goSpace(x.id)} onContextMenu=${(e) => menu(e, x, i)}>${initial(x.name)}</button>`;
      })}
      <button class="space-btn add" aria-label="Novo Space" title="Novo Space" onClick=${() => A.openOverlay({ type: 'space', mode: 'new' })}><${Icon} n="plus" s=${16} w=${2.2} /></button>
    </div>`;
}

// ---------- Área das páginas ----------
function Content() {
  const D = A.d();
  const sp = A.space();
  const g = A.currentSplit(sp);
  const panes = A.visiblePanes(sp);
  const n = panes.length;
  const count = sp.pinned.length + sp.items.reduce((k, id) => k + (A.split(id) ? A.split(id).panes.filter((x) => x && !sp.pinned.includes(x)).length : 1), 0);
  const cols = n <= 1 ? '1fr' : n === 4 ? '1fr 1fr' : `repeat(${n}, minmax(0, 1fr))`;
  const rows = n === 4 ? '1fr 1fr' : '1fr';
  return html`
    <main class="content">
      <div class="topbar drag">
        ${D.sidebarHidden && html`<button class="pill" onClick=${A.toggleSidebar} title=${`${MOD}S`}><${Icon} n="sidebar" s=${15} />Mostrar barra</button>`}
        <span class="space-title">${sp.name}</span>
        <span class="muted">${count} ${count === 1 ? 'aba' : 'abas'}</span>
        <span class="grow"></span>
        ${(!g || g.panes.length < A.MAX_PANES) && sp.view && html`<button class="pill" onClick=${paneSearch}><${Icon} n="split" s=${15} />${g ? 'Mais um painel' : 'Split view'}<kbd>${MOD}\\</kbd></button>`}
        ${g && html`<button class="pill accent" onClick=${() => A.dissolveSplit(g.id)}>Desfazer split</button>`}
        <button class="pill" onClick=${() => A.openOverlay({ type: 'search', mode: 'command' })}>Comandos<kbd>${MOD}K</kbd></button>
        <div class="winctl-space"></div>
      </div>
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

function Pane({ p, g, n }) {
  const t = A.tab(p.id);
  const split = n > 1;
  const focus = () => { if (g) A.focusPane(g.id, p.i); };
  const fav = t && A.isFavorite(t.url);
  const sp = A.space();
  const pinned = t && sp.pinned.includes(t.id);
  return html`
    <section class=${'pane' + (p.focused ? ' focused' : '') + (split ? ' in-split' : '')} aria-label=${t ? titleOf(t) : 'Painel vazio'} onMouseDown=${focus}>
      ${p.focused || !split
        ? html`<div class="pane-bar">
            ${A.rt.loading[p.id] && html`<div class="progress"></div>`}
            <button class="icon-btn" aria-label="Voltar" disabled=${!A.rt.nav[p.id]?.back} onClick=${() => A.fx.goBack(p.id)}><${Icon} n="back" /></button>
            <button class="icon-btn" aria-label="Avançar" disabled=${!A.rt.nav[p.id]?.forward} onClick=${() => A.fx.goForward(p.id)}><${Icon} n="fwd" /></button>
            <button class="icon-btn" aria-label="Recarregar" disabled=${!t} onClick=${() => A.fx.reload(p.id)}><${Icon} n="reload" s=${15} /></button>
            <button class="pane-url" onClick=${(e) => { e.stopPropagation(); focus(); A.openOverlay({ type: 'search', mode: t ? 'location' : 'pane' }); }}>
              ${t ? prettyUrl(t.url) : 'O que abrir neste painel?'}
            </button>
            ${t && html`<button class=${'icon-btn' + (pinned ? ' on' : '')} aria-label=${pinned ? 'Desafixar' : 'Fixar neste Space'} title=${`${pinned ? 'Desafixar' : 'Fixar'} (${MOD}D)`} onClick=${() => A.togglePin(t.id)}><${Icon} n="pin" s=${15} /></button>`}
            ${t && html`<button class=${'icon-btn' + (fav ? ' on' : '')} aria-label=${fav ? 'Remover dos favoritos' : 'Favoritar'} title=${`${fav ? 'Remover dos favoritos' : 'Favoritar'} (${MOD}${SHIFT}D)`} onClick=${() => A.toggleFavorite(t.id)}><${Icon} n="star" s=${15} /></button>`}
            ${split && html`<button class="icon-btn" aria-label="Fechar painel" title="Fechar painel (a aba volta para a lista)" onClick=${(e) => { e.stopPropagation(); A.closePane(g.id, p.i); }}><${Icon} n="x" s=${14} w=${2.2} /></button>`}
          </div>`
        : html`<button class="pane-bar dim" onClick=${focus}>
            <span class="dot"></span>
            ${t && html`<${Favicon} src=${t.favicon} label=${titleOf(t)} size=${14} />`}
            <span class="ellipsis">${t ? titleOf(t) : 'Painel vazio'}</span>
          </button>`}
      ${t
        ? html`<div class="slot" data-tab=${t.id}></div>`
        : html`<div class="slot empty-slot">
            <button class="big-search small" onClick=${(e) => { e.stopPropagation(); focus(); A.openOverlay({ type: 'search', mode: 'pane' }); }}>
              <${Icon} n="search" s=${16} /><span class="grow">O que abrir neste painel?</span>
            </button>
          </div>`}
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
              <span class="dot" style=${{ background: sp ? A.colorOf(sp).accent : '#999' }} title=${sp?.name || ''}></span>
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
  const c = A.COLORS.find((x) => x.id === color);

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
            ${A.COLORS.map((x) => html`<button type="button" key=${x.id} class=${'swatch' + (x.id === color ? ' on' : '')} style=${{ background: x.accent }} aria-label=${x.name} aria-pressed=${x.id === color} onClick=${() => setColor(x.id)}></button>`)}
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
function FindBar({ layer }) {
  const tid = A.focusedTabId();
  const [q, setQ] = useState('');
  const [res, setRes] = useState(null);
  const input = useRef(null);
  useEffect(() => { input.current?.focus(); window.__fluxoFound = (id, r) => { if (id === tid) setRes(r); }; return () => { window.__fluxoFound = null; layer.call(tid, (wv) => wv.stopFindInPage('clearSelection')); }; }, []);
  const find = (text, opts = {}) => {
    if (!text) { layer.call(tid, (wv) => wv.stopFindInPage('clearSelection')); setRes(null); return; }
    layer.call(tid, (wv) => wv.findInPage(text, opts));
  };
  return html`
    <div class="findbar" role="search">
      <label for="fq" class="sr">Buscar na página</label>
      <input id="fq" ref=${input} value=${q} placeholder="Buscar na página" onInput=${(e) => { setQ(e.currentTarget.value); find(e.currentTarget.value); }}
        onKeyDown=${(e) => {
          if (e.key === 'Enter') find(q, { findNext: true, forward: !e.shiftKey });
          if (e.key === 'Escape') A.closeOverlay();
        }} />
      <span class="muted small">${res && q ? `${res.activeMatchOrdinal || 0}/${res.matches}` : ''}</span>
      <button class="icon-btn" aria-label="Anterior" onClick=${() => find(q, { findNext: true, forward: false })}><${Icon} n="back" s=${14} /></button>
      <button class="icon-btn" aria-label="Próximo" onClick=${() => find(q, { findNext: true, forward: true })}><${Icon} n="fwd" s=${14} /></button>
      <button class="icon-btn" aria-label="Fechar" onClick=${A.closeOverlay}><${Icon} n="x" s=${14} /></button>
    </div>`;
}

function Toast({ t }) {
  return html`
    <div class="toast" role="status">
      <span>${t.text}</span>
      ${t.action && html`<button onClick=${() => { A.rt.toast = null; t.action.run(); }}>${t.action.label}</button>`}
    </div>`;
}
