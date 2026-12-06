// Importa dados de navegadores baseados no Chromium (Dia, Arc, Chrome, Brave,
// Edge) para um perfil do Fluxo: favoritos, histórico, sessões (cookies, para
// continuar logado nos sites) e extensões.
//
// Senhas salvas não são copiadas: o Fluxo não tem um cofre de senhas próprio.
// O caminho certo é exportar as senhas do navegador antigo para o gerenciador
// de senhas (Bitwarden, 1Password) e usar a extensão dele no Fluxo.
const { session: electronSession } = require('electron');
const { execFile } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const isMac = process.platform === 'darwin';
const home = os.homedir();

// Onde cada navegador guarda os dados e o nome da chave no Keychain do Mac.
function browsers() {
  if (isMac) {
    const sup = path.join(home, 'Library', 'Application Support');
    return [
      { id: 'dia', name: 'Dia', dir: path.join(sup, 'Dia', 'User Data'), keychain: ['Dia Safe Storage', 'Dia Browser Safe Storage'] },
      { id: 'arc', name: 'Arc', dir: path.join(sup, 'Arc', 'User Data'), keychain: ['Arc Safe Storage', 'Arc'] },
      { id: 'chrome', name: 'Google Chrome', dir: path.join(sup, 'Google', 'Chrome'), keychain: ['Chrome Safe Storage'] },
      { id: 'brave', name: 'Brave', dir: path.join(sup, 'BraveSoftware', 'Brave-Browser'), keychain: ['Brave Safe Storage'] },
      { id: 'edge', name: 'Microsoft Edge', dir: path.join(sup, 'Microsoft Edge'), keychain: ['Microsoft Edge Safe Storage'] },
    ];
  }
  if (process.platform === 'linux') {
    const cfg = process.env.XDG_CONFIG_HOME || path.join(home, '.config');
    return [
      { id: 'chrome', name: 'Google Chrome', dir: path.join(cfg, 'google-chrome') },
      { id: 'chromium', name: 'Chromium', dir: path.join(cfg, 'chromium') },
      { id: 'brave', name: 'Brave', dir: path.join(cfg, 'BraveSoftware', 'Brave-Browser') },
    ];
  }
  const local = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  return [
    { id: 'arc', name: 'Arc', dir: path.join(local, 'Packages', 'TheBrowserCompany.Arc_ttt1ap7aakyb4', 'LocalCache', 'Local', 'Arc', 'User Data') },
    { id: 'chrome', name: 'Google Chrome', dir: path.join(local, 'Google', 'Chrome', 'User Data') },
    { id: 'brave', name: 'Brave', dir: path.join(local, 'BraveSoftware', 'Brave-Browser', 'User Data') },
    { id: 'edge', name: 'Microsoft Edge', dir: path.join(local, 'Microsoft', 'Edge', 'User Data') },
  ];
}

const exists = (p) => { try { fs.accessSync(p); return true; } catch { return false; } };

// Lista navegador + perfil encontrados neste computador.
function sources() {
  const out = [];
  for (const b of browsers()) {
    if (!exists(b.dir)) continue;
    let names = {};
    try { names = JSON.parse(fs.readFileSync(path.join(b.dir, 'Local State'), 'utf8')).profile?.info_cache || {}; } catch { /* sem Local State */ }
    let dirs = [];
    try { dirs = fs.readdirSync(b.dir).filter((d) => d === 'Default' || /^Profile \d+$/.test(d)); } catch { /* ilegível */ }
    for (const d of dirs) {
      const pdir = path.join(b.dir, d);
      if (!exists(path.join(pdir, 'History')) && !exists(path.join(pdir, 'Bookmarks'))) continue;
      out.push({
        id: `${b.id}:${d}`,
        browser: b.name,
        profile: names[d]?.name || (d === 'Default' ? 'Perfil principal' : d),
        canCookies: isMac && !!b.keychain,
        hasExtensions: exists(path.join(pdir, 'Extensions')),
      });
    }
  }
  return out;
}

function resolveSource(id) {
  const [bid, pdir] = String(id || '').split(':');
  const b = browsers().find((x) => x.id === bid);
  if (!b || !/^(Default|Profile \d+)$/.test(pdir || '')) return null;
  return { ...b, profileDir: path.join(b.dir, pdir) };
}

// ---------- Favoritos ----------
function readBookmarks(src) {
  let json;
  try { json = JSON.parse(fs.readFileSync(path.join(src.profileDir, 'Bookmarks'), 'utf8')); } catch { return []; }
  const out = [];
  const walk = (node, folder) => {
    if (!node) return;
    if (node.type === 'url' && /^https?:/i.test(node.url || '')) out.push({ url: node.url, title: node.name || '', folder });
    for (const c of node.children || []) walk(c, node.type === 'folder' && node.name && folder !== null ? [folder, node.name].filter(Boolean).join(' / ') : folder);
  };
  const roots = json.roots || {};
  const label = { bookmark_bar: 'Barra de favoritos', other: 'Outros favoritos', synced: 'Celular' };
  for (const [key, node] of Object.entries(roots)) {
    if (!node || typeof node !== 'object') continue;
    for (const c of node.children || []) walk(c, label[key] || '');
  }
  return out.slice(0, 5000);
}

// ---------- SQLite (cópia temporária: o navegador pode estar aberto) ----------
async function withDbCopy(file, fn) {
  if (!exists(file)) return null;
  const tmp = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'fluxo-import-'));
  const dest = path.join(tmp, 'db');
  try {
    await fs.promises.copyFile(file, dest);
    for (const ext of ['-wal', '-shm']) if (exists(file + ext)) await fs.promises.copyFile(file + ext, dest + ext);
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(dest);
    try { return fn(db); } finally { db.close(); }
  } finally {
    await fs.promises.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
}

// Datas do Chromium: microssegundos desde 1601-01-01. O número passa do
// limite seguro do JavaScript, então a consulta já divide (vira milissegundos).
const WEBKIT_EPOCH_S = 11644473600;
const fromWebkitMs = (ms) => Math.round(Number(ms) - WEBKIT_EPOCH_S * 1000);
const fromWebkit = (us) => fromWebkitMs(Number(BigInt(us) / 1000n));

async function readHistory(src, limit = 1500) {
  const rows = await withDbCopy(path.join(src.profileDir, 'History'), (db) => db.prepare(
    `SELECT url, title, visit_count AS n, last_visit_time / 1000 AS t FROM urls
     WHERE hidden = 0 AND url LIKE 'http%' ORDER BY last_visit_time DESC LIMIT ?`,
  ).all(limit));
  return (rows || []).map((r) => ({ url: r.url, title: r.title || '', n: Number(r.n) || 1, at: fromWebkitMs(r.t) }));
}

// ---------- Sessões (cookies) ----------
function keychainPassword(services) {
  return new Promise((resolve) => {
    const tryNext = (i) => {
      if (i >= services.length) { resolve(null); return; }
      // O macOS pergunta ao usuário se o Fluxo pode ler essa chave.
      execFile('/usr/bin/security', ['find-generic-password', '-w', '-s', services[i]], { timeout: 60000 }, (err, stdout) => {
        const pw = String(stdout || '').trim();
        if (!err && pw) resolve(pw); else tryNext(i + 1);
      });
    };
    tryNext(0);
  });
}

function decryptor(password) {
  const key = crypto.pbkdf2Sync(password, 'saltysalt', 1003, 16, 'sha1');
  const iv = Buffer.alloc(16, ' ');
  return (buf, hashPrefix) => {
    if (!buf || buf.length < 4) return null;
    const prefix = buf.subarray(0, 3).toString();
    if (prefix !== 'v10' && prefix !== 'v11') return null;
    const decipher = crypto.createDecipheriv('aes-128-cbc', key, iv);
    let out = Buffer.concat([decipher.update(buf.subarray(3)), decipher.final()]);
    // Desde o Chrome 130 o valor vem com o SHA-256 do domínio na frente.
    if (hashPrefix && out.length >= 32) out = out.subarray(32);
    return out.toString('utf8');
  };
}

const SAME_SITE = { 0: 'no_restriction', 1: 'lax', 2: 'strict' };

async function importCookies(src, ses) {
  if (!isMac || !src.keychain) return { ok: false, error: 'Neste sistema o Fluxo ainda não consegue ler as sessões salvas.' };
  const file = [path.join(src.profileDir, 'Network', 'Cookies'), path.join(src.profileDir, 'Cookies')].find(exists);
  if (!file) return { ok: false, error: 'Nenhum cookie encontrado.' };
  const password = await keychainPassword(src.keychain);
  if (!password) return { ok: false, error: 'O acesso à chave do Keychain foi negado ou ela não foi encontrada.' };
  return copyCookies(file, password, ses);
}

async function copyCookies(file, password, ses) {
  const decrypt = decryptor(password);
  const rows = await withDbCopy(file, (db) => {
    let version = 0;
    try { version = Number(db.prepare("SELECT value FROM meta WHERE key = 'version'").get()?.value) || 0; } catch { /* sem meta */ }
    const list = db.prepare(
      `SELECT host_key, name, value, encrypted_value, path, expires_utc / 1000000 AS expires_s, is_secure, is_httponly, samesite, has_expires FROM cookies`,
    ).all();
    return { version, list };
  });
  if (!rows) return { ok: false, error: 'Não deu para ler os cookies.' };
  const now = Date.now() / 1000;
  let ok = 0;
  let failed = 0;
  for (const r of rows.list) {
    try {
      const value = r.value || decrypt(Buffer.from(r.encrypted_value || []), rows.version >= 24);
      if (value == null) { failed++; continue; }
      const host = String(r.host_key);
      const expires = r.has_expires && Number(r.expires_s) ? Number(r.expires_s) - WEBKIT_EPOCH_S : undefined;
      if (expires && expires < now) continue;
      const secure = !!r.is_secure;
      const details = {
        url: `${secure ? 'https' : 'http'}://${host.replace(/^\./, '')}${r.path || '/'}`,
        name: r.name,
        value,
        path: r.path || '/',
        secure,
        httpOnly: !!r.is_httponly,
        expirationDate: expires,
      };
      if (host.startsWith('.') && !r.name.startsWith('__Host-')) details.domain = host;
      if (SAME_SITE[r.samesite]) details.sameSite = SAME_SITE[r.samesite];
      if (details.sameSite === 'no_restriction' && !secure) delete details.sameSite;
      await ses.cookies.set(details);
      ok++;
    } catch {
      failed++;
    }
  }
  await ses.cookies.flushStore().catch(() => {});
  return { ok: true, count: ok, failed };
}

// ---------- Execução ----------
async function run({ sourceId, profileId, what }, { extensions, partitionPrefix }) {
  const src = resolveSource(sourceId);
  if (!src || !/^[\w-]+$/.test(profileId || '')) return { error: 'Origem ou perfil inválido.' };
  const res = { browser: src.name };
  if (what.bookmarks) res.bookmarks = readBookmarks(src);
  if (what.history) {
    try { res.history = await readHistory(src); } catch (err) { res.historyError = String(err.message || err); }
  }
  if (what.cookies) {
    const ses = electronSession.fromPartition(partitionPrefix + profileId);
    try { res.cookies = await importCookies(src, ses); } catch (err) { res.cookies = { ok: false, error: String(err.message || err) }; }
  }
  if (what.extensions) {
    res.extensions = await extensions.importFrom(profileId, path.join(src.profileDir, 'Extensions'));
  }
  return res;
}

module.exports = { sources, run, _test: { decryptor, fromWebkit, readBookmarks, readHistory, copyCookies } };
