// Pequenas funções compartilhadas.
export const isMac = window.fluxo?.platform === 'darwin';
export const MOD = isMac ? '⌘' : 'Ctrl+';
export const SHIFT = isMac ? '⇧' : 'Shift+';
export const ALT = isMac ? '⌥' : 'Alt+';

let counter = 0;
export const uid = (prefix) => `${prefix}_${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const SEARCH_URL = 'https://www.google.com/search?q=';

// Decide se o texto digitado é um endereço ou uma pesquisa.
export function toUrl(input) {
  const q = (input || '').trim();
  if (!q) return null;
  if (/^(https?|about|data|chrome|chrome-extension):/i.test(q)) return q;
  if (/\s/.test(q)) return SEARCH_URL + encodeURIComponent(q);
  if (/^localhost(:\d+)?(\/.*)?$/i.test(q)) return 'http://' + q;
  if (/^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/.*)?$/.test(q)) return 'http://' + q;
  if (/^[\w-]+(\.[\w-]+)*\.[a-z][a-z0-9-]{1,62}(:\d+)?([/?#].*)?$/i.test(q)) return 'https://' + q;
  return SEARCH_URL + encodeURIComponent(q);
}

export function looksLikeUrl(input) {
  const u = toUrl(input);
  return !!u && !u.startsWith(SEARCH_URL);
}

export function prettyUrl(url) {
  if (!url) return '';
  if (url.startsWith(SEARCH_URL)) {
    try { return 'Pesquisa: ' + new URL(url).searchParams.get('q'); } catch { /* segue */ }
  }
  return url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
}

export function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

export function titleOf(tab) {
  return tab?.customTitle || tab?.title || hostOf(tab?.url) || 'Nova aba';
}

export function initial(text) {
  const t = (text || '?').replace(/^(https?:\/\/)?(www\.)?/, '').trim();
  return (t[0] || '?').toUpperCase();
}

export function timeAgo(ts) {
  const d = Date.now() - ts;
  const m = Math.round(d / 60000);
  if (m < 1) return 'agora';
  if (m < 60) return `há ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `há ${h} h`;
  const days = Math.round(h / 24);
  return days === 1 ? 'ontem' : `há ${days} dias`;
}

// Busca simples e tolerante: todas as palavras precisam aparecer.
// Ignora acentos e maiúsculas: "pag" acha "Página".
// O texto já preparado fica guardado: a cada tecla a busca passa por milhares
// de itens do histórico e dos favoritos, e preparar de novo custaria caro.
const foldCache = new Map();
const fold = (t) => {
  let f = foldCache.get(t);
  if (f === undefined) {
    f = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (foldCache.size > 20000) foldCache.clear();
    foldCache.set(t, f);
  }
  return f;
};
export function matches(query, ...fields) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  const hay = fold(fields.filter(Boolean).join(' '));
  return words.every((w) => hay.includes(w));
}
