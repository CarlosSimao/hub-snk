import type { ConfiguracaoDoAssistenteDeIa } from './kanban/tiposDoKanban.ts';

/**
 * `opcoes` são argumentos a mais na linha do assistente, digitados como no terminal
 * (`--dangerously-skip-permissions`, por exemplo). Vazio não acrescenta nada.
 */
export interface ConfiguracaoDoAssistenteDoRepositorio extends ConfiguracaoDoAssistenteDeIa {
  opcoes: string;
}

/**
 * Ajustes que valem para o HUB SNK inteiro, não para um cliente específico.
 *
 * `intervaloDeExecucaoAutomaticaSegundos` é a frequência de tudo que a tela
 * refaz sozinha enquanto está aberta: o diagnóstico Git dos repositórios, a
 * situação de cada banco local (container + login no banco), de cada base
 * local (serviço + HTTP em localhost) e das bases do cliente selecionado.
 *
 * `tempoLimiteSegundos` é quanto tempo cada uma dessas checagens espera por
 * resposta antes de desistir e considerar o alvo fora do ar: HTTP da base do
 * cliente, TCP/HTTP do WildFly local e os comandos `docker` da situação do
 * banco. Não vale para os comandos `git`, que mantêm limites próprios.
 *
 * `caminhoDoSchemaMcp` é a pasta de instalação do `sankhya-schema-mcp`. As
 * credenciais do banco não ficam aqui: são gravadas no `.env` dessa pasta, que
 * é de onde o próprio MCP as lê. Vazio desliga a gravação.
 *
 * `atalhos` são programas da máquina disparados pelo botão de atalhos da barra
 * do topo.
 *
 * `caminhoDoExecutavelDaIde` é o executável da IDE usada no botão "Abrir IDE"
 * de cada repositório. Vazio desliga o botão: sem IDE escolhida, não há o que
 * abrir.
 *
 * `destinoDosLinks` vale para todo link clicável do cadastro — bases,
 * repositório, links gerais e de projeto —, uma escolha só em vez de uma por
 * tipo de link.
 *
 * `experiencePersonId` é o `person_id` do usuário logado no Sankhya Experience —
 * uma conta global dele, a mesma em qualquer projeto. Alimenta a aba OS (geral e do
 * cadastro do cliente, esta última recortando pelo nome da empresa). Vazio desliga
 * a aba OS por inteiro: sem ele não há como identificar de quem são as OS. Campo
 * interno, sem tela própria: é preenchido sozinho ao capturar a sessão do Sankhya
 * Experience (`descobrirPersonId`), nunca digitado pelo usuário.
 *
 * `sankhyaOmCodUsu` é o `CODUSU` do usuário logado no SankhyaOm (ERP) — diferente
 * do `person_id` do Experience, e sem forma automática de descobrir a partir da
 * sessão capturada (só cookies e nenhum deles carrega o valor). Por isso, ao
 * contrário de `experiencePersonId`, é digitado à mão no topo de Sankhya ID.
 *
 * `perfil` e `funcionalidadesOcultas` são os acessos de Configurações › Acessos. A
 * lista guarda o que está oculto, e não o que está visível, para que uma
 * funcionalidade criada numa versão futura já nasça visível para todo mundo. Ocultar
 * só tira a funcionalidade da tela: não é controle de permissão, e a API segue
 * respondendo.
 *
 * `smtp` é o servidor que envia os e-mails das notificações, e `alertaDaAgenda` liga o
 * aviso de agenda sem tarefa no Experience. A senha do SMTP fica em texto puro neste
 * arquivo, como as senhas das bases no `clientes.json`.
 *
 * `nomeDoUsuario`, `empresaDoUsuario`, `timeDoUsuario`, `cargoDoUsuario` e `emailDoUsuario`
 * dizem quem é a pessoa que usa o aplicativo. A empresa é a dela (onde trabalha), e não o
 * cadastro de clientes do Sankhya. Nome, empresa, time e e-mail são obrigatórios para abrir
 * um relato ao suporte; o cargo vai junto quando preenchido. Fora isso, nada os exige.
 *
 * `backup` é a cópia de segurança da pasta de dados: a periódica, numa pasta do
 * computador, e a mantida no Google Drive conectado.
 *
 * `boasVindasConcluidas` diz se a pessoa já passou pelo assistente de boas-vindas, que
 * pergunta a identificação, o perfil e o Terceiro no primeiro uso.
 *
 * `caminhoDoWebConnection` é o executável que inicia o Sankhya Web Connection, escolhido
 * pelo indicador do topo quando ele não está na instalação padrão. Vazio usa a padrão.
 * Campo interno, sem tela própria, como `experiencePersonId`.
 */
export interface ConfiguracaoGlobal {
  intervaloDeExecucaoAutomaticaSegundos: number;
  tempoLimiteSegundos: number;
  caminhoDoSchemaMcp: string;
  atalhos: Atalho[];
  destinoDosLinks: DestinoDeLink;
  caminhoDoExecutavelDaIde: string;
  experiencePersonId: string;
  sankhyaOmCodUsu: string;
  perfil: PerfilProfissional;
  funcionalidadesOcultas: Funcionalidade[];
  /** Terceiro não tem acesso ao SankhyaOm nem ao Experience: o que depende deles some. */
  terceiro: boolean;
  smtp: ConfiguracaoSmtp;
  alertaDaAgenda: AlertaDaAgenda;
  /** Quem gera as tarefas do kanban a partir do documento de escopo. */
  assistenteDeIa: ConfiguracaoDoAssistenteDeIa;
  /** Quem o botão do assistente abre no terminal, na pasta do repositório. */
  assistenteDoRepositorio: ConfiguracaoDoAssistenteDoRepositorio;
  nomeDoUsuario: string;
  empresaDoUsuario: string;
  timeDoUsuario: string;
  /** Opcional: só aparece em quem cobra a tarefa da agenda e no relato ao suporte. */
  cargoDoUsuario: string;
  emailDoUsuario: string;
  backup: ConfiguracaoDeBackup;
  boasVindasConcluidas: boolean;
  caminhoDoWebConnection: string;
  /**
   * Liga o `git fetch` a cada 30 minutos nos repositórios que estão na branch principal e
   * o aviso de branch principal atrás ou divergente do remoto.
   */
  avisoDaBranchPrincipal: boolean;
}

/**
 * Cópia de segurança da pasta de dados.
 *
 * `ativo`, `pasta`, `copiasMantidas` e a agenda são do backup periódico numa pasta do
 * computador; sem pasta escolhida ele não roda, mesmo ligado. O backup só é gravado quando
 * os dados mudaram desde o anterior: cópias idênticas empurrariam as versões diferentes
 * para fora das mantidas.
 *
 * A agenda: `frequencia` `intervalo` roda a cada `intervaloHoras`; `diaria`, `semanal` e
 * `mensal` rodam no `horario` (`HH:MM`, hora local), no `diaDaSemana` (0 é domingo) ou no
 * `diaDoMes` (1 a 28, que existem em todo mês).
 *
 * `espelharNoDrive` mantém no Google Drive conectado uma cópia sempre atual. A conta
 * conectada não fica aqui: o token mora no cofre do shell desktop, fora da pasta de dados.
 */
export interface ConfiguracaoDeBackup {
  ativo: boolean;
  pasta: string;
  frequencia: FrequenciaDoBackup;
  intervaloHoras: number;
  horario: string;
  diaDaSemana: number;
  diaDoMes: number;
  copiasMantidas: number;
  espelharNoDrive: boolean;
}

export const FREQUENCIAS_DO_BACKUP = ['intervalo', 'diaria', 'semanal', 'mensal'] as const;

export type FrequenciaDoBackup = (typeof FREQUENCIAS_DO_BACKUP)[number];

/**
 * `ssl`: TLS desde a conexão (porta 465, em geral). `starttls`: conexão aberta que
 * exige subir para TLS (porta 587). `nenhuma`: sem TLS, só para servidor da rede local.
 */
export const SEGURANCAS_SMTP = ['ssl', 'starttls', 'nenhuma'] as const;

export type SegurancaSmtp = (typeof SEGURANCAS_SMTP)[number];

/** Servidor de envio dos e-mails das notificações. Host vazio desliga o e-mail. */
export interface ConfiguracaoSmtp {
  host: string;
  porta: number;
  seguranca: SegurancaSmtp;
  /** Vazio envia sem autenticação. */
  usuario: string;
  senha: string;
  remetente: string;
  destinatario: string;
}

/* Duas semanas úteis: mais que isso, a cobrança vira ruído de atendimento já esquecido. */
export const MAXIMO_DE_DIAS_UTEIS_RETROATIVOS = 10;

/**
 * Aviso de evento da agenda sem tarefa nem OS no Experience. Roda a cada
 * `intervaloHoras`, olha o dia atual e, com `incluirProximoDiaUtil`, também o próximo
 * dia útil, e `diasUteisRetroativos` volta essa quantidade de dias úteis para cobrar o
 * atendimento já feito sem tarefa. Sem `repetirAteResolver`, avisa uma vez por evento por
 * dia; com ele, em toda execução. Com `enviarEmail`, os `contatoIdsEmCopia` e o
 * solicitante da DS citada no evento vão em cópia do e-mail. Com `diasParaGerencia`
 * (dias úteis de atraso, até `diasUteisRetroativos`; 0 desliga), o e-mail do evento
 * passado para nesse dia e espera a decisão do usuário (`DecisaoDeCobranca`).
 */
export interface AlertaDaAgenda {
  ativo: boolean;
  intervaloHoras: number;
  incluirProximoDiaUtil: boolean;
  diasUteisRetroativos: number;
  diasParaGerencia: number;
  repetirAteResolver: boolean;
  enviarEmail: boolean;
  contatoIdsEmCopia: string[];
}

/**
 * `hub`: guia do aplicativo desktop. `navegador-padrao`: o navegador do sistema.
 * Quem aplica é o shell (`desktop/src/interface/tabs.ts`); com o painel aberto num
 * navegador comum, os links abrem nele de qualquer jeito.
 */
export const DESTINOS_DE_LINK = ['hub', 'navegador-padrao'] as const;

export type DestinoDeLink = (typeof DESTINOS_DE_LINK)[number];

/** Perfil do profissional que usa o HUB SNK: define o preset de funcionalidades visíveis. */
export const PERFIS_PROFISSIONAIS = [
  'desenvolvedor',
  'consultor',
  'analista',
  'gerente-de-projeto',
] as const;

export type PerfilProfissional = (typeof PERFIS_PROFISSIONAIS)[number];

/**
 * Funcionalidades que o usuário pode ocultar: as abas do menu principal e as do
 * cadastro do cliente. Clientes (menu) e Geral (cliente) ficam de fora de propósito:
 * sem elas a tela abriria vazia.
 */
export const FUNCIONALIDADES = [
  'local',
  'agenda',
  'agenda.solicitacoes',
  'kanban',
  'os',
  'lembretes',
  'contatos',
  'cliente.bases',
  'cliente.repositorios',
  /* Situação, filtro e indicadores do Git, MCP e os botões de terminal, IDE e assistente de cada diretório. */
  'cliente.git',
  'cliente.projetos',
  'cliente.agenda',
  'cliente.os',
  'cliente.contatos',
  'autosync',
  'cliente.autosync',
] as const;

export type Funcionalidade = (typeof FUNCIONALIDADES)[number];

/**
 * Atalho para um programa da máquina.
 *
 * O caminho é entregue ao despachante do sistema, e não executado direto, para
 * que `.exe`, `.lnk`, `.bat` e qualquer extensão associada abram do mesmo jeito.
 */
export interface Atalho {
  id: string;
  nome: string;
  caminhoDoExecutavel: string;
}

export const TIPOS_DE_BASE = ['producao', 'teste', 'outro'] as const;

export type TipoDeBase = (typeof TIPOS_DE_BASE)[number];

/**
 * Base de um cliente.
 *
 * A senha é gravada em texto puro: o HUB SNK roda apenas na máquina do usuário,
 * sem autenticação, e qualquer chave de criptografia ficaria no mesmo disco que
 * o arquivo cifrado. Por isso `dados-hub-snk/` está no `.gitignore`; sincronizar
 * a pasta com a nuvem é escolha do usuário, ciente de que a senha sobe legível.
 */
export const SGBDS = ['oracle', 'sqlserver'] as const;

export type Sgbd = (typeof SGBDS)[number];

export const IDENTIFICADORES_ORACLE = ['service-name', 'sid'] as const;

export type IdentificadorOracle = (typeof IDENTIFICADORES_ORACLE)[number];

/**
 * Banco de dados vinculado a uma base. No máximo um por base.
 *
 * `nomeDoServico` guarda o service name ou o SID no Oracle (conforme
 * `identificadorOracle`) e o nome do database no SQL Server — o campo nasceu
 * quando só havia Oracle e manteve o nome para não migrar os dados gravados.
 * `identificadorOracle` não tem efeito no SQL Server.
 */
export interface BancoDeDados {
  sgbd: Sgbd;
  identificadorOracle: IdentificadorOracle;
  host: string;
  porta: number;
  nomeDoServico: string;
  usuario: string;
  senha: string;
}

export interface Base {
  id: string;
  url: string;
  tipo: TipoDeBase;
  usuario: string;
  senha: string;
  bancoDeDados?: BancoDeDados;
  /**
   * Dashboard HUB - Workbench implantado nesta base. Quem grava é outra aplicação; o HUB
   * SNK só lê (para o lembrete de 4 em 4 horas) e preserva ao editar a base. Ausente vale
   * `false`.
   */
  dashboardImplantado?: boolean;
}

/**
 * Diretório de um cliente (aba Diretórios): qualquer pasta, com ou sem Git.
 *
 * O nome carrega o sufixo `Git` para não se confundir com `RepositorioClientes`,
 * que é a camada de persistência e não uma entidade; vem de quando todo item era
 * repositório Git.
 */
export interface RepositorioGit {
  id: string;
  /** Página do repositório remoto (http/https). Ausente em pasta sem Git ou sem remoto. */
  url?: string;
  /** Pasta na máquina. Obrigatória no cadastro; ausente só em repositório antigo não clonado. */
  caminhoLocal?: string;
  /**
   * Branch em que o projeto deve estar e que deve acompanhar o remoto. Opcional: sem ela
   * (e sem `origin/HEAD` para deduzi-la ao salvar) a comparação com a principal não é feita.
   */
  branchPrincipal?: string;
}

/**
 * Link relevante do cliente: portal, painel, documentação, chamado.
 *
 * Não tem caminho local nem situação acompanhada — é só um endereço nomeado que
 * o usuário abre no navegador, sem nada da máquina por trás.
 */
export interface LinkDoCliente {
  id: string;
  nome: string;
  url: string;
}

/**
 * Gravidade de uma pendência do repositório.
 *
 * `erro` é o que pede ação agora — risco de perder trabalho, de vazar segredo
 * ou de o repositório nem existir. `atencao` é pendência normal de fluxo.
 * `desconhecido` é quando não deu para verificar, e nunca deve ser lido como
 * "está tudo certo". `ok` é observação sem cobrança: nada está errado, mas há
 * algo a informar — uma branch já mergeada que pode ser excluída, por exemplo.
 */
export const SEVERIDADES = ['erro', 'atencao', 'desconhecido', 'ok'] as const;

export type Severidade = (typeof SEVERIDADES)[number];

export const PROVEDORES_GIT = ['github', 'gitlab', 'desconhecido'] as const;

export type ProvedorGit = (typeof PROVEDORES_GIT)[number];

/** Um problema encontrado no repositório local, com o comando que o resolve. */
export interface PendenciaGit {
  codigo: string;
  severidade: Severidade;
  mensagem: string;
  comandoSugerido?: string;
}

/**
 * Retrato do repositório local num instante.
 *
 * É estado do disco, não do cadastro — por isso não fica em `RepositorioGit` e
 * é servido por rota própria.
 */
export interface SituacaoGit {
  severidade: Severidade;
  branchAtual: string | null;
  provedor: ProvedorGit | null;
  pendencias: PendenciaGit[];
  verificadoEm: string;
}

/**
 * Um projeto do cliente: agrupa anotações e links próprios, separados dos
 * gerais do cliente — por exemplo, um addon específico em desenvolvimento.
 */
export interface Projeto {
  id: string;
  nome: string;
  /** Texto livre sobre o projeto. */
  anotacoes: string;
  links: LinkDoCliente[];
  criadoEm: string;
  atualizadoEm: string;
}

/**
 * Cliente cadastrado no HUB SNK.
 *
 * As datas são strings ISO 8601 porque o estado é serializado em JSON e
 * consumido direto pelo frontend, sem camada de conversão.
 */
export interface Cliente {
  id: string;
  nome: string;
  /** Texto livre sobre o cliente: contatos, particularidades, lembretes. */
  anotacoes: string;
  bases: Base[];
  repositorios: RepositorioGit[];
  links: LinkDoCliente[];
  projetos: Projeto[];
  /**
   * Razões sociais deste cliente no SankhyaOm/Experience — o nome do cadastro
   * do hub raramente bate com o nome de lá (abreviado, com sufixo societário,
   * de matriz/filial diferente). É o ÚNICO vínculo com o Sankhya: casa a empresa
   * da OS (`aba OS do cliente`) e o parceiro da Agenda (`aba Agenda do cliente`),
   * os dois pelo nome. Vazio cai no `nome` do cadastro.
   */
  nomesCompletos: string[];
  criadoEm: string;
  atualizadoEm: string;
}

/**
 * Base local do WildFly, independente de cliente — a instância que roda na
 * máquina do usuário, não a base de um cliente cadastrado.
 *
 * Tem `caminhoWildfly` (WildFly instalado na máquina) ou `container` (WildFly
 * num container Docker), nunca os dois.
 */
export interface BaseLocal {
  id: string;
  nome: string;
  caminhoWildfly?: string;
  container?: string;
  porta: number;
  /**
   * Login do SankhyaOm desta base, preenchido sozinho quando ela abre numa guia do HUB
   * SNK. Opcional; ausente nas gravadas antes do campo existir. Senha em texto puro, como
   * na `Base` de cliente.
   */
  usuario?: string;
  senha?: string;
  /** Volumes Docker criados pelo HUB SNK junto com o container; ausente quando o container veio de fora. */
  volumes?: string[];
  criadoEm: string;
  atualizadoEm: string;
}

/**
 * Banco de dados local, independente de cliente e de `BaseLocal` — cadastro à
 * parte, sem vínculo obrigatório com uma base específica.
 *
 * `nomeDoServico` guarda o service name ou SID no Oracle e o nome do database
 * no SQL Server, como em `BancoDeDados`.
 */
export interface BancoLocal {
  id: string;
  sgbd: Sgbd;
  container: string;
  /** Volumes Docker criados pelo HUB SNK junto com o container; ausente quando o container veio de fora. */
  volumes?: string[];
  host: string;
  porta: number;
  nomeDoServico: string;
  usuario: string;
  senha: string;
  criadoEm: string;
  atualizadoEm: string;
}

export const SISTEMAS_SANKHYA = ['sankhya-erp', 'sankhya-experience'] as const;
export type SistemaSankhya = (typeof SISTEMAS_SANKHYA)[number];

/**
 * Estado do Sankhya ID (o login único) e da sessão de um dos sistemas, guardados pelo
 * cofre do shell desktop — diz se há valor guardado e para qual usuário, nunca a senha.
 * A senha é cifrada com `safeStorage` fora do processo do backend; só o shell a decripta.
 */
export interface StatusCredencial {
  sistema: SistemaSankhya;
  usuario: string;
  definido: boolean;
  /** Recado da migração do cofre antigo (usuários diferentes); vazio no normal. */
  aviso: string;
  /** ISO-8601 do `exp` do JWT capturado, quando há um. Vazio sem sessão. */
  sessaoExpiraEm: string;
  sessaoCapturada: boolean;
  /** O estado real, o mesmo do sino: ver `src/sankhya/estadoDaConexao.ts`. */
  estado: EstadoDaConexao;
  /** Até quando vale a sessão atual (ISO-8601); vazio sem sessão conhecida. */
  venceEm: string;
  /** Vence ainda no expediente de hoje: o selo oferece Renovar. */
  renovarHoje: boolean;
}

export type EstadoDaConexao = 'conectado' | 'pede-codigo' | 'vencida' | 'desconectado';

/* ------------------- Agenda de Recursos (Sankhya ERP) -------------------- */

/** Um consultor na Agenda de Recursos. */
export interface RecursoAgenda {
  codusu: number | null;
  nomeusu: string;
  codcargo: number | null;
  descrcargo: string;
  /** `#RRGGBB` — o Sankhya manda `0xRRGGBB`. */
  corHex: string;
  corConflitoHex: string;
  problemaConexao: string;
}

/**
 * Um evento da agenda.
 *
 * `inicio` e `fim` vêm como `YYYY-MM-DD HH:mm:ss`, e não como data: nesse
 * formato a comparação de texto já é a cronológica, então o filtro por
 * período dispensa conversão.
 */
export interface EventoAgenda {
  nuevento: number | null;
  codusu: number | null;
  nomeusu: string;
  nomeparc: string;
  codparc: number | null;
  allday: string;
  inicio: string;
  fim: string;
  descrabrev: string;
  descrlonga: string;
  tipo: string;
  confirmado: string;
  sincronizar: string;
  usulancador: string;
  dhlcto: string;
  numetapa: number | null;
  nufap: number | null;
  nueventopai: number | null;
  financiallate: string;
  diastraso: number | null;
}

/** Evento já com o cargo e a cor do recurso dele, para a tela não cruzar de novo. */
export interface EventoComRecurso extends EventoAgenda {
  id: number;
  descrcargo: string;
  corHex: string;
}

export interface EstadoAgendaRecursos {
  recursos: number;
  eventos: number;
  /** Epoch ms da última importação; `null` quando nunca houve uma. */
  importadoEm: number | null;
}

/** Um parceiro que aparece nos eventos da agenda — é o que identifica o cliente lá. */
export interface ParceiroAgenda {
  codparc: number | null;
  nomeparc: string;
  eventos: number;
  /** `YYYY-MM-DD` do primeiro e do último evento; ajuda a reconhecer o parceiro certo. */
  primeiroDia: string;
  ultimoDia: string;
}

/* --------------------------- Sankhya Experience --------------------------- */

/**
 * Uma tarefa da tela de Tarefas. A resposta da API traz bem mais campos que
 * estes — aqui ficam os que a agenda usa, e o objeto cru é preservado em
 * `bruto` porque a geração de OS (fora de escopo aqui) exige a tarefa
 * inteira, do jeito que veio.
 */
export interface TarefaExperience {
  id: number;
  /** `DD/MM/YYYY` como a API devolve. */
  taskDate: string;
  /** `YYYY-MM-DD` — o mesmo dia, na forma que ordena e agrupa. */
  dia: string;
  procedimento: string;
  etapa: string;
  processo: string;
  /** `Hoje`, `Futura`, `Atrasada` — a tela tem mais valores, estes são os confirmados. */
  taskStatus: string;
  horaInicio: string;
  horaFim: string;
  pedido: string;
  observacoes: string;
  bruto: Record<string, unknown>;
}

/** Uma ordem de serviço já lançada. */
export interface OrdemExperience {
  id: number;
  /** `YYYY-MM-DD` da conclusão. */
  dia: string;
  descricao: string;
  tipo: string;
  numeroSankhya: string;
  /** `Gerado`, vazio quando ainda não há aceite. */
  statusAceite: string;
  horasFeitas: string;
  etapa: string;
  processos: string;
  pessoa: string;
  empresa: string;
  statusNumeroSankhya: string;
  horasExcedidas: boolean;
  erro: string;
  pedido: string;
  coordenador: string;
  totalProjetoPrevisto: string;
  totalProjetoFeito: string;
  /** Horário da PRIMEIRA tarefa da OS — o caso comum é uma tarefa por dia. */
  horaInicio: string;
  horaFim: string;
  intervalo: string;
  /**
   * Texto livre digitado em "Tarefas Realizadas" — só a parte depois do marcador
   * "--- Informações Adicionais ---", sem repetir etapa/processos (que já vêm em
   * campos próprios). Junta mais de uma linha quando a OS consolida vários dias.
   */
  observacoes: string;
}

/* ------------------------------ Notificações ------------------------------ */

/** De onde veio a notificação: a agenda do dia, um lembrete cadastrado ou o próprio HUB SNK. */
export const ORIGENS_DE_NOTIFICACAO = ['agenda', 'lembrete', 'sistema'] as const;

export type OrigemDeNotificacao = (typeof ORIGENS_DE_NOTIFICACAO)[number];

/**
 * Etiqueta mostrada no sino: `padrão` para as avulsas (lembretes cadastrados), `OS` para a
 * agenda sem tarefa no Experience e `atualização` para versão nova do HUB SNK.
 */
export const TAGS_DE_NOTIFICACAO = ['padrão', 'OS', 'atualização'] as const;

export type TagDeNotificacao = (typeof TAGS_DE_NOTIFICACAO)[number];

/**
 * Uma notificação do painel lateral.
 *
 * `chave` identifica o fato que a gerou (o evento da agenda num dia, a ocorrência de um
 * lembrete): emitir de novo a mesma chave não cria outra notificação nem outro e-mail.
 */
export interface Notificacao {
  id: string;
  origem: OrigemDeNotificacao;
  /** Ausente nas gravadas antes da etiqueta: o repositório as completa ao ler. */
  tag: TagDeNotificacao;
  chave: string;
  titulo: string;
  mensagem: string;
  criadaEm: string;
  lida: boolean;
  /** Motivo da falha do e-mail; vazio quando foi enviado ou nem era para enviar. */
  erroDoEmail: string;
  /** Contatos que foram em cópia do e-mail. A cobrança manual já abre com eles. */
  contatoIdsEmCopia?: string[];
  /** Por que alguém que deveria ir em cópia ficou de fora (a DS não pôde ser consultada). */
  avisoDaCopia?: string;
  /** Alerta da agenda com o e-mail pausado: o evento que espera a decisão da cobrança. */
  cobranca?: CobrancaDaNotificacao;
}

export interface CobrancaDaNotificacao {
  /** A mesma de `identificacaoDoEvento`. */
  identificacao: string;
  /** Dia do evento, `YYYY-MM-DD`. */
  dia: string;
  /** A primeira DS citada no evento, a do gestor; `null` sem DS. */
  codigoDaDs: number | null;
}

/**
 * O que o usuário decidiu para a cobrança de um evento da agenda. Sem decisão, cobra
 * normalmente. `nao-cobrar` tira o evento do alerta; as outras só valem depois que o
 * e-mail pausou em `diasParaGerencia`: `so-hub` notifica sem e-mail, `sem-gestor` volta ao
 * e-mail de antes e `com-gestor` copia o gestor confirmado (`gestorConfirmadoId`).
 */
export const MODOS_DE_COBRANCA = ['nao-cobrar', 'so-hub', 'sem-gestor', 'com-gestor'] as const;

export type ModoDeCobranca = (typeof MODOS_DE_COBRANCA)[number];

export interface DecisaoDeCobranca {
  modo: ModoDeCobranca;
  /** Só em `com-gestor`: o contato que o usuário confirmou. Outro gestor não é copiado. */
  gestorConfirmadoId: string | null;
}

/** Contato resumido para a confirmação da cópia ao gestor. */
export interface PessoaDaCobranca {
  id: string;
  nome: string;
  email: string;
}

/** O solicitante da DS do evento e o gestor dele; `motivo` explica o que faltou. */
export interface GestorDoSolicitante {
  codigoDaDs: number;
  solicitante: PessoaDaCobranca | null;
  gestor: PessoaDaCobranca | null;
  motivo: string;
}

/* -------------------------------- Lembretes ------------------------------- */

/** `unico`: uma data e hora. `recorrente`: uma expressão cron de cinco campos. */
export const TIPOS_DE_LEMBRETE = ['unico', 'recorrente'] as const;

export type TipoDeLembrete = (typeof TIPOS_DE_LEMBRETE)[number];

/**
 * Lembrete cadastrado pelo usuário, opcionalmente ligado a um cliente e a um projeto
 * dele.
 *
 * `dataHora` (ISO 8601) só vale para o `unico`, e `expressaoCron` só para o
 * `recorrente`; o campo do outro tipo fica vazio. `ultimoDisparoEm` vazio é lembrete
 * que nunca disparou. Mudar a data, a expressão ou o tipo o zera: o novo quando começa
 * a contar do zero.
 */
export interface Lembrete {
  id: string;
  /** Linha curta em destaque na notificação e no assunto do e-mail. */
  resumo: string;
  texto: string;
  tipo: TipoDeLembrete;
  dataHora: string;
  expressaoCron: string;
  clienteId: string | null;
  projetoId: string | null;
  enviarEmail: boolean;
  /** Contatos que recebem o e-mail em cópia; vazio quando o lembrete não envia e-mail. */
  contatoIds: string[];
  ativo: boolean;
  ultimoDisparoEm: string;
  criadoEm: string;
  atualizadoEm: string;
}

/* -------------------------------- Contatos -------------------------------- */

/**
 * Pessoa de contato, opcionalmente ligada a um cliente. Só o nome é obrigatório: os
 * outros campos ficam vazios quando não informados. `clienteId` de um cliente que já
 * foi excluído vale como sem cliente.
 *
 * `gestorId` aponta para outro contato, nunca para o próprio nem para um subordinado; o
 * gestor do gestor sai do encadeamento. `gerente` marca quem é gestor de alguém (ou foi):
 * liga sozinho quando o contato vira gestor e só o usuário desliga.
 */
export interface Contato {
  id: string;
  nome: string;
  telefone: string;
  email: string;
  cargo: string;
  clienteId: string | null;
  gestorId: string | null;
  gerente: boolean;
  criadoEm: string;
  atualizadoEm: string;
}
