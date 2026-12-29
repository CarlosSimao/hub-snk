# Funcionalidades em detalhe

O que cada recurso do HUB SNK faz, com as regras que valem por baixo: qual
programa é chamado em cada sistema, que formato de arquivo é aceito, o que
dispara cada cor. O [README](../README.md) traz o resumo; aqui está o detalhe.

## Selos de situação

Todo selo de estado do painel é ponto + texto (`.selo-situacao`), e só cinco estados têm cor:
verde = ok, âmbar = atenção, vermelho = erro, azul = em andamento ou informativo, cinza =
neutro (desconhecido, verificando, inativo). Contagens, tipos e categorias (como os status
de OS fora de Concluído e Gerado) não usam verde, âmbar nem vermelho; a exceção é o selo
**Produção** de uma base, vermelho por ser risco.

- **Textos:** conexão diz _Conectado_, _Desconectado_, _Aguardando autorização_ ou _Sessão
  vencida_ (o selo do Sankhya mantém _Conectado até…_, _Pede código_ e _Vencida_); serviço
  diz _Operacional_, _Parado_, _Não responde_ ou _Não foi possível verificar_; carga diz
  _Verificando…_; ação em curso vai no gerúndio (_Salvando…_, _Iniciando…_).
- **Atualidade:** o selo de base e banco guarda a hora da conferência (no `title`). Passados
  dois intervalos da execução automática (5 minutos com ela desligada) sem conferência
  nova, mostra _desatualizado desde HH:MM_. Conferência que falha não apaga o estado: o selo
  diz _Não foi possível verificar_, com **Tentar de novo**, e o último estado e o histórico
  de uptime continuam.
- **Botões:** a ação em curso marca o botão como ocupado (`aria-busy` e `aria-disabled`,
  sem `disabled`, que tiraria o foco do teclado), troca o texto pelo gerúndio e barra o
  segundo clique (`comBotaoOcupado`, em `public/js/situacao.js`). Iniciar, Parar e
  Reiniciar de base e banco locais ficam ocupados mesmo com o redesenho do tique, e o selo
  diz _Iniciando…_ até o processo subir (ou parar); daí em diante mostra o estado real,
  _Não responde_ inclusive. A espera vai até 10 minutos, o fim sai num aviso e **Parar**
  continua livre durante Iniciar e Reiniciar, cancelando a espera. Botão bloqueado pelo
  estado leva o motivo no `title`; sem nenhuma conferência bem-sucedida, nada é bloqueado.
- **Avisos:** o de sucesso some em 4 s, na região `aria-live=polite`; o de erro fica 10 s,
  na região `role=alert`, e não some com o mouse ou o foco em cima. Os dois têm botão de
  fechar. Erro de modal aberto fica só no formulário (`role=alert`, campo marcado com
  `aria-invalid` e com o foco), sem repetir no aviso.
- **Movimento:** com as animações do Windows desligadas, nada pisca: o indicador do Git ganha
  um anel, o W fica sublinhado ao iniciar e o sino fica aceso.

## Cadastro de clientes

Cada cliente reúne **bases** (a URL do ERP, com usuário, senha e o banco de dados
vinculado), **diretórios** (pastas na máquina, com ou sem Git), **links** avulsos, **projetos** (com anotações e
links próprios), **contatos**, as **anotações** e os **nomes completos** — as
razões sociais dele no Sankhya, que casam o cliente com a agenda e as OS.

Nomes de cliente não se repetem. Nas bases, a mesma URL pode aparecer várias
vezes desde que o usuário mude — assim dá para cadastrar um acesso de
administração e outro de consulta na mesma base. Diretório repetido no mesmo
cliente é recusado; a URL do repositório também, mas só quando está preenchida. Todas as comparações ignoram maiúsculas e espaços nas
pontas.

Cada base tem no máximo um banco de dados. A senha não é aparada: espaço nas
pontas pode fazer parte dela.

No cadastro de uma base nova, digitar uma URL com `teste` (em qualquer caixa)
já troca o tipo para Teste. Apagar a palavra não volta o tipo, e na edição de
uma base existente o tipo nunca muda sozinho.

## Banco da base buscado no Vault

No formulário do banco de uma base, **Buscar no Vault** lê a credencial do banco no
Vault da Sankhya (`vault-external.sankhyacloud.com.br`) e preenche os campos. Nada é
gravado nessa hora: a pessoa confere e clica em **Salvar**, e a credencial fica no
cadastro como qualquer outra.

- **Login.** Sem sessão do Vault, o aplicativo abre uma janela com a tela de login do
  próprio Vault, e a pessoa entra com o Google ali (senha e 2FA ficam com ela). Quando a
  tela do Vault guarda o token, o aplicativo o lê e confere no Vault. Em qualquer desfecho
  (login, janela fechada ou prazo de 5 minutos esgotado), a janela e o pop-up do Google
  fecham e o storage da janela é apagado. A janela só navega no Vault e no login do
  Google, e o pop-up só abre nesses dois. A partição é só em memória: nem o token nem o
  `localStorage` do Vault vão para o disco.
- **Token.** Fica só na memória do aplicativo desktop enquanto ele está aberto: nunca em
  disco, log, backup, exportação ou URL. Fechar o HUB SNK pede o login de novo. Token
  recusado pelo Vault (vencido ou revogado) é esquecido, e o próximo **Buscar no Vault**
  abre o login.
- **Pastas.** Cada pessoa tem um secrets engine KV v2 próprio, com uma pasta por cliente e,
  dentro dela, `prd` e `tst`. A lista junta as pastas de todos os KV v2 que o token
  enxerga. Já vem escolhida a mais parecida com o nome do cliente no HUB SNK, comparando
  sem acento, espaço, pontuação nem maiúsculas: a igual, senão uma contida na outra (com 4
  letras ou mais), senão a mais semelhante; nada parecido fica sem escolha.
- **Ambiente.** Base de produção lê `prd`; de teste, `tst`; outro tipo, a pessoa escolhe.
- **Campos.** `hostname`, `port`, `servicename`, `username` e `password` viram host,
  porta, service name, usuário e senha, com SGBD Oracle por service name (o Vault não diz o
  SGBD). Segredo inexistente ou sem algum desses campos mostra o erro no formulário e não
  preenche nada.
- **Quem vê o botão.** Só no aplicativo desktop (o login e as chamadas ao Vault são dele,
  sem CORS) e nunca com **Terceiro** marcado em Acessos, a mesma regra da Agenda e das OS.

## Onde os links abrem

Na aba **Geral** das configurações, o campo **Abrir os links em** diz onde abre
todo link clicável do cadastro — bases, repositórios, links gerais e links de
projeto — quando é clicado no aplicativo desktop. É uma escolha só
(`destinoDosLinks`), e o padrão é o navegador do HUB SNK:

| Escolha                           | Bases                                                                   | Repositórios, links gerais e links de projeto   |
| --------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------- |
| **Navegador do HUB SNK** (padrão) | Guia do aplicativo, isolada das outras, com usuário e senha preenchidos | Guia do aplicativo, isolada, sem preenchimento  |
| **Navegador padrão**              | Navegador do sistema, sem preenchimento                                 | Navegador do sistema, com a sessão e o SSO dele |

Quem aplica a escolha é o aplicativo, na hora do clique, relendo o cadastro e a
configuração — mudar a opção vale no próximo clique, sem reiniciar. As regras:

- **A URL exata de um link vale mais que a origem de uma base.** Um link geral que
  aponta para uma tela da base abre como link, sem o preenchimento do login.
- Link aberto no HUB SNK com a mesma origem de uma guia já aberta (a da base, por
  exemplo) navega aquela guia até o endereço do link.
- **Dois usuários na mesma base** abrem em guias separadas, cada uma com os próprios cookies e
  o login do usuário clicado, e o nome da guia leva o usuário (`Alfa · teste · ana`). Clicar de
  novo no mesmo acesso foca a guia dele. A guia aberta antes de o segundo usuário ser cadastrado
  continua com o nome que tinha. Com um usuário só, nada muda. Aqui o acesso clicado vale mais
  que um link de mesma URL.
- **Trocar o usuário de um acesso** no cadastro abre, no próximo clique, outra guia com sessão
  limpa. A guia do usuário antigo, se estiver aberta, continua como está. Trocar só a senha
  mantém a guia e a sessão.
- Com mais de uma guia da mesma origem, o link abre na última que você viu, na sessão dela. Com
  todas fechadas, abre uma guia na sessão do último acesso visto. O pop-up fica sempre na sessão
  da guia que o abriu.
- O monitor de log de uma base abre sempre na guia dela.
- Endereço da própria máquina (`localhost`) abre numa guia do aplicativo, e
  qualquer link que não esteja no cadastro abre no navegador do sistema. Se a
  porta é a de uma base da aba Local, a guia leva o nome dela e o login gravado
  nela é preenchido.
- Só `http` e `https` abrem no navegador do sistema; outro esquema (`file:`,
  `mailto:`) é recusado e fica registrado no log.

**Senha recusada na guia da base.** Quando o Sankhya responde que o usuário ou a senha está
errado, o HUB SNK para de enviar aquela senha, mesmo fechando e reabrindo a guia, para não
bloquear o usuário, e mostra o aviso do Windows _Senha recusada_. O login à mão continua
possível na guia. O preenchimento volta quando o usuário ou a senha muda no cadastro. A recusa
fica só em memória, sem o texto da senha, e some ao fechar o aplicativo. Só a mensagem de
recusa conta: erro de rede, servidor fora e sessão expirada não suspendem nada.

Com o painel aberto num navegador comum (só em desenvolvimento, com
`HUB_SEM_TOKEN=1`), a escolha não se aplica: os links abrem nesse navegador.

## Guia avulsa

No aplicativo desktop, o botão **+** no fim da fileira de guias abre uma guia de
navegação livre, já no Google e com o cursor na barra de endereço. `Ctrl+T` — ou
_Guias_ › _Nova guia_ — também abre, mas sem levar o cursor para a barra. A barra só aparece com uma guia avulsa na tela, numa linha
abaixo das guias, e mostra o endereço da página. Nela, `Enter` abre:

- o endereço como está, quando começa com `http://` ou `https://`;
- `https://` + o texto, quando ele parece um domínio (`github.com`,
  `localhost:8080/mge`, `192.168.0.1:8080`);
- uma busca no Google com o texto, no resto dos casos.

Outro esquema (`file:`) é recusado, e a barra volta a mostrar o endereço da guia;
`Esc` desfaz o que foi digitado. As setas ao lado da barra, ou `Alt+←` e `Alt+→`,
voltam e avançam — só na guia avulsa: no SankhyaOm e no Experience, voltar
derrubaria a tela aberta.

O título da guia é o da página, e o `×` a fecha. Pop-up aberto pela página vira
outra guia avulsa; a página perde o `window.opener`, então um login que conversa
com a janela de origem por ele pode não concluir. Todas as guias avulsas dividem
uma partição própria e persistente: o login num site vale em todas e continua
depois de reiniciar o aplicativo, mas nunca enxerga o cookie do SankhyaOm nem o
token do Experience. As guias avulsas em si não voltam ao reabrir o aplicativo.

## Fechar e alternar guias pelo teclado

`Ctrl+W` — ou _Guias_ › _Fechar guia_ — fecha a guia que está na tela pela mesma rotina do
`×`; no Painel, no SankhyaOm e no Experience, que não fecham, não faz nada. `Ctrl+Tab` e
`Ctrl+Shift+Tab` vão para a próxima guia e para a anterior, na ordem da barra, dando a volta
nas pontas e pulando as escondidas. Valem com o foco dentro da página. Com um painel de
comunicação aberto, o `Ctrl+W` fecha o painel, e não a guia atrás dele. Em pop-ups e na
janela do Meet, os três não fazem nada. No Mac são `Cmd+W`, `Ctrl+Tab` e `Ctrl+Shift+Tab`.

## Baixar o Web Connection

Quando o **W** do topo é clicado e o HUB SNK não encontra o executável do Web Connection, o
aviso traz o link **Baixar na Central de Downloads da Sankhya**
(<https://downloads.sankhya.com.br/>), que abre no navegador padrão; ele volta a aparecer se o
seletor de arquivo for cancelado. No site, o instalador fica em _Navegadores_ › _Web
Connection_, que pede o login da Sankhya. O HUB SNK não baixa nem instala nada.

## Permissões das guias

Nas guias do aplicativo (Painel, SankhyaOm, Experience, bases, links e avulsas), a página
só recebe acesso à rede local — é por ele que a tela do Sankhya fala com o Web Connection em
`localhost:9096` —, à área de transferência e à tela cheia. Todo o resto é negado sem
perguntar: câmera, microfone, localização, notificação do site, captura de tela e USB. Link que
abre outro programa só passa quando é `mailto:` ou `tel:`; qualquer outro protocolo é negado.
Cada pedido negado vai para o log como `guia-permissao-negada`, com a permissão e o endereço da
página, sem a query; no link de outro programa vai só o protocolo, sem o endereço. A lista é
`PERMISSOES_DAS_GUIAS`, em `desktop/src/interface/permissoesDasGuias.ts`.

A guia de um link do Google divide a partição com os painéis de comunicação e segue a regra
deles, que também libera notificação, câmera, microfone e apresentação de tela.

## Recarregar sem cache

`Ctrl+F5` ou `Ctrl+Shift+R` — ou _Hub_ › _Recarregar sem cache_ — recarrega a guia
ativa buscando tudo de novo no servidor, como o `Ctrl+F5` do Chrome. O mesmo vale
para `Shift`+clique no botão de recarregar e, para qualquer guia sem precisar
trazê-la para a frente, para o clique direito nela › _Recarregar sem cache_.

O cache em disco não é apagado: ele é da partição, e não da guia — Painel,
SankhyaOm e Experience dividem a mesma, e apagá-lo valeria para as três.

## Limpar sessão e recarregar

Clique direito na guia de uma base, de um link ou de um endereço local › _Limpar sessão e
recarregar_: apaga os cookies, o armazenamento e o cache só da sessão daquela guia e volta ao
endereço em que ela foi aberta. As outras bases e o outro usuário da mesma base não mudam. O
item não aparece nas guias que dividem a sessão com outras: Painel, SankhyaOm, Experience, as
avulsas e as de link do Google. Se a limpeza falhar, uma janela mostra o erro, e a guia fica
como está.

Depois da limpeza, o login da base é preenchido com o usuário e a senha que estão no cadastro
nessa hora, e a guia passa a ser desse usuário. Se a base saiu do cadastro, mudou de endereço ou
o cadastro não pôde ser lido, nada é preenchido. O preenchimento também só acontece quando a
última senha enviada entrou. Senha recusada continua suspensa, e a que ficou sem confirmação (a tela não disse se
entrou) também não é reenviada por aqui: entre à mão ou reabra a guia.

## Estado das guias no aplicativo desktop

A barra de guias segue o padrão dos [selos de situação](#selos-de-situação), com forma além
da cor:

- **Carregando:** anel girando ao lado do nome, enquanto a página carrega de verdade
  (`did-start-loading` até `did-stop-loading`). O botão Recarregar gira junto, só enquanto a
  guia na tela carrega.
- **Não carregou:** `!` vermelho. A guia mostra a página do shell com o motivo em português
  (endereço não encontrado — VPN fora —, conexão recusada, tempo esgotado, sem internet,
  certificado inválido) e **Tentar de novo**, que volta ao endereço que falhou; Recarregar
  faz o mesmo. O retorno de um login (`code`, `state`, `token`, `id_token`,
  `access_token`… na query ou no fragmento) não se repete: volta à URL inicial da guia, ou à
  origem e caminho sem a query, e a query nunca vai para a página de falha nem para a barra de
  endereço. A página de falha sai do histórico: **Voltar** leva à última página que abriu. A navegação cancelada (`ERR_ABORTED`, comum no login) não conta. O processo da
  página que cai (`render-process-gone`) mostra **A página parou de responder**. Vale para
  as guias fixas, as de base e de link, as avulsas, os painéis de comunicação e a janela do
  Meet.
- **Pede login:** ponto âmbar no SankhyaOm ou no Experience parado na tela de login com o
  pedido ao usuário em aberto ([Login no SankhyaOm e no Experience](#login-no-sankhyaom-e-no-experience)).
  Só lê o estado que o shell já guarda: nenhuma chamada nova ao servidor de login.

Pelo teclado, as guias são uma lista de guias (`role=tab`, `aria-selected`): `Tab` chega à
ativa, as setas, `Home` e `End` andam, `Enter` abre e `Delete` fecha a que tem `×`. O menu
☰ aberto pelo teclado já foca o primeiro item, anda pelas setas e marca Inspetor e Flash como
`menuitemcheckbox` com `aria-checked`. A barra, o menu, a lista de downloads, a barra de
busca e a página de falha seguem o tema claro ou escuro do Painel (contraste AA: texto
`>= 4,5:1`, ícones e pontos `>= 3:1`; contas em `desktop/telas/tema.css`), e nada gira,
pisca ou pulsa com as animações do sistema desligadas.

**Downloads:** o download que falha deixa um ponto vermelho no botão até a lista ser aberta
e um aviso de canto com o nome do arquivo. Na lista, a linha diz até onde ele chegou e
oferece **Tentar de novo**, que baixa o mesmo endereço pela mesma sessão — só para o que veio
de um GET http(s): download de `blob:`, `data:` ou de um formulário (POST) fica sem o botão,
e o aviso diz para baixar de novo pela página de origem.

**Atualização:** _Ajuda_ mostra _Verificando atualizações…_, _Baixando a versão X: N%_ e,
na falha, _A atualização falhou_ com o motivo e **Tentar atualizar de novo**. A versão já
baixada continua com **Reiniciar para atualizar para a versão X**.

## Anotações do cliente

O último bloco do detalhe do cliente é uma caixa de texto livre — contatos,
particularidades, combinados, o que for. São até 5000 caracteres, com quebra de
linha preservada.

Não há botão de salvar: a gravação acontece ao sair do campo, e um aviso
confirma. Só os espaços das pontas são aparados. Se a gravação falhar, o texto
digitado continua no campo e o aviso explica o motivo — nada se perde.

O detalhe é redesenhado sozinho enquanto a tela está aberta (atualização
automática da situação Git, por exemplo); o texto em digitação e a posição do
cursor sobrevivem a esses redesenhos.

## Importação de favoritos do navegador

O botão **Importar** (no pé da lista de clientes) abre um assistente que transforma favoritos do navegador em bases de clientes: escolher
a origem, selecionar o arquivo de favoritos, marcar os favoritos desejados na
árvore e conferir nome, URL, tipo, usuário e senha antes de concluir.

O assistente **não pergunta qual é o navegador**: o formato do arquivo é
reconhecido pelo próprio conteúdo. O arquivo é lido no próprio navegador; nada
dele chega ao servidor além das bases confirmadas na última etapa.

### Navegadores suportados

| Navegador       | Arquivo aceito                                                          | Onde obter                                                                                                             |
| --------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Google Chrome   | `Bookmarks` / `AccountBookmarks` (JSON, sem extensão) ou HTML exportado | `%LOCALAPPDATA%\Google\Chrome\User Data\Default\` ou **Favoritos > Gerenciador de favoritos > ⋮ > Exportar favoritos** |
| Microsoft Edge  | `Bookmarks` (JSON, sem extensão) ou HTML exportado                      | `%LOCALAPPDATA%\Microsoft\Edge\User Data\Default\` ou **Favoritos > ⋯ > Exportar favoritos**                           |
| Opera           | `Bookmarks` (JSON, sem extensão) ou HTML exportado                      | `%APPDATA%\Opera Software\Opera Stable\Default\` ou **Favoritos > Exportar favoritos**                                 |
| Mozilla Firefox | HTML exportado ou backup `.json`                                        | **Favoritos > Gerenciar favoritos > Importar e fazer backup > Exportar favoritos para HTML**                           |
| Safari          | HTML exportado                                                          | **Arquivo > Exportar > Favoritos**                                                                                     |

O arquivo de qualquer outro navegador é recusado com aviso na própria tela.

- O backup padrão do Firefox (`bookmarks-*.jsonlz4`) é compactado e **não** é
  aceito — o assistente avisa e indica a exportação em HTML.
- O Safari não guarda os favoritos em formato aberto (`Bookmarks.plist` é
  binário e só existe no macOS); o caminho é sempre a exportação em HTML.
- Favoritos que não sejam `http` ou `https` (`javascript:`, `place:`, `chrome://`)
  aparecem na árvore desmarcáveis: o HUB SNK só abre endereços navegáveis.

### Tipo da base deduzido do nome

Quando o nome do favorito carrega o ambiente, o tipo já vem preenchido e o
marcador sai do nome do cliente — `COCA - PROD` vira o cliente `COCA` com a base
de Produção. O marcador é aceito no começo ou no fim, entre `()`, `[]` ou `{}`
ou solto, separado por espaço, `-`, `–`, `|`, `/`, `:` ou `_`, com ou sem
acento e em qualquer caixa:

| Tipo     | Marcadores reconhecidos                                                                                                   |
| -------- | ------------------------------------------------------------------------------------------------------------------------- |
| Produção | `p`, `pd`, `pro`, `prd`, `prod`, `producao`, `produção`, `produtivo`, `production`                                        |
| Teste    | `t`, `ts`, `tes`, `tst`, `test`, `teste`, `testes`, `hom`, `hmg`, `hml`, `homol`, `homolog`, `homologacao`, `homologação` |

Exemplos que caem todos em `COCA`: `COCA - PROD`, `PROD - COCA`, `P - COCA`,
`COCA (P)`, `(P) COCA`, `COCA [T]`, `PRODUÇÃO - COCA`, `COCA/TESTE`,
`COCA_PROD`.

Nada é retirado quando sobraria um nome vazio (`PROD` sozinho continua `PROD`)
ou quando o marcador é parte de uma palavra (`COCA - PRODUTOS` fica intacto).
Sem marcador, o tipo fica em branco e você escolhe na última etapa.

Homologação é tratada como Teste: o HUB SNK só tem os tipos Produção, Teste e
Outro.

## Exportar e importar cadastros

O botão **Exportar**, ao lado do **Importar** no pé da lista de clientes, gera um
`.txt` com os cadastros escolhidos. São duas etapas: marcar os clientes (com
marcar e desmarcar todos) e, depois, escolher o que sai de cada um.

**Nome do cliente, URL e tipo de cada base sempre saem.** As duas colunas da
segunda etapa acrescentam o resto, e cada uma tem o seu marcar/desmarcar todos:

| Coluna          | O que acrescenta ao arquivo                              |
| --------------- | -------------------------------------------------------- |
| **Credenciais** | usuário e senha de cada base                             |
| **Banco**       | host, porta, serviço, usuário e senha do banco vinculado |

A coluna fica bloqueada no cliente que não tem o que exportar nela — nenhuma base
com credencial anotada, nenhuma base com banco. Cliente sem base nenhuma entra no
arquivo só com o nome, o suficiente para recriar o cadastro do outro lado. O
resultado pode ser baixado ou copiado.

O formato é o mesmo do botão **Compartilhar** do cliente: blocos legíveis
separados por uma linha de traços. Por isso a importação lê os dois arquivos —
o de vários clientes e o de um só — pela mesma opção do assistente.

### Importar de volta

No assistente de importação, a opção **Importar cadastros de arquivo do HUB SNK**
aceita o arquivo arrastado ou escolhido no explorador. A leitura acontece no
próprio navegador; só o que você confirma na última etapa chega ao servidor.

A etapa de conferência separa o que entra do que precisa de decisão:

- **Entra direto** — cliente que ainda não existe e base cuja URL ninguém tem.
- **Já cadastrada** — base cuja URL já existe no cliente. Cada uma aparece com o
  cadastro atual e o importado lado a lado, e você escolhe qual fica. Havendo mais
  de uma, os botões **Manter todos os atuais** e **Substituir todos** decidem em
  bloco.

Toda decisão nasce em **manter o atual**: concluir sem mexer em nada nunca
sobrescreve cadastro. A senha aparece mascarada nas duas colunas — para decidir
basta saber que ela mudou, e a marca **diferente** aponta cada campo que muda.

**A substituição troca só o que o arquivo trouxe.** Arquivo exportado sem
"Credenciais" preserva o usuário e a senha já gravados; sem "Banco", preserva o
banco vinculado. Não exportar um campo não é o mesmo que apagá-lo — por isso
substituir um arquivo enxuto só atualiza a URL e o tipo.

O cliente é reconhecido pelo nome, tolerando caixa, acento e separador — o mesmo
critério da importação de favoritos, então `NecoTruck` e `Neco Truck` são o mesmo
cadastro. Dentro do cliente, é a URL que identifica a base.

O que o leitor não conseguiu aproveitar aparece na própria etapa, em vez de sumir:
bloco sem `Cliente:`, base sem URL ou com URL que não é `http`/`https`, banco de
dados incompleto e URL repetida no mesmo cliente (vale a primeira). O resto do
arquivo entra normalmente.

## Os botões do diretório

Cada diretório cadastrado ganha cinco botões na própria linha: **Arquivos** abre a pasta no gerenciador de arquivos, **Shell** abre o
terminal já posicionado nela, **Abrir IDE** (`{ }`) abre a pasta como projeto
na IDE configurada em _Configurações_, a **estrela** abre o assistente de IA
num terminal novo na pasta e a **tomada** edita o `.sankhya-mcp.env`. Com a caixa
**Git** de _Configurações_ › _Acessos_ desmarcada, sobra só **Arquivos**, ao lado de
editar e excluir.

O botão **Abrir IDE** chama o executável cadastrado no campo **Executável da
IDE** (_Configurações_ › _Geral_), passando a pasta do repositório como
argumento de linha de comando — funciona com qualquer IDE que aceite esse
contrato (IntelliJ IDEA, VS Code, WebStorm, Rider e outras). Sem executável
cadastrado, o botão responde com aviso pedindo para configurar.

A **estrela** abre uma janela nova do terminal na pasta, já rodando o
assistente escolhido em _Configurações_ › _IA_ › **Assistente do botão do
repositório** (Claude Code, Codex, OpenCode, Gemini CLI ou Cursor Agent, com o
modelo, o raciocínio e as opções escolhidos, como `--dangerously-skip-permissions`; no automático, o primeiro instalado). Essa
escolha é separada da do kanban. Ao sair do assistente, o terminal continua
aberto na pasta. Assistente não instalado responde com aviso que leva à aba IA.

### Que programa é chamado

| Botão                            | Programa                                                                                                           |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| **Arquivos**                     | `explorer.exe`                                                                                                     |
| **Shell**                        | Windows Terminal quando existe; o shell é `pwsh.exe`, `powershell.exe` ou `cmd.exe`, o primeiro encontrado no PATH |
| **Abrir IDE**                    | o executável cadastrado; `.cmd`/`.bat` são executados via `cmd.exe /c`                                             |
| **Seletor de arquivo** (atalhos) | `OpenFileDialog` do Windows Forms, via `powershell.exe -STA`                                                       |

O programa não é dado como aberto só por ter nascido: o HUB SNK espera um
instante e, se ele morreu com erro nesse intervalo, tenta o próximo candidato da
lista e só então avisa a tela. Quando nada abre, o aviso aparece na tela.

### Arquivo `.sankhya-mcp.env`

O botão de tomada grava este arquivo na raiz da pasta local do repositório.
**Esses dados não vão para o cadastro do HUB SNK** — vivem só nesse arquivo:

```
SANKHYA_DB_HOST=192.168.0.10
SANKHYA_DB_PORT=1521
SANKHYA_DB_SERVICE_NAME=ORCL
SANKHYA_DB_USER=system
SANKHYA_DB_PASSWORD=...
```

Uma linha por variável, sem aspas e sem quebra de linha no fim do arquivo. A
senha pode conter `=`: na leitura, só o primeiro sinal separa chave de valor.
Variáveis que já estivessem no arquivo e não sejam essas cinco são preservadas
no fim.

Ao abrir o formulário, o arquivo existente é carregado; se não existir, o
formulário abre em branco e o arquivo é criado ao salvar. O botão **Importar**,
dentro do formulário, copia host, porta, service name, usuário e senha de uma
base do mesmo cliente que tenha banco vinculado — só preenche os campos, nada é
gravado antes de você clicar em Salvar.

A cor do botão mostra a situação sem abrir o formulário: **verde** quando o
arquivo existe com as cinco variáveis preenchidas, **neutro** quando não existe
ou está incompleto — o `title` do botão distingue os dois casos.

> O arquivo guarda a senha do banco e fica **dentro** do repositório. Confira se
> ele está no `.gitignore` do projeto — o diagnóstico marca em vermelho o
> repositório em que ele estiver sendo rastreado pelo Git.

## Busca rápida

`Ctrl+K`, ou a lupa no topo do painel, abre uma caixa única que procura em tudo o
que está cadastrado: clientes, bases, repositórios, links gerais e de projeto,
projetos, contatos, atalhos e bases locais. No aplicativo desktop o `Ctrl+K` vale
em qualquer guia — ele traz o Painel para a frente —, e o **atalho global
`Ctrl+Shift+Espaço`** faz o mesmo com qualquer outro programa em foco, inclusive
com o HUB SNK escondido na bandeja. Se outro programa já usa essa combinação, o
Windows não a entrega ao HUB SNK, e o `Ctrl+K` continua funcionando.

Para devolver a combinação ao outro programa, desmarque **Atalho global** no menu
do ícone da bandeja: o HUB SNK a libera na hora, e a escolha vale para as próximas
aberturas. Quando o atalho está marcado mas o Windows não o entregou, o item
mostra _em uso por outro programa_; desmarcar e marcar de novo tenta outra vez,
para quando o outro programa já tiver sido fechado. Só o atalho global desliga —
os de dentro do aplicativo, como o `Ctrl+K`, valem apenas com a janela do HUB SNK
em foco e não disputam tecla com ninguém.

No Ubuntu, a sessão Wayland só entrega tecla global pelo portal de atalhos do
sistema, que o GNOME tem a partir da versão 48 (Ubuntu 26.04) e o KDE já tem. No
Ubuntu 24.04 o item mostra _o sistema não liberou a tecla_. Nesse caso, cadastre o
atalho no próprio sistema: _Configurações_ › _Teclado_ › _Atalhos de teclado_ ›
_Atalhos personalizados_, com o comando `hub-snk-desktop --busca-rapida` e a
combinação que preferir. Com o HUB SNK aberto, o comando traz a janela e abre a
busca rápida.

A busca ignora acento e maiúsculas, e cada palavra digitada precisa aparecer no
item — `alfa teste` acha a base de teste do cliente Alfa. Além do nome, ela
procura na URL e no usuário da base, no caminho e na URL do repositório, e no
cargo, telefone e e-mail do contato. Vem primeiro o que começa com o que foi
digitado, depois o que tem uma palavra começando assim, depois o resto; entre os
iguais, o que você abriu por último.

`↑` e `↓` escolhem a linha, `Esc` fecha. O `Enter` faz a ação principal do item:

| Item                   | `Enter`                                                                                      |
| ---------------------- | -------------------------------------------------------------------------------------------- |
| Cliente                | Seleciona o cliente no painel                                                                |
| Base                   | Abre a base como o clique no cadastro: na guia do HUB com o login preenchido ou no navegador |
| Repositório            | Abre na IDE configurada; sem IDE, abre a pasta; sem clone local, abre a URL do remoto        |
| Link e link de projeto | Abre como o clique no cadastro                                                               |
| Projeto                | Abre o cliente na aba Projetos, com o projeto expandido                                      |
| Contato                | Abre a aba Contatos do cliente dele; sem cliente, o menu Contatos já filtrado pelo nome      |
| Atalho                 | Inicia o programa                                                                            |
| Base local             | Abre o SankhyaOm da base (`localhost:<porta>/mge`)                                           |

`Ctrl+Enter` troca a ação pela abertura do cliente dono do item no painel, já na
aba dele — Bases para uma base, Git para um repositório. Na linha de um
repositório clonado ficam também os botões de pasta, terminal e IDE.

Aberta sem nada digitado, a busca mostra os itens abertos por ela por último. Esse
histórico fica no navegador do painel, e não no cadastro: não vai para a pasta de
dados nem para o backup. O que está oculto em **Configurações › Acessos** fica de
fora da busca, como fica de fora da tela.

## Buscar na página

No aplicativo desktop, `Ctrl+F` — ou _Hub_ › _Buscar na página_ — abre uma barra no
canto superior direito da guia ativa, como a do Chrome, em qualquer guia: Painel,
SankhyaOm, Experience e bases de cliente. A busca acontece enquanto você digita e
mostra a ocorrência atual e o total. `Enter` vai para a próxima, `Shift+Enter` para
a anterior e `Esc` fecha; fechar deixa selecionada a ocorrência em que parou, e
reabrir traz o último texto já destacado.

O texto dentro dos frames da página também é encontrado — é neles que ficam as
telas do Sankhya. O de uma tela Flash aberta pelo Ruffle, não: ali tudo é desenho,
e não texto da página. A busca é da guia em que foi aberta: trocar de guia fecha a
barra.

## Lista de atalhos de teclado

No aplicativo desktop, _Ajuda_ › _Atalhos_ — no menu do botão ao lado da guia
Painel — abre uma janela com todos os atalhos de teclado: os do menu do
aplicativo (recarregar, busca rápida, buscar na página, ferramentas de
desenvolvedor), o atalho global da busca e as teclas de dentro da busca rápida e
da barra do `Ctrl+F`. A parte do menu é lida dele na hora de abrir, então uma
tecla nova no menu já aparece na lista. `Esc` fecha a janela.

## Bandeja

No aplicativo desktop, fechar a janela a esconde na bandeja, perto do relógio, em
vez de encerrar o HUB SNK: o atalho global da busca e os avisos de mensagem nova
do WhatsApp, do Gmail e do Google Chat continuam valendo. Na primeira vez, um aviso
do Windows diz onde ele foi parar.

Clicar no ícone traz a janela de volta, e o botão direito abre o menu com **Abrir o
HUB SNK**, **Busca rápida**, a caixa **Atalho global**, a caixa **Iniciar HUB SNK
automaticamente** e **Sair**. Sair também fica em _Hub_ › _Sair_. Desligar o
computador ou sair da conta do Windows encerra o HUB SNK normalmente.

No Ubuntu o ícone fica na área de indicadores, no canto superior direito, e
qualquer clique nele abre o mesmo menu: o painel do GNOME não repassa o clique
direito ao aplicativo. **Iniciar HUB SNK automaticamente** grava o arquivo
`~/.config/autostart/br.dev.hubsnk.desktop.desktop`, que o GNOME e o KDE leem no
login; apagar o arquivo desliga.

**Iniciar HUB SNK automaticamente** abre o HUB SNK junto com o Windows, a cada
login, já escondido na bandeja: o backend, as sessões do Sankhya e o
atalho global ficam prontos sem janela na frente. Vem desligado. A escolha é
gravada no próprio Windows, na lista de programas que iniciam com ele — sem pedir
administrador —, e por isso também aparece em _Gerenciador de Tarefas_ ›
_Aplicativos de inicialização_; desligar por lá desmarca a caixa, e marcar de novo
na bandeja religa. Atualizar o HUB SNK mantém a escolha; desinstalar apaga a
entrada.

Se o backend fechar sem o shell ter pedido, a guia Painel mostra **O HUB SNK parou de
responder** com **Reiniciar o HUB** (sobe o backend de novo e recarrega o Painel), um aviso
do Windows sai uma vez e a dica do ícone da bandeja passa a _HUB SNK: parou de responder_
até o reinício. O encerramento pedido pelo shell — Sair, atualização, boot que não
respondeu — não mostra nada disso.

## Atalhos

O botão de raio, à direita do botão de tema, abre a lista dos atalhos
cadastrados; o clique em um deles inicia o programa na sua máquina. A lista fica
no ar até um clique fora dela — ou `Esc` — fechá-la. O cadastro fica em
**Configurações › Atalhos**, com _Nome_ e _Caminho do executável_.

Com mais de cinco atalhos cadastrados, a lista ganha um campo de busca no topo,
já com o foco quando ela abre: é só digitar. O filtro casa o nome **e** o
caminho — dois "IntelliJ" se distinguem pela pasta, que é do que a gente
lembra. O campo acompanha a rolagem, para não sumir numa lista longa, e o filtro
é esquecido ao fechar a lista, que reabre inteira. Até cinco atalhos não há
campo nenhum: a lista se lê de relance, e a busca só atrapalharia.

O botão de pasta ao lado do caminho abre o seletor de arquivos do sistema e
preenche o campo. O campo continua editável — dá para colar um caminho ou
ajustar o que veio do seletor.

Vale para `.exe`, `.lnk`, `.bat` e qualquer extensão associada: o programa é
iniciado sempre pelo `explorer.exe`, que resolve a extensão. A existência do
arquivo é checada na hora de executar, não no cadastro, então dá para cadastrar
o caminho de um programa ainda não instalado; sem o arquivo, o HUB SNK avisa na
tela.

## Lista de OS

As abas **OS** do menu principal e do cadastro do cliente listam as OS do mês da
mais recente para a mais antiga — pela data de conclusão e, no mesmo dia, pelo
horário de início. OS sem data de conclusão vai para o fim.

À esquerda, acima da lista, fica um agrupador por status da OS, com a
quantidade de OS do mês em cada um e uma cor própria: **Concluído** em verde,
**Gerado** em azul e os demais com as cores livres da paleta, em ordem
alfabética. O selo de status de cada OS usa a mesma cor. Clicar num agrupador
filtra a lista por ele; clicar de novo tira o filtro, e vários podem ficar
marcados ao mesmo tempo. A seleção continua ao trocar de mês, perdendo só o
status que não existir no mês novo.

À direita ficam o contador e o total de horas lançadas das OS **visíveis**: a
soma das **Horas** de cada uma, no formato `HHH:MM` (`20 OS neste mês · 134:00
horas lançadas.`). OS sem horas, ou com um valor fora do formato `HH:MM`, fica
fora da soma. As quantidades dos agrupadores contam sempre o mês inteiro.

## Login no SankhyaOm e no Experience

O SankhyaOm pede o código do app autenticador (Keycloak do Sankhya Pass, depois do Google), e o
Experience pede o código enviado por e-mail (Sankhya ID: e-mail, senha e "Confirme sua
identidade"). Todo login novo pede o código, e o HUB SNK nunca faz o segundo fator: preenche
o e-mail e a senha e deixa o código com você.

- **Sessões reaproveitadas.** A do SankhyaOm vale cerca de 24 horas depois do login no Sankhya
  Pass (reabrir o HUB SNK não pede o código); o token do Experience vale 72 horas e não é
  renovado sozinho.
- **Segundo plano nunca abre janela.** O alerta da agenda do dia, o laço do Experience e o
  login das guias ao abrir o aplicativo, quando o login precisa de você, guardam o pedido,
  avisam **uma vez** no sino (com aviso do Windows) e param, sem nenhuma tentativa até
  alguém entrar. Com a sessão já vencida, nem chamam o servidor de login. Os títulos:
  _SankhyaOm pede o código do app autenticador_, _SankhyaOm pede o login do Google_, _A
  sessão do SankhyaOm venceu_, _Experience pede o código enviado por e-mail_ e _A sessão do
  Experience venceu_, todos com o botão **Entrar**.
- **Ação sua abre a janela na hora.** Os cliques (abrir a aba Agenda, trocar o mês ou
  Atualizar, lançar OS ou ocorrência, abrir uma DS ou o anexo dela, escolher o gestor na
  cobrança) com a sessão caída abrem a janela de login; quando você termina, a ação continua
  sozinha (espera até 5 minutos). O que o painel consulta sozinho (os selos de OS da agenda,
  a agenda e as OS do cadastro do cliente, a aba OS e o Resumo) nunca abre janela: só mostra o
  erro, e o aviso do sino leva ao login.
- **Sem Sankhya ID salvo, nenhuma janela.** O pedido de login só gera, uma vez por sistema, o
  aviso _Configure o Sankhya ID_ no sino.
- **Selo da conexão.** Em Configurações › Sankhya, cada sistema mostra o estado real, o mesmo
  do sino, por escrito e em cor: _Conectado até DD/MM HH:MM_ (verde; o vencimento é o do
  token, no Experience, e o do Sankhya Pass, no SankhyaOm), _Pede código_ (amarelo, com o
  pedido de código ou do Google em aberto), _Vencida_ (vermelho) e _Desconectado_ (sem Sankhya
  ID ou sem sessão). Um cookie velho do SankhyaOm não conta mais como conectado. Ao lado, o
  botão **Entrar** (pedido, vencida ou desconectado com Sankhya ID salvo) ou **Renovar**
  (conectado e vencendo no expediente de hoje, a mesma regra do aviso do sino). O selo é
  refeito depois do login e quando chega um aviso de login no sino.
- **Janelas de login.** **Entrar — SankhyaOm** (a antiga "Entrar com Google"): o HUB SNK digita o
  e-mail no Sankhya Pass e escolhe a conta do Google; você faz o que o Google pedir e digita o
  código; ela fecha sozinha ao abrir o SankhyaOm. **Entrar — Experience**: o HUB SNK preenche
  e-mail e senha e para na tela do código; ela fecha sozinha quando o login conclui. Há uma
  janela por sistema: clicar de novo traz a já aberta para a frente. O botão **Conectar** do
  Experience (Configurações › Sankhya) salva o Sankhya ID e abre essa janela (o rótulo vira
  "Aguardando o código…"); **Entrar com Google** abre a do SankhyaOm.
- **Aviso antes de vencer.** No expediente (dia útil, 08:00 às 17:59, fora dos feriados
  nacionais), uma vez por dia por sistema, se a sessão vence antes das 18:00, o sino avisa
  _SankhyaOm vence às HH:MM — renovar agora?_ ou _Experience vence às HH:MM — renovar
  agora?_, com o botão **Renovar**, que abre a mesma janela. Para a sessão nova vir com prazo novo, o
  Renovar descarta antes a atual (os cookies do Sankhya Pass, no SankhyaOm; o token, no
  Experience): as guias caem no login até você terminar, e o aviso só sai do sino quando o
  vencimento novo é posterior ao antigo. Não vale para o **Terceiro**.
- **Proteção contra bloqueio.** A tela do código não conta como senha recusada: ela só
  aparece com a senha aceita. Duas tentativas seguidas com a senha recusada de verdade ainda
  suspendem o login automático do Experience (aviso _Login automático do Sankhya suspenso_ no
  sino); com a suspensão, a janela **Entrar — Experience** abre sem preencher a senha, e você
  a digita. A suspensão e o contador gravados por versões anteriores são limpos uma vez, na
  atualização.

## Notificações

O sino no topo do painel abre o **painel de notificações**, à direita, com a
contagem das não lidas. Cada notificação nova chega na hora (o servidor a empurra
pela conexão aberta com a tela), aumenta o contador do sino e toca um som curto; a
janela que aparece é o aviso do Windows, abaixo. Clicar numa notificação a marca
como lida; os botões do painel marcam todas ou limpam a lista (**Limpar** pede
confirmação). A não lida leva a marca **Nova**, a borda azul à esquerda e o título em
negrito, e não só a cor do cartão.

No lembrete, a notificação não diz "Lembrete": o **resumo** vem em destaque e, abaixo,
mais discretos, o texto e o cliente › projeto. O alerta da agenda e os avisos do
próprio HUB SNK continuam com a etiqueta de origem.

Com o painel no navegador comum, e não no aplicativo, o som pode ficar mudo até o
primeiro clique na página: é a política de autoplay do navegador. A guia Painel do
aplicativo já nasce liberada para tocar.

Enquanto houver notificação não lida, o sino pisca — como o botão do WhatsApp na
barra lateral — até o painel de notificações abrir; fechar o painel com não lidas
faz o sino voltar a piscar.

### Aviso do Windows

No aplicativo desktop, toda notificação nova — lembrete, agenda sem tarefa no
Experience, falha ao conferir a agenda e pedidos de login do Sankhya — aparece como aviso do Windows, no canto
inferior direito da tela, como as mensagens do WhatsApp, em qualquer guia e com a
janela em foco ou não. Com a janela minimizada, atrás de outra ou sem foco, o ícone
do HUB SNK também pisca na barra de tarefas até a janela ganhar foco. O aviso é
mudo, para não soar junto com o som do painel. Clicar nele traz a janela para a
frente, na guia Painel, com o painel de notificações aberto.

No painel aberto num navegador comum, sem o aplicativo, não há aviso do Windows:
a notificação chega só pelo contador, pelo sino piscando e pelo som.

### E-mail

Em **Configurações › SMTP** ficam o servidor de e-mail (host, porta, segurança,
usuário, senha, remetente e destinatário) e o botão **Enviar e-mail de teste**, que
usa o que está no formulário, antes de salvar. A aba só tem o SMTP porque ele serve
a tudo o que o HUB SNK enviar por e-mail, e não só às notificações. Sem host, as
notificações ficam só no painel. O e-mail que falha não impede a notificação: ela aparece no painel com
o motivo.

Todo e-mail que o HUB SNK envia, inclusive o de teste, termina com a linha "Este é um
e-mail automático enviado pela ferramenta HUB SNK" e o link da página do projeto —
quem está em cópia pode não conhecer a ferramenta. No texto puro, o envio
(`enviadorDeEmail.ts`) a acrescenta sozinho; o e-mail em HTML do lembrete a desenha
no próprio layout.

> A senha do SMTP fica em texto puro no `configuracao.json`, como as senhas das
> bases no `clientes.json`. Com a pasta de dados na nuvem, ela vai junto.

### Agenda do dia sem OS lançada

Ligado em **Configurações › Avisos**, o HUB SNK confere na periodicidade escolhida os
eventos da sua Agenda de Recursos de hoje
e, conforme as opções, dos **dias úteis anteriores** (0 a 10; 0 desliga) e do **próximo
dia útil**. A periodicidade conta da última verificação, gravada nesta máquina
(`alerta-da-agenda/estado.json`, ao lado da pasta de log): fechar e reabrir o HUB não
antecipa a verificação nem repete o aviso. Sem verificação anterior, ou passado o
intervalo, a primeira roda dois minutos depois de abrir. A verificação só acontece em dia
útil, das 08:00 às 17:59, fora dos feriados nacionais obrigatórios (01/01, Sexta-feira
Santa, 21/04, 01/05, 07/09, 12/10, 02/11, 15/11, 20/11 e 25/12, calculados no próprio HUB;
Carnaval e Corpus Christi, ponto facultativo, não contam). Fora disso ela fica para a
primeira hora dentro do horário, e nenhum aviso nem e-mail de cobrança sai. A cada
verificação:

1. traz o período de novo do SankhyaOm, pela guia já logada — sem conseguir, vale o
   que já estava no snapshot;
2. pega só os eventos do seu `CODUSU` que têm parceiro (folga e evento interno
   ficam de fora) e que não estão em **Não cobrar** (botão **Cobrança deste evento**, no
   card do evento na Agenda);
3. para cada evento, confere no Experience se o parceiro tem **tarefa aberta** ou **OS
   lançada** no dia.

Sem nenhuma das duas, sai uma notificação — e o e-mail, se marcado — **uma vez por
evento por dia de verificação**: o evento de segunda é cobrado na sexta (véspera), de
novo na segunda e, com dias anteriores ligados, a cada dia até sair da janela. Para o dia
que já passou, o título é **Tarefa não lançada no Experience**, com "há X dias" (dias
corridos) na mensagem e no assunto do e-mail. Com **Repetir o aviso**, sai a cada execução em vez de uma vez por dia.

**Dias úteis para envolver a gerência** (`diasParaGerencia`, de 0 a `diasUteisRetroativos`;
0 desliga): no dia útil de atraso X, o e-mail do alerta daquele evento **pausa** (X igual à
janela ainda vale). A notificação do HUB segue normal, termina em "E-mail pausado após X
dias úteis: decida a cobrança." e leva o botão **Decidir cobrança**; antes do dia X nada
muda. A decisão é por evento, no botão **Cobrança deste evento** do card ou no da
notificação: **Cobrar normalmente** e **Não cobrar** sempre; depois da pausa, também **Só no
HUB, sem e-mail**, **E-mail sem o gestor** (volta ao e-mail de antes) e **E-mail com o gestor
em cópia**.

O gestor em cópia é só o gestor direto do solicitante da primeira DS citada no evento (o
campo Gestor do contato). Antes de valer, o HUB mostra a confirmação com nome e e-mail do
gestor e do solicitante e o número da DS, e a decisão grava qual gestor foi confirmado: se o
gestor do solicitante mudar, o e-mail volta a ficar pausado e a notificação diz "O gestor de
<nome> mudou: confirme de novo.". Com **Repetir o aviso**, o gestor recebe no máximo um
e-mail por dia por evento, mesmo que o HUB seja fechado e reaberto. Sem DS, sem gestor nos contatos ou com gestor sem e-mail, a
opção fica desabilitada com o motivo. A janela não estende: o evento sai da cobrança no fim
dos dias úteis anteriores, qualquer que seja a decisão, e a cobrança manual pelo envelope
**Cobrar por e-mail** não é afetada.

Precisa do código de usuário do SankhyaOm (em **Configurações › Sankhya**) e das sessões do Sankhya
Om e do Experience ativas no aplicativo. O alerta roda em segundo plano e nunca abre janela de login: com a sessão caída, ele
para e o sino mostra o aviso de login, uma vez só
(veja [Login no SankhyaOm e no Experience](#login-no-sankhyaom-e-no-experience)); com o
backend rodando sem o aplicativo (`npm run dev`), a verificação só registra no log.

### Branch principal fora de sincronia

A cada 30 minutos, com a opção **Consultar o remoto e avisar quando a branch principal
ficar atrás** (**Configurações › Avisos**, ligada por padrão) ativa, o HUB SNK consulta o
remoto dos repositórios que estão na branch principal e relê a situação. Principal atrás,
atrás com alterações locais ou divergente gera uma notificação do próprio HUB SNK, sem
e-mail, com o cliente, o repositório e a branch. O aviso sai **uma vez por mudança**: a
chave inclui a pendência e os commits atrás e à frente, então só uma nova mudança de
estado avisa de novo. Desligada a opção, não há consulta de 30 minutos nem aviso; a
consulta ao recarregar o cliente continua.

### Dashboard HUB - Workbench implantado

A cada 4 horas sai **um** lembrete com a lista das bases marcadas com o dashboard HUB -
Workbench implantado: uma linha por base, com o cliente, o tipo e a URL. Sem nenhuma base
marcada, não sai nada. A marca é o campo `dashboardImplantado` da base no `clientes.json`,
que outra aplicação liga e desliga; o HUB SNK não tem tela para ela e preserva o campo ao
editar a base.

O HUB SNK confere a cada 5 minutos, mas a notificação de uma janela de 4 horas sai uma vez
só, mesmo que o aplicativo reinicie no meio dela. Sem e-mail.

## Lembretes

O botão **Lembretes**, na barra logo abaixo do título do painel de notificações
(sino), abre a janela **Lembretes**: a lista dos cadastrados, com **Novo lembrete**,
editar e excluir. Cada lembrete é um aviso com um **resumo**
obrigatório (até 120 caracteres, o destaque da notificação e o assunto do e-mail)
e um texto livre, opcionalmente ligados a um cliente e a um projeto dele. Cada um
pode mandar também e-mail e pode ser desligado sem ser apagado. Lembrete
cadastrado antes do resumo continua disparando, com o texto no lugar dele; editar
pede o resumo.

- **Uma vez**: data e hora. Dispara uma vez só; depois a lista mostra quando
  disparou.
- **Recorrente**: expressão cron de cinco campos — minuto, hora, dia do mês, mês
  e dia da semana (0 é domingo). O formulário tem modelos prontos (todo dia, dias
  úteis, toda segunda, dia 1º do mês…) e mostra as três próximas ocorrências
  enquanto a expressão é digitada.

Com o HUB SNK fechado na hora marcada, o lembrete dispara ao abrir, marcado como
atrasado. Do recorrente que perdeu várias ocorrências, só uma volta. Mudar a data,
a expressão ou o tipo rearma o lembrete; corrigir só o texto, não.

### E-mail do lembrete

O assunto é `[HUB SNK] Lembrete - <resumo>`. O corpo é em HTML, com a logo do HUB
SNK embutida no próprio e-mail (não depende de internet para aparecer), o resumo
como título, o texto, o cliente › projeto e o horário previsto — com aviso quando
disparou depois dele. Abaixo do cartão fica, discreto, o aviso de e-mail automático
(veja [E-mail](#e-mail)). Vai junto uma versão em texto puro, para o cliente de
e-mail que não mostra HTML.

O e-mail vai **para** o destinatário do SMTP, com os **contatos** do lembrete em
**cópia**. A seção de contatos só aparece com **Enviar também por e-mail**
marcado, e o botão **Adicionar contato** lista só contatos com e-mail — com
cliente escolhido no lembrete, só os sem cliente e os desse cliente. Trocar o
cliente tira da cópia quem é de outro cliente; contato excluído depois deixa de
receber, sem travar o lembrete.

> Com a mesma pasta de dados aberta em duas máquinas ao mesmo tempo, as duas
> disparam o lembrete — e mandam o e-mail — cada uma por si.

## Contatos

A aba **Contatos** do menu principal lista todos os contatos, com filtro por nome
e por cliente (inclusive **Sem cliente**). Cada contato tem nome (obrigatório),
cargo, telefone, e-mail e, opcionalmente, o cliente.

No cadastro do cliente, a aba **Contatos** mostra só os dele, sem filtro, e o
**Novo contato** dali já nasce vinculado ao cliente — o campo Cliente nem
aparece. Excluir um cliente não apaga os contatos dele: eles passam a sem cliente.

## Kanban dos projetos

Cada projeto da aba **Projetos** do cliente tem a seção **Kanban**, com um quadro só.
O **+** da seção cria o kanban, sem documento por padrão:

- **Sem documento, com o quadro vazio**: pede a pasta onde o arquivo de tarefas será
  criado. O quadro abre vazio.
- **Com o documento de escopo** (`.docx`, `.pdf`, `.md` ou `.txt`, até 20 MB): com
  **Gerar as tarefas com a IA** marcado, o assistente de **Configurações › IA** decompõe
  o escopo em tarefas no Backlog, com resumo e pontos a esclarecer com o cliente. A
  linha mostra "Analisando com a IA…" e se atualiza sozinha quando termina.

Com o kanban criado, o **+** some. O botão de enviar (seta para cima) da linha do
kanban insere o documento depois, ou o troca.

O kanban não tem nome próprio: leva o do projeto, e renomear o projeto o renomeia.

O quadro tem as colunas Backlog, A fazer, Em andamento, Em revisão e Concluído. As
tarefas mudam de coluna arrastando o cartão ou na janela da tarefa, que guarda
título, descrição, grupo, tipo, prioridade, estimativa, critérios de aceite, notas e a
**lista de verificação**: passos para marcar conforme a tarefa avança, com o texto
editável no lugar. O cartão mostra quantos itens estão marcados (`✓ 2/5`). O quadro se
atualiza sozinho quando um agente, o arquivo de tarefas ou a IA mudam alguma coisa,
sem recarregar o painel. **Analisar de novo** troca só as tarefas que continuam no
Backlog. **Ver documento** mostra o texto extraído e, no PDF, o original.

Excluir um projeto com kanban pergunta o que fazer com ele: excluir junto ou manter
no cliente. O mantido vai para **Kanbans sem projeto**, no fim da aba, com o nome do
projeto excluído, até ser vinculado a outro projeto em **Editar o kanban** — só
projeto que ainda não tem kanban.

**Editar o kanban** liga duas formas de agentes de IA trabalharem no quadro:

- **Pasta do arquivo de tarefas**: o HUB SNK cria nela a subpasta `Tarefas` com um
  JSON das tarefas, no nome do projeto. Qualquer agente que edite arquivo muda
  `estado` e `notas`, e o quadro acompanha em poucos segundos, mesmo que a mudança
  tenha sido feita com o HUB SNK fechado. Se a pasta estiver num repositório Git, a
  `Tarefas` entra no `.gitignore`; sem Git, ela só é criada. O selo **Arquivo** na
  linha do kanban mostra onde ele está e se houve erro.
- **Disponível para agentes de IA por MCP**: o kanban aparece no servidor MCP do HUB
  SNK, com as ferramentas `listar_kanbans`, `ler_kanban`, `mudancas_desde`,
  `mover_tarefa`, `anotar_tarefa`, `criar_tarefa` (sempre no Backlog) e, para a lista
  de verificação, `adicionar_item_da_lista`, `alterar_item_da_lista` (texto e marcação),
  `marcar_item_da_lista` e `remover_item_da_lista`. Em
  **Configurações › MCP › Kanban por MCP** ficam o bloco `mcpServers` para colar na
  configuração do agente e a lista dos kanbans liberados, com **Tirar do MCP**. O HUB
  SNK precisa estar aberto.

Em **Configurações › IA** fica o assistente que gera as tarefas — Claude Code, Codex,
OpenCode, Gemini CLI, Cursor Agent ou o primeiro instalado — e o modelo dele, escolhido numa lista
lida do próprio assistente — no Claude Code, o catálogo atual, os modelos já usados na
máquina e os apelidos — ou digitado em **Outro modelo…**. Quando o modelo tem a opção, aparece também o
**Nível de raciocínio**, com os níveis que ele aceita: no Claude Code de Baixo a
Máximo (menos no Haiku), no Codex os níveis de cada modelo do catálogo e no OpenCode as
variantes do modelo. O Gemini CLI e o Cursor não têm a opção. O kanban registra o nível
usado junto do modelo, em "Gerado por". O Codex e o Cursor não leem PDF: para eles o
HUB SNK extrai o texto do PDF e o manda junto. PDF digitalizado, sem texto, precisa de
um assistente que leia o arquivo.

## Acessos por perfil

O HUB SNK atende perfis diferentes, e cada um vê só o que usa. Em
**Configurações › Acessos** ficam o **Perfil** e uma caixa por funcionalidade:
as abas **Local**, **Agenda**, **OS**, **Contatos** e **Git** (o Git AutoSync) do menu
principal, o botão **Lembretes** do painel de notificações e as abas **Bases**, **Diretórios**,
**Projetos**, **Agenda**, **OS** e **Contatos** do cadastro do cliente, mais a caixa
**Git** do cadastro do cliente, que liga os recursos de Git (abaixo). A seção
**AutoSync** da aba Diretórios tem caixa própria e some junto com a aba.
**Clientes** e a aba **Geral** do cliente não entram na lista: sem elas a tela
abriria vazia.

| Perfil             | Oculto no preset                                     |
| ------------------ | ---------------------------------------------------- |
| Desenvolvedor      | nada                                                 |
| Consultor          | Git do cliente e aba Git AutoSync do menu            |
| Analista           | Git do cliente e aba Git AutoSync do menu            |
| Gerente de projeto | Git do cliente, aba Git AutoSync do menu e aba Local |

O perfil é perguntado no assistente de boas-vindas (abaixo), e o preset dele vale
desde a primeira abertura. Trocar o perfil na aba Acessos marca as caixas do preset;
depois disso elas seguem editáveis, uma a uma. Salvar com o perfil ou as caixas
alterados recarrega o Painel, que volta montado do zero com os acessos novos; as guias
do Sankhya e das bases continuam abertas. Reinstalar ou atualizar não desfaz o ajuste:
os acessos ficam no `configuracao.json`, na pasta de dados.

Todos os perfis veem a aba **Diretórios**; ocultá-la tira só a aba (e a seção
AutoSync dentro dela). Ocultar o **Git** do cliente deixa a aba e leva junto o que só
existe por causa dos repositórios: o selo e a situação Git de cada diretório, o filtro
por situação do Git, as bolinhas do Git no topo e na lista de clientes, a seção
**Repositórios com pendência** do Resumo do dia, os repositórios na busca rápida, a aba
**MCP** e o grupo do assistente de IA do repositório nas configurações, e os botões de
terminal, IDE, assistente de IA e MCP de cada linha. Sem o Git, a linha do diretório
mostra só abrir a pasta, editar e excluir.

Na atualização para a versão com a aba Diretórios, a caixa Git herda o estado da antiga
aba Git: fica oculta só se ela estava oculta, em qualquer perfil. Depois, quem não é
desenvolvedor passa a ver a aba Diretórios uma vez; dá para ocultar de novo na aba Acessos.

### Terceiro

A caixa **Terceiro**, na aba Acessos e no assistente de boas-vindas, é para
quem não tem acesso ao SankhyaOm nem ao Experience. Vale para qualquer perfil e,
marcada, oculta tudo o que depende das credenciais Sankhya:

- a aba **Sankhya** das Configurações;
- as abas **Agenda** e **OS** do menu principal e do cadastro do cliente, cujas
  caixas ficam desabilitadas na aba Acessos;
- o campo **Nomes completos no Sankhya** do cliente, que só serve à Agenda e à OS;
- o grupo **Agenda do dia sem OS lançada** de **Configurações › Avisos**, e a
  verificação a cada 15 minutos deixa de rodar mesmo com o alerta ligado;
- as guias **SankhyaOm** e **Experience** do aplicativo: saem da barra, do menu
  **Guias**, e o aplicativo deixa de logar sozinho nelas;
- o botão **Buscar no Vault** do formulário do banco da base.

Terceiro não altera as caixas gravadas: desmarcá-lo devolve a tela ao que era.

### Assistente de boas-vindas

Na primeira abertura, igual no Windows, no Linux e no Mac, o HUB SNK abre um
assistente de quatro passos antes do Painel:

1. **Seus dados:** nome, empresa, time e e-mail, todos opcionais. Seguem nos relatos
   de problema ao suporte e nos e-mails do HUB SNK.
2. **Perfil:** Consultor (marcado), Analista, Gerente de Projetos ou Desenvolvedor,
   com o que cada um esconde.
3. **Login no SankhyaOm e no Experience:** "Não, sou terceiro" é a caixa Terceiro.
4. **Resumo**, com o botão **Começar**.

Todo passo já vem respondido; Esc não fecha, porque o assistente voltaria na próxima
abertura. As funcionalidades ocultas são o preset do perfil, e o ajuste fino fica na
aba Acessos. Concluir grava `boasVindasConcluidas` no `configuracao.json` e o
assistente não volta. Quem atualiza de uma versão com perfil gravado não o vê; quem
vem de uma versão anterior aos acessos, sem perfil, vê.

> Desmarcar só tira a funcionalidade da tela. Nenhum dado é apagado, marcar de
> novo a traz de volta, e a API continua respondendo: não é controle de
> permissão.

## Bancos locais

Ligar, parar e reiniciar o container Docker do banco depende do daemon estar de
pé, e o cliente `docker` não o sobe sozinho. As ações que ligam o banco tentam
subi-lo antes e esperam ele atender — a primeira subida da VM leva bem mais que
alguns segundos. Subir o Docker é abrir o `Docker Desktop.exe` do caminho de
instalação encontrado.

## Criar base e banco em container

A aba Local cria o WildFly, o banco (Oracle ou SQL Server) ou os dois em containers, com a
base modelo do Sankhya dentro da imagem. A criação roda no servidor e continua com o modal
fechado; o fim sai no sino. Quando os dois são criados juntos, ficam numa rede própria e o
WildFly acha o banco pelo apelido (`oracle` ou `sqlserver`); só o WildFly usa
`host.docker.internal` para um banco da máquina. A instalação do Sankhya OM continua manual,
pelo WPM, com os dados que o modal mostra no fim. Se a conexão com o andamento cair, o
modal reconecta sozinho (o servidor reenvia o andamento inteiro); depois de cinco tentativas,
diz que perdeu o acompanhamento e oferece **Tentar de novo**. O fim, com sucesso ou falha,
também sai num aviso, e a falha aparece em texto de erro com **Tentar de novo**. A senha do SYS do Oracle é gerada e
mostrada uma vez; a do SA do SQL Server vem fixa na imagem. Bloqueado no Mac: as imagens são
só amd64.

## Diagnóstico dos repositórios Git

Todo diretório que é repositório Git é verificado e ganha um selo na própria
linha, com a branch atual e a pendência mais grave. O clique no selo abre a
lista completa, cada item com o comando que resolve e um botão de copiar. Na
lista de clientes, uma bolinha resume a pior situação entre os repositórios
daquele cliente. Pasta que existe e não é repositório Git fica sem selo, sem pendência
e sem erro; o cliente que só tem pastas assim entra no chip **Sem Git** do filtro.

As cores nunca aparecem sozinhas — sempre acompanham o texto da pendência:

| Cor      | Significado                                                                       |
| -------- | --------------------------------------------------------------------------------- |
| Vermelho | Precisa de ação: risco de perder trabalho, de vazar segredo ou o clone nem existe |
| Amarelo  | Pendência normal: falta commitar, falta versionar, falta esvaziar o stash         |
| Verde    | Nada pendente: tudo commitado e enviado                                           |
| Cinza    | Não foi possível verificar                                                        |

O que é verificado, e com que gravidade:

| Pendência                                                                                  | Gravidade |
| ------------------------------------------------------------------------------------------ | --------- |
| A pasta cadastrada não existe (`git clone` sugerido só quando há URL)                      | Vermelho  |
| O repositório local não tem remoto vinculado                                               | Vermelho  |
| Merge, rebase, cherry-pick ou revert pela metade                                           | Vermelho  |
| Arquivos com conflito não resolvido                                                        | Vermelho  |
| `.sankhya-mcp.env` rastreado pelo Git — a senha do banco vai para o remoto no próximo push | Vermelho  |
| O remoto aponta para endereço diferente da URL cadastrada no HUB SNK (quando há URL)       | Amarelo   |
| Arquivos rastreados alterados e não commitados                                             | Amarelo   |
| Arquivos novos fora do controle de versão e fora do `.gitignore`                           | Amarelo   |
| Commits locais ainda não enviados ao remoto                                                | Amarelo   |
| A branch atual não tem upstream — os commits dela só existem nesta máquina                 | Amarelo   |
| Alterações guardadas no stash                                                              | Amarelo   |
| O repositório ainda não tem nenhum commit                                                  | Amarelo   |
| A branch atual não é a principal cadastrada (inclui HEAD desanexado)                       | Amarelo   |
| Na principal, atrás do remoto (`git pull --ff-only`)                                       | Amarelo   |
| Na principal, atrás do remoto e com alterações locais — atualizar antes de commitar        | Amarelo   |
| Na principal, divergente do remoto: commits à frente e atrás (`git pull --rebase`)         | Vermelho  |
| A principal cadastrada não existe no remoto                                                | Amarelo   |
| Na principal, e a última consulta ao remoto falhou (`git fetch`)                           | Cinza     |

O provedor (GitHub ou GitLab) é deduzido do host do remoto. GitLab instalado no
domínio da empresa (`gitlab.suaempresa.com.br`) é reconhecido pelo nome no host;
um domínio sem pista nenhuma fica como desconhecido, sem palpite.

No cadastro do diretório só o **Diretório** é obrigatório. A **branch principal**
(nome exato, sem curinga) e a **URL do repositório** (http ou https) são opcionais. Ao
informar a pasta, a branch é preenchida com a branch padrão do remoto, lida do arquivo
`.git/refs/remotes/origin/HEAD` sem rodar `git`; em branco, o HUB SNK tenta a mesma
leitura. Sem o `origin/HEAD`, o diretório fica sem branch principal: sem pendência de
branch e sem aviso de principal atrás do remoto (a branch atual nunca é usada como
palpite). A importação de repositórios Git segue a mesma detecção e aceita repositório
sem remoto http ou https, que entra sem URL.

As pendências de atraso só valem na branch principal. Em qualquer outra branch o
diagnóstico acusa apenas que o repositório está fora da principal.

A contagem de commits não enviados sai do próprio repositório local, sem rede:
são commits que existem aqui e não na última posição conhecida do remoto. O
caminho inverso — commits que chegaram ao remoto e ainda não vieram para cá —
só entra depois de uma consulta ao remoto (`git fetch --quiet <remoto>`, o do upstream da
branch): sem ela o número envelhece sem aviso. Fetch ainda não rodado, ou branch sem
upstream, não gera pendência de atraso.

O diagnóstico em si só lê o disco. A única chamada de rede é essa consulta, que roda só em
repositório que está na branch principal, em dois momentos: ao **recarregar o cliente**
(só os repositórios dele) e a cada **30 minutos**, em segundo plano. O `git` roda sem
prompt de credencial (`GIT_TERMINAL_PROMPT=0`, `GCM_INTERACTIVE=never`) e com o tempo
limite da configuração, então nenhum repositório trava o HUB SNK esperando senha; falha
vira a pendência de remoto não consultado. O resultado fica em cache por 30 segundos, e o
botão de recarregar do cliente refaz tudo ignorando o cache.

### Atualização automática

Em **Configurações**, o campo **Atualizar a situação Git automaticamente**
(ligado por padrão) refaz o diagnóstico local a cada minuto enquanto a aba está
em primeiro plano — mesma leitura do botão de recarregar, só que sem precisar
clicar. Para de rodar sozinho quando a aba perde o foco ou é minimizada.

## Git AutoSync

O Git AutoSync é um programa à parte, com licença própria, que não vem no instalador
do HUB SNK e é instalado pela própria aba **Git AutoSync** (veja
[Distribuição](distribuicao.md#o-git-autosync)). Ele faz commit e push dos
repositórios cadastrados nele nos horários de uma tarefa do Agendador do Windows. O
HUB SNK mostra e controla esse trabalho em três lugares: a aba **Git AutoSync** do
menu principal, a seção **AutoSync** no fim da aba **Diretórios** do cliente e a engrenagem
no canto superior direito da aba **Git AutoSync**.

**O HUB SNK nunca grava o `config.json` do Git AutoSync.** Os arquivos da pasta dele
(`%USERPROFILE%\.git-autosync`, ou o que estiver em `GIT_AUTOSYNC_HOME`) são lidos só
para montar a tela; toda mudança é um subcomando do `git-autosync.exe`, chamado com
os argumentos em lista e sem shell. O CLI toma a trava `state.lock` e grava de forma
atômica: uma escrita por fora perderia o que a bandeja ou a tarefa agendada
gravassem ao mesmo tempo, e mudar os horários só no arquivo deixaria o Agendador
dizendo outra coisa.

### A aba Git AutoSync do menu

O cabeçalho tem sempre o ícone de informação, que explica o que é o Git AutoSync e
abre o repositório dele. Sem o Git AutoSync instalado, as seções abaixo aparecem
acinzentadas e sem resposta ao clique, e o cabeçalho ganha o botão **Instalar o Git
AutoSync**: ele confere se o Git está na máquina (sem ele, mostra o endereço
`https://git-scm.com/` e o botão **Verificar de novo**) e, com o Git, abre as opções
da instalação, que baixa a versão mais recente da Release do repositório. Instalado,
o botão some.

- **Estado**: versão instalada, última rodada geral e as tarefas do Agendador. Horário
  configurado sem tarefa no Agendador — agendamento que parece ligado e nunca roda —
  aparece em vermelho, com o botão **Criar tarefa**. **Ligar bandeja** e **Desligar
  bandeja** decidem se o ícone do Git AutoSync abre junto com o login; ligar com um
  ícone já aberto abre um segundo.
- **Quando roda**: os horários da rodada automática, de um a seis, que valem para
  todo dia. **Salvar horários** reinstala a tarefa junto. Sem horário não existe: para
  parar a rodada, **Desativar agendamento**, que tira a tarefa do Agendador e a
  bandeja do login e mantém horários e repositórios. **Rodar agora** faz commit e push
  em todos os repositórios ativos, depois de confirmar.
- **Mensagem do commit**: desligada, o commit sai com a mensagem fixa
  `chore: auto-commit AAAA-MM-DD HH:MM` e nada sai da máquina. Ligar a caixa **Escrever
  a mensagem com IA** pede confirmação, porque o diff de cada commit passa a ir para o
  agente escolhido — o primeiro instalado entre Claude, Codex e OpenCode, ou um deles
  fixo. Se o agente falhar, vale a mensagem fixa.
- **Repositórios**: as pastas-raiz e cada repositório, com a origem (alvo próprio ou
  pasta-raiz), o cliente dono quando há um e o último resultado — o texto do Git
  AutoSync sem reescrever, que é onde aparece o motivo de um commit recusado.
  **Adicionar todos os repositórios dos clientes** põe, um a um, os que têm pasta local
  e estão fora; um que falha não interrompe os seguintes.
- **Log**: as últimas 200 linhas do `autosync.log`, carregadas ao abrir o grupo.

Uma pasta com três ou mais repositórios de clientes ainda fora do Git AutoSync ganha a
sugestão de **Cadastrar a pasta**: como pasta-raiz, ela cobre esses e os que forem
clonados nela depois — inclusive o que você não quiser sincronizar, que dá para
desativar em seguida. O Git AutoSync só olha as subpastas diretas da raiz.

Sem o Git AutoSync instalado, a aba mostra só o aviso e o botão **Instalar**, que roda o
`install-standalone.ps1` do pacote que veio com o HUB SNK, com o horário, a bandeja, os
atalhos, a skill e o PATH escolhidos. Ele exige o Git no PATH, e é esse o motivo mais
comum de a instalação falhar. Com o backend em desenvolvimento não há pacote, e o botão
responde que o build não o tem.

### A seção AutoSync do cliente

No fim da aba **Git** do cliente, cada repositório dele com pasta local aparece com a
situação no Git AutoSync e o botão que ela pede. Repositório sem pasta local fica de
fora. Nada entra no Git AutoSync sozinho: cadastrar um repositório no cliente não o
põe na rodada automática, e excluir o repositório ou o cliente do cadastro não o tira
de lá.

A comparação de caminhos unifica as barras, ignora a barra final e não diferencia
maiúsculas: o `config.json` mistura `C:/...` e `C:\...`, e o Windows não distingue
caixa. O caminho mandado ao CLI é sempre o original.

Pasta sem Git não entra nesta seção, a não ser que o Git AutoSync ainda a tenha como alvo
próprio (o `.git` sumiu depois): aí ela aparece, para poder ser tirada de lá.

| Situação                                                      | Selo                                                  | Botão                                                |
| ------------------------------------------------------------- | ----------------------------------------------------- | ---------------------------------------------------- |
| Fora do Git AutoSync                                          | Fora do Git AutoSync                                  | **Adicionar**: entra como alvo próprio               |
| Alvo próprio ativo                                            | No Git AutoSync                                       | **Tirar**: sai do `config.json`                      |
| Dentro de uma pasta-raiz, ativo                               | No Git AutoSync pela pasta `<raiz>`                   | **Tirar**: vai para a lista de exclusão da raiz      |
| Dentro de uma pasta-raiz, excluído                            | Excluído da pasta `<raiz>`                            | **Reativar**: sai da lista de exclusão               |
| Alvo próprio desligado (`enabled: false`)                     | Desligado no Git AutoSync                             | **Reativar**: sai e entra de novo, como alvo próprio |
| A pasta não existe, ou não é repositório Git e é alvo próprio | A pasta não existe / A pasta não é um repositório Git | Nenhum, ou **Tirar** se ele for alvo próprio         |

Tirar um repositório de pasta-raiz nunca remove a raiz, que levaria junto todos os
outros repositórios dela. E repositório dentro de uma raiz já cadastrada não vira alvo
próprio: ele já roda por ela.

### As ações de cada repositório

- **Commit** (sem push) e **Sincronizar** (commit e push) abrem a mensagem do commit.
  Em branco, quem escreve é o Git AutoSync, com IA ou a mensagem fixa; **Gerar prévia**
  mostra o que ele escreveria, sem gravar nada. **Push** envia o que já foi commitado.
- **Merge Request** cria o MR no GitLab, com título, branch de destino (em branco, a
  padrão do Git AutoSync) e de origem. Precisa do token da engrenagem da aba **Git AutoSync**.
- **Histórico** lista os últimos 20 commits do repositório.
- **Política do repositório**: os arquivos permitidos (arquivo fora da lista bloqueia
  o commit inteiro, e não é ignorado), os proibidos além dos de sempre, as branches em
  que ele sincroniza, o tamanho máximo de arquivo (5 MB por padrão) e a IA ligada ou
  desligada só nele. Cada lista gravada é substituída inteira ao salvar.
- **Ativar** e **Desativar**, na aba do menu, fazem o mesmo que **Adicionar** e
  **Tirar**. O histórico e o último resultado continuam visíveis.

O Git AutoSync commita tudo o que não está no `.gitignore`, e por isso recusa o commit
inteiro quando encontra arquivo sensível pelo nome (`.env`, `*.pem`, `*.key`,
`id_rsa`…), arquivo acima do tamanho máximo ou padrão de segredo no conteúdo (chave
privada, token do GitLab ou do GitHub, chave da AWS). Também recusa sem branch (HEAD
destacado), com merge, rebase, cherry-pick ou revert pela metade e com conflito
pendente.

### Quando uma ação falha

A linha do repositório ganha o bloco **Como resolver**: a explicação, os comandos para
copiar, um por linha, e **Abrir terminal na pasta**, que abre o terminal como o botão
Shell do repositório. **Nada é executado pela tela**: um
`git pull --rebase` reescreve commits locais e pode parar em conflito, e quem decide é
você, vendo o terminal. A saída completa do Git AutoSync fica recolhida no fim do
bloco, e **Dispensar** o esconde.

| Erro reconhecido                                       | O que o bloco sugere                                                   |
| ------------------------------------------------------ | ---------------------------------------------------------------------- |
| Push rejeitado, com a sugestão do próprio Git AutoSync | O comando que ele sugeriu, que já sabe o remoto e a branch certos      |
| Branch local sem upstream                              | `git push -u origin HEAD`                                              |
| O remoto tem commits que você não tem                  | `git pull --rebase` e depois `git push`                                |
| Falta o token do GitLab                                | O botão **Configurar o GitLab**                                        |
| Remoto inacessível                                     | Conferir rede ou VPN: `git remote -v` e `git fetch`                    |
| Credencial do Git recusada pelo servidor               | `git fetch` no terminal, para entrar de novo                           |
| HEAD destacado                                         | `git branch` e `git switch -`                                          |
| Operação Git em andamento ou conflito pendente         | `git status`                                                           |
| Branch fora da política ou arquivo recusado no commit  | O botão **Política do repositório**, além de `git branch`/`git status` |
| Branch sem remoto de push                              | `git remote -v`                                                        |

Erro que nenhuma regra reconhece aparece só com a saída completa e o terminal.

### Token do GitLab

Na engrenagem da aba **Git AutoSync** ficam o host do GitLab (sem protocolo nem caminho, como
`gitlab.empresa.com.br`) e o token, com escopo `api`, que o Git AutoSync usa no Merge
Request. Os dois vão para as variáveis de ambiente do seu usuário do Windows,
`GIT_AUTOSYNC_GITLAB_HOST` e `GIT_AUTOSYNC_GITLAB_TOKEN` — não para o
`configuracao.json`, que pode estar sincronizado com a nuvem. É delas que o Git
AutoSync lê, na bandeja, na tarefa agendada e no CLI, e ele só usa o token quando o
host casa com o do remoto.

O selo diz **Token gravado** ou **Sem token**, em cinza: o HUB SNK não testa o token, e um
token vencido só aparece quando o GitLab o recusar.

O token gravado nunca volta para a tela: deixar o campo em branco mantém o atual, e
**Remover token** apaga o token e mantém o host. A bandeja do Git AutoSync que já
estava aberta só enxerga o token novo depois de reaberta.

### O que o Git AutoSync não permite

A tela oferece o que o CLI aceita, e só isso. Na versão 4.0.0 do Git AutoSync, não há
como:

- editar o texto que pede a mensagem do commit à IA, nem o formato da mensagem fixa;
- escolher dias da semana: os horários valem para todo dia;
- ter commit automático sem push: a rodada agendada sempre faz os dois;
- desligar um alvo sem tirá-lo, nem trocar a branch de destino padrão do Merge Request
  (que dá para mudar a cada MR);
- esvaziar uma lista já gravada da política do repositório: deixe ao menos um item.

## Backup

A aba **Backup**, em **Configurações**, reúne o Google Drive e o backup. Cada caixa e cada
campo dali grava na hora, sem botão de salvar.

### Conectar o Google Drive

**Conectar ao Google Drive** abre a tela de consentimento do Google no navegador padrão.
Autorizado, a janela do HUB SNK passa a mostrar a conta conectada. O HUB SNK pede uma
permissão só: gravar e ler **os arquivos que ele mesmo criou** no Drive, para guardar e
restaurar a cópia dos dados. Ele não enxerga o resto do seu Drive. Por ser a permissão
mais restrita que o Google oferece, a tela de consentimento não traz o aviso de app não
verificado. Se a permissão for desmarcada na tela do Google, a janela avisa. A autorização fica no cofre do sistema operacional, cifrada, e não na pasta
de dados. **Desconectar** a revoga no Google e a apaga do cofre.

### Cópia no Google Drive

Com **Manter no Google Drive uma cópia sempre atual** ligado, o HUB SNK envia os dados
para a pasta **HUB SNK** do seu Drive, no arquivo `hub-snk-dados-<nome do computador>.zip`,
alguns minutos depois de cada mudança — no máximo um envio a cada dez minutos. O arquivo é
substituído a cada envio, e o Drive guarda as versões anteriores por conta própria.

É uma cópia de mão única: o HUB SNK envia e nunca baixa sozinho. Cada computador tem o
seu arquivo, então dois computadores na mesma conta não apagam a cópia um do outro, mas
também não se sincronizam.

### Backup numa pasta

**Fazer backup periodicamente** grava um `hub-snk-backup-AAAA-MM-DD-HHmm.zip` na pasta
escolhida, no intervalo configurado (24 horas por padrão), e mantém as últimas cópias (10
por padrão), apagando as mais antigas. A pasta pode ser outro disco, a rede ou uma pasta
do OneDrive ou do Dropbox.

O backup só é gravado quando algo mudou desde o anterior: cópias idênticas empurrariam as
versões diferentes para fora das mantidas. Só os arquivos com o nome acima são apagados;
o resto da pasta não é tocado. Falha de backup, local ou do Drive, vira uma notificação
por dia e aparece na janela.

### Restaurar

**Restaurar do Google Drive** lista as cópias guardadas na conta; **Restaurar de um
arquivo de backup** abre o seletor de arquivo. O backup escolhido é conferido e fica à
espera: nada muda até o HUB SNK ser reiniciado, e dá para cancelar antes.

No reinício, os dados atuais são guardados em `%APPDATA%\HUB SNK\backup`
(`antes-da-restauracao-<data>.zip`, as três últimas) e a pasta de dados volta ao estado
do backup — o que foi criado depois dele sai. Uma notificação conta o resultado. Backup
feito por uma versão mais nova do HUB SNK é recusado: atualize antes.

> O pacote leva os dados como estão no disco, e o cadastro guarda as senhas das bases
> e dos bancos em texto puro. Não compartilhe a pasta do backup nem a pasta "HUB SNK"
> do Drive.

O que entra no pacote: todos os arquivos da pasta de dados, com as subpastas, e um
retrato íntegro do `sankhya.db`. Ficam de fora os arquivos auxiliares do SQLite e as
gravações pela metade.
