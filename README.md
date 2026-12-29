# HUB SNK

[![Versão](https://img.shields.io/github/v/release/CarlosSimao/hub-snk?label=vers%C3%A3o)](https://github.com/CarlosSimao/hub-snk/releases)
[![Licença](https://img.shields.io/github/license/CarlosSimao/hub-snk)](LICENSE)

Hub local de cadastro de clientes, das bases e dos diretórios (com ou sem Git) de cada
um, com o SankhyaOm e o Experience abertos em guias do próprio aplicativo. Roda
na sua máquina, sem Docker, sem banco de dados e sem conta para criar.

O cadastro fica na sua máquina. Ele só sai dela se você ligar a cópia no seu próprio
Google Drive — veja [Backup](docs/funcionalidades.md#backup). O único envio de dados ao
mantenedor é o relato de problema, que leva seu nome, empresa, time e e-mail (de
Configurações), e só quando você clica em **Enviar**; ele vira uma issue num repositório
privado do GitHub, visível só ao mantenedor — veja
[Relato de problema](docs/manutencao.md#relato-de-problema).

É um aplicativo desktop (Electron) para Windows, Ubuntu (`.deb`) e Mac com chip Apple
(`.dmg`).

Funcionalidades e download também em
**[carlossimao.github.io/hub-snk](https://carlossimao.github.io/hub-snk/)**.

![Resumo do dia do HUB SNK, com a agenda de hoje, os lembretes e os repositórios com pendência](docs/img/resumo.png)

---

## Instalação

### Windows

Baixe o `HUB-SNK-Setup-<versão>.exe` na
[página de releases](https://github.com/CarlosSimao/hub-snk/releases) e rode.

- Instala só para o seu usuário, em `%LOCALAPPDATA%\Programs\HUB SNK`, **sem
  pedir administrador**.
- Não exige Node.js: o backend roda no Node que vem dentro do aplicativo.
- Cria os atalhos "HUB SNK" no menu Iniciar e na área de trabalho.
- O **Git AutoSync** (commit e push automáticos dos repositórios) não vem no
  instalador: tem licença própria. A aba **Git AutoSync** do painel o instala
  baixando da release do repositório dele, e exige o Git na máquina.

> O instalador não é assinado digitalmente. Na primeira execução, o SmartScreen
> pode mostrar _"O Windows protegeu o computador"_: clique em _Mais informações_ ›
> _Executar assim mesmo_.

### Ubuntu

Testado no Ubuntu 24.04. Baixe o `hub-snk-<versão>-amd64.deb` na
[página de releases](https://github.com/CarlosSimao/hub-snk/releases) e instale:

```bash
sudo apt install ./hub-snk-<versão>-amd64.deb
```

Depois abra o **HUB SNK** pelo menu de aplicativos. O pacote instala em `/opt/HUB SNK`
e traz o que o cofre de senhas precisa (o chaveiro do GNOME). Diferenças em relação ao
Windows:

- O **Git AutoSync** não aparece: ele só publica executáveis para Windows.
- No Ubuntu 24.04 o atalho global `Ctrl+Shift+Espaço` não funciona (o GNOME 46 não
  libera tecla global no Wayland). Cadastre em _Configurações_ › _Teclado_ › _Atalhos
  personalizados_ o comando `hub-snk-desktop --busca-rapida` com a combinação que
  preferir.
- Para desinstalar: `sudo apt remove hub-snk-desktop`. O cadastro não é apagado.

### Mac

Só Mac com chip Apple (M1 em diante). Baixe o `HUB-SNK-<versão>-arm64.dmg` na
[página de releases](https://github.com/CarlosSimao/hub-snk/releases), abra e arraste o
**HUB SNK** para Aplicativos.

O app não é assinado nem notarizado pela Apple (exige conta paga):

- A primeira abertura é bloqueada. Libere em _Ajustes do Sistema_ › _Privacidade e
  Segurança_ › _Abrir Mesmo Assim_, ou no Terminal:
  `xattr -dr com.apple.quarantine "/Applications/HUB SNK.app"`.
- Não há atualização automática: o Painel avisa da versão nova, e o `.dmg` novo é
  instalado por cima.
- A cada versão nova o macOS pergunta se o HUB SNK pode usar a chave _HUB SNK Safe
  Storage_, onde ficam as senhas: responda _Sempre Permitir_.
- O cadastro fica em `~/Library/Application Support/HUB SNK/dados`. O **Git AutoSync**
  não aparece.

### Primeiro uso

Na primeira abertura, um assistente de boas-vindas pergunta, em quatro passos rápidos:

- nome, empresa, time e e-mail, todos opcionais;
- o seu **perfil profissional** — Consultor, Analista, Gerente de Projetos ou
  Desenvolvedor —, que define as abas visíveis;
- se você tem login no SankhyaOm e no Experience. Quem não tem é **Terceiro**: some
  o que depende deles (Sankhya ID, Agenda, OS e as guias dos dois sistemas).

Tudo pode ser mudado depois em _Configurações_ › _Geral_ e _Configurações_ › _Acessos_.
Com o cadastro vazio, o painel abre na aba **Clientes** e, para quem não é Terceiro,
com a aba **Sankhya** das Configurações já aberta.

### Atualizar e desinstalar

O HUB SNK se atualiza sozinho: procura versão nova ao abrir e a cada 6 horas,
baixa em segundo plano e avisa quando ela está pronta — clique no aviso, ou em
_Ajuda_ › _Reiniciar para atualizar_. Quem desligar _Ajuda_ › _Atualizar
automaticamente_ atualiza rodando o instalador da versão nova por cima. Para
desinstalar, use _Configurações_ › _Aplicativos_ › _HUB SNK_. Nos dois casos o cadastro não é
apagado; na desinstalação, se o Git AutoSync foi instalado pelo HUB SNK, o
instalador pergunta se ele sai junto.

---

## Como é o aplicativo

![Cadastro de um cliente, com a lista de clientes à esquerda e as bases de Produção e Teste](docs/img/cliente.png)

A janela tem guias no topo:

| Guia                | O que é                                                                                      |
| ------------------- | -------------------------------------------------------------------------------------------- |
| **Painel**          | O HUB SNK: Resumo do dia, clientes, bases, repositórios, ambiente local e agenda             |
| **SankhyaOm**       | O ERP, que entra sozinho pelo e-mail do Sankhya ID (o Google, quando pedido, é com você)     |
| **Experience**      | O Experience, com o mesmo login automático                                                   |
| Uma por base aberta | Cada base de cliente abre na sua própria guia, isolada das outras, com o login já preenchido |

Onde os links do cadastro abrem — bases, repositórios, links gerais e links de
projeto — é uma escolha só, na aba **Geral** das configurações: numa guia do HUB
SNK ou no navegador padrão do sistema. O padrão é a guia do HUB SNK, onde a base
já abre com o login preenchido. Detalhes em
[Onde os links abrem](docs/funcionalidades.md#onde-os-links-abrem).

O menu _Guias_ esconde e mostra cada guia. `Ctrl+F` busca um texto na guia que
está na tela, como no Chrome.

À esquerda fica a barra de comunicação, com o **WhatsApp Web**, o **Gmail**, o
**Google Chat**, o **Google Agenda** e o **Google Meet** abertos num painel por cima das
guias, cada um com o próprio login salvo. Entrar numa reunião abre a chamada numa janela
própria, uma por reunião.

Fechar a janela não encerra o aplicativo: ele fica na bandeja do Windows, perto
do relógio, ou no ícone do canto superior direito, no Linux. Para sair, use _Hub_ ›
_Sair_ ou o menu do ícone (botão direito, no Windows).

---

## Configuração

O aplicativo não precisa de configuração: porta, endereço e pasta de dados são
fixos. Para quem desenvolve ou precisa mudar alguma coisa, estas variáveis de
ambiente valem antes de abrir o aplicativo:

| Variável                      | Padrão                               | O que faz                                                                      |
| ----------------------------- | ------------------------------------ | ------------------------------------------------------------------------------ |
| `HUB_DADOS_DIR`               | `%LOCALAPPDATA%\HubSnk\dados`        | Onde o cadastro é gravado                                                      |
| `SANKHYA_HUB_URL`             | `http://127.0.0.1:4100`              | Endereço do backend. A porta daqui é a porta em que o aplicativo o sobe        |
| `SANKHYA_DESKTOP_BRIDGE_PORT` | `4103`                               | Porta da ponte que o backend chama no aplicativo (cofre, agenda)               |
| `SANKHYA_HUB_BACKEND`         | `gerenciado`                         | `externo` faz o aplicativo usar um backend que já esteja no ar (`npm run dev`) |
| `SANKHYA_ERP_URL`             | `https://skw.sankhya.com.br/mge/`    | Endereço da guia SankhyaOm                                                     |
| `SANKHYA_EXPERIENCE_URL`      | `https://experience.sankhya.com.br/` | Endereço da guia Experience                                                    |

Rodando só o backend (`npm run dev`, veja [Manutenção](docs/manutencao.md)),
valem `HUB_PORTA` (padrão `4100`), `HUB_HOST` (padrão `127.0.0.1`, e só aceita
loopback), `HUB_DADOS_DIR` (padrão `./dados-hub-snk`) e `HUB_SEM_TOKEN` (`1`
desliga a exigência do token na API, para usar o painel no navegador sem o
aplicativo aberto — só em desenvolvimento).

O backup é embutido: cópia no Google Drive e backup periódico numa pasta — veja
[Backup](docs/funcionalidades.md#backup).

---

## Segurança

O backend escuta só em `127.0.0.1`, e a razão é o que ele faz: devolve o
cadastro inteiro — senhas em texto puro incluídas — e abre programas do seu
computador (a IDE configurada, terminal, gerenciador de arquivos) a pedido de
quem chama a API. Um `HUB_HOST` fora do loopback é recusado na largada.

Toda a API exige o token que o aplicativo grava num arquivo da sua conta do
Windows, então outro programa da máquina — inclusive o de outro usuário do mesmo
computador — não lê o cadastro. O painel recebe o token do aplicativo sem nunca
vê-lo, e por isso só funciona dentro dele. O backend confere ainda se cada
requisição veio mesmo da própria máquina e recusa o resto — inclusive um site
aberto no seu navegador tentando falar com o programa. As rotas que só o
aplicativo chama (sessão do Experience, senha para o login automático,
encerramento) exigem o token no cabeçalho, que a tela não tem. Como as
conferências funcionam está em [docs/api.md](docs/api.md#autenticação).

O Sankhya ID (o e-mail, que vale para o SankhyaOm e para o Experience, e a senha, que só o
Experience usa: o SankhyaOm entra pela conta Google) fica no cofre do sistema operacional,
cifrado pelo aplicativo — nunca em texto puro.

---

## Onde ficam os dados

Tudo o que você cadastra fica em `%LOCALAPPDATA%\HubSnk\dados` — ou onde o
`HUB_DADOS_DIR` apontar. São o cadastro de clientes, a configuração global, as
bases e bancos da própria máquina, os lembretes, as notificações e o `sankhya.db`
com a Agenda de Recursos.

Os logs do aplicativo ficam em `%APPDATA%\HUB SNK\log` (`desktop.log` e
`backend.log`). O formato dos arquivos de dados está em
[docs/formato-dos-dados.md](docs/formato-dos-dados.md).

---

## Funcionalidades

| O quê                          | Resumo                                                                                                                                                                                                |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Cadastro de clientes**       | Bases do ERP com usuário, senha e banco vinculado, diretórios (com ou sem Git), links avulsos, projetos e anotações livres                                                                            |
| **Guias do Sankhya**           | SankhyaOm e Experience dentro do aplicativo; cada base de cliente numa guia isolada, com usuário e senha preenchidos                                                                                  |
| **Agenda de Recursos**         | Lida por uma janela oculta que loga no SankhyaOm sozinha; lança a OS do dia no Experience e ocorrências (férias, folga) no ERP; mostra a Solicitação de Serviços (DS) citada no evento, com os anexos |
| **Resumo do dia**              | A tela inicial do Painel: agenda de hoje, lembretes do dia, repositórios com pendência e OS não concluídas, cada item com seu atalho                                                                  |
| **Notificações**               | Sino do topo e aviso do Windows, com som e e-mail opcional: evento da agenda sem tarefa no Experience e lembretes                                                                                     |
| **Lembretes**                  | Aba própria no menu: numa data ou recorrentes (cron), ligados a um cliente ou projeto, com aviso e e-mail opcional                                                                                    |
| **Kanban**                     | Quadro por projeto e por cliente, mais um Kanban geral; colunas e tipos cadastráveis; a IA gera as tarefas do escopo. JSON, MCP e publicação no Trello                                                |
| **Importação de favoritos**    | Transforma favoritos do Chrome, Edge, Opera, Firefox ou Safari em bases, deduzindo Produção ou Teste do nome                                                                                          |
| **Botões do diretório**        | Abrem a pasta, o terminal, a IDE configurada e o assistente de IA (num terminal novo); e editam o `.sankhya-mcp.env` do MCP Claude                                                                    |
| **Busca rápida**               | `Ctrl+K` no aplicativo ou `Ctrl+Shift+Espaço` em qualquer programa: acha cliente, base, repositório, link, contato ou atalho e abre                                                                   |
| **Buscar na página**           | `Ctrl+F` em qualquer guia, inclusive no Experience e no SankhyaOm: destaca as ocorrências e anda entre elas, como no Chrome                                                                           |
| **Comunicação**                | WhatsApp Web, Gmail, Google Chat, Google Agenda e Meet na barra lateral; o contato abre a conversa ou um e-mail do HUB SNK                                                                            |
| **Atalhos**                    | Lista de programas da sua máquina, iniciados com um clique pelo botão de raio, com busca a partir de seis cadastrados                                                                                 |
| **Bases locais (Local)**       | Ligam, param e reiniciam o WildFly da sua máquina, com a situação do serviço, o log ao vivo e o `.sankhya-mcp.env` da instalação                                                                      |
| **Bancos locais (Local)**      | Ligam, param e reiniciam o container Docker do banco (Oracle ou SQL Server), conferindo se ele responde login com as credenciais cadastradas                                                          |
| **Criar em container (Local)** | Sobe no Docker o WildFly, o banco ou os dois com a base modelo do Sankhya, escolhendo a porta livre e cadastrando sozinho                                                                             |
| **Diagnóstico Git**            | Selo por diretório com Git, com a branch e a pendência mais grave — commit faltando, conflito, segredo rastreado —, atualizado sozinho                                                                |
| **Git AutoSync**               | Opcional, instalado pela aba Git AutoSync: commit e push automáticos, também na seção AutoSync da aba Diretórios do cliente                                                                           |
| **Telas Flash**                | _Hub_ › _Compatibilidade com Flash (Ruffle)_ abre as telas Flex legadas do SankhyaOm, que pedem o Flash Player                                                                                        |
| **Inspetor de campos**         | _Hub_ › _Inspetor de campos do Sankhya_: clique direito num campo mostra tabela, coluna, opções e objetos do banco; o Raio-x etiqueta todos os campos da tela                                         |
| **Backup**                     | Cópia sempre atual no seu Google Drive e backup periódico numa pasta à sua escolha, com restauração pela tela                                                                                         |

As bases e os bancos locais ficam no botão **Local**, no topo do painel, ao lado
de _Clientes_: é o ambiente de desenvolvimento da sua própria máquina, separado do
cadastro dos clientes. Ligar o banco sobe o Docker antes, se ele estiver parado,
e parar o WildFly usa o desligamento limpo do próprio servidor, não um
encerramento forçado.

Cada uma em detalhe, com as regras, em
[docs/funcionalidades.md](docs/funcionalidades.md).

> O backup leva os dados **como estão no disco**, e o cadastro guarda as senhas das
> bases e dos bancos em texto puro. Confira se a pasta do backup e a pasta "HUB SNK"
> do Drive não estão compartilhadas com ninguém.

---

## Solução de problemas

| Sintoma                                                                                                                                                                           | O que fazer                                                                                                                                                                                                                                                                      |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| _"HUB SNK — o backend não subiu"_ ao abrir                                                                                                                                        | Com _"A porta 4100 já está em uso por outro programa, que não é o backend do HUB SNK"_, feche esse programa e abra o HUB SNK de novo: o aplicativo não usa um backend que não é dele. Sem essa frase, o backend falhou, e as últimas linhas estão na mensagem e em `backend.log` |
| _"HUB SNK — a ponte com o backend não abriu"_ ao abrir                                                                                                                            | A porta 4103 está ocupada por outro programa. Sankhya ID, Agenda e login automático ficam indisponíveis até você fechar esse programa e abrir o HUB SNK de novo                                                                                                                  |
| O painel não carrega nada e o log do backend mostra _"Requisição sem token válido recusada"_                                                                                      | O painel foi aberto fora do aplicativo, num navegador comum. Ele só funciona dentro do HUB SNK, que entrega o token da API à guia Painel                                                                                                                                         |
| A agenda diz que o login automático falhou ou que não há Sankhya ID salvo                                                                                                         | Em Configurações › Sankhya, confira o e-mail e clique em Entrar com Google (SankhyaOm) ou em Conectar (Experience) e digite o código na janela                                                                                                                                   |
| O sino avisa _"SankhyaOm pede o código do app autenticador"_, _"Experience pede o código enviado por e-mail"_, _"SankhyaOm pede o login do Google"_ ou _"A sessão do ... venceu"_ | O login novo pede o código (ou o Google pede a senha), que o HUB SNK nunca preenche. Clique em Entrar na notificação e faça o login na janela que abrir                                                                                                                          |
| O Sankhya ID diz _"o SankhyaOm agora entra pelo e-mail do Google"_                                                                                                                | O que está salvo não é um e-mail. Informe o seu e-mail em Configurações › Sankhya e clique em Entrar com Google                                                                                                                                                                  |
| O sino avisa _"Login automático do Sankhya suspenso"_, ou a guia Experience parou de logar sozinha                                                                                | O Experience recusou a senha salva duas vezes seguidas, e o login automático dele parou para não bloquear a conta. Confira a senha do Experience em Configurações › Sankhya e clique em Conectar: a janela abre sem a senha, e você digita a senha e o código                    |
| Os botões de Git não fazem nada                                                                                                                                                   | O `git` precisa estar no PATH. Confira com `git --version` num terminal novo                                                                                                                                                                                                     |
| Mensagem sobre esquema mais novo ao iniciar                                                                                                                                       | O cadastro foi gravado por uma versão mais nova do HUB SNK. Instale a versão mais recente                                                                                                                                                                                        |

Se não estiver na lista, [abra uma issue](https://github.com/CarlosSimao/hub-snk/issues/new/choose)
citando a versão que aparece no rodapé da tela, e sem colar senha, host,
usuário ou nome de cliente: o repositório é público.

---

## Documentação técnica

Nada disto é necessário para usar o HUB SNK.

- [Funcionalidades em detalhe](docs/funcionalidades.md) — cada recurso, com as regras
- [API HTTP](docs/api.md) — as rotas, os corpos aceitos e a conferência de origem
- [Formato dos arquivos de dados](docs/formato-dos-dados.md) — o envelope, o esquema e a migração
- [Distribuição](docs/distribuicao.md) — como o aplicativo desktop e o instalador são montados
- [Estrutura do código](docs/estrutura-do-codigo.md) — mapa dos arquivos
- [Manutenção](docs/manutencao.md) — modo de desenvolvimento, padrões do código, regra de versão, roteiro de teste e publicação
- [CHANGELOG](CHANGELOG.md) — o que mudou em cada versão

---

## Licença

[MIT](LICENSE) — use, altere e distribua à vontade, sem garantia nenhuma.
