// Atualização automática do Fluxo no Mac, sem conta de desenvolvedor da Apple.
//
// O atualizador padrão do Electron (Squirrel.Mac) só aceita app assinado com
// certificado da Apple, então o Fluxo tem o próprio:
// 1. Procura a última versão nas Releases do GitHub (o repositório é público).
// 2. Baixa o .zip universal pelo próprio Electron. Arquivo baixado assim não
//    recebe o atributo de quarentena, então o Gatekeeper não reclama.
// 3. Confere o SHA-256 informado pelo GitHub, extrai com o `ditto` e valida a
//    assinatura ad-hoc com o `codesign`.
// 4. Troca o app em /Applications ao reiniciar (ou ao sair do Fluxo).
const { app, net, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile, spawn } = require('child_process');

const REPO = 'LsDeveloper-IA/fluxo-browser';
const RELEASES_URL = `https://github.com/${REPO}/releases`;
const FIRST_CHECK_MS = 20 * 1000;
const CHECK_EVERY_MS = 60 * 60 * 1000;
// Ao voltar para o Fluxo, procura de novo se a última busca tem mais de 20 min.
const ON_FOCUS_AFTER_MS = 20 * 60 * 1000;
let lastCheck = 0;

let send = () => {};
let state = { status: 'idle' }; // idle | checking | downloading | ready | error | unsupported
let ready = null; // { version, appPath }
let busy = false;
let timer = null;

const isMac = process.platform === 'darwin';

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { maxBuffer: 8 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) { err.message += `\n${stderr}`; reject(err); } else resolve(stdout);
    });
  });
}

function setState(next) {
  state = next;
  send('update-state', state);
}

// Pasta do .app que está rodando (…/Fluxo.app).
function currentAppPath() {
  return path.resolve(process.execPath, '..', '..', '..');
}

// Só dá para trocar o app se ele estiver instalado numa pasta gravável, fora
// do .dmg e fora da "translocação" do macOS (app aberto direto de Downloads).
function canSelfUpdate() {
  if (!isMac || !app.isPackaged) return false;
  const p = currentAppPath();
  if (!p.endsWith('.app') || p.startsWith('/Volumes/') || p.includes('/AppTranslocation/')) return false;
  try { fs.accessSync(path.dirname(p), fs.constants.W_OK); return true; } catch { return false; }
}

function parseVersion(v) {
  return String(v || '').replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
}
function isNewer(a, b) {
  const x = parseVersion(a);
  const y = parseVersion(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  }
  return false;
}

async function latestRelease() {
  const res = await net.fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Fluxo-updater' },
  });
  if (!res.ok) throw new Error(`GitHub respondeu ${res.status}`);
  const rel = await res.json();
  const asset = (rel.assets || []).find((a) => /-mac\.zip$/.test(a.name));
  return { version: String(rel.tag_name || '').replace(/^v/, ''), asset, notes: rel.body || '' };
}

async function download(url, dest, onProgress) {
  const res = await net.fetch(url, { headers: { 'User-Agent': 'Fluxo-updater' } });
  if (!res.ok || !res.body) throw new Error(`Download falhou (${res.status})`);
  const total = Number(res.headers.get('content-length')) || 0;
  const out = fs.createWriteStream(dest);
  const hash = crypto.createHash('sha256');
  let got = 0;
  let lastPct = -1;
  const reader = res.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      hash.update(value);
      got += value.length;
      if (!out.write(Buffer.from(value))) await new Promise((r) => out.once('drain', r));
      const pct = total ? Math.floor((100 * got) / total) : -1;
      if (pct !== lastPct) { lastPct = pct; onProgress(pct); }
    }
  } finally {
    await new Promise((r) => out.end(r));
  }
  return hash.digest('hex');
}

async function check({ manual = false } = {}) {
  if (busy) {
    // Já está procurando ou baixando: só conta para quem pediu.
    if (manual) send('update-state', { ...state, manual: true, nudge: true });
    return state;
  }
  if (ready) { setState({ status: 'ready', version: ready.version }); return state; }
  if (!canSelfUpdate()) {
    setState({ status: 'unsupported', reason: !app.isPackaged ? 'dev' : 'location', manual });
    return state;
  }
  busy = true;
  lastCheck = Date.now();
  try {
    setState({ status: 'checking', manual });
    const rel = await latestRelease();
    if (!rel.version || !isNewer(rel.version, app.getVersion())) {
      setState({ status: 'idle', upToDate: true, manual, version: app.getVersion() });
      return state;
    }
    if (!rel.asset) throw new Error('A versão nova não tem o .zip do Mac');

    const dir = path.join(app.getPath('userData'), 'Updates');
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const zip = path.join(dir, rel.asset.name);

    setState({ status: 'downloading', version: rel.version, progress: 0, manual });
    const sha = await download(rel.asset.browser_download_url, zip, (progress) => setState({ status: 'downloading', version: rel.version, progress, manual }));
    const expected = String(rel.asset.digest || '').replace(/^sha256:/, '');
    if (expected && expected !== sha) throw new Error('O arquivo baixado não confere (SHA-256)');

    const out = path.join(dir, 'app');
    fs.mkdirSync(out);
    await run('/usr/bin/ditto', ['-x', '-k', zip, out]);
    fs.rmSync(zip, { force: true });
    const appName = fs.readdirSync(out).find((n) => n.endsWith('.app'));
    if (!appName) throw new Error('O .zip não tem o Fluxo.app');
    const newApp = path.join(out, appName);
    await run('/usr/bin/xattr', ['-cr', newApp]).catch(() => {});
    await run('/usr/bin/codesign', ['--verify', '--deep', '--strict', newApp]);

    ready = { version: rel.version, appPath: newApp };
    setState({ status: 'ready', version: rel.version, manual });
  } catch (err) {
    console.warn('[fluxo] atualização falhou:', err);
    setState({ status: 'error', message: String(err.message || err).split('\n')[0], manual });
  } finally {
    busy = false;
  }
  return state;
}

// Troca o app depois que este processo sair: um script pequeno espera o
// Fluxo fechar, guarda o app antigo, põe o novo no lugar e (se pedido) abre.
function scheduleSwap({ relaunch }) {
  if (!ready) return false;
  const target = currentAppPath();
  const backup = path.join(path.dirname(ready.appPath), '..', 'Fluxo-anterior.app');
  const log = path.join(app.getPath('userData'), 'Updates', 'instalar.log');
  const script = `
pid=${process.pid}
while kill -0 "$pid" 2>/dev/null; do sleep 0.2; done
set -e
rm -rf "${backup}"
mv "${target}" "${backup}"
if mv "${ready.appPath}" "${target}"; then
  xattr -cr "${target}" 2>/dev/null || true
  rm -rf "${backup}"
else
  mv "${backup}" "${target}"
fi
${relaunch ? `open "${target}"` : ''}
`;
  const child = spawn('/bin/sh', ['-c', script], {
    detached: true,
    stdio: ['ignore', fs.openSync(log, 'a'), fs.openSync(log, 'a')],
  });
  child.unref();
  ready = null;
  return true;
}

function setup(opts) {
  send = opts.send || send;
  if (!isMac || !app.isPackaged) return;
  // Sobra de uma instalação anterior.
  fs.rm(path.join(app.getPath('userData'), 'Updates', 'Fluxo-anterior.app'), { recursive: true, force: true }, () => {});
  setTimeout(() => check(), FIRST_CHECK_MS);
  timer = setInterval(() => check(), CHECK_EVERY_MS);
  timer.unref?.();
  app.on('browser-window-focus', () => {
    if (lastCheck && Date.now() - lastCheck > ON_FOCUS_AFTER_MS) check();
  });
}

module.exports = {
  setup,
  check,
  getState: () => state,
  hasUpdate: () => !!ready,
  // Reinicia já na versão nova.
  restartToUpdate: () => {
    if (!scheduleSwap({ relaunch: true })) return false;
    app.quit();
    return true;
  },
  // Ao sair do Fluxo com uma versão nova baixada, instala sem reabrir.
  installOnQuit: () => scheduleSwap({ relaunch: false }),
  openReleases: () => shell.openExternal(RELEASES_URL),
};
