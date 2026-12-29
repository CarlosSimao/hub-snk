# Changelog

Tudo que muda de uma versão para outra, escrito para quem usa o HUB SNK.

O formato segue o [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e a
numeração segue o [Versionamento Semântico](https://semver.org/lang/pt-BR/) — veja
em [Regra de versão](docs/manutencao.md#regra-de-versão) o que cada parte do
número significa aqui.

## [Não publicado]

## [2.39.1] - 2026-12-29

### Alterado

- **Novo destino dos relatos**: **Reportar problema ou sugerir** passa a enviar o relato ao
  novo serviço de suporte do HUB SNK, onde ele vira uma issue num repositório privado do
  GitHub, visível só ao mantenedor. O destino anterior foi desativado. O que segue no relato
  e a fila sem conexão não mudam.

## [2.39.0] - 2026-12-15

### Adicionado

- **Dois usuários na mesma base ao mesmo tempo**: cada um abre na própria guia, com a própria
  sessão, e o nome da guia leva o usuário. Trocar o usuário de um acesso no cadastro também abre
  outra guia, sem a sessão do usuário antigo.
- **Limpar sessão e recarregar**, no clique direito da guia de uma base ou de um link: apaga os
  cookies, o armazenamento e o cache só daquela guia.
- **`Ctrl+W` fecha a guia que está na tela** e **`Ctrl+Tab`** e **`Ctrl+Shift+Tab`** vão para
  a próxima e a anterior, mesmo com o cursor dentro da página. Painel, SankhyaOm e Experience
  não fecham.
- **Link para baixar o Web Connection**: quando o HUB SNK não o encontra ao clicar no **W**, o
  aviso leva à Central de Downloads da Sankhya, no navegador padrão.

### Corrigido

- **Senha recusada pelo Sankhya não é mais enviada de novo** a cada abertura da guia da base, o
  que podia bloquear o usuário. Um aviso do Windows avisa da recusa, e o preenchimento volta
  quando o usuário ou a senha muda no cadastro.

### Segurança

- **Sites abertos nas guias não usam mais câmera, microfone, localização nem notificação**, que
  eram liberados sem perguntar. Web Connection, copiar e colar e tela cheia continuam. Link que
  abre outro programa dentro de uma guia deixa de funcionar, menos os de e-mail (`mailto:`) e de
  telefone (`tel:`).

## [2.38.0] - 2026-12-11

### Adicionado

- **Guia que não carrega explica o motivo**: com a VPN desconectada, o servidor fora do ar
  ou sem internet, a guia mostra o que houve em português e **Tentar de novo**, no lugar da
  tela de erro do navegador ou de uma tela branca. Vale para todas as guias, os serviços da
  barra de comunicação e a reunião do Meet. Página que trava mostra _A página parou de
  responder_.
- **Quando o HUB SNK para de responder**, a guia Painel avisa e oferece **Reiniciar o HUB**,
  um aviso do Windows sai uma vez e o ícone da bandeja mostra o estado.
- **Estado na guia**: anel girando enquanto carrega, **!** vermelho quando não carregou e
  ponto âmbar no SankhyaOm ou no Experience quando o Sankhya pede o login de novo.
- **Download que falha aparece**: ponto vermelho no botão Downloads, aviso no canto com o
  nome do arquivo e **Tentar de novo** na lista, com o motivo.
- **Atualização com a situação no menu Ajuda**: _Verificando…_, _Baixando N%_, versão pronta
  ou _A atualização falhou_ com o motivo e **Tentar atualizar de novo**.

### Alterado

- **Barra de guias, menu ☰, lista de downloads e barra de busca no tema do Painel**: claro ou
  escuro, com contraste suficiente para leitura.
- **Teclado na barra de guias**: as setas andam entre as guias, `Enter` abre e `Delete` fecha
  uma guia de base, de link ou nova; o menu ☰ aberto pelo teclado já começa no primeiro item.
- **Recarregar gira enquanto a guia carrega de verdade**, e não meio segundo por clique.
- **Nada pisca, gira ou pulsa no aplicativo** com as animações do Windows desligadas.

## [2.37.0] - 2026-12-10

### Alterado

- **Selos de situação com o mesmo jeito em todo o painel**: sempre uma bolinha com texto, e só
  cinco cores com sentido — verde ok, âmbar atenção, vermelho erro, azul em andamento e cinza
  para desconhecido ou inativo. Os status de OS que não são Concluído nem Gerado deixaram o
  âmbar e o vermelho, e o selo do status da OS passou a levar a cor só na bolinha.
- **Tema claro mais legível**: texto verde, âmbar e vermelho dos selos, texto esmaecido, links
  e bolinhas ficaram mais escuros, com contraste suficiente para leitura. A cor da marca nos
  botões e no logo não mudou.
- **Textos de estado padronizados**: _Operacional_, _Parado_, _Não responde_ e _Não foi
  possível verificar_ para base e banco; _Desconectado_ e _Aguardando autorização_ no Google
  Drive; _Ativo_ e _Inativo_ no backup local; _Conectado como @usuário_ e _Desconectado_ no
  Trello; _Token gravado_ ou _Sem token_ no GitLab (o HUB SNK não testa o token).
- **Botões mostram o que estão fazendo**: _Salvando…_, _Excluindo…_, _Lançando…_ e afins,
  travados até terminar; clicar de novo não repete a ação. Botão travado diz o motivo ao
  passar o mouse.
- **Iniciar, Parar e Reiniciar de base e banco locais** deixam o selo em _Iniciando…_,
  _Parando…_ ou _Reiniciando…_ até o serviço subir ou parar, e um aviso confirma o fim. Parar
  continua disponível durante Iniciar e Reiniciar.
- **Avisos de erro ficam 10 segundos** e não somem com o mouse em cima; todo aviso tem botão
  de fechar.
- **Selo de base e banco com a hora da conferência** ao passar o mouse e, sem conferência
  nova há dois intervalos, _desatualizado desde HH:MM_.
- **Notificação não lida** leva a marca _Nova_ e o título em negrito; **Limpar** pede
  confirmação.
- **Resumo**: carregando, vazio e erro têm cara própria, e a seção que falha oferece _Tentar
  de novo_.
- **Animações do Windows desligadas**: nada pisca. O indicador do Git ganha um anel, o W fica
  sublinhado ao iniciar e o sino fica aceso.

### Corrigido

- Base ou banco ficavam em _Verificando…_ para sempre, e o gráfico de uptime sumia, quando a
  conferência falhava. Agora o selo diz _Não foi possível verificar_, com _Tentar de novo_, e
  o último estado continua.
- Logo depois de Iniciar, a base aparecia como parada em vermelho, e um segundo clique
  disparava a ação de novo.
- Depois de uma exclusão que falhou, o botão Excluir parava de funcionar.
- A criação em container ficava em _Criando…_ para sempre se a conexão com o andamento caísse;
  agora reconecta e, sem volta, oferece _Tentar de novo_. O fim sai num aviso, e a falha
  aparece como erro.
- O selo da agenda reaproveitava por horas a situação do Experience; agora vale 5 minutos e
  mostra a hora da conferência. Falha na consulta aparece em cinza, _Não foi possível
  verificar no Experience_, e não mais no mesmo vermelho de _Sem tarefa aberta_.
- Lançar OS, ocorrência e cobrança não fecham mais durante o envio, e o erro também sai num
  aviso.
- Enter no código de usuário do SankhyaOm grava o campo.
- O resultado do teste de SMTP some ao alterar um campo.
- Redesenho automático da lista e da aba Local não tira mais o foco do teclado.
- O W do Web Connection sem resposta aparece riscado, diferente de parado.

## [2.36.0] - 2026-12-10

### Adicionado

- **Código do app autenticador no SankhyaOm e código por e-mail no Experience.** O SankhyaOm
  passou a pedir o código do app autenticador e o Experience, o código enviado por e-mail. O
  HUB SNK preenche o que pode, nunca digita o código, reaproveita as sessões enquanto elas
  valem (SankhyaOm cerca de 24 horas; Experience 72 horas) e só pede o código quando precisa,
  sem martelar o servidor de login.
- **Janelas Entrar — SankhyaOm e Entrar — Experience.** Quando você abre a Agenda, lança uma
  OS ou ocorrência, abre uma DS ou um anexo com a sessão caída, a janela de login abre na
  hora, espera o código e a ação continua sozinha. O que o HUB SNK consulta sozinho nunca
  abre janela, e sem o Sankhya ID salvo o sino só pede que ele seja configurado. O botão **Conectar** do Experience
  abre a mesma janela.
- **Avisos no sino e no Windows**: _SankhyaOm pede o código do app autenticador_, _SankhyaOm
  pede o login do Google_, _A sessão do SankhyaOm venceu_, _Experience pede o código enviado
  por e-mail_ e _A sessão do Experience venceu_, com o botão **Entrar**. As tarefas em segundo
  plano (alerta da agenda, login das guias ao abrir) param e avisam uma vez, sem abrir janela.
- **Aviso antes de vencer**: no expediente, uma vez por dia por sistema, _SankhyaOm vence às
  HH:MM — renovar agora?_ ou _Experience vence às HH:MM — renovar agora?_, com o botão
  **Renovar**, que descarta a sessão atual e faz um login novo, com prazo novo.

- **Selo do estado real em Configurações › Sankhya**: _Conectado até DD/MM HH:MM_, _Pede
  código_, _Vencida_ ou _Desconectado_, o mesmo estado do sino, com o botão **Entrar** ou
  **Renovar** ao lado.

### Corrigido

- O selo do SankhyaOm não fica mais verde só por haver um cookie antigo guardado.
- A tela do código não conta mais como senha recusada, então não suspende mais o login
  automático do Experience. A suspensão e o contador antigos são limpos na atualização.

## [2.35.0] - 2026-12-10

### Adicionado

- **Buscar o banco da base no Vault**: na janela do banco de dados de uma base, **Buscar no
  Vault** lê a credencial no Vault da Sankhya e preenche host, porta, service name, usuário e
  senha (Oracle por service name). Na primeira vez desde que o HUB SNK abriu, uma janela
  mostra o login do próprio Vault para você entrar com o Google. A pasta do cliente já vem
  escolhida pela semelhança com o nome dele, e o ambiente pelo tipo da base (`prd` para
  produção, `tst` para teste). Nada é gravado até o **Salvar**; o acesso ao Vault fica só na
  memória do aplicativo enquanto ele está aberto. Só no aplicativo desktop, e some com
  **Terceiro** marcado.
- A página do HUB SNK ganhou o card do **Inspetor de campos do Sankhya** entre as
  funcionalidades, logo depois das guias do SankhyaOm e do Experience.

### Alterado

- Quando o aplicativo desktop está aberto mas não responde a tempo, a tela agora diz que ele
  não respondeu, em vez de avisar que está fechado.

## [2.34.0] - 2026-12-09

### Adicionado

- Ao cadastrar uma base, uma URL com a palavra `teste` já troca o tipo para
  Teste. Na edição de uma base existente o tipo não muda sozinho.
- A janela **Criar em container** ganhou o link **Sobre**, que abre a página da imagem do
  ambiente no Docker Hub.
- Caixa **Git** em **Configurações › Acessos** (cadastro do cliente): liga o selo e a
  situação do Git, o filtro e as bolinhas do Git, o indicador do topo, os repositórios com
  pendência do Resumo e da busca rápida, a aba MCP, o assistente do repositório e os botões
  de terminal, IDE, assistente e MCP de cada diretório. Sem ela, a linha do diretório mostra
  só abrir a pasta, editar e excluir.

### Alterado

- A janela do MCP de banco agora se chama **Configurações MCP Sankhya Schema**.
- A aba **Git** do cliente agora se chama **Diretórios** e aceita qualquer pasta, com ou sem
  Git. Os recursos de Git (selo, branch, pendências) só aparecem quando a pasta é um
  repositório; pasta sem Git fica sem selo, sem erro, e o cliente que só tem pastas assim
  entra no filtro **Sem Git**. Pasta que não existe continua sendo erro, e o `git clone` só
  é sugerido quando há URL. A seção **AutoSync** da aba lista só os diretórios com Git.
- No cadastro do diretório só o **Diretório** é obrigatório: **Branch principal** e **URL do
  repositório** ficaram opcionais. Sem branch, o HUB SNK tenta a do `origin/HEAD`; sem
  achar, o diretório fica sem branch principal, sem a antiga pendência "branch principal não
  informada" e sem aviso de principal atrás do remoto. O mesmo diretório não entra duas vezes
  no cliente, e a URL só é conferida quando preenchida.
- Os perfis Consultor, Analista e Gerente de Projetos passam a ver a aba **Diretórios**, com
  o **Git** oculto. Na atualização, a caixa **Git** herda o estado da antiga aba Git (oculta
  só se ela estava oculta), e quem não é Desenvolvedor passa a ver **Diretórios** uma vez;
  dá para ocultar de novo em Acessos. Com o **Git** oculto, o aviso de branch principal
  atrás do remoto também para.
- **Importar repositórios locais** agora se chama **Importar repositórios Git** e aceita
  repositório sem remoto http ou https, que entra sem URL.

## [2.33.0] - 2026-12-05

### Adicionado

- **Publicar o kanban no Trello**: o cliente e o gestor acompanham as tarefas pelo Trello, só
  para leitura. Conecte a conta em **Configurações > Kanban > Trello** e ligue **Publicar no
  Trello** no cabeçalho de cada kanban. Cada cliente vira um workspace (`HUB - <cliente>`) e
  cada kanban, um board privado (o sem projeto é o "Geral"); quem pode ver você convida no
  próprio Trello. Vão título, descrição, critérios de aceite, checklist, prioridade e tipo;
  estimativa e notas ficam só no HUB SNK. A publicação sai um minuto depois de cada mudança,
  ao abrir o HUB SNK e no **Publicar agora**. O que alguém mudar no Trello volta ao que está no
  HUB SNK; comentários e anexos ficam. Concluídas há mais de 30 dias saem do board
  (arquivadas). No plano gratuito do Trello, cada workspace aceita até 10 boards abertos e 10
  colaboradores: passando disso, o erro do Trello aparece no quadro.

## [2.32.0] - 2026-12-05

### Adicionado

- **Criar base local em container**: na aba **Local**, a caixa (**Criar em container**) sobe
  no Docker o WildFly, o banco (Oracle 11g XE ou SQL Server 2019) ou os dois, já com a base
  modelo do Sankhya. Não precisa escrever nenhum comando: dá um nome, marca o que criar e a
  porta livre é escolhida sozinha. A janela mostra o que o Docker está fazendo e pode ser
  fechada, porque a criação continua e o sino avisa no fim. Pronto, o WPM abre numa guia e a
  janela mostra os dados para configurar o banco nele. Precisa do Docker Desktop; no Mac
  ainda não funciona.
- **Login automático na base local**: a base da aba **Local** ganhou **User** e **Password**,
  opcionais. Com eles, **Abrir SankhyaOm** (e a busca rápida) abre a guia com o nome da base e
  entra sozinho, como nas bases de cliente.
- **Banco local SQL Server**: o cadastro de banco local ganhou o campo **Banco de dados**, e
  a situação passa a testar o login também no SQL Server.
- **Excluir apagando o container**: ao excluir uma base ou um banco criados em container, a
  confirmação oferece apagar também o container e os dados.

## [2.31.0] - 2026-12-05

### Adicionado

- **Inspetor de campos do Sankhya**: clique com o botão direito num campo do formulário, numa
  coluna da grade ou em qualquer ponto de uma tela do SankhyaOm (ou de uma tela de addon) e
  escolha **Sankhya: tabela/campo**. O painel mostra `TABELA.COLUNA`, descrição, tipo,
  referência de chave estrangeira, campo de ligação, instância, resourceID e a lista de opções
  do campo, com botões para copiar cada informação e um `CASE` pronto para o SQL. Nas telas
  Flex, que não têm campos para ler, o painel lista os campos que a tela pediu ao Sankhya, com
  tabela, tipo e opções, e uma busca pelo nome que aparece na tela. O
  **Raio-x dos campos** põe uma etiqueta com o nome físico sobre cada campo e coluna da tela,
  e **Objetos do banco no Inspetor** acrescenta as triggers e os objetos que dependem da
  tabela (Oracle e SQL Server). Liga em _☰ › Hub › Inspetor de campos do Sankhya_ e vem
  desligado; o Raio-x e os Objetos do banco ficam logo abaixo e abrem sempre desmarcados. Só
  lê, com a sessão e as permissões de quem está logado, e o que falta na tela é consultado no
  dicionário de dados por quem tem acesso à tela DbExplorer.

- **Atalhos de Wiki e Ajuda na barra de guias**, à direita do Recarregar: o livro abre a
  wiki numa guia (ou volta à que já está aberta) e o **?** abre o **Reportar problema ou
  sugerir**.

### Alterado

- **Sair saiu do menu ☰**: para encerrar o HUB SNK, use o **Sair** do ícone da bandeja. No Mac
  o item continua no menu, para o Cmd+Q seguir funcionando.
- **Relato de problema** leva o log inteiro gravado na máquina, inclusive os arquivos
  anteriores ao último reinício do HUB ou do computador. Antes ia só o final dos arquivos
  atuais, e o que veio antes de reiniciar se perdia.
- **Alerta da agenda sem tarefa** só confere a agenda e manda o e-mail de cobrança em dia
  útil, das 08:00 às 17:59, fora dos feriados nacionais (Carnaval e Corpus Christi, ponto
  facultativo, não contam). Fora desse horário, o aviso e o e-mail ficam para a primeira
  verificação dentro dele. A cobrança enviada pelo botão da notificação continua liberada a
  qualquer hora.

### Corrigido

- **Tela Flex pedindo o Adobe Flash com o Ruffle ligado**: dependendo da ordem em que o Ruffle
  era ligado e a base aberta, a tela Flex abria pedindo o Flash Player. Agora a tela que carrega
  sem o Ruffle é recarregada sozinha uma vez e abre pelo Ruffle.

## [2.30.0] - 2026-12-04

### Adicionado

- **Programa local abre a própria tela numa guia**: uma ferramenta da máquina iniciada por um
  atalho (como a Esteira de Deploy) pode pedir para ser mostrada no HUB SNK. O aplicativo abre o
  endereço dela numa guia própria, como um link `localhost` do Painel, e traz a janela para a
  frente. A guia leva o nome que o programa informar; sem nome, fica `Local · <host>`.
  Pedir de novo o mesmo endereço só volta para a guia já aberta. Só endereços da própria máquina
  (`localhost`, `127.x`) são aceitos. Para quem escreve a ferramenta: `POST /api/guias/abrir`,
  descrita em [docs/api.md](docs/api.md).

## [2.29.1] - 2026-12-04

### Corrigido

- **Apresentar a tela no Meet**: ao clicar em **Apresentar** numa reunião aberta pelo HUB SNK,
  o Meet mostrava **Você precisa conceder permissão para compartilhar a tela** e o seletor de
  tela nem abria. Agora a janela **Escolha o que compartilhar** abre e a apresentação começa.

### Alterado

- **Dependências atualizadas**: o aplicativo do Windows passa a usar o Electron 45.5.0, e as
  bibliotecas do servidor (envio de e-mail, agendador dos lembretes e arquivos estáticos)
  foram para as versões mais recentes. Nada muda no uso.

## [2.29.0] - 2026-12-03

### O que fazer depois de atualizar

- O SankhyaOm passou a entrar pela conta Google, pelo Sankhya Pass. Em **Configurações ›
  Sankhya**, informe o seu **e-mail**, clique em **Entrar com Google** e, na linha
  **Experience**, confira a senha e clique em **Conectar**. É uma vez só.

### Adicionado

- **Entrar com Google**: o botão abre uma janela só com o login. O HUB SNK digita o e-mail,
  escolhe a sua conta Google do mesmo e-mail e a janela fecha sozinha quando o SankhyaOm
  abre. Se o Google pedir a senha ou a verificação em duas etapas, é você quem preenche, na
  mesma janela: o HUB SNK nunca digita a senha do Google.
- **Sessão do SankhyaOm salva**: como num navegador, o login sobrevive a fechar o HUB SNK e a
  reiniciar o computador. Quando a sessão vence, o HUB SNK entra de novo sozinho, enquanto a
  sua conta Google estiver logada nele.
- **Aviso no sino quando o Google pede o login**: a notificação **SankhyaOm pede o login do
  Google** traz o botão **Entrar**, que abre a mesma janela.

### Alterado

- **Aba Sankhya das Configurações**: um cartão só, com o e-mail, a linha **SankhyaOm**
  (Entrar com Google) e a linha **Experience** (senha e Conectar), cada uma com o selo
  **Conectado** ou **Desconectado**, que muda assim que o login termina. Os cartões com
  **Abrir guia** e **Capturar sessão** saíram.
- **Remover** sai do SankhyaOm e do Experience: as duas guias voltam para a tela de login, e
  os selos passam a Desconectado na hora.
- A senha salva vale só para o Experience, e a proteção contra bloqueio da conta passou a
  valer só para ele.
- Os textos do HUB SNK e da wiki tratam o Experience no masculino: **no** Experience,
  **do** Experience.

### Corrigido

- **Conectar o Experience já logado** falhava depois de 90 segundos sem achar a tela de
  login. Agora reconhece a sessão que já existe na hora.

## [2.28.0] - 2026-11-27

### Adicionado

- **Vídeo da DS toca no HUB SNK**: anexo MP4 ou WebM da Solicitação de Serviços aberta na
  agenda abre na janela de prévia, como o PDF e a imagem, com play, volume, tela cheia e
  velocidade. Ele começa a tocar enquanto chega; para guardar o vídeo, use **⋮ › Baixar** no
  player. Outros formatos de vídeo (MOV, AVI, WMV) continuam indo para a pasta Downloads.

## [2.27.5] - 2026-11-27

### Corrigido

- **Anexo grande da DS não baixava**: um anexo acima de 25 MB da Solicitação de Serviços
  aberta na agenda, como um vídeo, falhava com **o Sankhya respondeu HTML em vez do arquivo —
  a sessão caiu**, mesmo com o SankhyaOm logado. Agora o anexo baixa inteiro, de qualquer
  tamanho, e uma falha de verdade aparece com o motivo real.
- **Painel de downloads travava a janela na primeira vez**: o primeiro clique no botão de
  downloads, no canto superior direito, não mostrava nada e deixava a janela sem responder
  a cliques até apertar Esc. Agora o painel abre já no primeiro clique.

## [2.27.4] - 2026-11-27

### Corrigido

- **Login do Google pedido de novo nos links**: um link geral ou de projeto do Google (Docs,
  Planilhas, Drive) aberto numa guia do HUB SNK pedia o login da conta Google toda vez que o
  aplicativo era reaberto. Agora a guia usa a mesma conta do Gmail do painel de comunicação:
  o login fica salvo e, se você já entrou no Gmail pelo HUB, o documento abre direto.

## [2.27.3] - 2026-11-25

### Corrigido

- **Falso "Agenda sem tarefa" depois de hibernar**: quando o computador voltava da
  hibernação com a rede ainda desligada, o alerta da agenda podia avisar **Agenda sem tarefa
  na Experience** para um cliente que já tinha tarefa aberta, inclusive para o próximo dia
  útil. A consulta ao Sankhya falhava, e o HUB entendia que o cliente não tinha projeto. Agora
  a falha é tentada de novo e, se continuar, o sino mostra **Não foi possível conferir as
  tarefas da agenda**, sem cobrar.

## [2.27.2] - 2026-11-19

### Corrigido

- **Bloqueio do Sankhya ID pelo login automático**: com a senha salva desatualizada, o HUB
  podia enviá-la muitas vezes seguidas e bloquear a conta. As guias SankhyaOm e Experience e
  as janelas da Agenda e da Experience tentavam entrar ao mesmo tempo, e reabrir ou
  atualizar o aplicativo zerava a contagem. Agora a senha salva sai no máximo **2 vezes** sem
  conseguir entrar, contando tudo junto, inclusive depois de reabrir ou atualizar o HUB. Só
  salvar o Sankhya ID de novo libera novas tentativas.

### Adicionado

- **Aviso de login automático suspenso**: quando o HUB para de tentar, o sino mostra
  **Login automático do Sankhya suspenso**, com o que fazer: desbloquear o Sankhya ID pelo
  e-mail, se ele chegou, e salvar usuário e senha de novo em **Configurações › Sankhya**.

## [2.27.1] - 2026-11-10

### Corrigido

- **Selo "Sem tarefa na Experience" no Resumo**: o evento de hoje ficava marcado pelo aviso
  da véspera (o do próximo dia útil), mesmo com a tarefa já aberta na Experience. Agora só
  o aviso emitido hoje marca o evento.

## [2.27.0] - 2026-11-09

### Adicionado

- **Dias úteis para envolver a gerência**: o alerta **Agenda sem tarefa na Experience** ganha,
  em **Configurações › Avisos**, o campo **Dias úteis para envolver a gerência** (0, o
  padrão, desliga; não passa de **Cobrar dias úteis anteriores**). No dia útil de atraso
  escolhido, o e-mail daquele evento para de sair; a notificação do HUB continua, termina em
  "E-mail pausado após X dias úteis: decida a cobrança." e ganha o botão **Decidir cobrança**.
- **Decisão de cobrança por evento**: escolha **Cobrar normalmente**, **Não cobrar**, **Só no
  HUB, sem e-mail**, **E-mail sem o gestor** ou **E-mail com o gestor em cópia**. As três
  últimas aparecem depois da pausa.
- **Gestor em cópia com confirmação**: só o gestor direto do solicitante da primeira DS do
  evento. Antes de valer, o HUB mostra nome e e-mail do gestor e do solicitante e o número da
  DS. Se o gestor do solicitante mudar, o e-mail volta a ficar pausado até você confirmar de
  novo. Com **Repetir o aviso**, o gestor recebe no máximo um e-mail por dia por evento.

### Alterado

- **Alerta da agenda ao reabrir o HUB**: a periodicidade passa a contar da última
  verificação, gravada na máquina. Fechar e reabrir o HUB não dispara a verificação antes
  da hora nem repete o e-mail com **Repetir o aviso** ligado.
- **Não cobrar tarefa**: o sino riscado do card do evento na **Agenda** virou o botão
  **Cobrança deste evento**, que abre a escolha acima. Quem já tinha eventos marcados
  continua com eles em **Não cobrar**.

## [2.26.0] - 2026-11-06

### Adicionado

- **Gestor do contato**: a ficha do contato ganha o campo **Gestor** (outro contato) e a
  caixa **Gerente**. O gestor do gestor aparece embaixo do campo. Quem vira gestor de alguém
  fica com **Gerente** marcado; excluir um gestor deixa os subordinados sem gestor.
- **Só gerentes**: filtro novo na aba **Contatos**, ao lado dos de nome e cliente. A lista
  mostra o selo **Gerente** e o gestor de cada contato.
- **Organograma do Google**: no novo cartão da aba **Configurações › Sankhya**, conecte a conta do Google da
  empresa para que o solicitante da DS aberta na agenda (ou citada no alerta da agenda)
  traga para os contatos o gestor e o gestor do gestor, lidos do diretório do Google
  Workspace. O gestor que o diretório informa substitui o gravado. É uma conexão separada da
  do Google Drive, e o Google avisa que o app não foi verificado: siga por **Avançado** e
  marque a caixa de ver o diretório.
- **Cobrar atendimento passado sem tarefa**: o alerta **Agenda sem tarefa na Experience**
  ganha, em **Configurações › Avisos**, o campo **Cobrar dias úteis anteriores** (0 a 10;
  0, o padrão, desliga). O atendimento que já passou sem tarefa nem OS é cobrado uma vez
  por dia, com o título **Tarefa não lançada na Experience** e "há X dias" (dias
  corridos) na mensagem e no assunto do e-mail, até sair da janela.
- **Não cobrar tarefa**: o sino riscado ao lado do nome do parceiro, no card do evento na
  **Agenda**, tira o evento do alerta — nem notificação, nem e-mail, nem selo no Resumo.

### Alterado

- **Alerta da agenda na véspera e no dia**: sem **Repetir o aviso**, o evento cobrado na
  véspera (com **Monitorar também o próximo dia útil**) volta a ser cobrado no próprio dia.
  Antes, o aviso da véspera valia pelos dois.
- **DS citada como "DS" no evento**: além de `ID 3619`, o evento da agenda reconhece a
  Solicitação de Serviços escrita como `DS 3619` (ou `DS3619`): o bloco da DS, o solicitante
  nos contatos e a cópia do alerta da agenda passam a valer para ela.
- **Aba Sankhya**: a aba **Sankhya ID** das Configurações passa a se chamar **Sankhya**. Os
  cartões SankhyaOm e Experience trazem o selo e os botões na linha do título.

## [2.25.0] - 2026-11-06

### Adicionado

- **Contatos em cópia do alerta da agenda**: em **Configurações › Avisos**, o alerta
  **Agenda sem tarefa na Experience** ganha o campo **Contatos em cópia**. Com **Enviar por
  e-mail** marcado, o e-mail do alerta vai para o destinatário do SMTP com esses contatos e
  o solicitante de cada DS citada no evento (o `ID` na descrição) em cópia, em toda
  repetição. O solicitante vira contato, se ainda não for. Se a DS não puder ser consultada,
  o e-mail sai sem ele e a notificação diz por quê.
- **Quem cobra no e-mail**: o e-mail do alerta e o da cobrança mostram o bloco **Cobrado
  por**, com o seu nome, cargo, time e e-mail, e a resposta vai para o seu e-mail.
- **Cargo**: campo opcional em **Configurações › Geral** e no assistente de boas-vindas. Vai
  também no relato ao suporte, quando preenchido.

### Alterado

- **Periodicidade do alerta da agenda em horas**: de 1 a 24, só número inteiro, 2 por
  padrão. Quem tinha a periodicidade em minutos passa a ter as horas arredondadas para cima
  (45 minutos viram 1 hora).
- **E-mail do alerta da agenda no layout da cobrança**: o aviso por e-mail passa a ter o
  mesmo visual da cobrança, com o destaque do evento e o pedido de abertura da tarefa.
- **Cobrança já preenchida**: o envelope **Cobrar por e-mail** abre com quem foi em cópia no
  e-mail do alerta e com os contatos em cópia da aba Avisos.

## [2.24.0] - 2026-11-05

### Adicionado

- **Branch principal do repositório**: o cadastro do repositório ganha o campo **Branch
  principal**, obrigatório. Ao escolher a pasta local, ele vem preenchido sozinho com a
  branch padrão do remoto (a do `origin/HEAD`), e continua editável. Os repositórios já
  cadastrados são preenchidos do mesmo jeito; quando não dá para descobrir, ficam com a
  pendência **Branch principal não informada** até você editar o cadastro.
- **Pendências novas no diagnóstico Git**: branch atual fora da principal, principal atrás
  do remoto, atrás do remoto com alterações locais (atualize antes de commitar), divergente
  do remoto, ausente no remoto e remoto não consultado, com o comando que resolve quando há.
- **Consulta ao remoto**: o HUB SNK roda um `git fetch` (sem pedir senha) ao recarregar o
  cliente e, a cada 30 minutos, nos repositórios que estão na branch principal. Fora dela, o
  repositório não é consultado.
- **Aviso de branch principal fora de sincronia**: quando a principal fica atrás ou
  divergente do remoto, sai uma notificação, uma vez por mudança. Em **Configurações ›
  Avisos**, a opção **Consultar o remoto e avisar quando a branch principal ficar atrás**
  (ligada por padrão) desliga a consulta de 30 minutos e o aviso.

## [2.23.1] - 2026-11-05

### Alterado

- **Dependências atualizadas**: o aplicativo do Windows passa a usar o Electron 45, com as
  correções de segurança do Chromium 156, e o atualizador automático, o empacotador e as
  bibliotecas do servidor (agendador dos lembretes, validação e arquivos estáticos) foram
  para as versões mais recentes. Nada muda no uso.

## [2.23.0] - 2026-11-05

### Adicionado

- **Solicitante da DS nos contatos**: ao abrir a Solicitação de Serviços do evento da
  agenda, o solicitante vai sozinho para os Contatos, com nome, cargo e e-mail, sem cliente.
  O e-mail aparece também no campo Solicitante da DS. Sem e-mail no SankhyaOm, não é
  cadastrado; com o e-mail já nos contatos, só o cargo vazio é completado. As DS
  relacionadas não cadastram ninguém.

## [2.22.0] - 2026-11-05

### Adicionado

- **Solicitação de Serviços (DS) no evento da agenda**: quando o texto do evento cita a DS
  com "ID" e o número (`ID 3619`, `Demanda ID 3619`), o evento ganha um bloco com os dados
  dela no SankhyaOm: tipo, status do orçamento, parceiro, solicitante, executante, horas
  estimadas, datas, descrição, histórico e anexos. PDF e imagem abrem numa janela própria;
  os outros anexos vão para a pasta Downloads. Os outros IDs citados no evento, na descrição
  ou no histórico da DS aparecem em **IDs relacionados**. Na agenda do Resumo, o evento
  ganha o selo da DS. Só no perfil Desenvolvedor: a opção **DS na agenda**, em
  Configurações › Acessos, vem desmarcada nos outros perfis, inclusive em quem já usava o
  HUB SNK.

## [2.21.1] - 2026-11-04

### Corrigido

- **Salvar contato do Google Chat** não recusa mais como grupo a conversa individual em que
  alguém foi mencionado (`@Fulano`): a menção era contada como mais um participante.

## [2.21.0] - 2026-10-27

### Adicionado

- **Salvar contato da conversa**: com o WhatsApp ou o Google Chat aberto no painel, o botão
  Salvar contato da barra lateral abre o cadastro de contato do HUB já com o nome e o
  telefone (WhatsApp, mais o e-mail de conta comercial) ou o e-mail (Chat) da conversa
  aberta. Avisa quando falta um dado e quando o telefone ou o e-mail já pertence a outro
  contato. Não vale para grupos.

### Alterado

- **Escolha da tela no Meet**: a seleção do que compartilhar virou uma janela com as abas
  Tela inteira e Janela, cada fonte com a miniatura de como está agora, no lugar do menu
  de texto.

### Corrigido

- **Reunião do Meet em janela própria**: criar uma reunião instantânea no painel do Meet, ou
  abrir um link de sala numa guia, no Painel ou numa base, agora abre a janela da reunião.
- **Cancelar a escolha da tela no Meet** não mostra mais "Algo deu errado" nem minimiza a
  janela da reunião.
- **Assistente de IA na conta secundária**: o botão do assistente na aba Git abre o Claude
  Code na conta secundária quando a pasta tem o arquivo `.claude-secundario`, como o
  terminal já fazia.
- **Painel de comunicação aberto por cima do SankhyaOm**: clicar dentro de uma tela do ERP
  agora esconde o painel, como já acontecia nas outras guias.
- **Link de outro sistema aberto de dentro do Painel** não morre mais em silêncio: abre no
  navegador do sistema, como nas guias de base.

## [2.20.1] - 2026-10-23

### Corrigido

- O botão "Atualizar agora" do sino de notificações agora marca a notifica

## [2.20.0] - 2026-10-22

### Adicionado

- **Observação ao lançar ocorrência**: a janela Lançar ocorrência da agenda ganhou o campo
  Observação (opcional, até 500 caracteres), gravado junto com a ocorrência no SankhyaOm.

## [2.19.2] - 2026-10-21

### Corrigido

- **Contatos, Lembretes e Kanban geral cortados no aplicativo**: com muitos registros, a
  tela parava no meio de um card, sem barra de rolagem, e não dava para saber se havia
  mais. Agora essas telas rolam por dentro, como as outras.
- **Barras de rolagem invisíveis**: no Windows 11 a barra só aparecia com o mouse em
  cima. Agora todas as barras do HUB SNK ficam sempre à vista, nas cores do tema.

### Alterado

- **Formulário de cobrança da agenda maior**: 75% mais largo e mais alto, para a lista de
  contatos sugeridos caber inteira sem rolar o formulário.

## [2.19.1] - 2026-10-21

### Corrigido

- **Novo e-mail com anexo falhava com "Falha no envio pelo SMTP: Timeout"**: com anexo
  grande, o servidor de e-mail leva mais de 15 segundos para aceitar a mensagem (o Gmail
  levou quase um minuto para 8 MB), e o HUB SNK desistia antes. Com anexo, a espera agora é
  de até 5 minutos, e o botão mostra **Enviando…** enquanto isso.

### Alterado

- **Contatos da cobrança da agenda por pesquisa**: em vez de uma caixa de seleção por
  contato, o formulário **Cobrar tarefa na Experience** tem a mesma pesquisa do Novo e-mail:
  digite parte do nome, do e-mail ou do cliente, escolha na lista e tire pelo **✕** o
  contato escolhido por engano. O atalho **Cadastrar contato novo** também está lá.

## [2.19.0] - 2026-10-21

### Adicionado

- **Cobrar a tarefa por e-mail pelo alerta da agenda**: a notificação **Agenda sem tarefa
  na Experience** ganhou um envelope que abre um formulário para escolher os contatos em
  cópia e escrever uma observação. O e-mail sai pelo SMTP das Configurações, com o layout do
  HUB SNK e um destaque de atenção pedindo a abertura da tarefa na Experience.
- **Escrever e-mail para os contatos pelo próprio HUB SNK**: o formulário **Novo e-mail**,
  como o do Gmail, tem Para, Cc e Cco só com contatos cadastrados, assunto, corpo com
  negrito, itálico, sublinhado, listas e link, e anexos até 18 MB. Dá para cadastrar um
  contato sem sair do e-mail. Abre pelo botão **Novo e-mail** da aba Contatos ou, já com o
  contato em Para, pelo envelope dele. Antes de enviar, o HUB SNK avisa se há destinatários
  de clientes diferentes, se o texto fala em anexo sem arquivo e se falta assunto ou corpo.

### Alterado

- **O envelope do contato não abre mais o Gmail**: abre o formulário **Novo e-mail**, que
  envia pelo SMTP das Configurações. Sem SMTP configurado, o formulário avisa e leva até a
  configuração.
- **O W do Web Connection fica antes do indicador do Git** no topo.

## [2.18.1] - 2026-10-20

### Corrigido

- **Web Connection não iniciava pelo W depois de fechado**: o iniciador do próprio Web
  Connection continua rodando quando ele é fechado, preso e gastando processador, e impede
  qualquer novo início, inclusive pelo atalho da área de trabalho. Agora o clique no **W**
  encerra esse iniciador preso antes de abrir o Web Connection de novo.

## [2.18.0] - 2026-10-20

### Adicionado

- **Indicador do Sankhya Web Connection no topo**: a letra **W** fica verde com o Web
  Connection ligado (com a versão e há quanto tempo, ao passar o mouse) e cinza com ele
  desligado. Desligado, um clique o inicia; se ele não estiver na pasta padrão da
  instalação, o HUB SNK pede o executável uma vez e guarda a escolha. O Web Connection
  continua sendo um programa separado.

## [2.17.2] - 2026-10-20

### Alterado

- **Agenda mais rápida ao ver a situação do dia na Experience.** As informações que quase
  nunca mudam (projetos da Experience, seu usuário lá e os FAPs de cada cliente no ERP)
  ficam guardadas por uma hora, em vez de serem buscadas de novo a cada dia aberto. A
  situação do dia (OS lançada, tarefa aberta) continua sempre atualizada. Ao trocar de dia,
  as consultas do dia anterior são canceladas e não atrasam as do dia na tela.

### Corrigido

- **Atualizar a Agenda não refazia a situação do dia aberto**: o botão de atualizar da aba
  Agenda, e o de recarregar o cliente, mostravam a situação da Experience consultada antes.
  Agora os dois trazem tudo novo.

## [2.17.1] - 2026-10-20

### Corrigido

- **Guia Experience caindo no login a cada 7 minutos**: a guia e a busca da aba OS usavam
  duas sessões da Experience, e uma derrubava a outra. A guia voltava à tela de login,
  entrava de novo sozinha e, nessa hora, roubava o foco de onde você estivesse. Agora as
  duas usam a mesma sessão.
- **Painel do WhatsApp, Gmail ou Google Chat fechando sozinho**: uma guia que recarregava
  por conta própria fechava o painel no meio da digitação. Agora o painel só fecha com um
  clique numa guia; se uma guia tomar o foco sem você mexer nela, o painel continua aberto
  e a digitação segue nele.

## [2.17.0] - 2026-10-20

### Adicionado

- **Aviso de atualização em andamento**: ao reiniciar para atualizar, ou ao fechar o HUB
  SNK com uma versão nova já baixada, uma notificação avisa que a instalação está em
  andamento. Antes o programa só sumia, sem sinal de que voltaria.
- **Novidades da versão**: ao abrir o HUB SNK depois de uma atualização, uma janela lista
  o que mudou desde a versão que estava instalada (até as 5 mais recentes) e tem o botão
  **Ver changelog completo**. Na primeira instalação ela não aparece; aberto escondido na
  bandeja, aparece quando a janela for mostrada.

### Corrigido

- **Anexos e downloads das guias**: todo download concluído mostra a notificação "Download
  concluído"; clicar nela abre a pasta. Antes o anexo do Sankhya (como o da Solicitação de
  Serviços) ia direto para Downloads só com uma piscada na tela, parecendo que nada tinha
  acontecido.

## [2.16.1] - 2026-10-20

### Alterado

- **Diagnóstico do painel de comunicação**: o log passa a registrar quando o painel do
  WhatsApp, do Gmail ou do Google Chat se fecha, o que o fechou e onde foi a última tecla
  ou clique antes disso. Serve para achar a causa do painel que some sozinho no meio da
  leitura ou da escrita de um e-mail. O comportamento do painel não mudou.

## [2.16.0] - 2026-10-19

### Adicionado

- **Ajuda › Procurar atualizações**: consulta na hora se há versão nova e mostra o
  resultado numa janela. Vale também com a atualização automática desligada. Versão nova
  baixa em segundo plano e o aviso "pronta" aparece como de costume.

### Corrigido

- **Baixar o log**: ao terminar o download, aparece uma notificação "Download concluído"
  com o nome do arquivo; clicar nela abre a pasta. Antes o arquivo só surgia em Downloads.

## [2.15.0] - 2026-10-19

### Adicionado

- **Lembrete dos dashboards implantados**: a cada 4 horas, um lembrete lista as bases
  com o dashboard HUB - Workbench implantado. A marca é o campo novo
  `dashboardImplantado` da base no `clientes.json`, gravado por outra aplicação; sem
  nenhuma base marcada, o lembrete não sai. Editar a base no HUB SNK preserva a marca.

### Corrigido

- **Log de base local**: o botão **Baixar** da janela do log fechava a janela junto com
  o download. Agora ela continua aberta.

## [2.14.0] - 2026-10-16

### Adicionado

- **Lançar OS pela agenda**: no evento com tarefa aberta na Experience, o botão
  **Lançar OS** abre o formulário já com início, fim e intervalo do evento. Basta
  descrever as tarefas realizadas e escolher o tipo; a OS é gravada na Experience sem
  abrir o site, e o selo do evento passa a mostrar o número dela. Enviar para a
  aprovação do cliente é opcional e fica desmarcado.

## [2.13.0] - 2026-10-15

### Adicionado

- **Agenda do backup**: além de "a cada N horas", o backup periódico pode rodar todo dia,
  toda semana (num dia da semana) ou todo mês (num dia de 1 a 28), num horário. Com o HUB
  SNK fechado no horário, o backup sai assim que ele abrir. Quem já usava o backup continua
  no intervalo em horas.

## [2.12.0] - 2026-10-15

### Adicionado

- **Lembrete vira tarefa no kanban**: botão "Virar tarefa no kanban" na linha do lembrete,
  que abre a tarefa nova já preenchida com o resumo, o texto, o cliente e o projeto do
  lembrete. Sem cliente, a tarefa vai para o quadro Interno. O lembrete continua como
  está.
- **Atualizar agora**: na notificação de versão nova, no Resumo do dia e na aba Sobre das
  Configurações. No Windows e no Linux, o HUB SNK baixa a versão, se ainda não baixou, e
  reinicia instalando, mesmo com a atualização automática desligada. No Mac, abre a página
  da versão para baixar o instalador.

## [2.11.0] - 2026-10-15

### Adicionado

- **Assistente de IA no repositório**: botão da estrela no cartão do repositório e na busca
  rápida (Ctrl+K). Abre uma janela nova do terminal na pasta do repositório já rodando o
  assistente (Claude Code, Codex, OpenCode, Gemini CLI ou Cursor Agent). Ao sair do
  assistente, o terminal continua aberto na pasta.
- **Configuração própria do assistente do repositório**: a aba Configurações › IA ganha o
  grupo "Assistente do botão do repositório", separado do assistente do kanban, com
  assistente, modelo, nível de raciocínio e **Opções**, argumentos a mais na linha do
  assistente, como `--dangerously-skip-permissions`.
- **Link para a wiki na aba Sobre** das Configurações.
- **HUB SNK para Mac (beta)** (chip Apple, M1 em diante), em `.dmg`. Não é assinado pela
  Apple: a primeira abertura precisa ser liberada em Ajustes do Sistema › Privacidade e
  Segurança, e a cada versão nova o macOS pede permissão para o HUB SNK usar as senhas
  guardadas. Não há atualização automática no Mac: o Painel avisa da versão nova, e o
  `.dmg` novo é instalado por cima. O Git AutoSync não existe no Mac.

### Alterado

- **Script padrão removido**: o campo saiu de Configurações › Geral, e os botões de
  terminal (do repositório, da busca rápida e do Git AutoSync) só abrem o shell na pasta.
  Quem usava o campo para abrir o Claude Code ou outro assistente passa a usar a estrela,
  configurada em Configurações › IA.
- **Aba IA com Repositórios**: a aba aparece também para quem tem Repositórios e não tem
  Projetos; cada grupo segue a sua funcionalidade em Configurações › Acessos.

### Corrigido

- **Compartilhar a tela no Meet**: apresentar uma reunião aberta pelo HUB SNK dava "Algo
  deu errado ao compartilhar a tela". Agora abre um menu com as telas e as janelas para
  escolher.
- **Tela apagando durante a reunião**: o Meet não conseguia manter a tela acesa.
- **Aviso de versão nova para quem usa a beta**: a versão estável com o mesmo número da beta
  (2.11.0 depois da 2.11.0-beta.1) não era avisada.

## [2.11.0-beta.1] - 2026-10-14

Versão de teste (pre-release): o aviso de versão nova e a atualização automática a ignoram.

### Adicionado

- **HUB SNK para Mac** (chip Apple, M1 em diante), em `.dmg`. Não é assinado pela Apple: a
  primeira abertura precisa ser liberada em Ajustes do Sistema › Privacidade e Segurança, e
  a cada versão nova o macOS pede permissão para o HUB SNK usar as senhas guardadas. Não
  há atualização automática no Mac: o Painel avisa da versão nova, e o `.dmg` novo é
  instalado por cima. O Git AutoSync não existe no Mac.

### Corrigido

- **Aviso de versão nova para quem usa a beta**: a versão estável com o mesmo número da beta
  (2.11.0 depois da 2.11.0-beta.1) não era avisada.

## [2.10.1] - 2026-10-14

### Corrigido

- **Segurança das dependências**: o servidor do HUB SNK passa a usar o fastify 5.12.7, que
  fecha falhas de contorno de autenticação e de validação das requisições. Também foram
  atualizadas outras dependências com falhas conhecidas e o Electron, para a versão 44.7.0.

## [2.10.0] - 2026-10-14

### Adicionado

- **Kanban nos Acessos**: caixa própria em Configurações › Acessos, no menu principal.
  Desmarcada, esconde a aba Kanban do topo. Nenhum perfil vem com ela oculta.
- **Recarregar no Kanban geral**: botão que relê o quadro, igual ao do quadro do projeto e
  do cliente.

### Alterado

- **Botão de recarregar do kanban só com o ícone**: no quadro do projeto e do cliente, o
  texto "Recarregar" saiu; a dica continua ao passar o mouse.

### Corrigido

- **Iniciar HUB SNK automaticamente**: a caixa do menu da bandeja não ficava marcada no
  Windows, embora o início automático fosse gravado.
- **Grupo longo no cartão do kanban**: o texto saía da borda do cartão. Agora quebra linha
  e aparece inteiro, assim como o tipo.
- **Grupo cortado sem aviso**: o campo aceitava 120 caracteres, mas só 100 eram gravados.
  O limite agora é 100 em todo lugar, e o que passa dele é recusado com mensagem.

## [2.9.0] - 2026-10-13

### Adicionado

- **Kanban geral**: aba Kanban no topo, ao lado de Clientes, com as tarefas de todos os
  clientes num quadro só, filtro por cliente e, com um cliente escolhido, filtro pelos
  projetos dele ou "Sem projeto". A tarefa nova escolhe o cliente e o projeto, ou o
  **Interno**, para o que não é de cliente nenhum.
- **Colunas e tipos do kanban nas Configurações**: aba Kanban para incluir, renomear,
  ordenar e excluir as colunas, e incluir, renomear e excluir os tipos de tarefa. Valem
  para todos os quadros. A primeira coluna recebe as tarefas novas e as da IA, e a última
  conta como concluída. Coluna ou tipo usado por algum card não sai: a aba lista os cards
  que impedem.
- **Trocar o cliente e o projeto da tarefa**: em qualquer quadro, a janela da tarefa tem
  Cliente e Projeto. Mudar leva a tarefa para o quadro deles, criado na hora se faltar.
- **Kanban do cliente**: aba Kanban no cadastro do cliente, minimizada como a do projeto.
  O botão de abrir mostra as tarefas do cliente com e sem projeto, com filtro por projeto
  ou "Sem projeto". Em Editar o kanban, o quadro sem projeto vai para dentro de um projeto
  e volta escolhendo "Sem projeto".

### Alterado

- **Um quadro sem projeto por cliente**: o kanban que perde o projeto (desvinculado, ou com
  o projeto excluído mantendo o kanban) vai para a aba Kanban do cliente; se ela já tem
  quadro, as tarefas passam para ele, e o documento e o resumo do quadro antigo são
  descartados. Clientes que tinham vários kanbans sem projeto ficam com o mais antigo, com
  as tarefas de todos. O bloco "Kanbans sem projeto" saiu da aba Projetos.
- **Sem abas vazias**: o que não tem conteúdo para os acessos escolhidos deixa de aparecer.
  Com Terceiro, some a aba Avisos das configurações; sem Projetos, somem a aba IA e o
  Kanban do topo; sem Agenda, Lembretes, OS e Git, some o Resumo e o HUB SNK abre em
  Clientes.
- **Tipo desconhecido vira "Sem tipo"**: o que a IA ou um agente mandar fora do cadastro
  fica sem tipo, em vez de "Outro". Os agentes MCP e o arquivo de tarefas passam a usar as
  colunas cadastradas, e "done"/"concluído" vale sempre a última.

### Corrigido

- **Meet travado em "Participando…"**: entrar numa reunião pela lista do Meet abre a
  chamada na janela dela e devolve o painel à lista, pronto para a próxima reunião.

## [2.8.0] - 2026-10-12

### Adicionado

- **Assistente de boas-vindas**: na primeira abertura, quatro passos rápidos perguntam seus
  dados (nome, empresa, time e e-mail, todos opcionais), o perfil e se você tem login no
  SankhyaOm e na Experience. Tudo já vem respondido, e dá para mudar depois em
  Configurações. Quem já usa o HUB SNK e tem perfil escolhido não vê o assistente.
- **Linux (Ubuntu)**: pacote `.deb`, com o ícone certo na barra do GNOME, menu no ícone da
  área de indicadores, início automático com o sistema e o PATH do terminal (nvm,
  `~/.local/bin`) valendo para o que o HUB SNK abre. No Wayland sem portal de atalhos, a
  busca rápida global é cadastrada no sistema com `hub-snk-desktop --busca-rapida`. O Git
  AutoSync fica só no Windows.

### Alterado

- **Instalador mais curto**: as páginas "Seus dados" e do perfil saíram do instalador do
  Windows; o assistente de boas-vindas pergunta o mesmo, e vale igual em qualquer sistema.

## [2.7.0] - 2026-10-12

### Adicionado

- **Lançar ocorrência pela Agenda** (contribuição de Flaviano): o botão **Lançar ocorrência**
  no cabeçalho da Agenda registra férias, folga e afins no ERP, sempre para o usuário
  logado, e atualiza a Agenda no mês lançado.
- **Downloads do HUB**: arquivos baixados pelas guias vão para a pasta Downloads, e um botão
  na barra de guias, como o do navegador, lista os arquivos e abre cada um com um clique.
- **Recarregar no kanban**: botão no quadro para reler as tarefas sem fechá-lo.
- **Google Agenda e Google Meet na barra lateral**: dois botões novos abaixo do Google Chat.
  Os dois abrem no painel, como o Gmail e o Chat. Entrar numa reunião (pelo Meet, pelo link
  da Agenda, do Gmail ou do Chat) abre a chamada numa janela própria, uma por reunião, que
  não some ao clicar numa guia. Ambos usam o mesmo login do Google e podem ser ocultados na
  engrenagem.
- **Cliente da agenda vira link**: na Agenda de Recursos e no Resumo do dia, o nome do
  parceiro já vinculado a um cliente abre o cadastro dele no HUB.
- **Backup e Google Drive**: aba **Backup** nas Configurações. Conecta a sua conta do Google
  com um clique (a autorização abre no navegador), mantém no Drive uma cópia sempre atual
  dos dados do HUB e faz backup periódico numa pasta à sua escolha, guardando as últimas
  cópias. A restauração, do Drive ou de um arquivo, é aplicada ao reiniciar, e os dados de
  antes ficam guardados. Falha de backup vira notificação.
- **Seus dados no instalador**: página nova, toda opcional, com nome, empresa, time e e-mail.
  Preenche os mesmos campos de Configurações quando ainda estão vazios; o que já foi
  editado lá não é trocado ao reinstalar ou atualizar.

### Alterado

- **Sankhya ID**: as credenciais do SankhyaOm e da Experience viraram um usuário e uma
  senha só, com o nome **Sankhya ID**. Quem já tinha credenciais salvas é migrado sozinho:
  vale o login do SankhyaOm, e as sessões capturadas continuam. Se os dois usuários eram
  diferentes, a tela avisa, e pode ser preciso salvar o Sankhya ID de novo. Uma senha
  recusada em qualquer um dos dois sistemas pausa o login automático nos dois.
- **Vínculo de cliente na Agenda**: vincular ou trocar o cliente do parceiro recarrega o
  card, com o link do título e a situação no Experience. Trocar agora tira o vínculo do
  cliente anterior, que antes podia continuar aparecendo no lugar do novo.
- **HUB já aberto**: abrir o aplicativo de novo traz a janela existente para a frente e
  mostra um aviso, sem criar um segundo ícone na bandeja.

## [2.6.0] - 2026-10-06

### Adicionado

- **Tags nas notificações do sino**: cada notificação mostra uma tag. Lembretes avulsos
  saem como `padrão`, o alerta de agenda sem tarefa na Experience como `OS`, e o aviso de
  versão disponível passa a chegar no sino com a tag `atualização`.
- **Copiar link**: os links do cliente e dos projetos ganharam um botão, só com ícone, que
  copia o endereço para a área de transferência.
- **E-mail em Configurações**: novo campo na aba Geral, ao lado de nome, empresa e time.
  Os quatro seguem com o relato de **Reportar problema ou sugerir**, e o e-mail passa a
  ser obrigatório para enviá-lo.

### Alterado

- Todo e-mail enviado pelo HUB SNK agora traz, no rodapé, quem enviou: nome, empresa e
  time preenchidos em Configurações.

## [2.5.0] - 2026-10-05

### Adicionado

- **Nome, empresa e time em Configurações**: três campos novos na aba Geral. Eles são
  obrigatórios para **Reportar problema ou sugerir**: sem os três preenchidos o envio é
  bloqueado e a mensagem diz o que falta. Os valores seguem com o relato e aparecem em
  **Ver o que será enviado**.

## [2.4.0] - 2026-10-05

### Adicionado

- **Reportar problema ou sugerir**: em Configurações › Sobre, o botão abre um diálogo que
  envia o relato em privado ao mantenedor, no lugar do link para issue pública e do
  e-mail. Se você deixar marcado, segue junto o final dos dois logs, compactado e com
  token, senha, e-mail e o nome da sua conta do Windows mascarados; **Ver o que será
  enviado** mostra exatamente o conteúdo antes de enviar. Nomes de cliente e de servidor
  que estiverem no log não podem ser mascarados automaticamente, e a tela avisa isso.
  Sem rede, o relato fica guardado e sai na próxima abertura do aplicativo.

### Alterado

- Os logs do aplicativo passam a ser rotacionados na abertura: ao passar de 5 MB, o
  arquivo é arquivado, e os 3 mais recentes são mantidos.

## [2.3.0] - 2026-10-01

### Adicionado

- **Guia avulsa**: no aplicativo desktop, o botão **+** ao lado das guias (ou `Ctrl+T`)
  abre uma guia de navegação livre no Google, com barra de endereço para ver e digitar a
  URL — domínio sem `https://` e termo de busca também valem —, voltar e avançar
  (`Alt+←`/`Alt+→`) e `×` para fechar. O login feito nela fica numa partição própria,
  separada da do Sankhya, e continua depois de reiniciar o aplicativo.
- **Recarregar sem cache**: `Ctrl+F5` (ou `Ctrl+Shift+R`, ou `Shift`+clique no botão de
  recarregar) recarrega a guia ativa buscando tudo de novo no servidor, como no Chrome.
  O clique direito numa guia oferece **Recarregar** e **Recarregar sem cache** para ela,
  mesmo que não seja a que está na tela.
- **Aviso do Windows para as notificações do HUB SNK**: lembrete, agenda sem tarefa na
  Experience e falha ao conferir a agenda aparecem como aviso do Windows, no canto
  inferior direito, como as mensagens do WhatsApp, e o ícone do HUB SNK pisca na barra
  de tarefas até a janela ganhar foco. Clicar no aviso abre o Painel com as
  notificações.
- **Sino piscando**: enquanto houver notificação não lida, o sino do Painel pisca até o
  painel de notificações abrir.
- **Link para a configuração que falta**: quando a Agenda, a OS ou o Resumo não carregam
  por falta de configuração — código de usuário do SankhyaOm, login do Sankhya ERP ou
  sessão da Experience —, a mensagem ganha o link **Abrir configuração**. O mesmo vale
  para a IDE não configurada (ou com caminho errado), o menu de atalhos vazio, o lembrete
  com e-mail marcado e SMTP incompleto e o e-mail não enviado no sino. Antes de abrir, o
  botão do topo onde a configuração fica — o cadeado de Credenciais Sankhya ou a
  engrenagem de Configurações — pisca, para você achá-lo da próxima vez; o modal abre já
  na aba e no campo certos. O **Abrir Configurações › Git** do AutoSync também pisca.
- **Carregamento da Agenda e da OS mais visível**: enquanto a consulta ao Sankhya roda,
  um indicador grande com **Atualizando da Sankhya…** cobre o calendário ou a lista de
  OS, no topo e no cadastro do cliente, e o conteúdo fica bloqueado até ela terminar. O
  cabeçalho da aba e a navegação entre abas continuam livres.
- **Kanban de tarefas nos projetos do cliente.** Com o documento de escopo (`.docx`,
  `.pdf`, `.md` ou `.txt`), o assistente de IA escolhido em **Configurações › IA**
  (Claude Code, Codex, OpenCode, Gemini CLI ou Cursor Agent) decompõe o escopo em
  tarefas; sem documento, o quadro começa vazio. Um kanban por projeto, com o nome
  dele, criado pelo **+** da seção **Kanban**; cinco colunas, arrastar e soltar e lista
  de verificação em cada tarefa.
- As tarefas ficam também num arquivo JSON na pasta do projeto, que o HUB SNK vigia e
  importa de volta, e num servidor MCP para agentes de IA. O quadro se atualiza sozinho
  quando o arquivo, o MCP ou a IA o mudam.
- A aba **Git** ganha o ícone de informação, com o que é o Git AutoSync e o link do
  repositório dele.

### Alterado

- **Primeira abertura**: com o cadastro de clientes vazio, o HUB SNK abre na aba
  **Clientes** e, para quem não é Terceiro, já com a janela de **Credenciais Sankhya**
  aberta.
- **Aba Git passa a se chamar Git AutoSync**, e o host e o token do GitLab saem de
  **Configurações › Git** para a engrenagem no canto superior direito da aba.
- **Configurações › IA**: assistente, modelo e nível de raciocínio lado a lado.
- **Alerta da agenda nasce sem e-mail**: em **Configurações › Avisos**, **Enviar por
  e-mail** vem desmarcado numa instalação nova. Quem já salvou a configuração mantém o
  que escolheu.
- **Sem o cartão abaixo do sino**: a notificação nova não abre mais o cartão que sumia
  sozinho no canto do Painel. Ela chega pelo aviso do Windows, pelo contador e pelo sino
  piscando, com o mesmo som.
- **Lembretes ganham aba própria**, no menu principal, entre **Contatos** e **Git**: a
  lista dos lembretes cadastrados, com **Novo lembrete**, editar e excluir, sai do botão
  **Lembretes** do sino e passa a ficar nela. As notificações dos lembretes continuam
  chegando no sino. Em **Configurações › Acessos**, a caixa **Lembretes** controla a aba
  e a seção do Resumo.
- **Cliente do contato criado pelo lembrete**: o **Adicionar contato** dos contatos em
  cópia do lembrete passa a mostrar o campo **Cliente**. Em lembrete de um cliente, ele
  oferece **Sem cliente** ou esse cliente, que já vem marcado; em lembrete sem cliente,
  qualquer cliente. Contato de outro cliente continua sem poder entrar em cópia de
  lembrete de um cliente. No cadastro de contato, a opção **Nenhum** passa a se chamar
  **Sem cliente**, como no filtro da aba Contatos.
- **Alerta da agenda passa a cobrar a tarefa, e não a OS**: em **Configurações › Avisos**,
  o alerta confere todos os eventos de hoje, e não só os que já terminaram, e avisa o
  evento de cliente cujo dia não tem tarefa nem OS na Experience. Tarefa aberta já conta
  como encaminhado. Novas opções:
  - **Periodicidade (minutos)**: de quanto em quanto tempo a rotina roda, no lugar dos 15
    minutos fixos. Padrão de fábrica: 120. A mudança vale em até um minuto.
  - **Monitorar também o próximo dia útil**: confere junto os eventos do próximo dia útil
    — numa sexta, os da segunda. Pula sábado e domingo, mas não feriados.
  - **Repetir o aviso a cada execução enquanto a pendência existir**: desmarcado, como
    vem, avisa uma vez por evento.

  O campo **Minutos após o fim do evento** deixa de existir, e o selo do Resumo passa de
  **Sem OS lançada** para **Sem tarefa na Experience**.

- **Página de perfil do instalador igual à aba Acessos**: o perfil vem numa lista, sem a
  descrição na frente de cada um, e logo abaixo ficam a caixa **Terceiro** e uma caixa
  por funcionalidade, do menu principal e do cadastro do cliente. Trocar o perfil marca o
  preset dele, e as caixas podem ser ajustadas antes de seguir; o que for desmarcado já
  nasce oculto no HUB SNK. Reinstalar abre a página com as escolhas da instalação
  anterior, e, como antes, nunca desfaz o que você ajustou depois em **Configurações ›
  Acessos**.
- Os perfis aparecem na ordem **Consultor**, **Analista**, **Gerente de Projetos** e
  **Desenvolvedor**, no instalador e na aba Acessos. O instalador novo começa em
  Consultor. O perfil **Gerente de projeto** passa a se chamar **Gerente de Projetos**.
- **O Git AutoSync não vem mais no instalador**: tem licença própria. Sem ele, a aba
  **Git** aparece acinzentada, com o botão **Instalar o Git AutoSync**, que confere se
  o Git está na máquina (sem ele, mostra onde baixá-lo) e baixa a versão mais recente
  do repositório do Git AutoSync. Instalado pelo HUB SNK, ele continua podendo sair
  junto na desinstalação.
- A aba **Git** não fica mais oculta por causa da escolha do Git AutoSync no
  instalador.

### Corrigido

- No cadastro do cliente, clicar várias vezes em **Adicionar nome completo** empilhava
  campos em branco: agora o botão leva ao campo em branco que já existe e para no limite
  de 20 nomes ([#86](https://github.com/CarlosSimao/hub-snk/issues/86)).
- A aba **OS** do cliente só achava a OS quando o nome da empresa na Experience era igual
  ao do cadastro, enquanto a aba **Agenda** aceitava um nome que começa com o outro: um
  cliente "Konica" via na Agenda os eventos da "KONICA MINOLTA BUSINESS SOLUTIONS DO
  BRASIL LTDA", mas não as OS dela. As duas abas passam a usar o mesmo critério.

## [2.2.1] - 2026-10-01

### Corrigido

- A atualização falhava com **"Falha ao desinstalar os arquivos do aplicativo antigo: 2"**
  quando algum programa aberto pelo HUB SNK — o WildFly da aba Local, um atalho, a IDE —
  continuava rodando: ele herdava a pasta da instalação como pasta de trabalho e a
  travava. O HUB SNK passa a rodar, e a abrir os programas, com a sua pasta de usuário.
  Um WildFly que já estava rodando antes desta versão precisa ser reiniciado uma vez.

## [2.2.0] - 2026-09-30

### Adicionado

- Todo e-mail enviado pelo HUB SNK — lembrete, aviso da agenda sem OS e e-mail de teste
  do SMTP — termina com uma linha discreta avisando que é um e-mail automático enviado
  pela ferramenta, com o link da página do projeto.

### Removido

- Os atalhos `Ctrl+1`, `Ctrl+2` e `Ctrl+3`, que alternavam entre o Painel, o SankhyaOm e
  a Experience. O menu **Guias** continua levando a cada uma pelo clique.

### Corrigido

- Sair do HUB SNK pela bandeja com o WhatsApp ou o Google Chat carregados não mostra
  mais o erro `Object has been destroyed`.

## [2.1.2] - 2026-09-30

### Alterado

- Aba **Sobre** das configurações: sai o card **Desenvolvido por**, e **Ajuda e Sugestões**
  mostra um item por linha — a issue no GitHub e o e-mail de contato.

## [2.1.1] - 2026-09-30

### Alterado

- **Git AutoSync desmarcado no instalador**: a caixa agora vem desmarcada. Quem não a
  marcar começa com a aba **Git** do menu e a seção **AutoSync** do cliente desligadas em
  **Configurações › Acessos**; dá para religá-las ali e instalar o Git AutoSync pela
  própria aba Git. Quem já usa o HUB SNK e atualiza mantém os acessos que tinha.

## [2.1.0] - 2026-09-30

### Adicionado

- **Git AutoSync no painel**: a aba **Git** do menu principal mostra e controla o commit
  e o push automáticos dos repositórios — situação da tarefa agendada, horários, rodar
  agora, mensagem do commit escrita por IA (com confirmação antes de ligar), pastas-raiz,
  histórico, log e, em cada repositório, **Commit**, **Push**, **Sincronizar** e
  **Merge Request**. **Adicionar todos os repositórios dos clientes** põe no AutoSync, de
  uma vez, os que têm pasta local. Quando uma ação falha, o bloco **Como resolver**
  explica o erro, traz os comandos para copiar e abre o terminal na pasta; nada é
  executado sozinho. Sem o Git AutoSync instalado, a aba oferece a instalação pelo
  pacote que veio com o HUB SNK. O HUB SNK nunca grava a configuração do AutoSync: tudo
  passa pelo próprio `git-autosync`.
- **Configurações › Git**: host e token do GitLab usados pelo Merge Request. O token vai
  para as variáveis de ambiente do seu usuário do Windows e não volta para a tela.
- **Buscar na página (`Ctrl+F`)**, em qualquer guia — Painel, SankhyaOm, Experience e
  bases de cliente —, como no Chrome: a barra abre no canto superior direito, busca
  enquanto você digita, também dentro dos frames, e mostra quantas ocorrências achou.
  `Enter` vai para a próxima, `Shift+Enter` para a anterior e `Esc` fecha. Não encontra
  texto dentro das telas Flash.
- **Painel de comunicação**: barra lateral com **WhatsApp Web**, **Gmail** e **Google
  Chat**, cada um aberto num painel por cima das guias, com login próprio que fica salvo.
  Mensagem nova gera aviso com contador no botão, som e notificação do Windows, e
  clicar na notificação abre o painel do serviço. A engrenagem da barra escolhe os
  botões que aparecem e se o WhatsApp e o Chat carregam escondidos ao abrir o HUB SNK
  (vem desligado: juntos, eles ocupam perto de 900 MB).
- **Busca rápida**: `Ctrl+K` (ou a lupa no topo do painel) abre uma caixa única que
  procura em clientes, bases, repositórios, links, projetos, contatos, atalhos e
  bases locais, sem ligar para acento nem maiúsculas. `Enter` abre o item — a base
  na guia com o login preenchido, o repositório na IDE, o atalho no programa — e
  `Ctrl+Enter` abre o cliente dele no painel. O que você abre por ali passa a
  aparecer primeiro. Respeita os acessos: o que está oculto não aparece na busca.
- **Atalho global `Ctrl+Shift+Espaço`**: traz o HUB SNK para a frente já com a busca
  aberta, com qualquer programa em foco.
- **Ajuda › Atalhos**, no menu ao lado da guia Painel: janela com todos os atalhos de
  teclado do aplicativo, da busca rápida e o global. A lista sai do próprio menu, então
  está sempre em dia com ele.
- **Ícone na bandeja do Windows**, com a busca rápida e duas caixas: **Atalho global**,
  que desliga o `Ctrl+Shift+Espaço` quando ele conflita com outro programa, e **Iniciar
  HUB SNK automaticamente**, que abre o HUB SNK junto com o Windows, escondido na
  bandeja. As duas escolhas valem para as próximas aberturas.
- **Conversar com o contato**: na aba Contatos e na do cliente, o contato com telefone
  ganha o botão **Conversar no WhatsApp**, e o com e-mail, **Escrever e-mail**. No
  aplicativo, os dois abrem no painel de comunicação: a conversa do número no WhatsApp
  Web e um e-mail novo no Gmail, já endereçado. Telefone sem código do país vale como
  brasileiro. Com o serviço desligado na engrenagem da barra, o botão abre no navegador.
- **Compatibilidade com Flash (Ruffle)**, no menu **Hub**: abre as telas Flex legadas do
  Sankhya Om, que pedem o Flash Player, no SankhyaOm e nas bases de cliente. Vem
  desligada: ligada, cada página do Sankhya carrega um script de 465 KB, e o motor
  (cerca de 14 MB) só é baixado pela tela que tiver conteúdo Flash. Desligada, nada é
  carregado. A troca vale para as telas abertas depois: a que já está aberta muda ao
  recarregar a guia.
- **Atualização automática**: o HUB SNK procura versão nova ao abrir e a cada 6 horas,
  baixa em segundo plano e avisa por notificação quando ela está pronta. Clique nela, ou
  em **Ajuda › Reiniciar para atualizar**, para instalar sem perder cadastro, perfil nem
  login; quem sai do programa sem reiniciar recebe a versão nova na saída. A caixa
  **Ajuda › Atualizar automaticamente** desliga tudo isso, e fica só o aviso do Painel.
  O Git AutoSync instalado não muda com a atualização automática.
- **Resumo do dia**, a nova tela inicial do Painel: os eventos da agenda de hoje (com o
  selo **Sem OS lançada** nos que o alerta da agenda já apontou), os lembretes que
  disparam ou já dispararam hoje, os repositórios com alguma pendência (os que precisam
  de ação primeiro), as OS do mês atual e do anterior que ainda não estão como
  **Concluído** e a versão nova do HUB SNK, quando houver. Cada item leva para onde se
  resolve, e cada seção some junto com a funcionalidade dela em **Configurações ›
  Acessos**. Só as OS vêm da Experience: a consulta roda ao abrir o Resumo e é
  reaproveitada até a próxima abertura, e cada seção aparece quando fica pronta, sem
  esperar as outras. As bases dos clientes ficam de fora.

### Alterado

- **A aba Repositórios do cliente passa a se chamar Git** e traz, no fim, a seção
  **AutoSync** com a situação e as ações do Git AutoSync para os repositórios dele. Em
  **Configurações › Acessos**, a caixa **Git** controla a aba e a caixa **AutoSync (na aba
  Git)**, só a seção.
- **Os lembretes saem do menu principal**: o botão **Lembretes** fica no painel de
  notificações (o sino) e abre a janela com a lista, o **Novo lembrete** e as ações de
  editar e excluir.
- **Fechar a janela esconde o HUB SNK na bandeja** em vez de encerrá-lo, para o atalho
  global e os avisos de mensagem nova continuarem valendo. Para sair, use _Hub_ ›
  _Sair_ ou o botão direito no ícone da bandeja.
- **A API passa a exigir o token do aplicativo** em todas as rotas, menos a
  `/api/healthz`. Antes, qualquer programa da máquina — inclusive de outro usuário
  do Windows no mesmo computador — lia o cadastro com as senhas das bases, dos
  bancos e do SMTP. O painel recebe o token do aplicativo por cookie e continua
  igual; chamadas de fora (scripts) precisam do cabeçalho `x-hub-token` — veja
  [Autenticação](docs/api.md#autenticação).

### Removido

- **Ajuda › Abrir o painel no navegador**: fora do aplicativo o painel não tem o
  token da API. Para desenvolver no navegador, o backend aceita `HUB_SEM_TOKEN=1`.

### Corrigido

- Depois de atualizar o HUB SNK, a desinstalação deixava de perguntar se removia o Git
  AutoSync: a marca de que foi o instalador quem o instalou ficava na pasta do programa,
  que toda atualização substitui. Ela passa a morar em `%LOCALAPPDATA%\HubSnk`, e a de
  uma instalação anterior é levada para lá na próxima atualização.

## [2.0.0] - 2026-09-29

Versão de quebra de compatibilidade (MAJOR): o HUB SNK passa a ser um aplicativo
desktop. Quem usa a versão 1 só precisa rodar o instalador novo — ele remove a
versão antiga e mantém o cadastro onde está.

### Adicionado

- **Aplicativo desktop (Electron)**, com instalador `HUB-SNK-Setup-<versão>.exe`
  por usuário, sem pedir administrador e sem exigir Node.js instalado. A janela
  tem as guias **Painel**, **Sankhya Om** e **Experience**, e cada base de cliente
  abre na sua própria guia, isolada das outras, com o login feito sozinho: o
  aplicativo preenche o usuário, avança para a etapa da senha, preenche a senha e
  clica em entrar.
- **Login automático no Sankhya Om e na Experience**: com a credencial salva, a
  guia que cai na tela de login entra sozinha, inclusive ao abrir o aplicativo.
  Se o Sankhya recusar a senha salva duas vezes seguidas, o login automático para,
  para não bloquear a conta, até a senha ser salva de novo em Credenciais Sankhya
  (ou o aplicativo ser reaberto).
- **Credenciais Sankhya**: usuário e senha do Sankhya Om e da Experience ficam no
  cofre do aplicativo (`safeStorage`, o cofre do sistema operacional), cifrados.
  A janela mostra a senha salva, com o olho para revelar o texto, e **Abrir guia**
  troca para a guia do sistema dentro do aplicativo. No topo dela fica **Meu
  código de usuário Sankhya OM**, com botão de salvar próprio: é ele que recorta a
  Agenda de Recursos para os seus eventos.
- **Acessos por perfil**: o instalador pergunta o perfil (Desenvolvedor,
  Consultor, Analista ou Gerente de projeto), e o preset dele oculta as abas que
  o perfil não usa. Em **Configurações › Acessos** dá para trocar o perfil e
  marcar ou desmarcar cada aba do menu principal e do cadastro do cliente. Salvar
  acessos alterados recarrega o Painel já com eles, sem fechar as guias do Sankhya
  e das bases.
- **Terceiro**, no instalador e em **Configurações › Acessos**: para quem não tem
  acesso ao Sankhya Om nem à Experience. Oculta Credenciais Sankhya, as abas
  Agenda e OS (do menu e do cliente), os nomes completos do cliente, o alerta da
  agenda e as guias **Sankhya Om** e **Experience** do aplicativo, que também
  deixa de logar sozinho nelas.
- **Git AutoSync no instalador**, opcional: commit e push automáticos dos
  repositórios, com tarefa diária, ícone na bandeja, atalhos, skill para os
  agentes de IA e entrada no PATH. A desinstalação pergunta se ele sai junto.
- **Agenda de Recursos e Experience** consultadas por janelas ocultas do
  aplicativo, que fazem o login web sozinhas com a credencial salva — sem Chrome
  separado e sem depender das guias que você está usando. A sessão da Experience
  é renovada antes de vencer.
- **Aba OS**, no menu principal e no cadastro do cliente: as Ordens de Serviço que
  você lançou na Experience, consultadas ao vivo mês a mês, com o horário, o
  intervalo e as tarefas realizadas de cada uma. A lista vai da mais recente para
  a mais antiga, com um agrupador por status à esquerda — quantidade do mês e uma
  cor por status; clicar filtra, e dá para marcar vários — e, à direita, o
  contador e o total de horas das OS visíveis. Na agenda, o evento com OS lançada
  ganha um selo com o status dela, nas mesmas cores.
- **Projetos no cadastro do cliente**, com anotações e links próprios, em cards
  que abrem recolhidos. E **agenda no cadastro do cliente**, com o vínculo por
  nome: os **nomes completos** do cliente (as razões sociais dele no Sankhya)
  casam o parceiro da agenda e a empresa das OS. No card de um evento da agenda
  geral, um botão vincula o parceiro a um cliente existente ou cadastra um novo.
- **SGBD do banco da base**: Oracle ou SQL Server e, no Oracle, a identificação
  por service name ou SID. A porta padrão acompanha o SGBD sem sobrescrever a que
  você digitou, e cada campo do banco ganha botão de copiar. Banco cadastrado
  antes é lido como Oracle por service name.
- **Importar .env**, na aba MCP das configurações: escolhe o `.env` do
  `sankhya-schema-mcp` e preenche o caminho e as variáveis com o conteúdo dele.
- **Onde os links abrem**, na aba Geral das configurações: uma escolha só, entre
  uma guia do HUB SNK e o navegador padrão do sistema, que vale para as bases, os
  repositórios, os links gerais e os links de projeto. Padrão: guia do HUB SNK.
- Links do painel que não estão no cadastro (GitHub, página de release) abrem no
  navegador do sistema.
- **F12** abre as ferramentas de desenvolvedor da guia ativa; Ctrl+Shift+I segue
  abrindo as da barra de guias.
- **Executável da IDE**, na aba Geral das configurações: o botão **Abrir IDE** de
  cada repositório passa a chamar o executável cadastrado ali, com a pasta como
  argumento — funciona com qualquer IDE (IntelliJ IDEA, VS Code, WebStorm, Rider
  e outras), em vez de só tentar descobrir o IntelliJ sozinho.
- **Painel de notificações**, no sino do topo: cada notificação nova aparece num
  cartão no canto direito, com som, e fica no painel até ser lida ou limpa.
- **SMTP**, em **Configurações › SMTP**, com botão de e-mail de teste: as
  notificações também podem sair por e-mail.
- **Alerta da agenda do dia sem OS lançada**, em **Configurações › Avisos**: a
  cada 15 minutos o HUB SNK confere os eventos de cliente de hoje na sua Agenda de
  Recursos e avisa, uma vez por evento, o que já terminou sem OS na Experience.
- **Lembretes**, no menu principal: resumo e texto livre numa data e hora ou
  recorrente por expressão cron (com modelos prontos e prévia das próximas
  ocorrências), opcionalmente ligados a um cliente e a um projeto dele, e com
  e-mail opcional. A notificação mostra o resumo em destaque e o texto abaixo; o
  e-mail tem o assunto `[HUB SNK] Lembrete - <resumo>` e corpo em HTML com a logo.
- **Contatos**, no menu principal e no cadastro do cliente: nome, cargo, telefone,
  e-mail e cliente opcional, com filtro por nome e por cliente. Um lembrete com
  e-mail pode copiar contatos: o destinatário do SMTP vai no "Para" e eles, em cópia.
- A aba **Sobre** das configurações ganha o e-mail de contato do autor, e o nome
  "HUB SNK" ali leva ao repositório no GitHub.

### Alterado

- A janela de **Configurações** ficou duas vezes mais larga, com as abas na ordem
  Geral, SMTP, Avisos, MCP, Atalhos, Acessos e Sobre, os campos lado a lado em
  Geral e MCP e o card **Ajuda e Sugestões** em Sobre. As variáveis do
  `sankhya-schema` na aba MCP ficam num grupo recolhível, fechado a cada abertura.
- O **repositório Git** deixa de ter nome próprio: a tela mostra a pasta do clone
  ou, sem ela, o fim da URL, e o caminho local passa a ser obrigatório no
  cadastro. O nome gravado antes é descartado sozinho, sem migração a rodar.
- O detalhe do cliente abre na aba **Bases** quando a Geral não tem anotações nem
  links.
- O menu do aplicativo (Hub, Guias, Janela, Ajuda) saiu da barra nativa e abre por
  um botão à esquerda da guia Painel, com os mesmos atalhos. O botão de recarregar
  foi redesenhado, e o texto de situação (backend, cookies do ERP, Experience)
  saiu da barra.
- O `hub-snk.env` deixa de ser lido. O backend escuta sempre em `127.0.0.1`, na
  porta 4100, e a ponte do aplicativo, na 4103. Para usar outras portas — uma
  segunda cópia ao lado da instalada, por exemplo —, defina `SANKHYA_HUB_URL` e
  `SANKHYA_DESKTOP_BRIDGE_PORT` antes de abrir o aplicativo.

### Removido

- A **PWA** e a janela `--app` do Edge ou do Chrome, com o service worker e o
  manifest.
- O **instalador por script** (`instalar-hub-snk.bat`/`.ps1`/`.sh`), os pacotes zip
  e tar.gz e os launchers `iniciar.vbs`/`iniciar.sh`.
- As variáveis `HUB_PERMITIR_REDE`, `HUB_NAVEGADOR` e `HUB_ABRIR_JANELA`. O
  `HUB_HOST` só aceita loopback.
- A distribuição para **macOS** e **Linux**: a versão 2 é só para Windows.

### Corrigido

- Salvar as variáveis do MCP com o caminho vazio dizia "Configurações salvas." e
  as descartava. Agora acusa o erro.
- Os balões de ajuda das legendas das configurações abriam abaixo do rodapé e
  criavam barra de rolagem.
- O balão de ajuda dos nomes completos do cliente abria abaixo do botão de
  adicionar, passava do rodapé da janela e criava barra de rolagem. Agora abre logo
  abaixo do rótulo.
- Base cadastrada em https cujo servidor rebaixa para http no redirecionamento
  deixava o login carregando para sempre na guia. Agora a guia volta para https.
- O seletor de pasta e de arquivo devolvia caminho com acento corrompido
  ("Área de Trabalho", "C:\Users\João"), e o caminho gravado não existia.
- Salvar ao mesmo tempo duas alterações da configuração, dos lembretes, dos
  contatos, das notificações ou do ambiente local podia perder uma delas.
- Os avisos disparados com um modal aberto ("Credencial salva", "X copiado",
  "Arquivo de exportação gerado") ficavam por baixo dele, ilegíveis.
- A barra "Marcar todas" da exportação aparecia vazia com uma única base, e
  "Manter todos os atuais / Substituir todos" apareciam sem conflito nenhum.
- Um erro ao gravar os nomes completos deixava o cliente já criado, e salvar de
  novo cadastrava um segundo.
- O script do WildFly não rodava com a pasta dele com espaço, e uma pasta com `&`
  no nome executava o texto depois do `&` como comando.
- O script padrão do terminal com `;` (`git fetch; git status`) era partido pelo
  Windows Terminal e abria com uma aba a mais.
- A importação de repositórios abria dois processos `git` por repositório de uma
  vez só — até mil numa pasta grande.

### Segurança

- O preenchimento automático só entrega usuário e senha a uma página do host
  esperado: a da própria base, ou `sankhya.com.br` para o Sankhya Om e a
  Experience. Antes, um redirecionamento ou um link clicado no meio do login
  recebia a credencial.
- O aplicativo instalado não usa um backend que não é dele: com a porta 4100
  ocupada por outro programa, avisa em vez de entregar o token do aplicativo a
  ele.
- Pop-up de uma base para outro site abre no navegador do sistema, e não numa
  janela do aplicativo sem barra de endereço.
- A senha do banco local deixa de ir na linha de comando do `docker exec`, que
  qualquer programa da máquina lê.
- Um remoto `https://usuario:token@...` importado deixa de levar o usuário e o
  token para o cadastro e para o arquivo exportado.

### Migração da versão 1

- O instalador encerra o servidor antigo, apaga o programa, o `hub-snk.env` e os
  atalhos antigos, e **não toca o cadastro** (`%LOCALAPPDATA%\HubSnk\dados`). O que
  estava na pasta do programa e não era dele vai para
  `%LOCALAPPDATA%\HubSnk\restos-da-versao-pwa-<data>`; o registro fica em
  `%LOCALAPPDATA%\HubSnk\remocao-da-versao-pwa.log`.
- Cadastro numa pasta escolhida à mão (`HUB_DADOS_DIR`) continua sendo usado.
- Uma porta diferente de 4100 no `hub-snk.env` deixa de valer, e o log da
  remoção avisa.

## [1.1.0] - 2026-08-13

### Adicionado

- **Exportar cadastros para arquivo**, no botão ao lado do **Importar**, no pé da
  lista de clientes. Um assistente de duas etapas: marcar os clientes e escolher
  o que sai de cada um. Nome do cliente, URL e tipo de cada base sempre saem;
  **Credenciais** acrescenta usuário e senha, e **Banco** acrescenta os dados do
  banco vinculado. As duas colunas têm marcar e desmarcar todos, e ficam
  bloqueadas no cliente que não tem o que exportar nelas.

- **Importar cadastros de arquivo do HUB SNK**, opção nova do assistente de
  importação. Lê tanto o arquivo do **Exportar** quanto o `.txt` do
  **Compartilhar** de um cliente — o formato é o mesmo. A etapa de conferência
  mostra o que entra direto e, para cada base cuja URL já está cadastrada, o
  cadastro atual e o importado lado a lado, com a marca **diferente** em cada
  campo que muda. Toda decisão nasce em "manter o atual", e há **Manter todos os
  atuais** e **Substituir todos** para decidir em bloco.

  Substituir troca só o que o arquivo trouxe: exportação sem "Credenciais"
  preserva o usuário e a senha já gravados, e sem "Banco" preserva o banco
  vinculado — campo não exportado não é campo apagado.

- **Atalho e início na sessão no macOS**, que antes não existiam. O instalador
  criava um `.desktop` do XDG nos dois casos — arquivo que o macOS ignora em
  silêncio —, e o Mac ficava sem atalho e sem início automático mesmo tendo
  respondido _Sim_. Agora o atalho é um `HUB SNK.app` em `~/Applications`, e o
  início na sessão é um LaunchAgent em `~/Library/LaunchAgents`, carregado na
  hora. A desinstalação remove os dois.

- **Janela própria no macOS** ao rodar `node src/index.ts` direto do pacote. A
  procura por navegador só conhecia nome de comando do Linux, que no macOS nunca
  existe, e a tela sempre acabava numa aba comum. Agora o Chrome, o Chromium, o
  Edge e o Brave são procurados como aplicativo, em `/Applications` e em
  `~/Applications`.

### Corrigido

- **Botão que dizia ter aberto o programa sem ter aberto.** Abrir a pasta, o
  terminal, o IntelliJ ou um atalho respondia sucesso assim que o processo
  nascia — ou mesmo sem ele nascer. Sem `xdg-open` no Linux, o botão **Arquivos**
  não fazia nada e a falha só aparecia no log do servidor. Agora o HUB SNK espera
  um instante para ver se o programa sobreviveu e mostra o aviso na tela quando
  ele não subiu.

- **Terminal que não abria no Linux mesmo havendo um instalado.** O primeiro
  candidato da lista encerrava a busca por ter nascido, ainda que morresse no
  argumento seguinte — o caso do `x-terminal-emulator` apontando para um emulador
  que não aceita `--working-directory`. Agora a busca continua até um deles de
  fato abrir.

- **Atalho do menu quebrado quando a pasta de instalação tinha espaço no nome**,
  no Linux: o `Exec` do `.desktop` agora leva o caminho entre aspas.

- **Atualização que deixava arquivo velho para trás.** Reinstalar copiava por
  cima sem apagar nada, então um arquivo removido do projeto sobrevivia dentro de
  `src` ou `public` na sua instalação. Agora cada item do pacote é removido antes
  de ser copiado. Só o que o pacote traz é tocado: instalação numa pasta com
  outras coisas dentro não perde nada. Vale para os dois instaladores.

- **Ligar o banco local no Linux, que nem tentava subir o Docker.** A ação
  respondia direto que a inicialização automática não era suportada. Agora o HUB
  SNK sobe o serviço de usuário do systemd — `docker-desktop` e, na falta dele, o
  `docker` rootless —, os dois sem root. O Docker Engine como serviço do sistema
  continua de fora, porque exige `sudo`; nesse caso a mensagem mostra o comando.

- **Launcher do Linux sem `pgrep`, que subia um segundo servidor em cima do
  primeiro.** Sem o comando, a busca por processo devolvia vazio em vez de erro:
  o `hub-snk.sh` achava que nada estava no ar e falhava com `EADDRINUSE`, e o
  `parar` informava que nada estava rodando. Agora o launcher e o instalador
  conferem o `pgrep` antes de qualquer coisa e dizem qual pacote instalar.

- **Atalho para script no macOS, que abria no editor em vez de rodar.** Todo
  atalho era entregue ao `open`, que decide pela associação de tipo — e a de um
  `.sh` costuma ser o Xcode ou o bloco de notas. Agora o arquivo com bit de
  execução é chamado direto, como já era no Linux. O pacote `.app` e o
  `.command` seguem com o `open`, que é quem sabe iniciá-los.

## [1.0.0] - 2026-08-10

Primeira versão distribuída ao time.

### O que o HUB SNK faz

- **Cadastro de clientes**, com as bases e os repositórios Git de cada um. Roda
  na sua máquina, sem Docker, sem banco de dados e sem autenticação.

- **Diagnóstico dos repositórios Git**: cada repositório com caminho local ganha
  um selo com a branch atual e a pendência mais grave — pasta ausente, remoto
  faltando, merge pela metade, conflito, `.sankhya-mcp.env` rastreado, arquivo
  não commitado, commit não enviado, branch sem upstream, stash pendente. Cada
  item vem com o comando que resolve. Nada disso usa a rede.

- **Bases locais**: ligam, param e reiniciam o WildFly da máquina, com a situação
  do serviço, o log ao vivo e o `.sankhya-mcp.env` da instalação.

- **Atalhos** para programas da máquina, e botões para abrir a pasta, o
  terminal e o IntelliJ de cada repositório. A lista ganha uma busca por nome e
  caminho quando passa de cinco atalhos.

- **Seletor de pasta do sistema** nos campos de caminho — o do repositório e o
  do WildFly da base local —, porque o navegador não entrega o caminho absoluto
  de uma pasta escolhida.

- **Aviso de versão nova** no rodapé, comparando a versão em uso com a última
  release publicada no GitHub.

### Instalação

- Pacotes para Windows (`.zip`), Linux e macOS (`.tar.gz`), anexados a cada
  release. **Node.js 22.18 ou mais novo é pré-requisito** — o Node não vai
  dentro dos pacotes.

- Dá para usar sem instalar: `node src\index.ts` da pasta descompactada sobe o
  servidor e abre a janela do HUB SNK sozinho, sem barra de endereço e sem abas.
  No Linux e no macOS, `./hub-snk.sh` faz o mesmo.

- Instalação por script — `instalar-hub-snk.bat` no Windows,
  `./instalar-hub-snk.sh` no Linux e no macOS —, com atalho e início automático
  na sessão. Pergunta a pasta do programa e os cinco parâmetros do servidor
  (`HUB_PORTA`, `HUB_HOST`, `HUB_PERMITIR_REDE`, `HUB_DADOS_DIR` e
  `HUB_NAVEGADOR`), cada um com o valor padrão pronto. As respostas ficam num
  `hub-snk.env` legível, que o launcher lê a cada abertura.

  > No Windows 11, desbloqueie o `.zip` nas propriedades **antes** de
  > descompactar: sem isso o Controle Inteligente de Aplicativos barra os
  > scripts.

- Remoção por script, que encerra o servidor, apaga atalhos, programa e
  configuração, e **deixa o cadastro onde está**.

### Dados

- Os arquivos de dados são gravados num envelope com `versaoDoEsquema`. Um
  cadastro gravado por uma versão mais nova é recusado com aviso, em vez de ter
  o que não se reconhece descartado em silêncio. Formato antigo é migrado na
  primeira abertura, com cópia de segurança antes de qualquer reescrita.

- O cadastro mora fora da pasta do programa: atualizar e desinstalar não o
  tocam. `HUB_DADOS_DIR` aponta para outro lugar — uma pasta de nuvem, por
  exemplo, que é o que dá backup.

### Segurança

- Toda requisição tem os cabeçalhos `Host` e `Origin` conferidos antes de chegar
  às rotas. Isso barra um site aberto no seu navegador chamando a API local, e
  um domínio apontado para `127.0.0.1`. A API não tem autenticação, devolve as
  senhas do cadastro e abre programas da máquina — sem a conferência, estar no
  loopback não bastava.

- `HUB_HOST` fora do loopback não sobe sozinho: precisa de
  `HUB_PERMITIR_REDE=1`, dito de propósito. A instalação mostra o que a
  exposição significa antes de gravar.

[não publicado]: https://github.com/CarlosSimao/hub-snk/compare/v2.39.1...HEAD
[2.39.1]: https://github.com/CarlosSimao/hub-snk/compare/v2.39.0...v2.39.1
[2.39.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.38.0...v2.39.0
[2.38.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.37.0...v2.38.0
[2.37.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.36.0...v2.37.0
[2.36.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.35.0...v2.36.0
[2.35.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.34.0...v2.35.0
[2.34.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.33.0...v2.34.0
[2.33.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.32.0...v2.33.0
[2.32.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.31.0...v2.32.0
[2.31.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.30.0...v2.31.0
[2.30.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.29.1...v2.30.0
[2.29.1]: https://github.com/CarlosSimao/hub-snk/compare/v2.29.0...v2.29.1
[2.29.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.28.0...v2.29.0
[2.28.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.27.5...v2.28.0
[2.27.5]: https://github.com/CarlosSimao/hub-snk/compare/v2.27.4...v2.27.5
[2.27.4]: https://github.com/CarlosSimao/hub-snk/compare/v2.27.3...v2.27.4
[2.27.3]: https://github.com/CarlosSimao/hub-snk/compare/v2.27.2...v2.27.3
[2.27.2]: https://github.com/CarlosSimao/hub-snk/compare/v2.27.1...v2.27.2
[2.27.1]: https://github.com/CarlosSimao/hub-snk/compare/v2.27.0...v2.27.1
[2.27.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.26.0...v2.27.0
[2.26.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.25.0...v2.26.0
[2.25.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.24.0...v2.25.0
[2.24.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.23.1...v2.24.0
[2.23.1]: https://github.com/CarlosSimao/hub-snk/compare/v2.23.0...v2.23.1
[2.23.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.22.0...v2.23.0
[2.22.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.21.1...v2.22.0
[2.21.1]: https://github.com/CarlosSimao/hub-snk/compare/v2.21.0...v2.21.1
[2.21.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.20.1...v2.21.0
[2.20.1]: https://github.com/CarlosSimao/hub-snk/compare/v2.20.0...v2.20.1
[2.20.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.19.2...v2.20.0
[2.19.2]: https://github.com/CarlosSimao/hub-snk/compare/v2.19.1...v2.19.2
[2.19.1]: https://github.com/CarlosSimao/hub-snk/compare/v2.19.0...v2.19.1
[2.19.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.18.1...v2.19.0
[2.18.1]: https://github.com/CarlosSimao/hub-snk/compare/v2.18.0...v2.18.1
[2.18.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.17.2...v2.18.0
[2.17.2]: https://github.com/CarlosSimao/hub-snk/compare/v2.17.1...v2.17.2
[2.17.1]: https://github.com/CarlosSimao/hub-snk/compare/v2.17.0...v2.17.1
[2.17.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.16.1...v2.17.0
[2.16.1]: https://github.com/CarlosSimao/hub-snk/compare/v2.16.0...v2.16.1
[2.16.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.15.0...v2.16.0
[2.15.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.14.0...v2.15.0
[2.14.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.13.0...v2.14.0
[2.13.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.12.0...v2.13.0
[2.12.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.11.0...v2.12.0
[2.11.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.10.1...v2.11.0
[2.11.0-beta.1]: https://github.com/CarlosSimao/hub-snk/compare/v2.10.1...v2.11.0-beta.1
[2.10.1]: https://github.com/CarlosSimao/hub-snk/compare/v2.10.0...v2.10.1
[2.10.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.9.0...v2.10.0
[2.9.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.8.0...v2.9.0
[2.8.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.7.0...v2.8.0
[2.7.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.6.0...v2.7.0
[2.6.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.5.0...v2.6.0
[2.5.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.4.0...v2.5.0
[2.4.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.3.0...v2.4.0
[2.3.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.2.1...v2.3.0
[2.2.1]: https://github.com/CarlosSimao/hub-snk/compare/v2.2.0...v2.2.1
[2.2.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.1.2...v2.2.0
[2.1.2]: https://github.com/CarlosSimao/hub-snk/compare/v2.1.1...v2.1.2
[2.1.1]: https://github.com/CarlosSimao/hub-snk/compare/v2.1.0...v2.1.1
[2.1.0]: https://github.com/CarlosSimao/hub-snk/compare/v2.0.0...v2.1.0
[2.0.0]: https://github.com/CarlosSimao/hub-snk/compare/v1.1.0...v2.0.0
[1.1.0]: https://github.com/CarlosSimao/hub-snk/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/CarlosSimao/hub-snk/releases/tag/v1.0.0
