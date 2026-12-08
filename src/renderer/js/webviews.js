// Camada das páginas.
// Cada aba tem um <webview> que vive numa camada fixa e nunca muda de lugar
// no DOM (mover um webview no DOM recarrega a página). A interface desenha
// "slots" vazios e esta camada posiciona cada página por cima do seu slot.
// Trocar de Space ou de aba só mostra/esconde páginas: nada recarrega.

export class WebviewLayer {
  constructor(root, events) {
    this.root = root;
    this.events = events; // { title, favicon, navigate, loading, nav, found, ready }
    this.views = new Map(); // tabId -> { wrap, wv, wcId, ready }
    // Abas que vieram do disco ao abrir o app: na primeira vez que carregam,
    // voltam com o histórico salvo (Voltar/Avançar e rolagem).
    this.restorable = new Set();
    this.zoomFor = () => 1; // zoom salvo para o site do endereço
  }

  // O processo principal lê este endereço, troca pelo endereço de verdade e
  // liga a página à aba (é assim que o histórico de cada aba é salvo).
  srcFor(tid, url, restore = false) {
    return `about:blank#fluxo-tab=${tid}&r=${restore ? 1 : 0}&url=${encodeURIComponent(url || 'about:blank')}`;
  }

  applyZoom(tid) {
    const v = this.views.get(tid);
    if (!v || !v.ready) return;
    let url = '';
    try { url = v.wv.getURL(); } catch { return; }
    const z = this.zoomFor(url);
    if (v.zoom !== z || v.wv.getZoomFactor?.() !== z) { v.zoom = z; v.wv.setZoomFactor(z); }
  }

  // Zoom mudou para um site: vale para todas as abas desse site, em qualquer Space.
  applyZoomAll() {
    for (const tid of this.views.keys()) this.applyZoom(tid);
  }

  has(tid) { return this.views.has(tid); }
  get(tid) { return this.views.get(tid)?.wv || null; }

  tabByWcId(wcId) {
    for (const [tid, v] of this.views) if (v.wcId === wcId) return tid;
    return null;
  }

  ensure(tab, partition) {
    let v = this.views.get(tab.id);
    if (v) return v;
    const wrap = document.createElement('div');
    wrap.className = 'page';
    const wv = document.createElement('webview');
    wv.setAttribute('partition', partition);
    wv.setAttribute('allowpopups', '');
    wv.setAttribute('webpreferences', 'contextIsolation=yes,sandbox=yes');
    wv.setAttribute('src', this.srcFor(tab.id, tab.url, this.restorable.delete(tab.id)));
    wrap.appendChild(wv);
    v = { wrap, wv, wcId: null, ready: false, zoom: 0, waiters: [] };
    this.views.set(tab.id, v);
    this.bind(tab.id, v);
    this.root.appendChild(wrap);
    return v;
  }

  bind(tid, v) {
    const { wv } = v;
    const ev = this.events;
    const navState = () => {
      if (!v.ready) return;
      ev.nav(tid, { back: wv.canGoBack(), forward: wv.canGoForward() });
    };
    const attached = () => {
      if (v.wcId) return;
      try { v.wcId = wv.getWebContentsId(); } catch { return; }
      v.waiters.splice(0).forEach((fn) => fn(v.wcId));
      ev.attached?.(tid, v.wcId);
    };
    wv.addEventListener('did-attach', attached);
    wv.addEventListener('dom-ready', () => {
      attached();
      if (!v.ready) {
        v.ready = true;
        ev.ready(tid, v.wcId);
      }
      this.applyZoom(tid);
      navState();
    });
    wv.addEventListener('page-title-updated', (e) => ev.title(tid, e.title));
    wv.addEventListener('page-favicon-updated', (e) => ev.favicon(tid, e.favicons?.[0] || ''));
    wv.addEventListener('did-navigate', (e) => { ev.navigate(tid, e.url, true); navState(); this.applyZoom(tid); });
    wv.addEventListener('did-navigate-in-page', (e) => { if (e.isMainFrame) { ev.navigate(tid, e.url, false); navState(); } });
    wv.addEventListener('did-start-loading', () => ev.loading(tid, true));
    wv.addEventListener('did-stop-loading', () => { ev.loading(tid, false); navState(); });
    wv.addEventListener('did-fail-load', (e) => { if (e.isMainFrame && e.errorCode !== -3) ev.loading(tid, false); });
    wv.addEventListener('found-in-page', (e) => ev.found(tid, e.result));
    wv.addEventListener('focus', () => ev.focus(tid));
  }

  // Espera a página existir de verdade (ter um id) — usado pelas extensões.
  whenAttached(tid) {
    const v = this.views.get(tid);
    if (!v) return Promise.resolve(null);
    if (v.wcId) return Promise.resolve(v.wcId);
    return new Promise((resolve) => v.waiters.push(resolve));
  }

  destroy(tid) {
    const v = this.views.get(tid);
    if (!v) return;
    this.views.delete(tid);
    // Some na hora; desmontar a página (caro) fica para depois do quadro.
    v.wrap.style.visibility = 'hidden';
    requestAnimationFrame(() => setTimeout(() => v.wrap.remove(), 0));
  }

  navigate(tid, url) {
    const v = this.views.get(tid);
    if (!v) return;
    if (v.ready) v.wv.loadURL(url).catch(() => {});
    else v.wv.setAttribute('src', this.srcFor(tid, url));
  }

  call(tid, fn) {
    const v = this.views.get(tid);
    if (v && v.ready) {
      try { fn(v.wv, v); } catch (err) { console.warn('[fluxo]', err); }
    }
  }

  focus(tid) {
    const v = this.views.get(tid);
    // A página ainda vai nascer (ver sync): recebe o foco assim que existir.
    if (!v) { this.pendingFocus = tid; return; }
    this.pendingFocus = null;
    // Não rouba o foco de quem está renomeando uma aba ou pasta na barra.
    requestAnimationFrame(() => { if (!document.activeElement?.classList.contains('rename-input')) v.wv.focus(); });
  }

  // Posiciona as páginas sobre os slots visíveis; o resto fica escondido.
  // Roda a cada renderização, então precisa ser barato: primeiro só lê as
  // medidas (um único cálculo de layout), depois só escreve o que mudou.
  // Ler e escrever alternado forçaria o navegador a recalcular o layout
  // várias vezes no mesmo quadro.
  sync(ensureFor = this.ensureFor, createNow = false) {
    const base = this.root.getBoundingClientRect();
    const place = [];
    document.querySelectorAll('.slot[data-tab]').forEach((slot) => {
      const tid = slot.dataset.tab;
      const r = slot.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return;
      place.push({ tid, slot, r });
    });
    const shown = new Set();
    const missing = [];
    for (const { tid, slot, r } of place) {
      const v = this.views.get(tid) || (createNow ? ensureFor(tid) : null);
      // Criar uma página custa vários milissegundos. A interface responde
      // primeiro (a lista e o slot mudam neste quadro) e a página nasce logo
      // depois que esse quadro aparece na tela.
      if (!v) { if (!createNow) missing.push(tid); continue; }
      shown.add(tid);
      const x = Math.round(r.left - base.left);
      const y = Math.round(r.top - base.top);
      const w = Math.round(r.width);
      const h = Math.round(r.height);
      const s = v.wrap.style;
      if (v.x !== x || v.y !== y) { v.x = x; v.y = y; s.transform = `translate(${x}px, ${y}px)`; }
      if (v.w !== w) { v.w = w; s.width = w + 'px'; }
      if (v.h !== h) { v.h = h; s.height = h + 'px'; }
      if (v.slot !== slot) { v.slot = slot; s.borderRadius = getComputedStyle(slot).borderRadius; }
      if (!v.shown) { v.wrap.classList.add('shown'); v.shown = true; }
    }
    for (const [tid, v] of this.views) {
      if (!shown.has(tid) && v.shown) { v.wrap.classList.remove('shown'); v.shown = false; }
    }
    if (missing.length && !this.creating) {
      this.creating = true;
      requestAnimationFrame(() => setTimeout(() => {
        this.creating = false;
        // Cria só as que ainda estão à vista (a pessoa pode ter trocado de novo).
        this.sync(ensureFor, true);
        if (this.pendingFocus && this.views.has(this.pendingFocus)) this.focus(this.pendingFocus);
      }, 0));
    }
  }
}
