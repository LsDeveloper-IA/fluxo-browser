// Persistência simples em JSON no diretório de dados do app.
// Escrita atômica (arquivo temporário + rename) e com "debounce" para não
// travar a interface quando o estado muda muitas vezes seguidas.
const fs = require('fs');
const path = require('path');

class Store {
  constructor(dir, name = 'fluxo-state.json') {
    this.file = path.join(dir, name);
    this.timer = null;
    this.pending = null;
  }

  // Se o arquivo principal estiver corrompido (queda de energia, disco cheio),
  // usa a cópia de segurança feita na última abertura que deu certo.
  load() {
    for (const file of [this.file, this.file + '.bak']) {
      try {
        const data = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (file === this.file && !this.backedUp) {
          this.backedUp = true;
          try { fs.copyFileSync(this.file, this.file + '.bak'); } catch { /* sem cópia */ }
        }
        this.last = data;
        return data;
      } catch { /* tenta o próximo */ }
    }
    return null;
  }

  save(data) {
    this.pending = data;
    this.last = data;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 400);
  }

  flush() {
    clearTimeout(this.timer);
    if (!this.pending) return;
    const tmp = this.file + '.tmp';
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(tmp, JSON.stringify(this.pending));
      fs.renameSync(tmp, this.file);
    } catch (err) {
      console.error('[fluxo] falha ao salvar estado:', err);
    }
    this.pending = null;
  }
}

module.exports = { Store };
