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
- **Sessão salva**: ao fechar e abrir o app, tudo volta como estava: Spaces,
  fixadas, Hoje, splits, a aba à vista, o tamanho e a posição da janela e, em
  cada aba, o Voltar/Avançar e a rolagem da página. O tempo com o app fechado
  não conta para o arquivamento automático de 12 h. Se o arquivo de estado
  corromper, o Fluxo usa a cópia de segurança da última abertura.
- **Downloads**: vão direto para a pasta Downloads (nome repetido ganha
  " (1)"). O ícone de download aparece no rodapé da barra com um anel de
  progresso; o painel (⌘⇧J) abre o arquivo, mostra na pasta, pausa e cancela.
  O progresso também aparece no ícone do app no Dock/barra de tarefas.
  Botão direito num link: "Baixar link"; numa imagem: "Salvar imagem".
- **Histórico** (⌘Y): pesquisável, agrupado por dia, por perfil. Enter abre
  numa aba nova, ⇧Enter abre ao lado. Apaga um item ou tudo. No ⌘K, as buscas
  mostram o histórico e "Ver todo o histórico com…".
- **Buscar na página** (⌘F): contador "3 de 12", ⌘G / ⌘⇧G andam entre os
  resultados mesmo com o foco na página, e a última busca fica lembrada.
- **Zoom por site**: ⌘+ / ⌘- / ⌘0 valem para o site inteiro, em todos os
  Spaces, e ficam salvos. Com zoom diferente de 100%, o endereço na barra
  lateral mostra a porcentagem (clique para voltar a 100%).
- **Reabrir aba fechada** (⌘⇧T): volta a última aba que você fechou, no mesmo
  Space e na mesma posição da lista.
- Voltar/avançar, menu de contexto nas páginas, pop-ups de login (OAuth) e
  links que abrem em nova aba.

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
src/main/store.js       estado salvo em JSON (escrita atômica + cópia de segurança)
src/preload.js          ponte segura entre interface e processo principal
src/renderer/index.html
src/renderer/styles.css visual e animações
src/renderer/js/state.js    modelo (perfis, Spaces, abas, splits, arquivo) e ações
src/renderer/js/webviews.js camada das páginas (um <webview> por aba)
src/renderer/js/search.js   sugestões da barra de pesquisa e comandos
src/renderer/js/ui.js       componentes (Preact + htm, sem build)
src/renderer/js/app.js      liga tudo e recebe os comandos do menu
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

- Regras de links (abrir links de outros apps no Space certo) e ser navegador
  padrão.
- Redimensionar painéis do split arrastando.
- Extensões do Chrome, importação de favoritos.
- Empacotar instaladores (.dmg e .exe) com assinatura.
