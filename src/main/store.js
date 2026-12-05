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

  load() {
    try {
      return JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch {
      return null;
    }
  }

  save(data) {
    this.pending = data;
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
