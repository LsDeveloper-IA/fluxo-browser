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
    this.timer = setTimeout(() => this.flushAsync(), 400);
  }

  // Gravação normal: fora da linha principal, para o processo principal
  // (que entrega cliques e teclas às páginas) nunca ficar parado no disco.
  async flushAsync() {
    clearTimeout(this.timer);
    if (!this.pending || this.writing) return;
    const data = this.pending;
    this.pending = null;
    this.writing = true;
    const gen = this.gen = (this.gen || 0) + 1;
    const tmp = this.file + '.tmp-a';
    try {
      await fs.promises.mkdir(path.dirname(this.file), { recursive: true });
      await fs.promises.writeFile(tmp, JSON.stringify(data));
      // Uma gravação imediata (ao fechar) passou na frente: ela é mais nova.
      if (gen === this.gen) await fs.promises.rename(tmp, this.file);
    } catch (err) {
      console.error('[fluxo] falha ao salvar estado:', err);
    }
    this.writing = false;
    if (this.pending) this.timer = setTimeout(() => this.flushAsync(), 400);
  }

  flush() {
    clearTimeout(this.timer);
    // Com uma gravação em andamento, grava de novo na hora: o app pode fechar antes dela terminar.
    if (!this.pending && !this.writing) return;
    const data = this.pending || this.last;
    this.gen = (this.gen || 0) + 1;
    const tmp = this.file + '.tmp';
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(tmp, JSON.stringify(data));
      fs.renameSync(tmp, this.file);
    } catch (err) {
      console.error('[fluxo] falha ao salvar estado:', err);
    }
    this.pending = null;
  }
}

module.exports = { Store };
