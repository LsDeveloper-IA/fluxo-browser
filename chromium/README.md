# Fluxo sobre Chromium (fase 0)

Experimento da migração do Fluxo para uma base Chromium completa (plano no
documento do projeto). Por enquanto só compila o [Helium](https://github.com/imputnet/helium-macos)
**sem mudanças** no GitHub Actions, para medir tempo, disco e custo.

- Workflow: **Actions > "Helium na nuvem (fase 0)"** (`.github/workflows/helium.yml`).
- Roda no runner macOS grátis (repositório público). Cada etapa compila até
  ~5 h, guarda o estado como artifact e a próxima continua (até 8 etapas).
- O resumo de cada etapa (aba Summary) mostra CPUs, RAM, disco, tempo e progresso.
- No fim sai um `.dmg` com assinatura ad-hoc, só como artifact (nada é publicado).

Scripts em `chromium/ci/`:

| Script | O que faz |
| --- | --- |
| `preparar-maquina.sh` | Libera disco, escolhe o Xcode 26, instala dependências |
| `fontes.sh` | Clona o helium-macos, baixa e prepara as fontes, configura a build |
| `compilar.sh` | Compila até acabar o tempo da etapa e diz se terminou |
