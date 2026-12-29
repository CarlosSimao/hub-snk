# Wiki do site

A wiki (`site/wiki/`) explica cada funcionalidade do HUB SNK passo a passo, com prints. É
publicada junto da página do projeto, em https://carlossimao.github.io/hub-snk/wiki/.

## Como ela é organizada

- **Uma página por macro funcionalidade** (`clientes.html`, `bases.html`...). A lista das
  páginas, na ordem do menu, fica em `site/wiki/wiki.js` (`PAGINAS`); página ainda não
  escrita fica com `pronta: false` e aparece no menu sem link.
- **Uma seção por micro funcionalidade**, com `id` próprio (a âncora dos links), e sempre as
  mesmas partes: o que faz, **Passo a passo** (com um print por passo), **Configurações que
  dependem ou alteram** (com link para `configuracoes.html#<aba>-<campo>`) e **Depende de**
  (com link para a funcionalidade citada, mesmo em outra página).
- **Tema claro/escuro** escolhido no botão do topo, o mesmo do site (`site/tema.js`). Cada
  print existe nos dois temas: o HTML aponta para `nome.webp` (escuro) e o `wiki.js` troca
  por `nome-claro.webp` no tema claro.
- **Dados fictícios** em todos os prints: nomes, endereços (`.example`), mensagens.

## Página inicial

As funcionalidades de `site/index.html` ficam em abas (padrão de tabs da WAI-ARIA), e a aba
aberta vai no endereço: `index.html#<slug>` dá link direto. Cada aba tem um vídeo
`site/videos/<slug>.mp4` com o poster `site/videos/<slug>.jpg`, e o vídeo de abertura é o
`overview`. Se o `.mp4` de uma aba faltar, o poster fica e, ao dar play, o painel mostra
_Vídeo em gravação_ no lugar do player. Para trocar um vídeo, basta sobrescrever o `.mp4` e
o `.jpg`: o HTML não muda.

As abas ficam em dois grupos, nesta ordem:

- **Para quem trabalha com Sankhya:** `clientes-e-bases`, `inspetor`, `flash-e-web-connection`,
  `projetos-e-kanban`, `diretorios-e-git`, `ambiente-local`, `seu-dia`,
  `contatos-e-comunicacao`, `navegacao-e-atalhos` e `do-seu-jeito`.
- **Para quem trabalha na Sankhya** (sempre por último): `sankhya-no-hub`, `agenda-e-os` e
  `cobranca`.

### Regravar os vídeos (`ferramentas/captura-videos`)

Os vídeos saem do HUB SNK desktop de verdade, isolado e sobre os mesmos dados fictícios da
[captura da wiki](#capturador-ferramentascaptura-wiki). Cada aba é um roteiro em
`roteiros/<slug>.mjs`, e o `overview` também é gravado de verdade, com as principais
funcionalidades em sequência, numa velocidade só: o mesmo ritmo de cena e a mesma pausa de
leitura em cada legenda, do começo ao fim, em tempo real (se passar de ~150 s, um fator único
de até ~1,3x no vídeo inteiro, `VELOCIDADE_DO_VIDEO` no roteiro). As telas do SankhyaOm e do
Experience saem borradas (`borrao.mjs`); a tela Flex abre vazia, sem registro carregado, e sem
borrão.

Pré-requisitos: os mesmos da captura da wiki, mais o `ffmpeg` no PATH e o ffmpeg do
Playwright (`npx playwright-core install ffmpeg` em `ferramentas/captura-wiki`). O
`overview` usa ainda o SankhyaOm da base local da máquina (WildFly na 8080) e o usuário e a
senha dele salvos no HUB SNK instalado.

```bash
cd ferramentas/captura-videos
CAPTURA_INSTANCIA=3 node gravar.mjs inspetor cobranca   # grava e copia para site/videos/
CAPTURA_INSTANCIA=3 node gravar.mjs --so-compor inspetor # refaz só o ffmpeg da última gravação
```

Os vídeos das abas não têm áudio; só o `overview.mp4` tem música. A trilha é gerada por
síntese em `trilha.mjs` (pad, arpejo, baixo e bateria sintetizados no próprio script, semente
fixa), com andamento constante do começo ao acorde final no "E muito mais". Não usa faixa,
amostra nem loop de terceiros, então não há licença de terceiros a cumprir: é do próprio
projeto. O ffmpeg normaliza em torno de -16 LUFS, com fade-in e fade-out.

- **Roteiros com o Experience** (`usaSessaoDoExperience`, como `agenda-e-os`): antes, rode
  `node gravar.mjs --entrar`. O aplicativo abre visível num perfil novo; entre na guia
  Experience com o seu código e feche. A sessão fica guardada no temporário e serve às
  gravações seguintes enquanto valer. Ao terminar, `node gravar.mjs --apagar-sessao`.
- **Conferir o borrão antes de publicar:** a folha de contato de cada vídeo vai para
  `VIDEOS_PASTA_DAS_FOLHAS` (fora do repo; padrão no topo de `gravar.mjs`). A folha reduz cada
  quadro: confira as cenas com tela de terceiros em resolução cheia, extraindo os quadros com
  o ffmpeg. Nenhum dado real pode ficar legível.
- A pasta de trabalho (gravações brutas) fica no temporário e nunca entra no repositório.

## Onde ficam os prints

Nenhum print fica na `main` (`site/wiki/img/` está no `.gitignore`). Na publicação, o
workflow `.github/workflows/site.yml` junta dois lugares:

| Origem                     | O que tem                                                                                                     | Quem atualiza                                  |
| -------------------------- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| **Capturador**, no Actions | Os prints do próprio HUB SNK, gerados a cada publicação rodando o aplicativo de verdade sobre dados fictícios | Sozinho: mudou a tela, o print acompanha       |
| **Branch órfã `wiki-img`** | Os prints de telas de terceiros (SankhyaOm, Experience, login do WhatsApp e do Google)                        | À mão, com sessão real e revisão antes do push |

A `wiki-img` tem um commit só, sobrescrito a cada atualização (`push --force`): o histórico
não cresce, por mais que os prints mudem.

## Capturador (`ferramentas/captura-wiki`)

Sobe o HUB SNK desktop isolado do instalado (perfil, pasta de dados, portas 4120/4123 e IPC
próprios) e roda cada roteiro (`roteiros/<macro>.mjs`) num aplicativo novo, uma vez em cada
tema, sempre a partir dos mesmos dados fictícios (`preparar-dados.mjs`; os repositórios Git
ficam em `C:\Workspace-demo`, para o caminho na tela não trazer o nome do usuário). Cada
roteiro clica pela tela e chama `print(nome, { destacando })`; o contorno laranja marca o
que o passo manda clicar.

- **Dados só de uma página:** o roteiro exporta `semear(pastaDeDados)`, que grava os
  arquivos extras (lembretes, kanban, base local...) antes de o aplicativo abrir.
- **O que viria de fora** (SankhyaOm, Experience, Docker, WildFly, Git AutoSync, Google
  Drive, assistentes de IA, versão nova no GitHub) é respondido por rota
  (`painel.route('**/api/...')`), no formato que o código espera. Nada é enviado de verdade:
  nem e-mail, nem relato ao suporte, nem push.
- **Painel da barra de comunicação:** o WhatsApp Web e o Google (Gmail, Chat, Agenda, Meet)
  são respondidos, nas partições deles, pelas telas fictícias de `comunicacao-ficticia.html`
  (`servirComunicacaoFicticia(aplicativo)`, de `comunicacao-ficticia.mjs`), com contagem de
  não lidas para acender os botões. A página diz que essas telas são ilustrações.
- **Bandeja, aviso do Windows e barra de tarefas:** `printDoSistema(nome, { cena, ... })`
  renderiza uma área de trabalho fictícia do Windows 11 (`sistema-ficticio.html`), no tema da
  captura, com o ícone, o menu da bandeja ou o aviso do HUB SNK e o contorno no que o passo
  pede. As cenas estão no comentário do topo do arquivo.
- **As outras telas de terceiros e as do sistema** (SankhyaOm, Experience, login do WhatsApp
  e do Google, Explorador, seletor de arquivo, instalador...) não são capturadas: o passo fica sem print e com o comentário `<!-- print-pendente: ... -->` no
  HTML, para a fase da `wiki-img`.
- **Várias capturas ao mesmo tempo:** `CAPTURA_INSTANCIA=<n>` separa portas e pastas
  (`4120 + 10n`). A 7 não serve: cai na porta 4190, que o Chromium bloqueia.

```bash
cd ferramentas/captura-wiki
npm install
node capturar.mjs            # todas as páginas
node capturar.mjs clientes   # só uma
node verificar-links.mjs     # links, âncoras e prints quebrados (precisa do site montado: veja "Ver localmente")
```

Precisa do binário do Electron (`node desktop/node_modules/electron/install.js`) e do
desktop compilado (`npm --prefix desktop run build`).

## Ver localmente

```bash
git fetch origin wiki-img && git archive FETCH_HEAD | tar -x -C site/wiki/img
mkdir -p site/img && cp desktop/assets/hub-snk.png site/img/icone.png
npx http-server site -c-1
```

E abrir `http://127.0.0.1:8080/wiki/`.

## Atualizar os prints de terceiros

1. Gerar os prints com a sessão real e os dados trocados no DOM, e **revisar cada um**: o
   repositório é público, e um nome real que escapar fica publicado.
2. Juntar numa pasta, no mesmo formato de `site/wiki/img` (`<macro>/<nome>.webp` e
   `<macro>/<nome>-claro.webp`), **com todos os prints de terceiros**, não só os novos: o
   commit substitui a branch inteira. Para partir do que já está publicado, extrair antes
   com `git archive origin/wiki-img`.
3. Sobrescrever a branch:

   ```bash
   git worktree add --detach ../wiki-img
   cd ../wiki-img
   git checkout --orphan wiki-img-nova
   git rm -rf .
   # copiar a pasta do passo 2 para cá
   git add .
   git commit -m "docs(wiki): prints de terceiros"
   git push --force origin wiki-img-nova:wiki-img
   cd -
   git worktree remove --force ../wiki-img
   ```

4. Republicar o site (Actions › Site › Run workflow), para a wiki pegar os prints novos.

## Ao publicar uma versão nova

O workflow `Site` faz a captura inteira no Actions, em 4 partes paralelas (os roteiros se
alternam entre elas na ordem alfabética; roteiro novo entra sozinho), e para a publicação
se um roteiro quebrar ou o `verificar-links.mjs` achar link, âncora ou print faltando,
inclusive os links `../` para a página inicial. Ele roda em dois momentos:

- **No pull request para a `main`:** captura, monta o site e confere os links, sem publicar.
  É aqui que se descobre roteiro ou link quebrado, antes do merge.
- **No push na `main`:** o mesmo, e depois o job `implantar` publica. Se só o deploy falhar,
  "Re-run failed jobs" refaz só o deploy, sem capturar de novo.

Os dois só rodam quando muda `site/`, `public/`, `desktop/` ou o capturador; teste, script de
empacotamento e instalador não disparam a captura.

O que fica para fazer à mão, antes do PR da versão:

- **Mudou um botão, um rótulo ou um fluxo?** Ajustar o roteiro da página
  (`roteiros/<macro>.mjs`) e o texto da seção, e capturar **só essa página** para conferir:
  `node capturar.mjs <macro>`. A captura inteira na máquina não é mais necessária: o PR faz.
- **Funcionalidade nova?** Nova seção na página da macro (ou página nova, com `pronta: true`
  no `wiki.js`), com roteiro, configurações e dependências.
- **Mudou uma tela de terceiros** (SankhyaOm, Experience, WhatsApp, Google)? Atualizar a
  `wiki-img` (seção acima).
- Abrir o PR e esperar o `Site` e o `CI` verdes. Os prints gerados ficam nos artefatos
  `prints-da-wiki-<parte>` da execução, para conferir sem publicar.
