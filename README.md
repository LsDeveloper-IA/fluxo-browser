# Fluxo

Navegador para Mac e Windows (motor Chromium, via Electron) focado em fluidez:
barra lateral vertical, Spaces com perfis isolados e split view de até 4 painéis.
Esta é a primeira versão funcional (protótipo v0.1), sem IA.

## Rodar

Requisitos: Node.js 20 ou mais novo.

```bash
npm install
npm start
```

Os dados (Spaces, abas, arquivo, histórico) ficam no diretório de dados do app
(`~/Library/Application Support/Fluxo` no Mac, `%APPDATA%\Fluxo` no Windows).

## Instalar como app

### Baixar pronto (GitHub Actions)

Cada push no `main` gera os instaladores e publica em
[Releases](https://github.com/LsDeveloper-IA/fluxo-browser/releases/latest)
(também ficam em **Actions > Instaladores > Artifacts**):

- `Fluxo-mac`: `Fluxo-<versão>-mac.dmg`, app universal (roda nativo em Mac
  com Apple Silicon e em Mac Intel, sem Rosetta).
- `Fluxo-windows`: `Fluxo-Setup-<versão>.exe`.

### Gerar no próprio computador

```bash
npm install
npm run dist:mac   # no Mac: cria dist/Fluxo-<versão>-mac.dmg (universal)
npm run dist:win   # no Windows: cria dist/Fluxo-Setup-<versão>.exe
```

Gerado na própria máquina, o app não passa pela quarentena do macOS e abre
direto, sem os passos abaixo.

### Abrir o app sem assinatura

O Fluxo ainda não tem certificado de desenvolvedor, então o sistema avisa na
primeira abertura de um instalador baixado da internet.

**Mac**

1. Abra o `.dmg` e arraste o Fluxo para **Aplicativos**.
2. Abra o Fluxo. O macOS diz que não pode verificar o app: clique em **OK**
   (ou **Concluído**).
3. Vá em **Ajustes do Sistema > Privacidade e Segurança**, role até o aviso
   sobre o Fluxo e clique em **Abrir Mesmo Assim**. Confirme com sua senha.
   Só precisa fazer isso uma vez.

Se o macOS disser que o app "está danificado", rode no Terminal e abra de novo:

```bash
xattr -dr com.apple.quarantine /Applications/Fluxo.app
```

**Windows**

Ao abrir o instalador, o SmartScreen mostra "O Windows protegeu o computador":
clique em **Mais informações > Executar assim mesmo**. A instalação é só para o
seu usuário e não pede administrador.

### Atualização automática (Mac)

O Fluxo instalado em **Aplicativos** se atualiza sozinho, sem passar de novo
pelo aviso do Gatekeeper:

- Cada push no `main` vira uma versão nova (`0.1.<número do build>`) em
  [Releases](https://github.com/LsDeveloper-IA/fluxo-browser/releases), com o
  `.dmg`, o `.zip` do Mac e o `.exe`.
- O app procura versão nova 20 s depois de abrir, a cada hora e quando você
  volta para a janela (se a última busca tiver mais de 20 min). Quando
  acha, baixa em segundo plano, confere o SHA-256 e a assinatura e mostra
  "Versão X pronta · Reiniciar" na barra lateral. Se você só fechar o Fluxo,
  ele instala ao sair e abre atualizado da próxima vez.
- Para procurar na hora: menu **Fluxo > Procurar atualizações…** ou ⌘K
  "atualizações".

Como funciona: o atualizador padrão do Electron exige app assinado pela Apple,
então o Fluxo usa um próprio (`src/main/updater.js`). O `.zip` é baixado pelo
próprio app, e arquivo baixado assim não recebe o atributo de quarentena do
macOS. Depois de conferido, um script troca o `Fluxo.app` em Aplicativos
quando o app fecha. Só funciona com o Fluxo em Aplicativos (não aberto direto
do `.dmg` ou de Downloads). No Windows, por enquanto, instale a versão nova
pelo `.exe`.

### Tornar o Fluxo o navegador padrão

Pelo menu **Fluxo > Tornar o Fluxo o navegador padrão** (no Windows, menu
**Arquivo**) ou pelo ⌘K digitando "navegador padrão".

- **Mac**: o sistema pergunta se quer trocar; escolha **Usar "Fluxo"**. Também
  dá para escolher em **Ajustes do Sistema > Área de Trabalho e Dock >
  Navegador padrão**.
- **Windows**: abre **Configurações > Aplicativos padrão** já no Fluxo; defina
  o Fluxo para HTTP e HTTPS.

Links abertos em outros apps (Slack, Mail, Notion…) viram uma aba nova no
Space atual, e a janela do Fluxo vem para a frente. Se o Fluxo estiver
fechado, ele abre e restaura seus Spaces antes de abrir o link. Só existe uma
janela/instância do Fluxo por vez.

## O que já funciona

- **Barra lateral**: endereço da aba em foco, favoritos do perfil, abas fixadas
  do Space, lista "Hoje" e, no rodapé, arquivo, Spaces como pontinhos (o ativo
  vira um traço na cor do Space) e "+" para criar um Space.
  Arraste abas entre Fixadas e Hoje para fixar ou reordenar. Clique com o botão
  direito numa aba para fixar, favoritar, abrir ao lado, duplicar ou mandar
  para outro Space.
- **Spaces**: cada Space escolhe o perfil ao ser criado. O padrão é um perfil
  novo e isolado (partição própria do Chromium: logins, cookies e histórico
  separados). Também dá para reusar o perfil de outro Space. Cada Space guarda
  a própria tela (abas e split); trocar de Space troca tudo, sem recarregar.
  Space vazio abre direto a barra de pesquisa.
- **Nova aba = barra de pesquisa**: ⌘T abre só a barra sobreposta. A aba só
  nasce com Enter ou ao escolher um resultado; Esc não deixa aba vazia.
  A pesquisa sugere "ir para a aba" (inclusive em outros Spaces), favoritos,
  histórico do perfil, abas do arquivo e comandos.
- **Split view**: ⌘\ cria o split com a aba atual e abre a pesquisa para o
  novo painel; até 4 painéis (2x2 no quarto). As páginas ocupam a área toda,
  sem barra de endereço própria: o endereço fica só na barra lateral, e o
  painel em foco ganha uma borda na cor do Space. O split aparece como uma entrada só na barra lateral.
  Fechar um painel devolve a aba para a lista. Links podem abrir "em split
  view" pelo menu de contexto da página.
- **Arquivo**: ⌘W arquiva em vez de fechar (com "Desfazer"). Abas soltas sem
  uso há 12 h são arquivadas sozinhas. O arquivo é pesquisável e restaura a
  aba no Space de origem. Em aba fixada, ⌘W só descarrega e volta ao endereço
  fixado.
- **Favoritos** pertencem ao perfil (aparecem em todos os Spaces daquele
  perfil); **fixadas** pertencem a cada Space.
- **Temas**: "Claro" (padrão) e "Vidro escuro" (cartões translúcidos com
  desfoque, tons de cinza e só a cor do Space como acento). Troque pelo ⌘K
  digitando "tema". Só muda a interface do Fluxo; a página do site fica igual.
- **⌘S** esconde a barra lateral; encoste o mouse na borda esquerda para ela
  aparecer flutuando.
- Buscar na página, zoom, voltar/avançar, menu de contexto nas páginas,
  pop-ups de login (OAuth) e links que abrem em nova aba.
- **Extensões do Chrome, por perfil**: instale pela Chrome Web Store (o botão
  "Usar no Chrome" funciona), de uma pasta ou trazendo do Dia/Chrome. Cada
  perfil tem as suas: o que você instala no Trabalho não aparece no Pessoal.
  Os ícones ficam logo abaixo do endereço, na barra lateral; clique abre o
  popup, clique direito mostra as opções. Lista e remoção pelo ⌘K →
  "Extensões deste perfil".
- **Bloqueador de anúncios embutido**, ligado por padrão e por perfil (⌘K →
  "bloqueador"). Usa o mecanismo do Ghostery com as listas do uBlock.
- **Importar do Dia, Arc, Chrome, Brave ou Edge** (⌘K → "importar"):
  favoritos (aparecem na pesquisa), histórico, sessões dos sites (cookies,
  para continuar logado; no Mac pede a senha do Keychain) e extensões, para o
  perfil que você escolher.

### Limites das extensões no Electron

- O uBlock Origin não roda: a versão clássica saiu da Chrome Web Store e a
  "Lite" depende de uma API que o Electron não tem. Por isso o bloqueador é
  embutido.
- Com o bloqueador ligado num perfil, extensões que usam `chrome.webRequest`
  nesse perfil não recebem esses eventos (o Electron aceita um só ouvinte).
- Atalhos de teclado das extensões (`chrome.commands`) ainda não funcionam.
- Senhas salvas não são importadas: o Fluxo não guarda senhas. Exporte do
  navegador antigo para o Bitwarden ou o 1Password e use a extensão.
- A integração com o app de desktop do 1Password (desbloqueio com Touch ID)
  depende de "native messaging", que o Electron não oferece; o login direto na
  extensão funciona.

## Atalhos

No Windows, troque ⌘ por Ctrl.

| Atalho | Ação |
| --- | --- |
| ⌘T | Nova aba (barra de pesquisa) |
| ⌘L | Editar endereço da aba atual |
| ⌘K | Comandos |
| ⌘W | Arquivar aba |
| ⌘⇧T | Reabrir a última aba fechada |
| ⌘⇧K | Arquivar abas de hoje |
| ⌘\ | Split view / mais um painel |
| ⌘S | Mostrar/esconder barra lateral |
| ⌘D | Fixar/desafixar aba no Space |
| ⌘⇧D | Favoritar aba (perfil) |
| ⌘⇧C | Copiar endereço |
| ⌘1 a ⌘9 | Ir para o Space |
| ⌘⌥→ / ⌘⌥← | Próximo / anterior Space |
| ⌘F | Buscar na página |
| ⌘G / ⌘⇧G | Próximo / anterior resultado da busca |
| ⌘Y | Histórico |
| ⌘⇧J | Downloads |
| ⌘R, ⌘[, ⌘] | Recarregar, voltar, avançar |
| ⌘= / ⌘- / ⌘0 | Zoom do site (fica salvo) |

## Como o código está organizado

```
src/main/main.js        janela, menu e atalhos, segurança das páginas, IPC
src/main/store.js       estado salvo em JSON (escrita atômica)
src/main/extensions.js  extensões por perfil (Web Store, pasta, popups, abas)
src/main/adblock.js     bloqueador de anúncios por perfil
src/main/importer.js    importação do Dia, Arc, Chrome, Brave e Edge
src/main/updater.js     atualização automática no Mac (Releases do GitHub)
src/preload.js          ponte segura entre interface e processo principal
src/renderer/index.html
src/renderer/styles.css visual e animações
src/renderer/js/state.js    modelo (perfis, Spaces, abas, splits, arquivo) e ações
src/renderer/js/webviews.js camada das páginas (um <webview> por aba)
src/renderer/js/search.js   sugestões da barra de pesquisa e comandos
src/renderer/js/ui.js       componentes (Preact + htm, sem build)
src/renderer/js/app.js      liga tudo e recebe os comandos do menu
build/                      ícone (icon.svg/icon.png) e registro do navegador no Windows
.github/workflows/build.yml instaladores gerados no GitHub Actions
```

Decisões técnicas:

- Cada aba é um `<webview>` numa camada fixa. A interface desenha "slots" e a
  camada posiciona cada página por cima do seu slot. Assim as sobreposições
  (pesquisa, arquivo) ficam por cima das páginas, e trocar de aba ou Space não
  recarrega nada.
- Cada perfil é uma partição `persist:fluxo-<id>`. As páginas rodam sem Node,
  com sandbox e sem preload.
- Os atalhos são definidos num só lugar (`SHORTCUTS` em `main.js`) e valem
  mesmo com o foco dentro da página.
- O user agent remove "Electron" para sites como o login do Google aceitarem.
- Sessão: a interface salva o estado das abas em `fluxo-state.json`. O
  processo principal salva o histórico de cada aba (Voltar/Avançar e rolagem)
  em `fluxo-tabs.json` e devolve com `navigationHistory.restore()` quando a aba
  carrega pela primeira vez depois de abrir o app. Para ligar cada página à sua
  aba, a interface cria o `<webview>` com um endereço-marcador
  (`about:blank#fluxo-tab=…`) que o `will-attach-webview` troca pelo endereço real.

## Próximos passos

- Regras de links (escolher o Space certo para cada link de outro app).
- Redimensionar painéis do split arrastando.
- Downloads com painel próprio.
- Empacotar instaladores (.dmg e .exe) com assinatura.
