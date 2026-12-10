# API HTTP

Referência das rotas do HUB SNK. Para instalar e usar, veja o
[README](../README.md).

Base: `http://127.0.0.1:4100`

## Conferência de origem

Escutar em `127.0.0.1` não isola o programa do resto da internet. Qualquer página
aberta no navegador consegue mandar requisições para o endereço local, e um
domínio configurado para resolver em `127.0.0.1` — DNS rebinding — passa por
origem legítima aos olhos do navegador. Como a API devolve o cadastro inteiro e
abre programas, isso bastaria para vazar as senhas de todos os clientes a partir
de uma aba qualquer.

Por isso, antes de chegar a qualquer rota, dois cabeçalhos são conferidos:

- **`Host`** — precisa ser `127.0.0.1`, `localhost` ou `[::1]`, na porta em que o
  servidor está escutando. Um nome de domínio ali denuncia o rebinding.
- **`Origin`** — quando presente, precisa ser a própria origem do HUB SNK.
  Requisição sem `Origin` é aceita: navegação direta, o shell desktop chamando o
  backend e chamadas de linha de comando não mandam o cabeçalho, e o `Host` já foi
  conferido.

O que não passa recebe `403` e fica registrado no log do servidor.

O servidor só escuta em loopback: um `HUB_HOST` fora dele é recusado na largada.

## Autenticação

A conferência de origem barra páginas do navegador, mas não outros processos da
própria máquina — inclusive os de outro usuário do Windows, porque o loopback é
compartilhado num servidor RDS ou na troca rápida de usuário. Por isso toda rota
`/api/*`, menos `/api/healthz`, exige o token do shell, o conteúdo de
`%APPDATA%\sankhya-hub\ipc\desktop-token.txt`. Ele vale de dois jeitos:

- **cabeçalho `x-hub-token`** — o que o shell e qualquer chamada de fora (script,
  linha de comando) usam;
- **cookie `hub_token`** — o que o painel usa. O shell o grava na sessão da guia
  Painel, com `HttpOnly` e `SameSite=Strict`, antes de carregá-la: o JavaScript da
  página não lê o valor, e as outras guias não fazem chamadas autenticadas.

Sem o arquivo do token, a resposta é `503`; sem token ou com o token errado,
`401`. A decisão é pela rota encontrada, e não pela escrita da URL. Os arquivos do
painel (`/`, `*.js`, `*.css`) não exigem token: não têm dado nenhum.

Para desenvolver o painel no navegador sem o aplicativo aberto, `HUB_SEM_TOKEN=1`
no backend desliga a exigência, e o servidor avisa no log ao subir.

```powershell
$token = Get-Content "$env:APPDATA\sankhya-hub\ipc\desktop-token.txt"
Invoke-RestMethod http://127.0.0.1:4100/api/clientes -Headers @{ 'x-hub-token' = $token }
```

## Rotas

| Método   | Rota                                                             | Resposta                                                                                                                                              |
| -------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`    | `/api/clientes`                                                  | `200` — lista ordenada por nome, com as bases                                                                                                         |
| `POST`   | `/api/clientes`                                                  | `201` — cliente criado                                                                                                                                |
| `PUT`    | `/api/clientes/:id`                                              | `200` — cliente atualizado                                                                                                                            |
| `GET`    | `/api/clientes/:id`                                              | `200` — um cliente, com a situação do MCP de cada repositório                                                                                         |
| `PUT`    | `/api/clientes/:id/anotacoes`                                    | `200` — cliente com as anotações gravadas                                                                                                             |
| `PUT`    | `/api/clientes/:id/nomes-completos`                              | `200` — cliente com os `{ nomesCompletos }` (razões sociais) gravados                                                                                 |
| `DELETE` | `/api/clientes/:id`                                              | `204` — sem conteúdo                                                                                                                                  |
| `POST`   | `/api/clientes/importacao`                                       | `201` — bases criadas a partir dos favoritos do navegador                                                                                             |
| `POST`   | `/api/clientes/importacao-de-repositorios`                       | `201` — repositórios criados a partir da varredura de pastas                                                                                          |
| `POST`   | `/api/clientes/importacao-de-cadastros`                          | `201` — clientes e bases lidos de um arquivo de cadastros do HUB SNK                                                                                  |
| `POST`   | `/api/clientes/:id/bases`                                        | `201` — base criada                                                                                                                                   |
| `PUT`    | `/api/clientes/:id/bases/:idBase`                                | `200` — base atualizada                                                                                                                               |
| `DELETE` | `/api/clientes/:id/bases/:idBase`                                | `204` — sem conteúdo                                                                                                                                  |
| `GET`    | `/api/clientes/:id/bases/:idBase/situacao`                       | `200` — `{ urlOk, versaoDaPlataforma, historico }` da URL da base                                                                                     |
| `PUT`    | `/api/clientes/:id/bases/:idBase/banco`                          | `200` — banco vinculado ou substituído                                                                                                                |
| `DELETE` | `/api/clientes/:id/bases/:idBase/banco`                          | `204` — banco desvinculado                                                                                                                            |
| `POST`   | `/api/clientes/:id/repositorios`                                 | `201` — repositório criado                                                                                                                            |
| `PUT`    | `/api/clientes/:id/repositorios/:idRepositorio`                  | `200` — repositório atualizado                                                                                                                        |
| `DELETE` | `/api/clientes/:id/repositorios/:idRepositorio`                  | `204` — sem conteúdo                                                                                                                                  |
| `POST`   | `/api/clientes/:id/repositorios/:idRepositorio/abrir-pasta`      | `204` — pasta aberta; `503` quando o gerenciador falta                                                                                                |
| `POST`   | `/api/clientes/:id/repositorios/:idRepositorio/abrir-shell`      | `204` — terminal aberto; `503` quando nenhum abre                                                                                                     |
| `POST`   | `/api/clientes/:id/repositorios/:idRepositorio/abrir-ide`        | `204` — projeto aberto; `503` sem IDE configurada ou indisponível                                                                                     |
| `POST`   | `/api/clientes/:id/repositorios/:idRepositorio/abrir-assistente` | `204` — terminal novo com o assistente do repositório; `503` assistente não instalado (`configuracaoPendente: 'assistente-de-ia'`) ou nenhum terminal |
| `GET`    | `/api/clientes/:id/repositorios/:idRepositorio/mcp`              | `200` — conteúdo do `.sankhya-mcp.env`                                                                                                                |
| `PUT`    | `/api/clientes/:id/repositorios/:idRepositorio/mcp`              | `204` — arquivo criado ou sobrescrito                                                                                                                 |
| `POST`   | `/api/clientes/:id/links`                                        | `201` — link criado                                                                                                                                   |
| `PUT`    | `/api/clientes/:id/links/:idLink`                                | `200` — link atualizado                                                                                                                               |
| `DELETE` | `/api/clientes/:id/links/:idLink`                                | `204` — sem conteúdo                                                                                                                                  |
| `POST`   | `/api/clientes/:id/projetos`                                     | `201` — projeto criado                                                                                                                                |
| `PUT`    | `/api/clientes/:id/projetos/:idProjeto`                          | `200` — projeto atualizado                                                                                                                            |
| `DELETE` | `/api/clientes/:id/projetos/:idProjeto`                          | `204` — sem conteúdo; com kanban, exige `?kanbans=manter` ou `excluir` (`409` sem ele)                                                                |
| `PUT`    | `/api/clientes/:id/projetos/:idProjeto/anotacoes`                | `200` — projeto com as anotações gravadas                                                                                                             |
| `POST`   | `/api/clientes/:id/projetos/:idProjeto/links`                    | `201` — link do projeto criado                                                                                                                        |
| `PUT`    | `/api/clientes/:id/projetos/:idProjeto/links/:idLink`            | `200` — link do projeto atualizado                                                                                                                    |
| `DELETE` | `/api/clientes/:id/projetos/:idProjeto/links/:idLink`            | `204` — sem conteúdo                                                                                                                                  |
| `GET`    | `/api/situacao-git?forcar=true`                                  | `200` — situação Git dos repositórios com pasta local, indexada pelo id                                                                               |
| `GET`    | `/api/configuracao`                                              | `200` — configuração global                                                                                                                           |
| `PUT`    | `/api/configuracao`                                              | `200` — configuração salva                                                                                                                            |
| `GET`    | `/api/configuracao/perfis`                                       | `200` — funcionalidades ocultas no preset de cada perfil                                                                                              |
| `GET`    | `/api/configuracao/assistentes-de-ia`                            | `200` — `{ assistentes }`: instalado, caminho, modelos e se lê PDF, de cada assistente                                                                |
| `PUT`    | `/api/configuracao/sankhya-om-codusu`                            | `200` — grava só o `{ sankhyaOmCodUsu }`, fora do formulário                                                                                          |
| `GET`    | `/api/configuracao/mcp`                                          | `200` — `{ configuracao, existe }` do `.env` do sankhya-schema-mcp                                                                                    |
| `POST`   | `/api/configuracao/mcp/importar`                                 | `200` — `{ caminhoDoSchemaMcp, configuracao }` do `.env` escolhido; `204` quando cancelado                                                            |
| `POST`   | `/api/atalhos/selecionar-executavel`                             | `200` — caminho escolhido; `204` quando cancelado                                                                                                     |
| `POST`   | `/api/atalhos/:id/abrir`                                         | `204` — programa iniciado; `503` se ele não subir                                                                                                     |
| `POST`   | `/api/guias/abrir`                                               | `204` — `{ url, titulo? }` local (`localhost`, `127.x`) aberta numa guia, como link local do painel; `400` endereço de fora; `503` sem o shell        |
| `GET`    | `/api/sistema/versao`                                            | `200` — `{ "versao": "1.0.0" }`, a mesma exibida no rodapé                                                                                            |
| `GET`    | `/api/sistema/atualizacao`                                       | `200` — comparação com a última release publicada no GitHub                                                                                           |
| `POST`   | `/api/sistema/atualizar`                                         | `200` — `{ situacao }`: `reiniciando` (versão já baixada), `baixando` (reinicia ao terminar) ou `indisponivel` (Mac, navegador)                       |
| `POST`   | `/api/sistema/selecionar-pasta`                                  | `200` — `{ caminho }` escolhido no seletor do sistema; `204` quando cancelado                                                                         |
| `POST`   | `/api/sistema/repositorios-locais`                               | `200` — `{ repositorios }` Git encontrados nas `{ pastas }` do corpo                                                                                  |
| `GET`    | `/api/notificacoes`                                              | `200` — `{ notificacoes, naoLidas }`, da mais recente para a mais antiga                                                                              |
| `GET`    | `/api/notificacoes/fluxo`                                        | SSE — evento `notificacao` com cada notificação nova                                                                                                  |
| `POST`   | `/api/notificacoes/lidas`                                        | `200` — marca as `{ ids }` como lidas; sem `ids`, todas                                                                                               |
| `DELETE` | `/api/notificacoes`                                              | `204` — esvazia o painel (as chaves emitidas continuam guardadas)                                                                                     |
| `POST`   | `/api/notificacoes/email-de-teste`                               | `200` — e-mail enviado com o `{ smtp }` do corpo; `502` se o SMTP falha                                                                               |
| `GET`    | `/api/lembretes`                                                 | `200` — `{ lembretes }`, cada um com o `proximoDisparo`                                                                                               |
| `POST`   | `/api/lembretes`                                                 | `201` — lembrete criado                                                                                                                               |
| `PUT`    | `/api/lembretes/:id`                                             | `200` — lembrete atualizado                                                                                                                           |
| `DELETE` | `/api/lembretes/:id`                                             | `204` — sem conteúdo                                                                                                                                  |
| `GET`    | `/api/lembretes/previa?expressao=`                               | `200` — `{ ocorrencias }`, as três próximas; `400` com o cron inválido                                                                                |
| `GET`    | `/api/contatos`                                                  | `200` — `{ contatos }`                                                                                                                                |
| `POST`   | `/api/contatos`                                                  | `201` — contato criado                                                                                                                                |
| `PUT`    | `/api/contatos/:id`                                              | `200` — contato atualizado                                                                                                                            |
| `DELETE` | `/api/contatos/:id`                                              | `204` — sem conteúdo                                                                                                                                  |

A situação da base cadastrada é um nível só: a URL responde ou não dentro do
`tempoLimiteSegundos` da configuração. `versaoDaPlataforma` vem nula quando a
página não a informa, e `historico` traz as amostras recentes, que somem junto
com a base.

`GET /api/configuracao/mcp` lê o `.env` da pasta gravada em
`caminhoDoSchemaMcp`, não o `configuracao.json`. Sem caminho, responde
`{ "configuracao": null, "existe": false }`; com a pasta ausente, `404`. O
`importar` abre o seletor de arquivo do sistema, porque o navegador não entrega o
caminho absoluto, e só aceita um arquivo chamado `.env` (`400` para outro nome).
Nada é gravado ali: a pasta e as variáveis voltam para a tela e só persistem no
`PUT /api/configuracao`.

`repositorios-locais` só lê o disco: recebe `{ "pastas": ["C:\\Workspace"] }`,
de 1 a 20 caminhos absolutos, e devolve o que encontrou, sem cadastrar nada.
Pasta inexistente responde `404`.

## Google Drive, organograma e backup

| Método   | Rota                        | Resposta                                                                                                                                             |
| -------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`    | `/api/drive`                | `200` — situação da conta: configurado, conectado, e-mail, permissão e erro                                                                          |
| `POST`   | `/api/drive/conectar`       | `200` — `{ url }` do consentimento, já aberto no navegador padrão                                                                                    |
| `DELETE` | `/api/drive`                | `200` — desconecta (ou desiste da autorização em aberto) e devolve a situação                                                                        |
| `GET`    | `/api/organograma`          | `200` — situação da conta do organograma, no mesmo formato de `/api/drive`                                                                           |
| `POST`   | `/api/organograma/conectar` | `200` — `{ url }` do consentimento, já aberto no navegador padrão                                                                                    |
| `DELETE` | `/api/organograma`          | `200` — desconecta (ou desiste da autorização em aberto) e devolve a situação                                                                        |
| `GET`    | `/api/backup`               | `200` — configuração, último backup, última cópia no Drive e restauração à espera                                                                    |
| `PUT`    | `/api/backup/configuracao`  | `200` — grava `ativo`, `pasta`, a agenda (`frequencia`, `intervaloHoras`, `horario`, `diaDaSemana`, `diaDoMes`), `copiasMantidas`, `espelharNoDrive` |
| `POST`   | `/api/backup/local`         | `200` — grava um backup agora na pasta configurada                                                                                                   |
| `POST`   | `/api/backup/drive`         | `200` — envia a cópia ao Drive agora                                                                                                                 |
| `GET`    | `/api/backup/drive/copias`  | `200` — `{ copias }` guardadas na conta                                                                                                              |
| `POST`   | `/api/backup/restauracao`   | `200` — backup deixado à espera do reinício; `204` se o seletor foi cancelado                                                                        |
| `DELETE` | `/api/backup/restauracao`   | `200` — cancela a restauração à espera                                                                                                               |
| `POST`   | `/api/backup/reiniciar`     | `202` — pede ao aplicativo que reinicie; `503` sem ele                                                                                               |

`POST /api/backup/restauracao` recebe `{ "origem": "drive", "idDoArquivo": "..." }`, com
o id de uma das cópias listadas, ou `{ "origem": "arquivo" }`, que abre o seletor de
arquivo do sistema — o caminho nunca vem na requisição. Arquivo que não é backup do HUB
SNK, ou de versão mais nova, responde `400`. `POST /api/drive/conectar` responde `409`
quando a versão não traz a credencial do Google e `503` sem o aplicativo desktop, que é
quem guarda a autorização. Falha do Google Drive responde `502`.

A situação traz `escopoConcedido`: a tela do Google deixa desmarcar cada permissão, e sem a
principal — `drive.file` no Drive, `directory.readonly` no organograma — a conta fica
conectada mas sem uso. As duas contas são independentes, cada uma com o seu token no cofre
do aplicativo desktop; o organograma só lê o diretório do Google Workspace, para os
gestores do solicitante da DS (ver `docs/formato-dos-dados.md`, Contatos). As rotas do
organograma respondem como as do Drive.

## Ambiente local

Bases locais são o WildFly instalado na máquina (`caminhoWildfly`) ou num container
Docker (`container`); bancos locais são containers Docker, Oracle ou SQL Server. Base em
container é ligada, parada e lida pelo Docker, e não tem `.sankhya-mcp.env` (as rotas
`/mcp` respondem `400`). Nenhuma destas rotas passa pelo shell desktop.

| Método   | Rota                                      | Resposta                                                                     |
| -------- | ----------------------------------------- | ---------------------------------------------------------------------------- |
| `GET`    | `/api/local/bases`                        | `200` — bases locais, com a situação do `.sankhya-mcp.env` de cada uma       |
| `POST`   | `/api/local/bases`                        | `201` — base local criada                                                    |
| `PUT`    | `/api/local/bases/:id`                    | `200` — base local atualizada                                                |
| `DELETE` | `/api/local/bases/:id?removerContainer=`  | `204` — sem conteúdo; com `true`, apaga também o container e os volumes      |
| `POST`   | `/api/local/bases/:id/senha`              | `200` — `{ senha }` do login da base; só com o token do shell                |
| `POST`   | `/api/local/bases/:id/iniciar`            | `204` — WildFly iniciado; `503` quando o comando falha                       |
| `POST`   | `/api/local/bases/:id/reiniciar`          | `204` — WildFly reiniciado; `503` quando o comando falha                     |
| `POST`   | `/api/local/bases/:id/parar`              | `204` — WildFly parado; `503` quando o comando falha                         |
| `GET`    | `/api/local/bases/:id/situacao`           | `200` — `{ servicoRodando, paginaInicialOk, versaoDaPlataforma, historico }` |
| `GET`    | `/api/local/bases/:id/log/stream?desde=`  | SSE — acompanha o `server.log` da base                                       |
| `GET`    | `/api/local/bases/:id/log/download`       | `200` — `server.log` inteiro como anexo; `404` quando o arquivo não existe   |
| `GET`    | `/api/local/bases/:id/mcp`                | `200` — conteúdo do `.sankhya-mcp.env` da pasta do WildFly                   |
| `PUT`    | `/api/local/bases/:id/mcp`                | `204` — arquivo criado ou sobrescrito                                        |
| `GET`    | `/api/local/bancos`                       | `200` — bancos locais                                                        |
| `POST`   | `/api/local/bancos`                       | `201` — banco local criado                                                   |
| `PUT`    | `/api/local/bancos/:id`                   | `200` — banco local atualizado                                               |
| `DELETE` | `/api/local/bancos/:id?removerContainer=` | `204` — sem conteúdo; com `true`, apaga também o container e os volumes      |
| `POST`   | `/api/local/bancos/:id/iniciar`           | `204` — container iniciado; `503` sem Docker ou com o comando falhando       |
| `POST`   | `/api/local/bancos/:id/reiniciar`         | `204` — container reiniciado; `503` sem Docker ou com o comando falhando     |
| `POST`   | `/api/local/bancos/:id/parar`             | `204` — container parado; `503` sem Docker ou com o comando falhando         |
| `GET`    | `/api/local/bancos/:id/situacao`          | `200` — `{ containerRodando, bancoAcessivel, historico }`                    |
| `POST`   | `/api/local/containers`                   | `202` — `{ id }` da criação em container; `409` nome ou porta em uso         |
| `GET`    | `/api/local/containers/em-andamento`      | `200` — `{ id }` da criação ainda rodando, ou `null`                         |
| `GET`    | `/api/local/containers/:id/stream`        | SSE — saída da criação até o fim                                             |

A situação da base local tem dois níveis: o serviço do WildFly responde e, só
então, a página inicial na `porta` da base abre. A do banco também: o container
está rodando e, só então, o banco aceita conexão. As duas checagens usam o
`tempoLimiteSegundos` da configuração, lido a cada chamada, e o `historico` some
junto com o cadastro.

O stream lê `standalone/log/server.log` dentro do `caminhoWildfly` e emite quatro
eventos, todos com o dado em JSON:

- **`trecho`** — texto novo do log. Sem `desde`, o primeiro traz os últimos 64 KB
  do arquivo.
- **`posicao`** — até que byte o cliente já recebeu. Passado em `?desde=` ao
  retomar, continua dali em vez de repetir o final do arquivo.
- **`aviso`** — o log ainda não existe; o acompanhamento segue esperando por ele.
- **`erro`** — a leitura falhou; o acompanhamento continua.

O arquivo é conferido a cada segundo, e o acompanhamento para quando a conexão
fecha. O download sai como `text/plain` com o nome `server-<nome-da-base>.log`,
sem acento nem espaço.

Base local:

```json
{
  "nome": "Local 4.30",
  "caminhoWildfly": "C:\\sankhya\\wildfly",
  "porta": 8080,
  "usuario": "SUP",
  "senha": "..."
}
```

`usuario` e `senha` são opcionais: o login do SankhyaOm que o shell preenche quando a
guia de `localhost:<porta>` abre. A senha chega ao shell por
`POST /api/local/bases/:id/senha`, que só aceita o token do shell, como a das bases de
cliente.

Banco local:

```json
{
  "container": "oracle-sankhya",
  "host": "localhost",
  "porta": 1521,
  "nomeDoServico": "ORCL",
  "usuario": "system",
  "senha": "..."
}
```

Todos os campos são obrigatórios nos dois cadastros, e `porta` segue a regra do
banco de dados das bases de cliente. `sgbd` (`oracle` ou `sqlserver`) é opcional e vale
`oracle`; no SQL Server, `nomeDoServico` é o database. O login da situação roda dentro do
container (`sqlplus` ou `sqlcmd`), na porta interna que publica a `porta` cadastrada.

### Criar em container

```json
{ "nome": "dev436", "banco": { "sgbd": "oracle" }, "wildfly": { "porta": 8081 } }
```

`nome` (minúsculas, números, `.`, `-`, `_`) vira o prefixo de containers, volumes e rede:
`dev436-oracle`, `dev436-oracle-dados`, `dev436-rede`. Informe `banco`, `wildfly` ou os dois;
sem `porta`, o servidor escolhe a primeira livre a partir de 1521, 1433 ou 8080, pulando as
dos cadastros e as das criações em andamento. Só com `wildfly`, `bancoLocalId` diz qual banco
cadastrado entra nos dados do WPM. As imagens têm tag fixa (`frshaka/skdev-oracle:1.1.4`,
`sankhyaimages/skdev-mssql:1.1.0`, `frshaka/skdev-wildfly:23.0.1`), as portas só abrem em
`127.0.0.1` e os containers não têm `--restart`. Sem o Docker instalado, a resposta é `503`
com `dockerAusente` (o endereço do download); no Mac, `400`.

A criação roda em segundo plano: cada container entra no cadastro assim que o `docker run`
volta, e o fim vira notificação do sistema. O stream emite:

- **`saida`** — texto do Docker (`pull`, `run`, `logs`), na ordem em que saiu. Quem assina
  depois recebe o que já saiu.
- **`concluida`** — `{ banco, base, senhaDoSys, conexaoParaOWpm }` e fecha o stream.
  `conexaoParaOWpm` é como o WildFly do container enxerga o banco (apelido na rede própria,
  ou `host.docker.internal` para um banco da máquina).
- **`falhou`** — a mensagem do erro e fecha o stream.

## Git AutoSync

Falam com o Git AutoSync instalado em `GIT_AUTOSYNC_HOME` (padrão `~/.git-autosync`).
O HUB SNK nunca grava o `config.json` dele: toda mudança é um subcomando do CLI,
chamado sem shell. O que a tela faz com cada rota está em
[funcionalidades.md](funcionalidades.md#git-autosync).

| Método e rota                                | Corpo / query                                              | O que faz                                                                         |
| -------------------------------------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `GET /api/autosync`                          | `?clientes=true` marca o cliente dono de cada repositório  | Estado, horários, tarefas, IA, alvos e repositórios                               |
| `GET /api/autosync/clientes`                 |                                                            | Repositórios dos clientes com a situação no autosync e as sugestões de pasta-raiz |
| `GET /api/autosync/git`                      |                                                            | `{ instalado, versao }` do `git --version`: a tela pergunta antes de instalar     |
| `POST /api/autosync/instalar`                | `{ horario?, bandeja?, atalhos?, skills?, path? }`         | Confere o Git, baixa a Release mais recente e roda o `install-standalone.ps1`     |
| `POST /api/autosync/repositorios`            | `{ caminho, tipo: 'repo' \| 'root' }`                      | Põe no autosync (`add`, `include` ou religa o alvo desligado)                     |
| `DELETE /api/autosync/repositorios`          | `{ caminho }`                                              | Tira do autosync (`remove` no alvo próprio, `exclude` na raiz)                    |
| `POST /api/autosync/repositorios/lote`       | `{ origem: 'clientes' }`                                   | Adiciona um a um os repositórios de clientes que estão fora                       |
| `POST /api/autosync/repositorios/excluir`    | `{ caminho }`                                              | `exclude` de um repositório de pasta-raiz                                         |
| `POST /api/autosync/repositorios/incluir`    | `{ caminho }`                                              | `include` de um repositório de pasta-raiz                                         |
| `PUT /api/autosync/agendamento`              | `{ horarios: ['HH:MM'] }`, de 1 a 6, sem repetir           | `set-schedule`, que reinstala a tarefa                                            |
| `POST /api/autosync/agendamento/instalar`    |                                                            | `install`                                                                         |
| `POST /api/autosync/agendamento/desinstalar` |                                                            | `uninstall` (desliga também a bandeja no login)                                   |
| `PUT /api/autosync/bandeja`                  | `{ ligada }`                                               | `enable-tray` / `disable-tray`                                                    |
| `PUT /api/autosync/ia`                       | `{ ligada, agente?: auto \| claude \| codex \| opencode }` | `set-ai` e `set-agent`                                                            |
| `PUT /api/autosync/politica`                 | `{ caminho, include?, exclude?, ramos?, maxBytes?, ia? }`  | `set-policy`; devolve a política gravada                                          |
| `GET /api/autosync/previa`                   | `?caminho=`                                                | `{ caminho, mensagem }` ou `{ semAlteracoes: true }`                              |
| `POST /api/autosync/commit`                  | `{ caminho, mensagem? }`                                   | Commit sem push                                                                   |
| `POST /api/autosync/push`                    | `{ caminho }`                                              | Push do que já foi commitado                                                      |
| `POST /api/autosync/sincronizar`             | `{ caminho?, mensagem? }`                                  | Commit e push; sem `caminho`, `sync --all`                                        |
| `POST /api/autosync/merge-request`           | `{ caminho, titulo?, destino?, origem? }`                  | Merge Request no GitLab                                                           |
| `POST /api/autosync/terminal`                | `{ caminho }`                                              | `204` — terminal aberto na pasta; nenhum comando é rodado                         |
| `GET /api/autosync/historico`                | `?caminho=&limite=20`                                      | `{ commits }`                                                                     |
| `GET /api/autosync/log`                      | `?limite=200`                                              | `{ linhas }` do `autosync.log`                                                    |
| `GET /api/autosync/diagnostico`              | `?rede=true`                                               | Saída do `doctor`                                                                 |
| `GET /api/autosync/gitlab`                   |                                                            | `{ host, tokenDefinido }` — o token nunca volta                                   |
| `PUT /api/autosync/gitlab`                   | `{ host, token? }`                                         | Grava host e token nas variáveis do usuário; sem `token`, mantém o gravado        |
| `DELETE /api/autosync/gitlab`                |                                                            | Apaga o token e mantém o host; devolve `{ host, tokenDefinido }`                  |

`caminho` precisa ser absoluto, com até 400 caracteres, e já conhecido: estar no
autosync ou no cadastro de um cliente (para `tipo: 'root'`, vale também a pasta-mãe de
um repositório de cliente). Respostas de ação trazem `{ saida }` com o texto do CLI.
Códigos: `400` entrada inválida, `404` pasta inexistente, `409` pacote do autosync
indisponível (sem Release, Release sem os executáveis, fora do Windows) ou Git ausente
na instalação (`gitAusente: true`, `urlDoGit`), `502` o CLI rodou e falhou (a mensagem é a saída dele, e
`sugestoes` traz, para cada erro reconhecido, `{ explicacao, comandos, acao? }`),
`503` autosync não instalado (`naoInstalado: true`) ou, no `terminal`, nenhum
terminal abriu.

As rotas de `gitlab` gravam `GIT_AUTOSYNC_GITLAB_HOST` e `GIT_AUTOSYNC_GITLAB_TOKEN`
nas variáveis de ambiente do usuário do Windows, de onde o Git AutoSync as lê. O
`host` vai sem protocolo nem caminho (`gitlab.empresa.com.br`, com porta opcional), e
o `token` tem até 500 caracteres, sem espaço. `PUT` sem token, e sem nenhum gravado,
responde `400`. Fora do Windows, a gravação responde `400` pedindo para definir as
duas variáveis no perfil do shell.

## Kanban dos projetos

Cada projeto do cliente tem quantos kanbans precisar. Um kanban nasce de um documento
de escopo (`.docx`, `.pdf`, `.md` ou `.txt`, até 20 MB, em base64 no JSON), que o
assistente de IA de **Configurações** decompõe em tarefas, ou vazio, para as tarefas
serem lançadas à mão. Os dados ficam no `sankhya.db`; o documento original, em
`kanbans/<cliente>/` na pasta de dados.

| Método e rota                                         | Corpo / query                                         | O que faz                                                               |
| ----------------------------------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------------- |
| `GET /api/clientes/:id/kanbans`                       |                                                       | `{ demandas, tarefas }` de todos os projetos do cliente, e as órfãs     |
| `POST /api/clientes/:id/kanbans`                      | `{ projetoId, nome?, pasta?, documento?, analisar? }` | `201` — kanban criado; com `analisar`, a análise já começa              |
| `PUT /api/kanban/demandas/:idDemanda`                 | `{ nome?, projetoId?, pasta? }`                       | Renomeia, troca a pasta ou vincula a outro projeto do cliente           |
| `DELETE /api/kanban/demandas/:idDemanda`              |                                                       | `204` — apaga o kanban com as tarefas, o histórico e o documento        |
| `PUT /api/kanban/demandas/:idDemanda/documento`       | `{ nome, conteudoBase64, analisar? }`                 | Anexa ou troca o documento; as tarefas ficam                            |
| `DELETE /api/kanban/demandas/:idDemanda/documento`    |                                                       | Tira o documento e mantém o quadro                                      |
| `GET /api/kanban/demandas/:idDemanda/documento`       | `?baixar=1` força o download                          | O original, com `nosniff` e `no-store`; texto sai como `text/plain`     |
| `GET /api/kanban/demandas/:idDemanda/documento/texto` |                                                       | `{ nome, tipo, texto }` extraído (vazio no PDF digitalizado)            |
| `POST /api/kanban/demandas/:idDemanda/analisar`       |                                                       | `202` — análise em segundo plano; a tela acompanha a `situacao`         |
| `POST /api/kanban/demandas/:idDemanda/tarefas`        | `{ titulo, descricao?, grupo?, tipo?, estado?, ... }` | `201` — tarefa criada, no `estado` pedido (padrão: a primeira coluna)   |
| `POST /api/kanban/tarefas`                            | os mesmos, com `clienteId?` e `projetoId?`            | `201` — tarefa no quadro do cliente e projeto, criado se faltar         |
| `PUT /api/kanban/tarefas/:idTarefa`                   | os mesmos campos, todos opcionais                     | Tarefa atualizada; com `clienteId`, vai para o quadro dele e do projeto |
| `POST /api/kanban/tarefas/:idTarefa/mover`            | `{ estado, indice? }`                                 | Leva para a coluna, na posição `indice` (ausente, vai para o fim)       |
| `DELETE /api/kanban/tarefas/:idTarefa`                |                                                       | `204` — tarefa excluída                                                 |
| `GET /api/kanban`                                     |                                                       | `{ demandas, tarefas }` de todos os clientes e do Interno               |
| `GET /api/kanban/cadastros`                           |                                                       | `{ colunas, tipos }`, cada item `{ chave, nome }`, na ordem do quadro   |
| `POST /api/kanban/colunas` e `/tipos`                 | `{ nome }`                                            | `201` — `{ chave, nome }`; a chave nasce do nome e não muda             |
| `PUT /api/kanban/colunas/:chave` e `/tipos/:chave`    | `{ nome }`                                            | Renomeia; a chave e os cards ficam                                      |
| `DELETE /api/kanban/colunas/:chave` e `/tipos/:chave` |                                                       | `204`; em uso, `409` com `{ mensagem, tarefas }` (os cards que impedem) |
| `PUT /api/kanban/ordem-das-colunas`                   | `{ chaves }`                                          | Todas as chaves na ordem nova; as colunas na ordem gravada              |
| `GET /api/kanban/fluxo`                               | SSE                                                   | `event: kanban` a cada mudança num kanban; `event: cadastros` nos dois  |
| `GET /api/kanban/transicoes`                          | `?clienteId=&desde=`                                  | `{ transicoes }`: histórico de colunas, em ordem cronológica            |

`nome` ausente vale o nome do arquivo sem extensão ou, sem documento, o do projeto.
`pasta` é onde o arquivo JSON das tarefas será criado; vazia, fica para depois, e
informada precisa ser um caminho absoluto que já existe. `documento` é
`{ nome, conteudoBase64 }`; o `.doc` do Word antigo é recusado. A tarefa tem ainda
`estimativaHoras`, `prioridade` (`alta`, `media` ou `baixa`), `criteriosDeAceite` e
`notas`; `tipo` é a chave (ou o nome) de um tipo do cadastro, e valor desconhecido fica
vazio, sem tipo. Sem `clienteId`, a tarefa vai para o quadro Interno.

A tarefa aceita também `checklist`, a lista de verificação: até 50 itens
`{ texto, feito }`, com até 300 caracteres no texto; itens sem texto são descartados.
O fluxo `/api/kanban/fluxo` avisa toda mudança num kanban — da tela, do MCP, do arquivo
de tarefas ou da análise da IA —, e é por ele que o painel relê o cliente aberto.

As colunas (`estado`) são as do cadastro, iguais para todos os quadros: o banco começa
com `backlog`, `a_fazer`, `em_andamento`, `em_revisao` e `concluido`. A primeira recebe
as tarefas novas e as da IA; a última conta como concluída. Coluna com card não se
exclui, nem a última que sobrar. A `situacao` do kanban é `sem-documento`, `enviado`,
`analisando`, `analisado` ou `falhou` (com o motivo em `erro`). Reanalisar troca só as
tarefas que continuam na primeira coluna: o que já mudou de coluna fica. Durante a análise, analisar de
novo, trocar ou tirar o documento e excluir o kanban respondem `409`.

### Arquivo de tarefas e MCP

| Método e rota                               | Corpo / query                 | O que faz                                                         |
| ------------------------------------------- | ----------------------------- | ----------------------------------------------------------------- |
| `PUT /api/kanban/demandas/:idDemanda/mcp`   | `{ ligado }`                  | Libera (ou tira) o kanban para agentes pelo servidor MCP          |
| `GET /api/mcp/configuracao`                 |                               | `{ nome, command, args, env, mcpServers }` para colar no agente   |
| `GET /api/mcp/kanbans`                      |                               | `{ estados, kanbans }` liberados, com cliente, projeto e contagem |
| `GET /api/mcp/kanbans/:id`                  |                               | Resumo do escopo e todas as tarefas do kanban liberado            |
| `GET /api/mcp/mudancas`                     | `?desde=` (ISO) `&kanbanId=`  | `{ agora, tarefas, transicoes }` alteradas depois do cursor       |
| `POST /api/mcp/tarefas/:id/mover`           | `{ estado, indice? }`         | Move a tarefa; aceita o código ou o rótulo da coluna              |
| `POST /api/mcp/tarefas/:id/lista`           | `{ texto, feito?, posicao? }` | `201` — item novo na lista de verificação (sem posição, no fim)   |
| `PUT /api/mcp/tarefas/:id/lista/:indice`    | `{ texto?, feito? }`          | Altera o texto, a marcação ou os dois                             |
| `DELETE /api/mcp/tarefas/:id/lista/:indice` |                               | Exclui o item; os seguintes sobem uma posição                     |
| `PUT /api/mcp/tarefas/:id/notas`            | `{ notas, acrescentar? }`     | Acrescenta às notas (ou substitui, com `acrescentar: false`)      |
| `POST /api/mcp/kanbans/:id/tarefas`         | `{ titulo, ... }`             | `201` — tarefa nova, sempre no Backlog                            |

Kanban não liberado, e tarefa dele, respondem `404` nas rotas `/api/mcp/*`: a trava é
do servidor, não do processo MCP. As rotas exigem o token do shell como as demais; o
servidor MCP (`src/mcp/servidorMcp.ts`) o lê do arquivo apontado em
`HUB_SNK_TOKEN_FILE` e o manda no cabeçalho `x-hub-token`.

`pasta` preenchida liga o arquivo de tarefas: o HUB SNK cria a subpasta `Tarefas` e
grava nela `<projeto>.json` (com o nome do kanban junto, se outro do mesmo projeto já
usa o nome). Nas respostas, o kanban traz `arquivo` com `{ caminho, sincronizadoEm,
importadoEm, mudancasImportadas, gitignore, erro }`.

## Integração com o Sankhya e com o aplicativo desktop

Estas rotas dependem do shell desktop (Electron): quem tem a sessão do Sankhya e o
cofre das credenciais é ele, e o backend fala com ele pela ponte local
`127.0.0.1:4103` (`src/sankhya/ponteDoDesktop.ts`; o login passa por `POST /browser/entrar/<sistema>`, e o vencimento
da sessão do SankhyaOm por `GET /browser/vencimento/sankhya-erp`, que responde `{ venceEm }`). Com o backend rodando sozinho
(`npm run dev`, sem o aplicativo aberto), elas respondem
`503 { "mensagem": "...", "shellIndisponivel": true }`. Com o aplicativo aberto mas sem
resposta dentro do prazo da rota, a resposta é `504 { "mensagem": "..." }`, sem
`shellIndisponivel`: o aplicativo está no ar, só não terminou a tempo.

| Método   | Rota                                        | Resposta                                                                                                                                                                                                           |
| -------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET`    | `/api/sankhya/shell`                        | `200` — `{ "disponivel": true }` quando o aplicativo desktop responde                                                                                                                                              |
| `GET`    | `/api/sankhya/credenciais`                  | `200` — estado das credenciais do ERP e do Experience, sem senha                                                                                                                                                   |
| `GET`    | `/api/sankhya/id/senha`                     | `200` — `{ senha }` do Experience em claro, para a aba Sankhya mostrar                                                                                                                                             |
| `POST`   | `/api/sankhya/id`                           | `200` — Sankhya ID gravado no cofre do aplicativo (`{ usuario, senha }`; só o e-mail é obrigatório)                                                                                                                |
| `DELETE` | `/api/sankhya/id`                           | `200` — Sankhya ID e sessões removidos, depois do logoff do SankhyaOm e do Experience                                                                                                                              |
| `POST`   | `/api/sankhya/navegador/entrar/:sistema`    | `200` — abre a janela "Entrar — SankhyaOm" ou "Entrar — Experience" e espera o usuário terminar o login (código do app autenticador ou código por e-mail, até 5 minutos); `409` quando não termina                 |
| `POST`   | `/api/vault/pastas`                         | `200` — `{ pastas, sugerida }`, as pastas de cliente do Vault (`{ mount, pasta }`) e a mais parecida com `{ cliente }`; sem sessão do Vault, abre o login no aplicativo e espera; `409` quando o login não termina |
| `POST`   | `/api/vault/banco`                          | `200` — o banco lido do Vault (`{ mount, pasta, ambiente: prd \| tst }`), sem gravar; `404` segredo inexistente; `409` sessão do Vault expirada; `422` segredo sem algum campo                                     |
| `GET`    | `/api/agenda/estado`                        | `200` — quantos recursos e eventos há no snapshot e quando foi importado                                                                                                                                           |
| `GET`    | `/api/agenda/eventos?de=&ate=`              | `200` — `{ eventos }` do snapshot no período, de todos os parceiros                                                                                                                                                |
| `GET`    | `/api/clientes/:id/agenda-eventos?de=&ate=` | `200` — `{ eventos }` do snapshot no período, só dos parceiros do cliente                                                                                                                                          |
| `POST`   | `/api/agenda/consultar`                     | `200` — consulta a Agenda de Recursos do usuário (`{ de, ate }`), mês a mês, e importa; `400` sem CODUSU configurado                                                                                               |
| `GET`    | `/api/agenda/situacao-do-dia?codparc=&dia=` | `200` — sem tarefa, tarefa aberta ou OS lançada no Experience naquele dia                                                                                                                                          |
| `GET`    | `/api/agenda/cobranca`                      | `200` — `{ decisoes }`, a decisão de cobrança de cada evento, por identificação                                                                                                                                    |
| `PUT`    | `/api/agenda/cobranca`                      | `204` — grava a decisão (`{ identificacao, modo, gestorConfirmadoId? }`); `cobrar` a apaga; `400` em `com-gestor` sem `gestorConfirmadoId`                                                                         |
| `GET`    | `/api/agenda/solicitacoes/:codigo/gestor`   | `200` — `{ codigoDaDs, solicitante, gestor, motivo }`, para confirmar a cópia ao gestor; `404` DS inexistente                                                                                                      |
| `POST`   | `/api/os/consultar`                         | `200` — `{ itens, buscadoEm }`, as OS do usuário no período (`{ de, ate }`), em todos os projetos                                                                                                                  |
| `POST`   | `/api/clientes/:id/os-consultar`            | `200` — as mesmas OS, só as das empresas do cliente                                                                                                                                                                |

`:sistema` é `sankhya-erp` ou `sankhya-experience`; outro valor responde `404`.
A janela de `navegador/entrar` abre sozinha só quando uma ação do usuário esbarra na sessão
caída. Ação do usuário é a requisição que o painel marca com o cabeçalho
`x-hub-acao-do-usuario: 1` (ou `?acaoDoUsuario=1`, no anexo da DS); sem a marca, o backend
trata a chamada como segundo plano, avisa o shell com `x-hub-segundo-plano: 1`, e nenhuma
janela abre. Sem o Sankhya ID salvo, o shell não abre janela e pede, uma vez, que ele seja
configurado (`POST /api/sistema/sankhya-id-ausente`, só o shell, `{ sistema }`, 204).
Datas vão sempre no formato `YYYY-MM-DD`, e fora dele a resposta é `400`.

As rotas de eventos leem só o snapshot gravado pelo `consultar` e respondem mesmo
sem o aplicativo aberto. Na versão por cliente, e também na das OS, o cliente
é casado com o Sankhya pelo nome: o do cadastro e os `nomesCompletos`, sem
vínculo por CODPARC. Nas OS, com `nomesCompletos` preenchido vale só a lista. Na
agenda, sem nenhum parceiro casado, a resposta é
`{ "eventos": [], "semParceiroCasado": true }`.

As OS são consultadas ao vivo no Experience, sem nada gravado, com o
`experiencePersonId` descoberto na captura da sessão. Sem ele, a resposta é
`400` com `codigoDeUsuarioAusente: true`. Sessão do Experience vencida, aqui e
nas rotas da agenda, responde `409` com `sessaoExpirada: true`. O `consultar` da
agenda também responde `502` quando o Sankhya devolve algo fora do formato
esperado.

### Rotas que só o aplicativo desktop chama

Estas exigem o token no cabeçalho `x-hub-token` — o cookie do painel não basta.
A tela não tem acesso ao valor, então nem o próprio painel consegue chamá-las.
Sem o arquivo, a resposta é `503`; com o token errado, `401`.

| Método   | Rota                                             | Resposta                                                                                                                                                                               |
| -------- | ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`    | `/api/healthz`                                   | `200` — `{ "ok": true }`. Não exige token: é a sonda de vida do shell                                                                                                                  |
| `POST`   | `/api/sistema/encerrar`                          | `202` — fecha as conexões e o SQLite e encerra o processo                                                                                                                              |
| `POST`   | `/api/sankhya/desktop/sessao/sankhya-experience` | `200` — guarda em memória o JWT da guia Experience (`{ usuario, token, expira? }`)                                                                                                     |
| `DELETE` | `/api/sankhya/desktop/sessao/sankhya-experience` | `200` — esquece a sessão (logout na guia)                                                                                                                                              |
| `POST`   | `/api/sistema/sankhya-precisa-do-usuario`        | `204` — o login parou no usuário (`{ sistema, motivo: codigo \| google \| vencida, desde }`) e vira uma notificação com o botão Entrar, uma por sistema e pedido; `400` corpo inválido |
| `POST`   | `/api/clientes/:id/bases/:idBase/senha`          | `200` — `{ "senha": "..." }`, para o login automático da guia daquela base                                                                                                             |

## Aviso de versão nova

`GET /api/sistema/atualizacao` consulta a última release do repositório na API
pública do GitHub e compara a tag com a versão do `package.json`:

```json
{
  "versaoInstalada": "1.0.0",
  "ultimaVersao": "v1.1.0",
  "atualizacaoDisponivel": true,
  "url": "https://github.com/CarlosSimao/hub-snk/releases/tag/v1.1.0"
}
```

Fica separada de `/api/sistema/versao` porque depende da rede: a versão em uso é
leitura local e instantânea, e o rodapé não deve esperar o GitHub para exibi-la.

Sem internet, sem release publicada ou com a resposta fora do formato esperado,
`ultimaVersao` e `url` vêm nulas e `atualizacaoDisponivel` é `false` — nunca um
erro. A comparação é estrita e ignora pré-lançamento: versão local à frente da
publicada (quem desenvolve) e tags como `v1.1.0-beta.1` não geram aviso.

A resposta do GitHub fica em cache por seis horas, e uma falha por quinze
minutos. A API anônima permite 60 requisições por hora por IP, e sem cache a
consulta sairia a cada abertura da tela.

## Corpos

Cliente:

```json
{ "nome": "Indústria Alfa" }
```

Base:

```json
{
  "url": "https://erp.alfa.com.br:8180/mge",
  "tipo": "producao",
  "usuario": "admin",
  "senha": "..."
}
```

Banco de dados:

```json
{
  "sgbd": "oracle",
  "identificadorOracle": "service-name",
  "host": "192.168.0.10",
  "porta": 1521,
  "nomeDoServico": "ORCL",
  "usuario": "system",
  "senha": "..."
}
```

`sgbd` aceita `oracle` ou `sqlserver`; `identificadorOracle` aceita
`service-name` ou `sid` e só tem efeito no Oracle. Os dois são opcionais e,
ausentes, valem `oracle` e `service-name`. `nomeDoServico` guarda o service name
ou o SID no Oracle e o nome do database no SQL Server.

Cada base tem no máximo um banco, por isso o `PUT` faz as duas coisas: vincula
quando não existe e substitui quando existe. `porta` aceita número ou texto
numérico e precisa ficar entre 1 e 65535. O `DELETE` é idempotente — desvincular
uma base que já está sem banco também responde `204`.

Repositório:

```json
{
  "url": "https://github.com/grupo/projeto",
  "caminhoLocal": "C:\\Workspace\\projeto"
}
```

`caminhoLocal` é obrigatório e precisa ser um caminho absoluto. Não exige que a
pasta exista no momento do cadastro — o repositório pode ainda não ter sido
clonado. A ausência da pasta só aparece ao tentar abri-la.

Configuração do MCP, a mesma nos repositórios de cliente e nas bases locais:

```json
{
  "SANKHYA_DB_HOST": "192.168.0.10",
  "SANKHYA_DB_PORT": 1521,
  "SANKHYA_DB_SERVICE_NAME": "ORCL",
  "SANKHYA_DB_USER": "system",
  "SANKHYA_DB_PASSWORD": "..."
}
```

Todas as chaves são obrigatórias. O arquivo é regravado inteiro, e qualquer
outra linha que já estivesse nele é mantida no fim. O mesmo objeto vai em `mcp`
no `PUT /api/configuracao`, obrigatório quando `caminhoDoSchemaMcp` não está em
branco; ali o `.env` é gravado antes da configuração, e pasta inexistente
responde `404` sem salvar nada.

Nomes completos do cliente:

```json
{ "nomesCompletos": ["Indústria Alfa Ltda", "Alfa Indústria e Comércio S.A."] }
```

São as razões sociais do cliente no Sankhya, e o único vínculo dele com a
agenda e as OS. Vale até 20 nomes, e `[]` apaga a lista.

Projeto:

```json
{ "nome": "Implantação do WMS" }
```

Projetos agrupam anotações e links próprios. As anotações seguem o corpo das do
cliente (`{ anotacoes }`, até 5000 caracteres), e os links, o do link do cliente
(`{ nome, url }`).

`tipo` aceita apenas `producao`, `teste` ou `outro`. Toda `url` precisa ser
`http` ou `https` válida — endereços SSH (`git@host:grupo/projeto.git`) são
recusados. A `senha` não é aparada: espaço nas pontas pode fazer parte dela.

Importação de cadastros:

```json
{
  "clientes": [
    {
      "nome": "Indústria Alfa",
      "bases": [
        {
          "url": "https://erp.alfa.com.br:8180/mge",
          "tipo": "producao",
          "usuario": "admin",
          "senha": "...",
          "bancoDeDados": {
            "sgbd": "oracle",
            "identificadorOracle": "service-name",
            "host": "192.168.0.10",
            "porta": 1521,
            "nomeDoServico": "ORCL",
            "usuario": "system",
            "senha": "..."
          },
          "substituir": false
        }
      ]
    }
  ]
}
```

O cliente é resolvido pelo nome: cadastro existente é reaproveitado, nome inédito
vira cliente novo. `bases` pode ser vazio — o arquivo carrega o cliente mesmo sem
base exportada. Dentro do cliente, a URL identifica a base: URL inédita entra e
URL já cadastrada só muda com `substituir: true`.

A substituição sobrescreve apenas o que o corpo trouxe. `bancoDeDados` ausente e o
par `usuario`/`senha` inteiro em branco preservam o que já estava gravado, porque
o arquivo de exportação omite o que não foi marcado na tela, e campo não exportado
não é campo apagado. A resposta traz a contagem do que aconteceu:

```json
{ "clientesCriados": 1, "basesCriadas": 2, "basesSubstituidas": 1, "basesIgnoradas": 3 }
```

O lote é tudo ou nada, como as outras importações, e vale até 300 clientes e 600
bases por chamada.

### Lembrete

```json
{
  "resumo": "Relatório de horas",
  "texto": "Enviar o relatório de horas",
  "tipo": "recorrente",
  "dataHora": "",
  "expressaoCron": "0 17 * * 5",
  "clienteId": "4fb3993a-f8b3-4e9a-be7d-c79556fa78e5",
  "projetoId": null,
  "enviarEmail": true,
  "contatoIds": ["0d6f3c2e-8a41-4b7e-9c55-1e2f3a4b5c6d"],
  "ativo": true
}
```

`resumo` (até 120 caracteres) e `texto` (até 1000) são obrigatórios. `tipo` é
`unico` ou `recorrente`. O `unico` exige `dataHora` em ISO 8601 **com fuso** —
`2026-10-01T12:00:00.000Z` ou `2026-10-01T09:00:00-03:00`; data sem fuso
(`2026-10-01T09:00`) responde `400` com "Data e hora inválidas.". O `recorrente`
exige `expressaoCron`, cinco campos. `projetoId` exige `clienteId`, e o projeto
precisa ser daquele cliente. `contatoIds` são os contatos em cópia no e-mail do
lembrete: com `enviarEmail`, cada um precisa existir, ter e-mail e, com
`clienteId` preenchido, ser sem cliente ou daquele cliente — senão, `400`.
Ausentes, `contatoIds` vale `[]`, `enviarEmail` vale `false` e `ativo`, `true`.

### Contato

```json
{
  "nome": "Ana Souza",
  "cargo": "Coordenadora de TI",
  "telefone": "(11) 99999-0000",
  "email": "ana@cliente.com.br",
  "clienteId": "4fb3993a-f8b3-4e9a-be7d-c79556fa78e5",
  "gestorId": "7a2e9c41-5b3d-4f8a-9e10-2c6b8d4f1a37",
  "gerente": false
}
```

Só o `nome` é obrigatório (até 120 caracteres); `cargo` vai até 120, `telefone`
até 40 e `email`, quando preenchido, precisa ser um endereço válido. `clienteId` é
opcional — `null` é o contato sem cliente — e precisa existir no cadastro. Os
dois erros respondem `400`.

`gestorId` e `gerente` são opcionais: ausentes, o cadastro nasce sem gestor e desmarcado,
e a alteração mantém o que está gravado. Gestor que não existe, o próprio contato ou um
subordinado dele respondem `400`. Quem vira gestor fica com `gerente` ligado.

### SMTP

`smtp` e `alertaDaAgenda` vão no mesmo `PUT /api/configuracao` do resto da
configuração. Ausentes, o que está gravado é preservado.

```json
{
  "smtp": {
    "host": "smtp.office365.com",
    "porta": 587,
    "seguranca": "starttls",
    "usuario": "voce@empresa.com.br",
    "senha": "...",
    "remetente": "voce@empresa.com.br",
    "destinatario": "voce@empresa.com.br"
  },
  "alertaDaAgenda": {
    "ativo": true,
    "intervaloHoras": 2,
    "incluirProximoDiaUtil": false,
    "diasUteisRetroativos": 5,
    "diasParaGerencia": 3,
    "repetirAteResolver": false,
    "enviarEmail": true,
    "contatoIdsEmCopia": ["3f1c..."]
  }
}
```

`seguranca` é `ssl`, `starttls` ou `nenhuma`. `intervaloHoras` é inteiro, de 1 a 24.
`diasUteisRetroativos` é inteiro, de 0 (desligado) a 10, e é opcional (ausente vale `0`).
`diasParaGerencia` é inteiro, em dias úteis de atraso, de 0 (desligado) até
`diasUteisRetroativos`, e é opcional (ausente vale `0`); valor maior responde `400` com
"Os dias para a gerência não podem passar dos dias úteis anteriores.". Sem `enviarEmail` ou
com `diasUteisRetroativos` em `0` a regra não se aplica: o valor fica guardado, sem efeito.
`contatoIdsEmCopia` vai até 50 ids e é opcional (ausente vale `[]`); id de contato excluído
ou sem e-mail é ignorado no envio.

### Assistente de IA

Também no `PUT /api/configuracao`, e preservado quando ausente:

```json
{ "assistenteDeIa": { "assistente": "claude", "modelo": "sonnet", "raciocinio": "high" } }
```

`assistente` é `auto` (o primeiro instalado), `claude`, `codex`, `opencode`, `gemini`
ou `cursor`. `modelo` vazio usa o padrão do assistente, e é ignorado no `auto`.
`raciocinio` é o nível de raciocínio do modelo — vai no `--effort` do Claude Code, no
`model_reasoning_effort` do Codex e no `--variant` do OpenCode; o Gemini CLI e o
Cursor não têm a opção. Vazio usa o padrão do modelo. Os níveis de cada modelo saem de
`GET /api/configuracao/assistentes-de-ia`, em `raciocinio` (`{ modelo: { niveis,
padrao } }`; a chave vazia é o modelo padrão do assistente).

### Nome, empresa, time, cargo e e-mail do usuário

Também no `PUT /api/configuracao`, e preservados quando ausentes:

```json
{
  "nomeDoUsuario": "Ana Souza",
  "empresaDoUsuario": "Acme",
  "timeDoUsuario": "Suporte",
  "cargoDoUsuario": "Consultora",
  "emailDoUsuario": "ana@acme.com"
}
```

Cada um vai até 120 caracteres (acima disso, `400`); o e-mail, se preenchido, precisa ser válido. Vazios são aceitos aqui, mas o
`POST /api/suporte/relatos` responde `400` — `Preencha em Configurações antes de enviar:
Nome do usuário, Empresa, Time, E-mail.`, com só os que faltam — enquanto algum dos quatro
estiver vazio. O cargo não entra nessa conta. Os valores seguem no `context` do relato
(`usuario`, `empresa`, `time`, `cargo`, `email`; o cargo só quando preenchido) e aparecem em
`GET /api/suporte/previa`. Nome, cargo, time e e-mail também vão no bloco **Cobrado por**
do e-mail do alerta da agenda, que responde (`Reply-To`) para o e-mail do usuário.

### Boas-vindas

`PUT /api/configuracao/boas-vindas` grava o respondido no assistente do primeiro uso e
liga `boasVindasConcluidas`. Os campos são obrigatórios, menos `cargoDoUsuario`, que
ausente vale vazio (os textos podem ir vazios), com as mesmas regras de tamanho e de
e-mail acima; as funcionalidades ocultas viram o preset do perfil. Responde a
configuração gravada.

```json
{
  "nomeDoUsuario": "Ana Souza",
  "empresaDoUsuario": "Acme",
  "timeDoUsuario": "Suporte",
  "cargoDoUsuario": "Consultora",
  "emailDoUsuario": "ana@acme.com",
  "perfil": "consultor",
  "terceiro": false
}
```

## Erros

Erros retornam `{ "mensagem": "..." }` com `400` (dados inválidos), `403`
(origem recusada), `404` (cadastro, pasta ou arquivo inexistente), `409`
(conflito), `502` (resposta inválida do Sankhya ou falha do SMTP) ou `503`
(recurso indisponível). O `503` também sai quando o aplicativo desktop não
responde — com `shellIndisponivel: true` — e cobre as rotas que
abrem programa da máquina — gerenciador de arquivos, terminal, IDE, seletor
de arquivo e de pasta, atalho, WildFly e Docker — quando o programa não existe ou não chega a
subir; a mensagem diz o que instalar. São
conflito o nome de cliente repetido, o par URL + usuário repetido nas bases do
mesmo cliente, a URL de repositório repetida no mesmo cliente, o nome de projeto
repetido no mesmo cliente e a URL de link repetida no mesmo cliente ou no mesmo
projeto. Nas bases, a
mesma URL pode aparecer várias vezes desde que o usuário mude — assim dá para
cadastrar um acesso de administração e outro de consulta na mesma base. Todas as
comparações ignoram maiúsculas e espaços nas pontas.
