// Barra de pesquisa: monta as sugestões (abas abertas, favoritos, histórico,
// arquivo e comandos) a partir do que foi digitado.
import * as A from './state.js';
import { MOD, SHIFT, ALT, toUrl, looksLikeUrl, prettyUrl, titleOf, matches, hostOf } from './util.js';

export function commands() {
  const sp = A.space();
  const g = A.currentSplit(sp);
  const tid = A.focusedTabId(sp);
  const t = A.tab(tid);
  const list = [
    { label: 'Nova aba', key: MOD + 'T', run: () => A.openOverlay({ type: 'search', mode: 'new' }) },
    g
      ? { label: 'Adicionar painel ao split', key: MOD + '\\', hide: g.panes.length >= A.MAX_PANES, run: () => paneSearch() }
      : { label: 'Abrir split view', key: MOD + '\\', hide: !sp.view, run: () => paneSearch() },
    { label: 'Desfazer split', hide: !g, run: () => A.dissolveSplit(g.id) },
    { label: 'Fechar painel em foco (a aba volta para a lista)', hide: !g, run: () => A.closePane(g.id, g.focus) },
    { label: sp.pinned.includes(tid) ? 'Desafixar aba' : 'Fixar aba neste Space', key: MOD + 'D', hide: !t, run: () => A.togglePin(tid) },
    { label: 'Voltar a aba fixada ao endereço dela', hide: !t || !A.pinChanged(t), run: () => A.resetPinned(tid) },
    { label: 'Renomear aba', hide: !t, run: () => A.startRename(tid) },
    { label: 'Nova pasta nas Fixadas', run: () => A.createFolder({ spaceId: sp.id }) },
    { label: t && A.isFavorite(t.url) ? 'Remover dos favoritos' : 'Favoritar aba (vale para o perfil)', key: MOD + SHIFT + 'D', hide: !t, run: () => A.toggleFavorite(tid) },
    { label: 'Copiar endereço', key: MOD + SHIFT + 'C', hide: !t, run: () => { window.fluxo.copyText(t.url); A.showToast('Endereço copiado'); } },
    { label: 'Arquivar aba', key: MOD + 'W', hide: !t, run: () => A.archiveTab(tid) },
    { label: 'Arquivar abas de hoje', key: MOD + SHIFT + 'K', hide: !sp.items.length, run: () => A.archiveToday() },
    { label: 'Reabrir aba fechada', key: MOD + SHIFT + 'T', hide: !A.d().archive.some((a) => !a.auto), run: () => A.restoreLast() },
    { label: 'Abrir arquivo', run: () => A.openOverlay({ type: 'archive' }) },
    { label: 'Histórico', key: MOD + 'Y', run: () => A.openOverlay({ type: 'history' }) },
    { label: 'Downloads', key: MOD + SHIFT + 'J', run: () => A.openOverlay({ type: 'downloads' }) },
    { label: 'Aumentar zoom deste site', key: MOD + '+', hide: !t, run: () => window.__fluxoZoom?.(1) },
    { label: 'Diminuir zoom deste site', key: MOD + '-', hide: !t, run: () => window.__fluxoZoom?.(-1) },
    { label: `Zoom normal (está em ${Math.round(A.zoomOf(t?.url) * 100)}%)`, key: MOD + '0', hide: !t || A.zoomOf(t.url) === 1, run: () => window.__fluxoZoom?.(0) },
    { label: 'Buscar na página', key: MOD + 'F', hide: !t, run: () => A.openOverlay({ type: 'find' }) },
    { label: A.d().sidebarHidden ? 'Mostrar barra lateral' : 'Esconder barra lateral', key: MOD + 'S', run: () => A.toggleSidebar() },
    ...A.d().spaces.map((x, i) => ({ label: 'Ir para o Space ' + x.name, key: i < 9 ? MOD + (i + 1) : '', hide: x.id === sp.id, kind: 'Space', run: () => A.goSpace(x.id) })),
    ...A.THEMES.map((th) => ({ label: 'Tema: ' + th.name, kind: 'Tema', hide: A.theme() === th.id, run: () => A.setTheme(th.id) })),
    { label: 'Extensões deste perfil…', run: () => A.openOverlay({ type: 'extensions' }) },
    { label: 'Adicionar extensão da Chrome Web Store', run: () => openWebStore() },
    { label: 'Importar do Dia, Arc ou Chrome…', run: () => A.openOverlay({ type: 'import' }) },
    { label: 'Ver boas-vindas de novo', run: () => A.openOverlay({ type: 'welcome' }) },
    { label: A.profileOf(sp).adblock ? 'Desligar bloqueador de anúncios neste perfil' : 'Ligar bloqueador de anúncios neste perfil', run: () => A.setAdblock(sp.profileId, !A.profileOf(sp).adblock) },
    { label: 'Novo Space', run: () => A.openOverlay({ type: 'space', mode: 'new' }) },
    { label: 'Tornar o Fluxo o navegador padrão', run: () => window.fluxo.makeDefaultBrowser() },
    { label: 'Procurar atualizações', hide: window.fluxo.platform !== 'darwin', run: () => window.__fluxoCmd?.('check-updates') },
    { label: `Reiniciar para atualizar (versão ${A.rt.update?.version || ''})`, hide: A.rt.update?.status !== 'ready', run: () => window.fluxo.restartToUpdate() },
    { label: `Editar Space “${sp.name}”`, run: () => A.openOverlay({ type: 'space', mode: 'edit', id: sp.id }) },
    { label: 'Ferramentas do desenvolvedor da página', key: MOD + ALT + 'I', hide: !t, run: () => window.__fluxoDevtools?.(tid) },
  ];
  return list.filter((c) => !c.hide).map((c) => ({ kind: c.kind || 'Comando', ...c, close: true }));
}

export const WEB_STORE_URL = 'https://chromewebstore.google.com/';
export function openWebStore() {
  const t = A.openTab(WEB_STORE_URL);
  if (t) window.__fluxoFocus?.(t.id);
}

export function paneSearch() {
  if (A.addPane()) A.openOverlay({ type: 'search', mode: 'pane' });
}

// Executa a ação "principal" de uma busca, conforme o modo da barra.
export function primaryAction(mode, input) {
  if (mode === 'location') return () => A.navigateFocused(input);
  if (mode === 'pane') return () => A.fillFocusedPane(input);
  return () => { const t = A.openTab(input); if (t) window.__fluxoFocus?.(t.id); };
}

export function suggestions(mode, query) {
  const q = query.trim();
  const cmds = commands();
  if (!q) {
    if (mode === 'command') return cmds;
    if (mode === 'pane') return recentOpen(6).map((r) => ({ ...r, label: r.label.replace('Ir para a aba: ', 'Trazer para cá: '), run: () => A.placeTabInFocusedPane(r.tid) }));
    return [...recentOpen(4), ...cmds.filter((c) => c.label !== 'Nova aba').slice(0, 4)];
  }

  const out = [];
  const isUrl = looksLikeUrl(q);
  out.push({
    kind: isUrl ? 'Endereço' : 'Buscar',
    label: isUrl ? prettyUrl(toUrl(q)) : `“${q}”`,
    sub: isUrl ? '' : 'na web',
    key: 'Enter',
    run: primaryAction(mode, q),
  });

  // Ir para a aba: primeiro as do Space atual, depois as de outros Spaces.
  if (mode !== 'pane') {
    const cur = A.d().current;
    const tabs = Object.values(A.d().tabs)
      .filter((t) => matches(q, titleOf(t), t.url))
      .sort((a, b) => (a.spaceId === cur ? 0 : 1) - (b.spaceId === cur ? 0 : 1) || b.lastActive - a.lastActive)
      .slice(0, 4);
    for (const t of tabs) {
      const other = t.spaceId !== cur ? A.space(t.spaceId)?.name : '';
      out.push({ kind: 'Aberta', icon: t.favicon, label: 'Ir para a aba: ' + titleOf(t), sub: other ? 'no Space ' + other : hostOf(t.url), run: () => A.revealTab(t.id) });
    }
  }

  const prof = A.profileOf();
  const seen = new Set(out.map((o) => o.url));
  for (const f of prof.favorites.filter((f) => matches(q, f.title, f.url)).slice(0, 2)) {
    seen.add(f.url);
    out.push({ kind: 'Favorito', icon: f.favicon, label: f.title || prettyUrl(f.url), sub: hostOf(f.url), url: f.url, run: primaryAction(mode, f.url) });
  }
  for (const b of (prof.bookmarks || []).filter((b) => !seen.has(b.url) && matches(q, b.title, b.url, b.folder)).slice(0, 3)) {
    seen.add(b.url);
    out.push({ kind: 'Favorito', label: b.title || prettyUrl(b.url), sub: b.folder || hostOf(b.url), url: b.url, run: primaryAction(mode, b.url) });
  }
  const hist = (A.d().history[prof.id] || []).filter((h) => !seen.has(h.url) && matches(q, h.title, h.url)).slice(0, 4);
  for (const h of hist) out.push({ kind: 'Histórico', label: h.title || prettyUrl(h.url), sub: prettyUrl(h.url), run: primaryAction(mode, h.url) });
  if (mode !== 'pane' && hist.length) {
    out.push({ kind: 'Histórico', label: `Ver todo o histórico com “${q}”`, key: MOD + 'Y', run: () => A.openOverlay({ type: 'history', query: q }) });
  }

  if (mode !== 'pane') {
    const arch = A.d().archive.filter((a) => matches(q, a.title, a.url)).slice(0, 2);
    for (const a of arch) out.push({ kind: 'Arquivo', icon: a.favicon, label: 'Restaurar: ' + a.title, sub: A.space(a.spaceId)?.name || '', run: () => A.restoreArchived(a.id) });
    out.push(...cmds.filter((c) => matches(q, c.label)).slice(0, 4));
  }
  return out;
}

function recentOpen(n) {
  const sp = A.space();
  const focused = A.focusedTabId(sp);
  const visible = new Set(A.visiblePanes(sp).map((p) => p.id));
  return Object.values(A.d().tabs)
    .filter((t) => t.spaceId === sp.id && t.id !== focused && !visible.has(t.id))
    .sort((a, b) => b.lastActive - a.lastActive)
    .slice(0, n)
    .map((t) => ({ kind: 'Aberta', tid: t.id, icon: t.favicon, label: 'Ir para a aba: ' + titleOf(t), sub: hostOf(t.url), run: () => A.revealTab(t.id) }));
}
