/*
 * HUB SNK — camada de interface.
 *
 * Sem framework: o estado vive em um objeto único e a tela é redesenhada a
 * partir dele. O DOM é montado com `createElement`/`textContent`, nunca com
 * concatenação de HTML, para que dado digitado pelo usuário não vire injeção
 * de markup.
 */

import { lerCadastrosDoTexto } from './leitorDeArquivoDeCadastros.js';
import {
  buscarItens,
  montarItensDaBusca,
  registrarUsoRecente,
  ROTULOS_DOS_TIPOS,
} from './buscaRapida.js';
import { abrirBoasVindas } from './boasVindas.js';
import { iniciarBackup } from './backup.js';
import { iniciarEscritaDeEmail } from './escritaDeEmail.js';
import { criarCampoDeContatos } from './campoDeContatos.js';
import { iniciarKanban } from './kanban.js';
import { seloDaConexao } from './seloDaConexao.js';
import { iniciarConfiguracaoDoKanban } from './configuracaoDoKanban.js';
import { iniciarContaDoTrello } from './contaDoTrello.js';
import { lerArvoreDeFavoritos } from './leitorDeFavoritos.js';
import { separarTipoDoNome } from './tipoDeBaseNoNome.js';
import { atualidadeDaVerificacao, comBotaoOcupado, horaCurta } from './situacao.js';

const CAMINHO_DA_API = '/api/clientes';
const CAMINHO_DA_CONFIGURACAO = '/api/configuracao';
const CAMINHO_DA_SITUACAO_GIT = '/api/situacao-git';
const CAMINHO_DOS_ATALHOS = '/api/atalhos';
const CAMINHO_DO_SISTEMA = '/api/sistema';
const CAMINHO_DAS_BASES_LOCAIS = '/api/local/bases';
const CAMINHO_DOS_BANCOS_LOCAIS = '/api/local/bancos';
const CAMINHO_DOS_CONTAINERS = '/api/local/containers';
/* A saída do `docker pull` cresce rápido; a tela guarda só o final. */
const TAMANHO_MAXIMO_DA_SAIDA_DA_CRIACAO = 200_000;
/* Senha que o WPM da imagem do WildFly pede no primeiro acesso, antes de obrigar a troca. */
const SENHA_INICIAL_DO_WPM = 'admin';
const CAMINHO_DAS_NOTIFICACOES = '/api/notificacoes';
const CAMINHO_DOS_LEMBRETES = '/api/lembretes';
const CAMINHO_DOS_CONTATOS = '/api/contatos';
const CAMINHO_DO_AUTOSYNC = '/api/autosync';
/* O WhatsApp Web abre a conversa pelo número completo, com o código do país. */
const ENDERECO_DE_CONVERSA_DO_WHATSAPP = 'https://web.whatsapp.com/send';
const CODIGO_DO_BRASIL = '55';
/* DDD e número, fixo ou celular: o que o cadastro costuma ter, sem o código do país. */
const DIGITOS_DO_TELEFONE_NACIONAL = new Set([10, 11]);
const MENOR_TELEFONE_COM_DDD = 10;
const CAMINHO_DA_IMPORTACAO = `${CAMINHO_DA_API}/importacao`;
const CAMINHO_DA_IMPORTACAO_DE_REPOSITORIOS = `${CAMINHO_DA_API}/importacao-de-repositorios`;
const CAMINHO_DA_IMPORTACAO_DE_CADASTROS = `${CAMINHO_DA_API}/importacao-de-cadastros`;
const DURACAO_DO_AVISO_MS = 4000;
/* Erro pede leitura e às vezes ação: mais que o dobro do sucesso, e o mouse em cima segura. */
const DURACAO_DO_AVISO_DE_ERRO_MS = 10000;
/* Mesmos padrões do backend (repositorioConfiguracaoArquivo.ts) — usados até a configuração carregar. */
const INTERVALO_DE_EXECUCAO_AUTOMATICA_PADRAO_S = 30;
const TEMPO_LIMITE_PADRAO_S = 5;
const MILISSEGUNDOS_POR_SEGUNDO = 1000;
/* Até esta quantidade a lista de atalhos é lida de relance, e a busca só atrapalharia. */
const ATALHOS_ATE_DISPENSAR_A_BUSCA = 5;
const CHAVE_DO_TEMA = 'hub-snk:tema';
const SENHA_MASCARADA = '••••••••';
/* Marca de campo opcional não preenchido — usuário ou senha de uma base. */
const SEM_VALOR = '—';
const NOME_DO_ARQUIVO_MCP = '.sankhya-mcp.env';
const PORTA_PADRAO_DO_BANCO = 1521;
const PORTAS_PADRAO_POR_SGBD = { oracle: 1521, sqlserver: 1433 };
/* Pasta do segredo no Vault conforme o tipo da base; `outro` fica para a pessoa escolher. */
const AMBIENTE_DO_VAULT_POR_TIPO_DE_BASE = { producao: 'prd', teste: 'tst' };
const ROTULOS_DE_SGBD = { oracle: 'Oracle', sqlserver: 'SQL Server' };
const ROTULOS_DE_IDENTIFICADOR_ORACLE = { 'service-name': 'Service Name', sid: 'SID' };
const ROTULO_DO_DATABASE = 'Database';
/* O id fixo é o que permite reencontrar o campo depois de o detalhe ser redesenhado. */
const ID_DO_CAMPO_DE_ANOTACOES = 'campo-anotacoes';
const LINHAS_DO_CAMPO_DE_ANOTACOES = 5;
/* Mesmo limite validado no servidor. */
const TAMANHO_MAXIMO_DAS_ANOTACOES = 5000;
/* O mesmo limite de `src/rotas/rotasClientes.ts`: cobrado aqui antes de gravar qualquer coisa. */
const MAXIMO_DE_NOMES_COMPLETOS = 20;

const ROTULOS_DE_TIPO_DE_BASE = {
  producao: 'Produção',
  teste: 'Teste',
  outro: 'Outro',
};

/* Ordem de exibição das bases do cliente; tipo desconhecido vai para o fim. */
const ORDEM_DOS_TIPOS_DE_BASE = ['producao', 'teste', 'outro'];

/* ---------------------- importação de favoritos --------------------------- */

const ETAPAS_DA_IMPORTACAO = {
  origem: {
    subtitulo: 'O que você quer importar?',
    anterior: null,
  },
  arquivo: {
    subtitulo: 'Selecione o arquivo de favoritos exportado pelo navegador.',
    anterior: 'origem',
  },
  arvore: {
    subtitulo: 'Marque os favoritos que devem virar bases.',
    anterior: 'arquivo',
  },
  formulario: {
    subtitulo: 'Confira nome e URL, escolha o tipo e, se quiser, informe usuário e senha.',
    anterior: 'arvore',
  },
  pastas: {
    subtitulo: 'Escolha as pastas onde procurar repositórios Git.',
    anterior: 'origem',
  },
  repositorios: {
    subtitulo: 'Marque os repositórios a importar e informe o cliente de cada um.',
    anterior: 'pastas',
  },
  arquivoDeCadastros: {
    subtitulo: 'Selecione o arquivo de cadastros gerado pelo HUB SNK.',
    anterior: 'origem',
  },
  cadastros: {
    subtitulo: 'Confira o que entra e decida o que fica no lugar do que já está cadastrado.',
    anterior: 'arquivoDeCadastros',
  },
};

/* Etapa em que o botão "Concluir" aparece, por origem escolhida. */
const ETAPAS_FINAIS_DA_IMPORTACAO = new Set(['formulario', 'repositorios', 'cadastros']);

/* Primeira etapa de cada origem, escolhida ao avançar da etapa da origem. */
const PRIMEIRA_ETAPA_POR_ORIGEM = {
  favoritos: 'arquivo',
  repositorios: 'pastas',
  cadastros: 'arquivoDeCadastros',
};

/*
 * Etapas com botão "Avançar" e a condição que o habilita. A etapa do arquivo
 * fica de fora: ler o arquivo já leva para a árvore sozinho.
 */
const CONDICOES_PARA_AVANCAR = {
  origem: () => estado.importacao.origem !== '',
  arvore: () => estado.importacao.selecionados.size > 0,
  pastas: () => estado.importacao.repositoriosLocais.pastasVarridas.length > 0,
};

/* Da mais grave para a menos grave: define a cor que o cliente herda na lista. */
const ORDEM_DE_SEVERIDADE = { erro: 0, atencao: 1, desconhecido: 2, ok: 3 };

const ROTULOS_DE_SEVERIDADE = {
  erro: 'Precisa de ação',
  atencao: 'Pendência',
  desconhecido: 'Não foi possível verificar',
  ok: 'Sincronizado com o remoto',
};

/*
 * Cliente sem diretório, ou só com pastas que não são repositório (o servidor manda
 * `null` como situação delas): não é severidade, é ausência de Git.
 */
const SITUACAO_SEM_GIT = 'sem-git';

/* Só estas severidades contam para o indicador do cabeçalho: `desconhecido` é ausência de resposta, não uma cor. */
const SEVERIDADES_DO_INDICADOR_GLOBAL = ['erro', 'atencao', 'ok'];

const ROTULOS_DO_INDICADOR_GLOBAL = {
  erro: 'Há repositório precisando de ação',
  atencao: 'Há repositório com pendência',
  ok: 'Todos os repositórios verificados estão sincronizados',
};

/* Chips da coluna lateral, na ordem em que aparecem sob o campo de busca. */
const FILTROS_DE_SITUACAO = [
  { chave: 'ok', rotulo: 'Verde', descricao: ROTULOS_DE_SEVERIDADE.ok },
  { chave: 'atencao', rotulo: 'Amarelo', descricao: ROTULOS_DE_SEVERIDADE.atencao },
  { chave: 'erro', rotulo: 'Vermelho', descricao: ROTULOS_DE_SEVERIDADE.erro },
  {
    chave: 'desconhecido',
    rotulo: 'Não verificado',
    descricao: ROTULOS_DE_SEVERIDADE.desconhecido,
  },
  { chave: SITUACAO_SEM_GIT, rotulo: 'Sem Git', descricao: 'Nenhum diretório com Git' },
];

const NAMESPACE_SVG = 'http://www.w3.org/2000/svg';

/* Traçados dos ícones, no mesmo grid 24x24 e desenhados só com contorno. */
const ICONES = {
  olho: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  olhoFechado:
    'M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94 M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19 M14.12 14.12a3 3 0 1 1-4.24-4.24 M1 1l22 22',
  seta: 'M7 17L17 7 M7 7h10v10',
  /* Chevron para baixo: alterna entre exibir e ocultar o corpo de um card. */
  chevronBaixo: 'M6 9l6 6 6-6',
  chevronEsquerda: 'M15 18l-6-6 6-6',
  chevronDireita: 'M9 18l6-6-6-6',
  mais: 'M12 5v14 M5 12h14',
  pasta: 'M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z',
  terminal: 'M4 17l6-6-6-6 M12 19h8',
  /* Chaves de bloco de código: o botão que abre o projeto na IDE. */
  ide: 'M10 4h-.5a2 2 0 0 0-2 2v3.2a2 2 0 0 1-2 2 2 2 0 0 1 2 2V17a2 2 0 0 0 2 2h.5 M14 4h.5a2 2 0 0 1 2 2v3.2a2 2 0 0 0 2 2 2 2 0 0 0-2 2V17a2 2 0 0 1-2 2H14',
  assistente: 'M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z',
  tarefa: 'M9 11l3 3L22 4 M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11',
  banco:
    'M12 8c4.97 0 9-1.34 9-3s-4.03-3-9-3-9 1.34-9 3 4.03 3 9 3z M3 5v7c0 1.66 4.03 3 9 3s9-1.34 9-3V5 M3 12v7c0 1.66 4.03 3 9 3s9-1.34 9-3v-7',
  plugue: 'M9 2v6 M15 2v6 M6 8h12v3a6 6 0 0 1-12 0z M12 17v5',
  /* Caixa: criar base e banco em container Docker. */
  caixa:
    'M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z M3.3 7L12 12l8.7-5 M12 22V12',
  copiar:
    'M20 9H11a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2z M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1',
  engrenagem:
    'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z',
  lapis: 'M17 3a2.83 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z',
  recarregar: 'M21 12a9 9 0 1 1-2.64-6.36 M21 3v6h-6',
  /* Bifurcação de commits: identifica a branch em que o repositório está. */
  ramo: 'M6 3v12 M18 6a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M18 9a9 9 0 0 1-9 9',
  lixeira:
    'M3 6h18 M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6 M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2 M10 11v6 M14 11v6',
  /* Raio: o botão que abre a lista de atalhos. */
  raio: 'M13 2L3 14h7l-1 8 10-12h-7l1-8z',
  /* Funil: o botão que abre o painel de filtros da lista de clientes. */
  funil: 'M3 4h18l-7 8.5V20l-4-2.5v-5z',
  /* Triângulo de play: iniciar processo. */
  iniciar: 'M6 4l14 8-14 8z',
  /* Quadrado sólido: parar processo. */
  parar: 'M5 5h14v14H5z',
  /* Folha com linhas de texto: abrir o arquivo de log. */
  log: 'M6 2h9l5 5v15a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z M14 2v6h6 M8 13h8 M8 17h8 M8 9h3',
  /* Sol: exibido no tema escuro, indica a troca para o tema claro. */
  temaClaro:
    'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10z M12 1v2 M12 21v2 M4.2 4.2l1.4 1.4 M18.4 18.4l1.4 1.4 M1 12h2 M21 12h2 M4.2 19.8l1.4-1.4 M18.4 5.6l1.4-1.4',
  /* Lua crescente: exibida no tema claro, indica a troca para o tema escuro. */
  temaEscuro: 'M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z',
  /* Três nós ligados: o botão que compartilha as informações das bases do cliente. */
  compartilhar:
    'M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M8.6 13.5l6.8 3.5 M15.4 7l-6.8 3.5',
  /* Seta entrando na bandeja: o botão que importa favoritos e repositórios. */
  importar: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4 M7 10l5 5 5-5 M12 15V3',
  /* A mesma bandeja com a seta saindo: o botão que exporta os cadastros. */
  exportar: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4 M7 8l5-5 5 5 M12 3v12',
  /* Elos de corrente: o botão que vincula o parceiro do evento a um cliente do HUB. */
  link: 'M15 7h3a5 5 0 0 1 0 10h-3 M9 17H6a5 5 0 0 1 0-10h3 M8 12h8',
  /* Círculo com "i": o botão que explica o que é o Git AutoSync. */
  info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z M12 16v-4 M12 8h.01',
  /* Sino: o botão que abre o painel de notificações. */
  sino: 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9 M13.73 21a2 2 0 0 1-3.46 0',
  /* Sino riscado: o evento que o alerta da agenda não cobra. */
  sinoRiscado:
    'M13.73 21a2 2 0 0 1-3.46 0 M18.63 13A17.89 17.89 0 0 1 18 8 M6.26 6.26A5.86 5.86 0 0 0 6 8c0 7-3 9-3 9h14 M18 8a6 6 0 0 0-9.33-5 M1 1l22 22',
  /* Lupa: o botão que abre a busca rápida. */
  lupa: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z M21 21l-4.35-4.35',
  /* Mesmo desenho do botão do WhatsApp na barra lateral do aplicativo. */
  conversa:
    'M3.5 20.5l1.3-4.2A8.5 8.5 0 1 1 8 19.3z M9.2 8.6c0 3.4 2.8 6.2 6.2 6.2l1.2-1.4-2-1-1 .8a4.6 4.6 0 0 1-2.8-2.8l.8-1-1-2z',
  /* Mesmo desenho do botão do Gmail na barra lateral do aplicativo. */
  envelope:
    'M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z M3.5 6.5 12 13l8.5-6.5',
};

const estado = {
  clientes: [],
  idSelecionado: null,
  /** Aba ativa no detalhe do cliente; reiniciada em 'geral' ao trocar de cliente. */
  abaDetalheAtiva: 'geral',
  filtro: '',
  /*
   * Situações do Git marcadas nos chips da coluna lateral. Vazio significa
   * "todas": é o mesmo resultado de marcar as cinco, com um clique só.
   */
  situacoesFiltradas: new Set(),
  /* Funcionalidades desmarcadas em Configurações › Acessos: só somem da tela. */
  funcionalidadesOcultas: new Set(),
  /* Decisão da cobrança de cada evento da agenda, por `identificacaoDoEvento`. */
  decisoesDeCobranca: new Map(),
  /* O alerta da agenda gravado: diz se a cobrança de um evento passado já pausou o e-mail. */
  alertaDaAgenda: null,
  /* Perfil em vigor na tela; `null` enquanto a configuração não foi lida. */
  perfil: null,
  /* Acesso de terceiro: sem SankhyaOm nem Experience, o que depende deles some. */
  terceiro: false,
  clienteEmEdicao: null,
  clienteDaBaseEmEdicao: null,
  baseEmEdicao: null,
  clienteDoRepositorioEmEdicao: null,
  repositorioEmEdicao: null,
  clienteDoLinkEmEdicao: null,
  linkEmEdicao: null,
  /** Projeto dono do link em edição no modal de link; `null` quando o link é do cliente. */
  projetoDoLinkEmEdicao: null,
  clienteDoProjetoEmEdicao: null,
  projetoEmEdicao: null,
  clienteDoBancoEmEdicao: null,
  baseDoBancoEmEdicao: null,
  /* `{ mount, pasta }` listadas pelo Vault; o valor de cada opção é o índice aqui. */
  pastasDoVault: [],
  /* Conta as aberturas do modal do banco, para descartar resposta do Vault de outra. */
  aberturaDoModalDeBanco: 0,
  /* Alvo do modal do MCP: repositório de cliente ou base local. */
  alvoDoMcp: null,
  /* 'clientes' ou 'local': qual das duas telas está visível. */
  /* O painel abre no Resumo do dia. */
  visualizacao: 'resumo',
  basesLocais: [],
  bancosLocais: [],
  baseLocalEmEdicao: null,
  bancoLocalEmEdicao: null,
  /* EventSource da criação em container acompanhada pelo modal. */
  fonteDaCriacaoEmContainer: null,
  exclusaoPendente: null,
  /*
   * Anotações digitadas e ainda não gravadas, no formato
   * `{ idDoCliente, texto }`. O detalhe é redesenhado sozinho (atualização
   * automática do Git, mostrar/ocultar senha) e recria o campo do zero: sem esse
   * rascunho, o que estivesse sendo digitado sumiria no meio da frase.
   */
  anotacoesEmEdicao: null,
  /** Mesma ideia de `anotacoesEmEdicao`, mas para anotações de projeto: `{ idDoCliente, idDoProjeto, texto }`. */
  anotacoesDoProjetoEmEdicao: null,
  senhasReveladas: new Set(),
  /* Situação Git por id de repositório, preenchida depois do primeiro desenho. */
  situacoesGit: {},
  pendenciasExpandidas: new Set(),
  /** Ids de projeto com o corpo do card exibido; ausente aqui = recolhido (estado inicial). */
  projetosComInformacoesVisiveis: new Set(),
  /* Situação (container + banco) por id de banco local, preenchida depois do primeiro desenho. */
  situacoesDeBancosLocais: {},
  /* Situação (serviço + HTTP) por id de base local, preenchida depois do primeiro desenho. */
  situacoesDeBasesLocais: {},
  /* Situação (HTTP na URL cadastrada) por id de base de cliente. */
  situacoesDeBasesDeClientes: {},
  /*
   * Iniciar/Parar/Reiniciar em curso por `base-local:<id>`/`banco-local:<id>`:
   * `{ rotulo, andamento }`. O render lê daqui para manter botão e selo ocupados.
   */
  acoesEmAndamento: {},
  /* Intervalo da execução automática em uso: define quando o último estado está desatualizado. */
  intervaloDeExecucaoAutomaticaS: INTERVALO_DE_EXECUCAO_AUTOMATICA_PADRAO_S,
  /* Atalhos da barra da direita, relidos a cada gravação da configuração. */
  atalhos: [],
  /* Com IDE configurada, Enter num repositório da busca rápida abre a IDE; sem ela, a pasta. */
  ideConfigurada: false,
  /* Assistente do repositório (Configurações › IA), que dá nome ao botão do assistente. */
  assistenteDoRepositorio: 'auto',
  /*
   * Versão publicada mais nova que a instalada, ou vazio. Só a notificação dela ganha o
   * Atualizar agora: as de versões antigas ficam como registro.
   */
  versaoDisponivel: '',
  /*
   * Busca rápida. `itens` é o índice montado ao abrir, `resultados` o que casa
   * com o texto digitado e `indiceSelecionado` a linha destacada nos resultados.
   */
  buscaRapida: { itens: [], resultados: [], indiceSelecionado: 0 },
  /* Painel de notificações: a lista vem do servidor e cresce pelo fluxo SSE. */
  notificacoes: [],
  lembretes: [],
  /* Lembrete aberto no modal; `null` quando é um novo. */
  lembreteEmEdicao: null,
  /* Ids dos contatos em cópia no lembrete aberto no modal. */
  contatosDoLembrete: [],
  /* Alerta da agenda aberto no modal de cobrança por e-mail. */
  notificacaoEmCobranca: null,
  contatos: [],
  /* Contato aberto no modal; `null` quando é um novo. */
  contatoEmEdicao: null,
  /* Cliente de quem o modal foi aberto, pela aba Contatos do cliente; `null` fora dela. */
  clienteFixoDoContato: null,
  /* Contato novo aberto pelo lembrete: nasce com e-mail e já entra na cópia ao salvar. */
  contatoParaOLembrete: false,
  /* Contato novo aberto pela escrita de e-mail: recebe o salvo, que entra no campo de origem. */
  aoCadastrarContato: null,
  /* Filtros da aba Contatos do menu principal. */
  filtroDeContatos: { nome: '', clienteId: '', soGerentes: false },
  /*
   * Git AutoSync. `visao` e `clientes` vêm do servidor; `emAndamento` e
   * `errosPorCaminho` são indexados pela chave normalizada do caminho e guardam a
   * ação que está rodando e o último erro do CLI de cada repositório.
   */
  autosync: {
    visao: null,
    clientes: null,
    erroDeCarga: null,
    erroGeral: null,
    atualizadoEm: null,
    emAndamento: new Map(),
    errosPorCaminho: new Map(),
    /* Horários editados nos chips e ainda não salvos; `null` mostra os gravados. */
    horariosEmEdicao: null,
    alvoDoCommit: null,
    alvoDoMr: null,
    alvoDaPolitica: null,
    confirmacaoPendente: null,
    /* Redesenho da seção AutoSync do cliente aberto, quando montada. */
    redesenharDoCliente: null,
  },
  /*
   * Assistente de importação de favoritos. `pastas` é a árvore lida do arquivo,
   * `selecionados` guarda as chaves marcadas na etapa da árvore e `linhas` são
   * as bases em edição na etapa final, uma por favorito escolhido.
   */
  importacao: {
    etapa: 'origem',
    origem: '',
    nomeDoArquivo: '',
    pastas: [],
    selecionados: new Set(),
    linhas: [],
    errosPorChave: new Map(),
    /*
     * Ramo da importação de repositórios locais. `pastasVarridas` são as pastas
     * apontadas pelo usuário, `encontrados` é o que a varredura devolveu,
     * `selecionados` e `clientesPorCaminho` — este guardando `{ modo, nome }` —
     * são indexados pelo caminho do clone,
     * que é o que identifica um repositório na máquina.
     */
    repositoriosLocais: {
      pastasVarridas: [],
      encontrados: [],
      selecionados: new Set(),
      clientesPorCaminho: new Map(),
      errosPorCaminho: new Map(),
    },
    /*
     * Ramo da importação do arquivo de cadastros. `clientes` é o que o leitor
     * devolveu, `conflitos` são as bases cuja URL já está cadastrada — uma
     * decisão de substituir ou não por linha — e `clientesNovos` e `basesNovas`
     * alimentam o resumo do que entra sem perguntar nada.
     */
    cadastros: {
      nomeDoArquivo: '',
      clientes: [],
      clientesNovos: [],
      basesNovas: [],
      conflitos: [],
    },
  },
  /*
   * Exportação de bases do cliente. `selecoes` é indexado pelo id da base e
   * guarda o que cada linha marcou; vive só enquanto o modal está aberto.
   */
  exportacao: {
    cliente: null,
    selecoes: new Map(),
  },
  /*
   * Exportação de cadastros para arquivo. `selecionados` são os clientes
   * marcados na primeira etapa e `selecoes`, indexado pelo id do cliente, guarda
   * o que sai de cada um na segunda.
   */
  exportacaoDeCadastros: {
    etapa: 'clientes',
    selecionados: new Set(),
    selecoes: new Map(),
  },
};

const elementos = {
  busca: document.getElementById('campo-busca'),
  botaoFiltros: document.getElementById('btn-filtros'),
  painelDeFiltros: document.getElementById('painel-filtros'),
  botaoLimparFiltros: document.getElementById('btn-limpar-filtros'),
  filtrosDeSituacao: document.getElementById('filtros-situacao'),
  lista: document.getElementById('lista-clientes'),
  detalhe: document.getElementById('detalhe'),
  avisos: document.getElementById('avisos'),
  avisosDeErro: document.getElementById('avisos-de-erro'),
  avisosDeSucesso: document.getElementById('avisos-de-sucesso'),
  botaoNovoCliente: document.getElementById('btn-novo-cliente'),
  botaoConfiguracao: document.getElementById('btn-configuracao'),
  botaoTema: document.getElementById('btn-tema'),
  indicadorGitGlobal: document.getElementById('indicador-git-global'),
  indicadorWebConnection: document.getElementById('indicador-web-connection'),

  botaoVisualizacaoResumo: document.getElementById('btn-visualizacao-resumo'),
  visualizacaoResumo: document.getElementById('visualizacao-resumo'),
  mountResumo: document.getElementById('mount-resumo'),
  dataDoResumo: document.getElementById('data-do-resumo'),
  botaoVisualizacaoClientes: document.getElementById('btn-visualizacao-clientes'),
  botaoVisualizacaoKanban: document.getElementById('btn-visualizacao-kanban'),
  visualizacaoKanban: document.getElementById('visualizacao-kanban'),
  botaoVisualizacaoLocal: document.getElementById('btn-visualizacao-local'),
  botaoVisualizacaoAgenda: document.getElementById('btn-visualizacao-agenda'),
  botaoVisualizacaoOs: document.getElementById('btn-visualizacao-os'),
  visualizacaoClientes: document.getElementById('visualizacao-clientes'),
  visualizacaoLocal: document.getElementById('visualizacao-local'),
  visualizacaoAgenda: document.getElementById('visualizacao-agenda'),
  visualizacaoOs: document.getElementById('visualizacao-os'),
  mountLembretes: document.getElementById('mount-lembretes'),
  botaoVisualizacaoContatos: document.getElementById('btn-visualizacao-contatos'),
  visualizacaoContatos: document.getElementById('visualizacao-contatos'),
  mountContatos: document.getElementById('mount-contatos'),
  botaoVisualizacaoLembretes: document.getElementById('btn-visualizacao-lembretes'),
  visualizacaoLembretes: document.getElementById('visualizacao-lembretes'),
  botaoVisualizacaoAutosync: document.getElementById('btn-visualizacao-autosync'),
  visualizacaoAutosync: document.getElementById('visualizacao-autosync'),
  mountAutosync: document.getElementById('mount-autosync'),
  ultimaAtualizacaoAutosync: document.getElementById('ultima-atualizacao-autosync'),
  botaoAtualizarAutosync: document.getElementById('btn-atualizar-autosync'),
  botaoInstalarAutosync: document.getElementById('btn-instalar-autosync'),
  botaoSobreAutosync: document.getElementById('btn-sobre-autosync'),
  botaoConfiguracaoAutosync: document.getElementById('btn-configuracao-autosync'),
  modalConfiguracaoAutosync: document.getElementById('modal-autosync-configuracao'),
  formularioConfiguracaoAutosync: document.getElementById('formulario-autosync-configuracao'),
  erroConfiguracaoAutosync: document.getElementById('erro-autosync-configuracao'),
  botaoSalvarConfiguracaoAutosync: document.getElementById('btn-salvar-autosync-configuracao'),
  botaoCancelarConfiguracaoAutosync: document.getElementById('btn-cancelar-autosync-configuracao'),
  modalSobreAutosync: document.getElementById('modal-autosync-sobre'),
  botaoFecharSobreAutosync: document.getElementById('btn-fechar-autosync-sobre'),
  modalSemGitAutosync: document.getElementById('modal-autosync-sem-git'),
  erroSemGitAutosync: document.getElementById('erro-autosync-sem-git'),
  botaoFecharSemGitAutosync: document.getElementById('btn-fechar-autosync-sem-git'),
  botaoVerificarGitAutosync: document.getElementById('btn-verificar-git-autosync'),
  modalCommitAutosync: document.getElementById('modal-autosync-commit'),
  formularioCommitAutosync: document.getElementById('formulario-autosync-commit'),
  tituloModalCommitAutosync: document.getElementById('modal-autosync-commit-titulo'),
  subtituloModalCommitAutosync: document.getElementById('modal-autosync-commit-subtitulo'),
  campoMensagemAutosync: document.getElementById('campo-autosync-mensagem'),
  botaoPreviaAutosync: document.getElementById('btn-autosync-previa'),
  erroCommitAutosync: document.getElementById('erro-autosync-commit'),
  botaoCancelarCommitAutosync: document.getElementById('btn-cancelar-autosync-commit'),
  botaoConfirmarCommitAutosync: document.getElementById('btn-confirmar-autosync-commit'),
  modalMrAutosync: document.getElementById('modal-autosync-mr'),
  formularioMrAutosync: document.getElementById('formulario-autosync-mr'),
  subtituloModalMrAutosync: document.getElementById('modal-autosync-mr-subtitulo'),
  campoTituloMrAutosync: document.getElementById('campo-autosync-mr-titulo'),
  campoDestinoMrAutosync: document.getElementById('campo-autosync-mr-destino'),
  campoOrigemMrAutosync: document.getElementById('campo-autosync-mr-origem'),
  erroMrAutosync: document.getElementById('erro-autosync-mr'),
  botaoCancelarMrAutosync: document.getElementById('btn-cancelar-autosync-mr'),
  modalPoliticaAutosync: document.getElementById('modal-autosync-politica'),
  formularioPoliticaAutosync: document.getElementById('formulario-autosync-politica'),
  subtituloModalPoliticaAutosync: document.getElementById('modal-autosync-politica-subtitulo'),
  campoIncludeAutosync: document.getElementById('campo-autosync-include'),
  campoExcludeAutosync: document.getElementById('campo-autosync-exclude'),
  campoRamosAutosync: document.getElementById('campo-autosync-ramos'),
  campoMaxBytesAutosync: document.getElementById('campo-autosync-max-bytes'),
  campoIaRepositorioAutosync: document.getElementById('campo-autosync-ia-repositorio'),
  erroPoliticaAutosync: document.getElementById('erro-autosync-politica'),
  botaoCancelarPoliticaAutosync: document.getElementById('btn-cancelar-autosync-politica'),
  botaoSalvarPoliticaAutosync: document.getElementById('btn-salvar-autosync-politica'),
  modalHistoricoAutosync: document.getElementById('modal-autosync-historico'),
  subtituloModalHistoricoAutosync: document.getElementById('modal-autosync-historico-subtitulo'),
  mountHistoricoAutosync: document.getElementById('mount-autosync-historico'),
  botaoFecharHistoricoAutosync: document.getElementById('btn-fechar-autosync-historico'),
  modalInstalacaoAutosync: document.getElementById('modal-autosync-instalacao'),
  formularioInstalacaoAutosync: document.getElementById('formulario-autosync-instalacao'),
  campoHorarioInstalacaoAutosync: document.getElementById('campo-autosync-horario-instalacao'),
  campoBandejaInstalacaoAutosync: document.getElementById('campo-autosync-bandeja-instalacao'),
  campoAtalhosInstalacaoAutosync: document.getElementById('campo-autosync-atalhos-instalacao'),
  campoSkillsInstalacaoAutosync: document.getElementById('campo-autosync-skills-instalacao'),
  campoPathInstalacaoAutosync: document.getElementById('campo-autosync-path-instalacao'),
  erroInstalacaoAutosync: document.getElementById('erro-autosync-instalacao'),
  botaoCancelarInstalacaoAutosync: document.getElementById('btn-cancelar-autosync-instalacao'),
  botaoConfirmarInstalacaoAutosync: document.getElementById('btn-confirmar-autosync-instalacao'),
  modalConfirmacaoAutosync: document.getElementById('modal-autosync-confirmacao'),
  tituloConfirmacaoAutosync: document.getElementById('titulo-autosync-confirmacao'),
  textoConfirmacaoAutosync: document.getElementById('texto-autosync-confirmacao'),
  botaoCancelarConfirmacaoAutosync: document.getElementById('btn-cancelar-autosync-confirmacao'),
  botaoConfirmarConfirmacaoAutosync: document.getElementById('btn-confirmar-autosync-confirmacao'),
  campoFiltroNomeContato: document.getElementById('campo-filtro-nome-contato'),
  botaoNovoEmailContatos: document.getElementById('btn-novo-email-contatos'),
  campoFiltroClienteContato: document.getElementById('campo-filtro-cliente-contato'),
  campoFiltroGerentesContato: document.getElementById('campo-filtro-gerentes-contato'),
  modalContato: document.getElementById('modal-contato'),
  formularioContato: document.getElementById('formulario-contato'),
  tituloModalContato: document.getElementById('modal-contato-titulo'),
  campoNomeContato: document.getElementById('campo-nome-contato'),
  campoCargoContato: document.getElementById('campo-cargo-contato'),
  campoTelefoneContato: document.getElementById('campo-telefone-contato'),
  campoEmailContato: document.getElementById('campo-email-contato'),
  opcionalEmailContato: document.getElementById('opcional-email-contato'),
  grupoClienteContato: document.getElementById('grupo-cliente-contato'),
  campoClienteContato: document.getElementById('campo-cliente-contato'),
  campoGestorContato: document.getElementById('campo-gestor-contato'),
  gestorDoGestorContato: document.getElementById('gestor-do-gestor-contato'),
  campoGerenteContato: document.getElementById('campo-gerente-contato'),
  erroContato: document.getElementById('erro-contato'),
  avisosContatoDaConversa: document.getElementById('avisos-contato-da-conversa'),
  botaoSalvarContato: document.getElementById('btn-salvar-contato'),
  botaoCancelarContato: document.getElementById('btn-cancelar-contato'),

  botaoBuscaRapida: document.getElementById('btn-busca-rapida'),
  modalBuscaRapida: document.getElementById('modal-busca-rapida'),
  campoBuscaRapida: document.getElementById('campo-busca-rapida'),
  listaBuscaRapida: document.getElementById('lista-busca-rapida'),

  botaoNotificacoes: document.getElementById('btn-notificacoes'),
  contadorNotificacoes: document.getElementById('contador-notificacoes'),
  painelNotificacoes: document.getElementById('painel-notificacoes'),
  listaNotificacoes: document.getElementById('lista-notificacoes'),
  botaoMarcarNotificacoesLidas: document.getElementById('btn-marcar-notificacoes-lidas'),
  botaoLimparNotificacoes: document.getElementById('btn-limpar-notificacoes'),
  botaoFecharNotificacoes: document.getElementById('btn-fechar-notificacoes'),

  modalCobrancaAgenda: document.getElementById('modal-cobranca-agenda'),
  formularioCobrancaAgenda: document.getElementById('formulario-cobranca-agenda'),
  alertaCobrancaAgenda: document.getElementById('alerta-cobranca-agenda'),
  linhaContatosCobrancaAgenda: document.getElementById('linha-contatos-cobranca-agenda'),
  campoObservacaoCobrancaAgenda: document.getElementById('campo-observacao-cobranca-agenda'),
  erroCobrancaAgenda: document.getElementById('erro-cobranca-agenda'),
  botaoCancelarCobrancaAgenda: document.getElementById('btn-cancelar-cobranca-agenda'),
  botaoEnviarCobrancaAgenda: document.getElementById('btn-enviar-cobranca-agenda'),

  modalLembrete: document.getElementById('modal-lembrete'),
  formularioLembrete: document.getElementById('formulario-lembrete'),
  tituloModalLembrete: document.getElementById('modal-lembrete-titulo'),
  campoResumoLembrete: document.getElementById('campo-resumo-lembrete'),
  campoTextoLembrete: document.getElementById('campo-texto-lembrete'),
  opcoesTipoLembrete: document.querySelectorAll('input[name="tipo-lembrete"]'),
  grupoDataHoraLembrete: document.getElementById('grupo-data-hora-lembrete'),
  campoDataHoraLembrete: document.getElementById('campo-data-hora-lembrete'),
  grupoRecorrenciaLembrete: document.getElementById('grupo-recorrencia-lembrete'),
  campoModeloRecorrencia: document.getElementById('campo-modelo-recorrencia'),
  campoExpressaoCron: document.getElementById('campo-expressao-cron'),
  previaCron: document.getElementById('previa-cron'),
  campoClienteLembrete: document.getElementById('campo-cliente-lembrete'),
  campoProjetoLembrete: document.getElementById('campo-projeto-lembrete'),
  campoEmailLembrete: document.getElementById('campo-email-lembrete'),
  avisoSmtpLembrete: document.getElementById('aviso-smtp-lembrete'),
  campoAtivoLembrete: document.getElementById('campo-ativo-lembrete'),
  grupoContatosLembrete: document.getElementById('grupo-contatos-lembrete'),
  listaContatosLembrete: document.getElementById('lista-contatos-lembrete'),
  botaoAdicionarContatoLembrete: document.getElementById('btn-adicionar-contato-lembrete'),
  opcoesContatosLembrete: document.getElementById('opcoes-contatos-lembrete'),
  erroLembrete: document.getElementById('erro-lembrete'),
  botaoSalvarLembrete: document.getElementById('btn-salvar-lembrete'),
  botaoCancelarLembrete: document.getElementById('btn-cancelar-lembrete'),
  avisoShellAgenda: document.getElementById('aviso-shell-agenda'),
  botaoAtualizarAgenda: document.getElementById('btn-atualizar-agenda'),
  ultimaAtualizacaoAgenda: document.getElementById('ultima-atualizacao-agenda'),
  botaoLancarOcorrencia: document.getElementById('btn-lancar-ocorrencia'),
  modalOcorrencia: document.getElementById('modal-ocorrencia'),
  formularioOcorrencia: document.getElementById('formulario-ocorrencia'),
  usuarioOcorrencia: document.getElementById('usuario-ocorrencia'),
  campoInicioOcorrencia: document.getElementById('campo-inicio-ocorrencia'),
  campoFimOcorrencia: document.getElementById('campo-fim-ocorrencia'),
  campoMotivoOcorrencia: document.getElementById('campo-motivo-ocorrencia'),
  campoObservacaoOcorrencia: document.getElementById('campo-observacao-ocorrencia'),
  erroOcorrencia: document.getElementById('erro-ocorrencia'),
  botaoCancelarOcorrencia: document.getElementById('btn-cancelar-ocorrencia'),
  botaoSalvarOcorrencia: document.getElementById('btn-salvar-ocorrencia'),
  modalLancarOs: document.getElementById('modal-lancar-os'),
  formularioLancarOs: document.getElementById('formulario-lancar-os'),
  descricaoLancarOs: document.getElementById('descricao-lancar-os'),
  campoInicioOs: document.getElementById('campo-inicio-os'),
  campoFimOs: document.getElementById('campo-fim-os'),
  campoIntervaloOs: document.getElementById('campo-intervalo-os'),
  campoTipoOs: document.getElementById('campo-tipo-os'),
  campoTarefasOs: document.getElementById('campo-tarefas-os'),
  campoAceiteOs: document.getElementById('campo-aceite-os'),
  erroLancarOs: document.getElementById('erro-lancar-os'),
  botaoCancelarLancarOs: document.getElementById('btn-cancelar-lancar-os'),
  botaoSalvarLancarOs: document.getElementById('btn-salvar-lancar-os'),
  mountAgendaGeral: document.getElementById('mount-agenda-geral'),
  avisoShellOs: document.getElementById('aviso-shell-os'),
  botaoAtualizarOs: document.getElementById('btn-atualizar-os'),
  ultimaAtualizacaoOs: document.getElementById('ultima-atualizacao-os'),
  mountOsGeral: document.getElementById('mount-os-geral'),
  secaoBasesLocais: document.getElementById('secao-bases-locais'),
  secaoBancosLocais: document.getElementById('secao-bancos-locais'),

  modalBaseLocal: document.getElementById('modal-base-local'),
  formularioBaseLocal: document.getElementById('formulario-base-local'),
  modalBaseLocalTitulo: document.getElementById('modal-base-local-titulo'),
  campoNomeBaseLocal: document.getElementById('campo-nome-base-local'),
  grupoCaminhoWildfly: document.getElementById('grupo-caminho-wildfly'),
  campoCaminhoWildfly: document.getElementById('campo-caminho-wildfly'),
  botaoEscolherCaminhoWildfly: document.getElementById('btn-escolher-caminho-wildfly'),
  campoPortaBaseLocal: document.getElementById('campo-porta-base-local'),
  campoUsuarioBaseLocal: document.getElementById('campo-usuario-base-local'),
  campoSenhaBaseLocal: document.getElementById('campo-senha-base-local'),
  botaoVerSenhaBaseLocal: document.getElementById('btn-ver-senha-base-local'),
  erroBaseLocal: document.getElementById('erro-base-local'),
  botaoSalvarBaseLocal: document.getElementById('btn-salvar-base-local'),
  botaoCancelarBaseLocal: document.getElementById('btn-cancelar-base-local'),

  modalBancoLocal: document.getElementById('modal-banco-local'),
  formularioBancoLocal: document.getElementById('formulario-banco-local'),
  modalBancoLocalTitulo: document.getElementById('modal-banco-local-titulo'),
  campoSgbdLocal: document.getElementById('campo-sgbd-local'),
  rotuloServicoLocal: document.getElementById('rotulo-servico-local'),
  campoContainerLocal: document.getElementById('campo-container-local'),
  campoHostLocal: document.getElementById('campo-host-local'),
  campoPortaLocal: document.getElementById('campo-porta-local'),
  campoServicoLocal: document.getElementById('campo-servico-local'),
  campoUsuarioBancoLocal: document.getElementById('campo-usuario-banco-local'),
  campoSenhaBancoLocal: document.getElementById('campo-senha-banco-local'),
  botaoVerSenhaBancoLocal: document.getElementById('btn-ver-senha-banco-local'),
  erroBancoLocal: document.getElementById('erro-banco-local'),
  botaoSalvarBancoLocal: document.getElementById('btn-salvar-banco-local'),
  botaoCancelarBancoLocal: document.getElementById('btn-cancelar-banco-local'),

  modalContainerLocal: document.getElementById('modal-container-local'),
  formularioContainerLocal: document.getElementById('formulario-container-local'),
  etapaFormularioContainer: document.getElementById('etapa-formulario-container'),
  etapaProgressoContainer: document.getElementById('etapa-progresso-container'),
  campoNomeContainer: document.getElementById('campo-nome-container'),
  campoCriarWildfly: document.getElementById('campo-criar-wildfly'),
  grupoWildflyContainer: document.getElementById('grupo-wildfly-container'),
  campoPortaWildflyContainer: document.getElementById('campo-porta-wildfly-container'),
  grupoBancoExistente: document.getElementById('grupo-banco-existente'),
  campoBancoExistente: document.getElementById('campo-banco-existente'),
  campoCriarBanco: document.getElementById('campo-criar-banco'),
  grupoBancoContainer: document.getElementById('grupo-banco-container'),
  campoSgbdContainer: document.getElementById('campo-sgbd-container'),
  campoPortaBancoContainer: document.getElementById('campo-porta-banco-container'),
  erroContainerLocal: document.getElementById('erro-container-local'),
  situacaoContainerLocal: document.getElementById('situacao-container-local'),
  saidaContainerLocal: document.getElementById('saida-container-local'),
  resultadoContainerLocal: document.getElementById('resultado-container-local'),
  botaoCancelarContainerLocal: document.getElementById('btn-cancelar-container-local'),
  botaoCriarContainerLocal: document.getElementById('btn-criar-container-local'),

  corpoBackup: document.getElementById('corpo-backup'),
  abaConfiguracaoSankhyaId: document.getElementById('aba-configuracao-sankhya-id'),
  painelConfiguracaoSankhyaId: document.getElementById('painel-configuracao-sankhya-id'),
  abaConfiguracaoBackup: document.getElementById('aba-configuracao-backup'),
  painelConfiguracaoBackup: document.getElementById('painel-configuracao-backup'),
  avisoShellSankhya: document.getElementById('aviso-shell-sankhya'),

  modalConfiguracao: document.getElementById('modal-configuracao'),
  situacaoOrganograma: document.getElementById('situacao-organograma'),
  avisoOrganograma: document.getElementById('aviso-organograma'),
  botaoOrganograma: document.getElementById('btn-organograma'),
  formularioConfiguracao: document.getElementById('formulario-configuracao'),
  abaConfiguracaoGeral: document.getElementById('aba-configuracao-geral'),
  abaConfiguracaoMcp: document.getElementById('aba-configuracao-mcp'),
  abaConfiguracaoAtalhos: document.getElementById('aba-configuracao-atalhos'),
  abaConfiguracaoSmtp: document.getElementById('aba-configuracao-smtp'),
  abaConfiguracaoAvisos: document.getElementById('aba-configuracao-avisos'),
  abaConfiguracaoAcessos: document.getElementById('aba-configuracao-acessos'),
  abaConfiguracaoKanban: document.getElementById('aba-configuracao-kanban'),
  painelConfiguracaoKanban: document.getElementById('painel-configuracao-kanban'),
  abaConfiguracaoIa: document.getElementById('aba-configuracao-ia'),
  painelConfiguracaoIa: document.getElementById('painel-configuracao-ia'),
  campoAssistenteIa: document.getElementById('campo-assistente-ia'),
  campoModeloIa: document.getElementById('campo-modelo-ia'),
  campoModeloIaOutro: document.getElementById('campo-modelo-ia-outro'),
  blocoModeloIaOutro: document.getElementById('bloco-modelo-ia-outro'),
  campoRaciocinioIa: document.getElementById('campo-raciocinio-ia'),
  blocoRaciocinioIa: document.getElementById('bloco-raciocinio-ia'),
  situacaoAssistenteIa: document.getElementById('situacao-assistente-ia'),
  grupoAssistenteIaKanban: document.getElementById('grupo-assistente-ia-kanban'),
  grupoAssistenteIaRepositorio: document.getElementById('grupo-assistente-ia-repositorio'),
  campoAssistenteIaRepositorio: document.getElementById('campo-assistente-ia-repositorio'),
  campoModeloIaRepositorio: document.getElementById('campo-modelo-ia-repositorio'),
  campoModeloIaOutroRepositorio: document.getElementById('campo-modelo-ia-outro-repositorio'),
  blocoModeloIaOutroRepositorio: document.getElementById('bloco-modelo-ia-outro-repositorio'),
  campoRaciocinioIaRepositorio: document.getElementById('campo-raciocinio-ia-repositorio'),
  blocoRaciocinioIaRepositorio: document.getElementById('bloco-raciocinio-ia-repositorio'),
  situacaoAssistenteIaRepositorio: document.getElementById('situacao-assistente-ia-repositorio'),
  campoOpcoesIaRepositorio: document.getElementById('campo-opcoes-ia-repositorio'),
  botaoAtualizarAssistentesIa: document.getElementById('btn-atualizar-assistentes-ia'),
  campoGitlabHost: document.getElementById('campo-gitlab-host'),
  campoGitlabToken: document.getElementById('campo-gitlab-token'),
  botaoVerTokenGitlab: document.getElementById('btn-ver-token-gitlab'),
  situacaoTokenGitlab: document.getElementById('situacao-token-gitlab'),
  botaoRemoverTokenGitlab: document.getElementById('btn-remover-token-gitlab'),
  abaConfiguracaoSobre: document.getElementById('aba-configuracao-sobre'),
  painelConfiguracaoGeral: document.getElementById('painel-configuracao-geral'),
  painelConfiguracaoMcp: document.getElementById('painel-configuracao-mcp'),
  painelConfiguracaoAtalhos: document.getElementById('painel-configuracao-atalhos'),
  painelConfiguracaoSmtp: document.getElementById('painel-configuracao-smtp'),
  painelConfiguracaoAvisos: document.getElementById('painel-configuracao-avisos'),
  painelConfiguracaoAcessos: document.getElementById('painel-configuracao-acessos'),
  campoSmtpHost: document.getElementById('campo-smtp-host'),
  campoSmtpPorta: document.getElementById('campo-smtp-porta'),
  campoSmtpSeguranca: document.getElementById('campo-smtp-seguranca'),
  campoSmtpUsuario: document.getElementById('campo-smtp-usuario'),
  campoSmtpSenha: document.getElementById('campo-smtp-senha'),
  botaoVerSenhaSmtp: document.getElementById('btn-ver-senha-smtp'),
  campoSmtpRemetente: document.getElementById('campo-smtp-remetente'),
  campoSmtpDestinatario: document.getElementById('campo-smtp-destinatario'),
  botaoTestarSmtp: document.getElementById('btn-testar-smtp'),
  resultadoTesteSmtp: document.getElementById('resultado-teste-smtp'),
  campoAlertaAgendaAtivo: document.getElementById('campo-alerta-agenda-ativo'),
  campoAlertaAgendaIntervalo: document.getElementById('campo-alerta-agenda-intervalo'),
  campoAlertaAgendaProximoDiaUtil: document.getElementById('campo-alerta-agenda-proximo-dia-util'),
  campoAlertaAgendaRetroativos: document.getElementById('campo-alerta-agenda-retroativos'),
  campoAlertaAgendaGerencia: document.getElementById('campo-alerta-agenda-gerencia'),
  modalCobrancaGestor: document.getElementById('modal-cobranca-gestor'),
  textoCobrancaGestor: document.getElementById('texto-cobranca-gestor'),
  campoAlertaAgendaRepetir: document.getElementById('campo-alerta-agenda-repetir'),
  campoAlertaAgendaEmail: document.getElementById('campo-alerta-agenda-email'),
  grupoContatosAlertaAgenda: document.getElementById('grupo-contatos-alerta-agenda'),
  linhaContatosAlertaAgenda: document.getElementById('linha-contatos-alerta-agenda'),
  painelConfiguracaoSobre: document.getElementById('painel-configuracao-sobre'),
  campoPerfil: document.getElementById('campo-perfil'),
  campoTerceiro: document.getElementById('campo-terceiro'),
  grupoAlertaAgenda: document.getElementById('grupo-alerta-agenda'),
  campoNomesCompletosCliente: document.getElementById('campo-nomes-completos'),
  caixasDeFuncionalidade: document.querySelectorAll(
    '#painel-configuracao-acessos [data-funcionalidade]',
  ),
  listaDeAtalhosDaConfiguracao: document.getElementById('lista-atalhos-config'),
  botaoAdicionarAtalho: document.getElementById('btn-adicionar-atalho'),
  campoIntervaloDeExecucaoAutomatica: document.getElementById(
    'campo-intervalo-execucao-automatica',
  ),
  campoTempoLimite: document.getElementById('campo-tempo-limite'),
  campoDestinoDosLinks: document.getElementById('campo-destino-dos-links'),
  campoConfigSankhyaOmCodUsu: document.getElementById('campo-sankhya-om-codusu'),
  botaoSalvarCodusu: document.getElementById('btn-salvar-codusu'),
  erroCodusu: document.getElementById('erro-codusu'),
  campoCaminhoExecutavelDaIde: document.getElementById('campo-caminho-executavel-ide'),
  campoNomeDoUsuario: document.getElementById('campo-nome-do-usuario'),
  campoEmpresaDoUsuario: document.getElementById('campo-empresa-do-usuario'),
  campoTimeDoUsuario: document.getElementById('campo-time-do-usuario'),
  campoCargoDoUsuario: document.getElementById('campo-cargo-do-usuario'),
  campoEmailDoUsuario: document.getElementById('campo-email-do-usuario'),
  botaoSelecionarExecutavelDaIde: document.getElementById('btn-selecionar-executavel-ide'),
  campoCaminhoSchemaMcp: document.getElementById('campo-caminho-schema-mcp'),
  campoConfigMcpHost: document.getElementById('campo-config-mcp-host'),
  campoConfigMcpPorta: document.getElementById('campo-config-mcp-port'),
  campoConfigMcpServico: document.getElementById('campo-config-mcp-service'),
  campoConfigMcpUsuario: document.getElementById('campo-config-mcp-user'),
  campoConfigMcpSenha: document.getElementById('campo-config-mcp-password'),
  botaoVerSenhaConfigMcp: document.getElementById('btn-ver-senha-config-mcp'),
  botaoImportarEnvMcp: document.getElementById('btn-importar-env-mcp'),
  grupoSankhyaSchema: document.getElementById('grupo-sankhya-schema'),
  grupoKanbanMcp: document.getElementById('grupo-kanban-mcp'),
  erroConfiguracao: document.getElementById('erro-configuracao'),
  botaoSalvarConfiguracao: document.getElementById('btn-salvar-configuracao'),
  botaoCancelarConfiguracao: document.getElementById('btn-cancelar-configuracao'),

  menuDeAtalhos: document.getElementById('menu-atalhos'),
  botaoAtalhos: document.getElementById('btn-atalhos'),
  listaDeAtalhos: document.getElementById('lista-atalhos'),

  modalCliente: document.getElementById('modal-cliente'),
  formularioCliente: document.getElementById('formulario-cliente'),
  modalTitulo: document.getElementById('modal-titulo'),
  modalSubtitulo: document.getElementById('modal-subtitulo'),
  campoNome: document.getElementById('campo-nome'),
  listaNomesCompletosCliente: document.getElementById('lista-nomes-completos'),
  botaoAdicionarNomeCompleto: document.getElementById('btn-adicionar-nome-completo'),
  erroCliente: document.getElementById('erro-formulario'),
  botaoSalvarCliente: document.getElementById('btn-salvar'),
  botaoCancelarCliente: document.getElementById('btn-cancelar'),

  modalBase: document.getElementById('modal-base'),
  formularioBase: document.getElementById('formulario-base'),
  modalBaseTitulo: document.getElementById('modal-base-titulo'),
  modalBaseSubtitulo: document.getElementById('modal-base-subtitulo'),
  campoUrl: document.getElementById('campo-url'),
  campoTipo: document.getElementById('campo-tipo'),
  campoUsuario: document.getElementById('campo-usuario'),
  campoSenha: document.getElementById('campo-senha'),
  botaoVerSenha: document.getElementById('btn-ver-senha'),
  erroBase: document.getElementById('erro-base'),
  botaoSalvarBase: document.getElementById('btn-salvar-base'),
  botaoCancelarBase: document.getElementById('btn-cancelar-base'),

  modalBanco: document.getElementById('modal-banco'),
  formularioBanco: document.getElementById('formulario-banco'),
  modalBancoTitulo: document.getElementById('modal-banco-titulo'),
  modalBancoSubtitulo: document.getElementById('modal-banco-subtitulo'),
  campoSgbd: document.getElementById('campo-sgbd'),
  grupoIdentificadorOracle: document.getElementById('grupo-identificador-oracle'),
  campoIdentificadorOracle: document.getElementById('campo-identificador-oracle'),
  campoHost: document.getElementById('campo-host'),
  campoPorta: document.getElementById('campo-porta'),
  rotuloCampoServico: document.getElementById('rotulo-campo-servico'),
  campoServico: document.getElementById('campo-servico'),
  campoUsuarioBanco: document.getElementById('campo-usuario-banco'),
  campoSenhaBanco: document.getElementById('campo-senha-banco'),
  botaoVerSenhaBanco: document.getElementById('btn-ver-senha-banco'),
  botoesDeCopiarDoBanco: document.querySelectorAll('#formulario-banco [data-copiar-campo]'),
  erroBanco: document.getElementById('erro-banco'),
  botaoSalvarBanco: document.getElementById('btn-salvar-banco'),
  botaoCancelarBanco: document.getElementById('btn-cancelar-banco'),
  botaoDesvincularBanco: document.getElementById('btn-desvincular-banco'),
  botaoBuscarNoVault: document.getElementById('btn-buscar-no-vault'),
  grupoVault: document.getElementById('grupo-vault'),
  campoPastaVault: document.getElementById('campo-pasta-vault'),
  campoAmbienteVault: document.getElementById('campo-ambiente-vault'),
  botaoPreencherDoVault: document.getElementById('btn-preencher-do-vault'),

  modalMcp: document.getElementById('modal-mcp'),
  formularioMcp: document.getElementById('formulario-mcp'),
  modalMcpSubtitulo: document.getElementById('modal-mcp-subtitulo'),
  seletorDeBaseParaImportar: document.getElementById('campo-base-para-importar'),
  botaoImportarBase: document.getElementById('btn-importar-base'),
  campoMcpHost: document.getElementById('campo-mcp-host'),
  campoMcpPorta: document.getElementById('campo-mcp-port'),
  campoMcpServico: document.getElementById('campo-mcp-service'),
  campoMcpUsuario: document.getElementById('campo-mcp-user'),
  campoMcpSenha: document.getElementById('campo-mcp-password'),
  botaoVerSenhaMcp: document.getElementById('btn-ver-senha-mcp'),
  erroMcp: document.getElementById('erro-mcp'),
  botaoSalvarMcp: document.getElementById('btn-salvar-mcp'),
  botaoCancelarMcp: document.getElementById('btn-cancelar-mcp'),

  modalRepositorio: document.getElementById('modal-repositorio'),
  formularioRepositorio: document.getElementById('formulario-repositorio'),
  modalRepositorioTitulo: document.getElementById('modal-repositorio-titulo'),
  modalRepositorioSubtitulo: document.getElementById('modal-repositorio-subtitulo'),
  campoUrlRepositorio: document.getElementById('campo-url-repositorio'),
  campoCaminhoLocal: document.getElementById('campo-caminho-local'),
  campoBranchPrincipal: document.getElementById('campo-branch-principal'),
  campoAvisoDaBranchPrincipal: document.getElementById('campo-aviso-da-branch-principal'),
  botaoEscolherCaminhoLocal: document.getElementById('btn-escolher-caminho-local'),
  erroRepositorio: document.getElementById('erro-repositorio'),
  botaoSalvarRepositorio: document.getElementById('btn-salvar-repositorio'),
  botaoCancelarRepositorio: document.getElementById('btn-cancelar-repositorio'),

  modalLink: document.getElementById('modal-link'),
  formularioLink: document.getElementById('formulario-link'),
  modalLinkTitulo: document.getElementById('modal-link-titulo'),
  modalLinkSubtitulo: document.getElementById('modal-link-subtitulo'),
  campoNomeLink: document.getElementById('campo-nome-link'),
  campoUrlLink: document.getElementById('campo-url-link'),
  erroLink: document.getElementById('erro-link'),
  botaoSalvarLink: document.getElementById('btn-salvar-link'),
  botaoCancelarLink: document.getElementById('btn-cancelar-link'),

  modalProjeto: document.getElementById('modal-projeto'),
  formularioProjeto: document.getElementById('formulario-projeto'),
  modalProjetoTitulo: document.getElementById('modal-projeto-titulo'),
  modalProjetoSubtitulo: document.getElementById('modal-projeto-subtitulo'),
  campoNomeProjeto: document.getElementById('campo-nome-projeto'),
  erroProjeto: document.getElementById('erro-projeto'),
  botaoSalvarProjeto: document.getElementById('btn-salvar-projeto'),
  botaoCancelarProjeto: document.getElementById('btn-cancelar-projeto'),

  modalImportacao: document.getElementById('modal-importacao'),
  formularioImportacao: document.getElementById('formulario-importacao'),
  modalImportacaoSubtitulo: document.getElementById('modal-importacao-subtitulo'),
  etapaImportacaoOrigem: document.getElementById('etapa-importacao-origem'),
  etapaImportacaoArquivo: document.getElementById('etapa-importacao-arquivo'),
  etapaImportacaoArvore: document.getElementById('etapa-importacao-arvore'),
  etapaImportacaoFormulario: document.getElementById('etapa-importacao-formulario'),
  etapaImportacaoPastas: document.getElementById('etapa-importacao-pastas'),
  etapaImportacaoRepositorios: document.getElementById('etapa-importacao-repositorios'),
  pastasVarridas: document.getElementById('pastas-varridas'),
  resumoDasPastasVarridas: document.getElementById('resumo-das-pastas-varridas'),
  botaoAdicionarPastaVarrida: document.getElementById('btn-adicionar-pasta-varrida'),
  repositoriosEncontrados: document.getElementById('repositorios-encontrados'),
  resumoDosRepositorios: document.getElementById('resumo-dos-repositorios'),
  botaoMarcarRepositorios: document.getElementById('btn-marcar-repositorios'),
  botaoDesmarcarRepositorios: document.getElementById('btn-desmarcar-repositorios'),
  areaDeArquivo: document.getElementById('area-de-arquivo'),
  campoArquivoDeFavoritos: document.getElementById('campo-arquivo-de-favoritos'),
  nomeDoArquivoDeFavoritos: document.getElementById('nome-do-arquivo-de-favoritos'),
  arvoreDeFavoritos: document.getElementById('arvore-de-favoritos'),
  resumoDaSelecao: document.getElementById('resumo-da-selecao'),
  botaoMarcarFavoritos: document.getElementById('btn-marcar-favoritos'),
  botaoDesmarcarFavoritos: document.getElementById('btn-desmarcar-favoritos'),
  linhasDeImportacao: document.getElementById('linhas-de-importacao'),
  etapaImportacaoArquivoDeCadastros: document.getElementById(
    'etapa-importacao-arquivo-de-cadastros',
  ),
  areaDeArquivoDeCadastros: document.getElementById('area-de-arquivo-de-cadastros'),
  campoArquivoDeCadastros: document.getElementById('campo-arquivo-de-cadastros'),
  nomeDoArquivoDeCadastros: document.getElementById('nome-do-arquivo-de-cadastros'),
  etapaImportacaoCadastros: document.getElementById('etapa-importacao-cadastros'),
  resumoDosCadastros: document.getElementById('resumo-dos-cadastros'),
  acoesDosConflitos: document.getElementById('acoes-dos-conflitos'),
  botaoManterAtuais: document.getElementById('btn-manter-atuais'),
  botaoSubstituirTodos: document.getElementById('btn-substituir-todos'),
  linhasDeCadastros: document.getElementById('linhas-de-cadastros'),
  erroImportacao: document.getElementById('erro-importacao'),
  botaoCancelarImportacao: document.getElementById('btn-cancelar-importacao'),
  botaoVoltarImportacao: document.getElementById('btn-voltar-importacao'),
  botaoAvancarImportacao: document.getElementById('btn-avancar-importacao'),
  botaoConcluirImportacao: document.getElementById('btn-concluir-importacao'),

  modalExportacao: document.getElementById('modal-exportacao'),
  modalExportacaoSubtitulo: document.getElementById('modal-exportacao-subtitulo'),
  barraDeExportacao: document.getElementById('barra-de-exportacao'),
  mestresDeExportacao: document.getElementById('mestres-de-exportacao'),
  linhasDeExportacao: document.getElementById('linhas-de-exportacao'),
  botaoFecharExportacao: document.getElementById('btn-fechar-exportacao'),
  botaoCopiarExportacao: document.getElementById('btn-copiar-exportacao'),
  botaoBaixarExportacao: document.getElementById('btn-baixar-exportacao'),

  modalExportacaoDeCadastros: document.getElementById('modal-exportacao-de-cadastros'),
  modalExportacaoDeCadastrosSubtitulo: document.getElementById(
    'modal-exportacao-de-cadastros-subtitulo',
  ),
  etapaExportacaoClientes: document.getElementById('etapa-exportacao-clientes'),
  resumoDosClientesAExportar: document.getElementById('resumo-dos-clientes-a-exportar'),
  botaoMarcarClientesAExportar: document.getElementById('btn-marcar-clientes-a-exportar'),
  botaoDesmarcarClientesAExportar: document.getElementById('btn-desmarcar-clientes-a-exportar'),
  linhasDeClientesAExportar: document.getElementById('linhas-de-clientes-a-exportar'),
  etapaExportacaoOpcoes: document.getElementById('etapa-exportacao-opcoes'),
  barraDeExportacaoDeCadastros: document.getElementById('barra-de-exportacao-de-cadastros'),
  mestresDeExportacaoDeCadastros: document.getElementById('mestres-de-exportacao-de-cadastros'),
  linhasDeExportacaoDeCadastros: document.getElementById('linhas-de-exportacao-de-cadastros'),
  erroExportacaoDeCadastros: document.getElementById('erro-exportacao-de-cadastros'),
  botaoCancelarExportacaoDeCadastros: document.getElementById(
    'btn-cancelar-exportacao-de-cadastros',
  ),
  botaoVoltarExportacaoDeCadastros: document.getElementById('btn-voltar-exportacao-de-cadastros'),
  botaoAvancarExportacaoDeCadastros: document.getElementById('btn-avancar-exportacao-de-cadastros'),
  botaoCopiarExportacaoDeCadastros: document.getElementById('btn-copiar-exportacao-de-cadastros'),
  botaoBaixarExportacaoDeCadastros: document.getElementById('btn-baixar-exportacao-de-cadastros'),

  rodapeVersao: document.getElementById('rodape-versao'),
  rodapeAtualizacao: document.getElementById('rodape-atualizacao'),

  modalExclusao: document.getElementById('modal-exclusao'),
  tituloExclusao: document.getElementById('titulo-exclusao'),
  textoExclusao: document.getElementById('texto-exclusao'),
  botaoConfirmarExclusao: document.getElementById('btn-confirmar-exclusao'),
  grupoRemoverContainer: document.getElementById('grupo-remover-container'),
  campoRemoverContainer: document.getElementById('campo-remover-container'),
  botaoCancelarExclusao: document.getElementById('btn-cancelar-exclusao'),
};

/* ------------------------------ acesso à API ----------------------------- */

/*
 * Marca o que o usuário pediu com um clique: só isso abre a janela de login do Sankhya
 * quando a sessão caiu. O que o painel consulta sozinho (selos da agenda, atualização em
 * segundo plano) vai sem a marca e só falha. Ver `src/sankhya/acaoDoUsuario.ts`.
 */
const CABECALHO_DA_ACAO_DO_USUARIO = 'x-hub-acao-do-usuario';
const PARAMETRO_DA_ACAO_DO_USUARIO = 'acaoDoUsuario';

function cabecalhosDaRequisicao(opcoes) {
  const cabecalhos = {};
  if (opcoes.corpo) cabecalhos['content-type'] = 'application/json';
  if (opcoes.acaoDoUsuario) cabecalhos[CABECALHO_DA_ACAO_DO_USUARIO] = '1';
  return cabecalhos;
}

async function requisitar(caminho, opcoes = {}) {
  const resposta = await fetch(caminho, {
    headers: cabecalhosDaRequisicao(opcoes),
    method: opcoes.metodo ?? 'GET',
    body: opcoes.corpo ? JSON.stringify(opcoes.corpo) : undefined,
    signal: opcoes.sinal,
  });

  if (resposta.status === 204) {
    return null;
  }

  const conteudo = await resposta.json().catch(() => null);
  if (!resposta.ok) {
    const erro = new Error(conteudo?.mensagem ?? `Falha na requisição (HTTP ${resposta.status}).`);
    // Repassado pra quem chama decidir, ex.: mostrar "app desktop fora do ar" em vez do erro genérico.
    erro.shellIndisponivel = Boolean(conteudo?.shellIndisponivel);
    // O Git AutoSync manda junto o que fazer quando o commit ou o push falha.
    erro.sugestoes = Array.isArray(conteudo?.sugestoes) ? conteudo.sugestoes : [];
    // Chave de DESTINOS_DE_CONFIGURACAO_PENDENTE: o erro ganha o link para a configuração.
    erro.configuracaoPendente = conteudo?.configuracaoPendente ?? null;
    // A instalação do Git AutoSync recusa sem o Git: a tela manda baixá-lo.
    erro.gitAusente = Boolean(conteudo?.gitAusente);
    // A exclusão de coluna ou tipo do kanban em uso manda os cards que a impedem.
    erro.tarefas = Array.isArray(conteudo?.tarefas) ? conteudo.tarefas : [];
    // O Web Connection sem executável conhecido: a tela oferece o seletor.
    erro.caminhoPendente = Boolean(conteudo?.caminhoPendente);
    // Criar em container sem o Docker instalado: o endereço de download do Docker Desktop.
    erro.dockerAusente = conteudo?.dockerAusente ?? null;
    throw erro;
  }

  return conteudo;
}

const api = {
  shellSankhya: () => requisitar('/api/sankhya/shell'),
  credenciaisSankhya: () => requisitar('/api/sankhya/credenciais'),
  salvarSankhyaId: (usuario, senha) =>
    requisitar('/api/sankhya/id', { metodo: 'POST', corpo: { usuario, senha } }),
  senhaSankhyaId: () => requisitar('/api/sankhya/id/senha'),
  removerSankhyaId: () => requisitar('/api/sankhya/id', { metodo: 'DELETE' }),
  entrarNoSankhya: (sistema, renovar = false) =>
    requisitar(`/api/sankhya/navegador/entrar/${sistema}`, {
      metodo: 'POST',
      corpo: { renovar },
    }),
  listarPastasDoVault: (cliente) =>
    requisitar('/api/vault/pastas', { metodo: 'POST', corpo: { cliente } }),
  lerBancoDoVault: (escolha) => requisitar('/api/vault/banco', { metodo: 'POST', corpo: escolha }),
  estadoAgenda: () => requisitar('/api/agenda/estado'),
  salvarNomesCompletos: (id, nomesCompletos) =>
    requisitar(`${CAMINHO_DA_API}/${id}/nomes-completos`, {
      metodo: 'PUT',
      corpo: { nomesCompletos },
    }),
  consultarAgenda: (de, ate, acaoDoUsuario = false) =>
    requisitar('/api/agenda/consultar', { metodo: 'POST', corpo: { de, ate }, acaoDoUsuario }),
  motivosDeOcorrencia: () => requisitar('/api/agenda/ocorrencias/motivos'),
  usuarioDaOcorrencia: () => requisitar('/api/agenda/ocorrencias/usuario', { acaoDoUsuario: true }),
  lancarOcorrencia: (dados) =>
    requisitar('/api/agenda/ocorrencias', { metodo: 'POST', corpo: dados, acaoDoUsuario: true }),
  eventosDaAgenda: (de, ate) =>
    requisitar(`/api/agenda/eventos?de=${encodeURIComponent(de)}&ate=${encodeURIComponent(ate)}`),
  decisoesDeCobranca: () => requisitar('/api/agenda/cobranca'),
  definirCobranca: (identificacao, modo, gestorConfirmadoId) =>
    requisitar('/api/agenda/cobranca', {
      metodo: 'PUT',
      corpo: { identificacao, modo, gestorConfirmadoId },
    }),
  gestorDoSolicitanteDaDs: (codigo) =>
    requisitar(`/api/agenda/solicitacoes/${codigo}/gestor`, { acaoDoUsuario: true }),
  eventosDoClienteNaAgenda: (id, de, ate) =>
    requisitar(
      `${CAMINHO_DA_API}/${id}/agenda-eventos?de=${encodeURIComponent(de)}&ate=${encodeURIComponent(ate)}`,
    ),
  lancarOs: (dados) =>
    requisitar('/api/agenda/lancar-os', { metodo: 'POST', corpo: dados, acaoDoUsuario: true }),
  solicitacaoDeServico: (codigo, atualizar) =>
    requisitar(`/api/agenda/solicitacoes/${codigo}${atualizar ? '?atualizar=1' : ''}`, {
      acaoDoUsuario: true,
    }),
  contatoDoSolicitanteDaDs: (codigo) =>
    requisitar(`/api/agenda/solicitacoes/${codigo}/contato-do-solicitante`, {
      metodo: 'POST',
      acaoDoUsuario: true,
    }),
  situacaoDoDiaNoExperience: (codparc, dia, sinal) =>
    requisitar(
      `/api/agenda/situacao-do-dia?codparc=${encodeURIComponent(codparc)}&dia=${encodeURIComponent(dia)}`,
      { sinal },
    ),
  descartarCacheDaSituacao: () =>
    requisitar('/api/agenda/situacao/descartar-cache', { metodo: 'POST' }),
  situacaoDoWebConnection: () => requisitar('/api/web-connection/situacao'),
  iniciarWebConnection: () => requisitar('/api/web-connection/iniciar', { metodo: 'POST' }),
  localizarWebConnection: () => requisitar('/api/web-connection/localizar', { metodo: 'POST' }),
  consultarOsGeral: (de, ate) =>
    requisitar('/api/os/consultar', { metodo: 'POST', corpo: { de, ate } }),
  consultarOsDoCliente: (id, de, ate) =>
    requisitar(`${CAMINHO_DA_API}/${id}/os-consultar`, { metodo: 'POST', corpo: { de, ate } }),

  salvarSankhyaOmCodUsu: (sankhyaOmCodUsu) =>
    requisitar(`${CAMINHO_DA_CONFIGURACAO}/sankhya-om-codusu`, {
      metodo: 'PUT',
      corpo: { sankhyaOmCodUsu },
    }),
  listarNotificacoes: () => requisitar(CAMINHO_DAS_NOTIFICACOES),
  marcarNotificacoesComoLidas: (ids) =>
    requisitar(`${CAMINHO_DAS_NOTIFICACOES}/lidas`, { metodo: 'POST', corpo: { ids } }),
  limparNotificacoes: () => requisitar(CAMINHO_DAS_NOTIFICACOES, { metodo: 'DELETE' }),
  enviarEmailDeTeste: (smtp) =>
    requisitar(`${CAMINHO_DAS_NOTIFICACOES}/email-de-teste`, { metodo: 'POST', corpo: { smtp } }),
  enviarCobrancaDaAgenda: (id, dados) =>
    requisitar(`${CAMINHO_DAS_NOTIFICACOES}/${encodeURIComponent(id)}/cobranca`, {
      metodo: 'POST',
      corpo: dados,
    }),

  listarLembretes: () => requisitar(CAMINHO_DOS_LEMBRETES),
  criarLembrete: (lembrete) =>
    requisitar(CAMINHO_DOS_LEMBRETES, { metodo: 'POST', corpo: lembrete }),
  atualizarLembrete: (id, lembrete) =>
    requisitar(`${CAMINHO_DOS_LEMBRETES}/${id}`, { metodo: 'PUT', corpo: lembrete }),
  removerLembrete: (id) => requisitar(`${CAMINHO_DOS_LEMBRETES}/${id}`, { metodo: 'DELETE' }),
  previaDoCron: (expressao) =>
    requisitar(`${CAMINHO_DOS_LEMBRETES}/previa?expressao=${encodeURIComponent(expressao)}`),

  listarContatos: () => requisitar(CAMINHO_DOS_CONTATOS),
  criarContato: (contato) => requisitar(CAMINHO_DOS_CONTATOS, { metodo: 'POST', corpo: contato }),
  atualizarContato: (id, contato) =>
    requisitar(`${CAMINHO_DOS_CONTATOS}/${id}`, { metodo: 'PUT', corpo: contato }),
  removerContato: (id) => requisitar(`${CAMINHO_DOS_CONTATOS}/${id}`, { metodo: 'DELETE' }),

  listar: () => requisitar(CAMINHO_DA_API),
  buscar: (id) => requisitar(`${CAMINHO_DA_API}/${id}`),
  criar: (nome) => requisitar(CAMINHO_DA_API, { metodo: 'POST', corpo: { nome } }),
  atualizar: (id, nome) =>
    requisitar(`${CAMINHO_DA_API}/${id}`, { metodo: 'PUT', corpo: { nome } }),
  salvarAnotacoes: (id, anotacoes) =>
    requisitar(`${CAMINHO_DA_API}/${id}/anotacoes`, { metodo: 'PUT', corpo: { anotacoes } }),
  remover: (id) => requisitar(`${CAMINHO_DA_API}/${id}`, { metodo: 'DELETE' }),

  importarFavoritos: (bases) =>
    requisitar(CAMINHO_DA_IMPORTACAO, { metodo: 'POST', corpo: { bases } }),

  importarRepositorios: (repositorios) =>
    requisitar(CAMINHO_DA_IMPORTACAO_DE_REPOSITORIOS, {
      metodo: 'POST',
      corpo: { repositorios },
    }),

  importarCadastros: (clientes) =>
    requisitar(CAMINHO_DA_IMPORTACAO_DE_CADASTROS, { metodo: 'POST', corpo: { clientes } }),

  adicionarBase: (idDoCliente, base) =>
    requisitar(`${CAMINHO_DA_API}/${idDoCliente}/bases`, { metodo: 'POST', corpo: base }),
  atualizarBase: (idDoCliente, idDaBase, base) =>
    requisitar(`${CAMINHO_DA_API}/${idDoCliente}/bases/${idDaBase}`, {
      metodo: 'PUT',
      corpo: base,
    }),
  removerBase: (idDoCliente, idDaBase) =>
    requisitar(`${CAMINHO_DA_API}/${idDoCliente}/bases/${idDaBase}`, { metodo: 'DELETE' }),
  situacaoDaBaseDoCliente: (idDoCliente, idDaBase) =>
    requisitar(`${CAMINHO_DA_API}/${idDoCliente}/bases/${idDaBase}/situacao`),

  definirBancoDeDados: (idDoCliente, idDaBase, banco) =>
    requisitar(`${CAMINHO_DA_API}/${idDoCliente}/bases/${idDaBase}/banco`, {
      metodo: 'PUT',
      corpo: banco,
    }),
  removerBancoDeDados: (idDoCliente, idDaBase) =>
    requisitar(`${CAMINHO_DA_API}/${idDoCliente}/bases/${idDaBase}/banco`, { metodo: 'DELETE' }),

  adicionarRepositorio: (idDoCliente, repositorio) =>
    requisitar(`${CAMINHO_DA_API}/${idDoCliente}/repositorios`, {
      metodo: 'POST',
      corpo: repositorio,
    }),
  atualizarRepositorio: (idDoCliente, idDoRepositorio, repositorio) =>
    requisitar(`${CAMINHO_DA_API}/${idDoCliente}/repositorios/${idDoRepositorio}`, {
      metodo: 'PUT',
      corpo: repositorio,
    }),
  removerRepositorio: (idDoCliente, idDoRepositorio) =>
    requisitar(`${CAMINHO_DA_API}/${idDoCliente}/repositorios/${idDoRepositorio}`, {
      metodo: 'DELETE',
    }),
  adicionarLink: (idDoCliente, link) =>
    requisitar(`${CAMINHO_DA_API}/${idDoCliente}/links`, { metodo: 'POST', corpo: link }),
  atualizarLink: (idDoCliente, idDoLink, link) =>
    requisitar(`${CAMINHO_DA_API}/${idDoCliente}/links/${idDoLink}`, {
      metodo: 'PUT',
      corpo: link,
    }),
  removerLink: (idDoCliente, idDoLink) =>
    requisitar(`${CAMINHO_DA_API}/${idDoCliente}/links/${idDoLink}`, { metodo: 'DELETE' }),

  adicionarProjeto: (idDoCliente, projeto) =>
    requisitar(`${CAMINHO_DA_API}/${idDoCliente}/projetos`, { metodo: 'POST', corpo: projeto }),
  atualizarProjeto: (idDoCliente, idDoProjeto, projeto) =>
    requisitar(`${CAMINHO_DA_API}/${idDoCliente}/projetos/${idDoProjeto}`, {
      metodo: 'PUT',
      corpo: projeto,
    }),
  removerProjeto: (idDoCliente, idDoProjeto) =>
    requisitar(`${CAMINHO_DA_API}/${idDoCliente}/projetos/${idDoProjeto}`, { metodo: 'DELETE' }),
  salvarAnotacoesDoProjeto: (idDoCliente, idDoProjeto, anotacoes) =>
    requisitar(`${CAMINHO_DA_API}/${idDoCliente}/projetos/${idDoProjeto}/anotacoes`, {
      metodo: 'PUT',
      corpo: { anotacoes },
    }),
  adicionarLinkDoProjeto: (idDoCliente, idDoProjeto, link) =>
    requisitar(`${CAMINHO_DA_API}/${idDoCliente}/projetos/${idDoProjeto}/links`, {
      metodo: 'POST',
      corpo: link,
    }),
  atualizarLinkDoProjeto: (idDoCliente, idDoProjeto, idDoLink, link) =>
    requisitar(`${CAMINHO_DA_API}/${idDoCliente}/projetos/${idDoProjeto}/links/${idDoLink}`, {
      metodo: 'PUT',
      corpo: link,
    }),
  removerLinkDoProjeto: (idDoCliente, idDoProjeto, idDoLink) =>
    requisitar(`${CAMINHO_DA_API}/${idDoCliente}/projetos/${idDoProjeto}/links/${idDoLink}`, {
      metodo: 'DELETE',
    }),

  abrirPastaDoRepositorio: (idDoCliente, idDoRepositorio) =>
    requisitar(`${CAMINHO_DA_API}/${idDoCliente}/repositorios/${idDoRepositorio}/abrir-pasta`, {
      metodo: 'POST',
    }),
  lerConfiguracaoMcp: (idDoCliente, idDoRepositorio) =>
    requisitar(`${CAMINHO_DA_API}/${idDoCliente}/repositorios/${idDoRepositorio}/mcp`),
  salvarConfiguracaoMcp: (idDoCliente, idDoRepositorio, configuracao) =>
    requisitar(`${CAMINHO_DA_API}/${idDoCliente}/repositorios/${idDoRepositorio}/mcp`, {
      metodo: 'PUT',
      corpo: configuracao,
    }),

  abrirShellDoRepositorio: (idDoCliente, idDoRepositorio) =>
    requisitar(`${CAMINHO_DA_API}/${idDoCliente}/repositorios/${idDoRepositorio}/abrir-shell`, {
      metodo: 'POST',
    }),

  abrirIdeDoRepositorio: (idDoCliente, idDoRepositorio) =>
    requisitar(`${CAMINHO_DA_API}/${idDoCliente}/repositorios/${idDoRepositorio}/abrir-ide`, {
      metodo: 'POST',
    }),

  abrirAssistenteDoRepositorio: (idDoCliente, idDoRepositorio) =>
    requisitar(
      `${CAMINHO_DA_API}/${idDoCliente}/repositorios/${idDoRepositorio}/abrir-assistente`,
      { metodo: 'POST' },
    ),

  /* `forcar` ignora o cache do servidor: é o que o botão de recarregar usa. */
  lerSituacaoGit: (forcar, idDoClienteParaConsultarRemoto) => {
    const parametros = new URLSearchParams();
    if (forcar) {
      parametros.set('forcar', 'true');
    }
    /* Faz o `git fetch` nos repositórios desse cliente antes de ler a situação. */
    if (idDoClienteParaConsultarRemoto) {
      parametros.set('consultarRemotoDoCliente', idDoClienteParaConsultarRemoto);
    }
    const consulta = parametros.toString();
    return requisitar(
      consulta ? `${CAMINHO_DA_SITUACAO_GIT}?${consulta}` : CAMINHO_DA_SITUACAO_GIT,
    );
  },

  lerBranchPadrao: (caminho) =>
    requisitar(`${CAMINHO_DO_SISTEMA}/branch-padrao?caminho=${encodeURIComponent(caminho)}`),

  lerConfiguracao: () => requisitar(CAMINHO_DA_CONFIGURACAO),
  assistentesDeIa: () => requisitar(`${CAMINHO_DA_CONFIGURACAO}/assistentes-de-ia`),
  salvarConfiguracao: (configuracao) =>
    requisitar(CAMINHO_DA_CONFIGURACAO, { metodo: 'PUT', corpo: configuracao }),
  lerConfiguracaoMcpGlobal: () => requisitar(`${CAMINHO_DA_CONFIGURACAO}/mcp`),
  importarEnvDoMcpGlobal: () =>
    requisitar(`${CAMINHO_DA_CONFIGURACAO}/mcp/importar`, { metodo: 'POST' }),
  lerPresetsDosPerfis: () => requisitar(`${CAMINHO_DA_CONFIGURACAO}/perfis`),

  abrirAtalho: (id) => requisitar(`${CAMINHO_DOS_ATALHOS}/${id}/abrir`, { metodo: 'POST' }),
  selecionarExecutavel: () =>
    requisitar(`${CAMINHO_DOS_ATALHOS}/selecionar-executavel`, { metodo: 'POST' }),

  lerVersao: () => requisitar(`${CAMINHO_DO_SISTEMA}/versao`),
  lerAtualizacao: () => requisitar(`${CAMINHO_DO_SISTEMA}/atualizacao`),
  atualizarAgora: () => requisitar(`${CAMINHO_DO_SISTEMA}/atualizar`, { metodo: 'POST' }),
  selecionarPasta: () => requisitar(`${CAMINHO_DO_SISTEMA}/selecionar-pasta`, { metodo: 'POST' }),
  varrerRepositoriosLocais: (pastas) =>
    requisitar(`${CAMINHO_DO_SISTEMA}/repositorios-locais`, {
      metodo: 'POST',
      corpo: { pastas },
    }),

  listarBasesLocais: () => requisitar(CAMINHO_DAS_BASES_LOCAIS),
  criarBaseLocal: (dados) => requisitar(CAMINHO_DAS_BASES_LOCAIS, { metodo: 'POST', corpo: dados }),
  atualizarBaseLocal: (id, dados) =>
    requisitar(`${CAMINHO_DAS_BASES_LOCAIS}/${id}`, { metodo: 'PUT', corpo: dados }),
  removerBaseLocal: (id, removerContainer = false) =>
    requisitar(`${CAMINHO_DAS_BASES_LOCAIS}/${id}?removerContainer=${removerContainer}`, {
      metodo: 'DELETE',
    }),
  iniciarBaseLocal: (id) =>
    requisitar(`${CAMINHO_DAS_BASES_LOCAIS}/${id}/iniciar`, { metodo: 'POST' }),
  reiniciarBaseLocal: (id) =>
    requisitar(`${CAMINHO_DAS_BASES_LOCAIS}/${id}/reiniciar`, { metodo: 'POST' }),
  pararBaseLocal: (id) => requisitar(`${CAMINHO_DAS_BASES_LOCAIS}/${id}/parar`, { metodo: 'POST' }),
  lerConfiguracaoMcpDaBaseLocal: (id) => requisitar(`${CAMINHO_DAS_BASES_LOCAIS}/${id}/mcp`),
  salvarConfiguracaoMcpDaBaseLocal: (id, configuracao) =>
    requisitar(`${CAMINHO_DAS_BASES_LOCAIS}/${id}/mcp`, { metodo: 'PUT', corpo: configuracao }),

  listarBancosLocais: () => requisitar(CAMINHO_DOS_BANCOS_LOCAIS),
  criarBancoLocal: (dados) =>
    requisitar(CAMINHO_DOS_BANCOS_LOCAIS, { metodo: 'POST', corpo: dados }),
  atualizarBancoLocal: (id, dados) =>
    requisitar(`${CAMINHO_DOS_BANCOS_LOCAIS}/${id}`, { metodo: 'PUT', corpo: dados }),
  removerBancoLocal: (id, removerContainer = false) =>
    requisitar(`${CAMINHO_DOS_BANCOS_LOCAIS}/${id}?removerContainer=${removerContainer}`, {
      metodo: 'DELETE',
    }),
  criarEmContainer: (pedido) =>
    requisitar(CAMINHO_DOS_CONTAINERS, { metodo: 'POST', corpo: pedido }),
  criacaoEmContainerEmAndamento: () => requisitar(`${CAMINHO_DOS_CONTAINERS}/em-andamento`),
  iniciarBancoLocal: (id) =>
    requisitar(`${CAMINHO_DOS_BANCOS_LOCAIS}/${id}/iniciar`, { metodo: 'POST' }),
  reiniciarBancoLocal: (id) =>
    requisitar(`${CAMINHO_DOS_BANCOS_LOCAIS}/${id}/reiniciar`, { metodo: 'POST' }),
  pararBancoLocal: (id) =>
    requisitar(`${CAMINHO_DOS_BANCOS_LOCAIS}/${id}/parar`, { metodo: 'POST' }),
  situacaoDoBancoLocal: (id) => requisitar(`${CAMINHO_DOS_BANCOS_LOCAIS}/${id}/situacao`),
  situacaoDaBaseLocal: (id) => requisitar(`${CAMINHO_DAS_BASES_LOCAIS}/${id}/situacao`),

  visaoDoAutosync: () => requisitar(`${CAMINHO_DO_AUTOSYNC}?clientes=true`),
  repositoriosDosClientesNoAutosync: () => requisitar(`${CAMINHO_DO_AUTOSYNC}/clientes`),
  gitDaMaquina: () => requisitar(`${CAMINHO_DO_AUTOSYNC}/git`),
  instalarAutosync: (opcoes) =>
    requisitar(`${CAMINHO_DO_AUTOSYNC}/instalar`, { metodo: 'POST', corpo: opcoes }),
  adicionarAoAutosync: (caminho, tipo) =>
    requisitar(`${CAMINHO_DO_AUTOSYNC}/repositorios`, {
      metodo: 'POST',
      corpo: { caminho, tipo },
    }),
  adicionarRepositoriosDosClientesNoAutosync: () =>
    requisitar(`${CAMINHO_DO_AUTOSYNC}/repositorios/lote`, {
      metodo: 'POST',
      corpo: { origem: 'clientes' },
    }),
  tirarDoAutosync: (caminho) =>
    requisitar(`${CAMINHO_DO_AUTOSYNC}/repositorios`, { metodo: 'DELETE', corpo: { caminho } }),
  definirHorariosDoAutosync: (horarios) =>
    requisitar(`${CAMINHO_DO_AUTOSYNC}/agendamento`, { metodo: 'PUT', corpo: { horarios } }),
  instalarTarefaDoAutosync: () =>
    requisitar(`${CAMINHO_DO_AUTOSYNC}/agendamento/instalar`, { metodo: 'POST' }),
  desinstalarTarefaDoAutosync: () =>
    requisitar(`${CAMINHO_DO_AUTOSYNC}/agendamento/desinstalar`, { metodo: 'POST' }),
  definirBandejaDoAutosync: (ligada) =>
    requisitar(`${CAMINHO_DO_AUTOSYNC}/bandeja`, { metodo: 'PUT', corpo: { ligada } }),
  definirIaDoAutosync: (ligada, agente) =>
    requisitar(`${CAMINHO_DO_AUTOSYNC}/ia`, { metodo: 'PUT', corpo: { ligada, agente } }),
  definirPoliticaNoAutosync: (dados) =>
    requisitar(`${CAMINHO_DO_AUTOSYNC}/politica`, { metodo: 'PUT', corpo: dados }),
  previaNoAutosync: (caminho) =>
    requisitar(`${CAMINHO_DO_AUTOSYNC}/previa?caminho=${encodeURIComponent(caminho)}`),
  commitNoAutosync: (caminho, mensagem) =>
    requisitar(`${CAMINHO_DO_AUTOSYNC}/commit`, { metodo: 'POST', corpo: { caminho, mensagem } }),
  pushNoAutosync: (caminho) =>
    requisitar(`${CAMINHO_DO_AUTOSYNC}/push`, { metodo: 'POST', corpo: { caminho } }),
  /* Sem caminho: todos os repositórios ativos (`sync --all`), que não aceita mensagem. */
  sincronizarNoAutosync: (caminho, mensagem) =>
    requisitar(`${CAMINHO_DO_AUTOSYNC}/sincronizar`, {
      metodo: 'POST',
      corpo: caminho ? { caminho, mensagem } : {},
    }),
  mergeRequestNoAutosync: (caminho, dados) =>
    requisitar(`${CAMINHO_DO_AUTOSYNC}/merge-request`, {
      metodo: 'POST',
      corpo: { caminho, ...dados },
    }),
  historicoNoAutosync: (caminho) =>
    requisitar(`${CAMINHO_DO_AUTOSYNC}/historico?caminho=${encodeURIComponent(caminho)}`),
  logDoAutosync: (limite) => requisitar(`${CAMINHO_DO_AUTOSYNC}/log?limite=${limite}`),
  abrirTerminalNoAutosync: (caminho) =>
    requisitar(`${CAMINHO_DO_AUTOSYNC}/terminal`, { metodo: 'POST', corpo: { caminho } }),
  lerGitlab: () => requisitar(`${CAMINHO_DO_AUTOSYNC}/gitlab`),
  definirGitlab: (host, token) =>
    requisitar(`${CAMINHO_DO_AUTOSYNC}/gitlab`, { metodo: 'PUT', corpo: { host, token } }),
  removerTokenDoGitlab: () => requisitar(`${CAMINHO_DO_AUTOSYNC}/gitlab`, { metodo: 'DELETE' }),
};

/* -------------------------------- auxiliares ----------------------------- */

function criarElemento(tag, classe, texto) {
  const elemento = document.createElement(tag);
  if (classe) {
    elemento.className = classe;
  }
  if (texto !== undefined) {
    elemento.textContent = texto;
  }
  return elemento;
}

function criarBotao(classe, texto, aoClicar) {
  const botao = criarElemento('button', classe, texto);
  botao.type = 'button';
  botao.addEventListener('click', aoClicar);
  return botao;
}

function criarIcone(tracado) {
  const svg = document.createElementNS(NAMESPACE_SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');

  const caminho = document.createElementNS(NAMESPACE_SVG, 'path');
  caminho.setAttribute('d', tracado);
  svg.append(caminho);

  return svg;
}

/** Botão só com ícone: o rótulo vai para o `title` e para o leitor de tela. */
function criarBotaoDeIcone(classe, tracado, rotulo, aoClicar) {
  const botao = criarBotao(`${classe} botao-icone`, undefined, aoClicar);
  botao.append(criarIcone(tracado));
  botao.title = rotulo;
  botao.setAttribute('aria-label', rotulo);
  return botao;
}

/**
 * Link só com ícone, com a aparência de botão.
 *
 * É âncora e não `<button>` de propósito: assim o clique do meio, o Ctrl+clique
 * e o menu de contexto do navegador funcionam como o usuário espera de um link.
 */
function criarLinkDeIcone(classe, tracado, rotulo, endereco) {
  const link = criarElemento('a', `${classe} botao-icone`);
  link.href = endereco;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.title = rotulo;
  link.setAttribute('aria-label', rotulo);
  link.append(criarIcone(tracado));
  return link;
}

/** O servidor só aceita http/https, mas o arquivo de dados pode ter sido editado à mão. */
function ehEnderecoNavegavel(endereco) {
  try {
    const protocolo = new URL(endereco).protocol;
    return protocolo === 'http:' || protocolo === 'https:';
  } catch {
    return false;
  }
}

/*
 * O modal aberto fica na camada superior (top layer), com o fundo escurecido por cima do
 * resto da página — inclusive dos avisos, que o usuário não via. Como popover, o
 * contêiner também vai para essa camada, e mostrá-lo de novo a cada aviso o põe acima do
 * modal que abriu depois dele.
 */
function trazerAvisosParaFrente() {
  if (elementos.avisos.matches(':popover-open')) {
    elementos.avisos.hidePopover();
  }
  elementos.avisos.showPopover();
}

function fecharAviso(aviso) {
  aviso.remove();
  if (!elementos.avisos.querySelector('.aviso')) {
    elementos.avisos.hidePopover();
  }
}

/**
 * `acao`, quando vem, entra depois da mensagem — ex.: o link para a configuração que falta.
 * Erro fica mais tempo e entra na região `role=alert` (anunciado na hora); sucesso, na
 * `aria-live=polite`. O aviso em si não tem papel: um só anúncio por mensagem. Mouse ou
 * foco em cima seguram o aviso aberto.
 */
function exibirAviso(mensagem, tipo = 'sucesso', acao = null) {
  const aviso = criarElemento('div', `aviso ${tipo}`);
  const texto = criarElemento('span', 'texto-do-aviso', mensagem);
  if (acao) {
    texto.append(' ', acao);
  }
  const botaoFechar = criarBotao('btn tiny botao-icone fechar-aviso', '×', () =>
    fecharAviso(aviso),
  );
  botaoFechar.setAttribute('aria-label', 'Fechar aviso');
  aviso.append(texto, botaoFechar);
  // Aberto antes de receber o aviso: região escondida no momento da inserção não anuncia.
  trazerAvisosParaFrente();
  (tipo === 'erro' ? elementos.avisosDeErro : elementos.avisosDeSucesso).append(aviso);

  const duracao = tipo === 'erro' ? DURACAO_DO_AVISO_DE_ERRO_MS : DURACAO_DO_AVISO_MS;
  let temporizador = setTimeout(() => fecharAviso(aviso), duracao);
  const pausar = () => clearTimeout(temporizador);
  const retomar = () => {
    if (aviso.matches(':hover, :focus-within')) return;
    clearTimeout(temporizador);
    temporizador = setTimeout(() => fecharAviso(aviso), duracao);
  };
  aviso.addEventListener('mouseenter', pausar);
  aviso.addEventListener('focusin', pausar);
  aviso.addEventListener('mouseleave', retomar);
  aviso.addEventListener('focusout', retomar);
}

function clientesFiltradosPorNome() {
  const filtro = estado.filtro.trim().toLocaleLowerCase('pt-BR');
  if (!filtro) {
    return estado.clientes;
  }
  return estado.clientes.filter((cliente) =>
    cliente.nome.toLocaleLowerCase('pt-BR').includes(filtro),
  );
}

/**
 * Chave do cliente nos chips de situação: a pior severidade entre os seus
 * repositórios, `sem-git` quando nenhum diretório dele é repositório e
 * `desconhecido` enquanto a primeira verificação do Git não voltou.
 */
function situacaoDoClienteParaFiltro(cliente) {
  const severidade = severidadeDoCliente(cliente);
  if (severidade) {
    return severidade;
  }

  const todosSemGit = cliente.repositorios.every(
    (repositorio) => estado.situacoesGit[repositorio.id] === null,
  );
  return todosSemGit ? SITUACAO_SEM_GIT : 'desconhecido';
}

function clientesFiltrados() {
  const porNome = clientesFiltradosPorNome();
  if (estado.situacoesFiltradas.size === 0) {
    return porNome;
  }

  return porNome.filter((cliente) =>
    estado.situacoesFiltradas.has(situacaoDoClienteParaFiltro(cliente)),
  );
}

function clienteSelecionado() {
  return estado.clientes.find((cliente) => cliente.id === estado.idSelecionado);
}

/* -------------------------------- renderização --------------------------- */

function contarPorSituacao(clientes) {
  const contagens = new Map();

  for (const cliente of clientes) {
    const chave = situacaoDoClienteParaFiltro(cliente);
    contagens.set(chave, (contagens.get(chave) ?? 0) + 1);
  }

  return contagens;
}

function alternarFiltroDeSituacao(chave) {
  if (estado.situacoesFiltradas.has(chave)) {
    estado.situacoesFiltradas.delete(chave);
  } else {
    estado.situacoesFiltradas.add(chave);
  }

  renderizarLista();
}

/** Uma linha do painel: ponto colorido, rótulo e quantidade de clientes. */
function criarOpcaoDeSituacao({ chave, rotulo, descricao }, quantidade, marcado) {
  const opcao = criarBotao(marcado ? 'opcao-situacao ativo' : 'opcao-situacao', undefined, () =>
    alternarFiltroDeSituacao(chave),
  );
  opcao.title = descricao;
  opcao.setAttribute('aria-pressed', String(marcado));
  opcao.append(
    criarPontoDeSituacao(chave),
    criarElemento('span', 'opcao-rotulo', rotulo),
    criarElemento('span', 'opcao-contagem', String(quantidade)),
  );
  return opcao;
}

/**
 * Opções de situação do Git. As contagens ignoram a própria seleção — só o
 * filtro de nome as limita — senão as opções não marcadas zerariam e o usuário
 * perderia a noção de quantos clientes existem em cada cor.
 */
function renderizarFiltroDeSituacao() {
  const contagens = contarPorSituacao(clientesFiltradosPorNome());

  const opcoes = FILTROS_DE_SITUACAO.map((filtro) =>
    criarOpcaoDeSituacao(
      filtro,
      contagens.get(filtro.chave) ?? 0,
      estado.situacoesFiltradas.has(filtro.chave),
    ),
  );

  elementos.filtrosDeSituacao.replaceChildren(...opcoes);
  elementos.botaoLimparFiltros.disabled = estado.situacoesFiltradas.size === 0;
  elementos.botaoFiltros.classList.toggle('com-filtro', estado.situacoesFiltradas.size > 0);
}

function definirPainelDeFiltros(aberto) {
  elementos.painelDeFiltros.hidden = !aberto;
  elementos.botaoFiltros.setAttribute('aria-expanded', String(aberto));
}

/** O painel é um popover comum: fecha no Esc e em qualquer clique fora dele. */
function registrarFechamentoDoPainelDeFiltros() {
  document.addEventListener('click', (evento) => {
    if (elementos.painelDeFiltros.hidden) {
      return;
    }

    /*
     * `composedPath` em vez de `contains`: clicar numa opção redesenha o painel,
     * e o nó clicado já saiu do DOM quando o evento chega aqui — pelo `contains`
     * o clique pareceria ter sido fora e fecharia o painel a cada marcação.
     */
    const caminho = evento.composedPath();
    const dentro =
      caminho.includes(elementos.painelDeFiltros) || caminho.includes(elementos.botaoFiltros);

    if (!dentro) {
      definirPainelDeFiltros(false);
    }
  });

  document.addEventListener('keydown', (evento) => {
    if (evento.key === 'Escape' && !elementos.painelDeFiltros.hidden) {
      definirPainelDeFiltros(false);
    }
  });
}

function renderizarLista() {
  renderizarFiltroDeSituacao();
  const visiveis = clientesFiltrados();
  elementos.lista.replaceChildren();

  if (visiveis.length === 0) {
    const mensagem = estado.clientes.length === 0 ? 'Nenhum cliente ainda.' : 'Nada encontrado.';
    elementos.lista.append(criarElemento('p', 'item-titulo', mensagem), criarAcoesDaLista());
    return;
  }

  for (const cliente of visiveis) {
    const item = criarBotao('item-cliente', undefined, () => selecionarCliente(cliente.id));

    if (cliente.id === estado.idSelecionado) {
      item.classList.add('ativo');
      item.setAttribute('aria-current', 'true');
    }

    const titulo = criarElemento('span', 'item-titulo');
    titulo.append(criarElemento('h2', null, cliente.nome));

    item.append(titulo);

    const severidade = funcionalidadeVisivel(FUNCIONALIDADE_GIT)
      ? severidadeDoCliente(cliente)
      : null;
    if (severidade) {
      const ponto = criarPontoDeSituacao(severidade);
      ponto.title = ROTULOS_DE_SEVERIDADE[severidade];
      ponto.removeAttribute('aria-hidden');
      ponto.setAttribute('role', 'img');
      ponto.setAttribute('aria-label', `Repositórios: ${ROTULOS_DE_SEVERIDADE[severidade]}`);
      item.append(ponto);
    }

    elementos.lista.append(item);
  }

  elementos.lista.append(criarAcoesDaLista());
}

/** Abre o assistente de importação; a classe muda conforme onde o botão aparece. */
function criarBotaoDeImportacao(classe = 'btn ghost botao-da-lista') {
  const botao = criarBotao(classe, 'Importar', abrirModalDeImportacao);
  botao.prepend(criarIcone(ICONES.importar));
  return botao;
}

/**
 * Importar e Exportar no pé da lista de clientes, lado a lado.
 *
 * Sem cliente cadastrado o Exportar fica bloqueado: a primeira etapa do
 * assistente não teria nada para marcar.
 */
function criarAcoesDaLista() {
  const temCliente = estado.clientes.length > 0;

  const exportar = criarBotao(
    'btn ghost botao-da-lista',
    'Exportar',
    abrirModalDeExportacaoDeCadastros,
  );
  exportar.prepend(criarIcone(ICONES.exportar));
  exportar.disabled = !temCliente;
  exportar.title = temCliente
    ? 'Exportar cadastros de clientes para arquivo'
    : 'Nenhum cliente cadastrado para exportar';

  const acoes = criarElemento('div', 'acoes-da-lista');
  acoes.append(criarBotaoDeImportacao(), exportar);
  return acoes;
}

/** Linha com a URL e, quando ela é navegável, a seta que abre em nova aba. */
function criarLinhaDeUrl(url, classeExtra, endereco = url) {
  const linha = criarElemento('div', classeExtra ? `recurso-url ${classeExtra}` : 'recurso-url');
  linha.append(criarElemento('span', null, url));

  if (ehEnderecoNavegavel(url)) {
    linha.append(criarLinkDeIcone('btn tiny ghost', ICONES.seta, 'Abrir em nova aba', endereco));
  }

  return linha;
}

/**
 * `navigator.clipboard` só existe em contexto seguro. O `localhost` conta como
 * seguro, mas o HUB SNK pode estar sendo acessado por IP de outra máquina.
 */
async function copiarParaAreaDeTransferencia(texto, mensagemDeSucesso = 'Senha copiada.') {
  if (!navigator.clipboard) {
    exibirAviso('O navegador não liberou a área de transferência nesta página.', 'erro');
    return;
  }

  try {
    await navigator.clipboard.writeText(texto);
    exibirAviso(mensagemDeSucesso);
  } catch (erro) {
    exibirAviso(`Não foi possível copiar: ${erro.message}`, 'erro');
  }
}

/**
 * Linha "usuário • senha" com os botões de revelar e copiar.
 *
 * Nas bases de cliente a credencial é opcional, então a senha em branco vira um
 * traço: mascarar o vazio faria parecer que existe uma senha guardada.
 */
function criarLinhaDeCredencial(chaveDaSenha, usuario, senha) {
  const revelada = estado.senhasReveladas.has(chaveDaSenha);

  const linha = criarElemento('p', 'base-credencial');
  linha.append(
    criarElemento('span', null, usuario || SEM_VALOR),
    criarElemento('span', 'separador'),
  );

  if (!senha) {
    linha.append(criarElemento('span', 'base-senha', SEM_VALOR));
    return linha;
  }

  linha.append(
    criarElemento('span', 'base-senha', revelada ? senha : SENHA_MASCARADA),
    criarBotaoDeIcone(
      'btn tiny ghost',
      revelada ? ICONES.olhoFechado : ICONES.olho,
      revelada ? 'Ocultar senha' : 'Mostrar senha',
      () => {
        if (revelada) {
          estado.senhasReveladas.delete(chaveDaSenha);
        } else {
          estado.senhasReveladas.add(chaveDaSenha);
        }
        /* A mesma linha aparece nas duas telas; redesenhar só o detalhe do
         * cliente deixaria os registros locais congelados na máscara. */
        if (estado.visualizacao === 'local') {
          renderizarLocal();
        } else {
          renderizarDetalhe();
        }
      },
    ),
    criarBotaoDeIcone('btn tiny ghost', ICONES.copiar, 'Copiar senha', () =>
      copiarParaAreaDeTransferencia(senha),
    ),
  );

  return linha;
}

/**
 * Bloco de ações do recurso, em duas fileiras.
 *
 * Em cima, no canto superior direito, o que mexe no cadastro: editar e excluir,
 * com `antesDeEditar` opcional à esquerda do editar (ex.: forçar atualização de
 * status). Embaixo, separadas por uma linha, as ações que usam o recurso — abrir
 * pasta, terminal, IDE. A separação é para o clique de excluir não ficar
 * encostado nos botões de uso frequente. Sem extras, a linha separadora não
 * aparece.
 */
function criarAcoesDeRecurso({
  rotuloDeEdicao,
  aoEditar,
  rotuloDeExclusao,
  aoExcluir,
  antesDeEditar = [],
  extras = [],
}) {
  const acoes = criarElemento('div', 'recurso-acoes');

  const cadastro = criarElemento('div', 'recurso-acoes-linha');
  cadastro.append(
    ...antesDeEditar,
    criarBotaoDeIcone('btn tiny', ICONES.lapis, rotuloDeEdicao, aoEditar),
    criarBotaoDeIcone('btn tiny danger', ICONES.lixeira, rotuloDeExclusao, aoExcluir),
  );
  acoes.append(cadastro);

  if (extras.length > 0) {
    const uso = criarElemento('div', 'recurso-acoes-linha recurso-acoes-extras');
    uso.append(...extras);
    acoes.append(uso);
  }

  return acoes;
}

/**
 * Endereço da base com o id dela no fragmento: a mesma URL pode ter vários usuários, e é por
 * ele que o aplicativo sabe qual guia abrir (`desktop/src/interface/guiaDoAcesso.ts`). Ele
 * tira o id antes de abrir; num navegador comum ninguém o tiraria, e a URL vai limpa.
 */
function enderecoDoAcesso(base) {
  if (!new URLSearchParams(window.location.search).has('desktop')) {
    return base.url;
  }
  return `${base.url}${base.url.includes('#') ? '&' : '#'}__hubbase=${base.id}`;
}

function criarLinhaDeBase(cliente, base) {
  const selo = criarElemento(
    'span',
    `selo-tipo ${base.tipo}`,
    ROTULOS_DE_TIPO_DE_BASE[base.tipo] ?? base.tipo,
  );

  const situacao = estado.situacoesDeBasesDeClientes[base.id];

  const informacoes = criarElemento('div', 'recurso-info');
  informacoes.append(
    criarLinhaDeUrl(base.url, undefined, enderecoDoAcesso(base)),
    criarLinhaDeCredencial(base.id, base.usuario, base.senha),
  );
  if (situacao?.versaoDaPlataforma) {
    informacoes.append(
      criarElemento('p', 'recurso-caminho', `Versão: ${situacao.versaoDaPlataforma}`),
    );
  }

  const botaoDeBanco = criarBotaoDeIcone(
    base.bancoDeDados ? 'btn tiny vinculado' : 'btn tiny',
    ICONES.banco,
    base.bancoDeDados ? 'Editar banco de dados' : 'Vincular banco de dados',
    () => abrirModalDeBanco(cliente, base),
  );

  const acoes = criarAcoesDeRecurso({
    rotuloDeEdicao: 'Editar base',
    aoEditar: () => abrirModalDeEdicaoDeBase(cliente, base),
    rotuloDeExclusao: 'Excluir base',
    aoExcluir: () => pedirExclusaoDeBase(cliente, base),
    extras: [botaoDeBanco],
  });

  const linha = criarElemento('div', 'linha-recurso');
  linha.append(selo, informacoes, criarBlocoDeSituacaoDaBaseDoCliente(cliente.id, base), acoes);
  return linha;
}

/** Ações que apenas disparam algo no sistema: sem recarregar a lista. */
async function executarAcaoDoSistema(acao, botao) {
  botao.disabled = true;

  try {
    await acao();
  } catch (erro) {
    exibirAviso(erro.message, 'erro', criarLinkDaConfiguracaoDoErro(erro));
  } finally {
    botao.disabled = false;
  }
}

/**
 * Cor do botão do MCP: verde quando o `.sankhya-mcp.env` existe com as cinco
 * variáveis preenchidas, neutro em qualquer outro caso — arquivo ausente ou
 * incompleto. O rótulo distingue os dois casos neutros.
 */
function situacaoDoMcp(cadastro) {
  const arquivo = cadastro.mcp;

  if (arquivo?.completo) {
    return { classe: 'vinculado', rotulo: `MCP configurado — ${NOME_DO_ARQUIVO_MCP} completo` };
  }

  if (arquivo?.existe) {
    return { classe: null, rotulo: `MCP incompleto — faltam variáveis no ${NOME_DO_ARQUIVO_MCP}` };
  }

  return { classe: null, rotulo: 'Banco de dados do MCP Claude' };
}

/**
 * Botões que agem sobre a pasta do repositório, na ordem em que aparecem na
 * fileira de baixo. Só fazem sentido com caminho local gravado — sem pasta não
 * há o que abrir. Com o Git oculto em Acessos, resta só abrir a pasta.
 */
function criarAcoesDeUsoDoRepositorio(cliente, repositorio) {
  const botaoDeArquivos = criarBotaoDeIcone(
    'btn tiny',
    ICONES.pasta,
    `Abrir a pasta ${repositorio.caminhoLocal}`,
    () =>
      executarAcaoDoSistema(
        () => api.abrirPastaDoRepositorio(cliente.id, repositorio.id),
        botaoDeArquivos,
      ),
  );

  if (!funcionalidadeVisivel(FUNCIONALIDADE_GIT)) {
    return [botaoDeArquivos];
  }

  const botaoDeShell = criarBotaoDeIcone(
    'btn tiny',
    ICONES.terminal,
    `Abrir o terminal em ${repositorio.caminhoLocal}`,
    () =>
      executarAcaoDoSistema(
        () => api.abrirShellDoRepositorio(cliente.id, repositorio.id),
        botaoDeShell,
      ),
  );

  const botaoDeIde = criarBotaoDeIcone(
    'btn tiny',
    ICONES.ide,
    `Abrir IDE em ${repositorio.caminhoLocal}`,
    () =>
      executarAcaoDoSistema(
        () => api.abrirIdeDoRepositorio(cliente.id, repositorio.id),
        botaoDeIde,
      ),
  );

  const botaoDeAssistente = criarBotaoDeIcone(
    'btn tiny',
    ICONES.assistente,
    `Abrir o ${nomeDoAssistenteConfigurado()} em ${repositorio.caminhoLocal}`,
    () =>
      executarAcaoDoSistema(
        () => api.abrirAssistenteDoRepositorio(cliente.id, repositorio.id),
        botaoDeAssistente,
      ),
  );

  const situacao = situacaoDoMcp(repositorio);
  const botaoDeMcp = criarBotaoDeIcone(
    situacao.classe ? `btn tiny ${situacao.classe}` : 'btn tiny',
    ICONES.plugue,
    situacao.rotulo,
    () => abrirModalDeMcp(alvoDoMcpDoRepositorio(cliente, repositorio)),
  );

  return [botaoDeArquivos, botaoDeShell, botaoDeIde, botaoDeAssistente, botaoDeMcp];
}

/* No automático o assistente só se decide no clique: o primeiro instalado na máquina. */
function nomeDoAssistenteConfigurado() {
  return estado.assistenteDoRepositorio === 'auto'
    ? 'assistente de IA'
    : (NOMES_DOS_ASSISTENTES_DE_IA[estado.assistenteDoRepositorio] ?? 'assistente de IA');
}

/* --------------------------- situação do Git ------------------------------ */

/** Bolinha colorida. A cor nunca aparece sozinha: sempre acompanha um texto. */
function criarPontoDeSituacao(severidade) {
  const ponto = criarElemento('span', `ponto-situacao ${severidade}`);
  ponto.setAttribute('aria-hidden', 'true');
  return ponto;
}

/**
 * Texto do selo: a pendência mais grave, com a contagem das demais. Mostrar as
 * seis de uma vez tornaria a lista ilegível — o resto abre no clique.
 */
function resumirSituacao(situacao) {
  const [primeira, ...demais] = situacao.pendencias;

  if (!primeira) {
    return 'Sem pendências: tudo commitado e enviado';
  }

  return demais.length === 0 ? primeira.mensagem : `${primeira.mensagem}  +${demais.length}`;
}

function descreverSituacao(situacao) {
  const hora = new Date(situacao.verificadoEm).toLocaleTimeString('pt-BR');
  const provedor =
    situacao.provedor && situacao.provedor !== 'desconhecido' ? ` • ${situacao.provedor}` : '';
  return `${ROTULOS_DE_SEVERIDADE[situacao.severidade]}${provedor} • verificado às ${hora}`;
}

function alternarPendencias(idDoRepositorio) {
  if (estado.pendenciasExpandidas.has(idDoRepositorio)) {
    estado.pendenciasExpandidas.delete(idDoRepositorio);
  } else {
    estado.pendenciasExpandidas.add(idDoRepositorio);
  }

  renderizarDetalhe();
}

function criarConteudoDoSelo(situacao) {
  const partes = [criarPontoDeSituacao(situacao.severidade)];

  if (situacao.branchAtual) {
    const branch = criarElemento('span', 'selo-branch');
    branch.append(criarIcone(ICONES.ramo), criarElemento('span', null, situacao.branchAtual));
    partes.push(branch);
  }

  partes.push(criarElemento('span', 'situacao-resumo', resumirSituacao(situacao)));

  return partes;
}

/** Sem pendência não há o que abrir: aí o selo é texto, não botão. */
function criarSeloDeSituacao(repositorio, situacao) {
  if (situacao.pendencias.length === 0) {
    const selo = criarElemento('div', `selo-situacao ${situacao.severidade}`);
    selo.title = descreverSituacao(situacao);
    selo.append(...criarConteudoDoSelo(situacao));
    return selo;
  }

  const selo = criarBotao(`selo-situacao ${situacao.severidade}`, undefined, () =>
    alternarPendencias(repositorio.id),
  );
  selo.title = descreverSituacao(situacao);
  selo.setAttribute('aria-expanded', String(estado.pendenciasExpandidas.has(repositorio.id)));
  selo.append(...criarConteudoDoSelo(situacao));
  return selo;
}

function criarListaDePendencias(situacao) {
  const lista = criarElemento('ul', 'lista-pendencias');

  for (const pendencia of situacao.pendencias) {
    const item = criarElemento('li', 'pendencia');
    item.append(
      criarPontoDeSituacao(pendencia.severidade),
      criarElemento('span', 'pendencia-mensagem', pendencia.mensagem),
    );

    if (pendencia.comandoSugerido) {
      const comando = criarElemento('div', 'pendencia-comando');
      comando.append(
        criarElemento('code', null, pendencia.comandoSugerido),
        criarBotaoDeIcone('btn tiny ghost', ICONES.copiar, 'Copiar comando', () =>
          copiarParaAreaDeTransferencia(pendencia.comandoSugerido, 'Comando copiado.'),
        ),
      );
      item.append(comando);
    }

    lista.append(item);
  }

  return lista;
}

/**
 * Repositório sem pasta local não tem o que verificar, pasta sem Git (situação
 * `null`) não tem selo, e enquanto a rota de situação não responde ainda não há
 * nada a dizer — em todos os casos, nada é desenhado em vez de um selo cinza que
 * assustaria à toa. Com o Git oculto em Acessos, também não.
 */
function criarBlocoDeSituacaoGit(repositorio) {
  const situacao = estado.situacoesGit[repositorio.id];
  if (!situacao || !funcionalidadeVisivel(FUNCIONALIDADE_GIT)) {
    return null;
  }

  const bloco = criarElemento('div', 'situacao-git');
  bloco.append(criarSeloDeSituacao(repositorio, situacao));

  if (estado.pendenciasExpandidas.has(repositorio.id) && situacao.pendencias.length > 0) {
    bloco.append(criarListaDePendencias(situacao));
  }

  return bloco;
}

/** Pior severidade entre os repositórios do cliente, para a lista lateral. */
function severidadeDoCliente(cliente) {
  const severidades = cliente.repositorios
    .map((repositorio) => estado.situacoesGit[repositorio.id]?.severidade)
    .filter((severidade) => severidade !== undefined);

  if (severidades.length === 0) {
    return null;
  }

  return severidades.reduce((pior, atual) =>
    ORDEM_DE_SEVERIDADE[atual] < ORDEM_DE_SEVERIDADE[pior] ? atual : pior,
  );
}

/**
 * Pior severidade entre os repositórios de todos os clientes, para o indicador
 * do cabeçalho. Ignora de propósito o filtro de situação da lista lateral: o
 * indicador vale pelo cadastro inteiro. Repositório ainda não verificado e
 * cliente sem repositório ficam de fora — só entram cores que o Git reportou.
 */
function severidadeGlobalDoGit() {
  const severidades = estado.clientes
    .flatMap((cliente) => cliente.repositorios)
    .map((repositorio) => estado.situacoesGit[repositorio.id]?.severidade)
    .filter((severidade) => SEVERIDADES_DO_INDICADOR_GLOBAL.includes(severidade));

  if (severidades.length === 0) {
    return null;
  }

  return severidades.reduce((pior, atual) =>
    ORDEM_DE_SEVERIDADE[atual] < ORDEM_DE_SEVERIDADE[pior] ? atual : pior,
  );
}

/** Bolinha do cabeçalho: pisca em vermelho ou amarelo e fica acesa em verde. */
function renderizarIndicadorGitGlobal() {
  const severidade = funcionalidadeVisivel(FUNCIONALIDADE_GIT) ? severidadeGlobalDoGit() : null;
  const indicador = elementos.indicadorGitGlobal;

  indicador.hidden = severidade === null;

  if (severidade === null) {
    indicador.className = 'indicador-git-global';
    indicador.removeAttribute('title');
    indicador.removeAttribute('aria-label');
    return;
  }

  indicador.className = `indicador-git-global ${severidade}`;
  indicador.title = ROTULOS_DO_INDICADOR_GLOBAL[severidade];
  indicador.setAttribute('aria-label', ROTULOS_DO_INDICADOR_GLOBAL[severidade]);
}

/* ----------------------------- Web Connection ----------------------------- */

const INTERVALO_DA_VERIFICACAO_DO_WEB_CONNECTION_MS = 30_000;
/* O Java do Web Connection leva alguns segundos para abrir as portas depois de iniciado. */
const INTERVALO_DA_ESPERA_DO_WEB_CONNECTION_MS = 2_000;
const ESPERA_MAXIMA_DO_WEB_CONNECTION_MS = 60_000;
/* Central de Downloads da Sankhya. A página direta do Web Connection exige login. */
const URL_DE_DOWNLOAD_DO_WEB_CONNECTION = 'https://downloads.sankhya.com.br/';

let iniciandoWebConnection = false;
let webConnectionLigado = false;

function esperar(milissegundos) {
  return new Promise((resolver) => setTimeout(resolver, milissegundos));
}

/**
 * Letra W do topo. A cor sozinha não informa quem não distingue verde de cinza: o texto do
 * `title`/`aria-label` diz o estado. `situacao` nula é "não deu para verificar".
 */
function renderizarIndicadorWebConnection(situacao) {
  const indicador = elementos.indicadorWebConnection;
  let estadoDoSelo = 'desligado';
  let rotulo = 'Web Connection parado. Clique para iniciar.';

  if (iniciandoWebConnection) {
    estadoDoSelo = 'iniciando';
    rotulo = 'Iniciando o Web Connection…';
  } else if (situacao === null) {
    estadoDoSelo = 'desconhecido';
    rotulo = 'Não foi possível verificar o Web Connection. Clique para tentar iniciar.';
  } else if (situacao.ligado) {
    estadoDoSelo = 'ligado';
    rotulo = `Web Connection operacional — versão ${situacao.versao}, em execução há ${situacao.tempoLigado}.`;
  }

  // Sem `disabled`: o `.btn:disabled` apagaria a cor, que é a informação do botão.
  webConnectionLigado = estadoDoSelo === 'ligado';
  indicador.className = `btn ghost botao-icone indicador-web-connection ${estadoDoSelo}`;
  indicador.title = rotulo;
  indicador.setAttribute('aria-label', rotulo);
}

async function verificarWebConnection() {
  let situacao = null;
  try {
    situacao = await api.situacaoDoWebConnection();
  } catch {
    // Sem resposta do backend, o selo mostra "não verificado" em vez do último estado.
  }
  renderizarIndicadorWebConnection(situacao);
  return situacao;
}

/** `target="_blank"`: o shell manda o endereço de fora do cadastro ao navegador padrão. */
function criarLinkDeDownloadDoWebConnection() {
  const link = criarElemento('a', null, 'Baixar na Central de Downloads da Sankhya');
  link.href = URL_DE_DOWNLOAD_DO_WEB_CONNECTION;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.title = 'No site, menu Navegadores › Web Connection';
  return link;
}

/** Sem executável conhecido, abre o seletor uma vez. `false` se a pessoa cancelou. */
async function pedirInicioDoWebConnection() {
  try {
    await api.iniciarWebConnection();
    return true;
  } catch (erro) {
    if (!erro.caminhoPendente) throw erro;
    exibirAviso(erro.message, 'sucesso', criarLinkDeDownloadDoWebConnection());
    const escolhido = await api.localizarWebConnection();
    if (!escolhido) {
      // De novo: o primeiro aviso pode ter sumido atrás do seletor, que cobre a tela.
      exibirAviso(
        'Web Connection não encontrado. Se ele não está instalado:',
        'erro',
        criarLinkDeDownloadDoWebConnection(),
      );
      return false;
    }
    await api.iniciarWebConnection();
    return true;
  }
}

async function aguardarWebConnectionLigar() {
  const limite = Date.now() + ESPERA_MAXIMA_DO_WEB_CONNECTION_MS;
  while (Date.now() < limite) {
    await esperar(INTERVALO_DA_ESPERA_DO_WEB_CONNECTION_MS);
    const situacao = await api.situacaoDoWebConnection().catch(() => null);
    if (situacao?.ligado) return true;
  }
  return false;
}

async function iniciarWebConnection() {
  if (webConnectionLigado || iniciandoWebConnection) return;
  iniciandoWebConnection = true;
  renderizarIndicadorWebConnection(null);
  try {
    const pedido = await pedirInicioDoWebConnection();
    if (pedido && !(await aguardarWebConnectionLigar())) {
      exibirAviso('O Web Connection foi aberto, mas não respondeu em 1 minuto.', 'erro');
    }
  } catch (erro) {
    exibirAviso(`Não foi possível iniciar o Web Connection: ${erro.message}`, 'erro');
  } finally {
    iniciandoWebConnection = false;
    await verificarWebConnection();
  }
}

/** Verifica ao abrir e a cada 30 s, só com a janela visível. Fica à vista para todo perfil. */
function iniciarIndicadorWebConnection() {
  void verificarWebConnection();
  setInterval(() => {
    if (document.visibilityState === 'visible' && !iniciandoWebConnection) {
      void verificarWebConnection();
    }
  }, INTERVALO_DA_VERIFICACAO_DO_WEB_CONNECTION_MS);
}

function criarLinhaDeRepositorio(cliente, repositorio) {
  const informacoes = criarElemento('div', 'recurso-info');
  informacoes.append(criarElemento('p', 'recurso-nome', nomeDeExibicaoDoRepositorio(repositorio)));

  if (repositorio.url) {
    informacoes.append(criarLinhaDeUrl(repositorio.url, 'secundaria'));
  }

  if (repositorio.caminhoLocal) {
    informacoes.append(criarElemento('p', 'recurso-caminho', repositorio.caminhoLocal));
  }

  const situacao = criarBlocoDeSituacaoGit(repositorio);
  if (situacao) {
    informacoes.append(situacao);
  }

  const acoes = criarAcoesDeRecurso({
    rotuloDeEdicao: 'Editar diretório',
    aoEditar: () => abrirModalDeEdicaoDeRepositorio(cliente, repositorio),
    rotuloDeExclusao: 'Excluir diretório',
    aoExcluir: () => pedirExclusaoDeRepositorio(cliente, repositorio),
    extras: repositorio.caminhoLocal ? criarAcoesDeUsoDoRepositorio(cliente, repositorio) : [],
  });

  const linha = criarElemento('div', 'linha-recurso');
  linha.append(informacoes, acoes);
  return linha;
}

/**
 * Bloco de "Bases" ou "Diretórios": cabeçalho, botão de adicionar e as linhas.
 * `titulo` nulo omite o `h3`: usado quando o título repetiria o rótulo da aba
 * ativa (Projetos, Bases), redundante logo abaixo dela.
 */
function criarSecaoDeRecursos({ titulo, rotuloDoBotao, aoAdicionar, linhas, mensagemVazia }) {
  const cabecalho = criarElemento('div', 'secao-cabecalho');
  if (titulo) {
    cabecalho.append(criarElemento('h3', null, titulo));
  }
  cabecalho.append(criarBotaoDeIcone('btn tiny primario', ICONES.mais, rotuloDoBotao, aoAdicionar));

  const secao = criarElemento('div', 'secao-recursos');
  secao.append(cabecalho);

  if (linhas.length === 0) {
    secao.append(criarElemento('p', 'secao-vazia', mensagemVazia));
    return secao;
  }

  const lista = criarElemento('div', 'lista-recursos');
  lista.append(...linhas);
  secao.append(lista);

  return secao;
}

/** Produção, teste e outro; dentro do mesmo tipo mantém a ordem de cadastro. */
function basesOrdenadasPorTipo(bases) {
  const posicaoDoTipo = (tipo) => {
    const posicao = ORDEM_DOS_TIPOS_DE_BASE.indexOf(tipo);
    return posicao === -1 ? ORDEM_DOS_TIPOS_DE_BASE.length : posicao;
  };

  return [...bases].sort((uma, outra) => posicaoDoTipo(uma.tipo) - posicaoDoTipo(outra.tipo));
}

function criarSecaoDeBases(cliente) {
  return criarSecaoDeRecursos({
    titulo: null,
    rotuloDoBotao: 'Adicionar base',
    aoAdicionar: () => abrirModalDeCadastroDeBase(cliente),
    linhas: basesOrdenadasPorTipo(cliente.bases).map((base) => criarLinhaDeBase(cliente, base)),
    mensagemVazia: 'Nenhuma base cadastrada para este cliente.',
  });
}

function criarSecaoDeRepositorios(cliente) {
  return criarSecaoDeRecursos({
    titulo: 'Diretórios',
    rotuloDoBotao: 'Adicionar diretório',
    aoAdicionar: () => abrirModalDeCadastroDeRepositorio(cliente),
    linhas: cliente.repositorios.map((repositorio) =>
      criarLinhaDeRepositorio(cliente, repositorio),
    ),
    mensagemVazia: 'Nenhum diretório cadastrado para este cliente.',
  });
}

/** Nome do link como hiperlink, quando a URL é navegável; texto simples caso contrário. */
function criarNomeDeLink(link) {
  if (!ehEnderecoNavegavel(link.url)) {
    return criarElemento('p', 'recurso-nome', link.nome);
  }

  const nome = criarElemento('a', 'recurso-nome', link.nome);
  nome.href = link.url;
  nome.target = '_blank';
  nome.rel = 'noopener noreferrer';
  return nome;
}

function criarBotaoDeCopiarLink(link) {
  return criarBotaoDeIcone('btn tiny ghost', ICONES.copiar, 'Copiar link', () =>
    copiarParaAreaDeTransferencia(link.url, 'Link copiado.'),
  );
}

function criarLinhaDeLink(cliente, link) {
  const informacoes = criarElemento('div', 'recurso-info');
  informacoes.append(criarNomeDeLink(link));

  const acoes = criarAcoesDeRecurso({
    antesDeEditar: [criarBotaoDeCopiarLink(link)],
    rotuloDeEdicao: 'Editar link',
    aoEditar: () => abrirModalDeEdicaoDeLink(cliente, link),
    rotuloDeExclusao: 'Excluir link',
    aoExcluir: () => pedirExclusaoDeLink(cliente, link),
  });

  const linha = criarElemento('div', 'linha-recurso');
  linha.append(informacoes, acoes);
  return linha;
}

function criarSecaoDeLinks(cliente) {
  return criarSecaoDeRecursos({
    titulo: 'Links gerais',
    rotuloDoBotao: 'Adicionar link',
    aoAdicionar: () => abrirModalDeCadastroDeLink(cliente),
    linhas: cliente.links.map((link) => criarLinhaDeLink(cliente, link)),
    mensagemVazia: 'Nenhum link cadastrado para este cliente.',
  });
}

/* -------------------------------- projetos --------------------------------- */

function criarLinhaDeLinkDeProjeto(cliente, projeto, link) {
  const informacoes = criarElemento('div', 'recurso-info');
  informacoes.append(criarNomeDeLink(link));

  const acoes = criarAcoesDeRecurso({
    antesDeEditar: [criarBotaoDeCopiarLink(link)],
    rotuloDeEdicao: 'Editar link',
    aoEditar: () => abrirModalDeEdicaoDeLinkDeProjeto(cliente, projeto, link),
    rotuloDeExclusao: 'Excluir link',
    aoExcluir: () => pedirExclusaoDeLinkDeProjeto(cliente, projeto, link),
  });

  const linha = criarElemento('div', 'linha-recurso');
  linha.append(informacoes, acoes);
  return linha;
}

function criarSecaoDeLinksDoProjeto(cliente, projeto) {
  return criarSecaoDeRecursos({
    titulo: 'Links do projeto',
    rotuloDoBotao: 'Adicionar link',
    aoAdicionar: () => abrirModalDeCadastroDeLinkDeProjeto(cliente, projeto),
    linhas: projeto.links.map((link) => criarLinhaDeLinkDeProjeto(cliente, projeto, link)),
    mensagemVazia: 'Nenhum link cadastrado para este projeto.',
  });
}

/** O rascunho tem precedência sobre o gravado, igual `anotacoesEmExibicao`. */
function anotacoesDoProjetoEmExibicao(projeto) {
  const rascunho = estado.anotacoesDoProjetoEmEdicao;
  return rascunho?.idDoProjeto === projeto.id ? rascunho.texto : (projeto.anotacoes ?? '');
}

function criarCampoDeAnotacoesDoProjeto(cliente, projeto) {
  const campo = criarElemento('textarea', 'campo-anotacoes');
  campo.rows = LINHAS_DO_CAMPO_DE_ANOTACOES;
  campo.maxLength = TAMANHO_MAXIMO_DAS_ANOTACOES;
  campo.placeholder = 'Anotações deste projeto.';
  campo.value = anotacoesDoProjetoEmExibicao(projeto);

  campo.addEventListener('input', () => {
    estado.anotacoesDoProjetoEmEdicao = {
      idDoCliente: cliente.id,
      idDoProjeto: projeto.id,
      texto: campo.value,
    };
  });
  campo.addEventListener('blur', () => salvarAnotacoesDoProjeto(cliente.id, projeto.id));

  return campo;
}

function alternarInformacoesDoProjeto(idDoProjeto) {
  if (estado.projetosComInformacoesVisiveis.has(idDoProjeto)) {
    estado.projetosComInformacoesVisiveis.delete(idDoProjeto);
  } else {
    estado.projetosComInformacoesVisiveis.add(idDoProjeto);
  }

  renderizarDetalhe();
}

function criarCardDeProjeto(cliente, projeto) {
  const visivel = estado.projetosComInformacoesVisiveis.has(projeto.id);

  const botaoAlternar = criarBotaoDeIcone(
    'btn tiny ghost botao-alternar-projeto',
    ICONES.chevronBaixo,
    visivel ? 'Ocultar informações do projeto' : 'Exibir informações do projeto',
    () => alternarInformacoesDoProjeto(projeto.id),
  );
  botaoAlternar.setAttribute('aria-expanded', String(visivel));

  const cabecalho = criarElemento('div', 'card-projeto-cabecalho');
  cabecalho.append(botaoAlternar, criarElemento('h3', 'card-projeto-titulo', projeto.nome));
  cabecalho.append(
    criarAcoesDeRecurso({
      rotuloDeEdicao: 'Editar projeto',
      aoEditar: () => abrirModalDeEdicaoDeProjeto(cliente, projeto),
      rotuloDeExclusao: 'Excluir projeto',
      aoExcluir: () => pedirExclusaoDeProjeto(cliente, projeto),
    }),
  );

  const corpo = criarElemento('div', 'card-projeto-corpo');
  corpo.hidden = !visivel;
  corpo.append(
    criarCampoDeAnotacoesDoProjeto(cliente, projeto),
    criarSecaoDeLinksDoProjeto(cliente, projeto),
    kanban.criarSecaoDoProjeto(cliente, projeto),
  );

  const card = criarElemento('div', 'card card-projeto');
  card.append(cabecalho, corpo);
  return card;
}

function criarSecaoDeProjetos(cliente) {
  return criarSecaoDeRecursos({
    titulo: null,
    rotuloDoBotao: 'Adicionar projeto',
    aoAdicionar: () => abrirModalDeCadastroDeProjeto(cliente),
    linhas: cliente.projetos.map((projeto) => criarCardDeProjeto(cliente, projeto)),
    mensagemVazia: 'Nenhum projeto cadastrado para este cliente.',
  });
}

/** O rascunho tem precedência sobre o gravado: é o que o usuário acabou de digitar. */
function anotacoesEmExibicao(cliente) {
  const rascunho = estado.anotacoesEmEdicao;
  return rascunho?.idDoCliente === cliente.id ? rascunho.texto : (cliente.anotacoes ?? '');
}

/**
 * Bloco de anotações livres do cliente.
 *
 * Não tem botão de salvar: a gravação acontece ao sair do campo. Enquanto isso
 * o texto digitado fica no estado, e é de lá que o campo é preenchido a cada
 * redesenho do detalhe.
 */
/* ---- calendário mensal: só leitura, sem geração de OS nem envio de e-mail ---- */

const DIAS_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

function mesAtualIso() {
  const agora = new Date();
  return `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}`;
}

function deslocarMes(mes, passo) {
  const [ano, numero] = mes.split('-').map(Number);
  const data = new Date(Date.UTC(ano, numero - 1 + passo, 1));
  return `${data.getUTCFullYear()}-${String(data.getUTCMonth() + 1).padStart(2, '0')}`;
}

function nomeDoMes(mes) {
  const [ano, numero] = mes.split('-').map(Number);
  const data = new Date(Date.UTC(ano, numero - 1, 1));
  const nome = data.toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return nome.charAt(0).toUpperCase() + nome.slice(1);
}

/** Monta a grade de 42 células (6 semanas): cabeçalho de dias da semana + uma célula por dia. */
function criarGradeDoCalendario(grade, criarCelula) {
  const container = criarElemento('div', 'calendario-sankhya');

  const cabecalhoSemana = criarElemento('div', 'calendario-cabecalho-semana');
  for (const rotulo of DIAS_SEMANA) {
    cabecalhoSemana.append(criarElemento('span', null, rotulo));
  }
  container.append(cabecalhoSemana);

  const dias = criarElemento('div', 'calendario-dias');
  for (const dia of grade) {
    dias.append(criarCelula(dia));
  }
  container.append(dias);

  return container;
}

/**
 * Vínculo do cliente com a Agenda de Recursos do ERP (`codparc`) e a agenda
 * mensal — igual à aba Agenda do topo, só que recortada pra este cliente. A
 * situação de cada evento no Experience (sem tarefa/tarefa aberta/OS
 * lançada) sai sozinha do `codparc`, sem campo nenhum pra preencher à mão.
 */
/**
 * Aba Agenda do cadastro do cliente: eventos recortados pelo(s) `codparc` vinculado(s) —
 * o vínculo em si é editado no cadastro/edição do cliente (modal), não aqui.
 */
function criarSecaoDeAgenda(cliente) {
  const widgetDeAgendaDoCliente = criarWidgetDeAgenda({
    buscarEventos: (de, ate) =>
      api.eventosDoClienteNaAgenda(cliente.id, de, ate).then((resposta) => resposta.eventos),
    aoMudarMes: async () => {
      await widgetDeAgendaDoCliente.carregar();
      void refrescarAgendaDoClienteEmSegundoPlano(widgetDeAgendaDoCliente);
    },
  });

  const secao = criarElemento('div', 'secao-recursos');
  secao.append(widgetDeAgendaDoCliente.elemento);
  // Mostra o snapshot local na hora e, em segundo plano, consulta o mês para preencher o
  // que ainda não foi baixado — a mesma consulta da aba Agenda do topo, que traz a agenda
  // inteira do usuário e da qual este cadastro só exibe a fatia do parceiro vinculado.
  void widgetDeAgendaDoCliente
    .carregar()
    .then(() => refrescarAgendaDoClienteEmSegundoPlano(widgetDeAgendaDoCliente));
  return secao;
}

/** Consulta o mês do widget em segundo plano e recarrega; erro não apaga o cache exibido. */
async function refrescarAgendaDoClienteEmSegundoPlano(widget) {
  const { de, ate } = limitesDoMesCliente(widget.mes);
  try {
    await comCarregamentoNaArea(widget.elemento, async () => {
      await api.consultarAgenda(de, ate);
      await widget.carregar();
    });
  } catch (erro) {
    exibirErroComConfiguracao(widget.elementoErro, erro);
  }
}

/**
 * Aba OS do cadastro do cliente: mesmas OS "minhas" da aba OS do topo, recortadas pelo
 * backend comparando o nome da empresa (Experience) com o nome deste cliente — sem nada
 * pra configurar aqui, só a sessão do Experience capturada em Sankhya ID.
 */
function criarSecaoDeOs(cliente) {
  const widgetDeOsDoCliente = criarWidgetDeOs({
    buscarOs: (de, ate) =>
      api.consultarOsDoCliente(cliente.id, de, ate).then((resposta) => resposta.itens),
  });

  const secao = criarElemento('div', 'secao-recursos');
  secao.append(widgetDeOsDoCliente.elemento);
  void widgetDeOsDoCliente.carregar();
  return secao;
}

function criarSecaoDeAnotacoes(cliente) {
  const cabecalho = criarElemento('div', 'secao-cabecalho');
  cabecalho.append(criarElemento('h3', null, 'Anotações gerais'));

  const campo = criarElemento('textarea', 'campo-anotacoes');
  campo.id = ID_DO_CAMPO_DE_ANOTACOES;
  campo.rows = LINHAS_DO_CAMPO_DE_ANOTACOES;
  campo.maxLength = TAMANHO_MAXIMO_DAS_ANOTACOES;
  campo.placeholder = 'Anotações avulsas sobre o cliente: contatos, particularidades, combinados.';
  campo.value = anotacoesEmExibicao(cliente);

  campo.addEventListener('input', () => {
    estado.anotacoesEmEdicao = { idDoCliente: cliente.id, texto: campo.value };
  });
  campo.addEventListener('blur', () => salvarAnotacoes(cliente.id));

  const secao = criarElemento('div', 'secao-recursos');
  secao.append(cabecalho, campo);
  return secao;
}

/** Grava o rascunho pendente do cliente, se houver e se ele mudou algo. */
async function salvarAnotacoes(idDoCliente) {
  const rascunho = estado.anotacoesEmEdicao;
  if (!rascunho || rascunho.idDoCliente !== idDoCliente) {
    return;
  }

  const cliente = estado.clientes.find((candidato) => candidato.id === idDoCliente);
  const texto = rascunho.texto.trim();
  estado.anotacoesEmEdicao = null;

  if (!cliente || texto === cliente.anotacoes) {
    return;
  }

  try {
    const atualizado = await api.salvarAnotacoes(idDoCliente, texto);
    /*
     * Só os campos que a rota altera: a resposta não traz a situação do MCP dos
     * repositórios, que vem da leitura do disco feita em `GET /api/clientes`.
     */
    cliente.anotacoes = atualizado.anotacoes;
    cliente.atualizadoEm = atualizado.atualizadoEm;
    exibirAviso('Anotações salvas.');
  } catch (erro) {
    // O rascunho volta para o estado: o texto digitado não pode se perder num erro de rede.
    estado.anotacoesEmEdicao = { idDoCliente, texto };
    exibirAviso(`Não foi possível salvar as anotações: ${erro.message}`, 'erro');
  }
}

/** Grava o rascunho pendente das anotações do projeto, igual `salvarAnotacoes`. */
async function salvarAnotacoesDoProjeto(idDoCliente, idDoProjeto) {
  const rascunho = estado.anotacoesDoProjetoEmEdicao;
  if (!rascunho || rascunho.idDoCliente !== idDoCliente || rascunho.idDoProjeto !== idDoProjeto) {
    return;
  }

  const cliente = estado.clientes.find((candidato) => candidato.id === idDoCliente);
  const projeto = cliente?.projetos.find((candidato) => candidato.id === idDoProjeto);
  const texto = rascunho.texto.trim();
  estado.anotacoesDoProjetoEmEdicao = null;

  if (!projeto || texto === projeto.anotacoes) {
    return;
  }

  try {
    const atualizado = await api.salvarAnotacoesDoProjeto(idDoCliente, idDoProjeto, texto);
    projeto.anotacoes = atualizado.anotacoes;
    projeto.atualizadoEm = atualizado.atualizadoEm;
    exibirAviso('Anotações do projeto salvas.');
  } catch (erro) {
    estado.anotacoesDoProjetoEmEdicao = { idDoCliente, idDoProjeto, texto };
    exibirAviso(`Não foi possível salvar as anotações do projeto: ${erro.message}`, 'erro');
  }
}

/* ------------------------- recursos locais (visão "Local") ---------------- */

const ROTULOS_DE_ACAO_DE_SERVICO_EM_ANDAMENTO = {
  Iniciar: 'Iniciando…',
  Parar: 'Parando…',
  Reiniciar: 'Reiniciando…',
};
const INTERVALO_DA_ESPERA_DO_SERVICO_LOCAL_MS = 5_000;
/* O container ou o serviço do WildFly leva de segundos a poucos minutos para subir. */
const ESPERA_MAXIMA_DO_SERVICO_LOCAL_MS = 10 * 60_000;

/**
 * Reconsulta até `chegou(situacao)`, até a espera máxima ou até `cancelada()` (um Parar
 * clicado durante Iniciar). Devolve a última situação lida, ou `null` se não chegou.
 */
async function aguardarServicoLocal({ consultar, chegou, cancelada }) {
  const limite = Date.now() + ESPERA_MAXIMA_DO_SERVICO_LOCAL_MS;
  while (Date.now() < limite && !cancelada()) {
    await esperar(INTERVALO_DA_ESPERA_DO_SERVICO_LOCAL_MS);
    if (cancelada()) return null;
    const situacao = await consultar();
    if (situacao && !situacao.erroDeVerificacao && chegou(situacao)) return situacao;
  }
  return null;
}

function mensagemDoFimDaAcaoDeServico({ rotulo, nome, situacao, severidadeDe }) {
  if (rotulo === 'Parar') return `${nome} parou.`;
  return severidadeDe(situacao) === 'ok'
    ? `${nome} está operacional.`
    : `${nome} está em execução, mas ainda não responde.`;
}

/**
 * Iniciar, Parar ou Reiniciar uma base ou um banco local. A ação fica em
 * `estado.acoesEmAndamento[chave]`, que o render lê: o tique redesenha a linha sem
 * reabilitar os botões nem trocar o selo "Iniciando…" por "Parado". Depois do comando,
 * reconsulta até o processo subir (ou parar) — daí em diante o selo mostra o estado real,
 * inclusive "Não responde" —, como o W do Web Connection. Parar fica livre durante
 * Iniciar e Reiniciar e, clicado, toma o lugar da espera.
 */
async function executarAcaoDeServicoLocal({
  chave,
  rotulo,
  nome,
  comando,
  consultar,
  rodando,
  severidadeDe,
}) {
  const anterior = estado.acoesEmAndamento[chave];
  if (anterior && !(rotulo === 'Parar' && anterior.rotulo !== 'Parar')) return;
  const registro = { rotulo, andamento: ROTULOS_DE_ACAO_DE_SERVICO_EM_ANDAMENTO[rotulo] };
  estado.acoesEmAndamento[chave] = registro;
  const cancelada = () => estado.acoesEmAndamento[chave] !== registro;
  renderizarLocal();
  try {
    await comando();
    const situacao = await aguardarServicoLocal({
      consultar,
      cancelada,
      chegou: (atual) => (rotulo === 'Parar' ? !rodando(atual) : rodando(atual)),
    });
    if (cancelada()) return;
    if (situacao) {
      exibirAviso(mensagemDoFimDaAcaoDeServico({ rotulo, nome, situacao, severidadeDe }));
    } else {
      exibirAviso(`${nome} não respondeu em 10 minutos. Veja o log.`, 'erro');
    }
  } catch (erro) {
    if (!cancelada()) exibirAviso(erro.message, 'erro', criarLinkDaConfiguracaoDoErro(erro));
  } finally {
    if (!cancelada()) {
      delete estado.acoesEmAndamento[chave];
      await consultar();
    }
  }
}

/**
 * Bloqueia o botão sem `disabled`: o `disabled` tira o foco de quem está nele (o tique
 * redesenha a linha a cada verificação). `aria-disabled` mantém o foco e avisa o leitor
 * de tela; o clique é barrado no próprio botão.
 */
function bloquearBotao(botao, motivo) {
  botao.setAttribute('aria-disabled', 'true');
  botao.title = motivo;
}

function botaoBloqueado(botao) {
  return botao.getAttribute('aria-disabled') === 'true';
}

/** Botão Iniciar/Parar/Reiniciar de um serviço local: ocupado enquanto a ação dura. */
function criarBotaoDeAcaoDeServicoLocal(tracado, rotulo, emAndamento, iniciarAcao) {
  const botao = criarBotaoDeIcone('btn tiny', tracado, rotulo, () => {
    if (!botaoBloqueado(botao)) void iniciarAcao();
  });
  if (!emAndamento) return botao;
  if (emAndamento.rotulo === rotulo) {
    botao.setAttribute('aria-busy', 'true');
    bloquearBotao(botao, emAndamento.andamento);
  } else if (rotulo === 'Parar') {
    botao.title = `Parar — cancela a espera: ${emAndamento.andamento.toLowerCase()}`;
  } else {
    bloquearBotao(botao, `${rotulo} — aguarde: ${emAndamento.andamento.toLowerCase()}`);
  }
  return botao;
}

/**
 * Bloqueia pelo estado conhecido, com o motivo no `title`. Sem verificação que tenha dado
 * certo (`verificadoEm`) ou com uma ação em curso, nada é bloqueado por estado: o motivo
 * seria um palpite.
 */
function bloquearPeloEstado(botao, { situacao, emAndamento, bloquear, motivo }) {
  if (!situacao?.verificadoEm || emAndamento || !bloquear) return;
  bloquearBotao(botao, motivo);
}

function criarBotaoDeAcaoDeBaseLocal(base, tracado, rotulo, comando) {
  const chave = `base-local:${base.id}`;
  return criarBotaoDeAcaoDeServicoLocal(tracado, rotulo, estado.acoesEmAndamento[chave], () =>
    executarAcaoDeServicoLocal({
      chave,
      rotulo,
      nome: `A base ${base.nome}`,
      comando,
      rodando: (atual) => atual.servicoRodando,
      severidadeDe: severidadeDaAmostraDaBase,
      consultar: async () => {
        await carregarSituacaoDaBaseLocal(base.id);
        return estado.situacoesDeBasesLocais[base.id];
      },
    }),
  );
}

/**
 * Recursos de janela (em vez de só `target="_blank"`) para o navegador abrir
 * uma janela própria, sem abas de navegação — mais parecido com um `tail -f`
 * dedicado do que com mais uma aba do HUB SNK.
 */
function abrirJanelaDeLogDaBase(base) {
  const endereco = `/log.html?baseId=${encodeURIComponent(base.id)}&nome=${encodeURIComponent(base.nome)}`;
  window.open(endereco, `log-base-${base.id}`, 'noopener,width=960,height=640');
}

/** Mesmo botão do repositório de cliente, agindo sobre a pasta do WildFly da base. */
function criarBotaoDeMcpDaBaseLocal(base) {
  const situacao = situacaoDoMcp(base);
  return criarBotaoDeIcone(
    situacao.classe ? `btn tiny ${situacao.classe}` : 'btn tiny',
    ICONES.plugue,
    situacao.rotulo,
    () => abrirModalDeMcp(alvoDoMcpDaBaseLocal(base)),
  );
}

function criarAcoesDeBaseLocal(base) {
  const situacao = estado.situacoesDeBasesLocais[base.id];
  const emAndamento = estado.acoesEmAndamento[`base-local:${base.id}`];
  const servicoRodando = Boolean(situacao?.servicoRodando);

  const botaoIniciar = criarBotaoDeAcaoDeBaseLocal(base, ICONES.iniciar, 'Iniciar', () =>
    api.iniciarBaseLocal(base.id),
  );
  bloquearPeloEstado(botaoIniciar, {
    situacao,
    emAndamento,
    bloquear: servicoRodando,
    motivo: 'O serviço da base já está em execução.',
  });

  const botaoParar = criarBotaoDeAcaoDeBaseLocal(base, ICONES.parar, 'Parar', () =>
    api.pararBaseLocal(base.id),
  );
  bloquearPeloEstado(botaoParar, {
    situacao,
    emAndamento,
    bloquear: !servicoRodando,
    motivo: 'O serviço da base já está parado.',
  });

  return [
    botaoIniciar,
    criarBotaoDeAcaoDeBaseLocal(base, ICONES.recarregar, 'Reiniciar', () =>
      api.reiniciarBaseLocal(base.id),
    ),
    botaoParar,
    criarBotaoDeIcone('btn tiny', ICONES.log, 'Abrir log', () => abrirJanelaDeLogDaBase(base)),
    // O MCP mora na pasta do WildFly; o WPM é por onde a base em container instala o Sankhya.
    base.container
      ? criarLinkDeIcone('btn tiny', ICONES.engrenagem, 'Abrir WPM', enderecoDoWpm(base.porta))
      : criarBotaoDeMcpDaBaseLocal(base),
    criarLinkDeIcone(
      'btn tiny',
      ICONES.seta,
      'Abrir SankhyaOm',
      `http://localhost:${base.porta}/mge`,
    ),
  ];
}

function criarBotaoDeAcaoDeBancoLocal(banco, tracado, rotulo, comando) {
  const chave = `banco-local:${banco.id}`;
  return criarBotaoDeAcaoDeServicoLocal(tracado, rotulo, estado.acoesEmAndamento[chave], () =>
    executarAcaoDeServicoLocal({
      chave,
      rotulo,
      nome: `O banco ${banco.container}`,
      comando,
      rodando: (atual) => atual.containerRodando,
      severidadeDe: severidadeDaAmostra,
      consultar: async () => {
        await carregarSituacaoDoBancoLocal(banco.id);
        return estado.situacoesDeBancosLocais[banco.id];
      },
    }),
  );
}

function criarAcoesDeBancoLocal(banco) {
  const situacao = estado.situacoesDeBancosLocais[banco.id];
  const emAndamento = estado.acoesEmAndamento[`banco-local:${banco.id}`];
  const containerRodando = Boolean(situacao?.containerRodando);

  const botaoIniciar = criarBotaoDeAcaoDeBancoLocal(banco, ICONES.iniciar, 'Iniciar', () =>
    api.iniciarBancoLocal(banco.id),
  );
  bloquearPeloEstado(botaoIniciar, {
    situacao,
    emAndamento,
    bloquear: containerRodando,
    motivo: 'O container do banco já está em execução.',
  });

  const botaoParar = criarBotaoDeAcaoDeBancoLocal(banco, ICONES.parar, 'Parar', () =>
    api.pararBancoLocal(banco.id),
  );
  bloquearPeloEstado(botaoParar, {
    situacao,
    emAndamento,
    bloquear: !containerRodando,
    motivo: 'O container do banco já está parado.',
  });

  return [
    botaoIniciar,
    criarBotaoDeAcaoDeBancoLocal(banco, ICONES.recarregar, 'Reiniciar', () =>
      api.reiniciarBancoLocal(banco.id),
    ),
    botaoParar,
  ];
}

/** Severidade (mesma escala do selo) de uma amostra do histórico de situação. */
function severidadeDaAmostra(amostra) {
  if (amostra.bancoAcessivel) return 'ok';
  if (amostra.containerRodando) return 'atencao';
  return 'erro';
}

/* Explicação de cada severidade: `title` do selo e de cada barra do gráfico de uptime. */
const ROTULOS_DE_SEVERIDADE_DO_BANCO = {
  ok: 'Operacional: container ativo e banco aceitando login',
  atencao: 'Não responde: container ativo, mas o banco não aceita login',
  erro: 'Parado: container parado',
};

/* Texto curto do selo, no vocabulário padrão de serviço. */
const TEXTOS_DE_SERVICO_LOCAL = {
  ok: 'Operacional',
  atencao: 'Não responde',
  erro: 'Parado',
};

/** Severidade (mesma escala do selo) de uma amostra do histórico de situação da base local. */
function severidadeDaAmostraDaBase(amostra) {
  if (amostra.paginaInicialOk) return 'ok';
  if (amostra.servicoRodando) return 'atencao';
  return 'erro';
}

const ROTULOS_DE_SEVERIDADE_DA_BASE = {
  ok: 'Operacional: serviço ativo e página inicial respondendo',
  atencao: 'Não responde: serviço ativo, mas a página inicial não responde',
  erro: 'Parado: serviço do WildFly parado',
};

const VALIDADE_SEM_EXECUCAO_AUTOMATICA_MS = 5 * 60_000;

/**
 * Até quando o último estado vale: dois tiques da execução automática (um tique atrasado
 * não acusa nada). Sem execução automática, 5 minutos.
 */
function validadeDaSituacaoMs() {
  const intervalo = estado.intervaloDeExecucaoAutomaticaS;
  return intervalo > 0
    ? 2 * intervalo * MILISSEGUNDOS_POR_SEGUNDO
    : VALIDADE_SEM_EXECUCAO_AUTOMATICA_MS;
}

/** Botão de verificar de novo: ícone no selo normal, "Tentar de novo" quando a verificação falhou. */
function criarBotaoDeVerificarDeNovo(recarregar, verificacaoFalhou) {
  const botao = verificacaoFalhou
    ? criarBotao('btn tiny', 'Tentar de novo', () =>
        comBotaoOcupado(botao, 'Verificando…', recarregar),
      )
    : criarBotaoDeIcone('btn tiny', ICONES.recarregar, 'Atualizar status agora', () =>
        comBotaoOcupado(botao, null, recarregar),
      );
  return botao;
}

function montarSeloDeServico(classe, ponto, texto, explicacao, botao) {
  const selo = criarElemento('div', `selo-situacao ${classe}`.trim());
  selo.title = explicacao;
  selo.append(criarPontoDeSituacao(ponto), criarElemento('span', 'situacao-resumo', texto));
  if (botao) selo.append(botao);
  return selo;
}

/**
 * Selo de um serviço (base local, banco local, base de cliente), sempre ponto + texto:
 * a ação em curso ("Iniciando…"), "Verificando…" até a primeira resposta, "Não foi
 * possível verificar" quando a consulta falhou (o último estado conhecido vai no `title`)
 * e, no resto, o estado com a hora da verificação — passada a validade, "desatualizado
 * desde HH:MM".
 */
function criarSeloDeServico({
  situacao,
  severidadeDe,
  textos,
  explicacoes,
  emAndamento,
  recarregar,
}) {
  if (emAndamento) {
    return montarSeloDeServico(
      'info',
      'verificando',
      emAndamento.andamento,
      `${emAndamento.andamento} Aguardando o serviço responder.`,
    );
  }
  if (!situacao) {
    return montarSeloDeServico(
      '',
      'verificando',
      'Verificando…',
      'Primeira verificação em andamento.',
      criarBotaoDeVerificarDeNovo(recarregar, false),
    );
  }
  if (situacao.erroDeVerificacao) {
    const ultimoEstado = situacao.verificadoEm
      ? ` Último estado: ${explicacoes[severidadeDe(situacao)]}, desatualizado desde ${horaCurta(situacao.verificadoEm)}.`
      : '';
    return montarSeloDeServico(
      '',
      'neutro',
      'Não foi possível verificar',
      `${situacao.erroDeVerificacao}.${ultimoEstado}`,
      criarBotaoDeVerificarDeNovo(recarregar, true),
    );
  }

  const severidade = severidadeDe(situacao);
  const atualidade = atualidadeDaVerificacao(situacao.verificadoEm, validadeDaSituacaoMs());
  const texto = atualidade.aviso
    ? `${textos[severidade]} · ${atualidade.aviso}`
    : textos[severidade];
  return montarSeloDeServico(
    severidade,
    severidade,
    texto,
    `${explicacoes[severidade]}. ${atualidade.title}.`,
    criarBotaoDeVerificarDeNovo(recarregar, false),
  );
}

/**
 * Gráfico de uptime: uma barra por amostra do histórico, mais antiga à
 * esquerda, colorida pela mesma severidade do selo. Sem biblioteca de
 * gráfico — é uma faixa de status, não um plot de eixos.
 */
function criarGraficoDeUptime(historico, severidadeDe, explicacoes) {
  const grafico = criarElemento('div', 'grafico-uptime');

  if (!historico || historico.length === 0) {
    grafico.append(criarElemento('span', 'grafico-uptime-vazio', 'Sem histórico ainda'));
    return grafico;
  }

  for (const amostra of historico) {
    const severidade = severidadeDe(amostra);
    const barra = criarElemento('span', `barra-uptime ${severidade}`);
    const horario = new Date(amostra.em).toLocaleString('pt-BR');
    barra.title = `${horario} — ${explicacoes[severidade]}`;
    grafico.append(barra);
  }

  return grafico;
}

/** Bloco de situação de um serviço: selo (com o botão de verificar de novo) e gráfico de uptime. */
function criarBlocoDeSituacaoDeServico(configuracaoDoSelo) {
  const { situacao, severidadeDe, explicacoes } = configuracaoDoSelo;
  const bloco = criarElemento('div', 'situacao-banco-local');
  bloco.append(
    criarSeloDeServico(configuracaoDoSelo),
    criarGraficoDeUptime(situacao?.historico, severidadeDe, explicacoes),
  );
  return bloco;
}

function criarBlocoDeSituacaoDoBancoLocal(banco) {
  return criarBlocoDeSituacaoDeServico({
    situacao: estado.situacoesDeBancosLocais[banco.id],
    severidadeDe: severidadeDaAmostra,
    textos: TEXTOS_DE_SERVICO_LOCAL,
    explicacoes: ROTULOS_DE_SEVERIDADE_DO_BANCO,
    emAndamento: estado.acoesEmAndamento[`banco-local:${banco.id}`],
    recarregar: () => carregarSituacaoDoBancoLocal(banco.id),
  });
}

function criarBlocoDeSituacaoDaBaseLocal(base) {
  return criarBlocoDeSituacaoDeServico({
    situacao: estado.situacoesDeBasesLocais[base.id],
    severidadeDe: severidadeDaAmostraDaBase,
    textos: TEXTOS_DE_SERVICO_LOCAL,
    explicacoes: ROTULOS_DE_SEVERIDADE_DA_BASE,
    emAndamento: estado.acoesEmAndamento[`base-local:${base.id}`],
    recarregar: () => carregarSituacaoDaBaseLocal(base.id),
  });
}

/**
 * Severidade da situação de uma base de cliente: só a URL cadastrada responde
 * ou não, dentro do tempo limite configurado — sem porta de management
 * separada como na base local, então só há dois níveis.
 */
function severidadeDaAmostraDaBaseDoCliente(amostra) {
  return amostra.urlOk ? 'ok' : 'erro';
}

const TEXTOS_DA_BASE_DO_CLIENTE = {
  ok: 'Operacional',
  erro: 'Não responde',
};

const ROTULOS_DE_SEVERIDADE_DA_BASE_DO_CLIENTE = {
  ok: 'Operacional: a URL cadastrada respondeu',
  erro: 'Não responde: a URL cadastrada não respondeu dentro do tempo limite',
};

function criarBlocoDeSituacaoDaBaseDoCliente(idDoCliente, base) {
  return criarBlocoDeSituacaoDeServico({
    situacao: estado.situacoesDeBasesDeClientes[base.id],
    severidadeDe: severidadeDaAmostraDaBaseDoCliente,
    textos: TEXTOS_DA_BASE_DO_CLIENTE,
    explicacoes: ROTULOS_DE_SEVERIDADE_DA_BASE_DO_CLIENTE,
    recarregar: () => carregarSituacaoDaBaseDoCliente(idDoCliente, base.id),
  });
}

function criarLinhaDeBaseLocal(base) {
  const situacao = estado.situacoesDeBasesLocais[base.id];

  const informacoes = criarElemento('div', 'recurso-info');
  informacoes.append(
    criarElemento('p', 'recurso-nome', base.nome),
    criarElemento(
      'p',
      'recurso-caminho',
      base.container ? `Container: ${base.container}` : base.caminhoWildfly,
    ),
    criarElemento('p', 'recurso-caminho', `Porta: ${base.porta}`),
  );
  if (base.usuario || base.senha) {
    informacoes.append(criarLinhaDeCredencial(base.id, base.usuario, base.senha));
  }
  if (situacao?.versaoDaPlataforma) {
    informacoes.append(
      criarElemento('p', 'recurso-caminho', `Versão: ${situacao.versaoDaPlataforma}`),
    );
  }

  const acoes = criarAcoesDeRecurso({
    rotuloDeEdicao: 'Editar base',
    aoEditar: () => abrirModalDeEdicaoDeBaseLocal(base),
    rotuloDeExclusao: 'Excluir base',
    aoExcluir: () => pedirExclusaoDeBaseLocal(base),
    extras: criarAcoesDeBaseLocal(base),
  });

  const linha = criarElemento('div', 'linha-recurso');
  linha.append(informacoes, criarBlocoDeSituacaoDaBaseLocal(base), acoes);
  return linha;
}

function criarLinhaDeBancoLocal(banco) {
  const informacoes = criarElemento('div', 'recurso-info');
  informacoes.append(
    criarElemento('p', 'recurso-nome', banco.container),
    criarElemento('p', 'recurso-caminho', ROTULOS_DE_SGBD[banco.sgbd] ?? banco.sgbd),
    criarLinhaDeUrl(`${banco.host}:${banco.porta}/${banco.nomeDoServico}`),
    criarLinhaDeCredencial(banco.id, banco.usuario, banco.senha),
  );

  const acoes = criarAcoesDeRecurso({
    rotuloDeEdicao: 'Editar banco',
    aoEditar: () => abrirModalDeEdicaoDeBancoLocal(banco),
    rotuloDeExclusao: 'Excluir banco',
    aoExcluir: () => pedirExclusaoDeBancoLocal(banco),
    extras: criarAcoesDeBancoLocal(banco),
  });

  const linha = criarElemento('div', 'linha-recurso');
  linha.append(informacoes, criarBlocoDeSituacaoDoBancoLocal(banco), acoes);
  return linha;
}

/** Seção de recursos locais com o botão de criar em container ao lado do de cadastrar. */
function comBotaoDeCriarEmContainer(secao) {
  const cabecalho = secao.querySelector('.secao-cabecalho');
  const acoes = criarElemento('div', 'secao-cabecalho-acoes');
  acoes.append(
    cabecalho.lastElementChild,
    criarBotaoDeIcone(
      'btn tiny',
      ICONES.caixa,
      'Criar em container',
      abrirModalDeCriacaoEmContainer,
    ),
  );
  cabecalho.append(acoes);
  return secao;
}

const SELETOR_DE_CONTROLES = 'button, a[href], input, select, textarea, summary';

/**
 * Redesenha `container` devolvendo o foco ao controle na mesma posição. O tique da
 * execução automática recria as linhas: sem isso, quem navega pelo teclado perde o
 * lugar a cada verificação.
 */
function redesenharMantendoFoco(container, redesenhar) {
  const controles = () => [...container.querySelectorAll(SELETOR_DE_CONTROLES)];
  const focado = document.activeElement;
  const posicao = container.contains(focado) ? controles().indexOf(focado) : -1;
  redesenhar();
  // Só quando o foco se perdeu: o próprio redesenho pode já tê-lo devolvido (anotações).
  if (posicao < 0 || container.contains(document.activeElement)) return;
  // O controle da mesma posição, ou o vizinho mais próximo que aceite foco.
  const candidatos = controles();
  const ordem = [...candidatos.slice(posicao), ...candidatos.slice(0, posicao).reverse()];
  ordem.find((controle) => !controle.disabled)?.focus();
}

function renderizarLocal() {
  redesenharMantendoFoco(elementos.visualizacaoLocal, desenharLocal);
}

function desenharLocal() {
  elementos.secaoBasesLocais.replaceChildren(
    comBotaoDeCriarEmContainer(
      criarSecaoDeRecursos({
        titulo: 'Bases',
        rotuloDoBotao: 'Adicionar base',
        aoAdicionar: abrirModalDeCadastroDeBaseLocal,
        linhas: estado.basesLocais.map(criarLinhaDeBaseLocal),
        mensagemVazia: 'Nenhuma base local cadastrada.',
      }),
    ),
  );

  elementos.secaoBancosLocais.replaceChildren(
    comBotaoDeCriarEmContainer(
      criarSecaoDeRecursos({
        titulo: 'Bancos de dados',
        rotuloDoBotao: 'Adicionar banco',
        aoAdicionar: abrirModalDeCadastroDeBancoLocal,
        linhas: estado.bancosLocais.map(criarLinhaDeBancoLocal),
        mensagemVazia: 'Nenhum banco de dados local cadastrado.',
      }),
    ),
  );
}

/**
 * Consulta a situação de um serviço e grava em `situacoes[id]` com `verificadoEm`. Na
 * falha, o último estado conhecido (e o histórico de uptime) fica, marcado com
 * `erroDeVerificacao`: o selo diz "Não foi possível verificar" em vez de "Verificando…"
 * para sempre.
 */
async function atualizarSituacaoDeServico(situacoes, id, consultar) {
  try {
    situacoes[id] = { ...(await consultar()), verificadoEm: Date.now() };
  } catch (erro) {
    situacoes[id] = { ...situacoes[id], erroDeVerificacao: erro.message };
  }
}

/** Busca a situação de um banco local e só redesenha se a resposta ainda for relevante. */
async function carregarSituacaoDoBancoLocal(idDoBanco) {
  await atualizarSituacaoDeServico(estado.situacoesDeBancosLocais, idDoBanco, () =>
    api.situacaoDoBancoLocal(idDoBanco),
  );

  if (estado.bancosLocais.some((banco) => banco.id === idDoBanco)) {
    renderizarLocal();
  }
}

/** Dispara a checagem de situação de cada banco local em paralelo, sem travar o desenho da lista. */
function carregarSituacoesDosBancosLocais() {
  for (const banco of estado.bancosLocais) {
    carregarSituacaoDoBancoLocal(banco.id);
  }
}

/** Busca a situação de uma base local e só redesenha se a resposta ainda for relevante. */
async function carregarSituacaoDaBaseLocal(idDaBase) {
  await atualizarSituacaoDeServico(estado.situacoesDeBasesLocais, idDaBase, () =>
    api.situacaoDaBaseLocal(idDaBase),
  );

  if (estado.basesLocais.some((base) => base.id === idDaBase)) {
    renderizarLocal();
  }
}

/** Dispara a checagem de situação de cada base local em paralelo, sem travar o desenho da lista. */
function carregarSituacoesDasBasesLocais() {
  for (const base of estado.basesLocais) {
    carregarSituacaoDaBaseLocal(base.id);
  }
}

/** Busca a situação de uma base de cliente e só redesenha se a resposta ainda for relevante. */
async function carregarSituacaoDaBaseDoCliente(idDoCliente, idDaBase) {
  await atualizarSituacaoDeServico(estado.situacoesDeBasesDeClientes, idDaBase, () =>
    api.situacaoDaBaseDoCliente(idDoCliente, idDaBase),
  );

  if (estado.idSelecionado === idDoCliente) {
    redesenharMantendoFoco(elementos.detalhe, renderizarDetalhe);
  }
}

/** Dispara a checagem de situação de cada base do cliente selecionado, em paralelo. */
function carregarSituacoesDasBasesDoClienteSelecionado() {
  const cliente = clienteSelecionado();
  if (!cliente) {
    return;
  }

  for (const base of cliente.bases) {
    carregarSituacaoDaBaseDoCliente(cliente.id, base.id);
  }
}

/**
 * Relê só o cadastro das bases locais, preservando as situações já coletadas —
 * ao contrário de `carregarLocal`, que zera os históricos de uptime.
 */
async function recarregarBasesLocais() {
  estado.basesLocais = await api.listarBasesLocais();
  renderizarLocal();
}

async function carregarLocal() {
  try {
    [estado.basesLocais, estado.bancosLocais] = await Promise.all([
      api.listarBasesLocais(),
      api.listarBancosLocais(),
    ]);
  } catch (erro) {
    exibirAviso(`Não foi possível carregar a visão local: ${erro.message}`, 'erro');
    return;
  }

  estado.situacoesDeBancosLocais = {};
  estado.situacoesDeBasesLocais = {};
  renderizarLocal();
  carregarSituacoesDosBancosLocais();
  carregarSituacoesDasBasesLocais();
}

/** Troca entre as visões "Clientes" e "Local", refletindo na chave e no conteúdo visível. */
/* ------------------------- aba Agenda (visão geral) ------------------------ */

/** Primeiro e último dia do mês `YYYY-MM`, em `YYYY-MM-DD`. */
function limitesDoMesCliente(mes) {
  const [ano, numero] = mes.split('-').map(Number);
  const ultimo = new Date(Date.UTC(ano, numero, 0)).getUTCDate();
  return { de: `${mes}-01`, ate: `${mes}-${String(ultimo).padStart(2, '0')}` };
}

/** Maior período (em dias) que um evento pode cobrir na grade — trava contra data absurda/malformada. */
const LIMITE_DE_DIAS_DE_UM_EVENTO = 366;

/** A grade de 42 células do mês, cada uma com os eventos que cobrem aquele dia. */
function criarGradeMensalDeEventos(mes, eventos) {
  const [ano, numero] = mes.split('-').map(Number);
  const primeiro = new Date(Date.UTC(ano, numero - 1, 1));
  const inicio = new Date(primeiro);
  inicio.setUTCDate(inicio.getUTCDate() - primeiro.getUTCDay());
  const hoje = dataIsoDeHoje();

  // Evento pode durar vários dias (férias, projeto de semana inteira): entra em
  // TODO dia que ele cobre, não só no dia em que começa — senão o resto do
  // período some da grade.
  const porDia = new Map();
  for (const evento of eventos) {
    const cursor = new Date(`${evento.inicio.slice(0, 10)}T00:00:00Z`);
    const limite = new Date(`${evento.fim.slice(0, 10)}T00:00:00Z`);
    for (let dias = 0; cursor <= limite && dias < LIMITE_DE_DIAS_DE_UM_EVENTO; dias += 1) {
      const dia = cursor.toISOString().slice(0, 10);
      porDia.set(dia, [...(porDia.get(dia) ?? []), evento]);
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
  }

  const grade = [];
  for (let i = 0; i < 42; i += 1) {
    const data = new Date(inicio);
    data.setUTCDate(inicio.getUTCDate() + i);
    const dia = data.toISOString().slice(0, 10);

    grade.push({
      dia,
      numero: data.getUTCDate(),
      doMes: dia.slice(0, 7) === mes,
      hoje: dia === hoje,
      eventos: porDia.get(dia) ?? [],
    });

    if (i % 7 === 6 && dia.slice(0, 7) > mes) break;
  }
  return grade;
}

/** Pela data local, como o `mesAtualIso`: o `toISOString` é UTC e virava o dia depois das 21h. */
function dataIsoDeHoje(deslocamentoEmDias = 0) {
  const data = new Date();
  data.setDate(data.getDate() + deslocamentoEmDias);
  const mes = String(data.getMonth() + 1).padStart(2, '0');
  const dia = String(data.getDate()).padStart(2, '0');
  return `${data.getFullYear()}-${mes}-${dia}`;
}

/**
 * Cache da situação do dia (cliente + data) no Experience — cada consulta
 * dispara automação real no navegador do ERP (lenta, e pede pra tela da
 * Agenda de Recursos estar aberta lá). Sem cache, reabrir o mesmo dia
 * repetiria a mesma consulta à toa. Cada entrada vale poucos minutos: reabrir a aba
 * ou o dia depois disso consulta de novo, sem marca de ação do usuário (não abre login).
 */
const cacheSituacaoDoDia = new Map();
const VALIDADE_DA_SITUACAO_DO_DIA_MS = 5 * 60_000;

/**
 * Consulta (com cache) a situação de um cliente num dia no Experience.
 * `forcar` descarta o valor em cache e consulta de novo — usado no botão de
 * atualizar do card e sempre que o dia selecionado no calendário muda.
 *
 * `sinal` cancela a consulta quando o usuário sai do dia: ela sai do cache na hora, e
 * quem ainda a aguardava recebe `{ cancelada: true }`.
 */
function consultarSituacaoDoDia(codparc, dia, forcar = false, sinal = undefined) {
  const chave = `${codparc}|${dia}`;
  const guardada = cacheSituacaoDoDia.get(chave);
  if (forcar || (guardada && Date.now() - guardada.em > VALIDADE_DA_SITUACAO_DO_DIA_MS)) {
    cacheSituacaoDoDia.delete(chave);
  }
  if (!cacheSituacaoDoDia.has(chave)) {
    const consulta = api
      .situacaoDoDiaNoExperience(codparc, dia, sinal)
      .then((resultado) => ({ ...resultado, verificadoEm: Date.now() }))
      .catch((erro) =>
        erro.name === 'AbortError' ? { cancelada: true } : { falhou: true, mensagem: erro.message },
      );
    cacheSituacaoDoDia.set(chave, { consulta, em: Date.now() });
    sinal?.addEventListener('abort', () => {
      if (cacheSituacaoDoDia.get(chave)?.consulta === consulta) {
        cacheSituacaoDoDia.delete(chave);
      }
    });
  }
  return cacheSituacaoDoDia.get(chave).consulta;
}

/** Os botões de atualizar da agenda trazem tudo novo: situação e cadastros guardados no servidor. */
async function descartarCachesDaSituacao() {
  cacheSituacaoDoDia.clear();
  await api.descartarCacheDaSituacao();
}

/**
 * Selo + sub-bloco de situação de um evento no Experience, com botão de
 * atualizar ao lado. Três estados: sem tarefa aberta (vermelho), tarefa
 * aberta (amarelo) e OS já lançada (verde, com o número, horários e
 * "Tarefas Realizadas"). Começa neutro ("Verificando…") pra não travar a
 * lista inteira esperando o Experience responder; consulta que falhou fica
 * neutra ("Não foi possível verificar"), para não se passar por "sem tarefa".
 * O `title` diz a hora da verificação.
 */
function anexarSituacaoDoEvento(linhaHorario, evento, dia, forcarNaAbertura, sinal) {
  const { codparc } = evento;
  const selo = criarElemento('span', 'selo-situacao');
  const textoDoSelo = criarElemento('span', null, 'Verificando situação no Experience…');
  selo.append(criarPontoDeSituacao('verificando'), textoDoSelo);
  const marcarSelo = (severidade, texto, title) => {
    selo.className = severidade ? `selo-situacao ${severidade}` : 'selo-situacao';
    selo.firstChild.className = `ponto-situacao ${severidade || 'verificando'}`;
    textoDoSelo.textContent = texto;
    selo.title = title;
  };
  const botaoAtualizar = criarBotaoDeIcone(
    'btn tiny ghost',
    ICONES.recarregar,
    'Atualizar situação no Experience',
    () => comBotaoOcupado(botaoAtualizar, null, () => carregar(true)),
  );
  linhaHorario.append(selo, botaoAtualizar);

  let subbloco = null;
  let seloStatus = null;
  let botaoLancarOs = null;

  async function carregar(forcar) {
    marcarSelo('', 'Verificando situação no Experience…', '');
    if (subbloco) {
      subbloco.remove();
      subbloco = null;
    }
    if (seloStatus) {
      seloStatus.remove();
      seloStatus = null;
    }
    if (botaoLancarOs) {
      botaoLancarOs.remove();
      botaoLancarOs = null;
    }

    const resultado = await consultarSituacaoDoDia(codparc, dia, forcar, sinal);

    if (resultado.cancelada) {
      // Quem cancelou foi outro widget com a mesma consulta (agenda geral e do cliente
      // dividem o cache); este ainda está na tela e consulta de novo.
      if (selo.isConnected) void carregar(false);
      return;
    }
    if (resultado.falhou) {
      marcarSelo(
        'neutro',
        'Não foi possível verificar no Experience',
        `${resultado.mensagem} Use o botão ao lado para tentar de novo.`,
      );
      return;
    }

    const faps = resultado.faps.join(', ');
    const verificadoAs = ` · verificado às ${horaCurta(resultado.verificadoEm)}`;
    const situacao = resultado.situacao;
    if (situacao.tipo === 'os-lancada') {
      marcarSelo('ok', `OS nº ${situacao.numeroOs}`, `FAP ${faps}${verificadoAs}`);
      if (situacao.status) {
        const classeDeCor = atribuirCoresAosStatus([situacao.status]).get(situacao.status);
        seloStatus = criarSeloDeStatusDeOs(situacao.status, classeDeCor);
        selo.after(seloStatus);
      }

      const detalhes = [
        situacao.horaInicio && `Início ${situacao.horaInicio}`,
        situacao.horaFim && `Fim ${situacao.horaFim}`,
        situacao.intervalo && `Intervalo ${situacao.intervalo}`,
        situacao.tempoRealizado && `Realizado ${situacao.tempoRealizado}`,
        situacao.pedido && `Pedido ${situacao.pedido}`,
      ]
        .filter(Boolean)
        .join(' · ');
      if (detalhes || situacao.tarefasRealizadas) {
        subbloco = criarElemento('div', 'subbloco-os-lancada');
        if (detalhes) {
          subbloco.append(criarElemento('p', 'texto-auxiliar', detalhes));
        }
        if (situacao.tarefasRealizadas) {
          subbloco.append(
            criarElemento(
              'p',
              'texto-auxiliar texto-tarefas-realizadas',
              situacao.tarefasRealizadas,
            ),
          );
        }
        // Logo abaixo do horário: o bloco da DS do evento fica por último no card.
        linhaHorario.after(subbloco);
      }
    } else if (situacao.tipo === 'tarefa-aberta') {
      marcarSelo('atencao', 'Tarefa aberta no Experience', `FAP ${faps}${verificadoAs}`);
      botaoLancarOs = criarElemento('button', 'btn tiny', 'Lançar OS');
      botaoLancarOs.type = 'button';
      botaoLancarOs.addEventListener('click', () =>
        abrirModalDeLancarOs(evento, dia, () => carregar(true)),
      );
      selo.after(botaoLancarOs);
    } else {
      const origem = resultado.faps.length ? `FAP ${faps}` : 'Cliente sem FAP de implantação';
      marcarSelo('erro', 'Sem tarefa aberta no Experience', `${origem}${verificadoAs}`);
    }
  }

  void carregar(forcarNaAbertura);
}

/**
 * Normaliza um nome para comparação frouxa (acento, caixa, sufixo societário) — espelha o
 * `chaveNome` do backend, para o "já vinculado" bater com o mesmo critério do recorte.
 */
function normalizarNomeParaVinculo(nome) {
  return (nome || '')
    .normalize('NFD')
    .toUpperCase()
    .replace(/\b(LTDA|S\.?A|ME|EPP|EIRELI|COMERCIAL|IMPORTADORA|E OUTRO\(S\))\b/g, '')
    .replace(/[^A-Z0-9]/g, '');
}

/**
 * Cliente do HUB cujo nome (ou algum Nome Completo) corresponde a este nome do Sankhya. O
 * vínculo feito pelo botão (Nome Completo idêntico) vence a semelhança de nomes: sem isso,
 * trocar o vínculo não adiantaria quando o cliente anterior tem o nome parecido.
 */
function clientePorNomeSankhya(nomeSankhya) {
  const alvo = normalizarNomeParaVinculo(nomeSankhya);
  if (!alvo) return null;
  const vinculadoPeloBotao = estado.clientes.find((cliente) =>
    cliente.nomesCompletos.some((nome) => normalizarNomeParaVinculo(nome) === alvo),
  );
  if (vinculadoPeloBotao) return vinculadoPeloBotao;
  return (
    estado.clientes.find((cliente) =>
      [cliente.nome, ...cliente.nomesCompletos].some((nome) => {
        const chave = normalizarNomeParaVinculo(nome);
        return chave && (chave === alvo || chave.startsWith(alvo) || alvo.startsWith(chave));
      }),
    ) ?? null
  );
}

/**
 * Põe o nome do Sankhya nos Nomes Completos do cliente (sem duplicar) e o tira de qualquer
 * outro que o tenha: na troca de vínculo, o cliente anterior deixa de responder pelo
 * parceiro. O novo é gravado primeiro, para uma falha no meio não deixar o parceiro sem
 * vínculo nenhum.
 */
async function vincularNomeSankhyaAoCliente(nomeSankhya, cliente) {
  const alvo = normalizarNomeParaVinculo(nomeSankhya);
  const ehOMesmoNome = (nome) => normalizarNomeParaVinculo(nome) === alvo;

  if (!cliente.nomesCompletos.some(ehOMesmoNome)) {
    await api.salvarNomesCompletos(cliente.id, [...cliente.nomesCompletos, nomeSankhya]);
  }
  const anteriores = estado.clientes.filter(
    (outro) => outro.id !== cliente.id && outro.nomesCompletos.some(ehOMesmoNome),
  );
  for (const anterior of anteriores) {
    const restantes = anterior.nomesCompletos.filter((nome) => !ehOMesmoNome(nome));
    await api.salvarNomesCompletos(anterior.id, restantes);
  }
  await recarregarClientes();
}

/** Cria um cliente novo já com o nome do Sankhya vinculado nos Nomes Completos. */
async function criarClienteComNomeSankhya(nomeDoCadastro, nomeSankhya) {
  const cliente = await api.criar(nomeDoCadastro);
  await vincularNomeSankhyaAoCliente(nomeSankhya, cliente);
}

/**
 * Painel para vincular o parceiro do evento a um cliente do HUB: busca entre os existentes
 * ou cadastra um novo já vinculado (nome pré-preenchido com o do Sankhya).
 */
function criarSeletorDeVinculoDeCliente(nomeSankhya, aoConcluir) {
  const painel = criarElemento('div', 'painel-vinculo');

  const busca = criarElemento('input', 'painel-vinculo-busca');
  busca.type = 'search';
  busca.placeholder = 'Buscar cliente do HUB…';
  busca.setAttribute('aria-label', 'Buscar cliente do HUB');

  const lista = criarElemento('ul', 'painel-vinculo-lista');

  const novo = criarElemento('div', 'painel-vinculo-novo');
  const campoNovo = criarElemento('input', 'painel-vinculo-busca');
  campoNovo.type = 'text';
  campoNovo.value = nomeSankhya;
  campoNovo.placeholder = 'Nome do novo cliente';
  campoNovo.setAttribute('aria-label', 'Nome do novo cliente');
  const botaoNovo = criarBotao('btn tiny', 'Cadastrar e vincular', () => void criarNovo());
  novo.append(campoNovo, botaoNovo);

  painel.append(busca, lista, novo);

  const jaVinculado = clientePorNomeSankhya(nomeSankhya);

  async function escolher(cliente) {
    painel.classList.add('ocupado');
    try {
      await vincularNomeSankhyaAoCliente(nomeSankhya, cliente);
      exibirAviso(`"${nomeSankhya}" vinculado a "${cliente.nome}".`);
    } catch (erro) {
      exibirAviso(`Não consegui vincular: ${erro.message}`, 'erro');
    }
    aoConcluir();
  }

  async function criarNovo() {
    const nome = campoNovo.value.trim();
    if (!nome) {
      campoNovo.focus();
      return;
    }
    painel.classList.add('ocupado');
    try {
      await criarClienteComNomeSankhya(nome, nomeSankhya);
      exibirAviso(`Cliente "${nome}" criado e vinculado a "${nomeSankhya}".`);
    } catch (erro) {
      exibirAviso(`Não consegui cadastrar: ${erro.message}`, 'erro');
    }
    aoConcluir();
  }

  function renderizarLista() {
    const termo = busca.value.trim().toLowerCase();
    const clientes = estado.clientes.filter((cliente) =>
      cliente.nome.toLowerCase().includes(termo),
    );
    lista.replaceChildren();

    if (!clientes.length) {
      lista.append(criarElemento('li', 'painel-vinculo-vazio', 'Nenhum cliente encontrado.'));
      return;
    }

    for (const cliente of clientes) {
      const item = criarElemento('li');
      const opcao = criarElemento('button', 'painel-vinculo-opcao', cliente.nome);
      opcao.type = 'button';
      if (cliente === jaVinculado) {
        opcao.classList.add('atual');
        opcao.append(criarElemento('span', 'painel-vinculo-marca', 'vinculado'));
      }
      opcao.addEventListener('click', () => void escolher(cliente));
      item.append(opcao);
      lista.append(item);
    }
  }

  busca.addEventListener('input', renderizarLista);
  busca.addEventListener('keydown', (evento) => {
    if (evento.key === 'Escape') aoConcluir();
  });
  campoNovo.addEventListener('keydown', (evento) => {
    if (evento.key === 'Enter') {
      evento.preventDefault();
      void criarNovo();
    } else if (evento.key === 'Escape') {
      aoConcluir();
    }
  });

  renderizarLista();
  requestAnimationFrame(() => busca.focus());

  return painel;
}

/**
 * Título do evento da agenda. Com o parceiro já vinculado a um cliente do HUB, o título
 * vira link para o cadastro dele; sem vínculo (ou sem parceiro), segue texto simples.
 */
function criarTituloDoEvento(evento, titulo) {
  const cliente = evento.nomeparc ? clientePorNomeSankhya(evento.nomeparc) : null;
  if (!cliente) return criarElemento('p', 'recurso-nome', titulo);
  const link = criarElemento('a', 'recurso-nome', titulo);
  link.href = '#';
  link.title = `Abrir o cadastro de "${cliente.nome}" no HUB`;
  link.addEventListener('click', (clique) => {
    clique.preventDefault();
    abrirClienteDaBusca(cliente.id);
  });
  return link;
}

/** Ancora o popover abaixo do botão; se não couber, joga pra cima. Preso à viewport. */
function posicionarPopover(popover, ancora) {
  const alvo = ancora.getBoundingClientRect();
  const largura = popover.offsetWidth;
  const altura = popover.offsetHeight;
  const margem = 8;
  const esquerda = Math.min(Math.max(alvo.left, margem), window.innerWidth - largura - margem);
  const cabeAbaixo = alvo.bottom + altura + margem <= window.innerHeight;
  const topo = cabeAbaixo ? alvo.bottom + 4 : Math.max(alvo.top - altura - 4, margem);
  popover.style.left = `${esquerda}px`;
  popover.style.top = `${topo}px`;
}

/**
 * Botão ao lado do nome do parceiro no card de evento: vincula esse nome do Sankhya a um
 * cliente do HUB (existente ou novo). Fica "vinculado" (verde) quando já há um cliente com
 * esse nome. Clicar abre o seletor ao lado; clicar de novo fecha.
 *
 * `aoTrocarVinculo` roda quando o seletor fecha com outro cliente vinculado: o card é
 * redesenhado, com o link do título e a situação no Experience do cliente novo.
 */
function criarBotaoDeVinculoDeCliente(evento, aoTrocarVinculo) {
  let seletor = null;
  let fecharForaDoPainel = null;
  let idDoDonoAoAbrir = null;

  function fechar() {
    if (fecharForaDoPainel) {
      document.removeEventListener('pointerdown', fecharForaDoPainel, true);
      fecharForaDoPainel = null;
    }
    seletor?.remove();
    seletor = null;
    atualizarBotao();
    if (clientePorNomeSankhya(evento.nomeparc)?.id !== idDoDonoAoAbrir) aoTrocarVinculo();
  }

  const botao = criarBotaoDeIcone('btn tiny ghost', ICONES.link, '', () => {
    if (seletor) {
      fechar();
      return;
    }
    idDoDonoAoAbrir = clientePorNomeSankhya(evento.nomeparc)?.id ?? null;
    seletor = criarSeletorDeVinculoDeCliente(evento.nomeparc, fechar);
    document.body.append(seletor);
    posicionarPopover(seletor, botao);

    fecharForaDoPainel = (evt) => {
      if (!seletor?.contains(evt.target) && evt.target !== botao && !botao.contains(evt.target)) {
        fechar();
      }
    };
    document.addEventListener('pointerdown', fecharForaDoPainel, true);
  });

  function atualizarBotao() {
    const dono = clientePorNomeSankhya(evento.nomeparc);
    botao.classList.toggle('vinculado', Boolean(dono));
    const rotulo = dono
      ? `Vinculado a "${dono.nome}" — clique pra trocar`
      : 'Vincular a um cliente do HUB (ou cadastrar novo)';
    botao.title = rotulo;
    botao.setAttribute('aria-label', rotulo);
  }
  atualizarBotao();

  return botao;
}

/* ------------------------ cobrança de um evento da agenda ------------------------ */

/* `cobrar` não é decisão gravada: apaga a que houver e o evento volta ao alerta normal. */
const OPCOES_DE_COBRANCA = [
  { modo: 'cobrar', rotulo: 'Cobrar normalmente', soComEmailPausado: false },
  { modo: 'nao-cobrar', rotulo: 'Não cobrar', soComEmailPausado: false },
  { modo: 'so-hub', rotulo: 'Só no HUB, sem e-mail', soComEmailPausado: true },
  { modo: 'sem-gestor', rotulo: 'E-mail sem o gestor', soComEmailPausado: true },
  { modo: 'com-gestor', rotulo: 'E-mail com o gestor em cópia', soComEmailPausado: true },
];

/* O seletor aberto, para abrir outro (ou clicar de novo no mesmo botão) fechar este. */
let seletorDeCobrancaAberto = null;

/* Decisões e alerta relidos a cada mês carregado: o card e o Resumo dependem dos dois. */
async function carregarDecisoesDeCobranca() {
  try {
    const [{ decisoes }, configuracao] = await Promise.all([
      api.decisoesDeCobranca(),
      api.lerConfiguracao(),
    ]);
    estado.decisoesDeCobranca = new Map(Object.entries(decisoes));
    estado.alertaDaAgenda = configuracao.alertaDaAgenda ?? ALERTA_DA_AGENDA_PADRAO;
  } catch (erro) {
    // A grade da agenda não depende disto: sem as decisões, os botões só saem apagados.
    console.warn('Decisões de cobrança não carregadas:', erro);
  }
}

const DOMINGO = 0;
const SABADO = 6;

/** Dias úteis de `de` (exclusive) a `ate` (inclusive), como no verificador do alerta. */
function diasUteisEntre(de, ate) {
  let quantidade = 0;
  const data = new Date(`${de}T12:00:00`);
  for (;;) {
    data.setDate(data.getDate() + 1);
    if (diaLocalDoInstante(data) > ate) return quantidade;
    if (data.getDay() !== DOMINGO && data.getDay() !== SABADO) quantidade += 1;
  }
}

/* Mesma regra do verificador: o e-mail do dia passado pausa no dia útil `diasParaGerencia`. */
function emailDaCobrancaPausado(dia) {
  const alerta = estado.alertaDaAgenda;
  const hoje = dataIsoDeHoje();
  const regraLigada =
    alerta?.ativo &&
    alerta.enviarEmail &&
    alerta.diasUteisRetroativos > 0 &&
    alerta.diasParaGerencia > 0;
  return Boolean(regraLigada && dia < hoje && diasUteisEntre(dia, hoje) >= alerta.diasParaGerencia);
}

function rotuloDoModoDeCobranca(modo) {
  return OPCOES_DE_COBRANCA.find((opcao) => opcao.modo === modo)?.rotulo ?? modo;
}

/** Só no "sim": o gestor nunca vai em cópia sem o usuário ver quem é. */
function confirmarCopiaAoGestor({ codigoDaDs, solicitante, gestor }) {
  const modal = elementos.modalCobrancaGestor;
  elementos.textoCobrancaGestor.replaceChildren(
    'Enviar a cobrança deste evento com cópia para ',
    criarElemento('strong', null, gestor.nome),
    ` (${gestor.email}), gestor de `,
    criarElemento('strong', null, solicitante.nome),
    ` (${solicitante.email}), solicitante da DS ${codigoDaDs}?`,
  );
  modal.returnValue = '';
  modal.showModal();
  return new Promise((resolver) => {
    modal.addEventListener('close', () => resolver(modal.returnValue === 'confirmar'), {
      once: true,
    });
  });
}

async function gravarCobranca(identificacao, modo, gestorConfirmadoId = null) {
  await api.definirCobranca(identificacao, modo, gestorConfirmadoId ?? undefined);
  if (modo === 'cobrar') estado.decisoesDeCobranca.delete(identificacao);
  else estado.decisoesDeCobranca.set(identificacao, { modo, gestorConfirmadoId });
  exibirAviso(`Cobrança do evento: ${rotuloDoModoDeCobranca(modo).toLowerCase()}.`);
}

/**
 * Popover com as escolhas da cobrança de um evento, ancorado no botão que o abriu. As
 * opções de e-mail só aparecem com o e-mail já pausado; a do gestor busca quem é na hora.
 */
function abrirSeletorDeCobranca({ ancora, identificacao, codigoDaDs, emailPausado, aoMudar }) {
  const reabrindoOMesmo = seletorDeCobrancaAberto?.ancora === ancora;
  seletorDeCobrancaAberto?.fechar();
  if (reabrindoOMesmo) return;

  const painel = criarElemento('div', 'painel-vinculo painel-cobranca');
  painel.append(criarElemento('p', 'painel-cobranca-titulo', 'Cobrança deste evento'));
  const lista = criarElemento('ul', 'painel-vinculo-lista');
  const atual = estado.decisoesDeCobranca.get(identificacao)?.modo ?? 'cobrar';

  function fechar() {
    document.removeEventListener('pointerdown', fecharForaDoPainel, true);
    painel.remove();
    seletorDeCobrancaAberto = null;
  }
  function fecharForaDoPainel(evento) {
    if (!painel.contains(evento.target) && !ancora.contains(evento.target)) fechar();
  }

  async function escolherComGestor(motivo) {
    motivo.textContent = 'Buscando o gestor do solicitante…';
    const pessoas = await api.gestorDoSolicitanteDaDs(codigoDaDs);
    if (!pessoas.gestor) {
      motivo.textContent = pessoas.motivo;
      return;
    }
    fechar();
    if (!(await confirmarCopiaAoGestor({ ...pessoas, codigoDaDs }))) return;
    await gravarCobranca(identificacao, 'com-gestor', pessoas.gestor.id);
    aoMudar?.();
  }

  async function escolher(opcao, motivo) {
    painel.classList.add('ocupado');
    try {
      if (opcao.modo === 'com-gestor') {
        await escolherComGestor(motivo);
        return;
      }
      await gravarCobranca(identificacao, opcao.modo);
      fechar();
      aoMudar?.();
    } catch (erro) {
      exibirAviso(`Não foi possível alterar a cobrança: ${erro.message}`, 'erro');
    } finally {
      painel.classList.remove('ocupado');
    }
  }

  for (const opcao of OPCOES_DE_COBRANCA) {
    if (opcao.soComEmailPausado && !emailPausado) continue;
    const motivo = criarElemento('p', 'texto-auxiliar painel-cobranca-motivo');
    const botao = criarBotao(
      `painel-vinculo-opcao${opcao.modo === atual ? ' atual' : ''}`,
      opcao.rotulo,
      () => void escolher(opcao, motivo),
    );
    if (opcao.modo === 'com-gestor' && !codigoDaDs) {
      botao.disabled = true;
      motivo.textContent = 'O evento não cita DS.';
    }
    const item = criarElemento('li');
    item.append(botao, motivo);
    lista.append(item);
  }
  painel.append(lista);

  document.body.append(painel);
  posicionarPopover(painel, ancora);
  document.addEventListener('pointerdown', fecharForaDoPainel, true);
  seletorDeCobrancaAberto = { ancora, fechar };
}

/** Botão ao lado do nome do parceiro: abre as escolhas da cobrança do evento no dia visto. */
function criarBotaoDeCobrancaDoEvento(evento, dia) {
  const identificacao = identificacaoDoEvento(evento);
  const botao = criarBotaoDeIcone('btn tiny ghost', ICONES.sinoRiscado, '', () =>
    abrirSeletorDeCobranca({
      ancora: botao,
      identificacao,
      codigoDaDs: evento.solicitacoes?.[0] ?? null,
      emailPausado: emailDaCobrancaPausado(dia),
      aoMudar: atualizarBotao,
    }),
  );

  function atualizarBotao() {
    const decisao = estado.decisoesDeCobranca.get(identificacao);
    botao.classList.toggle('sem-cobranca', Boolean(decisao));
    const rotulo = decisao
      ? `Cobrança deste evento: ${rotuloDoModoDeCobranca(decisao.modo)} — clique para mudar`
      : 'Cobrança deste evento';
    botao.title = rotulo;
    botao.setAttribute('aria-label', rotulo);
  }
  atualizarBotao();

  return botao;
}

/* -------------------- Solicitação de Serviços (DS) no evento -------------------- */

/** Tempo para o download do `<a download>` pegar o blob antes de ele ser liberado. */
const ESPERA_PARA_LIBERAR_DOWNLOAD_MS = 60_000;

const DIMENSOES_DA_JANELA_DE_PREVIA = 'width=1100,height=850';

function enderecoDoAnexoDaDs(codigo, anexo) {
  // Aberto por clique, num link ou janela de prévia: a marca da ação vai na query.
  const parametros = new URLSearchParams({
    origem: anexo.origem,
    nome: anexo.nome,
    [PARAMETRO_DA_ACAO_DO_USUARIO]: '1',
  });
  if (anexo.origem === 'sistema') {
    parametros.set('nuAttach', anexo.nuAttach);
    parametros.set('chave', anexo.chave);
  }
  return `/api/agenda/solicitacoes/${codigo}/anexo?${parametros}`;
}

/** O arquivo do anexo como `blob:` — erro vem como mensagem, não como arquivo baixado. */
async function buscarArquivoDoAnexoDaDs(codigo, anexo) {
  const resposta = await fetch(enderecoDoAnexoDaDs(codigo, anexo));
  if (!resposta.ok) {
    const corpo = await resposta.json().catch(() => null);
    throw new Error(corpo?.mensagem ?? `Falha ao buscar o anexo (HTTP ${resposta.status}).`);
  }
  return URL.createObjectURL(await resposta.blob());
}

/** Vai para a pasta Downloads pelo `will-download` do shell, com o aviso dele. */
function salvarArquivoDoAnexo(endereco, nome) {
  const link = criarElemento('a');
  link.href = endereco;
  link.download = nome;
  link.click();
  setTimeout(() => URL.revokeObjectURL(endereco), ESPERA_PARA_LIBERAR_DOWNLOAD_MS);
}

/**
 * Janela própria, filha do painel no shell: o leitor de PDF do Chromium dá zoom, busca,
 * impressão e o botão de baixar, com o nome do arquivo vindo do `content-disposition`.
 */
function abrirPreviaDoAnexoDaDs(codigo, anexo) {
  const janela = window.open(
    enderecoDoAnexoDaDs(codigo, anexo),
    '_blank',
    DIMENSOES_DA_JANELA_DE_PREVIA,
  );
  if (!janela) throw new Error('A janela da prévia foi bloqueada.');
}

/** PDF, imagem e vídeo abrem na janela de prévia; o resto vai direto para Downloads. */
function criarItemDeAnexoDaDs(codigo, anexo) {
  const item = criarElemento('li', 'anexo-ds');
  const erro = criarElemento('span', 'erro-formulario');
  erro.hidden = true;
  const botao = criarBotao('btn tiny ghost', anexo.nome, () =>
    comBotaoOcupado(botao, 'Abrindo…', async () => {
      erro.hidden = true;
      try {
        if (anexo.previsualizavel) abrirPreviaDoAnexoDaDs(codigo, anexo);
        else salvarArquivoDoAnexo(await buscarArquivoDoAnexoDaDs(codigo, anexo), anexo.nome);
      } catch (falha) {
        erro.textContent = falha.message;
        erro.hidden = false;
      }
    }),
  );
  botao.title = anexo.previsualizavel
    ? 'Ver ou tocar o arquivo numa janela própria'
    : 'Baixar para a pasta Downloads';
  const detalhes = [anexo.descricao, anexo.usuario, anexo.data].filter(Boolean).join(' · ');
  item.append(botao);
  if (detalhes) item.append(criarElemento('span', 'texto-auxiliar', detalhes));
  item.append(erro);
  return item;
}

function criarSecaoRecolhivelDaDs(titulo, filhos) {
  const secao = criarElemento('details', 'secao-ds');
  secao.append(criarElemento('summary', null, titulo), ...filhos);
  return secao;
}

function criarHistoricoDaDs(historico) {
  const lista = criarElemento('ul', 'lista-ds');
  for (const ocorrencia of historico) {
    const item = criarElemento('li');
    const cabecalho = [ocorrencia.data, ocorrencia.movimentacao, ocorrencia.usuario];
    item.append(criarElemento('strong', null, cabecalho.filter(Boolean).join(' · ')));
    if (ocorrencia.observacao) item.append(criarElemento('p', 'texto-ds', ocorrencia.observacao));
    lista.append(item);
  }
  return criarSecaoRecolhivelDaDs(`Histórico (${historico.length})`, [lista]);
}

/** Os da agenda primeiro; o mesmo ID citado em dois lugares aparece uma vez só. */
function criarRelacionadosDaDs(ds, relacionadosDaAgenda) {
  const vistos = new Set([ds.codigo]);
  const relacionados = [...relacionadosDaAgenda, ...ds.relacionados].filter(({ codigo }) => {
    if (vistos.has(codigo)) return false;
    vistos.add(codigo);
    return true;
  });
  if (!relacionados.length) return null;
  const blocos = relacionados.map(({ codigo, origem }) => criarBlocoDaDs(codigo, origem, null));
  return criarSecaoRecolhivelDaDs(`IDs relacionados (${relacionados.length})`, blocos);
}

/** `relacionadosDaAgenda` nulo é o bloco de um relacionado: sem relacionados dele. */
function criarConteudoDaDs(ds, relacionadosDaAgenda, aoAtualizar) {
  const cabecalho = criarElemento('div', 'cabecalho-ds');
  cabecalho.append(
    criarElemento('strong', null, ds.titulo),
    criarBotao('btn tiny ghost', 'Atualizar', aoAtualizar),
  );

  const campos = criarElemento('dl', 'campos-ds');
  for (const campo of ds.campos) {
    campos.append(criarElemento('dt', null, campo.rotulo), criarElemento('dd', null, campo.valor));
  }

  const partes = [cabecalho, campos];
  if (ds.descricao) partes.push(criarElemento('p', 'texto-ds', ds.descricao));
  if (ds.anexos.length) {
    const lista = criarElemento('ul', 'lista-ds');
    lista.append(...ds.anexos.map((anexo) => criarItemDeAnexoDaDs(ds.codigo, anexo)));
    partes.push(criarElemento('strong', null, 'Anexos'), lista);
  }
  if (ds.historico.length) partes.push(criarHistoricoDaDs(ds.historico));
  if (relacionadosDaAgenda) {
    const relacionados = criarRelacionadosDaDs(ds, relacionadosDaAgenda);
    if (relacionados) partes.push(relacionados);
  }
  return partes;
}

/** O backend cria o contato pelo e-mail, ou completa o cargo; o aviso só sai quando mudou algo. */
async function salvarSolicitanteNosContatos(codigo) {
  try {
    const { situacao, nome } = await api.contatoDoSolicitanteDaDs(codigo);
    if (situacao === 'criado') exibirAviso(`Contato ${nome} salvo nos contatos.`);
    if (situacao === 'completado') exibirAviso(`Cargo de ${nome} completado nos contatos.`);
    if (situacao === 'criado' || situacao === 'completado') await recarregarContatos();
  } catch (falha) {
    exibirAviso(
      `O solicitante da DS ${codigo} não foi salvo nos contatos: ${falha.message}`,
      'erro',
    );
  }
}

/** Recolhido: só busca no Sankhya quando o usuário abre. */
function criarBlocoDaDs(codigo, origem, relacionadosDaAgenda) {
  const bloco = criarElemento('details', 'bloco-ds');
  bloco.append(
    criarElemento('summary', null, origem ? `DS ${codigo} · ${origem}` : `DS ${codigo}`),
  );
  const area = criarElemento('div', 'conteudo-ds');
  bloco.append(area);

  let buscada = false;
  async function carregar(atualizar = false) {
    area.replaceChildren(criarElemento('p', 'texto-auxiliar', 'Buscando no Sankhya…'));
    try {
      const ds = await api.solicitacaoDeServico(codigo, atualizar);
      area.replaceChildren(...criarConteudoDaDs(ds, relacionadosDaAgenda, () => carregar(true)));
      // Só a DS principal do evento: a de um relacionado não vira contato.
      if (relacionadosDaAgenda) void salvarSolicitanteNosContatos(codigo);
    } catch (falha) {
      // Reabrir tenta de novo.
      buscada = false;
      area.replaceChildren(criarElemento('p', 'erro-formulario', falha.message));
    }
  }
  bloco.addEventListener('toggle', () => {
    if (!bloco.open || buscada) return;
    buscada = true;
    void carregar();
  });
  return bloco;
}

/** O primeiro ID do texto do evento é a DS dele; os outros entram nos relacionados. */
function criarBlocoDaDsDoEvento(evento) {
  if (!funcionalidadeVisivel('agenda.solicitacoes') || !evento.solicitacoes?.length) return null;
  const [principal, ...outros] = evento.solicitacoes;
  const daAgenda = outros.map((codigo) => ({ codigo, origem: 'citado na agenda' }));
  return criarBlocoDaDs(principal, '', daAgenda);
}

/**
 * Widget de calendário mensal da Agenda de Recursos: navegação de mês, grade
 * clicável e detalhe do dia selecionado, com a situação de cada evento no
 * Experience (selo + sub-bloco de OS lançada). Cria os próprios elementos —
 * quem usa só pluga `elemento` num container.
 *
 * Reusado em dois lugares: a aba Agenda do topo (todos os eventos do
 * snapshot) e a aba Agenda do cadastro do cliente (só os eventos do
 * `codparc` amarrado a ele) — a diferença é de onde vêm os eventos
 * (`buscarEventos`) e o que fazer ao trocar de mês (`aoMudarMes`; sem ele,
 * troca de mês só recarrega local — é o que a aba do cliente quer; a aba do
 * topo passa isso pra disparar a consulta ao vivo na Sankhya).
 */
/* ------------------------ carregamento da consulta ----------------------- */

/* Camada de cada área coberta e quantas consultas ainda a seguram. */
const carregamentosEmAndamento = new WeakMap();

function criarCamadaDeCarregamento() {
  const camada = criarElemento('div', 'camada-carregando');
  camada.append(
    criarElemento('span', 'indicador-carregando'),
    criarElemento('strong', null, 'Atualizando da Sankhya…'),
  );
  return camada;
}

function cobrirAreaComCarregamento(area) {
  const emAndamento = carregamentosEmAndamento.get(area) ?? { quantidade: 0, camada: null };
  if (emAndamento.quantidade === 0) {
    emAndamento.camada = criarCamadaDeCarregamento();
    area.append(emAndamento.camada);
    area.inert = true;
    area.setAttribute('aria-busy', 'true');
  }
  emAndamento.quantidade += 1;
  carregamentosEmAndamento.set(area, emAndamento);
}

function descobrirArea(area) {
  const emAndamento = carregamentosEmAndamento.get(area);
  emAndamento.quantidade -= 1;
  if (emAndamento.quantidade > 0) {
    return;
  }
  emAndamento.camada.remove();
  area.inert = false;
  area.removeAttribute('aria-busy');
}

/**
 * Cobre `area` enquanto a consulta ao Sankhya roda: indicador grande por cima e o
 * conteúdo inerte, para ninguém clicar num dia nem trocar o mês com dados prestes a
 * mudar. Consultas sobrepostas na mesma área dividem a camada até a última terminar.
 */
async function comCarregamentoNaArea(area, tarefa) {
  cobrirAreaComCarregamento(area);
  try {
    return await tarefa();
  } finally {
    descobrirArea(area);
  }
}

function criarWidgetDeAgenda({ buscarEventos, aoMudarMes, mesInicial = mesAtualIso() }) {
  const estadoWidget = {
    mes: mesInicial,
    diaSelecionado: dataIsoDeHoje(),
  };
  /* Consultas de situação do dia em exibição; trocar de dia cancela as que ainda rodam. */
  let consultasDoDia = { dia: null, cancelamento: new AbortController() };

  const rotuloMes = criarElemento('span', 'rotulo-mes-calendario');
  const navegacao = criarElemento('div', 'navegacao-calendario');
  navegacao.append(
    criarBotao('btn tiny ghost', '‹', () => mudarMes(-1)),
    rotuloMes,
    criarBotao('btn tiny ghost', '›', () => mudarMes(1)),
  );

  const status = criarElemento('p', 'texto-auxiliar texto-centralizado');
  const erro = criarElemento('p', 'erro-formulario');
  erro.hidden = true;
  const areaCalendario = criarElemento('div');
  const areaDetalhe = criarElemento('div', 'detalhe-dia-agenda');

  const elemento = criarElemento('div', 'secao-agenda-geral');
  elemento.append(erro, navegacao, status, areaCalendario, areaDetalhe);

  /**
   * Uma célula da grade: número do dia + bolinha quando há evento. A borda
   * verde marca o dia SELECIONADO neste widget, não fixo em "hoje" — clicar
   * noutro dia move a borda pra ele.
   */
  function celula(dia) {
    const selecionado = dia.dia === estadoWidget.diaSelecionado;
    const botaoCelula = criarElemento(
      'button',
      `celula-calendario celula-calendario-clicavel${dia.doMes ? '' : ' fora-do-mes'}${selecionado ? ' selecionado' : ''}`,
    );
    botaoCelula.type = 'button';
    botaoCelula.dataset.dia = dia.dia;
    botaoCelula.append(criarElemento('span', 'celula-calendario-numero', String(dia.numero)));

    if (dia.eventos.length) {
      const selo = criarElemento('span', 'selo-situacao ok', String(dia.eventos.length));
      selo.title = `${dia.eventos.length} evento(s)`;
      botaoCelula.append(selo);
    }

    botaoCelula.addEventListener('click', () => {
      estadoWidget.diaSelecionado = dia.dia;
      for (const outra of areaCalendario.querySelectorAll('.celula-calendario')) {
        outra.classList.toggle('selecionado', outra.dataset.dia === dia.dia);
      }
      renderizarDetalhe(dia, true);
    });
    return botaoCelula;
  }

  /**
   * Detalhe do dia selecionado: lista de eventos, abaixo da grade.
   *
   * `forcarAtualizacaoDaSituacao` ignora o cache de situação do Experience de
   * cada evento — usado quando o clique é numa troca de dia de verdade, não
   * na reabertura do mesmo dia que já estava selecionado.
   */
  function renderizarDetalhe(dia, forcarAtualizacaoDaSituacao = false) {
    areaDetalhe.replaceChildren();
    if (!dia) return;

    // Redesenhar o mesmo dia (abrir a aba e logo atualizar) reaproveita a consulta em curso.
    if (consultasDoDia.dia !== dia.dia) {
      consultasDoDia.cancelamento.abort();
      consultasDoDia = { dia: dia.dia, cancelamento: new AbortController() };
    }

    const titulo = new Date(`${dia.dia}T00:00:00`).toLocaleDateString('pt-BR', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
    });
    areaDetalhe.append(criarElemento('h3', null, titulo));

    if (!dia.eventos.length) {
      areaDetalhe.append(criarElemento('p', 'texto-auxiliar', 'Nenhum evento neste dia.'));
      return;
    }

    for (const evento of dia.eventos) {
      const linha = criarElemento('div', 'linha-recurso');
      const informacoes = criarElemento('div', 'recurso-info');
      const horario =
        evento.allday === 'S'
          ? 'Dia todo'
          : `${evento.inicio.slice(11, 16)}–${evento.fim.slice(11, 16)}`;
      const tituloDoEvento = evento.nomeparc
        ? `${evento.codparc ?? ''} - ${evento.nomeparc}`
        : evento.descrlonga || evento.descrabrev || '(sem título)';
      const descricaoCompleta = evento.descrlonga || evento.descrabrev;

      if (evento.nomeparc) {
        const linhaNome = criarElemento('div', 'linha-horario-situacao');
        linhaNome.append(criarTituloDoEvento(evento, tituloDoEvento));
        linhaNome.append(criarBotaoDeVinculoDeCliente(evento, () => renderizarDetalhe(dia, true)));
        if (evento.codparc && !estado.terceiro) {
          linhaNome.append(criarBotaoDeCobrancaDoEvento(evento, dia.dia));
        }
        informacoes.append(linhaNome);
      } else {
        informacoes.append(criarElemento('p', 'recurso-nome', tituloDoEvento));
      }
      if (descricaoCompleta && descricaoCompleta !== tituloDoEvento) {
        informacoes.append(criarElemento('p', 'texto-auxiliar', descricaoCompleta));
      }

      const linhaHorario = criarElemento('div', 'linha-horario-situacao');
      linhaHorario.append(criarElemento('span', 'texto-auxiliar', horario));
      informacoes.append(linhaHorario);

      if (evento.codparc) {
        // O dia certo pra checar é o dia sendo VISTO no calendário, não o de
        // início do evento — um evento de período (férias, semana inteira)
        // aparece em todo dia que cobre, e cada um tem sua própria situação.
        anexarSituacaoDoEvento(
          linhaHorario,
          evento,
          dia.dia,
          forcarAtualizacaoDaSituacao,
          consultasDoDia.cancelamento.signal,
        );
      }

      const blocoDaDs = criarBlocoDaDsDoEvento(evento);
      if (blocoDaDs) informacoes.append(blocoDaDs);

      linha.append(informacoes);
      areaDetalhe.append(linha);
    }
  }

  /** Busca os eventos do mês em exibição e redesenha a grade — sem consulta ao vivo. */
  async function carregar() {
    limparErro(erro);
    rotuloMes.textContent = nomeDoMes(estadoWidget.mes);
    areaCalendario.replaceChildren(criarElemento('p', 'texto-auxiliar', 'Carregando…'));
    areaDetalhe.replaceChildren();

    const { de, ate } = limitesDoMesCliente(estadoWidget.mes);
    try {
      const [eventos] = await Promise.all([buscarEventos(de, ate), carregarDecisoesDeCobranca()]);
      const grade = criarGradeMensalDeEventos(estadoWidget.mes, eventos);
      areaCalendario.replaceChildren(criarGradeDoCalendario(grade, celula));
      status.textContent = eventos.length
        ? `${eventos.length} evento(s) neste mês.`
        : 'Nenhum evento neste mês.';

      // Reabre no dia selecionado antes (ou hoje, na primeira vez) — a borda
      // verde da célula já sai marcada nele, via `celula`.
      const diaSelecionado =
        grade.find((dia) => dia.dia === estadoWidget.diaSelecionado) ??
        grade.find((dia) => dia.hoje);
      if (diaSelecionado) {
        renderizarDetalhe(diaSelecionado);
      }
    } catch (erroDeCarga) {
      areaCalendario.replaceChildren();
      status.textContent = '';
      exibirErro(erro, erroDeCarga.message);
    }
  }

  async function mudarMes(passo) {
    estadoWidget.mes = deslocarMes(estadoWidget.mes, passo);
    if (aoMudarMes) {
      await aoMudarMes(estadoWidget.mes);
    } else {
      await carregar();
    }
  }

  return {
    elemento,
    carregar,
    elementoErro: erro,
    elementoStatus: status,
    get mes() {
      return estadoWidget.mes;
    },
    get diaSelecionado() {
      return estadoWidget.diaSelecionado;
    },
    /** Leva a grade ao dia (`YYYY-MM-DD`), já selecionado, sem recarregar. */
    selecionarDia(dia) {
      estadoWidget.mes = dia.slice(0, 7);
      estadoWidget.diaSelecionado = dia;
    },
  };
}

/** Discreto, ao lado do botão de atualizar — sem hora nunca importado ainda. */
function renderizarUltimaAtualizacaoDaAgenda(importadoEm) {
  elementos.ultimaAtualizacaoAgenda.textContent = importadoEm
    ? `Atualizado em ${new Date(importadoEm).toLocaleString('pt-BR')}`
    : '';
}

/**
 * O widget da aba Agenda do topo: todos os eventos do snapshot, sem recorte de cliente.
 * Ao trocar de mês a grade mostra na hora o que já está no snapshot local e a consulta ao
 * vivo roda em segundo plano — sem tela de espera bloqueando a navegação entre meses.
 */
const widgetAgendaGeral = criarWidgetDeAgenda({
  buscarEventos: async (de, ate) => {
    const [{ eventos }, estadoDoSnapshot] = await Promise.all([
      api.eventosDaAgenda(de, ate),
      api.estadoAgenda(),
    ]);
    renderizarUltimaAtualizacaoDaAgenda(estadoDoSnapshot.importadoEm);
    return eventos;
  },
  aoMudarMes: async () => {
    await widgetAgendaGeral.carregar();
    void atualizarAgendaGeral();
  },
});

/**
 * Consulta ao vivo o mês em exibição e recarrega a grade. Não apaga o que já estava em
 * cache: a grade continua visível enquanto atualiza, e um erro deixa o cache no lugar em
 * vez de esvaziar a tela.
 */
async function atualizarAgendaGeral() {
  limparErro(widgetAgendaGeral.elementoErro);
  elementos.avisoShellAgenda.hidden = true;
  elementos.botaoAtualizarAgenda.disabled = true;
  const statusAntes = widgetAgendaGeral.elementoStatus.textContent;
  widgetAgendaGeral.elementoStatus.textContent = 'Atualizando…';

  const { de, ate } = limitesDoMesCliente(widgetAgendaGeral.mes);
  try {
    await comCarregamentoNaArea(widgetAgendaGeral.elemento, async () => {
      // Abrir a aba, trocar o mês, Atualizar e criar ocorrência são cliques: com a sessão
      // caída, a janela de login abre. A agenda do cadastro do cliente não abre janela.
      await api.consultarAgenda(de, ate, true);
      await widgetAgendaGeral.carregar();
    });
  } catch (erro) {
    if (erro.shellIndisponivel) {
      elementos.avisoShellAgenda.hidden = false;
    }
    exibirErroComConfiguracao(widgetAgendaGeral.elementoErro, erro);
    widgetAgendaGeral.elementoStatus.textContent = statusAntes ?? '';
  } finally {
    elementos.botaoAtualizarAgenda.disabled = false;
  }
}

/**
 * Lançar ocorrência de agenda (férias, folga, atestado...) direto no ERP, pela janela
 * oculta do aplicativo. Sempre para o usuário logado no SankhyaOm: o modal mostra quem é,
 * e sem identificá-lo o botão Lançar fica travado com o motivo à vista.
 */
async function abrirModalDeOcorrencia() {
  limparErro(elementos.erroOcorrencia);
  elementos.botaoSalvarOcorrencia.disabled = true;
  const dia = widgetAgendaGeral.diaSelecionado ?? dataIsoDeHoje();
  elementos.campoInicioOcorrencia.value = `${dia}T08:00`;
  elementos.campoFimOcorrencia.value = `${dia}T18:00`;
  elementos.campoObservacaoOcorrencia.value = '';
  elementos.usuarioOcorrencia.textContent = 'Identificando o usuário logado no SankhyaOm…';
  elementos.modalOcorrencia.showModal();

  try {
    if (!elementos.campoMotivoOcorrencia.options.length) {
      const { motivos } = await api.motivosDeOcorrencia();
      elementos.campoMotivoOcorrencia.replaceChildren(
        ...motivos.map((m) => new Option(m.rotulo, m.valor)),
      );
      elementos.campoMotivoOcorrencia.value = '15';
    }
    const usuario = await api.usuarioDaOcorrencia();
    if (usuario.codusuConfigurado && usuario.codusuConfigurado !== usuario.codusu) {
      elementos.usuarioOcorrencia.textContent = 'Lançamento bloqueado.';
      exibirErro(
        elementos.erroOcorrencia,
        `O login salvo do SankhyaOm é de ${usuario.nomeusu} (${usuario.codusu}), mas o seu código ` +
          `de usuário configurado é ${usuario.codusuConfigurado}. A ocorrência só pode ser lançada ` +
          'para você mesmo — confira as Sankhya ID.',
      );
      return;
    }
    elementos.usuarioOcorrencia.textContent = `Para ${usuario.nomeusu} (${usuario.codusu}), direto no SankhyaOm.`;
    elementos.botaoSalvarOcorrencia.disabled = false;
  } catch (erro) {
    elementos.usuarioOcorrencia.textContent =
      'Não foi possível identificar o usuário do SankhyaOm.';
    exibirErro(
      elementos.erroOcorrencia,
      erro.shellIndisponivel
        ? 'Lançar ocorrência precisa do aplicativo HUB SNK aberto, com o login do SankhyaOm salvo.'
        : erro.message,
    );
  }
}

async function salvarOcorrencia(evento) {
  evento.preventDefault();
  limparErro(elementos.erroOcorrencia);
  const inicio = elementos.campoInicioOcorrencia.value;
  const fim = elementos.campoFimOcorrencia.value;
  if (!inicio || !fim) {
    exibirErro(elementos.erroOcorrencia, 'Informe a data inicial e a final.');
    return;
  }
  if (fim <= inicio) {
    exibirErro(elementos.erroOcorrencia, 'A data final tem que ser depois da inicial.');
    return;
  }

  await comBotaoOcupado(elementos.botaoSalvarOcorrencia, 'Lançando…', () =>
    comModalTravado(elementos.modalOcorrencia, elementos.botaoCancelarOcorrencia, async () => {
      try {
        const { mensagem } = await api.lancarOcorrencia({
          inicio,
          fim,
          motivo: elementos.campoMotivoOcorrencia.value,
          observacao: elementos.campoObservacaoOcorrencia.value,
        });
        elementos.modalOcorrencia.close();
        exibirAviso(mensagem);
        // Leva a grade ao início da ocorrência e busca o mês ao vivo, para ela aparecer.
        widgetAgendaGeral.selecionarDia(inicio.slice(0, 10));
        await atualizarAgendaGeral();
      } catch (erro) {
        exibirErroDoModal(elementos.modalOcorrencia, elementos.erroOcorrencia, erro.message);
      }
    }),
  );
}

/**
 * Um anúncio só: com o modal aberto, o erro fica no formulário (`role=alert`); se ele já
 * foi fechado (Esc escapou da trava), vai para o aviso.
 */
function exibirErroDoModal(modal, elementoDeErro, mensagem) {
  if (modal.open) {
    exibirErro(elementoDeErro, mensagem);
  } else {
    exibirAviso(mensagem, 'erro');
  }
}

/**
 * Enquanto a requisição do modal roda, Cancelar e Esc não o fecham: o erro que viesse
 * depois ficaria num formulário que ninguém vê mais.
 */
async function comModalTravado(modal, botaoCancelar, acao) {
  const impedirEsc = (evento) => evento.preventDefault();
  modal.addEventListener('cancel', impedirEsc);
  botaoCancelar.disabled = true;
  try {
    return await acao();
  } finally {
    modal.removeEventListener('cancel', impedirEsc);
    botaoCancelar.disabled = false;
  }
}

/* ------------------------------ Lançar OS -------------------------------- */

/** Dia todo ou evento de vários dias: o horário comercial, que o usuário ajusta. */
const HORARIO_PADRAO_DA_OS = { inicio: '09:00', fim: '18:00' };
/** Acima de seis horas, o dia já tem almoço: o intervalo começa em uma hora. */
const MINUTOS_SEM_INTERVALO = 360;

function minutosDoHorario(hora) {
  return Number(hora.slice(0, 2)) * MINUTOS_POR_HORA + Number(hora.slice(3, 5));
}

/** Início e fim da OS a partir do evento da agenda (`inicio`/`fim` em `YYYY-MM-DD HH:MM:SS`). */
function horarioDaOsPeloEvento(evento, dia) {
  const doMesmoDia = evento.inicio.slice(0, 10) === dia && evento.fim.slice(0, 10) === dia;
  if (evento.allday === 'S' || !doMesmoDia) return HORARIO_PADRAO_DA_OS;
  return { inicio: evento.inicio.slice(11, 16), fim: evento.fim.slice(11, 16) };
}

let aoLancarOs = null;
let lancamentoDeOsEmAndamento = null;

function abrirModalDeLancarOs(evento, dia, aoConcluir) {
  limparErro(elementos.erroLancarOs);
  const { inicio, fim } = horarioDaOsPeloEvento(evento, dia);
  const duracao = minutosDoHorario(fim) - minutosDoHorario(inicio);
  elementos.descricaoLancarOs.textContent =
    `${formatarDiaDeOs(dia)} · ${evento.nomeparc || evento.codparc}. ` +
    'Lançada no Experience sobre a tarefa aberta do dia, em nome do usuário da sessão.';
  elementos.campoInicioOs.value = inicio;
  elementos.campoFimOs.value = fim;
  elementos.campoIntervaloOs.value = duracao > MINUTOS_SEM_INTERVALO ? '01:00' : '00:00';
  elementos.campoTipoOs.value = 'CONFORMIDADE';
  elementos.campoTarefasOs.value = '';
  elementos.campoAceiteOs.checked = false;
  elementos.botaoSalvarLancarOs.disabled = false;
  lancamentoDeOsEmAndamento = { codparc: evento.codparc, dia };
  aoLancarOs = aoConcluir;
  elementos.modalLancarOs.showModal();
  elementos.campoTarefasOs.focus();
}

async function salvarLancamentoDeOs(evento) {
  evento.preventDefault();
  limparErro(elementos.erroLancarOs);
  if (!elementos.campoTarefasOs.value.trim()) {
    exibirErro(elementos.erroLancarOs, 'Descreva as tarefas realizadas.', elementos.campoTarefasOs);
    return;
  }

  await comBotaoOcupado(elementos.botaoSalvarLancarOs, 'Lançando…', () =>
    comModalTravado(elementos.modalLancarOs, elementos.botaoCancelarLancarOs, async () => {
      try {
        const { numeroOs, avisoDoAceite } = await api.lancarOs({
          ...lancamentoDeOsEmAndamento,
          horaInicio: elementos.campoInicioOs.value,
          horaFim: elementos.campoFimOs.value,
          intervalo: elementos.campoIntervaloOs.value,
          tipo: elementos.campoTipoOs.value,
          tarefasRealizadas: elementos.campoTarefasOs.value,
          enviarParaAceite: elementos.campoAceiteOs.checked,
        });
        elementos.modalLancarOs.close();
        exibirAviso(
          avisoDoAceite
            ? `OS nº ${numeroOs} lançada. ${avisoDoAceite}`
            : `OS nº ${numeroOs} lançada.`,
          avisoDoAceite ? 'erro' : 'sucesso',
        );
        await aoLancarOs?.();
      } catch (erro) {
        exibirErroDoModal(elementos.modalLancarOs, elementos.erroLancarOs, erro.message);
      }
    }),
  );
}

/* ---------------------------------- OS ------------------------------------ */

/** `YYYY-MM-DD` -> `DD/MM/YYYY`. Vazio (OS sem data de conclusão) vira travessão. */
function formatarDiaDeOs(dia) {
  if (!dia) return '—';
  const [ano, mes, diaDoMes] = dia.split('-');
  return `${diaDoMes}/${mes}/${ano}`;
}

const MINUTOS_POR_HORA = 60;

/* `diff_time` do Experience: `HH:MM`, com as horas podendo passar de 24 e segundos opcionais. */
const FORMATO_DE_HORAS_DA_OS = /^(\d+):(\d{2})(?::\d{2})?$/;

/** `'08:30'` -> 510. Vazio ou fora do formato vale 0: a OS fica fora da soma, sem inventar horas. */
function minutosDasHoras(horas) {
  const partes = FORMATO_DE_HORAS_DA_OS.exec(horas?.trim() ?? '');
  if (!partes) return 0;
  return Number(partes[1]) * MINUTOS_POR_HORA + Number(partes[2]);
}

/** 8400 -> `'140:00'`: total do mês, sem virar dias. */
function formatarMinutosComoHoras(minutos) {
  const horas = Math.floor(minutos / MINUTOS_POR_HORA);
  const resto = String(minutos % MINUTOS_POR_HORA).padStart(2, '0');
  return `${String(horas).padStart(2, '0')}:${resto}`;
}

/* OS sem status no Experience: agrupada à parte, com um nome legível no agrupador. */
const STATUS_DE_OS_VAZIO = 'Sem status';

/*
 * Posição na paleta `.cor-status-N` do styles.css. Os status conhecidos têm cor de estado
 * (0 = verde, 1 = azul); os demais são categorias e ficam nas cores 4 a 6, para âmbar e
 * vermelho continuarem querendo dizer atenção e erro.
 */
const CORES_FIXAS_DOS_STATUS_DE_OS = new Map([
  ['Concluído', 0],
  ['Gerado', 1],
]);
const CORES_DE_CATEGORIA_DE_STATUS = [4, 5, 6];

function statusDaOs(item) {
  return item.statusAceite || STATUS_DE_OS_VAZIO;
}

/** Mais recente primeiro: dia de conclusão e, no mesmo dia, horário de início. Sem data vai para o fim. */
function ordenarOsDaMaisRecente(itens) {
  const chaveDeOrdem = (item) => `${item.dia || '0000-00-00'} ${item.horaInicio}`;
  return [...itens].sort((a, b) => chaveDeOrdem(b).localeCompare(chaveDeOrdem(a)));
}

/** Quantidade de OS de cada status, com os status em ordem alfabética. */
function contarOsPorStatus(itens) {
  const contagens = new Map();
  for (const item of itens) {
    const status = statusDaOs(item);
    contagens.set(status, (contagens.get(status) ?? 0) + 1);
  }
  return new Map([...contagens].sort(([a], [b]) => a.localeCompare(b, 'pt-BR')));
}

/**
 * Classe de cor de cada status. Os conhecidos têm cor fixa; os demais pegam as cores
 * livres na ordem recebida, para dois status do mesmo mês não saírem com a mesma cor.
 */
function atribuirCoresAosStatus(statuses) {
  const livres = CORES_DE_CATEGORIA_DE_STATUS;
  let proximaLivre = 0;

  const cores = new Map();
  for (const status of statuses) {
    const indice =
      CORES_FIXAS_DOS_STATUS_DE_OS.get(status) ?? livres[proximaLivre++ % livres.length];
    cores.set(status, `cor-status-${indice}`);
  }
  return cores;
}

/** Selo do status de uma OS: a cor fica no ponto, o texto segue legível em qualquer tema. */
function criarSeloDeStatusDeOs(status, classeDeCor) {
  const selo = criarElemento('span', `selo-situacao selo-status-os ${classeDeCor}`);
  selo.append(criarElemento('span', 'ponto-status'), criarElemento('span', null, status));
  return selo;
}

/** Botão de um status: marcado, filtra a lista por ele; vários podem estar marcados. */
function criarAgrupadorDeStatus({ status, quantidade, classeDeCor, marcado, aoAlternar }) {
  const classes = `agrupador-status ${classeDeCor}${marcado ? ' ativo' : ''}`;
  const botao = criarBotao(classes, undefined, aoAlternar);
  botao.setAttribute('aria-pressed', String(marcado));
  botao.title = marcado ? `Parar de filtrar por ${status}` : `Mostrar as OS ${status}`;
  botao.append(
    criarElemento('span', 'ponto-status'),
    criarElemento('span', null, status),
    criarElemento('span', 'opcao-contagem', String(quantidade)),
  );
  return botao;
}

/** Uma OS na lista: número + tipo, empresa/descrição, e uma linha de detalhes. */
function criarLinhaDeOs(item, classeDeCor) {
  const linha = criarElemento('div', 'linha-recurso');
  const informacoes = criarElemento('div', 'recurso-info');

  const linhaTitulo = criarElemento('div', 'linha-horario-situacao');
  linhaTitulo.append(
    criarElemento('p', 'recurso-nome', `OS ${item.numeroSankhya || '(sem número)'} · ${item.tipo}`),
  );
  if (item.statusAceite) {
    linhaTitulo.append(criarSeloDeStatusDeOs(item.statusAceite, classeDeCor));
  }
  informacoes.append(linhaTitulo);

  if (item.empresa) {
    informacoes.append(criarElemento('p', 'texto-auxiliar', item.empresa));
  }
  if (item.erro) {
    informacoes.append(criarElemento('p', 'erro-formulario', item.erro));
  }
  if (item.observacoes) {
    informacoes.append(
      criarElemento('p', 'texto-auxiliar', `Tarefas realizadas: ${item.observacoes}`),
    );
  }

  const detalhes = [
    `Concluída em: ${formatarDiaDeOs(item.dia)}`,
    item.horaInicio && item.horaFim && `Horário: ${item.horaInicio}–${item.horaFim}`,
    item.intervalo && `Intervalo: ${item.intervalo}`,
    item.horasFeitas && `Horas: ${item.horasFeitas}`,
    item.horasExcedidas && 'Horas excedidas',
    item.etapa && `Etapa: ${item.etapa}`,
    item.processos && `Processos: ${item.processos}`,
    item.pedido && `Pedido: ${item.pedido}`,
    item.coordenador && `Coordenador: ${item.coordenador}`,
    item.statusNumeroSankhya && `Status Sankhya: ${item.statusNumeroSankhya}`,
  ].filter(Boolean);
  informacoes.append(criarElemento('p', 'texto-auxiliar', detalhes.join(' • ')));

  linha.append(informacoes);
  return linha;
}

/**
 * Widget da aba OS: navegação de mês (sem calendário — só a lista) e busca ao vivo no
 * Sankhya Experience a cada mês trocado ou "atualizar". Reusado na aba OS do topo (todas
 * as OS do usuário) e na aba OS do cadastro do cliente (recortadas pro cliente) — a
 * diferença é de onde vêm os itens (`buscarOs`).
 */
function criarWidgetDeOs({ buscarOs, aoErro, mesInicial = mesAtualIso() }) {
  /* `statusFiltrados` vazio mostra tudo; a seleção sobrevive à troca de mês. */
  const estadoWidget = { mes: mesInicial, itens: [], statusFiltrados: new Set() };

  const rotuloMes = criarElemento('span', 'rotulo-mes-calendario');
  const navegacao = criarElemento('div', 'navegacao-calendario');
  navegacao.append(
    criarBotao('btn tiny ghost', '‹', () => mudarMes(-1)),
    rotuloMes,
    criarBotao('btn tiny ghost', '›', () => mudarMes(1)),
  );

  const agrupadores = criarElemento('div', 'agrupadores-status');
  agrupadores.setAttribute('role', 'group');
  agrupadores.setAttribute('aria-label', 'Filtrar as OS pelo status');
  const status = criarElemento('p', 'texto-auxiliar totais-os');
  const barra = criarElemento('div', 'barra-os');
  barra.append(agrupadores, status);

  const erro = criarElemento('p', 'erro-formulario');
  erro.hidden = true;
  const lista = criarElemento('div', 'lista-os');

  const elemento = criarElemento('div', 'secao-agenda-geral');
  elemento.append(erro, navegacao, barra, lista);

  function alternarStatus(statusDoAgrupador) {
    const filtrados = estadoWidget.statusFiltrados;
    if (!filtrados.delete(statusDoAgrupador)) {
      filtrados.add(statusDoAgrupador);
    }
    renderizarItens();
  }

  /* Contador e horas somam só as OS visíveis; os agrupadores contam o mês inteiro. */
  function renderizarItens() {
    const { itens, statusFiltrados } = estadoWidget;
    const contagens = contarOsPorStatus(itens);
    const cores = atribuirCoresAosStatus(contagens.keys());
    const visiveis = statusFiltrados.size
      ? itens.filter((item) => statusFiltrados.has(statusDaOs(item)))
      : itens;

    agrupadores.replaceChildren(
      ...[...contagens].map(([statusDoAgrupador, quantidade]) =>
        criarAgrupadorDeStatus({
          status: statusDoAgrupador,
          quantidade,
          classeDeCor: cores.get(statusDoAgrupador),
          marcado: statusFiltrados.has(statusDoAgrupador),
          aoAlternar: () => alternarStatus(statusDoAgrupador),
        }),
      ),
    );
    const minutosLancados = visiveis.reduce(
      (total, item) => total + minutosDasHoras(item.horasFeitas),
      0,
    );
    status.textContent = itens.length
      ? `${visiveis.length} OS neste mês · ${formatarMinutosComoHoras(minutosLancados)} horas lançadas.`
      : 'Nenhuma OS neste mês.';
    lista.replaceChildren(
      ...visiveis.map((item) => criarLinhaDeOs(item, cores.get(statusDaOs(item)))),
    );
  }

  /* Status marcado que não existe no mês novo sai da seleção: senão a lista viria vazia. */
  function descartarStatusAusentes() {
    const presentes = new Set(estadoWidget.itens.map(statusDaOs));
    for (const statusMarcado of estadoWidget.statusFiltrados) {
      if (!presentes.has(statusMarcado)) {
        estadoWidget.statusFiltrados.delete(statusMarcado);
      }
    }
  }

  async function carregar() {
    limparErro(erro);
    rotuloMes.textContent = nomeDoMes(estadoWidget.mes);
    lista.replaceChildren(criarElemento('p', 'texto-auxiliar', 'Carregando…'));

    const { de, ate } = limitesDoMesCliente(estadoWidget.mes);
    try {
      const itens = await comCarregamentoNaArea(elemento, () => buscarOs(de, ate));
      estadoWidget.itens = ordenarOsDaMaisRecente(itens);
      descartarStatusAusentes();
      renderizarItens();
    } catch (erroDeCarga) {
      estadoWidget.itens = [];
      agrupadores.replaceChildren();
      lista.replaceChildren();
      status.textContent = '';
      exibirErroComConfiguracao(erro, erroDeCarga);
      aoErro?.(erroDeCarga);
    }
  }

  async function mudarMes(passo) {
    estadoWidget.mes = deslocarMes(estadoWidget.mes, passo);
    await carregar();
  }

  return {
    elemento,
    carregar,
    elementoErro: erro,
    elementoStatus: status,
    get mes() {
      return estadoWidget.mes;
    },
  };
}

function renderizarUltimaAtualizacaoDeOs(buscadoEm) {
  elementos.ultimaAtualizacaoOs.textContent = buscadoEm
    ? `Atualizado em ${new Date(buscadoEm).toLocaleString('pt-BR')}`
    : '';
}

/** O widget da aba OS do topo: todas as OS do usuário, somando os clientes com parceiro vinculado. */
const widgetOsGeral = criarWidgetDeOs({
  buscarOs: async (de, ate) => {
    const { itens, buscadoEm } = await api.consultarOsGeral(de, ate);
    renderizarUltimaAtualizacaoDeOs(buscadoEm);
    return itens;
  },
  aoErro: (erro) => {
    elementos.avisoShellOs.hidden = !erro.shellIndisponivel;
  },
});

async function atualizarOsGeral() {
  elementos.avisoShellOs.hidden = true;
  await comBotaoOcupado(elementos.botaoAtualizarOs, null, () => widgetOsGeral.carregar());
}

/* ----------------------------- Resumo do dia ------------------------------ */

/*
 * O que pede atenção hoje, junto numa tela: agenda, lembretes, repositórios com pendência
 * grave e versão nova. Só lê o que o painel já tem ou consulta barato (snapshot local,
 * lembretes, situação Git em cache no servidor): nada aqui vai ao Experience, ao ERP nem
 * às bases dos clientes.
 */

/*
 * Chave das notificações do alerta da agenda: `agenda:<dia>:<nuevento>`, mais `#<momento>`
 * quando o alerta repete o aviso (verificadorDaAgendaDoDia.ts).
 */
const PREFIXO_DAS_NOTIFICACOES_DA_AGENDA = 'agenda:';
const SEPARADOR_DA_REPETICAO_DO_ALERTA = '#';

/* Resumo mais recente pedido: um desenho que termina depois de outro mais novo é descartado. */
let geracaoDoResumo = 0;

function criarSecaoDoResumo(titulo, linhas, mensagemVazia) {
  const secao = criarElemento('div', 'secao-recursos');
  const cabecalho = criarElemento('div', 'secao-cabecalho');
  cabecalho.append(criarElemento('h3', null, titulo));
  secao.append(cabecalho);
  if (linhas.length === 0) {
    secao.append(criarElemento('p', 'secao-vazia', mensagemVazia));
    return secao;
  }
  const lista = criarElemento('div', 'lista-recursos');
  lista.append(...linhas);
  secao.append(lista);
  return secao;
}

/** Selo de estado com ponto + texto (o ponto repete a cor; o texto é que informa). */
function criarSeloDeEstado(severidade, texto) {
  const selo = criarElemento('span', `selo-situacao ${severidade}`);
  selo.append(criarPontoDeSituacao(severidade), criarElemento('span', null, texto));
  return selo;
}

function criarLinhaDoResumo({ titulo, detalhes, selo, acao }) {
  const informacoes = criarElemento('div', 'recurso-info');
  const linhaTitulo = criarElemento('div', 'linha-horario-situacao');
  linhaTitulo.append(
    typeof titulo === 'string' ? criarElemento('p', 'recurso-nome', titulo) : titulo,
  );
  linhaTitulo.append(...[selo].flat().filter(Boolean));
  informacoes.append(linhaTitulo);
  for (const detalhe of detalhes.filter(Boolean)) {
    informacoes.append(criarElemento('p', 'texto-auxiliar', detalhe));
  }
  const linha = criarElemento('div', 'linha-recurso');
  linha.append(informacoes, acao);
  return linha;
}

/** Dia local (`YYYY-MM-DD`) de um instante ISO: `toISOString` daria o dia em UTC. */
function diaLocalDoInstante(iso) {
  const data = new Date(iso);
  const mes = String(data.getMonth() + 1).padStart(2, '0');
  const dia = String(data.getDate()).padStart(2, '0');
  return `${data.getFullYear()}-${mes}-${dia}`;
}

/**
 * Eventos de hoje que o alerta da agenda já apontou sem tarefa no Experience. Só com o
 * alerta ligado: sem ele, os eventos ficam sem selo, não "com tarefa".
 *
 * Só vale o aviso emitido hoje: o da véspera (próximo dia útil) é anterior à tarefa que
 * pode ter sido criada depois, e a verificação de hoje, que a achou, não emite nada.
 */
function eventosDeHojeSemTarefa(hoje) {
  const prefixo = `${PREFIXO_DAS_NOTIFICACOES_DA_AGENDA}${hoje}:`;
  return new Set(
    estado.notificacoes
      .filter((notificacao) => notificacao.origem === 'agenda')
      .filter((notificacao) => notificacao.chave.startsWith(prefixo))
      .filter((notificacao) => diaLocalDoInstante(notificacao.criadaEm) === hoje)
      .map(
        (notificacao) =>
          notificacao.chave.slice(prefixo.length).split(SEPARADOR_DA_REPETICAO_DO_ALERTA)[0],
      ),
  );
}

/* Mesma identificação que o alerta usa na chave da notificação. */
function identificacaoDoEvento(evento) {
  return String(evento.nuevento ?? `${evento.codparc}-${evento.inicio}`);
}

function criarLinhaDeEventoDoResumo(evento, semTarefa) {
  const titulo = evento.nomeparc
    ? `${evento.codparc ?? ''} - ${evento.nomeparc}`
    : evento.descrlonga || evento.descrabrev || '(sem título)';
  const horario =
    evento.allday === 'S'
      ? 'Dia todo'
      : `${evento.inicio.slice(11, 16)}–${evento.fim.slice(11, 16)}`;
  const descricao = evento.descrlonga || evento.descrabrev;
  return criarLinhaDoResumo({
    titulo: criarTituloDoEvento(evento, titulo),
    detalhes: [horario, descricao !== titulo && descricao],
    selo: [
      semTarefa && criarSeloDeEstado('erro', 'Sem tarefa no Experience'),
      funcionalidadeVisivel('agenda.solicitacoes') &&
        evento.solicitacoes?.length &&
        criarElemento('span', 'selo-situacao', `DS ${evento.solicitacoes[0]}`),
    ],
    acao: criarBotaoDeIcone('btn tiny', ICONES.seta, 'Abrir na Agenda', () =>
      alternarVisualizacao('agenda'),
    ),
  });
}

/* Evento de vários dias (férias, semana de projeto) também é de hoje enquanto durar. */
async function criarSecaoDaAgendaDoResumo(hoje) {
  const [{ eventos }] = await Promise.all([
    api.eventosDaAgenda(hoje, hoje),
    carregarDecisoesDeCobranca(),
  ]);
  const semTarefa = eventosDeHojeSemTarefa(hoje);
  for (const [identificacao, { modo }] of estado.decisoesDeCobranca) {
    if (modo === 'nao-cobrar') semTarefa.delete(identificacao);
  }
  const deHoje = eventos
    .filter((evento) => evento.inicio.slice(0, 10) <= hoje && hoje <= evento.fim.slice(0, 10))
    .sort((a, b) => a.inicio.localeCompare(b.inicio));
  return criarSecaoDoResumo(
    'Agenda de hoje',
    deHoje.map((evento) =>
      criarLinhaDeEventoDoResumo(evento, semTarefa.has(identificacaoDoEvento(evento))),
    ),
    'Nenhum evento hoje na agenda.',
  );
}

/* Ainda vai disparar hoje, ou já disparou hoje. */
function lembreteEhDeHoje(lembrete, hoje) {
  const disparaHoje =
    lembrete.proximoDisparo && diaLocalDoInstante(lembrete.proximoDisparo) === hoje;
  const disparouHoje =
    lembrete.ultimoDisparoEm && diaLocalDoInstante(lembrete.ultimoDisparoEm) === hoje;
  return lembrete.ativo && Boolean(disparaHoje || disparouHoje);
}

async function criarSecaoDosLembretesDoResumo(hoje) {
  const { lembretes } = await api.listarLembretes();
  const deHoje = lembretesOrdenados(
    lembretes.filter((lembrete) => lembreteEhDeHoje(lembrete, hoje)),
  );
  return criarSecaoDoResumo(
    'Lembretes de hoje',
    deHoje.map((lembrete) =>
      criarLinhaDoResumo({
        titulo: resumoDoLembrete(lembrete),
        detalhes: [descreverSituacaoDoLembrete(lembrete), descreverVinculoDoLembrete(lembrete)],
        selo: null,
        acao: criarBotaoDeIcone('btn tiny', ICONES.lapis, 'Editar lembrete', () =>
          abrirModalDeLembrete(lembrete),
        ),
      }),
    ),
    'Nenhum lembrete para hoje.',
  );
}

/* As pendências já vêm do servidor da mais grave para a mais leve. */
function criarLinhaDeRepositorioDoResumo({ cliente, repositorio, situacao }) {
  return criarLinhaDoResumo({
    titulo: `${cliente.nome} › ${nomeDeExibicaoDoRepositorio(repositorio)}`,
    detalhes: situacao.pendencias.map((pendencia) => pendencia.mensagem),
    selo: criarSeloDeEstado(situacao.severidade, ROTULOS_DE_SEVERIDADE[situacao.severidade]),
    acao: criarBotaoDeIcone('btn tiny', ICONES.seta, 'Abrir no cliente', () =>
      abrirClienteDaBusca(cliente.id, 'repositorios'),
    ),
  });
}

/* Todo repositório com alguma pendência, os de gravidade `erro` primeiro. */
function criarSecaoDosRepositoriosDoResumo() {
  const comPendencia = estado.clientes
    .flatMap((cliente) =>
      cliente.repositorios.map((repositorio) => ({
        cliente,
        repositorio,
        situacao: estado.situacoesGit[repositorio.id],
      })),
    )
    .filter(({ situacao }) => situacao?.pendencias.length > 0)
    .sort(
      (a, b) =>
        ORDEM_DE_SEVERIDADE[a.situacao.severidade] - ORDEM_DE_SEVERIDADE[b.situacao.severidade] ||
        a.cliente.nome.localeCompare(b.cliente.nome, 'pt-BR'),
    );
  return criarSecaoDoResumo(
    'Repositórios com pendência',
    comPendencia.map(criarLinhaDeRepositorioDoResumo),
    'Nenhum repositório com pendência.',
  );
}

/* Sem versão nova, a seção nem aparece: não é algo a resolver hoje. */
async function criarSecaoDaVersaoDoResumo() {
  const { atualizacaoDisponivel, ultimaVersao, url } = await api.lerAtualizacao();
  if (!atualizacaoDisponivel) return null;
  const acoes = criarElemento('div', 'recurso-acoes-linha');
  acoes.append(
    criarBotaoDeAtualizarAgora(),
    criarLinkDeIcone('btn tiny', ICONES.seta, 'Ver a versão nova', url),
  );
  return criarSecaoDoResumo(
    'HUB SNK',
    [
      criarLinhaDoResumo({
        titulo: `Versão ${ultimaVersao} disponível`,
        detalhes: ['No aplicativo, ela é baixada sozinha e instalada ao reiniciar.'],
        selo: null,
        acao: acoes,
      }),
    ],
    '',
  );
}

/* Status de aceite da OS terminada no Experience: as demais ainda pedem ação. */
const STATUS_DE_OS_CONCLUIDA = 'Concluído';

/*
 * OS do Resumo, consultadas no Experience. A consulta é lenta (uma chamada de detalhe por
 * OS), então o resultado vale para os redesenhos seguintes e só é buscado de novo quando
 * alguém abre o Resumo. Falha não fica guardada: a próxima vez tenta de novo.
 */
let osDoResumo = null;

function buscarOsDoResumo(renovar) {
  if (osDoResumo && !renovar) return osDoResumo;
  const mesAtual = mesAtualIso();
  const { de } = limitesDoMesCliente(deslocarMes(mesAtual, -1));
  const { ate } = limitesDoMesCliente(mesAtual);
  const consulta = api.consultarOsGeral(de, ate).then(({ itens }) => itens);
  consulta.catch(() => {
    if (osDoResumo === consulta) osDoResumo = null;
  });
  osDoResumo = consulta;
  return consulta;
}

function criarLinhaDeOsDoResumo(item, classeDeCor) {
  const dia = [
    `Dia: ${formatarDiaDeOs(item.dia)}`,
    item.horasFeitas && `Horas: ${item.horasFeitas}`,
  ];
  return criarLinhaDoResumo({
    titulo: `OS ${item.numeroSankhya || '(sem número)'} · ${item.tipo}`,
    detalhes: [item.empresa, dia.filter(Boolean).join(' • '), item.erro],
    selo: criarSeloDeStatusDeOs(statusDaOs(item), classeDeCor),
    acao: criarBotaoDeIcone('btn tiny', ICONES.seta, 'Abrir na aba OS', () =>
      alternarVisualizacao('os'),
    ),
  });
}

async function criarSecaoDasOsDoResumo(renovar) {
  const itens = await buscarOsDoResumo(renovar);
  const naoConcluidas = ordenarOsDaMaisRecente(
    itens.filter((item) => item.statusAceite !== STATUS_DE_OS_CONCLUIDA),
  );
  // Mesmas cores da aba OS: elas saem dos status do período inteiro.
  const cores = atribuirCoresAosStatus(contarOsPorStatus(itens).keys());
  return criarSecaoDoResumo(
    'OS não concluídas (mês atual e anterior)',
    naoConcluidas.map((item) => criarLinhaDeOsDoResumo(item, cores.get(statusDaOs(item)))),
    'Nenhuma OS sem conclusão no mês atual e no anterior.',
  );
}

/*
 * Uma seção que falha mostra o motivo no lugar dela, em texto de erro e com "Tentar de
 * novo", sem derrubar as outras. Carregando e vazio têm cara própria (ver lugarDaSecao).
 */
async function secaoOuErro(descricao, geracao) {
  try {
    return await descricao.carregar();
  } catch (erro) {
    const secao = criarSecaoDoResumo(
      descricao.titulo,
      [],
      `Não foi possível carregar: ${erro.message}`,
    );
    const mensagem = secao.querySelector('.secao-vazia');
    mensagem.classList.add('erro');
    const link = criarLinkDaConfiguracaoDoErro(erro);
    const tentarDeNovo = criarBotao('btn tiny', 'Tentar de novo', () =>
      comBotaoOcupado(tentarDeNovo, 'Carregando…', () => carregarSecaoDoResumo(descricao, geracao)),
    );
    mensagem.append(' ', ...(link ? [link, ' '] : []), tentarDeNovo);
    return secao;
  }
}

/*
 * Seções na ordem da tela. Cada uma some junto com a funcionalidade dela em
 * Configurações › Acessos. `titulo` nulo: a seção só aparece quando tem o que mostrar.
 */
function secoesDoResumo(hoje, renovarOs) {
  return [
    funcionalidadeVisivel('agenda') && {
      chave: 'agenda',
      titulo: 'Agenda de hoje',
      carregar: () => criarSecaoDaAgendaDoResumo(hoje),
    },
    funcionalidadeVisivel('lembretes') && {
      chave: 'lembretes',
      titulo: 'Lembretes de hoje',
      carregar: () => criarSecaoDosLembretesDoResumo(hoje),
    },
    funcionalidadeVisivel('os') && {
      chave: 'os',
      titulo: 'OS não concluídas (mês atual e anterior)',
      carregar: () => criarSecaoDasOsDoResumo(renovarOs),
    },
    funcionalidadeVisivel(FUNCIONALIDADE_GIT) && {
      chave: 'repositorios',
      titulo: 'Repositórios com pendência',
      carregar: async () => criarSecaoDosRepositoriosDoResumo(),
    },
    // A versão nova não é essencial: falha dela (sem internet) não vira aviso.
    {
      chave: 'versao',
      titulo: null,
      carregar: () => criarSecaoDaVersaoDoResumo().catch(() => null),
    },
  ].filter(Boolean);
}

/* Seção de cada chave que está na tela: o redesenho troca uma por uma, sem piscar. */
const secoesMontadasDoResumo = new Map();

function lugarDaSecao({ chave, titulo }) {
  const montada = secoesMontadasDoResumo.get(chave);
  if (montada) return montada;
  if (!titulo) {
    const vazio = criarElemento('div', null);
    secoesMontadasDoResumo.set(chave, vazio);
    return vazio;
  }
  const lugar = criarSecaoDoResumo(titulo, [], 'Carregando…');
  const mensagem = lugar.querySelector('.secao-vazia');
  mensagem.classList.add('carregando');
  mensagem.prepend(criarPontoDeSituacao('verificando'));
  secoesMontadasDoResumo.set(chave, lugar);
  return lugar;
}

async function carregarSecaoDoResumo(descricao, geracao) {
  const { chave } = descricao;
  const secao = (await secaoOuErro(descricao, geracao)) ?? criarElemento('div', null);
  if (geracao !== geracaoDoResumo) return;
  secoesMontadasDoResumo.get(chave)?.replaceWith(secao);
  secoesMontadasDoResumo.set(chave, secao);
}

/**
 * Cada seção aparece quando fica pronta: as OS, que vêm do Experience, não seguram o
 * resto. Enquanto a versão nova de uma seção carrega, a anterior continua na tela.
 *
 * `renovarOs`: busca as OS de novo em vez de reaproveitar a última consulta.
 */
function renderizarResumo({ renovarOs = false } = {}) {
  const geracao = ++geracaoDoResumo;
  const hoje = dataIsoDeHoje();
  elementos.dataDoResumo.textContent = new Date(`${hoje}T00:00:00`).toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
  });
  const secoes = secoesDoResumo(hoje, renovarOs);
  const chavesVisiveis = new Set(secoes.map(({ chave }) => chave));
  for (const chave of secoesMontadasDoResumo.keys()) {
    if (!chavesVisiveis.has(chave)) secoesMontadasDoResumo.delete(chave);
  }
  elementos.mountResumo.replaceChildren(...secoes.map(lugarDaSecao));
  for (const secao of secoes) void carregarSecaoDoResumo(secao, geracao);
}

function renderizarResumoSeVisivel() {
  if (estado.visualizacao === 'resumo') renderizarResumo();
}

function alternarVisualizacao(visualizacao) {
  estado.visualizacao = visualizacao;

  const opcoes = [
    {
      chave: 'resumo',
      botao: elementos.botaoVisualizacaoResumo,
      area: elementos.visualizacaoResumo,
    },
    {
      chave: 'clientes',
      botao: elementos.botaoVisualizacaoClientes,
      area: elementos.visualizacaoClientes,
    },
    {
      chave: 'kanban',
      botao: elementos.botaoVisualizacaoKanban,
      area: elementos.visualizacaoKanban,
    },
    { chave: 'local', botao: elementos.botaoVisualizacaoLocal, area: elementos.visualizacaoLocal },
    {
      chave: 'agenda',
      botao: elementos.botaoVisualizacaoAgenda,
      area: elementos.visualizacaoAgenda,
    },
    { chave: 'os', botao: elementos.botaoVisualizacaoOs, area: elementos.visualizacaoOs },
    {
      chave: 'contatos',
      botao: elementos.botaoVisualizacaoContatos,
      area: elementos.visualizacaoContatos,
    },
    {
      chave: 'lembretes',
      botao: elementos.botaoVisualizacaoLembretes,
      area: elementos.visualizacaoLembretes,
    },
    {
      chave: 'autosync',
      botao: elementos.botaoVisualizacaoAutosync,
      area: elementos.visualizacaoAutosync,
    },
  ];

  for (const { chave, botao, area } of opcoes) {
    const ativa = chave === visualizacao;
    area.hidden = !ativa;
    botao.classList.toggle('ativa', ativa);
    botao.setAttribute('aria-selected', String(ativa));
  }

  if (visualizacao === 'resumo') {
    renderizarResumo({ renovarOs: true });
  }
  if (visualizacao === 'kanban') {
    kanban.mostrarGeral();
  }
  if (visualizacao === 'local') {
    carregarLocal();
  }
  if (visualizacao === 'agenda') {
    // Mostra o snapshot local na hora e atualiza em segundo plano.
    void widgetAgendaGeral.carregar().then(() => atualizarAgendaGeral());
  }
  if (visualizacao === 'os') {
    void widgetOsGeral.carregar();
  }
  if (visualizacao === 'contatos') {
    void recarregarContatos();
  }
  if (visualizacao === 'lembretes') {
    void recarregarLembretes();
  }
  if (visualizacao === 'autosync') {
    void abrirVisualizacaoDoAutosync();
  }
}

function renderizarDetalheVazio() {
  const vazio = criarElemento('div', 'vazio');

  if (estado.clientes.length === 0) {
    const acoes = criarElemento('div', 'vazio-acoes');
    acoes.append(
      criarBotao('btn primario', 'Cadastrar cliente', abrirModalDeCadastro),
      criarBotaoDeImportacao('btn botao-com-icone'),
    );

    vazio.append(
      criarElemento('h2', null, 'Nenhum cliente cadastrado'),
      criarElemento(
        'p',
        null,
        'Cadastre o primeiro cliente ou importe de uma vez os favoritos do navegador e os repositórios já clonados na máquina.',
      ),
      acoes,
    );
  } else {
    vazio.append(
      criarElemento('h2', null, 'Nenhum cliente selecionado'),
      criarElemento('p', null, 'Escolha um cliente na lista à esquerda para ver os detalhes.'),
    );
  }

  elementos.detalhe.replaceChildren(vazio);
}

/** Sem base cadastrada não há o que compartilhar: o botão fica bloqueado e explica o porquê. */
function criarBotaoDeExportacaoDeBases(cliente) {
  const temBase = cliente.bases.length > 0;
  const botao = criarBotaoDeIcone(
    'btn',
    ICONES.compartilhar,
    temBase ? 'Compartilhar informações de bases' : 'Nenhuma base cadastrada para compartilhar',
    () => abrirModalDeExportacao(cliente),
  );
  botao.disabled = !temBase;
  return botao;
}

/**
 * Onde o cursor estava no campo de anotações, ou `null` se ele não tinha o foco.
 *
 * O detalhe é redesenhado do zero em situações que não partem do usuário — a
 * atualização automática do Git, por exemplo. Sem devolver o foco e o cursor, a
 * digitação seria interrompida no meio.
 */
function posicaoDoCursorNasAnotacoes() {
  const campo = document.getElementById(ID_DO_CAMPO_DE_ANOTACOES);
  if (!campo || campo !== document.activeElement) {
    return null;
  }

  return { inicio: campo.selectionStart, fim: campo.selectionEnd };
}

function restaurarCursorNasAnotacoes(posicao) {
  if (!posicao) {
    return;
  }

  const campo = document.getElementById(ID_DO_CAMPO_DE_ANOTACOES);
  if (!campo) {
    return;
  }

  campo.focus();
  campo.setSelectionRange(posicao.inicio, posicao.fim);
}

/*
 * Agenda e OS consultam o Sankhya e o Experience ao montar, e guardam o mês, o dia e o
 * filtro escolhidos. O detalhe é redesenhado a cada tique do Git e a cada base
 * verificada: remontá-las ali repetia as consultas ao vivo dezenas de vezes por minuto e
 * devolvia a tela ao mês corrente. Cada uma é montada uma vez por cliente e reaproveitada.
 *
 * A identidade inclui os nomes porque é por eles que a Agenda e as OS são recortadas:
 * editar o cliente precisa refazer a consulta.
 */
const secoesConsultadasDoDetalhe = { identidade: '', porChave: new Map() };

function identidadeDasConsultasDoCliente(cliente) {
  return [cliente.id, cliente.nome, ...cliente.nomesCompletos].join('\n');
}

function secaoConsultadaDoCliente(cliente, chave, criar) {
  const identidade = identidadeDasConsultasDoCliente(cliente);
  if (secoesConsultadasDoDetalhe.identidade !== identidade) {
    secoesConsultadasDoDetalhe.identidade = identidade;
    secoesConsultadasDoDetalhe.porChave.clear();
  }

  let secao = secoesConsultadasDoDetalhe.porChave.get(chave);
  if (!secao) {
    secao = criar(cliente);
    secoesConsultadasDoDetalhe.porChave.set(chave, secao);
  }
  return secao;
}

function descartarSecoesConsultadasDoDetalhe() {
  secoesConsultadasDoDetalhe.identidade = '';
  secoesConsultadasDoDetalhe.porChave.clear();
}

/**
 * Abas do detalhe do cliente. Trocar de aba só mostra/esconde o que já foi
 * montado — sem chamar `renderizarDetalhe()` de novo, que descartaria o
 * calendário aberto e qualquer outro estado local da aba.
 *
 * Aba oculta em Configurações › Acessos nem é montada, e a marcada `soAoAbrir` só é
 * montada quando aberta: Agenda e OS consultam o servidor ao montar.
 */
function criarAbasDeDetalhe(todasAsAbas) {
  const abas = todasAsAbas.filter((aba) => funcionalidadeVisivel(`cliente.${aba.chave}`));
  const ativaInicial = abas.some((aba) => aba.chave === estado.abaDetalheAtiva)
    ? estado.abaDetalheAtiva
    : abas[0].chave;

  const barra = criarElemento('div', 'abas-modal detalhe-abas');
  barra.setAttribute('role', 'tablist');
  const corpo = criarElemento('div', 'abas-empilhadas detalhe-abas-corpo');

  for (const aba of abas) {
    const painel = criarElemento('div', 'painel-aba');
    painel.dataset.chave = aba.chave;
    painel.hidden = aba.chave !== ativaInicial;
    const montar = () => {
      if (!painel.hasChildNodes()) {
        painel.append(aba.criarConteudo());
      }
    };
    if (!aba.soAoAbrir || aba.chave === ativaInicial) {
      montar();
    }

    const botao = criarBotao(aba.chave === ativaInicial ? 'aba ativa' : 'aba', aba.rotulo, () => {
      estado.abaDetalheAtiva = aba.chave;
      montar();
      for (const filho of barra.children) {
        filho.classList.toggle('ativa', filho.dataset.chave === aba.chave);
      }
      for (const outroPainel of corpo.children) {
        outroPainel.hidden = outroPainel.dataset.chave !== aba.chave;
      }
    });
    botao.setAttribute('role', 'tab');
    botao.dataset.chave = aba.chave;
    barra.append(botao);
    corpo.append(painel);
  }

  const container = criarElemento('div', 'detalhe-abas-container');
  container.append(barra, corpo);
  return container;
}

function renderizarDetalhe() {
  const cliente = clienteSelecionado();
  if (!cliente) {
    renderizarDetalheVazio();
    return;
  }

  const cursorNasAnotacoes = posicaoDoCursorNasAnotacoes();

  const identidade = criarElemento('div', 'detalhe-identidade');
  identidade.append(criarElemento('h2', null, cliente.nome));

  const acoes = criarElemento('div', 'detalhe-acoes');
  acoes.append(
    criarBotaoDeIcone('btn', ICONES.recarregar, 'Recarregar informações do cliente', () =>
      recarregarDetalhe(cliente.id),
    ),
    criarBotaoDeExportacaoDeBases(cliente),
    criarBotaoDeIcone('btn', ICONES.lapis, 'Editar cliente', () => abrirModalDeEdicao(cliente)),
    criarBotaoDeIcone('btn danger', ICONES.lixeira, 'Excluir cliente', () =>
      pedirExclusaoDeCliente(cliente),
    ),
  );

  const cabecalho = criarElemento('div', 'detalhe-cabecalho');
  cabecalho.append(identidade, acoes);

  const secaoGeral = criarElemento('div');
  secaoGeral.append(criarSecaoDeAnotacoes(cliente), criarSecaoDeLinks(cliente));

  const card = criarElemento('div', 'card');
  card.append(
    cabecalho,
    criarAbasDeDetalhe([
      { chave: 'geral', rotulo: 'Geral', criarConteudo: () => secaoGeral },
      { chave: 'bases', rotulo: 'Bases', criarConteudo: () => criarSecaoDeBases(cliente) },
      // Montada só ao abrir: a seção do AutoSync consulta o CLI assim que é criada.
      {
        chave: 'repositorios',
        rotulo: 'Diretórios',
        soAoAbrir: true,
        criarConteudo: () => {
          const secoes = criarElemento('div');
          secoes.append(criarSecaoDeRepositorios(cliente));
          if (funcionalidadeVisivel('cliente.autosync')) {
            secoes.append(
              secaoConsultadaDoCliente(cliente, 'autosync', criarSecaoDoAutosyncDoCliente),
            );
          }
          return secoes;
        },
      },
      {
        chave: 'projetos',
        rotulo: 'Projetos',
        criarConteudo: () => criarSecaoDeProjetos(cliente),
      },
      // O kanban nasceu dentro de Projetos: esconder Projetos esconde ele também.
      ...(funcionalidadeVisivel('cliente.projetos')
        ? [
            {
              chave: 'kanban',
              rotulo: 'Kanban',
              criarConteudo: () => kanban.criarSecaoDoCliente(cliente),
            },
          ]
        : []),
      {
        chave: 'agenda',
        rotulo: 'Agenda',
        soAoAbrir: true,
        criarConteudo: () => secaoConsultadaDoCliente(cliente, 'agenda', criarSecaoDeAgenda),
      },
      {
        chave: 'os',
        rotulo: 'OS',
        soAoAbrir: true,
        criarConteudo: () => secaoConsultadaDoCliente(cliente, 'os', criarSecaoDeOs),
      },
      {
        chave: 'contatos',
        rotulo: 'Contatos',
        criarConteudo: () => criarSecaoDeContatosDoCliente(cliente),
      },
    ]),
  );
  elementos.detalhe.replaceChildren(card);
  restaurarCursorNasAnotacoes(cursorNasAnotacoes);
}

function renderizar() {
  redesenharMantendoFoco(elementos.lista, renderizarLista);
  redesenharMantendoFoco(elementos.detalhe, renderizarDetalhe);
  renderizarIndicadorGitGlobal();
  // Situação Git nova ou cadastro mudado: a seção de repositórios do Resumo acompanha.
  renderizarResumoSeVisivel();
}

/* -------------------------------- formulários ----------------------------- */

/* Campo marcado como inválido por cada elemento de erro: limparErro desfaz a marca. */
const camposInvalidosPorErro = new WeakMap();

function limparErro(elementoDeErro) {
  elementoDeErro.hidden = true;
  elementoDeErro.textContent = '';
  camposInvalidosPorErro.get(elementoDeErro)?.removeAttribute('aria-invalid');
  camposInvalidosPorErro.delete(elementoDeErro);
}

/**
 * Erro no lugar, anunciado ao leitor de tela. Com `campo`, ele é marcado como inválido
 * (até a próxima digitação) e recebe o foco: quem errou cai direto no que corrigir.
 */
function exibirErro(elementoDeErro, mensagem, campo = null) {
  elementoDeErro.textContent = mensagem;
  elementoDeErro.setAttribute('role', 'alert');
  elementoDeErro.hidden = false;
  if (!campo) return;
  camposInvalidosPorErro.get(elementoDeErro)?.removeAttribute('aria-invalid');
  camposInvalidosPorErro.set(elementoDeErro, campo);
  campo.setAttribute('aria-invalid', 'true');
  campo.addEventListener('input', () => campo.removeAttribute('aria-invalid'), { once: true });
  campo.focus();
}

function abrirModalDeCadastro() {
  estado.clienteEmEdicao = null;
  elementos.modalTitulo.textContent = 'Cadastrar cliente';
  elementos.modalSubtitulo.textContent = 'Informe o nome do cliente.';
  elementos.campoNome.value = '';
  preencherNomesCompletos([]);
  limparErro(elementos.erroCliente);
  elementos.modalCliente.showModal();
  elementos.campoNome.focus();
}

function abrirModalDeEdicao(cliente) {
  estado.clienteEmEdicao = cliente;
  elementos.modalTitulo.textContent = 'Editar cliente';
  elementos.modalSubtitulo.textContent = 'Altere o nome do cliente.';
  elementos.campoNome.value = cliente.nome;
  preencherNomesCompletos(cliente.nomesCompletos);
  limparErro(elementos.erroCliente);
  elementos.modalCliente.showModal();
  elementos.campoNome.select();
}

/** Uma linha do cadastro de "Nomes completos": um campo de texto e um botão de remover. */
function criarLinhaDeNomeCompleto(valor) {
  const linha = criarElemento('div', 'linha-nome-completo');

  const campo = criarElemento('input');
  campo.type = 'text';
  campo.value = valor;
  campo.maxLength = 120;
  campo.autocomplete = 'off';
  campo.spellcheck = false;
  campo.placeholder = 'Ex.: Indústria Alfa Ltda';
  campo.setAttribute('aria-label', 'Nome completo');

  const remover = criarBotaoDeIcone('btn tiny danger', ICONES.lixeira, 'Remover nome', () =>
    linha.remove(),
  );

  linha.append(campo, remover);
  return linha;
}

function adicionarLinhaDeNomeCompleto(valor) {
  const linha = criarLinhaDeNomeCompleto(valor);
  elementos.listaNomesCompletosCliente.append(linha);
  return linha;
}

function preencherNomesCompletos(nomes) {
  elementos.listaNomesCompletosCliente.replaceChildren();
  for (const nome of nomes) {
    adicionarLinhaDeNomeCompleto(nome);
  }
}

function buscarCampoDeNomeCompletoVazio() {
  return [...elementos.listaNomesCompletosCliente.querySelectorAll('input')].find(
    (campo) => !campo.value.trim(),
  );
}

/** Linha em branco é descartada: é o que sobra de um "Adicionar nome" desistido. */
function lerNomesCompletosDoFormulario() {
  const valores = [...elementos.listaNomesCompletosCliente.querySelectorAll('input')]
    .map((campo) => campo.value.trim())
    .filter(Boolean);
  return [...new Set(valores)];
}

async function salvarCliente(evento) {
  evento.preventDefault();

  const nome = elementos.campoNome.value.trim();
  if (!nome) {
    exibirErro(elementos.erroCliente, 'Informe o nome do cliente.', elementos.campoNome);
    return;
  }

  const nomesCompletos = lerNomesCompletosDoFormulario();
  if (nomesCompletos.length > MAXIMO_DE_NOMES_COMPLETOS) {
    exibirErro(
      elementos.erroCliente,
      `No máximo ${MAXIMO_DE_NOMES_COMPLETOS} nomes completos por cliente.`,
    );
    return;
  }

  limparErro(elementos.erroCliente);
  await comBotaoOcupado(elementos.botaoSalvarCliente, 'Salvando…', async () => {
    try {
      const emEdicao = estado.clienteEmEdicao;
      let cliente = emEdicao ? await api.atualizar(emEdicao.id, nome) : await api.criar(nome);
      // São duas gravações: se a dos nomes falhar, o cliente já existe, e salvar de novo
      // precisa atualizá-lo em vez de cadastrar um segundo.
      estado.clienteEmEdicao = cliente;

      cliente = await api.salvarNomesCompletos(cliente.id, nomesCompletos);

      estado.idSelecionado = cliente.id;
      await recarregarClientes();
      elementos.modalCliente.close();
      exibirAviso(emEdicao ? 'Cliente atualizado.' : 'Cliente cadastrado.');
    } catch (erro) {
      exibirErro(elementos.erroCliente, erro.message);
    }
  });
}

function abrirModalDeCadastroDeProjeto(cliente) {
  estado.clienteDoProjetoEmEdicao = cliente;
  estado.projetoEmEdicao = null;
  elementos.modalProjetoTitulo.textContent = 'Cadastrar projeto';
  elementos.modalProjetoSubtitulo.textContent = `Cliente: ${cliente.nome}`;
  elementos.campoNomeProjeto.value = '';
  limparErro(elementos.erroProjeto);
  elementos.modalProjeto.showModal();
  elementos.campoNomeProjeto.focus();
}

function abrirModalDeEdicaoDeProjeto(cliente, projeto) {
  estado.clienteDoProjetoEmEdicao = cliente;
  estado.projetoEmEdicao = projeto;
  elementos.modalProjetoTitulo.textContent = 'Editar projeto';
  elementos.modalProjetoSubtitulo.textContent = `Cliente: ${cliente.nome}`;
  elementos.campoNomeProjeto.value = projeto.nome;
  limparErro(elementos.erroProjeto);
  elementos.modalProjeto.showModal();
  elementos.campoNomeProjeto.select();
}

async function salvarProjeto(evento) {
  evento.preventDefault();

  const nome = elementos.campoNomeProjeto.value.trim();
  if (!nome) {
    exibirErro(elementos.erroProjeto, 'Informe o nome do projeto.', elementos.campoNomeProjeto);
    return;
  }

  limparErro(elementos.erroProjeto);
  await comBotaoOcupado(elementos.botaoSalvarProjeto, 'Salvando…', async () => {
    try {
      const cliente = estado.clienteDoProjetoEmEdicao;
      const emEdicao = estado.projetoEmEdicao;

      if (emEdicao) {
        await api.atualizarProjeto(cliente.id, emEdicao.id, { nome });
      } else {
        await api.adicionarProjeto(cliente.id, { nome });
      }

      await recarregarClientes();
      elementos.modalProjeto.close();
      exibirAviso(emEdicao ? 'Projeto atualizado.' : 'Projeto cadastrado.');
    } catch (erro) {
      exibirErro(elementos.erroProjeto, erro.message);
    }
  });
}

/** Toggle genérico de mostrar/ocultar senha, reaproveitado pelos dois campos de token. */
function definirVisibilidadeDoCampo(campo, botao, visivel) {
  const rotulo = visivel ? 'Ocultar' : 'Mostrar';

  campo.type = visivel ? 'text' : 'password';
  botao.replaceChildren(criarIcone(visivel ? ICONES.olhoFechado : ICONES.olho));
  botao.title = rotulo;
  botao.setAttribute('aria-label', rotulo);
  botao.setAttribute('aria-pressed', String(visivel));
}

function definirVisibilidadeDaSenha(visivel) {
  const rotulo = visivel ? 'Ocultar senha' : 'Mostrar senha';

  elementos.campoSenha.type = visivel ? 'text' : 'password';
  elementos.botaoVerSenha.replaceChildren(criarIcone(visivel ? ICONES.olhoFechado : ICONES.olho));
  elementos.botaoVerSenha.title = rotulo;
  elementos.botaoVerSenha.setAttribute('aria-label', rotulo);
  elementos.botaoVerSenha.setAttribute('aria-pressed', String(visivel));
}

function abrirModalDeBase(cliente, base) {
  estado.clienteDaBaseEmEdicao = cliente;
  estado.baseEmEdicao = base;

  elementos.modalBaseTitulo.textContent = base ? 'Editar base' : 'Cadastrar base';
  elementos.modalBaseSubtitulo.textContent = `Cliente: ${cliente.nome}`;
  elementos.campoUrl.value = base?.url ?? '';
  elementos.campoTipo.value = base?.tipo ?? 'producao';
  elementos.campoUsuario.value = base?.usuario ?? '';
  elementos.campoSenha.value = base?.senha ?? '';

  definirVisibilidadeDaSenha(false);
  limparErro(elementos.erroBase);
  elementos.modalBase.showModal();
  elementos.campoUrl.focus();
}

function abrirModalDeCadastroDeBase(cliente) {
  abrirModalDeBase(cliente, null);
}

function abrirModalDeEdicaoDeBase(cliente, base) {
  abrirModalDeBase(cliente, base);
}

function lerFormularioDeBase() {
  return {
    url: elementos.campoUrl.value.trim(),
    tipo: elementos.campoTipo.value,
    usuario: elementos.campoUsuario.value.trim(),
    senha: elementos.campoSenha.value,
  };
}

function validarFormularioDeBase(dados) {
  if (!dados.url) {
    return 'Informe a URL da base.';
  }

  try {
    const protocolo = new URL(dados.url).protocol;
    if (protocolo !== 'http:' && protocolo !== 'https:') {
      return 'Informe uma URL http ou https válida.';
    }
  } catch {
    return 'Informe uma URL http ou https válida.';
  }

  /* Usuário e senha são opcionais: há base cadastrada só para abrir a URL. */
  return null;
}

async function salvarBase(evento) {
  evento.preventDefault();

  const dados = lerFormularioDeBase();
  const mensagemDeErro = validarFormularioDeBase(dados);
  if (mensagemDeErro) {
    exibirErro(elementos.erroBase, mensagemDeErro);
    return;
  }

  limparErro(elementos.erroBase);
  await comBotaoOcupado(elementos.botaoSalvarBase, 'Salvando…', async () => {
    try {
      const cliente = estado.clienteDaBaseEmEdicao;
      const emEdicao = estado.baseEmEdicao;

      if (emEdicao) {
        await api.atualizarBase(cliente.id, emEdicao.id, dados);
      } else {
        await api.adicionarBase(cliente.id, dados);
      }

      await recarregarClientes();
      elementos.modalBase.close();
      exibirAviso(emEdicao ? 'Base atualizada.' : 'Base cadastrada.');
    } catch (erro) {
      exibirErro(elementos.erroBase, erro.message);
    }
  });
}

function definirVisibilidadeDaSenhaDoBanco(visivel) {
  const rotulo = visivel ? 'Ocultar senha' : 'Mostrar senha';

  elementos.campoSenhaBanco.type = visivel ? 'text' : 'password';
  elementos.botaoVerSenhaBanco.replaceChildren(
    criarIcone(visivel ? ICONES.olhoFechado : ICONES.olho),
  );
  elementos.botaoVerSenhaBanco.title = rotulo;
  elementos.botaoVerSenhaBanco.setAttribute('aria-label', rotulo);
  elementos.botaoVerSenhaBanco.setAttribute('aria-pressed', String(visivel));
}

function abrirModalDeBanco(cliente, base) {
  const banco = base.bancoDeDados;

  estado.clienteDoBancoEmEdicao = cliente;
  estado.baseDoBancoEmEdicao = base;

  elementos.modalBancoTitulo.textContent = banco
    ? 'Editar banco de dados'
    : 'Vincular banco de dados';
  elementos.modalBancoSubtitulo.textContent = `Base: ${base.url}`;
  preencherFormularioDeBanco(banco);
  elementos.botaoDesvincularBanco.hidden = !banco;

  definirVisibilidadeDaSenhaDoBanco(false);
  limparErro(elementos.erroBanco);
  void prepararBuscaNoVault();
  elementos.modalBanco.showModal();
  elementos.campoHost.focus();
}

/* Sem banco, os valores padrão do vínculo novo. */
function preencherFormularioDeBanco(banco) {
  elementos.campoSgbd.value = banco?.sgbd ?? 'oracle';
  elementos.campoIdentificadorOracle.value = banco?.identificadorOracle ?? 'service-name';
  elementos.campoHost.value = banco?.host ?? '';
  elementos.campoPorta.value = banco?.porta ?? PORTA_PADRAO_DO_BANCO;
  elementos.campoServico.value = banco?.nomeDoServico ?? '';
  elementos.campoUsuarioBanco.value = banco?.usuario ?? '';
  elementos.campoSenhaBanco.value = banco?.senha ?? '';
  atualizarCamposDoSgbd();
}

/*
 * O login e a leitura do Vault são do app desktop: fora dele o botão não aparece. Com
 * Terceiro também não, pela mesma regra das funcionalidades que dependem do Sankhya.
 */
async function prepararBuscaNoVault() {
  estado.aberturaDoModalDeBanco += 1;
  const abertura = estado.aberturaDoModalDeBanco;
  elementos.grupoVault.hidden = true;
  restaurarBotaoBuscarNoVault();
  elementos.botaoBuscarNoVault.hidden = true;
  if (estado.terceiro) {
    return;
  }
  try {
    const { disponivel } = await api.shellSankhya();
    if (aindaNaMesmaAberturaDoModalDeBanco(abertura)) {
      elementos.botaoBuscarNoVault.hidden = !disponivel;
    }
  } catch {
    // Backend fora do ar: o próprio Salvar vai mostrar o erro; o botão só fica escondido.
  }
}

function restaurarBotaoBuscarNoVault() {
  elementos.botaoBuscarNoVault.disabled = false;
  elementos.botaoBuscarNoVault.textContent = 'Buscar no Vault';
  elementos.botaoPreencherDoVault.disabled = false;
}

/*
 * O login do Vault pode levar minutos: a resposta que chega com o modal fechado, ou já
 * aberto para outra base, é descartada em vez de preencher o banco errado.
 */
function aindaNaMesmaAberturaDoModalDeBanco(abertura) {
  return abertura === estado.aberturaDoModalDeBanco && elementos.modalBanco.open;
}

/* Abre o login do Vault no app desktop, se preciso, e espera a pessoa terminar nele. */
async function buscarNoVault() {
  const abertura = estado.aberturaDoModalDeBanco;
  limparErro(elementos.erroBanco);
  elementos.botaoBuscarNoVault.disabled = true;
  elementos.botaoBuscarNoVault.textContent = 'Aguardando o Vault…';
  try {
    const { pastas, sugerida } = await api.listarPastasDoVault(estado.clienteDoBancoEmEdicao.nome);
    if (!aindaNaMesmaAberturaDoModalDeBanco(abertura)) {
      return;
    }
    if (!pastas.length) {
      exibirErro(elementos.erroBanco, 'Nenhuma pasta de cliente encontrada no seu Vault.');
      return;
    }
    mostrarEscolhaDoVault(pastas, sugerida);
  } catch (erro) {
    if (aindaNaMesmaAberturaDoModalDeBanco(abertura)) {
      exibirErro(elementos.erroBanco, erro.message);
    }
  } finally {
    if (abertura === estado.aberturaDoModalDeBanco) {
      restaurarBotaoBuscarNoVault();
    }
  }
}

/* A pasta parecida com o cliente e o ambiente do tipo da base já vêm escolhidos. */
function mostrarEscolhaDoVault(pastas, sugerida) {
  estado.pastasDoVault = pastas;
  // Com um mount só, o nome dele repetido em toda opção só atrapalha a leitura.
  const variosMounts = new Set(pastas.map((pasta) => pasta.mount)).size > 1;
  elementos.campoPastaVault.replaceChildren(
    new Option('Escolha a pasta', ''),
    ...pastas.map(
      (pasta, indice) =>
        new Option(variosMounts ? `${pasta.mount}/${pasta.pasta}` : pasta.pasta, String(indice)),
    ),
  );
  const indiceSugerido = pastas.findIndex(
    (pasta) => pasta.mount === sugerida?.mount && pasta.pasta === sugerida?.pasta,
  );
  elementos.campoPastaVault.value = indiceSugerido >= 0 ? String(indiceSugerido) : '';
  elementos.campoAmbienteVault.value =
    AMBIENTE_DO_VAULT_POR_TIPO_DE_BASE[estado.baseDoBancoEmEdicao.tipo] ?? '';
  elementos.grupoVault.hidden = false;
  elementos.campoPastaVault.focus();
}

/* Só preenche: quem grava é o Salvar, depois de a pessoa conferir. */
async function preencherComOVault() {
  const pasta = estado.pastasDoVault[elementos.campoPastaVault.value];
  const ambiente = elementos.campoAmbienteVault.value;
  if (!pasta || !ambiente) {
    exibirErro(elementos.erroBanco, 'Escolha a pasta e o ambiente do Vault.');
    return;
  }

  const abertura = estado.aberturaDoModalDeBanco;
  limparErro(elementos.erroBanco);
  elementos.botaoPreencherDoVault.disabled = true;
  try {
    const banco = await api.lerBancoDoVault({ ...pasta, ambiente });
    if (!aindaNaMesmaAberturaDoModalDeBanco(abertura)) {
      return;
    }
    preencherFormularioDeBanco(banco);
    exibirAviso('Campos preenchidos com o Vault. Confira e salve.');
  } catch (erro) {
    if (aindaNaMesmaAberturaDoModalDeBanco(abertura)) {
      exibirErro(elementos.erroBanco, erro.message);
    }
  } finally {
    if (abertura === estado.aberturaDoModalDeBanco) {
      elementos.botaoPreencherDoVault.disabled = false;
    }
  }
}

function lerFormularioDeBanco() {
  return {
    sgbd: elementos.campoSgbd.value,
    identificadorOracle: elementos.campoIdentificadorOracle.value,
    host: elementos.campoHost.value.trim(),
    porta: elementos.campoPorta.value.trim(),
    nomeDoServico: elementos.campoServico.value.trim(),
    usuario: elementos.campoUsuarioBanco.value.trim(),
    senha: elementos.campoSenhaBanco.value,
  };
}

function validarFormularioDeBanco(dados) {
  if (!dados.host) {
    return 'Informe o host do banco.';
  }

  const porta = Number(dados.porta);
  if (!Number.isInteger(porta) || porta < 1 || porta > 65535) {
    return 'A porta deve ser um número inteiro entre 1 e 65535.';
  }

  if (!dados.nomeDoServico) {
    return `Informe o ${rotuloDoCampoDeServico(dados)}.`;
  }

  if (!dados.usuario) {
    return 'Informe o usuário do banco.';
  }

  if (!dados.senha) {
    return 'Informe a senha do banco.';
  }

  return null;
}

/* O mesmo campo guarda service name ou SID no Oracle e o database no SQL Server. */
function rotuloDoCampoDeServico({ sgbd, identificadorOracle }) {
  return sgbd === 'oracle'
    ? ROTULOS_DE_IDENTIFICADOR_ORACLE[identificadorOracle]
    : ROTULO_DO_DATABASE;
}

function atualizarCamposDoSgbd() {
  const dados = lerFormularioDeBanco();

  elementos.grupoIdentificadorOracle.hidden = dados.sgbd !== 'oracle';
  elementos.rotuloCampoServico.textContent = rotuloDoCampoDeServico(dados);
  elementos.botoesDeCopiarDoBanco.forEach(rotularBotaoDeCopiarDoBanco);
}

/* O rótulo vem do `<label>` do campo porque o do serviço muda com o SGBD. */
function rotuloDoCampoCopiado(botao) {
  return document.querySelector(`label[for="${botao.dataset.copiarCampo}"]`).textContent;
}

function rotularBotaoDeCopiarDoBanco(botao) {
  const rotulo = `Copiar ${rotuloDoCampoCopiado(botao)}`;
  botao.title = rotulo;
  botao.setAttribute('aria-label', rotulo);
}

function copiarCampoDoBanco(botao) {
  const valor = document.getElementById(botao.dataset.copiarCampo).value;
  const rotulo = rotuloDoCampoCopiado(botao);

  if (valor === '') {
    exibirAviso(`${rotulo} está vazio: nada para copiar.`, 'erro');
    return;
  }

  copiarParaAreaDeTransferencia(valor, `${rotulo} copiado.`);
}

/* Só troca a porta padrão do outro SGBD: porta digitada pelo usuário é preservada. */
function aplicarPortaPadraoDoSgbd() {
  const portaAtual = Number(elementos.campoPorta.value);
  const ehPortaPadrao = Object.values(PORTAS_PADRAO_POR_SGBD).includes(portaAtual);

  if (elementos.campoPorta.value === '' || ehPortaPadrao) {
    elementos.campoPorta.value = PORTAS_PADRAO_POR_SGBD[elementos.campoSgbd.value];
  }
}

async function salvarBanco(evento) {
  evento.preventDefault();

  const dados = lerFormularioDeBanco();
  const mensagemDeErro = validarFormularioDeBanco(dados);
  if (mensagemDeErro) {
    exibirErro(elementos.erroBanco, mensagemDeErro);
    return;
  }

  limparErro(elementos.erroBanco);
  await comBotaoOcupado(elementos.botaoSalvarBanco, 'Salvando…', async () => {
    try {
      await api.definirBancoDeDados(
        estado.clienteDoBancoEmEdicao.id,
        estado.baseDoBancoEmEdicao.id,
        { ...dados, porta: Number(dados.porta) },
      );

      await recarregarClientes();
      elementos.modalBanco.close();
      exibirAviso('Banco de dados salvo.');
    } catch (erro) {
      exibirErro(elementos.erroBanco, erro.message);
    }
  });
}

async function desvincularBanco() {
  await comBotaoOcupado(elementos.botaoDesvincularBanco, 'Desvinculando…', async () => {
    try {
      await api.removerBancoDeDados(
        estado.clienteDoBancoEmEdicao.id,
        estado.baseDoBancoEmEdicao.id,
      );

      await recarregarClientes();
      elementos.modalBanco.close();
      exibirAviso('Banco de dados desvinculado.');
    } catch (erro) {
      exibirErro(elementos.erroBanco, erro.message);
    }
  });
}

/* --------------------------- base e banco locais --------------------------- */

function abrirModalDeBaseLocal(base) {
  estado.baseLocalEmEdicao = base;

  elementos.modalBaseLocalTitulo.textContent = base ? 'Editar base' : 'Cadastrar base';
  elementos.campoNomeBaseLocal.value = base?.nome ?? '';
  elementos.campoCaminhoWildfly.value = base?.caminhoWildfly ?? '';
  elementos.campoPortaBaseLocal.value = base?.porta ?? '';
  elementos.campoUsuarioBaseLocal.value = base?.usuario ?? '';
  elementos.campoSenhaBaseLocal.value = base?.senha ?? '';
  mostrarOuMascararSenha(elementos.campoSenhaBaseLocal, elementos.botaoVerSenhaBaseLocal, false);
  // Base em container: sem pasta na máquina, e a porta é a publicada no `docker run`.
  const emContainer = Boolean(base?.container);
  elementos.grupoCaminhoWildfly.hidden = emContainer;
  elementos.campoPortaBaseLocal.disabled = emContainer;

  limparErro(elementos.erroBaseLocal);
  elementos.modalBaseLocal.showModal();
  elementos.campoNomeBaseLocal.focus();
}

/**
 * Preenche o caminho do WildFly com a pasta escolhida no seletor do sistema.
 *
 * O campo continua editável: dá para colar um caminho ou ajustar o que veio do
 * seletor.
 */
async function escolherCaminhoDoWildfly() {
  await comBotaoOcupado(elementos.botaoEscolherCaminhoWildfly, null, async () => {
    try {
      const escolha = await api.selecionarPasta();
      // Sem resposta o usuário cancelou: o que já estava digitado continua valendo.
      if (escolha?.caminho) {
        elementos.campoCaminhoWildfly.value = escolha.caminho;
      }
    } catch (erro) {
      exibirErro(elementos.erroBaseLocal, erro.message);
    }
  });
}

function abrirModalDeCadastroDeBaseLocal() {
  abrirModalDeBaseLocal(null);
}

function abrirModalDeEdicaoDeBaseLocal(base) {
  abrirModalDeBaseLocal(base);
}

async function salvarBaseLocal(evento) {
  evento.preventDefault();

  const dados = {
    nome: elementos.campoNomeBaseLocal.value.trim(),
    caminhoWildfly: elementos.campoCaminhoWildfly.value.trim(),
    porta: elementos.campoPortaBaseLocal.value.trim(),
    usuario: elementos.campoUsuarioBaseLocal.value.trim(),
    senha: elementos.campoSenhaBaseLocal.value,
  };

  if (!dados.nome) {
    exibirErro(elementos.erroBaseLocal, 'Informe o nome da base.', elementos.campoNomeBaseLocal);
    return;
  }

  if (!dados.caminhoWildfly && !estado.baseLocalEmEdicao?.container) {
    exibirErro(
      elementos.erroBaseLocal,
      'Informe o caminho do WildFly.',
      elementos.campoCaminhoWildfly,
    );
    return;
  }

  const porta = Number(dados.porta);
  if (!Number.isInteger(porta) || porta < 1 || porta > 65535) {
    exibirErro(
      elementos.erroBaseLocal,
      'A porta deve ser um número inteiro entre 1 e 65535.',
      elementos.campoPortaBaseLocal,
    );
    return;
  }

  limparErro(elementos.erroBaseLocal);
  await comBotaoOcupado(elementos.botaoSalvarBaseLocal, 'Salvando…', async () => {
    try {
      const emEdicao = estado.baseLocalEmEdicao;
      const dadosComPortaNumerica = { ...dados, porta };

      if (emEdicao) {
        await api.atualizarBaseLocal(emEdicao.id, dadosComPortaNumerica);
      } else {
        await api.criarBaseLocal(dadosComPortaNumerica);
      }

      await carregarLocal();
      elementos.modalBaseLocal.close();
      exibirAviso(emEdicao ? 'Base atualizada.' : 'Base cadastrada.');
    } catch (erro) {
      exibirErro(elementos.erroBaseLocal, erro.message);
    }
  });
}

function pedirExclusaoDeBaseLocal(base) {
  pedirExclusao(
    'Excluir base',
    `Excluir a base "${base.nome}"? Esta ação não pode ser desfeita.`,
    (removerContainer) => api.removerBaseLocal(base.id, removerContainer),
    'Base excluída.',
    carregarLocal,
  );
  // Só oferece apagar o que o HUB SNK criou: container de fora pode ser de outro uso.
  elementos.grupoRemoverContainer.hidden = !base.volumes?.length;
}

/** Olho ao lado de um campo de senha: mostra ou mascara o que foi digitado. */
function mostrarOuMascararSenha(campo, botao, visivel) {
  const rotulo = visivel ? 'Ocultar senha' : 'Mostrar senha';

  campo.type = visivel ? 'text' : 'password';
  botao.replaceChildren(criarIcone(visivel ? ICONES.olhoFechado : ICONES.olho));
  botao.title = rotulo;
  botao.setAttribute('aria-label', rotulo);
  botao.setAttribute('aria-pressed', String(visivel));
}

function definirVisibilidadeDaSenhaDoBancoLocal(visivel) {
  mostrarOuMascararSenha(
    elementos.campoSenhaBancoLocal,
    elementos.botaoVerSenhaBancoLocal,
    visivel,
  );
}

function abrirModalDeBancoLocal(banco) {
  estado.bancoLocalEmEdicao = banco;

  elementos.modalBancoLocalTitulo.textContent = banco
    ? 'Editar banco de dados'
    : 'Cadastrar banco de dados';
  elementos.campoSgbdLocal.value = banco?.sgbd ?? 'oracle';
  atualizarRotuloDoServicoLocal();
  elementos.campoContainerLocal.value = banco?.container ?? '';
  elementos.campoHostLocal.value = banco?.host ?? '';
  elementos.campoPortaLocal.value = banco?.porta ?? PORTA_PADRAO_DO_BANCO;
  elementos.campoServicoLocal.value = banco?.nomeDoServico ?? '';
  elementos.campoUsuarioBancoLocal.value = banco?.usuario ?? '';
  elementos.campoSenhaBancoLocal.value = banco?.senha ?? '';

  definirVisibilidadeDaSenhaDoBancoLocal(false);
  limparErro(elementos.erroBancoLocal);
  elementos.modalBancoLocal.showModal();
  elementos.campoContainerLocal.focus();
}

/** No SQL Server o campo do serviço guarda o nome do database. */
function atualizarRotuloDoServicoLocal() {
  elementos.rotuloServicoLocal.textContent =
    elementos.campoSgbdLocal.value === 'sqlserver' ? ROTULO_DO_DATABASE : 'Service Name';
}

function abrirModalDeCadastroDeBancoLocal() {
  abrirModalDeBancoLocal(null);
}

function abrirModalDeEdicaoDeBancoLocal(banco) {
  abrirModalDeBancoLocal(banco);
}

function lerFormularioDeBancoLocal() {
  return {
    sgbd: elementos.campoSgbdLocal.value,
    container: elementos.campoContainerLocal.value.trim(),
    host: elementos.campoHostLocal.value.trim(),
    porta: elementos.campoPortaLocal.value.trim(),
    nomeDoServico: elementos.campoServicoLocal.value.trim(),
    usuario: elementos.campoUsuarioBancoLocal.value.trim(),
    senha: elementos.campoSenhaBancoLocal.value,
  };
}

function validarFormularioDeBancoLocal(dados) {
  if (!dados.container) {
    return 'Informe o container.';
  }

  if (!dados.host) {
    return 'Informe o host do banco.';
  }

  const porta = Number(dados.porta);
  if (!Number.isInteger(porta) || porta < 1 || porta > 65535) {
    return 'A porta deve ser um número inteiro entre 1 e 65535.';
  }

  if (!dados.nomeDoServico) {
    return 'Informe o service name.';
  }

  if (!dados.usuario) {
    return 'Informe o usuário do banco.';
  }

  if (!dados.senha) {
    return 'Informe a senha do banco.';
  }

  return null;
}

async function salvarBancoLocal(evento) {
  evento.preventDefault();

  const dados = lerFormularioDeBancoLocal();
  const mensagemDeErro = validarFormularioDeBancoLocal(dados);
  if (mensagemDeErro) {
    exibirErro(elementos.erroBancoLocal, mensagemDeErro);
    return;
  }

  limparErro(elementos.erroBancoLocal);
  await comBotaoOcupado(elementos.botaoSalvarBancoLocal, 'Salvando…', async () => {
    try {
      const emEdicao = estado.bancoLocalEmEdicao;
      const dadosComPortaNumerica = { ...dados, porta: Number(dados.porta) };

      if (emEdicao) {
        await api.atualizarBancoLocal(emEdicao.id, dadosComPortaNumerica);
      } else {
        await api.criarBancoLocal(dadosComPortaNumerica);
      }

      await carregarLocal();
      elementos.modalBancoLocal.close();
      exibirAviso(emEdicao ? 'Banco atualizado.' : 'Banco cadastrado.');
    } catch (erro) {
      exibirErro(elementos.erroBancoLocal, erro.message);
    }
  });
}

function pedirExclusaoDeBancoLocal(banco) {
  pedirExclusao(
    'Excluir banco',
    `Excluir o banco "${banco.host}:${banco.porta}/${banco.nomeDoServico}"? Esta ação não pode ser desfeita.`,
    (removerContainer) => api.removerBancoLocal(banco.id, removerContainer),
    'Banco excluído.',
    carregarLocal,
  );
  elementos.grupoRemoverContainer.hidden = !banco.volumes?.length;
}

/* ------------------------- criação em container ------------------------- */

function enderecoDoWpm(porta) {
  return `http://localhost:${porta}/wpm/`;
}

function mostrarEtapaDaCriacaoEmContainer(emProgresso) {
  elementos.etapaFormularioContainer.hidden = emProgresso;
  elementos.etapaProgressoContainer.hidden = !emProgresso;
  elementos.botaoCriarContainerLocal.hidden = emProgresso;
  elementos.botaoCancelarContainerLocal.textContent = emProgresso ? 'Fechar' : 'Cancelar';
}

function preencherBancosParaOWpm() {
  const opcoes = [new Option('Nenhum (configuro depois)', '')];
  for (const banco of estado.bancosLocais) {
    const rotulo = `${banco.container} (${ROTULOS_DE_SGBD[banco.sgbd] ?? banco.sgbd})`;
    opcoes.push(new Option(rotulo, banco.id));
  }
  elementos.campoBancoExistente.replaceChildren(...opcoes);
}

/** O banco cadastrado para o WPM só vale quando o WildFly sobe sem banco junto. */
function atualizarCamposDaCriacaoEmContainer() {
  const criarWildfly = elementos.campoCriarWildfly.checked;
  const criarBanco = elementos.campoCriarBanco.checked;
  elementos.grupoWildflyContainer.hidden = !criarWildfly;
  elementos.grupoBancoContainer.hidden = !criarBanco;
  elementos.grupoBancoExistente.hidden = criarBanco || estado.bancosLocais.length === 0;
}

/** Com uma criação ainda rodando, o modal reabre direto no acompanhamento dela. */
async function abrirModalDeCriacaoEmContainer() {
  limparErro(elementos.erroContainerLocal);
  const { id } = await api.criacaoEmContainerEmAndamento().catch(() => ({ id: null }));

  if (id) {
    mostrarEtapaDaCriacaoEmContainer(true);
    acompanharCriacaoEmContainer(id);
  } else {
    mostrarEtapaDaCriacaoEmContainer(false);
    elementos.campoNomeContainer.value = '';
    elementos.campoPortaWildflyContainer.value = '';
    elementos.campoPortaBancoContainer.value = '';
    preencherBancosParaOWpm();
    atualizarCamposDaCriacaoEmContainer();
  }

  elementos.modalContainerLocal.showModal();
  if (!id) elementos.campoNomeContainer.focus();
}

function lerPedidoDeCriacaoEmContainer() {
  const pedido = { nome: elementos.campoNomeContainer.value.trim().toLowerCase() };
  const portaDoWildfly = elementos.campoPortaWildflyContainer.value.trim();
  const portaDoBanco = elementos.campoPortaBancoContainer.value.trim();

  if (elementos.campoCriarWildfly.checked) {
    pedido.wildfly = {};
    if (portaDoWildfly) pedido.wildfly.porta = Number(portaDoWildfly);
    const bancoParaOWpm = elementos.campoBancoExistente.value;
    if (!elementos.campoCriarBanco.checked && bancoParaOWpm) {
      pedido.wildfly.bancoLocalId = bancoParaOWpm;
    }
  }

  if (elementos.campoCriarBanco.checked) {
    pedido.banco = { sgbd: elementos.campoSgbdContainer.value };
    if (portaDoBanco) pedido.banco.porta = Number(portaDoBanco);
  }

  return pedido;
}

function validarPedidoDeCriacaoEmContainer(pedido) {
  if (!pedido.nome) return 'Informe o nome.';
  if (!/^[a-z0-9][a-z0-9_.-]*$/.test(pedido.nome)) {
    return 'Use só letras, números, ponto, hífen e sublinhado no nome.';
  }
  if (!pedido.wildfly && !pedido.banco) return 'Escolha o WildFly, o banco ou os dois.';
  return null;
}

function exibirErroDaCriacaoEmContainer(erro) {
  exibirErro(elementos.erroContainerLocal, erro.message);
  if (!erro.dockerAusente) return;

  const link = criarElemento('a', null, 'Baixar o Docker Desktop');
  link.href = erro.dockerAusente;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  elementos.erroContainerLocal.append(' ', link);
}

async function criarEmContainer(evento) {
  evento.preventDefault();

  const pedido = lerPedidoDeCriacaoEmContainer();
  const mensagemDeErro = validarPedidoDeCriacaoEmContainer(pedido);
  if (mensagemDeErro) {
    exibirErro(elementos.erroContainerLocal, mensagemDeErro);
    return;
  }

  limparErro(elementos.erroContainerLocal);
  await comBotaoOcupado(elementos.botaoCriarContainerLocal, 'Criando…', async () => {
    try {
      const { id } = await api.criarEmContainer(pedido);
      mostrarEtapaDaCriacaoEmContainer(true);
      acompanharCriacaoEmContainer(id);
    } catch (erro) {
      exibirErroDaCriacaoEmContainer(erro);
    }
  });
}

function adicionarSaidaDaCriacaoEmContainer(trecho) {
  const saida = elementos.saidaContainerLocal;
  saida.textContent = (saida.textContent + trecho).slice(-TAMANHO_MAXIMO_DA_SAIDA_DA_CRIACAO);
  saida.scrollTop = saida.scrollHeight;
}

function pararDeAcompanharCriacaoEmContainer() {
  estado.fonteDaCriacaoEmContainer?.close();
  estado.fonteDaCriacaoEmContainer = null;
}

function exibirSituacaoDaCriacaoEmContainer(texto, comErro = false) {
  elementos.situacaoContainerLocal.textContent = texto;
  elementos.situacaoContainerLocal.classList.toggle('erro', comErro);
}

/** Falha (da criação ou do acompanhamento): texto de erro e a ação ao lado, no lugar. */
function exibirFalhaDaCriacaoEmContainer(texto, rotuloDaAcao, acao) {
  exibirSituacaoDaCriacaoEmContainer(texto, true);
  elementos.resultadoContainerLocal.replaceChildren(criarBotao('btn', rotuloDaAcao, acao));
  elementos.resultadoContainerLocal.hidden = false;
}

/* O servidor reenvia o andamento inteiro a cada conexão: reconectar não perde nada. */
let temporizadorDaReconexaoDaCriacao = null;

/*
 * Fechar o modal com a reconexão agendada desiste dela: reabrir o modal retoma pela
 * criação em andamento no servidor. Com a conexão de pé, o acompanhamento segue fechado
 * para o fim sair no aviso.
 */
function cancelarReconexaoDaCriacaoEmContainer() {
  clearTimeout(temporizadorDaReconexaoDaCriacao);
  temporizadorDaReconexaoDaCriacao = null;
}
const ESPERA_PARA_RECONECTAR_A_CRIACAO_MS = 3_000;
const TENTATIVAS_DE_RECONECTAR_A_CRIACAO = 5;

/**
 * Conexão do acompanhamento caiu (HUB reiniciando, rede): tenta de novo algumas vezes. Sem
 * volta, diz que perdeu o acompanhamento — a criação pode seguir no Docker — e oferece
 * tentar de novo, em vez de ficar em "Criando…" para sempre.
 */
function reconectarCriacaoEmContainer(id, tentativa) {
  pararDeAcompanharCriacaoEmContainer();
  // Modal fechado: não insiste em segundo plano; reabrir retoma pela criação em andamento.
  if (!elementos.modalContainerLocal.open) return;
  if (tentativa > TENTATIVAS_DE_RECONECTAR_A_CRIACAO) {
    exibirFalhaDaCriacaoEmContainer(
      'Perdi a conexão com o andamento. A criação pode continuar no Docker: confira a lista Local.',
      'Tentar de novo',
      () => acompanharCriacaoEmContainer(id),
    );
    return;
  }
  exibirSituacaoDaCriacaoEmContainer('A conexão com o andamento caiu. Reconectando…');
  temporizadorDaReconexaoDaCriacao = setTimeout(
    () => acompanharCriacaoEmContainer(id, tentativa),
    ESPERA_PARA_RECONECTAR_A_CRIACAO_MS,
  );
}

function concluirCriacaoEmContainer(resultado) {
  pararDeAcompanharCriacaoEmContainer();
  mostrarResultadoDaCriacaoEmContainer(resultado);
  exibirAviso('Criação em container concluída.');
  carregarLocal();
}

function falharCriacaoEmContainer(mensagem) {
  pararDeAcompanharCriacaoEmContainer();
  exibirFalhaDaCriacaoEmContainer(`Falhou: ${mensagem}`, 'Tentar de novo', () =>
    mostrarEtapaDaCriacaoEmContainer(false),
  );
  exibirAviso(`A criação em container falhou: ${mensagem}`, 'erro');
  carregarLocal();
}

function acompanharCriacaoEmContainer(id, tentativa = 0) {
  cancelarReconexaoDaCriacaoEmContainer();
  pararDeAcompanharCriacaoEmContainer();
  elementos.saidaContainerLocal.textContent = '';
  elementos.resultadoContainerLocal.hidden = true;
  exibirSituacaoDaCriacaoEmContainer('Criando… a primeira subida pode levar até 30 minutos.');

  const fonte = new EventSource(`${CAMINHO_DOS_CONTAINERS}/${id}/stream`);
  estado.fonteDaCriacaoEmContainer = fonte;
  let recebeuAlgo = false;

  fonte.addEventListener('saida', (evento) => {
    recebeuAlgo = true;
    adicionarSaidaDaCriacaoEmContainer(JSON.parse(evento.data));
  });
  fonte.addEventListener('concluida', (evento) =>
    concluirCriacaoEmContainer(JSON.parse(evento.data)),
  );
  fonte.addEventListener('falhou', (evento) => falharCriacaoEmContainer(JSON.parse(evento.data)));
  fonte.addEventListener('error', () => {
    if (estado.fonteDaCriacaoEmContainer !== fonte) return;
    reconectarCriacaoEmContainer(id, recebeuAlgo ? 1 : tentativa + 1);
  });
}

function criarListaDeDadosDoWpm(pares) {
  const lista = criarElemento('dl', 'dados-do-wpm');
  for (const [rotulo, valor] of pares) {
    lista.append(criarElemento('dt', null, rotulo), criarElemento('dd', null, String(valor)));
  }
  return lista;
}

/**
 * Fim da criação: os dados para copiar no WPM e, se subiu WildFly, o WPM aberto
 * numa guia — a instalação do Sankhya OM continua manual.
 */
function mostrarResultadoDaCriacaoEmContainer(resultado) {
  exibirSituacaoDaCriacaoEmContainer('Pronto.');
  const blocos = [];
  // Sem WildFly não há WPM: os dados mostrados são os de acesso pela máquina.
  const conexao = resultado.conexaoParaOWpm ?? resultado.banco;

  if (resultado.base) {
    const endereco = enderecoDoWpm(resultado.base.porta);
    blocos.push(
      criarElemento(
        'p',
        null,
        `No WPM (senha inicial "${SENHA_INICIAL_DO_WPM}"), configure o banco com os dados abaixo e instale o Sankhya OM. No primeiro acesso ao /mge, o usuário SUP entra sem senha.`,
      ),
    );
    const link = criarElemento('a', 'btn tiny primario', 'Abrir WPM');
    link.href = endereco;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    blocos.push(link);
    window.open(endereco, '_blank', 'noopener');
  }

  if (conexao) {
    const rotuloDoServico = conexao.sgbd === 'sqlserver' ? ROTULO_DO_DATABASE : 'SID';
    blocos.push(
      criarListaDeDadosDoWpm([
        ['Banco', ROTULOS_DE_SGBD[conexao.sgbd] ?? conexao.sgbd],
        ['Host', conexao.host],
        ['Porta', conexao.porta],
        [rotuloDoServico, conexao.nomeDoServico],
        ['Usuário', conexao.usuario],
        ['Senha', conexao.senha],
      ]),
    );
  }

  if (resultado.senhaDoSys) {
    blocos.push(
      criarElemento('p', 'texto-auxiliar', 'Senha do SYS/SYSTEM (anote, não fica gravada):'),
      criarListaDeDadosDoWpm([['SYS', resultado.senhaDoSys]]),
    );
  }

  elementos.resultadoContainerLocal.replaceChildren(...blocos);
  elementos.resultadoContainerLocal.hidden = blocos.length === 0;
}

const SUBTITULO_DO_MODAL_DE_DIRETORIO = 'Informe a pasta. Branch e URL são opcionais.';

function abrirModalDeRepositorio(cliente, repositorio) {
  estado.clienteDoRepositorioEmEdicao = cliente;
  estado.repositorioEmEdicao = repositorio;

  elementos.modalRepositorioTitulo.textContent = repositorio
    ? 'Editar diretório'
    : 'Cadastrar diretório';
  elementos.modalRepositorioSubtitulo.textContent = `Cliente: ${cliente.nome}. ${SUBTITULO_DO_MODAL_DE_DIRETORIO}`;
  elementos.campoUrlRepositorio.value = repositorio?.url ?? '';
  elementos.campoCaminhoLocal.value = repositorio?.caminhoLocal ?? '';
  elementos.campoBranchPrincipal.value = repositorio?.branchPrincipal ?? '';

  limparErro(elementos.erroRepositorio);
  elementos.modalRepositorio.showModal();
  elementos.campoCaminhoLocal.focus();
}

/** Último componente do caminho, aceitando `\` e `/`. */
function nomeDaPasta(caminho) {
  return caminho.split(/[\\/]/).filter(Boolean).pop() ?? '';
}

/** Nome de exibição do diretório: a pasta ou, em cadastro antigo sem pasta, a URL. */
function nomeDeExibicaoDoRepositorio(repositorio) {
  return nomeDaPasta(repositorio.caminhoLocal ?? (repositorio.url ?? '').replace(/\.git$/, ''));
}

/**
 * Preenche o caminho local com a pasta escolhida no seletor do sistema.
 *
 * O campo continua editável: dá para colar um caminho, ajustar o que veio do
 * seletor ou cadastrar uma pasta que ainda não foi clonada.
 */
async function escolherCaminhoLocalDoRepositorio() {
  await comBotaoOcupado(elementos.botaoEscolherCaminhoLocal, null, async () => {
    try {
      const escolha = await api.selecionarPasta();
      // Sem resposta o usuário cancelou: o que já estava digitado continua valendo.
      if (escolha?.caminho) {
        elementos.campoCaminhoLocal.value = escolha.caminho;
        await sugerirBranchPrincipalDaPasta(escolha.caminho);
      }
    } catch (erro) {
      exibirErro(elementos.erroRepositorio, erro.message);
    }
  });
}

/** Só preenche campo vazio: o que o usuário já digitou nunca é sobrescrito. */
async function sugerirBranchPrincipalDaPasta(caminho) {
  if (!caminho || elementos.campoBranchPrincipal.value.trim()) {
    return;
  }

  try {
    const { branchPadrao } = await api.lerBranchPadrao(caminho);
    if (branchPadrao && !elementos.campoBranchPrincipal.value.trim()) {
      elementos.campoBranchPrincipal.value = branchPadrao;
    }
  } catch {
    // Sugestão opcional: sem ela o usuário digita a branch.
  }
}

function abrirModalDeCadastroDeRepositorio(cliente) {
  abrirModalDeRepositorio(cliente, null);
}

function abrirModalDeEdicaoDeRepositorio(cliente, repositorio) {
  abrirModalDeRepositorio(cliente, repositorio);
}

async function salvarRepositorio(evento) {
  evento.preventDefault();

  const dados = {
    url: elementos.campoUrlRepositorio.value.trim(),
    caminhoLocal: elementos.campoCaminhoLocal.value.trim(),
    branchPrincipal: elementos.campoBranchPrincipal.value.trim(),
  };

  if (!dados.caminhoLocal) {
    exibirErro(elementos.erroRepositorio, 'Informe o diretório.', elementos.campoCaminhoLocal);
    return;
  }

  // Branch e URL são opcionais; sem branch, o servidor tenta a do `origin/HEAD`.
  if (dados.url && !ehEnderecoNavegavel(dados.url)) {
    exibirErro(
      elementos.erroRepositorio,
      'Informe uma URL http ou https válida.',
      elementos.campoUrlRepositorio,
    );
    return;
  }

  limparErro(elementos.erroRepositorio);
  await comBotaoOcupado(elementos.botaoSalvarRepositorio, 'Salvando…', async () => {
    try {
      const cliente = estado.clienteDoRepositorioEmEdicao;
      const emEdicao = estado.repositorioEmEdicao;

      if (emEdicao) {
        await api.atualizarRepositorio(cliente.id, emEdicao.id, dados);
      } else {
        await api.adicionarRepositorio(cliente.id, dados);
      }

      await recarregarClientes();
      elementos.modalRepositorio.close();
      exibirAviso(emEdicao ? 'Diretório atualizado.' : 'Diretório cadastrado.');
    } catch (erro) {
      exibirErro(elementos.erroRepositorio, erro.message);
    }
  });
}

/* ------------------------------ links do cliente -------------------------- */

/** `projeto` é `null` quando o link é geral do cliente, não de um projeto. */
function abrirModalDeLink(cliente, link, projeto = null) {
  estado.clienteDoLinkEmEdicao = cliente;
  estado.linkEmEdicao = link;
  estado.projetoDoLinkEmEdicao = projeto;

  elementos.modalLinkTitulo.textContent = link ? 'Editar link' : 'Cadastrar link';
  elementos.modalLinkSubtitulo.textContent = projeto
    ? `Cliente: ${cliente.nome} · Projeto: ${projeto.nome}`
    : `Cliente: ${cliente.nome}`;
  elementos.campoNomeLink.value = link?.nome ?? '';
  elementos.campoUrlLink.value = link?.url ?? '';

  limparErro(elementos.erroLink);
  elementos.modalLink.showModal();
  elementos.campoNomeLink.focus();
}

function abrirModalDeCadastroDeLink(cliente) {
  abrirModalDeLink(cliente, null);
}

function abrirModalDeEdicaoDeLink(cliente, link) {
  abrirModalDeLink(cliente, link);
}

function abrirModalDeCadastroDeLinkDeProjeto(cliente, projeto) {
  abrirModalDeLink(cliente, null, projeto);
}

function abrirModalDeEdicaoDeLinkDeProjeto(cliente, projeto, link) {
  abrirModalDeLink(cliente, link, projeto);
}

async function salvarLink(evento) {
  evento.preventDefault();

  const dados = {
    nome: elementos.campoNomeLink.value.trim(),
    url: elementos.campoUrlLink.value.trim(),
  };

  if (!dados.nome) {
    exibirErro(elementos.erroLink, 'Informe o nome do link.', elementos.campoNomeLink);
    return;
  }

  if (!dados.url) {
    exibirErro(elementos.erroLink, 'Informe a URL do link.', elementos.campoUrlLink);
    return;
  }

  if (!ehEnderecoNavegavel(dados.url)) {
    exibirErro(elementos.erroLink, 'Informe uma URL http ou https válida.', elementos.campoUrlLink);
    return;
  }

  limparErro(elementos.erroLink);
  await comBotaoOcupado(elementos.botaoSalvarLink, 'Salvando…', async () => {
    try {
      const cliente = estado.clienteDoLinkEmEdicao;
      const projeto = estado.projetoDoLinkEmEdicao;
      const emEdicao = estado.linkEmEdicao;

      if (projeto) {
        if (emEdicao) {
          await api.atualizarLinkDoProjeto(cliente.id, projeto.id, emEdicao.id, dados);
        } else {
          await api.adicionarLinkDoProjeto(cliente.id, projeto.id, dados);
        }
      } else if (emEdicao) {
        await api.atualizarLink(cliente.id, emEdicao.id, dados);
      } else {
        await api.adicionarLink(cliente.id, dados);
      }

      await recarregarClientes();
      elementos.modalLink.close();
      exibirAviso(emEdicao ? 'Link atualizado.' : 'Link cadastrado.');
    } catch (erro) {
      exibirErro(elementos.erroLink, erro.message);
    }
  });
}

/* ------------------------- banco de dados do MCP -------------------------- */

function definirVisibilidadeDaSenhaDoMcp(visivel) {
  const rotulo = visivel ? 'Ocultar senha' : 'Mostrar senha';

  elementos.campoMcpSenha.type = visivel ? 'text' : 'password';
  elementos.botaoVerSenhaMcp.replaceChildren(
    criarIcone(visivel ? ICONES.olhoFechado : ICONES.olho),
  );
  elementos.botaoVerSenhaMcp.title = rotulo;
  elementos.botaoVerSenhaMcp.setAttribute('aria-label', rotulo);
  elementos.botaoVerSenhaMcp.setAttribute('aria-pressed', String(visivel));
}

function preencherFormularioDoMcp(configuracao) {
  elementos.campoMcpHost.value = configuracao.SANKHYA_DB_HOST ?? '';
  elementos.campoMcpPorta.value = configuracao.SANKHYA_DB_PORT ?? '';
  elementos.campoMcpServico.value = configuracao.SANKHYA_DB_SERVICE_NAME ?? '';
  elementos.campoMcpUsuario.value = configuracao.SANKHYA_DB_USER ?? '';
  elementos.campoMcpSenha.value = configuracao.SANKHYA_DB_PASSWORD ?? '';
}

/**
 * O mesmo modal atende dois cadastros — repositório de cliente e base local.
 * O alvo diz onde o arquivo é gravado, de onde os dados podem ser importados e
 * o que recarregar depois de salvar, para o botão trocar de cor.
 */
function alvoDoMcpDoRepositorio(cliente, repositorio) {
  return {
    caminho: repositorio.caminhoLocal,
    origens: cliente.bases
      .filter((base) => base.bancoDeDados)
      .map((base) => ({
        id: base.id,
        rotulo: `${ROTULOS_DE_TIPO_DE_BASE[base.tipo] ?? base.tipo} — ${base.url}`,
        banco: base.bancoDeDados,
      })),
    mensagemSemOrigem: 'Nenhuma base com banco configurado',
    ler: () => api.lerConfiguracaoMcp(cliente.id, repositorio.id),
    salvar: (dados) => api.salvarConfiguracaoMcp(cliente.id, repositorio.id, dados),
    recarregar: recarregarClientes,
  };
}

function alvoDoMcpDaBaseLocal(base) {
  return {
    caminho: base.caminhoWildfly,
    origens: estado.bancosLocais.map((banco) => ({
      id: banco.id,
      rotulo: `${banco.container} — ${banco.host}:${banco.porta}/${banco.nomeDoServico}`,
      banco,
    })),
    mensagemSemOrigem: 'Nenhum banco de dados local cadastrado',
    ler: () => api.lerConfiguracaoMcpDaBaseLocal(base.id),
    salvar: (dados) => api.salvarConfiguracaoMcpDaBaseLocal(base.id, dados),
    recarregar: recarregarBasesLocais,
  };
}

/** Só origens com banco de dados completo servem para importar. */
function preencherSeletorDeOrigens(alvo) {
  elementos.seletorDeBaseParaImportar.replaceChildren();

  if (alvo.origens.length === 0) {
    elementos.seletorDeBaseParaImportar.append(
      criarElemento('option', null, alvo.mensagemSemOrigem),
    );
    elementos.seletorDeBaseParaImportar.disabled = true;
    elementos.botaoImportarBase.disabled = true;
    return;
  }

  for (const origem of alvo.origens) {
    const opcao = criarElemento('option', null, origem.rotulo);
    opcao.value = origem.id;
    elementos.seletorDeBaseParaImportar.append(opcao);
  }

  elementos.seletorDeBaseParaImportar.disabled = false;
  elementos.botaoImportarBase.disabled = false;
}

function importarDadosDaBase() {
  const origem = estado.alvoDoMcp?.origens.find(
    (candidata) => candidata.id === elementos.seletorDeBaseParaImportar.value,
  );

  if (!origem) {
    return;
  }

  const banco = origem.banco;
  preencherFormularioDoMcp({
    SANKHYA_DB_HOST: banco.host,
    SANKHYA_DB_PORT: String(banco.porta),
    SANKHYA_DB_SERVICE_NAME: banco.nomeDoServico,
    SANKHYA_DB_USER: banco.usuario,
    SANKHYA_DB_PASSWORD: banco.senha,
  });

  limparErro(elementos.erroMcp);
  exibirAviso(`Dados importados. Salve para gravar o ${NOME_DO_ARQUIVO_MCP}.`);
}

async function abrirModalDeMcp(alvo) {
  estado.alvoDoMcp = alvo;

  limparErro(elementos.erroMcp);
  preencherFormularioDoMcp({});
  preencherSeletorDeOrigens(alvo);
  definirVisibilidadeDaSenhaDoMcp(false);

  try {
    const arquivo = await alvo.ler();
    preencherFormularioDoMcp(arquivo.configuracao);
    elementos.modalMcpSubtitulo.textContent = arquivo.existe
      ? `Lido de ${alvo.caminho}\\${NOME_DO_ARQUIVO_MCP}`
      : `Será criado em ${alvo.caminho}\\${NOME_DO_ARQUIVO_MCP}`;
  } catch (erro) {
    exibirAviso(`Não foi possível ler o ${NOME_DO_ARQUIVO_MCP}: ${erro.message}`, 'erro');
    return;
  }

  elementos.modalMcp.showModal();
  elementos.campoMcpHost.focus();
}

function lerFormularioDoMcp() {
  return {
    SANKHYA_DB_HOST: elementos.campoMcpHost.value.trim(),
    SANKHYA_DB_PORT: elementos.campoMcpPorta.value.trim(),
    SANKHYA_DB_SERVICE_NAME: elementos.campoMcpServico.value.trim(),
    SANKHYA_DB_USER: elementos.campoMcpUsuario.value.trim(),
    SANKHYA_DB_PASSWORD: elementos.campoMcpSenha.value,
  };
}

function validarFormularioDoMcp(dados) {
  if (!dados.SANKHYA_DB_HOST) {
    return 'Informe o SANKHYA_DB_HOST.';
  }

  const porta = Number(dados.SANKHYA_DB_PORT);
  if (!Number.isInteger(porta) || porta < 1 || porta > 65535) {
    return 'O SANKHYA_DB_PORT deve ser um número inteiro entre 1 e 65535.';
  }

  if (!dados.SANKHYA_DB_SERVICE_NAME) {
    return 'Informe o SANKHYA_DB_SERVICE_NAME.';
  }

  if (!dados.SANKHYA_DB_USER) {
    return 'Informe o SANKHYA_DB_USER.';
  }

  if (!dados.SANKHYA_DB_PASSWORD) {
    return 'Informe o SANKHYA_DB_PASSWORD.';
  }

  return null;
}

async function salvarConfiguracaoMcp(evento) {
  evento.preventDefault();

  const dados = lerFormularioDoMcp();
  const mensagemDeErro = validarFormularioDoMcp(dados);
  if (mensagemDeErro) {
    exibirErro(elementos.erroMcp, mensagemDeErro);
    return;
  }

  limparErro(elementos.erroMcp);
  const alvo = estado.alvoDoMcp;

  await comBotaoOcupado(elementos.botaoSalvarMcp, 'Salvando…', async () => {
    try {
      await alvo.salvar(dados);

      // Recarrega para o botão trocar de cor com a nova situação do arquivo.
      await alvo.recarregar();
      elementos.modalMcp.close();
      exibirAviso(`${NOME_DO_ARQUIVO_MCP} gravado em ${alvo.caminho}.`);
    } catch (erro) {
      exibirErro(elementos.erroMcp, erro.message);
    }
  });
}

/* ------------------------------- sankhya id ------------------------------- */

/** Os elementos do cartão do Sankhya ID (e-mail, senha e conexões), pelo `data-papel`. */
function elementosDoSankhyaId() {
  const cartao = document.getElementById('cartao-sankhya-id');
  return {
    campoUsuario: cartao.querySelector('[data-papel="usuario"]'),
    campoSenha: cartao.querySelector('[data-papel="senha"]'),
    botaoVerSenha: cartao.querySelector('[data-papel="ver-senha"]'),
    seloDoSankhyaOm: cartao.querySelector('[data-papel="status-sankhya-erp"]'),
    seloDaExperience: cartao.querySelector('[data-papel="status-sankhya-experience"]'),
    acaoDoSankhyaOm: cartao.querySelector('[data-papel="acao-sankhya-erp"]'),
    acaoDaExperience: cartao.querySelector('[data-papel="acao-sankhya-experience"]'),
    botaoEntrarComGoogle: cartao.querySelector('[data-papel="entrar-com-google"]'),
    botaoConectarExperience: cartao.querySelector('[data-papel="conectar-experience"]'),
    botaoRemover: cartao.querySelector('[data-papel="remover"]'),
    aviso: cartao.querySelector('[data-papel="aviso"]'),
    erro: cartao.querySelector('[data-papel="erro"]'),
  };
}

/** Pinta o e-mail salvo e o aviso da migração. */
function renderizarSankhyaId(sankhyaId, status) {
  sankhyaId.campoUsuario.value = status.usuario;
  sankhyaId.aviso.textContent = status.aviso ?? '';
  sankhyaId.aviso.hidden = !status.aviso;
}

/** Conectado é ter a sessão capturada pelo app desktop; o resto é desconectado. */
const ROTULOS_DA_ACAO_DA_CONEXAO = { entrar: 'Entrar', renovar: 'Renovar' };

/*
 * O selo diz o estado real (o mesmo do sino), e o botão ao lado, quando há o que fazer,
 * abre a janela de login: Entrar, ou Renovar quando a sessão vence ainda no expediente.
 */
function renderizarConexao(selo, botao, status, nomeDoSistema) {
  const { texto, classe, acao } = seloDaConexao(status);
  selo.className = classe ? `selo-situacao ${classe}` : 'selo-situacao';
  selo.textContent = texto;
  botao.hidden = !acao;
  botao.dataset.acao = acao ?? '';
  botao.textContent = acao ? ROTULOS_DA_ACAO_DA_CONEXAO[acao] : '';
  botao.setAttribute(
    'aria-label',
    acao ? `${ROTULOS_DA_ACAO_DA_CONEXAO[acao]} no ${nomeDoSistema}` : '',
  );
}

/* O botão do selo: a janela de login do sistema, e o selo é refeito com o resultado. */
async function executarAcaoDaConexao(sankhyaId, botao, sistema) {
  limparErro(sankhyaId.erro);
  const renovar = botao.dataset.acao === 'renovar';
  let falha = '';
  await comBotaoOcupado(botao, renovar ? 'Renovando…' : 'Entrando…', async () => {
    try {
      await api.entrarNoSankhya(sistema, renovar);
    } catch (erro) {
      falha = erro.message;
    }
  });
  await atualizarConexoesEMostrarFalha(sankhyaId, falha);
}

/* O selo acompanha o sino: refeito quando chega um aviso de login, se a aba estiver aberta. */
function atualizarConexoesSeVisiveis() {
  if (!elementos.painelConfiguracaoSankhyaId.hidden) void atualizarCredenciaisSankhya();
}

/** Recarrega o Sankhya ID e as duas conexões; app desktop fora do ar avisa uma vez só. */
async function atualizarCredenciaisSankhya() {
  const sankhyaId = elementosDoSankhyaId();

  let shellDisponivel = true;
  try {
    ({ disponivel: shellDisponivel } = await api.shellSankhya());
  } catch {
    shellDisponivel = false;
  }
  elementos.avisoShellSankhya.hidden = shellDisponivel;
  limparErro(sankhyaId.erro);

  try {
    const { credenciais } = await api.credenciaisSankhya();
    const statusDe = (sistema) => credenciais.find((status) => status.sistema === sistema);
    // E-mail e aviso são os mesmos nos dois itens: vêm do Sankhya ID.
    if (credenciais.length) renderizarSankhyaId(sankhyaId, credenciais[0]);
    renderizarConexao(
      sankhyaId.seloDoSankhyaOm,
      sankhyaId.acaoDoSankhyaOm,
      statusDe('sankhya-erp') ?? {},
      'SankhyaOm',
    );
    renderizarConexao(
      sankhyaId.seloDaExperience,
      sankhyaId.acaoDaExperience,
      statusDe('sankhya-experience') ?? {},
      'Experience',
    );
    sankhyaId.campoSenha.value = statusDe('sankhya-experience')?.definido
      ? (await api.senhaSankhyaId()).senha
      : '';
  } catch (erro) {
    exibirErro(sankhyaId.erro, erro.message);
  }
}

/* O Sankhya ID mora numa aba das Configurações; quem a seleciona também a carrega. */
function abrirModalDeCredenciaisSankhya() {
  return abrirConfiguracaoNaAba(elementos.abaConfiguracaoSankhyaId);
}

async function carregarCodusuSankhyaOm() {
  limparErro(elementos.erroCodusu);
  elementos.campoConfigSankhyaOmCodUsu.value = '';
  try {
    const configuracao = await api.lerConfiguracao();
    elementos.campoConfigSankhyaOmCodUsu.value = configuracao.sankhyaOmCodUsu ?? '';
  } catch (erro) {
    exibirErro(elementos.erroCodusu, `Não foi possível ler o código de usuário: ${erro.message}`);
  }
}

/* Gravado sozinho, sem o formulário das configurações: é o único campo global daqui. */
async function salvarCodusuSankhyaOm() {
  limparErro(elementos.erroCodusu);
  await comBotaoOcupado(elementos.botaoSalvarCodusu, 'Salvando…', async () => {
    try {
      await api.salvarSankhyaOmCodUsu(elementos.campoConfigSankhyaOmCodUsu.value.trim());
      exibirAviso('Código de usuário do SankhyaOm salvo.');
    } catch (erro) {
      exibirErro(elementos.erroCodusu, erro.message);
    }
  });
}

/** Grava o e-mail (e a senha que estiver no campo); `null` quando o e-mail não serve. */
async function gravarSankhyaId(sankhyaId) {
  const usuario = sankhyaId.campoUsuario.value.trim();
  // O SankhyaOm entra pelo Sankhya Pass, que só aceita e-mail.
  if (!usuario.includes('@')) {
    exibirErro(sankhyaId.erro, 'Informe o seu e-mail.');
    sankhyaId.campoUsuario.focus();
    return null;
  }
  const status = await api.salvarSankhyaId(usuario, sankhyaId.campoSenha.value);
  renderizarSankhyaId(sankhyaId, status);
  return status;
}

/*
 * O mesmo botão do sino: abre a janela do login (Google e código do app autenticador) e
 * espera a pessoa terminar.
 */
async function entrarComGoogle(sankhyaId) {
  limparErro(sankhyaId.erro);
  let falha = '';
  const emailValido = await comBotaoOcupado(
    sankhyaId.botaoEntrarComGoogle,
    'Aguardando o login…',
    async () => {
      try {
        if (!(await gravarSankhyaId(sankhyaId))) return false;
        await api.entrarNoSankhya('sankhya-erp');
        exibirAviso('SankhyaOm conectado.');
      } catch (erro) {
        falha = erro.message;
      }
      return true;
    },
  );
  if (emailValido) await atualizarConexoesEMostrarFalha(sankhyaId, falha);
}

async function conectarExperience(sankhyaId) {
  limparErro(sankhyaId.erro);
  if (!sankhyaId.campoSenha.value) {
    exibirErro(sankhyaId.erro, 'Informe a senha do Experience.');
    sankhyaId.campoSenha.focus();
    return;
  }
  let falha = '';
  const emailValido = await comBotaoOcupado(
    sankhyaId.botaoConectarExperience,
    'Aguardando o código…',
    async () => {
      try {
        if (!(await gravarSankhyaId(sankhyaId))) return false;
        // A janela abre com o e-mail e a senha preenchidos; a pessoa digita o código do e-mail.
        await api.entrarNoSankhya('sankhya-experience');
        exibirAviso('Experience conectado.');
      } catch (erro) {
        falha = erro.message;
      }
      return true;
    },
  );
  if (emailValido) await atualizarConexoesEMostrarFalha(sankhyaId, falha);
}

/* A atualização limpa o erro do cartão: a falha do login entra depois, para ficar à vista. */
async function atualizarConexoesEMostrarFalha(sankhyaId, falha) {
  await atualizarCredenciaisSankhya();
  if (falha) exibirErro(sankhyaId.erro, falha);
}

async function removerSankhyaId(sankhyaId) {
  limparErro(sankhyaId.erro);
  await comBotaoOcupado(sankhyaId.botaoRemover, 'Removendo…', async () => {
    try {
      const status = await api.removerSankhyaId();
      sankhyaId.campoSenha.value = '';
      renderizarSankhyaId(sankhyaId, status);
      exibirAviso('Sankhya ID removido. SankhyaOm e Experience desconectados.');
      await atualizarCredenciaisSankhya();
    } catch (erro) {
      exibirErro(sankhyaId.erro, erro.message);
    }
  });
}

function registrarEventosDoSankhyaId(sankhyaId) {
  sankhyaId.botaoVerSenha.append(criarIcone(ICONES.olho));
  sankhyaId.botaoVerSenha.addEventListener('click', () => {
    definirVisibilidadeDoCampo(
      sankhyaId.campoSenha,
      sankhyaId.botaoVerSenha,
      sankhyaId.campoSenha.type === 'password',
    );
  });
  sankhyaId.botaoEntrarComGoogle.addEventListener('click', () => entrarComGoogle(sankhyaId));
  sankhyaId.botaoConectarExperience.addEventListener('click', () => conectarExperience(sankhyaId));
  sankhyaId.acaoDoSankhyaOm.addEventListener('click', () =>
    executarAcaoDaConexao(sankhyaId, sankhyaId.acaoDoSankhyaOm, 'sankhya-erp'),
  );
  sankhyaId.acaoDaExperience.addEventListener('click', () =>
    executarAcaoDaConexao(sankhyaId, sankhyaId.acaoDaExperience, 'sankhya-experience'),
  );
  sankhyaId.botaoRemover.addEventListener('click', () => removerSankhyaId(sankhyaId));
}

/* ----------------------------- configuração global ------------------------ */

/** Alterna entre as abas do modal de configuração. */
function selecionarAbaDaConfiguracao(abaEscolhida) {
  const abas = [
    { aba: elementos.abaConfiguracaoGeral, painel: elementos.painelConfiguracaoGeral },
    { aba: elementos.abaConfiguracaoSankhyaId, painel: elementos.painelConfiguracaoSankhyaId },
    { aba: elementos.abaConfiguracaoBackup, painel: elementos.painelConfiguracaoBackup },
    { aba: elementos.abaConfiguracaoMcp, painel: elementos.painelConfiguracaoMcp },
    { aba: elementos.abaConfiguracaoAtalhos, painel: elementos.painelConfiguracaoAtalhos },
    { aba: elementos.abaConfiguracaoSmtp, painel: elementos.painelConfiguracaoSmtp },
    { aba: elementos.abaConfiguracaoAvisos, painel: elementos.painelConfiguracaoAvisos },
    { aba: elementos.abaConfiguracaoKanban, painel: elementos.painelConfiguracaoKanban },
    { aba: elementos.abaConfiguracaoIa, painel: elementos.painelConfiguracaoIa },
    { aba: elementos.abaConfiguracaoAcessos, painel: elementos.painelConfiguracaoAcessos },
    { aba: elementos.abaConfiguracaoSobre, painel: elementos.painelConfiguracaoSobre },
  ];

  for (const { aba, painel } of abas) {
    const ativa = aba === abaEscolhida;
    aba.classList.toggle('ativa', ativa);
    aba.setAttribute('aria-selected', String(ativa));
    painel.hidden = !ativa;
  }

  // Sankhya ID, Backup e Kanban gravam na hora, cada um com seus botões: o Salvar do rodapé não vale.
  const gravaNaHora =
    abaEscolhida === elementos.abaConfiguracaoSankhyaId ||
    abaEscolhida === elementos.abaConfiguracaoBackup ||
    abaEscolhida === elementos.abaConfiguracaoKanban;
  elementos.botaoSalvarConfiguracao.hidden = gravaNaHora;
  elementos.botaoCancelarConfiguracao.textContent = gravaNaHora ? 'Fechar' : 'Cancelar';

  if (abaEscolhida === elementos.abaConfiguracaoSankhyaId) {
    void atualizarCredenciaisSankhya();
    void carregarCodusuSankhyaOm();
  } else if (abaEscolhida === elementos.abaConfiguracaoBackup) {
    void backup.abrir();
  } else if (abaEscolhida === elementos.abaConfiguracaoKanban) {
    void configuracaoDoKanban.carregar();
    void contaDoTrello.carregar();
  }
}

function preencherCamposDoMcpGlobal(configuracao) {
  elementos.campoConfigMcpHost.value = configuracao?.SANKHYA_DB_HOST ?? '';
  elementos.campoConfigMcpPorta.value = configuracao?.SANKHYA_DB_PORT ?? '';
  elementos.campoConfigMcpServico.value = configuracao?.SANKHYA_DB_SERVICE_NAME ?? '';
  elementos.campoConfigMcpUsuario.value = configuracao?.SANKHYA_DB_USER ?? '';
  elementos.campoConfigMcpSenha.value = configuracao?.SANKHYA_DB_PASSWORD ?? '';
}

/**
 * Preenche o caminho com a pasta do `.env` escolhido e as variáveis com o que ele
 * contém. A gravação continua no "Salvar" da janela.
 */
async function importarEnvDoMcpGlobal() {
  await comBotaoOcupado(elementos.botaoImportarEnvMcp, 'Importando…', async () => {
    try {
      const importado = await api.importarEnvDoMcpGlobal();
      // Sem resposta o usuário cancelou: o que já estava nos campos continua valendo.
      if (!importado) {
        return;
      }

      limparErro(elementos.erroConfiguracao);
      elementos.campoCaminhoSchemaMcp.value = importado.caminhoDoSchemaMcp;
      preencherCamposDoMcpGlobal(importado.configuracao);
    } catch (erro) {
      exibirErro(elementos.erroConfiguracao, erro.message);
    }
  });
}

function lerCamposDoMcpGlobal() {
  return {
    SANKHYA_DB_HOST: elementos.campoConfigMcpHost.value.trim(),
    SANKHYA_DB_PORT: elementos.campoConfigMcpPorta.value.trim(),
    SANKHYA_DB_SERVICE_NAME: elementos.campoConfigMcpServico.value.trim(),
    SANKHYA_DB_USER: elementos.campoConfigMcpUsuario.value.trim(),
    SANKHYA_DB_PASSWORD: elementos.campoConfigMcpSenha.value,
  };
}

/* ------------------------------- atalhos ---------------------------------- */

function criarCampoDeAtalho(valor, rotulo, exemplo, tamanhoMaximo) {
  const campo = criarElemento('input');
  campo.type = 'text';
  campo.value = valor;
  campo.maxLength = tamanhoMaximo;
  campo.autocomplete = 'off';
  campo.spellcheck = false;
  campo.placeholder = exemplo;
  campo.setAttribute('aria-label', rotulo);
  return campo;
}

/**
 * Uma linha do cadastro de atalhos.
 *
 * O id fica no `dataset` porque é ele que distingue um atalho já gravado de um
 * recém-adicionado — o que ainda não tem id ganha um no servidor.
 */
function criarLinhaDeAtalhoDaConfiguracao(atalho) {
  const linha = criarElemento('div', 'linha-atalho-config');
  linha.dataset.id = atalho.id;

  const nome = criarCampoDeAtalho(atalho.nome, 'Nome do atalho', 'Ex.: DataGrip', 60);
  const caminho = criarCampoDeAtalho(
    atalho.caminhoDoExecutavel,
    'Caminho do executável',
    'Ex.: C:\\Program Files\\JetBrains\\DataGrip\\bin\\datagrip64.exe',
    400,
  );

  const procurar = criarBotaoDeIcone('btn tiny', ICONES.pasta, 'Escolher o executável', () =>
    escolherExecutavelDoAtalho(caminho, procurar),
  );

  const remover = criarBotaoDeIcone('btn tiny danger', ICONES.lixeira, 'Remover atalho', () =>
    linha.remove(),
  );

  linha.append(nome, caminho, procurar, remover);
  return linha;
}

/**
 * Preenche o campo com o arquivo escolhido no seletor do sistema.
 *
 * O campo continua editável: dá para colar um caminho, ajustar o que veio do
 * seletor ou cadastrar o caminho de um programa ainda não instalado.
 */
async function escolherExecutavelDoAtalho(campoDoCaminho, botao) {
  await comBotaoOcupado(botao, null, async () => {
    try {
      const escolha = await api.selecionarExecutavel();
      // Sem resposta o usuário cancelou: o que já estava digitado continua valendo.
      if (escolha?.caminho) {
        campoDoCaminho.value = escolha.caminho;
      }
    } catch (erro) {
      exibirErro(elementos.erroConfiguracao, erro.message);
    }
  });
}

function adicionarLinhaDeAtalho(atalho) {
  const linha = criarLinhaDeAtalhoDaConfiguracao(atalho);
  elementos.listaDeAtalhosDaConfiguracao.append(linha);
  return linha;
}

function preencherAtalhosDaConfiguracao(atalhos) {
  elementos.listaDeAtalhosDaConfiguracao.replaceChildren();
  for (const atalho of atalhos) {
    adicionarLinhaDeAtalho(atalho);
  }
}

/** Linha em branco é descartada: é o que sobra de um "Adicionar" desistido. */
function lerAtalhosDaConfiguracao() {
  const linhas = [...elementos.listaDeAtalhosDaConfiguracao.children];

  return linhas
    .map((linha) => {
      const [campoDoNome, campoDoCaminho] = linha.querySelectorAll('input');
      return {
        id: linha.dataset.id,
        nome: campoDoNome.value.trim(),
        caminhoDoExecutavel: campoDoCaminho.value.trim(),
      };
    })
    .filter((atalho) => atalho.nome !== '' || atalho.caminhoDoExecutavel !== '')
    .map((atalho) => (atalho.id === '' ? { ...atalho, id: undefined } : atalho));
}

function validarAtalhos(atalhos) {
  for (const atalho of atalhos) {
    if (atalho.nome === '') {
      return 'Informe o nome do atalho.';
    }
    if (atalho.caminhoDoExecutavel === '') {
      return `Informe o caminho do executável do atalho "${atalho.nome}".`;
    }
  }

  return null;
}

/** Item da lista suspensa. O caminho completo fica no `title`, sem roubar largura. */
function criarItemDeAtalho(atalho) {
  const item = criarBotao('item-atalho', undefined, () =>
    executarAcaoDoSistema(async () => {
      await api.abrirAtalho(atalho.id);
      fecharListaDeAtalhos();
      exibirAviso(`${atalho.nome} iniciado.`);
    }, item),
  );

  item.title = `${atalho.nome} — ${atalho.caminhoDoExecutavel}`;
  item.append(criarElemento('span', 'atalho-nome', atalho.nome));
  return item;
}

/*
 * Os dois nós são criados junto com a lista, e não existem no HTML: guardá-los
 * aqui evita procurá-los no DOM a cada tecla digitada na busca.
 */
let buscaDeAtalhos = null;
let itensDaListaDeAtalhos = null;

function atalhoCasaComOFiltro(atalho, filtro) {
  if (filtro === '') {
    return true;
  }

  const alvo = `${atalho.nome} ${atalho.caminhoDoExecutavel}`.toLowerCase();
  return alvo.includes(filtro);
}

/* Só os itens são redesenhados: o campo de busca não pode perder o foco. */
function renderizarItensDaListaDeAtalhos(filtro) {
  itensDaListaDeAtalhos.replaceChildren();

  const encontrados = estado.atalhos.filter((atalho) => atalhoCasaComOFiltro(atalho, filtro));

  if (encontrados.length === 0) {
    itensDaListaDeAtalhos.append(
      criarElemento('p', 'lista-atalhos-vazia', 'Nenhum atalho com esse nome.'),
    );
    return;
  }

  for (const atalho of encontrados) {
    itensDaListaDeAtalhos.append(criarItemDeAtalho(atalho));
  }
}

/**
 * Campo de busca da lista, que só aparece quando ela fica grande demais para
 * ser lida de relance.
 *
 * O filtro casa nome e caminho: quem cadastra dois "IntelliJ" os distingue pela
 * pasta, e é ela que a pessoa lembra.
 */
function criarBuscaDeAtalhos() {
  const busca = criarElemento('input', 'busca-atalhos');
  busca.type = 'search';
  busca.placeholder = 'Buscar atalho';
  busca.setAttribute('aria-label', 'Buscar atalho');
  busca.autocomplete = 'off';

  busca.addEventListener('input', () => {
    renderizarItensDaListaDeAtalhos(busca.value.trim().toLowerCase());
  });

  return busca;
}

function renderizarListaDeAtalhos() {
  elementos.listaDeAtalhos.replaceChildren();
  buscaDeAtalhos = null;

  if (estado.atalhos.length === 0) {
    const vazia = criarElemento('p', 'lista-atalhos-vazia', 'Cadastre em Configurações › Atalhos.');
    const link = criarLinkDeConfiguracaoPendente('atalhos');
    link.addEventListener('click', fecharListaDeAtalhos);
    vazia.append(' ', link);
    elementos.listaDeAtalhos.append(vazia);
    return;
  }

  if (estado.atalhos.length > ATALHOS_ATE_DISPENSAR_A_BUSCA) {
    buscaDeAtalhos = criarBuscaDeAtalhos();
    elementos.listaDeAtalhos.append(buscaDeAtalhos);
  }

  itensDaListaDeAtalhos = criarElemento('div', 'itens-atalhos');
  elementos.listaDeAtalhos.append(itensDaListaDeAtalhos);
  renderizarItensDaListaDeAtalhos('');
}

function listaDeAtalhosEstaAberta() {
  return !elementos.listaDeAtalhos.hidden;
}

/*
 * A lista é posicionada por cima da tela, e não no fluxo: abrir e fechar não
 * desloca nada do que já está desenhado.
 */
function abrirListaDeAtalhos() {
  elementos.listaDeAtalhos.hidden = false;
  elementos.botaoAtalhos.setAttribute('aria-expanded', 'true');

  // Com a busca na tela, digitar já filtra: é o motivo de ela estar ali.
  buscaDeAtalhos?.focus();
}

function fecharListaDeAtalhos() {
  elementos.listaDeAtalhos.hidden = true;
  elementos.botaoAtalhos.setAttribute('aria-expanded', 'false');

  // A lista reabre inteira: um filtro esquecido esconderia atalhos sem motivo.
  if (buscaDeAtalhos && buscaDeAtalhos.value !== '') {
    buscaDeAtalhos.value = '';
    renderizarItensDaListaDeAtalhos('');
  }
}

function alternarListaDeAtalhos() {
  if (listaDeAtalhosEstaAberta()) {
    fecharListaDeAtalhos();
    return;
  }

  abrirListaDeAtalhos();
}

async function abrirModalDeConfiguracao() {
  limparErro(elementos.erroConfiguracao);
  elementos.situacaoOrganograma.textContent = '';
  void atualizarSituacaoDoOrganograma();
  selecionarAbaDaConfiguracao(elementos.abaConfiguracaoGeral);
  elementos.campoCaminhoSchemaMcp.value = '';
  preencherCamposDoMcpGlobal(null);
  definirVisibilidadeDoCampo(
    elementos.campoConfigMcpSenha,
    elementos.botaoVerSenhaConfigMcp,
    false,
  );
  elementos.campoIntervaloDeExecucaoAutomatica.value = INTERVALO_DE_EXECUCAO_AUTOMATICA_PADRAO_S;
  elementos.campoTempoLimite.value = TEMPO_LIMITE_PADRAO_S;
  elementos.campoDestinoDosLinks.value = DESTINO_DOS_LINKS_PADRAO;
  preencherAtalhosDaConfiguracao([]);
  elementos.campoCaminhoExecutavelDaIde.value = '';
  elementos.campoNomeDoUsuario.value = '';
  elementos.campoEmpresaDoUsuario.value = '';
  elementos.campoTimeDoUsuario.value = '';
  elementos.campoCargoDoUsuario.value = '';
  elementos.campoEmailDoUsuario.value = '';
  preencherAcessosDaConfiguracao(PERFIL_PADRAO, [], false);
  preencherNotificacoesDaConfiguracao(SMTP_PADRAO, ALERTA_DA_AGENDA_PADRAO, true);
  exibirResultadoDoTesteDoSmtp(null);
  definirVisibilidadeDoCampo(elementos.campoSmtpSenha, elementos.botaoVerSenhaSmtp, false);
  preencherAssistenteDeIaDaConfiguracao(
    ASSISTENTES_DA_CONFIGURACAO.kanban,
    ASSISTENTE_DE_IA_PADRAO,
  );
  preencherAssistenteDeIaDaConfiguracao(
    ASSISTENTES_DA_CONFIGURACAO.repositorio,
    ASSISTENTE_DE_IA_PADRAO,
  );
  elementos.campoOpcoesIaRepositorio.value = '';

  try {
    const configuracao = await api.lerConfiguracao();
    elementos.campoIntervaloDeExecucaoAutomatica.value =
      configuracao.intervaloDeExecucaoAutomaticaSegundos ??
      INTERVALO_DE_EXECUCAO_AUTOMATICA_PADRAO_S;
    elementos.campoTempoLimite.value = configuracao.tempoLimiteSegundos ?? TEMPO_LIMITE_PADRAO_S;
    elementos.campoCaminhoSchemaMcp.value = configuracao.caminhoDoSchemaMcp ?? '';
    elementos.campoDestinoDosLinks.value = configuracao.destinoDosLinks ?? DESTINO_DOS_LINKS_PADRAO;
    preencherAtalhosDaConfiguracao(configuracao.atalhos ?? []);
    elementos.campoCaminhoExecutavelDaIde.value = configuracao.caminhoDoExecutavelDaIde ?? '';
    elementos.campoNomeDoUsuario.value = configuracao.nomeDoUsuario ?? '';
    elementos.campoEmpresaDoUsuario.value = configuracao.empresaDoUsuario ?? '';
    elementos.campoTimeDoUsuario.value = configuracao.timeDoUsuario ?? '';
    elementos.campoCargoDoUsuario.value = configuracao.cargoDoUsuario ?? '';
    elementos.campoEmailDoUsuario.value = configuracao.emailDoUsuario ?? '';
    preencherAcessosDaConfiguracao(
      configuracao.perfil ?? PERFIL_PADRAO,
      configuracao.funcionalidadesOcultas ?? [],
      configuracao.terceiro ?? false,
    );
    preencherNotificacoesDaConfiguracao(
      configuracao.smtp ?? SMTP_PADRAO,
      configuracao.alertaDaAgenda ?? ALERTA_DA_AGENDA_PADRAO,
      configuracao.avisoDaBranchPrincipal ?? true,
    );
    preencherAssistenteDeIaDaConfiguracao(
      ASSISTENTES_DA_CONFIGURACAO.kanban,
      configuracao.assistenteDeIa ?? ASSISTENTE_DE_IA_PADRAO,
    );
    preencherAssistenteDeIaDaConfiguracao(
      ASSISTENTES_DA_CONFIGURACAO.repositorio,
      configuracao.assistenteDoRepositorio ?? ASSISTENTE_DE_IA_PADRAO,
    );
    elementos.campoOpcoesIaRepositorio.value = configuracao.assistenteDoRepositorio?.opcoes ?? '';
  } catch (erro) {
    exibirAviso(`Não foi possível carregar as configurações: ${erro.message}`, 'erro');
    return;
  }

  /*
   * O `.env` do MCP é lido à parte e não impede abrir o modal: pasta apagada
   * fora do HUB SNK só deixa os campos em branco, com aviso.
   */
  try {
    const arquivo = await api.lerConfiguracaoMcpGlobal();
    preencherCamposDoMcpGlobal(arquivo.configuracao);
  } catch (erro) {
    exibirAviso(`Não foi possível ler o .env do sankhya-schema-mcp: ${erro.message}`, 'erro');
  }

  // Recolhido a cada abertura: o que ficou expandido da última vez não conta.
  elementos.grupoSankhyaSchema.open = false;
  elementos.modalConfiguracao.showModal();
  // Os chips dos contatos em cópia precisam da lista atual para mostrar os nomes.
  void carregarContatos().then(() => campoDeContatosDoAlerta.renderizar());
  elementos.campoNomeDoUsuario.focus();
}

/* ------------------------ configuração inicial pendente ------------------- */

/* Quanto o botão do topo pisca antes de a configuração abrir. */
const DURACAO_DO_DESTAQUE_DA_CONFIGURACAO_MS = 450;

/* `abrirModalDeConfiguracao` desiste sem abrir quando não consegue ler a configuração. */
async function abrirConfiguracaoNaAba(aba, campo) {
  await abrirModalDeConfiguracao();
  if (!elementos.modalConfiguracao.open) {
    return;
  }
  selecionarAbaDaConfiguracao(aba);
  campo?.focus();
}

function abrirCredenciaisSankhyaNoCampo(campo) {
  return abrirConfiguracaoNaAba(elementos.abaConfiguracaoSankhyaId, campo);
}

/**
 * Para onde leva cada configuração que falta: o botão do topo que a abre e o campo que
 * recebe o foco. As chaves `codusu`, `login-erp`, `sessao-experience` e `ide` são as do
 * `configuracaoPendente` que o backend manda junto do erro.
 */
const DESTINOS_DE_CONFIGURACAO_PENDENTE = {
  codusu: {
    botao: () => elementos.botaoConfiguracao,
    abrir: () => abrirCredenciaisSankhyaNoCampo(elementos.campoConfigSankhyaOmCodUsu),
  },
  'login-erp': {
    botao: () => elementos.botaoConfiguracao,
    abrir: () => abrirCredenciaisSankhyaNoCampo(elementosDoSankhyaId().campoUsuario),
  },
  'sessao-experience': {
    botao: () => elementos.botaoConfiguracao,
    abrir: () => abrirCredenciaisSankhyaNoCampo(elementosDoSankhyaId().campoSenha),
  },
  ide: {
    botao: () => elementos.botaoConfiguracao,
    abrir: () =>
      abrirConfiguracaoNaAba(elementos.abaConfiguracaoGeral, elementos.campoCaminhoExecutavelDaIde),
  },
  'assistente-de-ia': {
    botao: () => elementos.botaoConfiguracao,
    abrir: () =>
      abrirConfiguracaoNaAba(elementos.abaConfiguracaoIa, elementos.campoAssistenteIaRepositorio),
  },
  atalhos: {
    botao: () => elementos.botaoConfiguracao,
    abrir: () =>
      abrirConfiguracaoNaAba(elementos.abaConfiguracaoAtalhos, elementos.botaoAdicionarAtalho),
  },
  smtp: {
    botao: () => elementos.botaoConfiguracao,
    abrir: () => abrirConfiguracaoNaAba(elementos.abaConfiguracaoSmtp, elementos.campoSmtpHost),
  },
  gitlab: {
    botao: () => elementos.botaoConfiguracaoAutosync,
    abrir: () => abrirConfiguracaoDoAutosync(),
  },
};

function destacarBotaoDoTopo(botao) {
  botao.classList.add('destaque-configuracao');
  return new Promise((resolver) => {
    setTimeout(() => {
      botao.classList.remove('destaque-configuracao');
      resolver();
    }, DURACAO_DO_DESTAQUE_DA_CONFIGURACAO_MS);
  });
}

/** O botão do topo pisca antes de abrir: é onde a pessoa acha a configuração da próxima vez. */
async function abrirConfiguracaoPendente(chave) {
  const destino = DESTINOS_DE_CONFIGURACAO_PENDENTE[chave];
  const botao = destino.botao();
  // Segundo clique durante a piscada não enfileira outra abertura.
  if (botao.classList.contains('destaque-configuracao')) {
    return;
  }
  await destacarBotaoDoTopo(botao);
  await destino.abrir();
}

function criarLinkDeConfiguracaoPendente(chave) {
  const link = criarElemento('button', 'link-configuracao', 'Abrir configuração');
  link.type = 'button';
  link.addEventListener('click', () => void abrirConfiguracaoPendente(chave));
  return link;
}

/** `null` quando o erro não é de configuração que falta. */
function criarLinkDaConfiguracaoDoErro(erro) {
  if (!Object.hasOwn(DESTINOS_DE_CONFIGURACAO_PENDENTE, erro.configuracaoPendente ?? '')) {
    return null;
  }
  return criarLinkDeConfiguracaoPendente(erro.configuracaoPendente);
}

function exibirErroComConfiguracao(elementoDeErro, erro) {
  exibirErro(elementoDeErro, erro.message);
  const link = criarLinkDaConfiguracaoDoErro(erro);
  if (link) {
    elementoDeErro.append(' ', link);
  }
}

/* Mesma regra do `smtpConfigurado` do backend (src/notificacoes/enviadorDeEmail.ts). */
function smtpConfigurado(smtp) {
  return Boolean(smtp?.host && smtp.remetente && smtp.destinatario);
}

/* Lembrete com e-mail e sem SMTP seria gravado sem nunca chegar a ninguém. */
async function avisarSmtpPendenteDoLembrete(enviaEmail) {
  const aviso = elementos.avisoSmtpLembrete;
  aviso.hidden = true;
  if (!enviaEmail) {
    return;
  }

  try {
    const configuracao = await api.lerConfiguracao();
    if (smtpConfigurado(configuracao.smtp)) {
      return;
    }
    aviso.replaceChildren(
      'Configure o SMTP (host, remetente e destinatário) para o e-mail sair.',
      ' ',
      criarLinkDeConfiguracaoPendente('smtp'),
    );
  } catch (erro) {
    aviso.replaceChildren(`Não foi possível conferir o SMTP: ${erro.message}`);
  }
  // A caixa pode ter sido desmarcada enquanto a configuração era lida.
  aviso.hidden = !elementos.campoEmailLembrete.checked;
}

/*
 * O mesmo padrão do servidor. Vale para todo link clicável do cadastro —
 * bases, repositório, links gerais e de projeto. Quem aplica a escolha é o
 * aplicativo desktop, na hora do clique.
 */
const DESTINO_DOS_LINKS_PADRAO = 'hub';

async function salvarConfiguracao(evento) {
  evento.preventDefault();

  /* Sem caminho não há `.env` a gravar, e as variáveis nem são enviadas. */
  const caminhoDoSchemaMcp = elementos.campoCaminhoSchemaMcp.value.trim();
  const mcp = caminhoDoSchemaMcp === '' ? undefined : lerCamposDoMcpGlobal();

  // Sem esta cobrança as variáveis digitadas seriam descartadas com "Configurações salvas.".
  if (!mcp && Object.values(lerCamposDoMcpGlobal()).some((valor) => valor !== '')) {
    selecionarAbaDaConfiguracao(elementos.abaConfiguracaoMcp);
    elementos.grupoSankhyaSchema.open = true;
    exibirErro(
      elementos.erroConfiguracao,
      'Informe o caminho do sankhya-schema-mcp ou importe o .env para gravar as variáveis.',
    );
    return;
  }

  if (mcp) {
    const mensagemDeErro = validarFormularioDoMcp(mcp);
    if (mensagemDeErro) {
      selecionarAbaDaConfiguracao(elementos.abaConfiguracaoMcp);
      elementos.grupoSankhyaSchema.open = true;
      exibirErro(elementos.erroConfiguracao, mensagemDeErro);
      return;
    }
  }

  const atalhos = lerAtalhosDaConfiguracao();
  const erroDosAtalhos = validarAtalhos(atalhos);
  if (erroDosAtalhos) {
    selecionarAbaDaConfiguracao(elementos.abaConfiguracaoAtalhos);
    exibirErro(elementos.erroConfiguracao, erroDosAtalhos);
    return;
  }

  const alertaDaAgenda = lerAlertaDaAgendaDaConfiguracao();
  const erroDoAlerta = validarAlertaDaAgenda(alertaDaAgenda);
  if (erroDoAlerta) {
    selecionarAbaDaConfiguracao(elementos.abaConfiguracaoAvisos);
    exibirErro(elementos.erroConfiguracao, erroDoAlerta);
    return;
  }

  limparErro(elementos.erroConfiguracao);
  await comBotaoOcupado(elementos.botaoSalvarConfiguracao, 'Salvando…', async () => {
    try {
      const salva = await api.salvarConfiguracao({
        caminhoDoSchemaMcp,
        mcp,
        intervaloDeExecucaoAutomaticaSegundos: Number(
          elementos.campoIntervaloDeExecucaoAutomatica.value,
        ),
        tempoLimiteSegundos: Number(elementos.campoTempoLimite.value),
        atalhos,
        destinoDosLinks: elementos.campoDestinoDosLinks.value,
        caminhoDoExecutavelDaIde: elementos.campoCaminhoExecutavelDaIde.value.trim(),
        perfil: elementos.campoPerfil.value,
        funcionalidadesOcultas: lerFuncionalidadesOcultasDaConfiguracao(),
        terceiro: elementos.campoTerceiro.checked,
        smtp: lerSmtpDaConfiguracao(),
        alertaDaAgenda,
        avisoDaBranchPrincipal: elementos.campoAvisoDaBranchPrincipal.checked,
        assistenteDeIa: lerAssistenteDeIaDaConfiguracao(ASSISTENTES_DA_CONFIGURACAO.kanban),
        assistenteDoRepositorio: {
          ...lerAssistenteDeIaDaConfiguracao(ASSISTENTES_DA_CONFIGURACAO.repositorio),
          opcoes: elementos.campoOpcoesIaRepositorio.value.trim(),
        },
        nomeDoUsuario: elementos.campoNomeDoUsuario.value.trim(),
        empresaDoUsuario: elementos.campoEmpresaDoUsuario.value.trim(),
        timeDoUsuario: elementos.campoTimeDoUsuario.value.trim(),
        cargoDoUsuario: elementos.campoCargoDoUsuario.value.trim(),
        emailDoUsuario: elementos.campoEmailDoUsuario.value.trim(),
      });
      elementos.modalConfiguracao.close();
      if (acessosMudaram(salva)) {
        recarregarPainelPorMudancaDeAcessos();
        return;
      }

      exibirAviso('Configurações salvas.');
      definirExecucaoAutomatica(Number(elementos.campoIntervaloDeExecucaoAutomatica.value));

      /* A resposta traz os ids gerados: é dela que a barra passa a viver. */
      estado.atalhos = salva.atalhos ?? [];
      estado.ideConfigurada = Boolean(salva.caminhoDoExecutavelDaIde);
      estado.assistenteDoRepositorio = salva.assistenteDoRepositorio?.assistente ?? 'auto';
      renderizarListaDeAtalhos();
    } catch (erro) {
      exibirErro(elementos.erroConfiguracao, erro.message);
    }
  });
}

/* ------------------------ assistentes de IA da aba IA ---------------------- */

const ASSISTENTE_DE_IA_PADRAO = { assistente: 'auto', modelo: '', raciocinio: '' };

const NOMES_DOS_ASSISTENTES_DE_IA = {
  auto: 'Automático (o primeiro instalado)',
  claude: 'Claude Code',
  codex: 'Codex',
  opencode: 'OpenCode',
  gemini: 'Gemini CLI',
  cursor: 'Cursor Agent',
};

/*
 * Os dois assistentes da aba IA, cada um com a sua escolha: o que gera as tarefas do
 * kanban e o que o botão do repositório abre no terminal. `modelo` e `raciocinio` ficam à
 * parte dos campos: a lista de modelos só chega depois que a aba IA abre, e redesenhar o
 * `<select>` antes disso perderia o que estava gravado.
 */
const ASSISTENTES_DA_CONFIGURACAO = {
  kanban: {
    campoAssistente: elementos.campoAssistenteIa,
    campoModelo: elementos.campoModeloIa,
    campoModeloOutro: elementos.campoModeloIaOutro,
    blocoModeloOutro: elementos.blocoModeloIaOutro,
    campoRaciocinio: elementos.campoRaciocinioIa,
    blocoRaciocinio: elementos.blocoRaciocinioIa,
    situacao: elementos.situacaoAssistenteIa,
    naoInstalado: 'Não encontrado nesta máquina: a análise vai falhar até ele ser instalado.',
    falaDoPdf: true,
    modelo: '',
    raciocinio: '',
  },
  repositorio: {
    campoAssistente: elementos.campoAssistenteIaRepositorio,
    campoModelo: elementos.campoModeloIaRepositorio,
    campoModeloOutro: elementos.campoModeloIaOutroRepositorio,
    blocoModeloOutro: elementos.blocoModeloIaOutroRepositorio,
    campoRaciocinio: elementos.campoRaciocinioIaRepositorio,
    blocoRaciocinio: elementos.blocoRaciocinioIaRepositorio,
    situacao: elementos.situacaoAssistenteIaRepositorio,
    naoInstalado: 'Não encontrado nesta máquina: o botão vai avisar até ele ser instalado.',
    falaDoPdf: false,
    modelo: '',
    raciocinio: '',
  },
};

/*
 * Os assistentes da máquina, lidos ao abrir a aba IA: listar os modelos roda o CLI de
 * cada um e leva alguns segundos, o que não pode atrasar a abertura das configurações.
 */
let assistentesDeIaDaMaquina = null;
let consultaDosAssistentesDeIa = null;

function preencherOpcoesDosAssistentesDeIa(grupo, selecionado) {
  const opcoes = Object.entries(NOMES_DOS_ASSISTENTES_DE_IA).map(([id, nome]) => {
    const situacao = assistentesDeIaDaMaquina?.find((assistente) => assistente.id === id);
    const naoInstalado = situacao && !situacao.instalado;
    const opcao = new Option(naoInstalado ? `${nome} (não instalado)` : nome, id);
    // O gravado continua escolhível mesmo sumido da máquina: senão o Salvar o trocaria calado.
    opcao.disabled = Boolean(naoInstalado) && id !== selecionado;
    return opcao;
  });
  grupo.campoAssistente.replaceChildren(...opcoes);
  grupo.campoAssistente.value = selecionado;
}

/* Valor da opção que abre o campo para digitar um modelo fora da lista. */
const OUTRO_MODELO_DE_IA = '__outro__';

const ROTULOS_DOS_NIVEIS_DE_RACIOCINIO = {
  minimal: 'Mínimo',
  low: 'Baixo',
  medium: 'Médio',
  high: 'Alto',
  xhigh: 'Muito alto',
  max: 'Máximo',
  ultra: 'Ultra',
};

function preencherAssistenteDeIaDaConfiguracao(grupo, configuracao) {
  preencherOpcoesDosAssistentesDeIa(grupo, configuracao.assistente);
  grupo.modelo = configuracao.modelo;
  grupo.raciocinio = configuracao.raciocinio ?? '';
  aplicarAssistenteEscolhido(grupo);
}

function lerAssistenteDeIaDaConfiguracao(grupo) {
  const assistente = grupo.campoAssistente.value;
  const automatico = assistente === 'auto';
  return {
    assistente,
    modelo: automatico ? '' : grupo.modelo.trim(),
    raciocinio: automatico || grupo.blocoRaciocinio.hidden ? '' : grupo.raciocinio,
  };
}

/* Os apelidos do Claude Code apontam sempre para o mais novo da família: o rótulo diz isso. */
function rotuloDoModeloDeIa(modelo) {
  return /^(opus|sonnet|haiku|fable)$/.test(modelo)
    ? `${modelo} (sempre o ${modelo.charAt(0).toUpperCase()}${modelo.slice(1)} mais novo)`
    : modelo;
}

/* Lista do assistente, mais "Padrão" e "Outro modelo…"; o gravado fora da lista vai para o Outro. */
function desenharModelosDeIa(grupo, situacao, automatico) {
  const modelos = situacao?.modelos ?? [];
  const padrao = situacao?.modeloPadrao
    ? `Padrão do assistente (${situacao.modeloPadrao})`
    : 'Padrão do assistente';
  const opcoes = [new Option(automatico ? 'Padrão do assistente escolhido' : padrao, '')];
  for (const modelo of modelos) {
    opcoes.push(new Option(rotuloDoModeloDeIa(modelo), modelo));
  }
  if (!automatico) {
    opcoes.push(new Option('Outro modelo…', OUTRO_MODELO_DE_IA));
  }
  grupo.campoModelo.replaceChildren(...opcoes);

  const naLista = grupo.modelo === '' || modelos.includes(grupo.modelo);
  grupo.campoModelo.value = naLista ? grupo.modelo : OUTRO_MODELO_DE_IA;
  grupo.campoModeloOutro.value = naLista ? '' : grupo.modelo;
  grupo.blocoModeloOutro.hidden = naLista;
}

/*
 * Os níveis do modelo escolhido. Modelo digitado em "Outro" fica com os níveis gerais do
 * assistente, quando ele tem (o Claude Code aceita o `--effort` em qualquer modelo).
 */
function niveisDoModeloDeIa(grupo, situacao) {
  const porModelo = situacao?.raciocinio ?? {};
  const modelo = grupo.modelo.trim();
  // Modelo da lista sem níveis (o Haiku) não tem a opção; só o digitado herda os gerais.
  const digitado = modelo !== '' && !(situacao?.modelos ?? []).includes(modelo);
  return porModelo[modelo] ?? (digitado && situacao?.id === 'claude' ? porModelo[''] : null);
}

function desenharRaciocinioDeIa(grupo, situacao, automatico) {
  const niveis = automatico ? null : niveisDoModeloDeIa(grupo, situacao);
  grupo.blocoRaciocinio.hidden = !niveis?.niveis.length;
  if (!niveis?.niveis.length) {
    return;
  }
  if (!niveis.niveis.includes(grupo.raciocinio)) {
    grupo.raciocinio = '';
  }
  const rotulo = (nivel) =>
    ROTULOS_DOS_NIVEIS_DE_RACIOCINIO[nivel]
      ? `${ROTULOS_DOS_NIVEIS_DE_RACIOCINIO[nivel]} (${nivel})`
      : nivel;
  const padrao = niveis.padrao ? `Padrão do modelo: ${rotulo(niveis.padrao)}` : 'Padrão do modelo';
  grupo.campoRaciocinio.replaceChildren(
    new Option(padrao, ''),
    ...niveis.niveis.map((nivel) => new Option(rotulo(nivel), nivel)),
  );
  grupo.campoRaciocinio.value = grupo.raciocinio;
}

function situacaoDoAssistenteDeIaEscolhido(grupo) {
  const id = grupo.campoAssistente.value;
  return assistentesDeIaDaMaquina?.find((assistente) => assistente.id === id);
}

/* Troca de assistente esvazia o modelo: o nome de um não vale para outro. */
function aplicarAssistenteEscolhido(grupo, { trocouDeAssistente = false } = {}) {
  const id = grupo.campoAssistente.value;
  const automatico = id === 'auto';
  if (automatico || trocouDeAssistente) {
    grupo.modelo = '';
    grupo.raciocinio = '';
  }
  const situacao = situacaoDoAssistenteDeIaEscolhido(grupo);
  desenharModelosDeIa(grupo, situacao, automatico);
  desenharRaciocinioDeIa(grupo, situacao, automatico);
  grupo.campoModelo.disabled = automatico;
  grupo.situacao.textContent = assistentesDeIaDaMaquina
    ? descreverAssistenteDeIa(grupo, id)
    : 'Abrindo a lista de assistentes instalados…';
}

function aplicarModeloEscolhido(grupo) {
  const outro = grupo.campoModelo.value === OUTRO_MODELO_DE_IA;
  grupo.blocoModeloOutro.hidden = !outro;
  grupo.modelo = outro ? grupo.campoModeloOutro.value : grupo.campoModelo.value;
  desenharRaciocinioDeIa(grupo, situacaoDoAssistenteDeIaEscolhido(grupo), false);
  if (outro) {
    grupo.campoModeloOutro.focus();
  }
}

function descreverAssistenteDeIa(grupo, id) {
  if (!assistentesDeIaDaMaquina) {
    return '';
  }
  if (id === 'auto') {
    const primeiro = assistentesDeIaDaMaquina.find((assistente) => assistente.instalado);
    return primeiro
      ? `Usa o ${primeiro.nome}, o primeiro instalado, com o modelo padrão dele.`
      : 'Nenhum assistente encontrado nesta máquina.';
  }
  const assistente = assistentesDeIaDaMaquina.find((item) => item.id === id);
  if (!assistente?.instalado) {
    return grupo.naoInstalado;
  }
  const partes = [`Instalado em ${assistente.caminho}.`];
  if (assistente.modeloPadrao) {
    partes.push(`Modelo padrão: ${assistente.modeloPadrao}.`);
  }
  if (grupo.falaDoPdf) {
    partes.push(
      assistente.lePdf
        ? 'Lê o PDF do escopo sozinho.'
        : 'Não lê PDF: o HUB SNK extrai o texto do PDF e manda junto.',
    );
  }
  return partes.join(' ');
}

async function carregarAssistentesDeIa(forcar = false) {
  const grupos = Object.values(ASSISTENTES_DA_CONFIGURACAO);
  if (assistentesDeIaDaMaquina && !forcar) {
    grupos.forEach((grupo) => aplicarAssistenteEscolhido(grupo));
    return;
  }
  if (!consultaDosAssistentesDeIa) {
    elementos.botaoAtualizarAssistentesIa.disabled = true;
    for (const grupo of grupos) {
      grupo.situacao.textContent = 'Procurando os assistentes instalados…';
    }
    consultaDosAssistentesDeIa = api
      .assistentesDeIa()
      .then(({ assistentes }) => {
        assistentesDeIaDaMaquina = assistentes;
      })
      .catch((erro) => {
        for (const grupo of grupos) {
          grupo.situacao.textContent = `Não foi possível procurar os assistentes: ${erro.message}`;
        }
      })
      .finally(() => {
        consultaDosAssistentesDeIa = null;
        elementos.botaoAtualizarAssistentesIa.disabled = false;
      });
  }
  await consultaDosAssistentesDeIa;
  if (assistentesDeIaDaMaquina) {
    for (const grupo of grupos) {
      preencherOpcoesDosAssistentesDeIa(grupo, grupo.campoAssistente.value);
      aplicarAssistenteEscolhido(grupo);
    }
  }
}

function ouvirCamposDoAssistenteDeIa(grupo) {
  grupo.campoAssistente.addEventListener('change', () =>
    aplicarAssistenteEscolhido(grupo, { trocouDeAssistente: true }),
  );
  grupo.campoModelo.addEventListener('change', () => aplicarModeloEscolhido(grupo));
  grupo.campoModeloOutro.addEventListener('input', () => {
    grupo.modelo = grupo.campoModeloOutro.value;
    desenharRaciocinioDeIa(grupo, situacaoDoAssistenteDeIaEscolhido(grupo), false);
  });
  grupo.campoRaciocinio.addEventListener('change', () => {
    grupo.raciocinio = grupo.campoRaciocinio.value;
  });
}

/* ----------------------------- token do GitLab ---------------------------- */

/* Host e token gravados quando o modal abriu: decide se o Salvar precisa regravá-los. */
let gitlabDaConfiguracao = { host: '', tokenDefinido: false };

/** Primeiro host GitLab entre os repositórios cadastrados: vira a sugestão do campo. */
function hostDoGitlabSugerido() {
  for (const cliente of estado.clientes) {
    for (const repositorio of cliente.repositorios) {
      try {
        const { hostname } = new URL(repositorio.url);
        if (hostname.includes('gitlab')) {
          return hostname;
        }
      } catch {
        // URL em outro formato (SSH curto): só não serve de sugestão.
      }
    }
  }
  return null;
}

function preencherGitlabDaConfiguracao(situacao) {
  gitlabDaConfiguracao = situacao;
  elementos.campoGitlabHost.value = situacao.host;
  const sugerido = hostDoGitlabSugerido();
  elementos.campoGitlabHost.placeholder = sugerido
    ? `Ex.: ${sugerido}`
    : 'Ex.: gitlab.empresa.com.br';
  elementos.campoGitlabToken.value = '';
  elementos.campoGitlabToken.placeholder = situacao.tokenDefinido
    ? 'Token gravado: digite outro para trocar'
    : 'Cole o Personal Access Token';
  definirVisibilidadeDoCampo(elementos.campoGitlabToken, elementos.botaoVerTokenGitlab, false);
  // O HUB não testa o token: o selo diz só que ele está gravado, não que vale.
  const selo = criarSeloDeEstado('neutro', situacao.tokenDefinido ? 'Token gravado' : 'Sem token');
  selo.title = situacao.tokenDefinido
    ? 'A validade não é testada aqui: um token vencido só aparece quando o GitLab recusar.'
    : '';
  elementos.situacaoTokenGitlab.replaceChildren(
    selo,
    criarElemento(
      'span',
      'texto-auxiliar',
      situacao.tokenDefinido
        ? 'Nas variáveis de ambiente do usuário. A validade só é conferida quando o GitLab é usado.'
        : 'Cole o Personal Access Token abaixo.',
    ),
  );
  elementos.botaoRemoverTokenGitlab.hidden = !situacao.tokenDefinido;
}

/** `null` quando nada mudou: sem token novo e com o mesmo host, não há o que gravar. */
function lerGitlabDaConfiguracao() {
  const host = elementos.campoGitlabHost.value.trim().toLowerCase();
  const token = elementos.campoGitlabToken.value.trim();
  if (token === '' && host === gitlabDaConfiguracao.host) {
    return null;
  }
  if (token === '' && !gitlabDaConfiguracao.tokenDefinido) {
    return host === '' ? null : { host, token: undefined };
  }
  return { host, token: token === '' ? undefined : token };
}

async function removerTokenDoGitlab() {
  elementos.botaoRemoverTokenGitlab.disabled = true;
  try {
    preencherGitlabDaConfiguracao(await api.removerTokenDoGitlab());
    exibirAviso('Token do GitLab removido.');
  } catch (erro) {
    exibirErro(elementos.erroConfiguracaoAutosync, erro.message);
  } finally {
    elementos.botaoRemoverTokenGitlab.disabled = false;
  }
}

/** A engrenagem da aba Git AutoSync: o host e o token do GitLab que o MR usa. */
async function abrirConfiguracaoDoAutosync() {
  limparErro(elementos.erroConfiguracaoAutosync);
  preencherGitlabDaConfiguracao({ host: '', tokenDefinido: false });
  try {
    preencherGitlabDaConfiguracao(await api.lerGitlab());
  } catch (erro) {
    exibirAviso(`Não foi possível ler o token do GitLab: ${erro.message}`, 'erro');
    return;
  }
  elementos.modalConfiguracaoAutosync.showModal();
  elementos.campoGitlabHost.focus();
}

async function salvarConfiguracaoDoAutosync(evento) {
  evento.preventDefault();
  const gitlab = lerGitlabDaConfiguracao();
  if (!gitlab) {
    elementos.modalConfiguracaoAutosync.close();
    return;
  }
  if (gitlab.host === '') {
    exibirErro(elementos.erroConfiguracaoAutosync, 'Informe o host do GitLab junto com o token.');
    return;
  }

  limparErro(elementos.erroConfiguracaoAutosync);
  elementos.botaoSalvarConfiguracaoAutosync.disabled = true;
  try {
    preencherGitlabDaConfiguracao(await api.definirGitlab(gitlab.host, gitlab.token));
    elementos.modalConfiguracaoAutosync.close();
    exibirAviso('Configurações do Git AutoSync salvas.');
  } catch (erro) {
    exibirErro(elementos.erroConfiguracaoAutosync, erro.message);
  } finally {
    elementos.botaoSalvarConfiguracaoAutosync.disabled = false;
  }
}

/* --------------------------------- acessos -------------------------------- */

/* Sem perfil gravado, o servidor responde desenvolvedor: nada oculto. */
const PERFIL_PADRAO = 'desenvolvedor';

/*
 * O Git dos diretórios do cliente: selo de situação, filtro e indicadores do Git, a seção
 * do Resumo, os itens da busca rápida, a aba MCP e o assistente do repositório nas
 * Configurações e os botões de terminal, IDE, assistente e MCP de cada diretório. A aba
 * Diretórios em si é `cliente.repositorios`.
 */
const FUNCIONALIDADE_GIT = 'cliente.git';

/*
 * O que só funciona com as credenciais do SankhyaOm ou do Experience. Com Terceiro,
 * somem por cima das caixas, sem mexer no que está gravado nelas.
 */
const FUNCIONALIDADES_QUE_DEPENDEM_DO_SANKHYA = new Set([
  'agenda',
  'os',
  'cliente.agenda',
  'cliente.os',
]);

/* Clientes (menu) e Geral (cliente) nunca estão no conjunto: não são ocultáveis. */
/* O Git AutoSync só publica executáveis para Windows: fora dele, some do menu e da aba Acessos. */
const AUTOSYNC_DISPONIVEL = navigator.userAgent.includes('Windows');
const FUNCIONALIDADES_DO_AUTOSYNC = new Set(['autosync', 'cliente.autosync']);

function funcionalidadeVisivel(chave) {
  if (!AUTOSYNC_DISPONIVEL && FUNCIONALIDADES_DO_AUTOSYNC.has(chave)) {
    return false;
  }
  if (estado.terceiro && FUNCIONALIDADES_QUE_DEPENDEM_DO_SANKHYA.has(chave)) {
    return false;
  }
  return !estado.funcionalidadesOcultas.has(chave);
}

/*
 * Abas do topo montadas com o conteúdo de outras funcionalidades: sem nenhuma delas
 * visível, a aba ficaria vazia. O aviso de versão do Resumo sozinho não segura a aba.
 */
function visualizacaoVisivel(chave) {
  if (chave === 'resumo') {
    return ['agenda', 'lembretes', 'os', FUNCIONALIDADE_GIT].some(funcionalidadeVisivel);
  }
  if (chave === 'kanban') {
    return funcionalidadeVisivel('kanban') && funcionalidadeVisivel('cliente.projetos');
  }
  return funcionalidadeVisivel(chave);
}

function esconderCaixasDoAutosyncForaDoWindows() {
  if (AUTOSYNC_DISPONIVEL) {
    return;
  }
  for (const caixa of elementos.caixasDeFuncionalidade) {
    if (FUNCIONALIDADES_DO_AUTOSYNC.has(caixa.dataset.funcionalidade)) {
      caixa.closest('label').hidden = true;
    }
  }
}

function preencherAcessosDaConfiguracao(perfil, funcionalidadesOcultas, terceiro) {
  elementos.campoPerfil.value = perfil;
  elementos.campoTerceiro.checked = terceiro;
  marcarFuncionalidadesVisiveis(funcionalidadesOcultas);
  bloquearCaixasQueDependemDoSankhya();
}

/* Desabilitada, a caixa mantém a marcação: desmarcar Terceiro devolve o que era. */
function bloquearCaixasQueDependemDoSankhya() {
  for (const caixa of elementos.caixasDeFuncionalidade) {
    if (FUNCIONALIDADES_QUE_DEPENDEM_DO_SANKHYA.has(caixa.dataset.funcionalidade)) {
      caixa.disabled = elementos.campoTerceiro.checked;
    }
  }
}

function marcarFuncionalidadesVisiveis(funcionalidadesOcultas) {
  for (const caixa of elementos.caixasDeFuncionalidade) {
    caixa.checked = !funcionalidadesOcultas.includes(caixa.dataset.funcionalidade);
  }
}

function lerFuncionalidadesOcultasDaConfiguracao() {
  return [...elementos.caixasDeFuncionalidade]
    .filter((caixa) => !caixa.checked)
    .map((caixa) => caixa.dataset.funcionalidade);
}

/* Trocar o perfil marca o preset dele; as caixas seguem editáveis depois. */
async function aplicarPresetDoPerfil() {
  try {
    const presets = await api.lerPresetsDosPerfis();
    marcarFuncionalidadesVisiveis(presets[elementos.campoPerfil.value] ?? []);
  } catch (erro) {
    exibirErro(
      elementos.erroConfiguracao,
      `Não foi possível ler o preset do perfil: ${erro.message}`,
    );
  }
}

/** Mostra ou esconde o menu principal e o que depende dos repositórios, e redesenha. */
function aplicarAcessos({ perfil, funcionalidadesOcultas = [], terceiro = false }) {
  estado.perfil = perfil;
  estado.funcionalidadesOcultas = new Set(funcionalidadesOcultas);
  estado.terceiro = terceiro;

  // O que usa as credenciais do Sankhya sem ser aba: some junto com Agenda e OS.
  elementos.abaConfiguracaoSankhyaId.hidden = terceiro;
  elementos.grupoAlertaAgenda.hidden = terceiro;
  // O alerta da Agenda é tudo o que a aba Avisos tem; com Terceiro o servidor nem o roda.
  elementos.abaConfiguracaoAvisos.hidden = terceiro;
  elementos.campoNomesCompletosCliente.hidden = terceiro;

  elementos.botaoVisualizacaoLocal.hidden = !funcionalidadeVisivel('local');
  elementos.botaoVisualizacaoAgenda.hidden = !funcionalidadeVisivel('agenda');
  elementos.botaoVisualizacaoOs.hidden = !funcionalidadeVisivel('os');
  elementos.botaoVisualizacaoLembretes.hidden = !funcionalidadeVisivel('lembretes');
  elementos.botaoVisualizacaoContatos.hidden = !funcionalidadeVisivel('contatos');
  elementos.botaoVisualizacaoAutosync.hidden = !funcionalidadeVisivel('autosync');
  elementos.botaoVisualizacaoResumo.hidden = !visualizacaoVisivel('resumo');
  elementos.botaoVisualizacaoKanban.hidden = !visualizacaoVisivel('kanban');

  const gitVisivel = funcionalidadeVisivel(FUNCIONALIDADE_GIT);
  elementos.botaoFiltros.hidden = !gitVisivel;
  // A aba MCP também guarda o MCP do kanban, que mora em Projetos: some só sem os dois.
  const projetosVisiveis = funcionalidadeVisivel('cliente.projetos');
  elementos.abaConfiguracaoMcp.hidden = !gitVisivel && !projetosVisiveis;
  elementos.grupoSankhyaSchema.hidden = !gitVisivel;
  elementos.grupoKanbanMcp.hidden = !projetosVisiveis;
  // Um assistente gera as tarefas do kanban, que mora em Projetos; o outro abre no repositório.
  elementos.abaConfiguracaoIa.hidden = !gitVisivel && !projetosVisiveis;
  elementos.grupoAssistenteIaKanban.hidden = !projetosVisiveis;
  elementos.grupoAssistenteIaRepositorio.hidden = !gitVisivel;
  elementos.abaConfiguracaoKanban.hidden = !projetosVisiveis;
  if (!gitVisivel) {
    // Filtro marcado e escondido sumiria com clientes sem o usuário ter como desfazer.
    estado.situacoesFiltradas.clear();
    definirPainelDeFiltros(false);
  }

  if (!visualizacaoVisivel(estado.visualizacao)) {
    alternarVisualizacao('clientes');
  }
  renderizar();
}

/* Compara com o que está em vigor na tela: só perfil, Terceiro ou caixas diferentes pedem recarga. */
function acessosMudaram({ perfil, funcionalidadesOcultas = [], terceiro = false }) {
  const emVigor = estado.funcionalidadesOcultas;
  return (
    perfil !== estado.perfil ||
    terceiro !== estado.terceiro ||
    funcionalidadesOcultas.length !== emVigor.size ||
    funcionalidadesOcultas.some((chave) => !emVigor.has(chave))
  );
}

/* Tempo para o aviso ser lido antes de a página sumir. */
const ESPERA_ANTES_DE_RECARREGAR_MS = 1500;

/** Recarregar monta o Painel do zero com os acessos novos, sem resto do estado anterior. */
function recarregarPainelPorMudancaDeAcessos() {
  exibirAviso('Acessos salvos. Recarregando o painel…');
  setTimeout(() => window.location.reload(), ESPERA_ANTES_DE_RECARREGAR_MS);
}

/* ----------------- correspondência de nome de cliente --------------------- */

const DIACRITICOS = /\p{Diacritic}/gu;

/* Fronteiras de camelCase: "NecoTruck" e "NFEEmissor" viram "Neco Truck" e "NFE Emissor". */
const FIM_DE_PALAVRA_ANTES_DE_MAIUSCULA = /(\p{Ll}|\p{N})(\p{Lu})/gu;
const SIGLA_ANTES_DE_PALAVRA = /(\p{Lu})(\p{Lu}\p{Ll})/gu;

/* O que não é letra nem dígito some da chave achatada. */
const FORA_DE_LETRA_OU_DIGITO = /[^\p{L}\p{N}]+/gu;

function separarCamelCase(valor) {
  return valor
    .replace(FIM_DE_PALAVRA_ANTES_DE_MAIUSCULA, '$1 $2')
    .replace(SIGLA_ANTES_DE_PALAVRA, '$1 $2');
}

function semAcentos(valor) {
  return valor.normalize('NFD').replace(DIACRITICOS, '');
}

/**
 * Só letras e dígitos, minúsculos e sem acento.
 *
 * "NecoTruck", "necotruck" e "Neco Truck" viram a mesma chave — é o que permite
 * a importação reconhecer o cliente já cadastrado escrito de outro jeito.
 */
function chaveAchatadaDeNome(valor) {
  return semAcentos(valor).toLocaleLowerCase('pt-BR').replace(FORA_DE_LETRA_OU_DIGITO, '');
}

/**
 * Nome exato do cliente cadastrado equivalente ao informado, ou vazio.
 *
 * Dois cadastros na mesma chave é ambiguidade: aí nenhum é escolhido, e o nome
 * digitado segue como está.
 */
function clienteCadastradoEquivalente(nome) {
  const alvo = chaveAchatadaDeNome(nome);
  if (!alvo) {
    return '';
  }

  const equivalentes = estado.clientes.filter(
    (cliente) => chaveAchatadaDeNome(cliente.nome) === alvo,
  );
  return equivalentes.length === 1 ? equivalentes[0].nome : '';
}

/* ----------------------- importação de favoritos -------------------------- */

/** Todos os favoritos da árvore, na mesma ordem em que aparecem na tela. */
function achatarFavoritos(nos) {
  return nos.flatMap((no) => (no.pasta ? achatarFavoritos(no.filhos) : [no]));
}

/* O arquivo do navegador guarda `javascript:`, `place:` e outros esquemas que o HUB SNK não abre. */
function favoritosImportaveis(nos) {
  return achatarFavoritos(nos).filter((favorito) => ehEnderecoNavegavel(favorito.url));
}

/* O mesmo trio que o servidor usa para recusar a importação. */
function chaveDeBase(nomeDoCliente, url, tipo) {
  return [nomeDoCliente, url, tipo]
    .map((valor) => valor.trim().toLocaleLowerCase('pt-BR'))
    .join('|');
}

function chavesDeBasesCadastradas() {
  const chaves = new Set();

  for (const cliente of estado.clientes) {
    for (const base of cliente.bases) {
      chaves.add(chaveDeBase(cliente.nome, base.url, base.tipo));
    }
  }

  return chaves;
}

/**
 * Uma linha por favorito marcado. Favoritos idênticos — mesmo nome e mesma URL —
 * viram uma linha só: o mesmo favorito não entra duas vezes na importação.
 */
function montarLinhasDaImportacao() {
  const identidadesVistas = new Set();
  const linhas = [];

  for (const favorito of achatarFavoritos(estado.importacao.pastas)) {
    if (!estado.importacao.selecionados.has(favorito.chave)) {
      continue;
    }

    const identidade = chaveDeBase(favorito.nome, favorito.url, '');
    if (identidadesVistas.has(identidade)) {
      continue;
    }
    identidadesVistas.add(identidade);

    const { nome, tipo } = separarTipoDoNome(favorito.nome);
    /* Havendo cadastro equivalente, a linha já nasce com o nome dele: a base
     * entra no cliente que existe em vez de criar um quase-igual. */
    const nomeDoCliente = clienteCadastradoEquivalente(nome) || nome;
    linhas.push({
      chave: favorito.chave,
      nome: nomeDoCliente,
      url: favorito.url,
      tipo,
      usuario: '',
      senha: '',
    });
  }

  return linhas;
}

function validarLinhaDaImportacao(linha, chavesCadastradas, contagemPorChave) {
  if (!linha.nome.trim()) {
    return 'Informe o nome do cliente.';
  }

  if (!ehEnderecoNavegavel(linha.url.trim())) {
    return 'Informe uma URL http ou https válida.';
  }

  if (!linha.tipo) {
    return 'Selecione o tipo da base.';
  }

  /* Usuário e senha ficam de fora: são opcionais também na importação. */
  const chave = chaveDeBase(linha.nome, linha.url, linha.tipo);

  if (chavesCadastradas.has(chave)) {
    return 'Este cliente já tem uma base com esta URL e este tipo.';
  }

  if (contagemPorChave.get(chave) > 1) {
    return 'Outra linha desta importação repete o mesmo nome, URL e tipo.';
  }

  return '';
}

/** Revalida o lote inteiro: duplicidade só aparece olhando as linhas em conjunto. */
function atualizarValidacaoDaImportacao() {
  const chavesCadastradas = chavesDeBasesCadastradas();
  const contagemPorChave = new Map();

  for (const linha of estado.importacao.linhas) {
    const chave = chaveDeBase(linha.nome, linha.url, linha.tipo);
    contagemPorChave.set(chave, (contagemPorChave.get(chave) ?? 0) + 1);
  }

  let tudoValido = true;

  for (const linha of estado.importacao.linhas) {
    const mensagem = validarLinhaDaImportacao(linha, chavesCadastradas, contagemPorChave);
    const elementoDeErro = estado.importacao.errosPorChave.get(linha.chave);

    if (elementoDeErro) {
      elementoDeErro.textContent = mensagem;
      elementoDeErro.hidden = mensagem === '';
    }

    if (mensagem) {
      tudoValido = false;
    }
  }

  elementos.botaoConcluirImportacao.disabled = !tudoValido;
  return tudoValido;
}

function criarEntradaDaImportacao(linha, propriedade, rotulo, opcoes) {
  const campo = criarElemento('div', opcoes.classe ? `campo ${opcoes.classe}` : 'campo');
  const identificador = `importacao-${propriedade}-${linha.chave}`;

  const etiqueta = criarElemento('label', null, rotulo);
  etiqueta.htmlFor = identificador;

  const entrada = document.createElement('input');
  entrada.id = identificador;
  entrada.type = opcoes.tipo ?? 'text';
  entrada.maxLength = opcoes.tamanhoMaximo;
  entrada.autocomplete = opcoes.tipo === 'password' ? 'new-password' : 'off';
  entrada.spellcheck = false;
  entrada.value = linha[propriedade];
  entrada.addEventListener('input', () => {
    linha[propriedade] = entrada.value;
    atualizarValidacaoDaImportacao();
  });

  campo.append(etiqueta, entrada);
  return campo;
}

function criarSeletorDeTipoDaImportacao(linha) {
  const campo = criarElemento('div', 'campo');
  const identificador = `importacao-tipo-${linha.chave}`;

  const etiqueta = criarElemento('label', null, 'Tipo de base');
  etiqueta.htmlFor = identificador;

  const seletor = document.createElement('select');
  seletor.id = identificador;

  const opcaoVazia = criarElemento('option', null, 'Selecione…');
  opcaoVazia.value = '';
  seletor.append(opcaoVazia);

  for (const [valor, rotulo] of Object.entries(ROTULOS_DE_TIPO_DE_BASE)) {
    const opcao = criarElemento('option', null, rotulo);
    opcao.value = valor;
    seletor.append(opcao);
  }

  seletor.value = linha.tipo;
  seletor.addEventListener('change', () => {
    linha.tipo = seletor.value;
    atualizarValidacaoDaImportacao();
  });

  campo.append(etiqueta, seletor);
  return campo;
}

function criarLinhaDeImportacao(linha) {
  const cartao = criarElemento('div', 'linha-de-importacao');

  const campos = criarElemento('div', 'linha-de-importacao-campos');
  campos.append(
    criarEntradaDaImportacao(linha, 'nome', 'Nome do cliente', { tamanhoMaximo: 120 }),
    criarEntradaDaImportacao(linha, 'url', 'URL', {
      tamanhoMaximo: 300,
      classe: 'campo-largura-total',
    }),
    criarSeletorDeTipoDaImportacao(linha),
    criarEntradaDaImportacao(linha, 'usuario', 'Usuário (opcional)', { tamanhoMaximo: 120 }),
    criarEntradaDaImportacao(linha, 'senha', 'Senha (opcional)', {
      tamanhoMaximo: 200,
      tipo: 'password',
    }),
  );

  const erro = criarElemento('p', 'erro-formulario');
  erro.hidden = true;
  estado.importacao.errosPorChave.set(linha.chave, erro);

  cartao.append(campos, erro);
  return cartao;
}

function renderizarLinhasDaImportacao() {
  estado.importacao.errosPorChave.clear();
  elementos.linhasDeImportacao.replaceChildren(
    ...estado.importacao.linhas.map((linha) => criarLinhaDeImportacao(linha)),
  );
  atualizarValidacaoDaImportacao();
}

/* ----------------- importação de repositórios locais ---------------------- */

const MODO_DE_CLIENTE_EXISTENTE = 'existente';
const MODO_DE_CLIENTE_NOVO = 'novo';

/* Valor reservado do seletor: nenhum cliente pode se chamar assim. */
const VALOR_DE_CLIENTE_NOVO = '\u0000novo-cliente';

/* Separadores usados em nome de pasta de repositório. */
const DELIMITADORES_DO_NOME = /[-_.\s+@/\\]+/;

/**
 * Minúsculas, sem acento e com o camelCase desfeito: "Smart Química",
 * "smart-quimica" e "SmartQuimica" viram o mesmo.
 */
function palavrasDoNome(valor) {
  return semAcentos(separarCamelCase(valor))
    .toLocaleLowerCase('pt-BR')
    .split(DELIMITADORES_DO_NOME)
    .filter(Boolean);
}

/*
 * Quantas palavras o nome do cliente precisa ter para valer o casamento colado.
 * Nome de uma palavra só é curto demais: "DS" abriria "dstech-...".
 */
const QUANTIDADE_MINIMA_DE_PALAVRAS_PARA_CASAMENTO_COLADO = 2;

/**
 * Cliente já cadastrado cujo nome abre o nome do repositório.
 *
 * "comelli-transportes-customizacoes" é do cliente "Comelli"; a comparação é
 * por palavra inteira para "DS" não casar com "dstech-...". Nome de cliente com
 * mais de uma palavra vence o de uma só, que é o palpite mais fraco.
 *
 * O casamento colado cobre o repositório que grudou as palavras sem maiúscula
 * ("necotruck-customizacoes" para o cliente "Neco Truck"), onde não há fronteira
 * nenhuma para separar.
 */
function clienteSugeridoParaRepositorio(nomeDoRepositorio) {
  const palavrasDoRepositorio = palavrasDoNome(nomeDoRepositorio);
  const chaveDoRepositorio = chaveAchatadaDeNome(nomeDoRepositorio);
  let melhorNome = '';
  let melhorQuantidade = 0;

  for (const cliente of estado.clientes) {
    const palavrasDoCliente = palavrasDoNome(cliente.nome);
    const combinaPorPalavras =
      palavrasDoCliente.length > 0 &&
      palavrasDoCliente.every((palavra, indice) => palavrasDoRepositorio[indice] === palavra);
    const combinaColado =
      palavrasDoCliente.length >= QUANTIDADE_MINIMA_DE_PALAVRAS_PARA_CASAMENTO_COLADO &&
      chaveDoRepositorio.startsWith(chaveAchatadaDeNome(cliente.nome));

    if ((combinaPorPalavras || combinaColado) && palavrasDoCliente.length > melhorQuantidade) {
      melhorNome = cliente.nome;
      melhorQuantidade = palavrasDoCliente.length;
    }
  }

  return melhorNome;
}

/** Palpite inicial do campo de cliente, um por repositório encontrado. */
function sugerirClientesDosRepositorios(repositorios) {
  return new Map(
    repositorios.map((repositorio) => [
      repositorio.caminho,
      { modo: MODO_DE_CLIENTE_EXISTENTE, nome: clienteSugeridoParaRepositorio(repositorio.nome) },
    ]),
  );
}

/* Sem remoto http/https o repositório também entra: fica sem URL, que é opcional. */
function repositoriosImportaveis() {
  return estado.importacao.repositoriosLocais.encontrados;
}

function renderizarPastasDaVarredura() {
  const { pastasVarridas } = estado.importacao.repositoriosLocais;

  elementos.pastasVarridas.replaceChildren(
    ...pastasVarridas.map((pasta) => criarLinhaDePastaVarrida(pasta)),
  );

  const plural = pastasVarridas.length > 1 ? 's' : '';
  elementos.resumoDasPastasVarridas.textContent =
    pastasVarridas.length === 0
      ? 'Nenhuma pasta adicionada.'
      : `${pastasVarridas.length} pasta${plural} adicionada${plural}.`;
  atualizarBotaoAvancarDaImportacao();
}

function criarLinhaDePastaVarrida(pasta) {
  const linha = criarElemento('div', 'pasta-varrida');

  const texto = criarElemento('span', 'pasta-varrida-caminho', pasta);
  texto.title = pasta;

  const remover = criarBotao('btn tiny ghost', 'Remover', () => removerPastaDaVarredura(pasta));

  linha.append(criarIcone(ICONES.pasta), texto, remover);
  return linha;
}

function removerPastaDaVarredura(pasta) {
  const local = estado.importacao.repositoriosLocais;
  local.pastasVarridas = local.pastasVarridas.filter((candidata) => candidata !== pasta);
  renderizarPastasDaVarredura();
}

/** Uma pasta por vez: o diálogo do sistema não faz seleção múltipla. */
async function adicionarPastaDaVarredura() {
  limparErro(elementos.erroImportacao);
  await comBotaoOcupado(elementos.botaoAdicionarPastaVarrida, 'Adicionando…', async () => {
    try {
      const escolha = await api.selecionarPasta();
      // Sem resposta o usuário cancelou o diálogo: nada a acrescentar.
      if (!escolha?.caminho) {
        return;
      }

      const { pastasVarridas } = estado.importacao.repositoriosLocais;
      if (pastasVarridas.includes(escolha.caminho)) {
        exibirAviso('Esta pasta já está na lista.');
        return;
      }

      estado.importacao.repositoriosLocais.pastasVarridas = [...pastasVarridas, escolha.caminho];
      renderizarPastasDaVarredura();
    } catch (erro) {
      exibirErro(elementos.erroImportacao, erro.message);
    }
  });
}

/**
 * Varre as pastas escolhidas e leva para a etapa da seleção.
 *
 * A varredura percorre disco e pode demorar em pasta grande, por isso o botão
 * fica desabilitado enquanto a resposta não chega.
 */
async function varrerPastasEscolhidas() {
  limparErro(elementos.erroImportacao);
  elementos.botaoAvancarImportacao.disabled = true;

  let repositorios;
  try {
    const resposta = await api.varrerRepositoriosLocais(
      estado.importacao.repositoriosLocais.pastasVarridas,
    );
    repositorios = resposta.repositorios;
  } catch (erro) {
    exibirErro(elementos.erroImportacao, erro.message);
    return;
  } finally {
    atualizarBotaoAvancarDaImportacao();
  }

  if (repositorios.length === 0) {
    exibirErro(elementos.erroImportacao, 'Nenhum repositório Git foi encontrado nessas pastas.');
    return;
  }

  estado.importacao.repositoriosLocais.encontrados = repositorios;
  estado.importacao.repositoriosLocais.selecionados = new Set();
  estado.importacao.repositoriosLocais.clientesPorCaminho =
    sugerirClientesDosRepositorios(repositorios);

  definirEtapaDaImportacao('repositorios');
  renderizarRepositoriosEncontrados();
}

function definirSelecaoDeRepositorios(repositorios, marcado) {
  const { selecionados } = estado.importacao.repositoriosLocais;

  for (const repositorio of repositorios) {
    if (marcado) {
      selecionados.add(repositorio.caminho);
    } else {
      selecionados.delete(repositorio.caminho);
    }
  }

  renderizarRepositoriosEncontrados();
}

/**
 * Cliente escolhido para um repositório.
 *
 * `modo` separa "escolhi um cadastro da lista" de "vou digitar um nome novo":
 * sem isso, o campo em branco de um cliente novo seria confundido com nenhuma
 * escolha feita.
 */
function clienteDoRepositorio(caminho) {
  return (
    estado.importacao.repositoriosLocais.clientesPorCaminho.get(caminho) ?? {
      modo: MODO_DE_CLIENTE_EXISTENTE,
      nome: '',
    }
  );
}

function definirClienteDoRepositorio(caminho, escolha) {
  estado.importacao.repositoriosLocais.clientesPorCaminho.set(caminho, escolha);
  atualizarValidacaoDosRepositorios();
}

function criarSeletorDeClienteDoRepositorio(repositorio, aoTrocarDeModo) {
  const escolha = clienteDoRepositorio(repositorio.caminho);
  const seletor = document.createElement('select');
  seletor.id = `repositorio-cliente-${repositorio.caminho}`;

  const opcaoVazia = criarElemento('option', null, 'Selecione…');
  opcaoVazia.value = '';
  seletor.append(opcaoVazia);

  for (const cliente of estado.clientes) {
    const opcao = criarElemento('option', null, cliente.nome);
    opcao.value = cliente.nome;
    seletor.append(opcao);
  }

  const opcaoDeNovo = criarElemento('option', null, 'Novo cliente…');
  opcaoDeNovo.value = VALOR_DE_CLIENTE_NOVO;
  seletor.append(opcaoDeNovo);

  seletor.value = escolha.modo === MODO_DE_CLIENTE_NOVO ? VALOR_DE_CLIENTE_NOVO : escolha.nome;
  seletor.addEventListener('change', () => {
    const ehNovo = seletor.value === VALOR_DE_CLIENTE_NOVO;
    definirClienteDoRepositorio(repositorio.caminho, {
      modo: ehNovo ? MODO_DE_CLIENTE_NOVO : MODO_DE_CLIENTE_EXISTENTE,
      nome: ehNovo ? '' : seletor.value,
    });
    aoTrocarDeModo(ehNovo);
  });

  return seletor;
}

function criarEntradaDeClienteNovo(repositorio) {
  const entrada = document.createElement('input');
  entrada.type = 'text';
  entrada.maxLength = 120;
  entrada.autocomplete = 'off';
  entrada.spellcheck = false;
  entrada.placeholder = 'Nome do novo cliente';
  entrada.value = clienteDoRepositorio(repositorio.caminho).nome;
  entrada.addEventListener('input', () => {
    definirClienteDoRepositorio(repositorio.caminho, {
      modo: MODO_DE_CLIENTE_NOVO,
      nome: entrada.value,
    });
  });

  return entrada;
}

function criarCampoDeClienteDoRepositorio(repositorio) {
  const campo = criarElemento('div', 'campo campo-de-cliente-do-repositorio');

  const etiqueta = criarElemento('label', null, 'Cliente');
  etiqueta.htmlFor = `repositorio-cliente-${repositorio.caminho}`;

  const entradaDeNovo = criarEntradaDeClienteNovo(repositorio);
  /* Trocar a visibilidade aqui, e não redesenhando a lista, preserva o foco. */
  const exibirEntradaDeNovo = (visivel) => {
    entradaDeNovo.hidden = !visivel;
    /* O seletor zera o nome ao trocar de modo; o campo acompanha. */
    entradaDeNovo.value = '';
    if (visivel) {
      entradaDeNovo.focus();
    }
  };

  const seletor = criarSeletorDeClienteDoRepositorio(repositorio, exibirEntradaDeNovo);
  entradaDeNovo.hidden = clienteDoRepositorio(repositorio.caminho).modo !== MODO_DE_CLIENTE_NOVO;

  campo.append(etiqueta, seletor, entradaDeNovo);
  return campo;
}

function criarLinhaDeRepositorioEncontrado(repositorio) {
  const cartao = criarElemento('div', 'repositorio-encontrado');

  const caixa = document.createElement('input');
  caixa.type = 'checkbox';
  caixa.checked = estado.importacao.repositoriosLocais.selecionados.has(repositorio.caminho);
  caixa.addEventListener('change', () =>
    definirSelecaoDeRepositorios([repositorio], caixa.checked),
  );

  const identificacao = criarElemento('div', 'repositorio-encontrado-identificacao');
  identificacao.append(
    criarElemento('strong', null, repositorio.nome),
    criarElemento('span', 'repositorio-encontrado-caminho', repositorio.caminho),
    criarElemento(
      'span',
      'repositorio-encontrado-detalhe',
      repositorio.url || 'Sem remoto http ou https: entra sem URL.',
    ),
    criarElemento(
      'span',
      'repositorio-encontrado-detalhe',
      repositorio.branch ? `Branch: ${repositorio.branch}` : 'Sem commits',
    ),
  );

  const cabecalho = criarElemento('label', 'repositorio-encontrado-cabecalho');
  cabecalho.append(caixa, identificacao);

  const erro = criarElemento('p', 'erro-formulario');
  erro.hidden = true;
  estado.importacao.repositoriosLocais.errosPorCaminho.set(repositorio.caminho, erro);

  cartao.append(cabecalho, criarCampoDeClienteDoRepositorio(repositorio), erro);
  return cartao;
}

function renderizarRepositoriosEncontrados() {
  const rolagem = elementos.repositoriosEncontrados.scrollTop;
  estado.importacao.repositoriosLocais.errosPorCaminho.clear();
  elementos.repositoriosEncontrados.replaceChildren(
    ...estado.importacao.repositoriosLocais.encontrados.map((repositorio) =>
      criarLinhaDeRepositorioEncontrado(repositorio),
    ),
  );
  elementos.repositoriosEncontrados.scrollTop = rolagem;

  const quantidade = estado.importacao.repositoriosLocais.selecionados.size;
  const plural = quantidade > 1 ? 's' : '';
  elementos.resumoDosRepositorios.textContent =
    quantidade === 0
      ? 'Nenhum repositório selecionado.'
      : `${quantidade} repositório${plural} selecionado${plural}.`;
  atualizarValidacaoDosRepositorios();
}

/*
 * Os mesmos critérios que o servidor usa para recusar a importação: cliente + diretório
 * (sem diferenciar maiúsculas nem barra final) e cliente + URL, só quando há URL.
 */
function chaveDeDiretorio(nomeDoCliente, caminho) {
  const pasta = caminho.trim().replace(/\\/g, '/').replace(/\/+$/, '');
  return `${nomeDoCliente.trim()}|pasta|${pasta}`.toLocaleLowerCase('pt-BR');
}

function chaveDeUrl(nomeDoCliente, url) {
  return url ? `${nomeDoCliente.trim()}|url|${url.trim()}`.toLocaleLowerCase('pt-BR') : null;
}

function chavesDeRepositoriosCadastrados() {
  const chaves = new Set();

  for (const cliente of estado.clientes) {
    for (const repositorio of cliente.repositorios) {
      if (repositorio.caminhoLocal) {
        chaves.add(chaveDeDiretorio(cliente.nome, repositorio.caminhoLocal));
      }
      if (repositorio.url) {
        chaves.add(chaveDeUrl(cliente.nome, repositorio.url));
      }
    }
  }

  return chaves;
}

/** Os repositórios marcados, com o cliente digitado em cada um. */
function repositoriosSelecionadosParaImportacao() {
  const { selecionados } = estado.importacao.repositoriosLocais;

  return repositoriosImportaveis()
    .filter((repositorio) => selecionados.has(repositorio.caminho))
    .map((repositorio) => ({
      ...repositorio,
      nomeDoCliente: clienteDoRepositorio(repositorio.caminho).nome,
    }));
}

function validarRepositorioSelecionado(selecionado, chavesCadastradas, contagemPorChave) {
  if (!selecionado.nomeDoCliente.trim()) {
    return 'Informe o cliente deste repositório.';
  }

  const chaveDaPasta = chaveDeDiretorio(selecionado.nomeDoCliente, selecionado.caminho);
  const chaveDaUrl = chaveDeUrl(selecionado.nomeDoCliente, selecionado.url);

  if (chavesCadastradas.has(chaveDaPasta)) {
    return 'Este cliente já tem este diretório.';
  }

  if (chavesCadastradas.has(chaveDaUrl)) {
    return 'Este cliente já tem um repositório com esta URL.';
  }

  if (contagemPorChave.get(chaveDaPasta) > 1) {
    return 'Outro repositório desta importação repete o mesmo cliente e o mesmo diretório.';
  }

  if (chaveDaUrl && contagemPorChave.get(chaveDaUrl) > 1) {
    return 'Outro repositório desta importação repete o mesmo cliente e a mesma URL.';
  }

  return '';
}

/** Revalida o lote inteiro: duplicidade só aparece olhando as linhas em conjunto. */
function atualizarValidacaoDosRepositorios() {
  const selecionados = repositoriosSelecionadosParaImportacao();
  const chavesCadastradas = chavesDeRepositoriosCadastrados();
  const contagemPorChave = new Map();

  for (const selecionado of selecionados) {
    const chaves = [
      chaveDeDiretorio(selecionado.nomeDoCliente, selecionado.caminho),
      chaveDeUrl(selecionado.nomeDoCliente, selecionado.url),
    ].filter(Boolean);
    for (const chave of chaves) {
      contagemPorChave.set(chave, (contagemPorChave.get(chave) ?? 0) + 1);
    }
  }

  let tudoValido = selecionados.length > 0;

  for (const elementoDeErro of estado.importacao.repositoriosLocais.errosPorCaminho.values()) {
    elementoDeErro.textContent = '';
    elementoDeErro.hidden = true;
  }

  for (const selecionado of selecionados) {
    const mensagem = validarRepositorioSelecionado(
      selecionado,
      chavesCadastradas,
      contagemPorChave,
    );
    const elementoDeErro = estado.importacao.repositoriosLocais.errosPorCaminho.get(
      selecionado.caminho,
    );

    if (elementoDeErro) {
      elementoDeErro.textContent = mensagem;
      elementoDeErro.hidden = mensagem === '';
    }

    if (mensagem) {
      tudoValido = false;
    }
  }

  elementos.botaoConcluirImportacao.disabled = !tudoValido;
  return tudoValido;
}

async function concluirImportacaoDeRepositorios() {
  if (!atualizarValidacaoDosRepositorios()) {
    exibirErro(
      elementos.erroImportacao,
      'Marque ao menos um repositório e corrija os destacados antes de concluir.',
    );
    return;
  }

  limparErro(elementos.erroImportacao);
  const repositorios = repositoriosSelecionadosParaImportacao().map((selecionado) => ({
    nomeDoCliente: selecionado.nomeDoCliente.trim(),
    url: selecionado.url,
    caminhoLocal: selecionado.caminho,
  }));

  await comBotaoOcupado(elementos.botaoConcluirImportacao, 'Importando…', async () => {
    try {
      const resultado = await api.importarRepositorios(repositorios);
      await recarregarClientes();
      elementos.modalImportacao.close();
      exibirAviso(
        `${resultado.repositoriosImportados} repositório(s) importado(s), ${resultado.clientesCriados} cliente(s) criado(s).`,
      );
    } catch (erro) {
      exibirErro(elementos.erroImportacao, erro.message);
    }
  });
}

function criarNoDeFavorito(favorito) {
  const linha = criarElemento('label', 'no-de-favorito');
  const importavel = ehEnderecoNavegavel(favorito.url);

  const caixa = document.createElement('input');
  caixa.type = 'checkbox';
  caixa.checked = estado.importacao.selecionados.has(favorito.chave);
  caixa.disabled = !importavel;
  caixa.addEventListener('change', () => definirSelecaoDeFavoritos([favorito], caixa.checked));

  const texto = criarElemento('span', 'no-de-favorito-texto');
  texto.append(
    criarElemento('strong', null, favorito.nome),
    criarElemento('span', null, favorito.url),
  );

  if (!importavel) {
    linha.classList.add('desabilitado');
    linha.title = 'Só é possível importar endereços http ou https.';
  }

  linha.append(caixa, texto);
  return linha;
}

function criarNoDePasta(pasta) {
  const selecionaveis = favoritosImportaveis(pasta.filhos);
  const marcados = selecionaveis.filter((favorito) =>
    estado.importacao.selecionados.has(favorito.chave),
  ).length;

  const caixa = document.createElement('input');
  caixa.type = 'checkbox';
  caixa.disabled = selecionaveis.length === 0;
  caixa.checked = selecionaveis.length > 0 && marcados === selecionaveis.length;
  caixa.indeterminate = marcados > 0 && marcados < selecionaveis.length;
  caixa.addEventListener('change', () => definirSelecaoDeFavoritos(selecionaveis, caixa.checked));

  const cabecalho = criarElemento('label', 'no-de-pasta-cabecalho');
  cabecalho.append(caixa, criarIcone(ICONES.pasta), criarElemento('span', null, pasta.nome));

  const filhos = criarElemento('div', 'no-de-pasta-filhos');
  filhos.append(...pasta.filhos.map((no) => criarNoDaArvore(no)));

  const bloco = criarElemento('div', 'no-de-pasta');
  bloco.append(cabecalho, filhos);
  return bloco;
}

function criarNoDaArvore(no) {
  return no.pasta ? criarNoDePasta(no) : criarNoDeFavorito(no);
}

/*
 * Marcar uma pasta mexe em todos os favoritos abaixo dela, então a árvore
 * inteira é redesenhada — é o que mantém as caixas das pastas coerentes com o
 * que está marcado. O scroll é preservado para a lista não pular sob o cursor.
 */
function definirSelecaoDeFavoritos(favoritos, marcado) {
  for (const favorito of favoritos) {
    if (marcado) {
      estado.importacao.selecionados.add(favorito.chave);
    } else {
      estado.importacao.selecionados.delete(favorito.chave);
    }
  }

  renderizarArvoreDeFavoritos();
}

function renderizarArvoreDeFavoritos() {
  const rolagem = elementos.arvoreDeFavoritos.scrollTop;
  elementos.arvoreDeFavoritos.replaceChildren(
    ...estado.importacao.pastas.map((no) => criarNoDaArvore(no)),
  );
  elementos.arvoreDeFavoritos.scrollTop = rolagem;

  const quantidade = estado.importacao.selecionados.size;
  const plural = quantidade > 1 ? 's' : '';
  elementos.resumoDaSelecao.textContent =
    quantidade === 0
      ? 'Nenhum favorito selecionado.'
      : `${quantidade} favorito${plural} selecionado${plural}.`;
  atualizarBotaoAvancarDaImportacao();
}

function atualizarBotaoAvancarDaImportacao() {
  const condicao = CONDICOES_PARA_AVANCAR[estado.importacao.etapa];
  elementos.botaoAvancarImportacao.hidden = condicao === undefined;
  elementos.botaoAvancarImportacao.disabled = condicao !== undefined && !condicao();
}

function definirEtapaDaImportacao(etapa) {
  estado.importacao.etapa = etapa;
  limparErro(elementos.erroImportacao);

  elementos.modalImportacaoSubtitulo.textContent = ETAPAS_DA_IMPORTACAO[etapa].subtitulo;
  elementos.etapaImportacaoOrigem.hidden = etapa !== 'origem';
  elementos.etapaImportacaoArquivo.hidden = etapa !== 'arquivo';
  elementos.etapaImportacaoArvore.hidden = etapa !== 'arvore';
  elementos.etapaImportacaoFormulario.hidden = etapa !== 'formulario';
  elementos.etapaImportacaoPastas.hidden = etapa !== 'pastas';
  elementos.etapaImportacaoRepositorios.hidden = etapa !== 'repositorios';
  elementos.etapaImportacaoArquivoDeCadastros.hidden = etapa !== 'arquivoDeCadastros';
  elementos.etapaImportacaoCadastros.hidden = etapa !== 'cadastros';

  elementos.botaoVoltarImportacao.hidden = ETAPAS_DA_IMPORTACAO[etapa].anterior === null;
  elementos.botaoConcluirImportacao.hidden = !ETAPAS_FINAIS_DA_IMPORTACAO.has(etapa);
  atualizarBotaoAvancarDaImportacao();
}

function abrirModalDeImportacao() {
  estado.importacao.origem = '';
  estado.importacao.nomeDoArquivo = '';
  estado.importacao.pastas = [];
  estado.importacao.selecionados = new Set();
  estado.importacao.linhas = [];
  estado.importacao.errosPorChave.clear();

  elementos.campoArquivoDeFavoritos.value = '';
  elementos.nomeDoArquivoDeFavoritos.textContent = '';
  elementos.nomeDoArquivoDeFavoritos.hidden = true;
  estado.importacao.repositoriosLocais = {
    pastasVarridas: [],
    encontrados: [],
    selecionados: new Set(),
    clientesPorCaminho: new Map(),
    errosPorCaminho: new Map(),
  };

  estado.importacao.cadastros = {
    nomeDoArquivo: '',
    clientes: [],
    avisos: [],
    clientesNovos: [],
    basesNovas: [],
    conflitos: [],
    decisoes: new Map(),
  };
  elementos.campoArquivoDeCadastros.value = '';
  elementos.nomeDoArquivoDeCadastros.textContent = '';
  elementos.nomeDoArquivoDeCadastros.hidden = true;

  elementos.arvoreDeFavoritos.replaceChildren();
  elementos.linhasDeImportacao.replaceChildren();
  elementos.linhasDeCadastros.replaceChildren();
  elementos.pastasVarridas.replaceChildren();
  elementos.repositoriosEncontrados.replaceChildren();
  elementos.resumoDasPastasVarridas.textContent = 'Nenhuma pasta adicionada.';
  elementos.resumoDosRepositorios.textContent = 'Nenhum repositório selecionado.';
  elementos.resumoDosCadastros.textContent = 'Nada para importar.';
  elementos.acoesDosConflitos.hidden = true;
  for (const opcao of elementos.formularioImportacao.querySelectorAll('input[type="radio"]')) {
    opcao.checked = false;
  }

  definirEtapaDaImportacao('origem');
  elementos.modalImportacao.showModal();
}

/** Lê o arquivo no próprio navegador e já avança para a árvore de favoritos. */
async function carregarArquivoDeFavoritos(arquivo) {
  if (!arquivo) {
    return;
  }

  let pastas;
  try {
    pastas = lerArvoreDeFavoritos(await arquivo.text());
  } catch (erro) {
    exibirErro(elementos.erroImportacao, erro.message);
    return;
  }

  estado.importacao.pastas = pastas;
  estado.importacao.nomeDoArquivo = arquivo.name;
  estado.importacao.selecionados = new Set();

  elementos.nomeDoArquivoDeFavoritos.textContent = `Arquivo: ${arquivo.name}`;
  elementos.nomeDoArquivoDeFavoritos.hidden = false;

  definirEtapaDaImportacao('arvore');
  renderizarArvoreDeFavoritos();
}

function avancarImportacao() {
  if (estado.importacao.etapa === 'origem') {
    definirEtapaDaImportacao(PRIMEIRA_ETAPA_POR_ORIGEM[estado.importacao.origem]);
    return;
  }

  if (estado.importacao.etapa === 'pastas') {
    varrerPastasEscolhidas();
    return;
  }

  avancarParaAsLinhasDosFavoritos();
}

function avancarParaAsLinhasDosFavoritos() {
  if (estado.importacao.selecionados.size === 0) {
    exibirErro(elementos.erroImportacao, 'Selecione ao menos um favorito.');
    return;
  }

  const linhas = montarLinhasDaImportacao();
  const unificados = estado.importacao.selecionados.size - linhas.length;

  estado.importacao.linhas = linhas;
  definirEtapaDaImportacao('formulario');
  renderizarLinhasDaImportacao();

  if (unificados > 0) {
    exibirAviso(`${unificados} favorito(s) repetido(s) viraram uma linha só.`);
  }
}

function voltarImportacao() {
  const anterior = ETAPAS_DA_IMPORTACAO[estado.importacao.etapa].anterior;
  if (!anterior) {
    return;
  }

  definirEtapaDaImportacao(anterior);
  if (anterior === 'arvore') {
    renderizarArvoreDeFavoritos();
  }
  if (anterior === 'pastas') {
    renderizarPastasDaVarredura();
  }
}

async function concluirImportacao(evento) {
  evento.preventDefault();

  /* Enter em qualquer etapa dispara o submit do formulário; só a última conclui. */
  if (!ETAPAS_FINAIS_DA_IMPORTACAO.has(estado.importacao.etapa)) {
    return;
  }

  if (estado.importacao.etapa === 'repositorios') {
    await concluirImportacaoDeRepositorios();
    return;
  }

  if (estado.importacao.etapa === 'cadastros') {
    await concluirImportacaoDeCadastros();
    return;
  }

  if (!atualizarValidacaoDaImportacao()) {
    exibirErro(elementos.erroImportacao, 'Corrija as linhas destacadas antes de concluir.');
    return;
  }

  limparErro(elementos.erroImportacao);
  const bases = estado.importacao.linhas.map((linha) => ({
    nomeDoCliente: linha.nome.trim(),
    url: linha.url.trim(),
    tipo: linha.tipo,
    usuario: linha.usuario.trim(),
    senha: linha.senha,
  }));

  await comBotaoOcupado(elementos.botaoConcluirImportacao, 'Importando…', async () => {
    try {
      const resultado = await api.importarFavoritos(bases);
      await recarregarClientes();
      elementos.modalImportacao.close();
      exibirAviso(
        `${resultado.basesImportadas} base(s) importada(s), ${resultado.clientesCriados} cliente(s) criado(s).`,
      );
    } catch (erro) {
      exibirErro(elementos.erroImportacao, erro.message);
    }
  });
}

/* ------------------ importação do arquivo de cadastros -------------------- */

/**
 * Cliente cadastrado equivalente ao nome que veio no arquivo, ou `undefined`.
 *
 * É a mesma regra do servidor: igualdade exata primeiro e, só depois, a chave
 * achatada — e apenas quando um único cadastro cai nela, porque com dois
 * candidatos a escolha seria arbitrária.
 */
function clienteCadastradoDoArquivo(nome) {
  const alvo = nome.trim().toLocaleLowerCase('pt-BR');
  const exato = estado.clientes.find(
    (cliente) => cliente.nome.trim().toLocaleLowerCase('pt-BR') === alvo,
  );
  if (exato) {
    return exato;
  }

  const chave = chaveAchatadaDeNome(nome);
  if (!chave) {
    return undefined;
  }

  const equivalentes = estado.clientes.filter(
    (cliente) => chaveAchatadaDeNome(cliente.nome) === chave,
  );
  return equivalentes.length === 1 ? equivalentes[0] : undefined;
}

/* A URL é o que identifica a base do cliente na importação, como no servidor. */
function baseCadastradaNaMesmaUrl(cliente, url) {
  const alvo = url.trim().toLocaleLowerCase('pt-BR');
  return cliente.bases.find((base) => base.url.trim().toLocaleLowerCase('pt-BR') === alvo);
}

/* Identifica a decisão de um conflito, e é a mesma chave dos dois lados. */
function chaveDoConflito(nomeDoCliente, url) {
  return `${chaveAchatadaDeNome(nomeDoCliente)}|${url.trim().toLocaleLowerCase('pt-BR')}`;
}

/**
 * O que a base vira se a substituição for escolhida.
 *
 * Espelha a regra do servidor: o que o arquivo não trouxe — o banco inteiro, ou o
 * par usuário/senha em branco — preserva o que já está gravado, porque não
 * exportar um campo não é a mesma coisa que apagá-lo.
 */
function baseResultanteDaSubstituicao(atual, importada) {
  const semCredencialNoArquivo = importada.usuario === '' && importada.senha === '';

  return {
    tipo: importada.tipo,
    usuario: semCredencialNoArquivo ? atual.usuario : importada.usuario,
    senha: semCredencialNoArquivo ? atual.senha : importada.senha,
    bancoDeDados: importada.bancoDeDados ?? atual.bancoDeDados,
  };
}

/**
 * Separa o que veio do arquivo em três: cliente novo, base nova e conflito.
 *
 * Conflito é base cuja URL já está cadastrada no cliente — só ela precisa de
 * decisão, e toda decisão nasce em "manter o atual" para que concluir sem mexer
 * em nada nunca sobrescreva cadastro.
 */
function montarPlanoDaImportacaoDeCadastros(clientesDoArquivo) {
  const clientesNovos = [];
  const basesNovas = [];
  const conflitos = [];

  for (const clienteDoArquivo of clientesDoArquivo) {
    const cadastrado = clienteCadastradoDoArquivo(clienteDoArquivo.nome);
    if (!cadastrado) {
      clientesNovos.push(clienteDoArquivo.nome);
    }

    for (const base of clienteDoArquivo.bases) {
      const atual = cadastrado ? baseCadastradaNaMesmaUrl(cadastrado, base.url) : undefined;

      if (!atual) {
        basesNovas.push({ nomeDoCliente: clienteDoArquivo.nome, base });
        continue;
      }

      conflitos.push({
        chave: chaveDoConflito(clienteDoArquivo.nome, base.url),
        nomeDoCliente: cadastrado.nome,
        url: base.url,
        atual,
        importada: baseResultanteDaSubstituicao(atual, base),
      });
    }
  }

  return { clientesNovos, basesNovas, conflitos };
}

/* Resumo do banco numa linha só, para caber na comparação lado a lado. */
function resumoDoBancoDaBase(base) {
  const banco = base.bancoDeDados;
  return banco ? `${banco.host}:${banco.porta}/${banco.nomeDoServico}` : SEM_VALOR;
}

/**
 * Os campos comparados, com o valor mostrado e o valor cru.
 *
 * A senha aparece mascarada: para decidir basta saber que ela mudou, e a tela de
 * conferência não é lugar de expor segredo já gravado. A comparação usa o valor
 * cru, então o "(diferente)" continua correto por trás da máscara.
 */
function camposComparaveisDaBase(base) {
  return [
    ['Tipo', ROTULOS_DE_TIPO_DE_BASE[base.tipo] ?? base.tipo, base.tipo],
    ['Usuário', base.usuario || SEM_VALOR, base.usuario],
    ['Senha', base.senha ? SENHA_MASCARADA : SEM_VALOR, base.senha],
    [
      'Banco',
      resumoDoBancoDaBase(base),
      base.bancoDeDados ? JSON.stringify(base.bancoDeDados) : '',
    ],
  ];
}

/** Um lado da comparação: o cadastro atual ou o que o arquivo quer no lugar. */
function criarLadoDoConflito(conflito, ehImportada) {
  const base = ehImportada ? conflito.importada : conflito.atual;
  const outra = ehImportada ? conflito.atual : conflito.importada;
  const camposDaOutra = camposComparaveisDaBase(outra);

  const entrada = criarElemento('input');
  entrada.type = 'radio';
  entrada.name = conflito.chave;
  entrada.checked = estado.importacao.cadastros.decisoes.get(conflito.chave) === ehImportada;
  entrada.addEventListener('change', () => {
    estado.importacao.cadastros.decisoes.set(conflito.chave, ehImportada);
  });

  const escolha = criarElemento('label', 'campo-checkbox');
  escolha.append(
    entrada,
    criarElemento('span', null, ehImportada ? 'Usar o importado' : 'Manter o atual'),
  );

  const lado = criarElemento('div', 'lado-do-conflito');
  lado.append(escolha);

  for (const [indice, [rotulo, exibido, cru]] of camposComparaveisDaBase(base).entries()) {
    const campo = criarElemento('p', 'campo-do-conflito');
    campo.append(
      criarElemento('span', 'campo-do-conflito-rotulo', rotulo),
      criarElemento('span', 'campo-do-conflito-valor', exibido),
    );

    /* A marca fica só no lado importado: é ele que muda o que já está gravado. */
    if (ehImportada && cru !== camposDaOutra[indice][2]) {
      campo.append(criarElemento('span', 'marca-de-diferenca', 'diferente'));
    }

    lado.append(campo);
  }

  return lado;
}

function criarCartaoDeConflito(conflito) {
  const cabecalho = criarElemento('div', 'cabecalho-do-conflito');
  cabecalho.append(
    criarElemento('strong', null, conflito.nomeDoCliente),
    criarElemento('span', 'linha-de-exportacao-url', conflito.url),
  );

  const colunas = criarElemento('div', 'colunas-do-conflito');
  colunas.append(criarLadoDoConflito(conflito, false), criarLadoDoConflito(conflito, true));

  const cartao = criarElemento('div', 'conflito-de-importacao');
  cartao.append(cabecalho, colunas);
  return cartao;
}

/** O que entra sem perguntar: cliente inédito e base de URL que ninguém tem. */
function criarResumoDoQueEntra(clientesNovos, basesNovas) {
  const bloco = criarElemento('div', 'resumo-da-importacao');
  bloco.append(criarElemento('h3', null, 'Entra direto'));

  const itens = criarElemento('ul', 'resumo-da-importacao-itens');
  for (const nome of clientesNovos) {
    itens.append(criarElemento('li', null, `Cliente novo: ${nome}`));
  }
  for (const { nomeDoCliente, base } of basesNovas) {
    const tipo = ROTULOS_DE_TIPO_DE_BASE[base.tipo] ?? base.tipo;
    itens.append(criarElemento('li', null, `${nomeDoCliente} — base de ${tipo}: ${base.url}`));
  }

  bloco.append(itens);
  return bloco;
}

/** O que o leitor não conseguiu aproveitar fica na tela para não passar batido. */
function criarAvisosDoArquivo(avisos) {
  const bloco = criarElemento('div', 'avisos-do-arquivo');
  bloco.append(criarElemento('h3', null, 'O arquivo tem coisas que ficaram de fora'));

  const itens = criarElemento('ul', 'resumo-da-importacao-itens');
  for (const aviso of avisos) {
    itens.append(criarElemento('li', null, aviso));
  }

  bloco.append(itens);
  return bloco;
}

function resumoDaImportacaoDeCadastros(clientesNovos, basesNovas, conflitos) {
  const partes = [];

  if (clientesNovos.length > 0) {
    partes.push(`${clientesNovos.length} cliente(s) novo(s)`);
  }
  if (basesNovas.length > 0) {
    partes.push(`${basesNovas.length} base(s) nova(s)`);
  }
  if (conflitos.length > 0) {
    partes.push(`${conflitos.length} base(s) já cadastrada(s)`);
  }

  return partes.length === 0 ? 'Nada para importar deste arquivo.' : `${partes.join(', ')}.`;
}

function renderizarCadastrosDaImportacao() {
  const { clientesNovos, basesNovas, conflitos, avisos } = estado.importacao.cadastros;

  elementos.resumoDosCadastros.textContent = resumoDaImportacaoDeCadastros(
    clientesNovos,
    basesNovas,
    conflitos,
  );
  /* Com um conflito só, os botões de todos seriam outro jeito de clicar no mesmo. */
  elementos.acoesDosConflitos.hidden = conflitos.length < 2;

  const blocos = [];
  if (avisos.length > 0) {
    blocos.push(criarAvisosDoArquivo(avisos));
  }
  if (clientesNovos.length > 0 || basesNovas.length > 0) {
    blocos.push(criarResumoDoQueEntra(clientesNovos, basesNovas));
  }
  blocos.push(...conflitos.map((conflito) => criarCartaoDeConflito(conflito)));

  elementos.linhasDeCadastros.replaceChildren(...blocos);
  elementos.botaoConcluirImportacao.disabled =
    clientesNovos.length === 0 && basesNovas.length === 0 && conflitos.length === 0;
}

function definirDecisaoDeTodosOsConflitos(substituir) {
  const { conflitos, decisoes } = estado.importacao.cadastros;
  for (const conflito of conflitos) {
    decisoes.set(conflito.chave, substituir);
  }

  renderizarCadastrosDaImportacao();
}

/** Lê o arquivo no próprio navegador e já avança para a conferência. */
async function carregarArquivoDeCadastros(arquivo) {
  if (!arquivo) {
    return;
  }

  let leitura;
  try {
    leitura = lerCadastrosDoTexto(await arquivo.text());
  } catch (erro) {
    exibirErro(elementos.erroImportacao, erro.message);
    return;
  }

  const plano = montarPlanoDaImportacaoDeCadastros(leitura.clientes);
  estado.importacao.cadastros = {
    nomeDoArquivo: arquivo.name,
    clientes: leitura.clientes,
    avisos: leitura.avisos,
    ...plano,
    decisoes: new Map(plano.conflitos.map((conflito) => [conflito.chave, false])),
  };

  elementos.nomeDoArquivoDeCadastros.textContent = `Arquivo: ${arquivo.name}`;
  elementos.nomeDoArquivoDeCadastros.hidden = false;

  definirEtapaDaImportacao('cadastros');
  renderizarCadastrosDaImportacao();
}

/** Só o que aconteceu entra no aviso; zero em tudo vira "nada mudou". */
function mensagemDaImportacaoDeCadastros(resultado) {
  const partes = [];

  if (resultado.clientesCriados > 0) {
    partes.push(`${resultado.clientesCriados} cliente(s) criado(s)`);
  }
  if (resultado.basesCriadas > 0) {
    partes.push(`${resultado.basesCriadas} base(s) importada(s)`);
  }
  if (resultado.basesSubstituidas > 0) {
    partes.push(`${resultado.basesSubstituidas} base(s) substituída(s)`);
  }
  if (resultado.basesIgnoradas > 0) {
    partes.push(`${resultado.basesIgnoradas} base(s) mantida(s) como estavam`);
  }

  return partes.length === 0 ? 'Nada mudou no cadastro.' : `${partes.join(', ')}.`;
}

async function concluirImportacaoDeCadastros() {
  const { clientes, decisoes } = estado.importacao.cadastros;

  const paraImportar = clientes.map((cliente) => ({
    nome: cliente.nome,
    bases: cliente.bases.map((base) => ({
      ...base,
      substituir: decisoes.get(chaveDoConflito(cliente.nome, base.url)) ?? false,
    })),
  }));

  limparErro(elementos.erroImportacao);
  await comBotaoOcupado(elementos.botaoConcluirImportacao, 'Importando…', async () => {
    try {
      const resultado = await api.importarCadastros(paraImportar);
      await recarregarClientes();
      elementos.modalImportacao.close();
      exibirAviso(mensagemDaImportacaoDeCadastros(resultado));
    } catch (erro) {
      exibirErro(elementos.erroImportacao, erro.message);
    }
  });
}

/* ------------------------- exportação de bases ---------------------------- */

const SEPARADOR_DE_EXPORTACAO = '-'.repeat(60);

/**
 * Seleção inicial: o acesso ao SankhyaOm já vem marcado, que é o caso comum.
 * O banco fica desmarcado — credencial de banco só sai quando pedida de propósito.
 */
function selecaoInicialDeExportacao(bases) {
  return new Map(bases.map((base) => [base.id, { sankhyaOm: true, bancoDeDados: false }]));
}

function algumaOpcaoDeExportacaoMarcada() {
  for (const selecao of estado.exportacao.selecoes.values()) {
    if (selecao.sankhyaOm || selecao.bancoDeDados) {
      return true;
    }
  }

  return false;
}

function atualizarBotoesDaExportacao() {
  const habilitado = algumaOpcaoDeExportacaoMarcada();
  elementos.botaoCopiarExportacao.disabled = !habilitado;
  elementos.botaoBaixarExportacao.disabled = !habilitado;
}

const COLUNAS_DA_EXPORTACAO = [
  { chave: 'sankhyaOm', rotulo: 'SankhyaOm' },
  { chave: 'bancoDeDados', rotulo: 'Banco de Dados' },
];

/**
 * Grade de checkboxes por coluna, com o mestre que marca a coluna inteira.
 *
 * Serve às duas exportações — as bases de um cliente e os cadastros de vários.
 * As referências dos checkboxes ficam guardadas aqui e é só nelas que os cliques
 * mexem: redesenhar a lista a cada marcação roubaria o foco de quem está usando
 * o teclado.
 *
 * `selecoes` é o mapa `id da linha -> { chave da coluna: marcado }`, e é ele que
 * a montagem do texto lê depois. `aoMudar` é chamado a cada marcação.
 */
function criarGradeDeMarcacao(colunas, selecoes, aoMudar = () => {}) {
  const porColuna = new Map(colunas.map((coluna) => [coluna.chave, { mestre: null, linhas: [] }]));

  /* Linha bloqueada não conta: nunca pode ser marcada nessa coluna. */
  const marcaveis = (chave) => porColuna.get(chave).linhas.filter((entrada) => !entrada.disabled);

  /* Mestre marcado só com todas as linhas marcadas; parcial vira o traço do indeterminado. */
  function atualizarMestre(chave) {
    const { mestre } = porColuna.get(chave);
    if (!mestre) {
      return;
    }

    const linhas = marcaveis(chave);
    const marcadas = linhas.filter((entrada) => entrada.checked).length;

    mestre.disabled = linhas.length === 0;
    mestre.checked = linhas.length > 0 && marcadas === linhas.length;
    mestre.indeterminate = marcadas > 0 && marcadas < linhas.length;
  }

  function criarCampo(entrada, rotulo, titulo) {
    const campo = criarElemento('label', 'campo-checkbox');
    campo.append(entrada, criarElemento('span', null, rotulo));
    if (titulo) {
      campo.title = titulo;
    }
    return campo;
  }

  return {
    criarCheckbox(idDaLinha, coluna, { desabilitado = false, tituloDesabilitado = '' } = {}) {
      const entrada = criarElemento('input');
      entrada.type = 'checkbox';
      entrada.dataset.idDaLinha = idDaLinha;
      entrada.checked = selecoes.get(idDaLinha)[coluna.chave];
      entrada.disabled = desabilitado;
      entrada.addEventListener('change', () => {
        selecoes.get(idDaLinha)[coluna.chave] = entrada.checked;
        atualizarMestre(coluna.chave);
        aoMudar();
      });

      porColuna.get(coluna.chave).linhas.push(entrada);
      return criarCampo(entrada, coluna.rotulo, desabilitado ? tituloDesabilitado : '');
    },

    criarMestre(coluna) {
      const entrada = criarElemento('input');
      entrada.type = 'checkbox';
      entrada.addEventListener('change', () => {
        for (const linha of marcaveis(coluna.chave)) {
          linha.checked = entrada.checked;
          selecoes.get(linha.dataset.idDaLinha)[coluna.chave] = entrada.checked;
        }
        atualizarMestre(coluna.chave);
        aoMudar();
      });

      porColuna.get(coluna.chave).mestre = entrada;
      return criarCampo(
        entrada,
        coluna.rotulo,
        `Marcar ou desmarcar ${coluna.rotulo} em todas as linhas`,
      );
    },

    atualizarMestres() {
      for (const coluna of colunas) {
        atualizarMestre(coluna.chave);
      }
    },
  };
}

/* Refeita a cada desenho do modal: as referências morrem com a lista antiga. */
let gradeDaExportacao = null;

function criarLinhaDeExportacao(base) {
  const identificacao = criarElemento('div', 'linha-de-exportacao-info');
  identificacao.append(
    criarElemento(
      'span',
      `selo-tipo ${base.tipo}`,
      ROTULOS_DE_TIPO_DE_BASE[base.tipo] ?? base.tipo,
    ),
    criarElemento('span', 'linha-de-exportacao-url', base.url),
  );

  const opcoes = criarElemento('div', 'linha-de-exportacao-opcoes');
  opcoes.append(
    gradeDaExportacao.criarCheckbox(base.id, COLUNAS_DA_EXPORTACAO[0]),
    gradeDaExportacao.criarCheckbox(base.id, COLUNAS_DA_EXPORTACAO[1], {
      desabilitado: !base.bancoDeDados,
      tituloDesabilitado: 'Esta base não tem banco de dados cadastrado.',
    }),
  );

  const linha = criarElemento('div', 'linha-de-exportacao');
  linha.append(identificacao, opcoes);
  return linha;
}

function renderizarLinhasDeExportacao() {
  gradeDaExportacao = criarGradeDeMarcacao(
    COLUNAS_DA_EXPORTACAO,
    estado.exportacao.selecoes,
    atualizarBotoesDaExportacao,
  );

  const bases = basesOrdenadasPorTipo(estado.exportacao.cliente.bases);
  elementos.linhasDeExportacao.replaceChildren(
    ...bases.map((base) => criarLinhaDeExportacao(base)),
  );

  /* Com uma única base os mestres seriam um segundo jeito de clicar na mesma coisa. */
  const comMestres = bases.length > 1;
  elementos.barraDeExportacao.hidden = !comMestres;
  elementos.mestresDeExportacao.replaceChildren(
    ...(comMestres
      ? COLUNAS_DA_EXPORTACAO.map((coluna) => gradeDaExportacao.criarMestre(coluna))
      : []),
  );

  gradeDaExportacao.atualizarMestres();
}

function abrirModalDeExportacao(cliente) {
  estado.exportacao.cliente = cliente;
  estado.exportacao.selecoes = selecaoInicialDeExportacao(cliente.bases);

  elementos.modalExportacaoSubtitulo.textContent = `Escolha o que compartilhar de cada base de ${cliente.nome}.`;
  renderizarLinhasDeExportacao();
  atualizarBotoesDaExportacao();
  elementos.modalExportacao.showModal();
}

/** Campo opcional em branco vira traço, como no restante da tela. */
function linhasDeCamposExportados(campos) {
  return campos.map(([rotulo, valor]) => `${rotulo}: ${valor || SEM_VALOR}`);
}

/**
 * O trecho da base no arquivo: tipo e URL sempre, credencial só quando pedida.
 *
 * É o mesmo formato nas duas exportações, porque é ele que a importação lê de
 * volta — o que sai do "Compartilhar" de um cliente entra pelo assistente igual
 * ao arquivo de vários.
 */
function trechoDaBaseExportada(base, comCredenciais) {
  const campos = [
    ['Tipo de base', ROTULOS_DE_TIPO_DE_BASE[base.tipo] ?? base.tipo],
    ['URL', base.url],
  ];

  if (comCredenciais) {
    campos.push(['Usuário', base.usuario], ['Senha', base.senha]);
  }

  return linhasDeCamposExportados(campos).join('\n');
}

function trechoDoBancoDeDados(banco) {
  return [
    'Banco de dados',
    ...linhasDeCamposExportados([
      ['SGBD', ROTULOS_DE_SGBD[banco.sgbd]],
      ...(banco.sgbd === 'oracle'
        ? [['Identificação', ROTULOS_DE_IDENTIFICADOR_ORACLE[banco.identificadorOracle]]]
        : []),
      ['Host', banco.host],
      ['Porta', String(banco.porta)],
      ['Serviço', banco.nomeDoServico],
      ['Usuário', banco.usuario],
      ['Senha', banco.senha],
    ]),
  ].join('\n');
}

/** Base sem nenhuma opção marcada fica de fora; sem nenhuma marcação, o texto é vazio. */
function montarTextoDaExportacao() {
  const cliente = estado.exportacao.cliente;
  const blocos = [];

  for (const base of basesOrdenadasPorTipo(cliente.bases)) {
    const selecao = estado.exportacao.selecoes.get(base.id);
    const trechos = [];

    if (selecao.sankhyaOm) {
      trechos.push(trechoDaBaseExportada(base, true));
    }

    if (selecao.bancoDeDados && base.bancoDeDados) {
      trechos.push(trechoDoBancoDeDados(base.bancoDeDados));
    }

    if (trechos.length === 0) {
      continue;
    }

    /* O nome do cliente encabeça o bloco: sem ele, quem recebe só o trecho do
       banco não tem como saber de quem é a base. */
    blocos.push([`Cliente: ${cliente.nome}`, ...trechos].join('\n\n'));
  }

  return blocos.join(`\n\n${SEPARADOR_DE_EXPORTACAO}\n\n`);
}

/*
 * Só os caracteres proibidos em nome de arquivo no Windows viram espaço —
 * acento e maiúscula ficam como estão, porque o nome é para ser lido.
 */
const CARACTERES_INVALIDOS_EM_NOME_DE_ARQUIVO = /[\\/:*?"<>|]+/g;

function nomeDoArquivoDeExportacao(nomeDoCliente) {
  const nomeLimpo = nomeDoCliente
    .replace(CARACTERES_INVALIDOS_EM_NOME_DE_ARQUIVO, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return `Acessos - ${nomeLimpo || 'cliente'}.txt`;
}

/** Baixa o texto como arquivo, sem passar pelo servidor. */
function baixarTexto(texto, nomeDoArquivo) {
  const endereco = URL.createObjectURL(new Blob([texto], { type: 'text/plain;charset=utf-8' }));
  const link = criarElemento('a');
  link.href = endereco;
  link.download = nomeDoArquivo;
  link.click();
  URL.revokeObjectURL(endereco);

  exibirAviso('Arquivo de exportação gerado.');
}

function baixarExportacao() {
  const texto = montarTextoDaExportacao();
  if (!texto) {
    return;
  }

  baixarTexto(texto, nomeDoArquivoDeExportacao(estado.exportacao.cliente.nome));
}

function copiarExportacao() {
  const texto = montarTextoDaExportacao();
  if (!texto) {
    return;
  }

  copiarParaAreaDeTransferencia(texto, 'Informações das bases copiadas.');
}

/* ---------------- exportação de cadastros para arquivo -------------------- */

const ETAPAS_DA_EXPORTACAO_DE_CADASTROS = {
  clientes: {
    subtitulo: 'Marque os clientes que devem entrar no arquivo.',
    anterior: null,
  },
  opcoes: {
    subtitulo:
      'Nome do cliente, URL e tipo de cada base sempre saem. Marque o que mais deve ir junto.',
    anterior: 'clientes',
  },
};

const COLUNAS_DA_EXPORTACAO_DE_CADASTROS = [
  { chave: 'credenciais', rotulo: 'Credenciais' },
  { chave: 'banco', rotulo: 'Banco' },
];

const NOME_DO_ARQUIVO_DE_CADASTROS = 'Cadastros HUB SNK.txt';

/* Refeita a cada desenho da etapa, como a da exportação de bases. */
let gradeDaExportacaoDeCadastros = null;

/* Nada marcado por padrão: senha de base e de banco só saem quando pedidas. */
function selecaoInicialDeExportacaoDeCadastros(clientes) {
  return new Map(clientes.map((cliente) => [cliente.id, { credenciais: false, banco: false }]));
}

function clientesSelecionadosParaExportacao() {
  return estado.clientes.filter((cliente) =>
    estado.exportacaoDeCadastros.selecionados.has(cliente.id),
  );
}

/** Sem nenhuma base com usuário ou senha anotados não há credencial a exportar. */
function clienteTemCredencial(cliente) {
  return cliente.bases.some((base) => base.usuario !== '' || base.senha !== '');
}

function clienteTemBanco(cliente) {
  return cliente.bases.some((base) => Boolean(base.bancoDeDados));
}

/** "3 base(s) · 2 com banco": o que o cliente tem para levar para o arquivo. */
function resumoDasBasesDoCliente(cliente) {
  if (cliente.bases.length === 0) {
    return 'Nenhuma base';
  }

  const comBanco = cliente.bases.filter((base) => base.bancoDeDados).length;
  const bases = `${cliente.bases.length} base(s)`;
  return comBanco === 0 ? bases : `${bases} · ${comBanco} com banco`;
}

function atualizarResumoDosClientesAExportar() {
  const quantidade = estado.exportacaoDeCadastros.selecionados.size;

  elementos.resumoDosClientesAExportar.textContent =
    quantidade === 0 ? 'Nenhum cliente selecionado.' : `${quantidade} cliente(s) selecionado(s).`;
  elementos.botaoAvancarExportacaoDeCadastros.disabled = quantidade === 0;
}

function criarLinhaDeClienteAExportar(cliente) {
  const entrada = criarElemento('input');
  entrada.type = 'checkbox';
  entrada.checked = estado.exportacaoDeCadastros.selecionados.has(cliente.id);
  entrada.addEventListener('change', () => {
    if (entrada.checked) {
      estado.exportacaoDeCadastros.selecionados.add(cliente.id);
    } else {
      estado.exportacaoDeCadastros.selecionados.delete(cliente.id);
    }
    atualizarResumoDosClientesAExportar();
  });

  const marcacao = criarElemento('label', 'campo-checkbox');
  marcacao.append(entrada, criarElemento('span', null, cliente.nome));

  const identificacao = criarElemento('div', 'linha-de-exportacao-info');
  identificacao.append(marcacao);

  const linha = criarElemento('div', 'linha-de-exportacao');
  linha.append(
    identificacao,
    criarElemento('span', 'linha-de-exportacao-resumo', resumoDasBasesDoCliente(cliente)),
  );
  return linha;
}

function renderizarClientesAExportar() {
  elementos.linhasDeClientesAExportar.replaceChildren(
    ...estado.clientes.map((cliente) => criarLinhaDeClienteAExportar(cliente)),
  );
  atualizarResumoDosClientesAExportar();
}

function definirSelecaoDeClientesAExportar(marcado) {
  estado.exportacaoDeCadastros.selecionados = marcado
    ? new Set(estado.clientes.map((cliente) => cliente.id))
    : new Set();
  renderizarClientesAExportar();
}

function criarLinhaDeExportacaoDeCadastro(cliente) {
  const identificacao = criarElemento('div', 'linha-de-exportacao-info');
  identificacao.append(criarElemento('span', 'linha-de-exportacao-nome', cliente.nome));

  const opcoes = criarElemento('div', 'linha-de-exportacao-opcoes');
  opcoes.append(
    gradeDaExportacaoDeCadastros.criarCheckbox(cliente.id, COLUNAS_DA_EXPORTACAO_DE_CADASTROS[0], {
      desabilitado: !clienteTemCredencial(cliente),
      tituloDesabilitado: 'Nenhuma base deste cliente tem usuário ou senha anotados.',
    }),
    gradeDaExportacaoDeCadastros.criarCheckbox(cliente.id, COLUNAS_DA_EXPORTACAO_DE_CADASTROS[1], {
      desabilitado: !clienteTemBanco(cliente),
      tituloDesabilitado: 'Nenhuma base deste cliente tem banco de dados cadastrado.',
    }),
  );

  const linha = criarElemento('div', 'linha-de-exportacao');
  linha.append(identificacao, opcoes);
  return linha;
}

function renderizarOpcoesDaExportacaoDeCadastros() {
  gradeDaExportacaoDeCadastros = criarGradeDeMarcacao(
    COLUNAS_DA_EXPORTACAO_DE_CADASTROS,
    estado.exportacaoDeCadastros.selecoes,
  );

  const clientes = clientesSelecionadosParaExportacao();
  elementos.linhasDeExportacaoDeCadastros.replaceChildren(
    ...clientes.map((cliente) => criarLinhaDeExportacaoDeCadastro(cliente)),
  );

  /* Com um único cliente os mestres seriam um segundo jeito de clicar no mesmo. */
  const comMestres = clientes.length > 1;
  elementos.barraDeExportacaoDeCadastros.hidden = !comMestres;
  elementos.mestresDeExportacaoDeCadastros.replaceChildren(
    ...(comMestres
      ? COLUNAS_DA_EXPORTACAO_DE_CADASTROS.map((coluna) =>
          gradeDaExportacaoDeCadastros.criarMestre(coluna),
        )
      : []),
  );

  gradeDaExportacaoDeCadastros.atualizarMestres();
}

function definirEtapaDaExportacaoDeCadastros(etapa) {
  estado.exportacaoDeCadastros.etapa = etapa;
  limparErro(elementos.erroExportacaoDeCadastros);

  elementos.modalExportacaoDeCadastrosSubtitulo.textContent =
    ETAPAS_DA_EXPORTACAO_DE_CADASTROS[etapa].subtitulo;
  elementos.etapaExportacaoClientes.hidden = etapa !== 'clientes';
  elementos.etapaExportacaoOpcoes.hidden = etapa !== 'opcoes';

  const naEscolhaDosClientes = etapa === 'clientes';
  elementos.botaoVoltarExportacaoDeCadastros.hidden = naEscolhaDosClientes;
  elementos.botaoAvancarExportacaoDeCadastros.hidden = !naEscolhaDosClientes;
  elementos.botaoCopiarExportacaoDeCadastros.hidden = naEscolhaDosClientes;
  elementos.botaoBaixarExportacaoDeCadastros.hidden = naEscolhaDosClientes;
}

/* Todos já vêm marcados: exportar a base inteira é o caso comum. */
function abrirModalDeExportacaoDeCadastros() {
  estado.exportacaoDeCadastros.selecionados = new Set(estado.clientes.map((cliente) => cliente.id));
  estado.exportacaoDeCadastros.selecoes = selecaoInicialDeExportacaoDeCadastros(estado.clientes);

  renderizarClientesAExportar();
  definirEtapaDaExportacaoDeCadastros('clientes');
  elementos.modalExportacaoDeCadastros.showModal();
}

function avancarExportacaoDeCadastros() {
  if (estado.exportacaoDeCadastros.selecionados.size === 0) {
    exibirErro(elementos.erroExportacaoDeCadastros, 'Selecione ao menos um cliente.');
    return;
  }

  definirEtapaDaExportacaoDeCadastros('opcoes');
  renderizarOpcoesDaExportacaoDeCadastros();
}

function voltarExportacaoDeCadastros() {
  definirEtapaDaExportacaoDeCadastros('clientes');
  renderizarClientesAExportar();
}

/**
 * Um bloco por base, como no compartilhamento de um cliente só.
 *
 * Cliente sem base entra com o nome sozinho: é o que permite a importação
 * recriar o cadastro do outro lado mesmo sem base nenhuma.
 */
function montarTextoDaExportacaoDeCadastros() {
  const blocos = [];

  for (const cliente of clientesSelecionadosParaExportacao()) {
    const selecao = estado.exportacaoDeCadastros.selecoes.get(cliente.id);
    const cabecalho = `Cliente: ${cliente.nome}`;

    if (cliente.bases.length === 0) {
      blocos.push(cabecalho);
      continue;
    }

    for (const base of basesOrdenadasPorTipo(cliente.bases)) {
      const trechos = [trechoDaBaseExportada(base, selecao.credenciais)];
      if (selecao.banco && base.bancoDeDados) {
        trechos.push(trechoDoBancoDeDados(base.bancoDeDados));
      }

      blocos.push([cabecalho, ...trechos].join('\n\n'));
    }
  }

  return blocos.join(`\n\n${SEPARADOR_DE_EXPORTACAO}\n\n`);
}

/* Um cliente só sai com o nome dele no arquivo, como no "Compartilhar". */
function nomeDoArquivoDaExportacaoDeCadastros() {
  const clientes = clientesSelecionadosParaExportacao();
  return clientes.length === 1
    ? nomeDoArquivoDeExportacao(clientes[0].nome)
    : NOME_DO_ARQUIVO_DE_CADASTROS;
}

function baixarExportacaoDeCadastros() {
  const texto = montarTextoDaExportacaoDeCadastros();
  if (!texto) {
    return;
  }

  baixarTexto(texto, nomeDoArquivoDaExportacaoDeCadastros());
}

function copiarExportacaoDeCadastros() {
  const texto = montarTextoDaExportacaoDeCadastros();
  if (!texto) {
    return;
  }

  copiarParaAreaDeTransferencia(texto, 'Cadastros copiados.');
}

/* -------------------------------- exclusões ------------------------------- */

/**
 * `recarregar` é `recarregarClientes` por padrão: a maioria das exclusões é de
 * cliente, base ou repositório. Base e banco locais recarregam a visão local.
 */
function pedirExclusao(
  titulo,
  texto,
  executar,
  mensagemDeSucesso,
  recarregar = recarregarClientes,
) {
  estado.exclusaoPendente = { executar, mensagemDeSucesso, recarregar };
  // Quem oferece apagar o container mostra a opção depois de chamar aqui.
  elementos.grupoRemoverContainer.hidden = true;
  elementos.campoRemoverContainer.checked = false;
  elementos.tituloExclusao.textContent = titulo;
  elementos.textoExclusao.textContent = texto;
  elementos.modalExclusao.showModal();
}

function pedirExclusaoDeCliente(cliente) {
  const quantidade = cliente.bases.length;
  const complemento =
    quantidade === 0
      ? ''
      : ` As ${quantidade} base${quantidade > 1 ? 's' : ''} cadastrada${quantidade > 1 ? 's' : ''} também ${quantidade > 1 ? 'serão excluídas' : 'será excluída'}.`;

  pedirExclusao(
    'Excluir cliente',
    `Excluir "${cliente.nome}"?${complemento} Esta ação não pode ser desfeita.`,
    async () => {
      await api.remover(cliente.id);
      if (estado.idSelecionado === cliente.id) {
        estado.idSelecionado = null;
      }
    },
    'Cliente excluído.',
  );
}

function pedirExclusaoDeBase(cliente, base) {
  pedirExclusao(
    'Excluir base',
    `Excluir a base "${base.url}" de ${cliente.nome}? Esta ação não pode ser desfeita.`,
    () => api.removerBase(cliente.id, base.id),
    'Base excluída.',
  );
}

function pedirExclusaoDeRepositorio(cliente, repositorio) {
  pedirExclusao(
    'Excluir diretório',
    `Excluir o diretório "${repositorio.caminhoLocal ?? repositorio.url}" de ${cliente.nome}? Esta ação não pode ser desfeita.`,
    () => api.removerRepositorio(cliente.id, repositorio.id),
    'Diretório excluído.',
  );
}

function pedirExclusaoDeLink(cliente, link) {
  pedirExclusao(
    'Excluir link',
    `Excluir o link "${link.nome}" de ${cliente.nome}? Esta ação não pode ser desfeita.`,
    () => api.removerLink(cliente.id, link.id),
    'Link excluído.',
  );
}

/* Com kanban, quem pergunta o que fazer com eles é o `kanban.js`. */
function pedirExclusaoDeProjeto(cliente, projeto) {
  void kanban.pedirExclusaoDeProjeto(cliente, projeto);
}

function pedirExclusaoDeProjetoSemKanban(cliente, projeto) {
  pedirExclusao(
    'Excluir projeto',
    `Excluir o projeto "${projeto.nome}" de ${cliente.nome}? Esta ação não pode ser desfeita.`,
    () => api.removerProjeto(cliente.id, projeto.id),
    'Projeto excluído.',
  );
}

function pedirExclusaoDeLinkDeProjeto(cliente, projeto, link) {
  pedirExclusao(
    'Excluir link',
    `Excluir o link "${link.nome}" do projeto "${projeto.nome}"? Esta ação não pode ser desfeita.`,
    () => api.removerLinkDoProjeto(cliente.id, projeto.id, link.id),
    'Link excluído.',
  );
}

async function confirmarExclusao() {
  const pendente = estado.exclusaoPendente;
  if (!pendente) {
    return;
  }

  // Só o sucesso consome a exclusão: na falha o modal fica aberto e Excluir tenta de novo.
  await comBotaoOcupado(elementos.botaoConfirmarExclusao, 'Excluindo…', async () => {
    try {
      await pendente.executar(
        !elementos.grupoRemoverContainer.hidden && elementos.campoRemoverContainer.checked,
      );
      estado.exclusaoPendente = null;
      await pendente.recarregar();
      elementos.modalExclusao.close();
      exibirAviso(pendente.mensagemDeSucesso);
    } catch (erro) {
      exibirAviso(erro.message, 'erro');
    }
  });
}

/* ------------------------------ notificações ------------------------------ */

/* O mesmo padrão do servidor: é o que a tela mostra enquanto a configuração não chega. */
const SMTP_PADRAO = {
  host: '',
  porta: 587,
  seguranca: 'starttls',
  usuario: '',
  senha: '',
  remetente: '',
  destinatario: '',
};
/* Mesmo padrão de fábrica do backend (repositorioConfiguracaoArquivo.ts). */
const ALERTA_DA_AGENDA_PADRAO = {
  ativo: false,
  intervaloHoras: 2,
  incluirProximoDiaUtil: false,
  diasUteisRetroativos: 0,
  diasParaGerencia: 0,
  repetirAteResolver: false,
  enviarEmail: false,
  contatoIdsEmCopia: [],
};

const LIMITE_DO_CONTADOR_DE_NOTIFICACOES = 99;

/* Duas notas ascendentes e curtas: chama atenção sem ser alarme. */
const NOTAS_DO_SOM_HZ = [880, 1318.5];
const DURACAO_DE_CADA_NOTA_S = 0.22;
const INTERVALO_ENTRE_NOTAS_S = 0.16;
const VOLUME_DO_SOM = 0.18;
const VOLUME_SILENCIOSO = 0.0001;
const SUBIDA_DO_VOLUME_S = 0.02;

/* Gravadas antes da etiqueta chegam sem `tag`; o servidor as completa, e isto cobre o intervalo. */
const TAG_PADRAO_DA_NOTIFICACAO = 'padrão';

/* Classe do CSS por tag: sem acento nem maiúscula, que não valem em nome de classe. */
const CLASSES_DE_TAG_DA_NOTIFICACAO = {
  padrão: 'tag-padrao',
  OS: 'tag-os',
  atualização: 'tag-atualizacao',
};

const FORMATO_DE_DATA_E_HORA = { dateStyle: 'short', timeStyle: 'short' };

function formatarDataEHora(iso) {
  return new Date(iso).toLocaleString('pt-BR', FORMATO_DE_DATA_E_HORA);
}

/* Criado no primeiro som: o navegador pode recusar um contexto de áudio antes disso. */
let contextoDeAudio = null;

/** Sintetizado na hora com Web Audio: sem arquivo de som para empacotar. */
function tocarSomDeNotificacao() {
  try {
    contextoDeAudio ??= new AudioContext();
    void contextoDeAudio.resume();
    const inicio = contextoDeAudio.currentTime;

    NOTAS_DO_SOM_HZ.forEach((frequencia, indice) => {
      const comeco = inicio + indice * INTERVALO_ENTRE_NOTAS_S;
      const oscilador = contextoDeAudio.createOscillator();
      const volume = contextoDeAudio.createGain();

      oscilador.type = 'sine';
      oscilador.frequency.value = frequencia;
      volume.gain.setValueAtTime(VOLUME_SILENCIOSO, comeco);
      volume.gain.exponentialRampToValueAtTime(VOLUME_DO_SOM, comeco + SUBIDA_DO_VOLUME_S);
      volume.gain.exponentialRampToValueAtTime(VOLUME_SILENCIOSO, comeco + DURACAO_DE_CADA_NOTA_S);
      oscilador.connect(volume).connect(contextoDeAudio.destination);
      oscilador.start(comeco);
      oscilador.stop(comeco + DURACAO_DE_CADA_NOTA_S);
    });
  } catch (erro) {
    // Sem áudio (política do navegador, sem saída de som): a notificação aparece mesmo assim.
    console.warn('Som da notificação indisponível:', erro);
  }
}

function quantidadeDeNaoLidas() {
  return estado.notificacoes.filter((notificacao) => !notificacao.lida).length;
}

function renderizarContadorDeNotificacoes() {
  const naoLidas = quantidadeDeNaoLidas();
  elementos.contadorNotificacoes.hidden = naoLidas === 0;
  elementos.contadorNotificacoes.textContent =
    naoLidas > LIMITE_DO_CONTADOR_DE_NOTIFICACOES
      ? `${LIMITE_DO_CONTADOR_DE_NOTIFICACOES}+`
      : String(naoLidas);
  const rotulo = naoLidas === 0 ? 'Notificações' : `Notificações (${naoLidas} não lidas)`;
  elementos.botaoNotificacoes.title = rotulo;
  elementos.botaoNotificacoes.setAttribute('aria-label', rotulo);
  atualizarPiscarDoSino();
}

/* Como o botão do WhatsApp na barra do shell: pisca com não lidas, e não com o painel aberto. */
function atualizarPiscarDoSino() {
  elementos.botaoNotificacoes.classList.toggle(
    'piscando',
    quantidadeDeNaoLidas() > 0 && !painelDeNotificacoesAberto(),
  );
}

/*
 * O lembrete é quase tudo o que chega ao painel: dizer "Lembrete" seria ruído. Os
 * gravados antes do resumo têm esse título fixo, e o texto sobe para o destaque.
 */
const TITULO_DO_LEMBRETE_SEM_RESUMO = 'Lembrete';

function tituloEMensagemDaNotificacao(notificacao) {
  const semResumo =
    notificacao.origem === 'lembrete' && notificacao.titulo === TITULO_DO_LEMBRETE_SEM_RESUMO;
  return semResumo
    ? { titulo: notificacao.mensagem, mensagem: '' }
    : { titulo: notificacao.titulo, mensagem: notificacao.mensagem };
}

function criarCabecalhoDaNotificacao(notificacao) {
  const cabecalho = criarElemento('div', 'notificacao-cabecalho');
  const tag = notificacao.tag ?? TAG_PADRAO_DA_NOTIFICACAO;
  cabecalho.append(
    criarElemento(
      'span',
      `notificacao-tag ${CLASSES_DE_TAG_DA_NOTIFICACAO[tag] ?? 'tag-padrao'}`,
      tag,
    ),
  );
  // Não lida não se distingue só pela cor do cartão: leva o ponto e a palavra.
  if (!notificacao.lida) {
    const marca = criarElemento('span', 'marca-nao-lida');
    marca.append(criarPontoDeSituacao('info'), 'Nova');
    cabecalho.append(marca);
  }
  cabecalho.append(
    criarElemento('time', 'notificacao-quando', formatarDataEHora(notificacao.criadaEm)),
  );
  return cabecalho;
}

function criarConteudoDaNotificacao(notificacao) {
  const conteudo = criarElemento('div', 'notificacao-conteudo');
  const { titulo, mensagem } = tituloEMensagemDaNotificacao(notificacao);
  conteudo.append(
    criarCabecalhoDaNotificacao(notificacao),
    criarElemento('strong', 'notificacao-titulo', titulo),
  );
  if (mensagem) {
    conteudo.append(criarElemento('p', 'notificacao-mensagem', mensagem));
  }
  if (notificacao.erroDoEmail) {
    const erroDoEmail = criarElemento(
      'p',
      'notificacao-erro-email',
      `O e-mail não foi enviado: ${notificacao.erroDoEmail}`,
    );
    erroDoEmail.append(' ', criarLinkDeConfiguracaoPendente('smtp'));
    conteudo.append(erroDoEmail);
  }
  if (notificacao.avisoDaCopia) {
    conteudo.append(criarElemento('p', 'notificacao-erro-email', notificacao.avisoDaCopia));
  }
  return conteudo;
}

async function marcarNotificacaoComoLida(notificacao) {
  if (notificacao.lida) {
    return;
  }

  try {
    const resposta = await api.marcarNotificacoesComoLidas([notificacao.id]);
    estado.notificacoes = resposta.notificacoes;
    renderizarNotificacoes();
  } catch (erro) {
    exibirAviso(`Não foi possível marcar a notificação: ${erro.message}`, 'erro');
  }
}

/* Só o alerta da agenda tem tarefa a cobrar no Experience. */
function ehAlertaDeAgendaSemTarefa(notificacao) {
  return notificacao.origem === 'agenda' && notificacao.tag === 'OS';
}

function criarAcaoDaNotificacao(notificacao) {
  if (notificacao.chave === `atualizacao:${estado.versaoDisponivel}`) {
    return criarBotaoDeAtualizarAgora(notificacao);
  }
  const loginPedido = loginPedidoNaNotificacao(notificacao.chave);
  if (loginPedido) {
    return criarBotaoDeEntrarNoSankhya(notificacao, loginPedido);
  }
  if (!ehAlertaDeAgendaSemTarefa(notificacao)) {
    return null;
  }
  const cobrarPorEmail = criarBotaoDeIcone(
    'btn tiny ghost',
    ICONES.envelope,
    'Cobrar por e-mail',
    () => abrirModalDeCobrancaDaAgenda(notificacao),
  );
  if (!notificacao.cobranca) {
    return cobrarPorEmail;
  }
  const acoes = criarElemento('div', 'acoes-da-notificacao');
  acoes.append(criarBotaoDeDecidirCobranca(notificacao.cobranca), cobrarPorEmail);
  return acoes;
}

/*
 * Avisos que pedem o login, com o sistema logo depois do prefixo (`<prefixo><sistema>:...`):
 * o de `src/rotas/rotasSistema.ts` (o login parou no código, no Google ou na sessão
 * vencida) e o de `src/notificacoes/avisoDeVencimentoDaSessao.ts` (a sessão vence no
 * expediente). O `sankhya-pede-google:` é o de antes do código, que ainda está no sino de
 * quem atualizou e só existia para o SankhyaOm.
 */
const PREFIXO_DO_PEDIDO_DE_LOGIN = 'sankhya-precisa-do-usuario:';
const PREFIXO_DO_AVISO_DE_VENCIMENTO = 'sessao-vence:';
const PREFIXO_DO_PEDIDO_DO_GOOGLE = 'sankhya-pede-google:';
/* Mesmo prefixo de `src/rotas/rotasSistema.ts`: o login foi pedido sem o Sankhya ID salvo. */
const PREFIXO_DO_SANKHYA_ID_AUSENTE = 'sankhya-id-ausente:';
const NOMES_DOS_SISTEMAS_SANKHYA = {
  'sankhya-erp': 'SankhyaOm',
  'sankhya-experience': 'Experience',
};

/* Aviso que muda o estado do login: o selo de Configurações › Sankhya acompanha. */
function ehAvisoDeLogin(chave) {
  return (
    Boolean(loginPedidoNaNotificacao(chave)) || chave.startsWith(PREFIXO_DO_SANKHYA_ID_AUSENTE)
  );
}

/* O sistema e o rótulo do botão de um aviso que pede o login; `null` nos outros avisos. */
function loginPedidoNaNotificacao(chave) {
  if (chave.startsWith(PREFIXO_DO_PEDIDO_DO_GOOGLE)) {
    return { sistema: 'sankhya-erp', rotulo: 'Entrar', renovar: false };
  }
  const prefixos = [
    [PREFIXO_DO_PEDIDO_DE_LOGIN, 'Entrar', false],
    [PREFIXO_DO_AVISO_DE_VENCIMENTO, 'Renovar', true],
  ];
  const [prefixo, rotulo, renovar] = prefixos.find(([inicio]) => chave.startsWith(inicio)) ?? [];
  if (!prefixo) {
    return null;
  }
  const sistema = chave.slice(prefixo.length).split(':')[0];
  return sistema in NOMES_DOS_SISTEMAS_SANKHYA ? { sistema, rotulo, renovar } : null;
}

/* Renovar descarta a sessão que ainda vale: o shell só responde bem com uma de prazo novo. */
function criarBotaoDeEntrarNoSankhya(notificacao, { sistema, rotulo, renovar }) {
  const botao = criarBotao('btn tiny', rotulo, async () => {
    botao.disabled = true;
    try {
      await api.entrarNoSankhya(sistema, renovar);
      const situacao = renovar ? 'sessão renovada' : 'conectado';
      exibirAviso(`${NOMES_DOS_SISTEMAS_SANKHYA[sistema]}: ${situacao}.`);
      atualizarConexoesSeVisiveis();
      await marcarNotificacaoComoLida(notificacao);
    } catch (erro) {
      exibirAviso(erro.message, 'erro');
    } finally {
      botao.disabled = false;
    }
  });
  return botao;
}

/* Só nasce com o e-mail pausado: as cinco escolhas valem, sem recalcular a pausa. */
function criarBotaoDeDecidirCobranca({ identificacao, codigoDaDs }) {
  const botao = criarBotao('btn tiny', 'Decidir cobrança', async () => {
    await carregarDecisoesDeCobranca();
    abrirSeletorDeCobranca({ ancora: botao, identificacao, codigoDaDs, emailPausado: true });
  });
  return botao;
}

function criarItemDeNotificacao(notificacao) {
  const item = criarElemento('button', `item-notificacao${notificacao.lida ? '' : ' nao-lida'}`);
  item.type = 'button';
  item.title = notificacao.lida ? '' : 'Marcar como lida';
  item.append(criarConteudoDaNotificacao(notificacao));
  item.addEventListener('click', () => marcarNotificacaoComoLida(notificacao));
  const acao = criarAcaoDaNotificacao(notificacao);
  if (!acao) {
    return item;
  }
  // Botão dentro de botão não vale: a ação fica ao lado, desenhada dentro do cartão.
  item.classList.add('com-acao');
  const cartao = criarElemento('div', 'notificacao-com-acao');
  cartao.append(item, acao);
  return cartao;
}

/* ----------------------- cobrança do alerta da agenda ---------------------- */

/*
 * Criados ao registrar os eventos: a pesquisa e os chips dos contatos em cópia da
 * cobrança e os da aba Avisos, que a cobrança usa como ponto de partida.
 */
let campoDeContatosDaCobranca = null;
let campoDeContatosDoAlerta = null;

/**
 * Já abre com quem foi em cópia no e-mail do alerta e com os contatos configurados na
 * aba Avisos; sem conseguir ler a configuração, fica só com os do alerta.
 */
async function abrirModalDeCobrancaDaAgenda(notificacao) {
  estado.notificacaoEmCobranca = notificacao;
  limparErro(elementos.erroCobrancaAgenda);
  elementos.alertaCobrancaAgenda.textContent = notificacao.mensagem;
  elementos.campoObservacaoCobrancaAgenda.value = '';
  campoDeContatosDaCobranca.definir(notificacao.contatoIdsEmCopia ?? []);
  elementos.modalCobrancaAgenda.showModal();
  campoDeContatosDaCobranca.focar();
  // A lista pode ter mudado noutro lugar desde a última leitura.
  const [configuracao] = await Promise.all([
    api.lerConfiguracao().catch(() => null),
    carregarContatos(),
  ]);
  if (!elementos.modalCobrancaAgenda.open) return;
  const escolhidos = campoDeContatosDaCobranca.ids();
  const novos = (configuracao?.alertaDaAgenda?.contatoIdsEmCopia ?? []).filter(
    (id) => !escolhidos.includes(id),
  );
  // Sem nada a acrescentar, só redesenha: `definir` fecharia as sugestões já abertas.
  if (novos.length === 0) {
    campoDeContatosDaCobranca.renderizar();
    return;
  }
  campoDeContatosDaCobranca.definir([...escolhidos, ...novos]);
  campoDeContatosDaCobranca.focar();
}

async function enviarCobrancaDaAgenda(evento) {
  evento.preventDefault();

  const contatoIds = campoDeContatosDaCobranca.ids();
  if (contatoIds.length === 0) {
    exibirErro(elementos.erroCobrancaAgenda, 'Escolha ao menos um contato.');
    return;
  }

  limparErro(elementos.erroCobrancaAgenda);
  await comBotaoOcupado(elementos.botaoEnviarCobrancaAgenda, 'Enviando…', () =>
    comModalTravado(
      elementos.modalCobrancaAgenda,
      elementos.botaoCancelarCobrancaAgenda,
      async () => {
        try {
          const { mensagem } = await api.enviarCobrancaDaAgenda(estado.notificacaoEmCobranca.id, {
            contatoIds,
            observacao: elementos.campoObservacaoCobrancaAgenda.value.trim(),
          });
          elementos.modalCobrancaAgenda.close();
          exibirAviso(mensagem);
        } catch (erro) {
          if (elementos.modalCobrancaAgenda.open) {
            exibirErroComConfiguracao(elementos.erroCobrancaAgenda, erro);
          } else {
            exibirAviso(erro.message, 'erro', criarLinkDaConfiguracaoDoErro(erro));
          }
        }
      },
    ),
  );
}

function registrarEventosDaCobrancaDaAgenda() {
  campoDeContatosDaCobranca = criarCampoDeContatos(elementos.linhaContatosCobrancaAgenda, {
    criarElemento,
    criarBotao,
    contatos: () => estado.contatos,
    clienteDoContato,
    contatosOrdenados,
    cadastrarContato: (aoCadastrar) => abrirModalDeContato(null, null, { aoCadastrar }),
    rotulo: 'Contatos em cópia',
  });
  elementos.formularioCobrancaAgenda.addEventListener('submit', enviarCobrancaDaAgenda);
  elementos.botaoCancelarCobrancaAgenda.addEventListener('click', () =>
    elementos.modalCobrancaAgenda.close(),
  );
  // Clique fora da pesquisa fecha a lista de sugestões, como um menu.
  elementos.modalCobrancaAgenda.addEventListener('click', (evento) => {
    if (!evento.target.closest('.linha-destinatarios')) campoDeContatosDaCobranca.fecharSugestoes();
  });

  campoDeContatosDoAlerta = criarCampoDeContatos(elementos.linhaContatosAlertaAgenda, {
    criarElemento,
    criarBotao,
    contatos: () => estado.contatos,
    clienteDoContato,
    contatosOrdenados,
    cadastrarContato: (aoCadastrar) => abrirModalDeContato(null, null, { aoCadastrar }),
    rotulo: 'Contatos em cópia do alerta',
  });
  // Desmarcar o e-mail só desabilita os chips: a escolha volta ao marcar de novo.
  elementos.campoAlertaAgendaEmail.addEventListener('change', () => {
    elementos.grupoContatosAlertaAgenda.disabled = !elementos.campoAlertaAgendaEmail.checked;
    campoDeContatosDoAlerta.fecharSugestoes();
    atualizarCampoDeGerencia();
  });
  elementos.campoAlertaAgendaRetroativos.addEventListener('input', atualizarCampoDeGerencia);
  elementos.modalConfiguracao.addEventListener('click', (evento) => {
    if (!evento.target.closest('.linha-destinatarios')) campoDeContatosDoAlerta.fecharSugestoes();
  });
}

/* `notificacao` é a da versão nova, quando o botão nasce no sino: clicar nele já a marca como lida. */
function criarBotaoDeAtualizarAgora(notificacao = null) {
  const botao = criarElemento('button', 'btn tiny primario', 'Atualizar agora');
  botao.type = 'button';
  botao.addEventListener('click', async () => {
    // Marca antes: depois do POST o aplicativo reinicia.
    if (notificacao) {
      await marcarNotificacaoComoLida(notificacao);
    }
    void atualizarAgora(botao);
  });
  return botao;
}

/*
 * No aplicativo do Windows e do Linux, o shell baixa (se ainda não baixou) e reinicia
 * instalando. Sem atualização automática (Mac, navegador), abre a página da versão.
 */
async function atualizarAgora(botao) {
  botao.disabled = true;
  try {
    const { situacao } = await api.atualizarAgora();
    if (situacao === 'reiniciando') {
      exibirAviso('Reiniciando o HUB SNK para instalar a versão nova…');
      return;
    }
    if (situacao === 'baixando') {
      exibirAviso('Baixando a versão nova. O HUB SNK reinicia sozinho quando terminar.');
      return;
    }
    const { url } = await api.lerAtualizacao();
    exibirAviso('Aqui a atualização é manual: baixe o instalador na página da versão.');
    if (url) {
      window.open(url, '_blank', 'noopener');
    }
    botao.disabled = false;
  } catch (erro) {
    exibirAviso(`Não foi possível atualizar: ${erro.message}`, 'erro');
    botao.disabled = false;
  }
}

function renderizarNotificacoes() {
  renderizarContadorDeNotificacoes();

  if (estado.notificacoes.length === 0) {
    elementos.listaNotificacoes.replaceChildren(
      criarElemento('p', 'secao-vazia', 'Nenhuma notificação.'),
    );
    return;
  }
  elementos.listaNotificacoes.replaceChildren(...estado.notificacoes.map(criarItemDeNotificacao));
}

async function carregarNotificacoes() {
  try {
    const resposta = await api.listarNotificacoes();
    estado.notificacoes = resposta.notificacoes;
    renderizarNotificacoes();
  } catch (erro) {
    console.warn('Não foi possível carregar as notificações:', erro);
  }
}

function painelDeNotificacoesAberto() {
  return !elementos.painelNotificacoes.hidden;
}

function definirPainelDeNotificacoes(aberto) {
  elementos.painelNotificacoes.hidden = !aberto;
  elementos.botaoNotificacoes.setAttribute('aria-expanded', String(aberto));
  atualizarPiscarDoSino();
}

function receberNotificacao(notificacao) {
  if (estado.notificacoes.some((existente) => existente.id === notificacao.id)) {
    return;
  }

  /* A janela que aparece é o aviso do Windows, do shell (desktop/src/interface/avisosDoHub.ts). */
  estado.notificacoes = [notificacao, ...estado.notificacoes];
  renderizarNotificacoes();
  tocarSomDeNotificacao();

  // O disparo muda o "próximo" do lembrete: a lista aberta não pode ficar desatualizada.
  if (notificacao.origem === 'lembrete' && estado.visualizacao === 'lembretes') {
    void recarregarLembretes();
  }
  // Lembrete disparado ou evento sem OS: o Resumo aberto mostra na hora.
  if (notificacao.origem === 'lembrete' || notificacao.origem === 'agenda') {
    renderizarResumoSeVisivel();
  }
}

/**
 * O servidor empurra cada notificação nova pelo SSE. O `EventSource` reconecta sozinho
 * quando o backend reinicia; a cada conexão a lista é relida, porque o que chegou com a
 * conexão caída não passou por aqui.
 */
function conectarFluxoDeNotificacoes() {
  const fluxo = new EventSource(`${CAMINHO_DAS_NOTIFICACOES}/fluxo`);
  fluxo.addEventListener('open', () => void carregarNotificacoes());
  fluxo.addEventListener('notificacao', (evento) => {
    const notificacao = JSON.parse(evento.data);
    receberNotificacao(notificacao);
    if (ehAvisoDeLogin(notificacao.chave)) atualizarConexoesSeVisiveis();
  });
}

async function marcarTodasAsNotificacoesComoLidas() {
  try {
    const resposta = await api.marcarNotificacoesComoLidas();
    estado.notificacoes = resposta.notificacoes;
    renderizarNotificacoes();
  } catch (erro) {
    exibirAviso(`Não foi possível marcar as notificações: ${erro.message}`, 'erro');
  }
}

/* Apagar todas não tem volta: passa pela mesma confirmação das exclusões. */
function limparNotificacoes() {
  pedirExclusao(
    'Limpar notificações',
    'Apagar todas as notificações, lidas e não lidas? Esta ação não pode ser desfeita.',
    async () => {
      await api.limparNotificacoes();
      estado.notificacoes = [];
    },
    'Notificações apagadas.',
    async () => renderizarNotificacoes(),
  );
}

function registrarEventosDasNotificacoes() {
  elementos.botaoNotificacoes.prepend(criarIcone(ICONES.sino));
  elementos.botaoNotificacoes.addEventListener('click', () =>
    definirPainelDeNotificacoes(!painelDeNotificacoesAberto()),
  );
  elementos.botaoFecharNotificacoes.addEventListener('click', () =>
    definirPainelDeNotificacoes(false),
  );
  elementos.botaoMarcarNotificacoesLidas.addEventListener(
    'click',
    marcarTodasAsNotificacoesComoLidas,
  );
  elementos.botaoLimparNotificacoes.addEventListener('click', limparNotificacoes);

  /* Como a lista de atalhos: fecha com clique fora dele ou `Esc`. */
  document.addEventListener('click', (evento) => {
    const dentro =
      elementos.painelNotificacoes.contains(evento.target) ||
      elementos.botaoNotificacoes.contains(evento.target);
    if (painelDeNotificacoesAberto() && !dentro) {
      definirPainelDeNotificacoes(false);
    }
  });
  document.addEventListener('keydown', (evento) => {
    if (evento.key === 'Escape' && painelDeNotificacoesAberto()) {
      definirPainelDeNotificacoes(false);
    }
  });
  /* Clique no aviso do Windows: o shell traz o Painel e pede o sino aberto (avisosDoHub.ts). */
  window.addEventListener('hub-snk:abrir-notificacoes', () => definirPainelDeNotificacoes(true));
}

function preencherNotificacoesDaConfiguracao(smtp, alertaDaAgenda, avisoDaBranchPrincipal) {
  elementos.campoAvisoDaBranchPrincipal.checked = avisoDaBranchPrincipal;
  elementos.campoSmtpHost.value = smtp.host;
  elementos.campoSmtpPorta.value = smtp.porta;
  elementos.campoSmtpSeguranca.value = smtp.seguranca;
  elementos.campoSmtpUsuario.value = smtp.usuario;
  elementos.campoSmtpSenha.value = smtp.senha;
  elementos.campoSmtpRemetente.value = smtp.remetente;
  elementos.campoSmtpDestinatario.value = smtp.destinatario;
  elementos.campoAlertaAgendaAtivo.checked = alertaDaAgenda.ativo;
  elementos.campoAlertaAgendaIntervalo.value = alertaDaAgenda.intervaloHoras;
  elementos.campoAlertaAgendaProximoDiaUtil.checked = alertaDaAgenda.incluirProximoDiaUtil;
  elementos.campoAlertaAgendaRetroativos.value = alertaDaAgenda.diasUteisRetroativos ?? 0;
  elementos.campoAlertaAgendaGerencia.value = alertaDaAgenda.diasParaGerencia ?? 0;
  elementos.campoAlertaAgendaRepetir.checked = alertaDaAgenda.repetirAteResolver;
  elementos.campoAlertaAgendaEmail.checked = alertaDaAgenda.enviarEmail;
  elementos.grupoContatosAlertaAgenda.disabled = !alertaDaAgenda.enviarEmail;
  atualizarCampoDeGerencia();
  campoDeContatosDoAlerta.definir(alertaDaAgenda.contatoIdsEmCopia ?? []);
}

const MENSAGEM_DA_GERENCIA_ACIMA_DOS_RETROATIVOS =
  'Os dias para a gerência não podem passar dos dias úteis anteriores.';

/*
 * Sem e-mail ou sem dias anteriores a regra não tem o que pausar: o campo desabilita, mas
 * guarda o valor, que volta a valer quando os dois religarem.
 */
function atualizarCampoDeGerencia() {
  const retroativos = Number(elementos.campoAlertaAgendaRetroativos.value);
  elementos.campoAlertaAgendaGerencia.max = String(retroativos);
  elementos.campoAlertaAgendaGerencia.disabled =
    !elementos.campoAlertaAgendaEmail.checked || retroativos === 0;
}

/** O backend recusa o mesmo; aqui a mensagem sai antes, já na aba Avisos. */
function validarAlertaDaAgenda(alerta) {
  const regraLigada = !elementos.campoAlertaAgendaGerencia.disabled;
  return regraLigada && alerta.diasParaGerencia > alerta.diasUteisRetroativos
    ? MENSAGEM_DA_GERENCIA_ACIMA_DOS_RETROATIVOS
    : '';
}

function lerSmtpDaConfiguracao() {
  return {
    host: elementos.campoSmtpHost.value.trim(),
    porta: Number(elementos.campoSmtpPorta.value),
    seguranca: elementos.campoSmtpSeguranca.value,
    usuario: elementos.campoSmtpUsuario.value.trim(),
    senha: elementos.campoSmtpSenha.value,
    remetente: elementos.campoSmtpRemetente.value.trim(),
    destinatario: elementos.campoSmtpDestinatario.value.trim(),
  };
}

function lerAlertaDaAgendaDaConfiguracao() {
  return {
    ativo: elementos.campoAlertaAgendaAtivo.checked,
    intervaloHoras: Number(elementos.campoAlertaAgendaIntervalo.value),
    incluirProximoDiaUtil: elementos.campoAlertaAgendaProximoDiaUtil.checked,
    diasUteisRetroativos: Number(elementos.campoAlertaAgendaRetroativos.value),
    diasParaGerencia: Number(elementos.campoAlertaAgendaGerencia.value),
    repetirAteResolver: elementos.campoAlertaAgendaRepetir.checked,
    enviarEmail: elementos.campoAlertaAgendaEmail.checked,
    contatoIdsEmCopia: campoDeContatosDoAlerta.ids(),
  };
}

/** `null` esconde; senão mostra a mensagem na própria aba, verde ou vermelha. */
function exibirResultadoDoTesteDoSmtp(resultado) {
  const elemento = elementos.resultadoTesteSmtp;
  elemento.hidden = resultado === null;
  elemento.textContent = resultado?.mensagem ?? '';
  elemento.classList.toggle('sucesso', resultado?.sucesso === true);
  elemento.classList.toggle('erro', resultado?.sucesso === false);
}

/*
 * Testa o que está no formulário, antes de salvar. O resultado fica na aba, e não num
 * aviso: o erro do SMTP é longo e precisa ficar na tela enquanto o usuário corrige o campo.
 */
async function testarSmtp() {
  await comBotaoOcupado(elementos.botaoTestarSmtp, 'Testando…', async () => {
    exibirResultadoDoTesteDoSmtp({ sucesso: null, mensagem: 'Enviando o e-mail de teste…' });
    try {
      const resposta = await api.enviarEmailDeTeste(lerSmtpDaConfiguracao());
      exibirResultadoDoTesteDoSmtp({ sucesso: true, mensagem: resposta.mensagem });
    } catch (erro) {
      exibirResultadoDoTesteDoSmtp({ sucesso: false, mensagem: erro.message });
    }
  });
}

/* -------------------------------- lembretes ------------------------------- */

const ESPERA_DA_PREVIA_DO_CRON_MS = 300;
const MILISSEGUNDOS_POR_MINUTO = 60_000;
const TAMANHO_DE_DATA_E_HORA_LOCAL = 16;
const SEM_CLIENTE = '';

/* Última prévia pedida: a resposta de uma digitação antiga não sobrescreve a atual. */
let temporizadorDaPreviaDoCron = null;
let ultimaExpressaoPrevista = '';

/** ISO 8601 -> `YYYY-MM-DDTHH:mm` local, o formato do `datetime-local`. */
function paraDataHoraLocal(iso) {
  const data = new Date(iso);
  const local = new Date(data.getTime() - data.getTimezoneOffset() * MILISSEGUNDOS_POR_MINUTO);
  return local.toISOString().slice(0, TAMANHO_DE_DATA_E_HORA_LOCAL);
}

/* Sugestão para o lembrete novo: a próxima hora cheia. */
function proximaHoraCheia() {
  const data = new Date();
  data.setHours(data.getHours() + 1, 0, 0, 0);
  return data.toISOString();
}

function tipoDoLembreteEscolhido() {
  return [...elementos.opcoesTipoLembrete].find((opcao) => opcao.checked)?.value ?? 'unico';
}

function resumoDoLembrete(lembrete) {
  return lembrete.resumo || lembrete.texto;
}

function clienteDoLembrete(lembrete) {
  return estado.clientes.find((cliente) => cliente.id === lembrete.clienteId) ?? null;
}

function descreverVinculoDoLembrete(lembrete) {
  const cliente = clienteDoLembrete(lembrete);
  if (!cliente) {
    return '';
  }
  const projeto = cliente.projetos.find((item) => item.id === lembrete.projetoId);
  return projeto ? `${cliente.nome} › ${projeto.nome}` : cliente.nome;
}

function descreverQuandoDoLembrete(lembrete) {
  if (lembrete.tipo === 'unico') {
    return `Uma vez, em ${formatarDataEHora(lembrete.dataHora)}`;
  }
  return `Recorrente: ${lembrete.expressaoCron}`;
}

function descreverSituacaoDoLembrete(lembrete) {
  if (!lembrete.ativo) {
    return 'Desligado';
  }
  if (lembrete.proximoDisparo) {
    return `Próximo: ${formatarDataEHora(lembrete.proximoDisparo)}`;
  }
  if (lembrete.ultimoDisparoEm) {
    return `Disparado em ${formatarDataEHora(lembrete.ultimoDisparoEm)}`;
  }
  return 'Sem próxima ocorrência';
}

/* Os que vão disparar primeiro no topo; desligados e concluídos no fim. */
function lembretesOrdenados(lembretes) {
  const momento = (lembrete) =>
    lembrete.proximoDisparo ? Date.parse(lembrete.proximoDisparo) : Number.POSITIVE_INFINITY;
  return [...lembretes].sort((a, b) => momento(a) - momento(b));
}

function criarLinhaDeLembrete(lembrete) {
  const linha = criarElemento('div', `linha-recurso${lembrete.ativo ? '' : ' lembrete-desligado'}`);
  const info = criarElemento('div', 'recurso-info');
  // Lembrete de antes do resumo não tem um: o texto fica no lugar dele.
  info.append(criarElemento('span', 'recurso-nome lembrete-texto', resumoDoLembrete(lembrete)));
  if (lembrete.resumo) {
    info.append(criarElemento('span', 'recurso-url secundaria lembrete-texto', lembrete.texto));
  }
  info.append(
    criarElemento('span', 'recurso-url secundaria', descreverQuandoDoLembrete(lembrete)),
    criarElemento('span', 'recurso-url', descreverSituacaoDoLembrete(lembrete)),
  );

  const vinculo = descreverVinculoDoLembrete(lembrete);
  if (vinculo) {
    info.append(criarElemento('span', 'recurso-url secundaria', vinculo));
  }
  if (lembrete.enviarEmail) {
    info.append(criarElemento('span', 'selo-tipo outro', 'E-mail'));
  }

  linha.append(
    info,
    criarAcoesDeRecurso({
      antesDeEditar: visualizacaoVisivel('kanban') ? [criarBotaoDeVirarTarefa(lembrete)] : [],
      rotuloDeEdicao: 'Editar lembrete',
      aoEditar: () => abrirModalDeLembrete(lembrete),
      rotuloDeExclusao: 'Excluir lembrete',
      aoExcluir: () => pedirExclusaoDeLembrete(lembrete),
    }),
  );
  return linha;
}

/* O título da tarefa vai até 200 caracteres; o texto do lembrete, até 1000. */
const TAMANHO_MAXIMO_DO_TITULO_DA_TAREFA = 200;

/*
 * O lembrete fica como está: a tarefa é uma cópia que segue no kanban. Lembrete de antes
 * do resumo vira tarefa com a primeira linha do texto no título e o texto inteiro na
 * descrição.
 */
function criarBotaoDeVirarTarefa(lembrete) {
  const titulo = (lembrete.resumo || lembrete.texto.split('\n')[0]).slice(
    0,
    TAMANHO_MAXIMO_DO_TITULO_DA_TAREFA,
  );
  return criarBotaoDeIcone('btn tiny', ICONES.tarefa, 'Virar tarefa no kanban', () =>
    kanban.abrirTarefaPreenchida(
      {
        titulo,
        descricao: lembrete.texto === titulo ? '' : lembrete.texto,
        clienteId: lembrete.clienteId,
        projetoId: lembrete.projetoId,
      },
      async () => exibirAviso('Tarefa criada no kanban.'),
    ),
  );
}

function renderizarLembretes() {
  elementos.mountLembretes.replaceChildren(
    criarSecaoDeRecursos({
      titulo: 'Cadastrados',
      rotuloDoBotao: 'Novo lembrete',
      aoAdicionar: () => abrirModalDeLembrete(null),
      linhas: lembretesOrdenados(estado.lembretes).map(criarLinhaDeLembrete),
      mensagemVazia: 'Nenhum lembrete cadastrado.',
    }),
  );
}

async function recarregarLembretes() {
  try {
    const resposta = await api.listarLembretes();
    estado.lembretes = resposta.lembretes;
    renderizarLembretes();
  } catch (erro) {
    exibirAviso(`Não foi possível carregar os lembretes: ${erro.message}`, 'erro');
  }
}

function criarOpcao(valor, texto) {
  const opcao = criarElemento('option', null, texto);
  opcao.value = valor;
  return opcao;
}

function preencherClientesDoLembrete(clienteId) {
  const clientes = [...estado.clientes].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  elementos.campoClienteLembrete.replaceChildren(
    criarOpcao(SEM_CLIENTE, 'Nenhum'),
    ...clientes.map((cliente) => criarOpcao(cliente.id, cliente.nome)),
  );
  elementos.campoClienteLembrete.value = clienteId ?? SEM_CLIENTE;
}

/* O projeto depende do cliente: sem cliente, ou cliente sem projeto, o campo fica travado. */
function preencherProjetosDoLembrete(projetoId) {
  const cliente = estado.clientes.find((item) => item.id === elementos.campoClienteLembrete.value);
  const projetos = cliente?.projetos ?? [];
  elementos.campoProjetoLembrete.replaceChildren(
    criarOpcao(SEM_CLIENTE, 'Nenhum'),
    ...projetos.map((projeto) => criarOpcao(projeto.id, projeto.nome)),
  );
  elementos.campoProjetoLembrete.disabled = projetos.length === 0;
  elementos.campoProjetoLembrete.value = projetos.some((projeto) => projeto.id === projetoId)
    ? projetoId
    : SEM_CLIENTE;
}

function aplicarTipoDoLembrete() {
  const recorrente = tipoDoLembreteEscolhido() === 'recorrente';
  elementos.grupoDataHoraLembrete.hidden = recorrente;
  elementos.grupoRecorrenciaLembrete.hidden = !recorrente;
  if (recorrente) {
    agendarPreviaDoCron();
  }
}

async function atualizarPreviaDoCron() {
  const expressao = elementos.campoExpressaoCron.value.trim();
  ultimaExpressaoPrevista = expressao;
  elementos.previaCron.classList.remove('erro-formulario');
  if (!expressao) {
    elementos.previaCron.textContent = '';
    return;
  }

  try {
    const { ocorrencias } = await api.previaDoCron(expressao);
    if (expressao !== ultimaExpressaoPrevista) return;
    elementos.previaCron.textContent = `Próximas: ${ocorrencias.map(formatarDataEHora).join(' · ')}`;
  } catch (erro) {
    if (expressao !== ultimaExpressaoPrevista) return;
    elementos.previaCron.classList.add('erro-formulario');
    elementos.previaCron.textContent = erro.message;
  }
}

function agendarPreviaDoCron() {
  clearTimeout(temporizadorDaPreviaDoCron);
  temporizadorDaPreviaDoCron = setTimeout(atualizarPreviaDoCron, ESPERA_DA_PREVIA_DO_CRON_MS);
}

function abrirModalDeLembrete(lembrete) {
  estado.lembreteEmEdicao = lembrete;
  limparErro(elementos.erroLembrete);
  elementos.tituloModalLembrete.textContent = lembrete ? 'Editar lembrete' : 'Novo lembrete';

  const tipo = lembrete?.tipo ?? 'unico';
  for (const opcao of elementos.opcoesTipoLembrete) {
    opcao.checked = opcao.value === tipo;
  }
  elementos.campoResumoLembrete.value = lembrete?.resumo ?? '';
  elementos.campoTextoLembrete.value = lembrete?.texto ?? '';
  elementos.campoDataHoraLembrete.value = paraDataHoraLocal(
    lembrete?.dataHora || proximaHoraCheia(),
  );
  elementos.campoModeloRecorrencia.value = '';
  elementos.campoExpressaoCron.value = lembrete?.expressaoCron ?? '';
  elementos.previaCron.textContent = '';
  elementos.campoEmailLembrete.checked = lembrete?.enviarEmail ?? false;
  elementos.campoAtivoLembrete.checked = lembrete?.ativo ?? true;
  preencherClientesDoLembrete(lembrete?.clienteId ?? null);
  preencherProjetosDoLembrete(lembrete?.projetoId ?? null);
  aplicarTipoDoLembrete();
  // Contato excluído depois do cadastro do lembrete some da lista em vez de travar o salvar.
  estado.contatosDoLembrete = (lembrete?.contatoIds ?? []).filter((id) =>
    estado.contatos.some((contato) => contato.id === id),
  );
  aplicarEnvioPorEmailDoLembrete();

  elementos.modalLembrete.showModal();
  elementos.campoResumoLembrete.focus();
  // A lista pode ter mudado noutro lugar desde a última leitura.
  void carregarContatos().then(() => {
    if (elementos.modalLembrete.open) renderizarContatosDoLembrete();
  });
}

function lerFormularioDeLembrete() {
  const tipo = tipoDoLembreteEscolhido();
  const dataHoraLocal = elementos.campoDataHoraLembrete.value;
  const clienteId = elementos.campoClienteLembrete.value || null;
  const enviarEmail = elementos.campoEmailLembrete.checked;
  return {
    resumo: elementos.campoResumoLembrete.value.trim(),
    texto: elementos.campoTextoLembrete.value.trim(),
    tipo,
    dataHora: tipo === 'unico' && dataHoraLocal ? new Date(dataHoraLocal).toISOString() : '',
    expressaoCron: tipo === 'recorrente' ? elementos.campoExpressaoCron.value.trim() : '',
    clienteId,
    projetoId: clienteId ? elementos.campoProjetoLembrete.value || null : null,
    enviarEmail,
    contatoIds: enviarEmail ? [...estado.contatosDoLembrete] : [],
    ativo: elementos.campoAtivoLembrete.checked,
  };
}

function validarFormularioDeLembrete(dados) {
  if (!dados.resumo) return 'Informe o resumo do lembrete.';
  if (!dados.texto) return 'Informe o texto do lembrete.';
  if (dados.tipo === 'unico' && !dados.dataHora) return 'Informe a data e a hora do lembrete.';
  if (dados.tipo === 'recorrente' && !dados.expressaoCron) {
    return 'Informe a expressão da recorrência ou escolha um modelo.';
  }
  return null;
}

async function salvarLembrete(evento) {
  evento.preventDefault();

  const dados = lerFormularioDeLembrete();
  const mensagemDeErro = validarFormularioDeLembrete(dados);
  if (mensagemDeErro) {
    exibirErro(elementos.erroLembrete, mensagemDeErro);
    return;
  }

  limparErro(elementos.erroLembrete);
  await comBotaoOcupado(elementos.botaoSalvarLembrete, 'Salvando…', async () => {
    try {
      const emEdicao = estado.lembreteEmEdicao;
      if (emEdicao) {
        await api.atualizarLembrete(emEdicao.id, dados);
      } else {
        await api.criarLembrete(dados);
      }
      elementos.modalLembrete.close();
      exibirAviso(emEdicao ? 'Lembrete atualizado.' : 'Lembrete cadastrado.');
      await recarregarLembretes();
    } catch (erro) {
      exibirErro(elementos.erroLembrete, erro.message);
    }
  });
}

function pedirExclusaoDeLembrete(lembrete) {
  pedirExclusao(
    'Excluir lembrete',
    `Excluir o lembrete "${resumoDoLembrete(lembrete)}"? Esta ação não pode ser desfeita.`,
    () => api.removerLembrete(lembrete.id),
    'Lembrete excluído.',
    recarregarLembretes,
  );
}

function registrarEventosDoLembrete() {
  elementos.formularioLembrete.addEventListener('submit', salvarLembrete);
  elementos.botaoCancelarLembrete.addEventListener('click', () => elementos.modalLembrete.close());
  for (const opcao of elementos.opcoesTipoLembrete) {
    opcao.addEventListener('change', aplicarTipoDoLembrete);
  }
  elementos.campoModeloRecorrencia.addEventListener('change', () => {
    if (!elementos.campoModeloRecorrencia.value) return;
    elementos.campoExpressaoCron.value = elementos.campoModeloRecorrencia.value;
    agendarPreviaDoCron();
  });
  elementos.campoExpressaoCron.addEventListener('input', () => {
    elementos.campoModeloRecorrencia.value = '';
    agendarPreviaDoCron();
  });
  elementos.campoClienteLembrete.addEventListener('change', () => {
    preencherProjetosDoLembrete(null);
    descartarContatosIncompativeisDoLembrete();
  });
  elementos.campoEmailLembrete.addEventListener('change', aplicarEnvioPorEmailDoLembrete);
  elementos.botaoAdicionarContatoLembrete.addEventListener('click', () =>
    definirOpcoesDeContatosDoLembrete(elementos.opcoesContatosLembrete.hidden),
  );
  // Clique fora da lista a fecha, como um menu.
  elementos.modalLembrete.addEventListener('click', (evento) => {
    if (!evento.target.closest('.seletor-de-contatos')) definirOpcoesDeContatosDoLembrete(false);
  });
}

/* Com cliente no lembrete, só os contatos sem cliente e os desse cliente; e só com e-mail. */
function contatoPodeIrNoLembrete(contato, clienteId) {
  if (!contato.email) {
    return false;
  }
  if (!clienteId) {
    return true;
  }
  const cliente = clienteDoContato(contato);
  return cliente === null || cliente.id === clienteId;
}

function contatosDisponiveisParaOLembrete() {
  const clienteId = elementos.campoClienteLembrete.value;
  return contatosOrdenados(
    estado.contatos.filter(
      (contato) =>
        !estado.contatosDoLembrete.includes(contato.id) &&
        contatoPodeIrNoLembrete(contato, clienteId),
    ),
  );
}

/* Sem e-mail não há a quem copiar: os contatos somem junto com a caixa. */
function aplicarEnvioPorEmailDoLembrete() {
  const enviaEmail = elementos.campoEmailLembrete.checked;
  elementos.grupoContatosLembrete.hidden = !enviaEmail;
  void avisarSmtpPendenteDoLembrete(enviaEmail);
  if (!enviaEmail) {
    estado.contatosDoLembrete = [];
  }
  definirOpcoesDeContatosDoLembrete(false);
  renderizarContatosDoLembrete();
}

/* Trocar o cliente tira da cópia quem é de outro cliente. */
function descartarContatosIncompativeisDoLembrete() {
  const clienteId = elementos.campoClienteLembrete.value;
  estado.contatosDoLembrete = estado.contatosDoLembrete.filter((id) => {
    const contato = estado.contatos.find((item) => item.id === id);
    return contato && contatoPodeIrNoLembrete(contato, clienteId);
  });
  definirOpcoesDeContatosDoLembrete(false);
  renderizarContatosDoLembrete();
}

function criarContatoEscolhidoDoLembrete(contato) {
  const item = criarElemento('div', 'contato-do-lembrete');
  const remover = criarBotao('btn tiny ghost', '✕', () => {
    estado.contatosDoLembrete = estado.contatosDoLembrete.filter((id) => id !== contato.id);
    renderizarContatosDoLembrete();
  });
  remover.setAttribute('aria-label', `Tirar ${contato.nome} da cópia`);
  remover.title = 'Tirar da cópia';
  item.append(
    criarElemento('span', 'contato-do-lembrete-nome', contato.nome),
    criarElemento('span', 'contato-do-lembrete-email', contato.email),
    remover,
  );
  return item;
}

function renderizarContatosDoLembrete() {
  const escolhidos = estado.contatosDoLembrete
    .map((id) => estado.contatos.find((contato) => contato.id === id))
    .filter(Boolean);
  elementos.listaContatosLembrete.replaceChildren(
    ...(escolhidos.length > 0
      ? escolhidos.map(criarContatoEscolhidoDoLembrete)
      : [criarElemento('p', 'texto-auxiliar', 'Nenhum contato em cópia.')]),
  );
}

function criarOpcaoDeContatoDoLembrete(contato) {
  const opcao = criarBotao('opcao-de-contato', '', () => {
    estado.contatosDoLembrete = [...estado.contatosDoLembrete, contato.id];
    definirOpcoesDeContatosDoLembrete(false);
    renderizarContatosDoLembrete();
  });
  const cliente = clienteDoContato(contato);
  opcao.append(
    criarElemento('span', 'opcao-de-contato-nome', contato.nome),
    criarElemento(
      'span',
      'opcao-de-contato-detalhe',
      cliente ? `${contato.email} · ${cliente.nome}` : contato.email,
    ),
  );
  return opcao;
}

/* Sem contato disponível a lista não fica vazia: sempre dá para cadastrar um ali mesmo. */
function definirOpcoesDeContatosDoLembrete(aberta) {
  elementos.opcoesContatosLembrete.hidden = !aberta;
  if (!aberta) {
    return;
  }

  const disponiveis = contatosDisponiveisParaOLembrete();
  const novo = criarBotao('btn tiny ghost opcao-de-contato-novo', 'Cadastrar contato novo', () => {
    definirOpcoesDeContatosDoLembrete(false);
    abrirModalDeContato(null, null, { paraOLembrete: true });
  });
  elementos.opcoesContatosLembrete.replaceChildren(
    ...(disponiveis.length > 0
      ? disponiveis.map(criarOpcaoDeContatoDoLembrete)
      : [criarElemento('p', 'texto-auxiliar', 'Nenhum contato com e-mail disponível.')]),
    novo,
  );
}

/* Nasce com o cliente do lembrete, ou sem cliente: sempre cabe na cópia. */
function incluirContatoNovoNoLembrete(contato) {
  estado.contatosDoLembrete = [...estado.contatosDoLembrete, contato.id];
  renderizarContatosDoLembrete();
}

/* -------------------------------- contatos -------------------------------- */

/* Valor do filtro de cliente que separa os contatos sem cliente; nunca é um id. */
const FILTRO_SEM_CLIENTE = '__sem-cliente__';

/* Cliente excluído fora do HUB SNK (pasta sincronizada) vale como sem cliente. */
function clienteDoContato(contato) {
  return estado.clientes.find((cliente) => cliente.id === contato.clienteId) ?? null;
}

function contatosOrdenados(contatos) {
  return [...contatos].sort((um, outro) => um.nome.localeCompare(outro.nome, 'pt-BR'));
}

function chaveDeBuscaDoContato(texto) {
  return semAcentos(texto).toLocaleLowerCase('pt-BR');
}

/** Lê do servidor sem redesenhar: quem chama decide o que atualizar. */
async function carregarContatos() {
  try {
    const resposta = await api.listarContatos();
    estado.contatos = resposta.contatos;
  } catch (erro) {
    exibirAviso(`Não foi possível carregar os contatos: ${erro.message}`, 'erro');
  }
}

async function recarregarContatos() {
  await carregarContatos();
  renderizarContatos();
}

/* Qualquer mudança de contato aparece nas duas abas: a do menu e a do cliente aberto. */
async function recarregarContatosNasTelas() {
  await recarregarContatos();
  renderizarDetalhe();
}

function contatoPassaNoFiltro(contato) {
  const { nome, clienteId, soGerentes } = estado.filtroDeContatos;
  if (soGerentes && !contato.gerente) {
    return false;
  }
  if (nome && !chaveDeBuscaDoContato(contato.nome).includes(chaveDeBuscaDoContato(nome))) {
    return false;
  }
  if (clienteId === FILTRO_SEM_CLIENTE) {
    return clienteDoContato(contato) === null;
  }
  return !clienteId || clienteDoContato(contato)?.id === clienteId;
}

/**
 * `null` sem ao menos DDD e número: ramal ou texto solto não abre conversa. Com `+`, o
 * código do país já veio escrito; com 10 ou 11 dígitos, é um número brasileiro sem ele.
 */
function numeroParaWhatsApp(telefone) {
  const digitos = telefone.replace(/\D/g, '').replace(/^0+/, '');
  if (digitos.length < MENOR_TELEFONE_COM_DDD) return null;
  if (telefone.trim().startsWith('+')) return digitos;
  return DIGITOS_DO_TELEFONE_NACIONAL.has(digitos.length)
    ? `${CODIGO_DO_BRASIL}${digitos}`
    : digitos;
}

function contatoPorId(id) {
  return estado.contatos.find((contato) => contato.id === id) ?? null;
}

function criarLinhaDeContato(contato, { mostrarCliente }) {
  const info = criarElemento('div', 'recurso-info');
  const nome = criarElemento('span', 'recurso-nome', contato.nome);
  if (contato.gerente) {
    nome.append(criarElemento('span', 'selo-gerente', 'Gerente'));
  }
  info.append(nome);

  const cliente = mostrarCliente ? clienteDoContato(contato) : null;
  const gestor = contatoPorId(contato.gestorId);
  const detalhes = [contato.cargo, cliente?.nome, gestor && `Gestor: ${gestor.nome}`]
    .filter(Boolean)
    .join(' · ');
  if (detalhes) {
    info.append(criarElemento('span', 'recurso-url secundaria', detalhes));
  }
  const meios = [contato.telefone, contato.email].filter(Boolean).join(' · ');
  if (meios) {
    info.append(criarElemento('span', 'recurso-url', meios));
  }

  const conversa = [];
  const numero = numeroParaWhatsApp(contato.telefone);
  if (numero) {
    const endereco = `${ENDERECO_DE_CONVERSA_DO_WHATSAPP}?phone=${numero}`;
    conversa.push(criarLinkDeIcone('btn tiny', ICONES.conversa, 'Conversar no WhatsApp', endereco));
  }
  if (contato.email) {
    conversa.push(
      criarBotaoDeIcone('btn tiny', ICONES.envelope, 'Escrever e-mail', () =>
        escritaDeEmail.abrir(contato),
      ),
    );
  }

  const linha = criarElemento('div', 'linha-recurso');
  linha.append(
    info,
    criarAcoesDeRecurso({
      rotuloDeEdicao: 'Editar contato',
      aoEditar: () => abrirModalDeContato(contato, mostrarCliente ? null : cliente),
      rotuloDeExclusao: 'Excluir contato',
      aoExcluir: () => pedirExclusaoDeContato(contato),
      extras: conversa,
    }),
  );
  return linha;
}

/* Mantém a escolha feita, a não ser que o cliente dela tenha deixado de existir. */
function preencherFiltroDeClienteDosContatos() {
  const campo = elementos.campoFiltroClienteContato;
  const clientes = [...estado.clientes].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  campo.replaceChildren(
    criarOpcao('', 'Todos os clientes'),
    criarOpcao(FILTRO_SEM_CLIENTE, 'Sem cliente'),
    ...clientes.map((cliente) => criarOpcao(cliente.id, cliente.nome)),
  );
  const escolhido = estado.filtroDeContatos.clienteId;
  const aindaExiste =
    escolhido === FILTRO_SEM_CLIENTE || clientes.some((cliente) => cliente.id === escolhido);
  estado.filtroDeContatos.clienteId = aindaExiste ? escolhido : '';
  campo.value = estado.filtroDeContatos.clienteId;
}

function renderizarContatos() {
  preencherFiltroDeClienteDosContatos();
  const filtrados = contatosOrdenados(estado.contatos.filter(contatoPassaNoFiltro));
  elementos.mountContatos.replaceChildren(
    criarSecaoDeRecursos({
      titulo: 'Cadastrados',
      rotuloDoBotao: 'Novo contato',
      aoAdicionar: () => abrirModalDeContato(null, null),
      linhas: filtrados.map((contato) => criarLinhaDeContato(contato, { mostrarCliente: true })),
      mensagemVazia:
        estado.contatos.length === 0
          ? 'Nenhum contato cadastrado.'
          : 'Nenhum contato com estes filtros.',
    }),
  );
}

/** Aba Contatos do cliente: sem filtro, e o contato novo já nasce dele. */
function criarSecaoDeContatosDoCliente(cliente) {
  const doCliente = estado.contatos.filter((contato) => contato.clienteId === cliente.id);
  return criarSecaoDeRecursos({
    titulo: null,
    rotuloDoBotao: 'Novo contato',
    aoAdicionar: () => abrirModalDeContato(null, cliente),
    linhas: contatosOrdenados(doCliente).map((contato) =>
      criarLinhaDeContato(contato, { mostrarCliente: false }),
    ),
    mensagemVazia: 'Nenhum contato vinculado a este cliente.',
  });
}

/** `clientesPermitidos`: os que o campo oferece além de "Sem cliente"; padrão, todos. */
function preencherClientesDoContato(clienteId, clientesPermitidos = estado.clientes) {
  const clientes = [...clientesPermitidos].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  elementos.campoClienteContato.replaceChildren(
    criarOpcao(SEM_CLIENTE, 'Sem cliente'),
    ...clientes.map((cliente) => criarOpcao(cliente.id, cliente.nome)),
  );
  elementos.campoClienteContato.value = clientes.some((cliente) => cliente.id === clienteId)
    ? clienteId
    : SEM_CLIENTE;
}

/** O contato e todos abaixo dele: nenhum pode ser o gestor dele, ou a cadeia vira ciclo. */
function contatoESubordinados(contatoId) {
  const ids = new Set([contatoId]);
  let cresceu = true;
  while (cresceu) {
    cresceu = false;
    for (const contato of estado.contatos) {
      if (contato.gestorId && ids.has(contato.gestorId) && !ids.has(contato.id)) {
        ids.add(contato.id);
        cresceu = true;
      }
    }
  }
  return ids;
}

/* Gerentes primeiro: são os candidatos naturais. */
function preencherGestoresDoContato(contato) {
  const fora = contato ? contatoESubordinados(contato.id) : new Set();
  const candidatos = contatosOrdenados(estado.contatos.filter((item) => !fora.has(item.id)));
  const grupo = (rotulo, contatos) => {
    const elemento = criarElemento('optgroup');
    elemento.label = rotulo;
    elemento.append(...contatos.map((item) => criarOpcao(item.id, item.nome)));
    return elemento;
  };
  const gerentes = candidatos.filter((item) => item.gerente);
  const demais = candidatos.filter((item) => !item.gerente);
  elementos.campoGestorContato.replaceChildren(
    criarOpcao('', 'Sem gestor'),
    ...(gerentes.length ? [grupo('Gerentes', gerentes)] : []),
    ...(demais.length ? [grupo('Demais contatos', demais)] : []),
  );
  elementos.campoGestorContato.value = contato?.gestorId ?? '';
  mostrarGestorDoGestor();
}

function mostrarGestorDoGestor() {
  const gestor = contatoPorId(elementos.campoGestorContato.value);
  const doGestor = contatoPorId(gestor?.gestorId);
  elementos.gestorDoGestorContato.textContent = doGestor
    ? `Gestor do gestor: ${doGestor.nome}`
    : '';
  elementos.gestorDoGestorContato.hidden = !doGestor;
}

/**
 * `clienteFixo`: aberto pela aba do cliente, o campo Cliente some e vale esse cliente.
 * `paraOLembrete`: aberto pelo modal do lembrete, o e-mail passa a ser exigido e o campo
 * segue a regra da cópia do lembrete (`contatoPodeIrNoLembrete`): lembrete do cliente Y
 * oferece só "Sem cliente" e Y, já marcado; lembrete sem cliente oferece todos.
 * `aoCadastrar`: aberto pela escrita de e-mail, o e-mail é exigido e o contato salvo
 * volta para ela.
 */
function abrirModalDeContato(
  contato,
  clienteFixo,
  { paraOLembrete = false, aoCadastrar = null } = {},
) {
  const clienteDoLembrete = paraOLembrete
    ? (estado.clientes.find((cliente) => cliente.id === elementos.campoClienteLembrete.value) ??
      null)
    : null;
  estado.contatoEmEdicao = contato;
  estado.clienteFixoDoContato = clienteFixo;
  estado.contatoParaOLembrete = paraOLembrete;
  estado.aoCadastrarContato = aoCadastrar;
  limparErro(elementos.erroContato);
  elementos.avisosContatoDaConversa.hidden = true;
  elementos.tituloModalContato.textContent = contato ? 'Editar contato' : 'Novo contato';
  elementos.campoNomeContato.value = contato?.nome ?? '';
  elementos.campoCargoContato.value = contato?.cargo ?? '';
  elementos.campoTelefoneContato.value = contato?.telefone ?? '';
  elementos.campoEmailContato.value = contato?.email ?? '';
  elementos.opcionalEmailContato.hidden = paraOLembrete || aoCadastrar !== null;
  elementos.grupoClienteContato.hidden = clienteFixo !== null;
  preencherClientesDoContato(
    clienteFixo?.id ?? clienteDoLembrete?.id ?? contato?.clienteId ?? null,
    clienteDoLembrete ? [clienteDoLembrete] : estado.clientes,
  );
  preencherGestoresDoContato(contato);
  elementos.campoGerenteContato.checked = contato?.gerente ?? false;

  elementos.modalContato.showModal();
  elementos.campoNomeContato.focus();
}

function contatoExistenteDaConversa(telefone, email) {
  const numero = telefone ? numeroParaWhatsApp(telefone) : null;
  const emailNormalizado = email?.trim().toLowerCase();
  return (
    estado.contatos.find(
      (contato) =>
        (numero && numeroParaWhatsApp(contato.telefone) === numero) ||
        (emailNormalizado && contato.email.trim().toLowerCase() === emailNormalizado),
    ) ?? null
  );
}

function avisosDoContatoDaConversa({ origem, nome, telefone, email }) {
  const avisos = [];
  if (!nome) avisos.push('Nome não encontrado na conversa, preencha.');
  if (origem === 'whatsapp' && !telefone) {
    avisos.push('Telefone não encontrado na conversa, preencha.');
  }
  if (origem === 'chat' && !email) avisos.push('E-mail não encontrado na conversa, preencha.');
  return avisos.map((texto) => criarElemento('p', 'aviso-configuracao', texto));
}

function criarAvisoDeContatoExistente(existente) {
  const aviso = criarElemento('p', 'aviso-configuracao', `Já existe: ${existente.nome} `);
  aviso.append(
    criarBotao('link-configuracao', 'Abrir existente', () => {
      elementos.modalContato.close();
      abrirModalDeContato(existente, null);
    }),
  );
  return aviso;
}

/**
 * Chamada pelo shell com a conversa aberta. Só pré-preenche: nada é salvo e o cliente
 * fica para o usuário escolher. Recarrega os contatos para a duplicidade não olhar lista velha.
 */
async function abrirContatoDaConversa(dados) {
  await carregarContatos();
  if (elementos.modalContato.open) elementos.modalContato.close();
  abrirModalDeContato(null, null);
  elementos.campoNomeContato.value = dados.nome ?? '';
  elementos.campoTelefoneContato.value = dados.telefone ?? '';
  elementos.campoEmailContato.value = dados.email ?? '';

  const existente = contatoExistenteDaConversa(dados.telefone, dados.email);
  const avisos = avisosDoContatoDaConversa(dados);
  if (existente) avisos.push(criarAvisoDeContatoExistente(existente));
  elementos.avisosContatoDaConversa.replaceChildren(...avisos);
  elementos.avisosContatoDaConversa.hidden = avisos.length === 0;
}

/* O campo Cliente só vale quando está na tela; escondido, manda o cliente fixado. */
function clienteDoFormularioDeContato() {
  if (!elementos.grupoClienteContato.hidden) {
    return elementos.campoClienteContato.value || null;
  }
  return estado.clienteFixoDoContato?.id ?? null;
}

function lerFormularioDeContato() {
  return {
    nome: elementos.campoNomeContato.value.trim(),
    cargo: elementos.campoCargoContato.value.trim(),
    telefone: elementos.campoTelefoneContato.value.trim(),
    email: elementos.campoEmailContato.value.trim(),
    clienteId: clienteDoFormularioDeContato(),
    gestorId: elementos.campoGestorContato.value || null,
    gerente: elementos.campoGerenteContato.checked,
  };
}

function validarFormularioDeContato(dados) {
  if (!dados.nome) return 'Informe o nome do contato.';
  if (!dados.email && estado.contatoParaOLembrete) {
    return 'Informe o e-mail: é por ele que o contato recebe o lembrete.';
  }
  if (!dados.email && estado.aoCadastrarContato) {
    return 'Informe o e-mail: é por ele que o contato recebe a mensagem.';
  }
  if (dados.email && !elementos.campoEmailContato.checkValidity()) return 'E-mail inválido.';
  return null;
}

async function salvarContato(evento) {
  evento.preventDefault();

  const dados = lerFormularioDeContato();
  const mensagemDeErro = validarFormularioDeContato(dados);
  if (mensagemDeErro) {
    exibirErro(elementos.erroContato, mensagemDeErro);
    return;
  }

  limparErro(elementos.erroContato);
  await comBotaoOcupado(elementos.botaoSalvarContato, 'Salvando…', async () => {
    try {
      const emEdicao = estado.contatoEmEdicao;
      const salvo = emEdicao
        ? await api.atualizarContato(emEdicao.id, dados)
        : await api.criarContato(dados);
      elementos.modalContato.close();
      exibirAviso(emEdicao ? 'Contato atualizado.' : 'Contato cadastrado.');
      await recarregarContatosNasTelas();
      if (estado.contatoParaOLembrete && elementos.modalLembrete.open) {
        incluirContatoNovoNoLembrete(salvo);
      }
      estado.aoCadastrarContato?.(salvo);
    } catch (erro) {
      exibirErro(elementos.erroContato, erro.message);
    }
  });
}

function pedirExclusaoDeContato(contato) {
  pedirExclusao(
    'Excluir contato',
    `Excluir o contato "${contato.nome}"? Os lembretes deixam de copiá-lo. Esta ação não pode ser desfeita.`,
    () => api.removerContato(contato.id),
    'Contato excluído.',
    recarregarContatosNasTelas,
  );
}

/* ------------------------- organograma do Google ------------------------- */

const CAMINHO_DO_ORGANOGRAMA = '/api/organograma';
const INTERVALO_DA_ESPERA_DO_ORGANOGRAMA_MS = 2000;
let situacaoDoOrganograma = null;
let esperaDoOrganograma = null;

/** O selo, curto, e o aviso embaixo dele, só quando há o que explicar. */
function situacaoNaTelaDoOrganograma(situacao) {
  if (!situacao.configurado) {
    return {
      selo: ['', 'Indisponível'],
      aviso: 'Esta versão do HUB SNK não tem a integração com o Google.',
    };
  }
  if (!situacao.cofreDisponivel) {
    return {
      selo: ['', 'Indisponível'],
      aviso: 'Só funciona com o painel aberto pelo aplicativo HUB SNK.',
    };
  }
  if (situacao.autorizando) {
    return { selo: ['atencao', 'Aguardando a autorização no navegador'], aviso: '' };
  }
  if (situacao.conectado && !situacao.escopoConcedido) {
    return {
      selo: ['erro', 'Sem permissão do diretório'],
      aviso: 'Desconecte e, ao conectar de novo, marque a caixa de ver o diretório.',
    };
  }
  if (situacao.conectado) {
    return { selo: ['ok', `Conectado: ${situacao.email || 'conta do Google'}`], aviso: '' };
  }
  return { selo: ['', 'Desconectado'], aviso: situacao.erro };
}

function mostrarSituacaoDoOrganograma(situacao) {
  situacaoDoOrganograma = situacao;
  const { selo, aviso } = situacaoNaTelaDoOrganograma(situacao);
  const [estilo, texto] = selo;
  elementos.situacaoOrganograma.className = `selo-situacao ${estilo}`.trim();
  elementos.situacaoOrganograma.textContent = texto;
  elementos.avisoOrganograma.textContent = aviso;
  elementos.avisoOrganograma.hidden = !aviso;
  elementos.botaoOrganograma.textContent =
    situacao.conectado || situacao.autorizando ? 'Desconectar' : 'Conectar';
  elementos.botaoOrganograma.disabled = !situacao.configurado || !situacao.cofreDisponivel;
}

/** Enquanto a tela do Google está aberta, confere de tempos em tempos se já autorizou. */
async function atualizarSituacaoDoOrganograma() {
  clearTimeout(esperaDoOrganograma);
  try {
    mostrarSituacaoDoOrganograma(await requisitar(CAMINHO_DO_ORGANOGRAMA));
  } catch (erro) {
    elementos.avisoOrganograma.textContent = erro.message;
    elementos.avisoOrganograma.hidden = false;
    return;
  }
  if (situacaoDoOrganograma.autorizando && elementos.modalConfiguracao.open) {
    esperaDoOrganograma = setTimeout(
      atualizarSituacaoDoOrganograma,
      INTERVALO_DA_ESPERA_DO_ORGANOGRAMA_MS,
    );
  }
}

/** Desconectar serve também para desistir de uma autorização em aberto. */
async function alternarOrganograma() {
  const desconectar = situacaoDoOrganograma?.conectado || situacaoDoOrganograma?.autorizando;
  elementos.botaoOrganograma.disabled = true;
  try {
    await (desconectar
      ? requisitar(CAMINHO_DO_ORGANOGRAMA, { metodo: 'DELETE' })
      : requisitar(`${CAMINHO_DO_ORGANOGRAMA}/conectar`, { metodo: 'POST' }));
  } catch (erro) {
    exibirAviso(erro.message, 'erro');
  }
  await atualizarSituacaoDoOrganograma();
}

function registrarEventosDosContatos() {
  elementos.botaoOrganograma.addEventListener('click', () => void alternarOrganograma());
  // O shell chama pelo `executeJavaScript`, como na busca rápida.
  window.hubContatoDaConversa = abrirContatoDaConversa;
  elementos.formularioContato.addEventListener('submit', salvarContato);
  elementos.botaoCancelarContato.addEventListener('click', () => elementos.modalContato.close());
  elementos.campoFiltroNomeContato.addEventListener('input', () => {
    estado.filtroDeContatos.nome = elementos.campoFiltroNomeContato.value.trim();
    renderizarContatos();
  });
  elementos.campoFiltroClienteContato.addEventListener('change', () => {
    estado.filtroDeContatos.clienteId = elementos.campoFiltroClienteContato.value;
    renderizarContatos();
  });
  elementos.campoFiltroGerentesContato.addEventListener('change', () => {
    estado.filtroDeContatos.soGerentes = elementos.campoFiltroGerentesContato.checked;
    renderizarContatos();
  });
  elementos.campoGestorContato.addEventListener('change', mostrarGestorDoGestor);
  elementos.botaoNovoEmailContatos.prepend(criarIcone(ICONES.envelope));
  elementos.botaoNovoEmailContatos.addEventListener('click', () => void escritaDeEmail.abrir());
}

/* ------------------------------ busca rápida ------------------------------ */

const CHAVE_DOS_RECENTES_DA_BUSCA = 'hub-snk:busca-rapida:recentes';

function lerRecentesDaBusca() {
  try {
    const salvos = JSON.parse(localStorage.getItem(CHAVE_DOS_RECENTES_DA_BUSCA) ?? '[]');
    return Array.isArray(salvos) ? salvos.filter((chave) => typeof chave === 'string') : [];
  } catch (erro) {
    // Sem o armazenamento do navegador, a busca só perde o histórico.
    console.warn('Histórico da busca rápida ilegível:', erro);
    return [];
  }
}

function gravarUsoNaBusca(chave) {
  try {
    const recentes = registrarUsoRecente(lerRecentesDaBusca(), chave);
    localStorage.setItem(CHAVE_DOS_RECENTES_DA_BUSCA, JSON.stringify(recentes));
  } catch (erro) {
    console.warn('Não foi possível gravar o histórico da busca rápida:', erro);
  }
}

function montarItensDaBuscaRapida() {
  return montarItensDaBusca({
    clientes: estado.clientes,
    contatos: estado.contatos,
    atalhos: estado.atalhos,
    basesLocais: estado.basesLocais,
    visivel: funcionalidadeVisivel,
    rotulosDeTipoDeBase: ROTULOS_DE_TIPO_DE_BASE,
    nomeDoRepositorio: nomeDeExibicaoDoRepositorio,
  });
}

/*
 * As bases locais só são lidas quando a visão Local abre. Sem isto, a busca não
 * as acharia antes da primeira visita a ela.
 */
async function carregarBasesLocaisParaABusca() {
  if (!funcionalidadeVisivel('local') || estado.basesLocais.length > 0) {
    return;
  }

  try {
    estado.basesLocais = await api.listarBasesLocais();
  } catch (erro) {
    console.warn('Bases locais fora da busca rápida:', erro);
    return;
  }

  if (elementos.modalBuscaRapida.open) {
    estado.buscaRapida.itens = montarItensDaBuscaRapida();
    atualizarResultadosDaBuscaRapida();
  }
}

function abrirBuscaRapida() {
  estado.buscaRapida.itens = montarItensDaBuscaRapida();

  if (!elementos.modalBuscaRapida.open) {
    if (listaDeAtalhosEstaAberta()) {
      fecharListaDeAtalhos();
    }
    elementos.campoBuscaRapida.value = '';
    elementos.modalBuscaRapida.showModal();
  }

  atualizarResultadosDaBuscaRapida();
  elementos.campoBuscaRapida.focus();
  elementos.campoBuscaRapida.select();
  void carregarBasesLocaisParaABusca();
}

function atualizarResultadosDaBuscaRapida() {
  const busca = estado.buscaRapida;
  busca.resultados = buscarItens(
    busca.itens,
    elementos.campoBuscaRapida.value,
    lerRecentesDaBusca(),
  );
  busca.indiceSelecionado = 0;
  renderizarResultadosDaBuscaRapida();
}

function criarAcoesDoRepositorioNaBusca({ cliente, repositorio }) {
  const acao = (executar) => (evento) => {
    evento.stopPropagation();
    elementos.modalBuscaRapida.close();
    executar().catch((erro) =>
      exibirAviso(erro.message, 'erro', criarLinkDaConfiguracaoDoErro(erro)),
    );
  };

  const acoes = criarElemento('span', 'busca-rapida-acoes');
  acoes.append(
    criarBotaoDeIcone(
      'btn tiny',
      ICONES.pasta,
      'Abrir a pasta',
      acao(() => api.abrirPastaDoRepositorio(cliente.id, repositorio.id)),
    ),
    criarBotaoDeIcone(
      'btn tiny',
      ICONES.terminal,
      'Abrir o terminal',
      acao(() => api.abrirShellDoRepositorio(cliente.id, repositorio.id)),
    ),
    criarBotaoDeIcone(
      'btn tiny',
      ICONES.ide,
      'Abrir a IDE',
      acao(() => api.abrirIdeDoRepositorio(cliente.id, repositorio.id)),
    ),
    criarBotaoDeIcone(
      'btn tiny',
      ICONES.assistente,
      `Abrir o ${nomeDoAssistenteConfigurado()}`,
      acao(() => api.abrirAssistenteDoRepositorio(cliente.id, repositorio.id)),
    ),
  );
  return acoes;
}

function criarLinhaDaBuscaRapida(item, indice, selecionado) {
  const classe = selecionado ? 'busca-rapida-item selecionado' : 'busca-rapida-item';
  const linha = criarElemento('li', classe);
  linha.id = `busca-rapida-item-${indice}`;
  linha.setAttribute('role', 'option');
  linha.setAttribute('aria-selected', String(selecionado));

  const texto = criarElemento('span', 'busca-rapida-texto');
  texto.append(criarElemento('span', 'busca-rapida-titulo', item.titulo));
  if (item.detalhe) {
    texto.append(criarElemento('span', 'busca-rapida-detalhe', item.detalhe));
  }

  linha.append(criarElemento('span', 'busca-rapida-tipo', ROTULOS_DOS_TIPOS[item.tipo]), texto);
  if (item.tipo === 'repositorio' && item.dados.repositorio.caminhoLocal) {
    linha.append(criarAcoesDoRepositorioNaBusca(item.dados));
  }

  linha.addEventListener('click', (evento) =>
    executarItemDaBuscaRapida(item, { abrirCliente: evento.ctrlKey }),
  );
  return linha;
}

function mensagemDaBuscaRapidaSemResultado() {
  return elementos.campoBuscaRapida.value.trim()
    ? 'Nada encontrado.'
    : 'Digite para buscar. O que você abrir por aqui passa a aparecer nesta lista.';
}

function renderizarResultadosDaBuscaRapida() {
  const { resultados, indiceSelecionado } = estado.buscaRapida;
  const lista = elementos.listaBuscaRapida;

  lista.replaceChildren(
    ...resultados.map((item, indice) =>
      criarLinhaDaBuscaRapida(item, indice, indice === indiceSelecionado),
    ),
  );

  if (resultados.length === 0) {
    lista.append(criarElemento('li', 'busca-rapida-vazia', mensagemDaBuscaRapidaSemResultado()));
    elementos.campoBuscaRapida.removeAttribute('aria-activedescendant');
    return;
  }

  const selecionada = lista.children[indiceSelecionado];
  elementos.campoBuscaRapida.setAttribute('aria-activedescendant', selecionada.id);
  selecionada.scrollIntoView({ block: 'nearest' });
}

function moverSelecaoDaBuscaRapida(passo) {
  const busca = estado.buscaRapida;
  const total = busca.resultados.length;
  if (total === 0) {
    return;
  }

  busca.indiceSelecionado = (busca.indiceSelecionado + passo + total) % total;
  renderizarResultadosDaBuscaRapida();
}

function abrirEnderecoDaBusca(endereco) {
  if (!ehEnderecoNavegavel(endereco)) {
    throw new Error(`O endereço não abre no navegador: ${endereco}`);
  }
  // No desktop, quem decide entre a guia do HUB e o navegador padrão é o shell.
  window.open(endereco, '_blank', 'noopener');
}

function abrirClienteDaBusca(idDoCliente, aba) {
  alternarVisualizacao('clientes');
  void selecionarCliente(idDoCliente, aba);
}

function abrirProjetoDaBusca({ cliente, projeto }) {
  estado.projetosComInformacoesVisiveis.add(projeto.id);
  abrirClienteDaBusca(cliente.id, 'projetos');
}

/* Contato sem cliente (ou com a aba do cliente oculta) abre no menu Contatos, já filtrado. */
function abrirContatoDaBusca({ contato, cliente }) {
  if (cliente) {
    abrirClienteDaBusca(cliente.id, 'contatos');
    return;
  }

  estado.filtroDeContatos = { nome: contato.nome, clienteId: '' };
  elementos.campoFiltroNomeContato.value = contato.nome;
  alternarVisualizacao('contatos');
}

/* Sem clone local não há pasta nem IDE: abre o remoto. Sem IDE configurada, a pasta. */
function abrirRepositorioDaBusca({ cliente, repositorio }) {
  if (!repositorio.caminhoLocal) {
    return abrirEnderecoDaBusca(repositorio.url);
  }
  if (estado.ideConfigurada) {
    return api.abrirIdeDoRepositorio(cliente.id, repositorio.id);
  }
  return api.abrirPastaDoRepositorio(cliente.id, repositorio.id);
}

async function abrirAtalhoDaBusca({ atalho }) {
  await api.abrirAtalho(atalho.id);
  exibirAviso(`${atalho.nome} iniciado.`);
}

/* Ação do Enter para cada tipo de item. */
const ACOES_PRINCIPAIS_DA_BUSCA = {
  cliente: ({ cliente }) => abrirClienteDaBusca(cliente.id, null),
  base: ({ base }) => abrirEnderecoDaBusca(enderecoDoAcesso(base)),
  repositorio: abrirRepositorioDaBusca,
  link: ({ link }) => abrirEnderecoDaBusca(link.url),
  linkDeProjeto: ({ link }) => abrirEnderecoDaBusca(link.url),
  projeto: abrirProjetoDaBusca,
  contato: abrirContatoDaBusca,
  atalho: abrirAtalhoDaBusca,
  baseLocal: ({ base }) => abrirEnderecoDaBusca(`http://localhost:${base.porta}/mge`),
};

/** `abrirCliente` (Ctrl+Enter) troca a ação do item por abrir o cliente dele no painel. */
async function executarItemDaBuscaRapida(item, { abrirCliente = false } = {}) {
  elementos.modalBuscaRapida.close();
  gravarUsoNaBusca(item.chave);

  try {
    if (abrirCliente && item.clienteId) {
      abrirClienteDaBusca(item.clienteId, item.abaDoCliente);
      return;
    }
    await ACOES_PRINCIPAIS_DA_BUSCA[item.tipo](item.dados);
  } catch (erro) {
    exibirAviso(erro.message, 'erro', criarLinkDaConfiguracaoDoErro(erro));
  }
}

function tratarTeclaDaBuscaRapida(evento) {
  if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp') {
    evento.preventDefault();
    moverSelecaoDaBuscaRapida(evento.key === 'ArrowDown' ? 1 : -1);
    return;
  }

  if (evento.key !== 'Enter') {
    return;
  }

  evento.preventDefault();
  const busca = estado.buscaRapida;
  const item = busca.resultados[busca.indiceSelecionado];
  if (item) {
    void executarItemDaBuscaRapida(item, { abrirCliente: evento.ctrlKey });
  }
}

function ehAtalhoDaBuscaRapida(evento) {
  return (
    (evento.ctrlKey || evento.metaKey) &&
    !evento.shiftKey &&
    !evento.altKey &&
    evento.key.toLowerCase() === 'k'
  );
}

/*
 * O atalho global, o menu do aplicativo e a bandeja chegam aqui pelo
 * `executeJavaScript` do shell: o painel é página servida pelo backend e não
 * recebe o preload, então não há outro canal até ele.
 */
function exporBuscaRapidaAoShell() {
  window.buscaRapidaDoHub = { abrir: abrirBuscaRapida };
}

function registrarEventosDaBuscaRapida() {
  elementos.botaoBuscaRapida.append(criarIcone(ICONES.lupa));
  elementos.botaoBuscaRapida.addEventListener('click', abrirBuscaRapida);
  elementos.campoBuscaRapida.addEventListener('input', atualizarResultadosDaBuscaRapida);
  elementos.campoBuscaRapida.addEventListener('keydown', tratarTeclaDaBuscaRapida);

  // Clique no fundo escurecido cai no próprio `<dialog>`, fora do conteúdo.
  elementos.modalBuscaRapida.addEventListener('click', (evento) => {
    if (evento.target === elementos.modalBuscaRapida) {
      elementos.modalBuscaRapida.close();
    }
  });

  document.addEventListener('keydown', (evento) => {
    if (ehAtalhoDaBuscaRapida(evento)) {
      evento.preventDefault();
      abrirBuscaRapida();
    }
  });

  exporBuscaRapidaAoShell();
}

/* ----------------------------------- tema --------------------------------- */

function aplicarTema(tema) {
  document.documentElement.dataset.theme = tema;
  localStorage.setItem(CHAVE_DO_TEMA, tema);
  atualizarIconeDoTema();
}

/* O ícone mostra o tema de destino: sol no escuro, lua no claro. */
function atualizarIconeDoTema() {
  const estaNoTemaClaro = document.documentElement.dataset.theme === 'light';
  const rotulo = estaNoTemaClaro ? 'Ativar tema escuro' : 'Ativar tema claro';

  elementos.botaoTema.replaceChildren(
    criarIcone(estaNoTemaClaro ? ICONES.temaEscuro : ICONES.temaClaro),
  );
  elementos.botaoTema.title = rotulo;
  elementos.botaoTema.setAttribute('aria-label', rotulo);
}

function alternarTema() {
  aplicarTema(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');
}

function restaurarTema() {
  const salvo = localStorage.getItem(CHAVE_DO_TEMA);
  if (salvo === 'light' || salvo === 'dark') {
    document.documentElement.dataset.theme = salvo;
  }
}

/* ------------------------------- inicialização ---------------------------- */

async function recarregarClientes() {
  estado.clientes = await api.listar();

  // O HUB SNK abre sem seleção; aqui só se descarta um cliente que deixou de existir.
  const aindaExiste = estado.clientes.some((cliente) => cliente.id === estado.idSelecionado);
  if (!aindaExiste) {
    estado.idSelecionado = null;
  }

  renderizar();
  await carregarSituacoesGit();
}

/**
 * Verificação dos repositórios locais, feita depois do desenho da tela.
 *
 * São vários processos `git` por repositório: se isso entrasse na carga do
 * cadastro, o HUB SNK só apareceria quando o último terminasse. Falha aqui não
 * interrompe nada — o cadastro continua utilizável sem os indicadores.
 */
async function carregarSituacoesGit(
  forcar = false,
  silencioso = false,
  idDoClienteParaConsultarRemoto = undefined,
) {
  try {
    estado.situacoesGit = await api.lerSituacaoGit(forcar, idDoClienteParaConsultarRemoto);
  } catch (erro) {
    // Silencioso: o tique automático não deve encher a tela de avisos a cada minuto sem rede.
    if (!silencioso) {
      exibirAviso(`Não foi possível verificar os repositórios: ${erro.message}`, 'erro');
    }
    return;
  }

  renderizar();
}

/* ------------------------- execução automática ---------------------------- */

let cronometroDeExecucaoAutomatica = null;

/**
 * Cronômetro único de tudo que a tela refaz sozinha, no intervalo configurado:
 * diagnóstico Git dos repositórios, situação de cada base e de cada banco
 * local e situação das bases do cliente selecionado. Cada tique também
 * alimenta o gráfico de uptime — é o polling do front que gera as amostras
 * guardadas no servidor.
 *
 * Só dispara com a aba visível: em segundo plano o navegador atrasa timers de
 * qualquer forma, mas checar evita disparar um lote de processos `git` e de
 * comandos `docker` que ninguém vai ver.
 */
function definirExecucaoAutomatica(intervaloSegundos) {
  estado.intervaloDeExecucaoAutomaticaS = intervaloSegundos;
  if (cronometroDeExecucaoAutomatica !== null) {
    clearInterval(cronometroDeExecucaoAutomatica);
    cronometroDeExecucaoAutomatica = null;
  }

  if (!intervaloSegundos || intervaloSegundos <= 0) {
    return;
  }

  cronometroDeExecucaoAutomatica = setInterval(() => {
    if (document.visibilityState === 'visible') {
      carregarSituacoesGit(false, true);
      carregarSituacoesDasBasesLocais();
      carregarSituacoesDosBancosLocais();
      carregarSituacoesDasBasesDoClienteSelecionado();
    }
  }, intervaloSegundos * MILISSEGUNDOS_POR_SEGUNDO);
}

/**
 * Relê um cliente do servidor e o substitui no estado.
 *
 * Parte do que a tela mostra vem do disco e não do cadastro — a cor do botão do
 * MCP depende do `.sankhya-mcp.env`, que pode ter sido criado ou apagado fora do
 * HUB SNK. Por isso o cliente é relido, e não apenas redesenhado do que já
 * está em memória.
 */
async function recarregarCliente(id) {
  const cliente = await api.buscar(id);
  const posicao = estado.clientes.findIndex((candidato) => candidato.id === id);

  if (posicao === -1) {
    estado.clientes.push(cliente);
    return;
  }

  estado.clientes[posicao] = cliente;
}

/** Geral vazia (sem anotações nem links gerais) não tem o que mostrar: abre em Bases. */
function abaInicialDoCliente(cliente) {
  const geralVazia = !cliente?.anotacoes?.trim() && !cliente?.links?.length;
  return geralVazia ? 'bases' : 'geral';
}

/**
 * Seleciona e relê o cliente.
 *
 * A tela é desenhada duas vezes de propósito: a primeira responde ao clique na
 * hora, com o que já está em memória; a segunda entra quando a releitura chega.
 * Se o usuário trocar de cliente nesse meio-tempo, o resultado atrasado é
 * descartado para não redesenhar por cima da nova seleção.
 */
async function selecionarCliente(id, abaInicial = null) {
  if (abaInicial) {
    estado.abaDetalheAtiva = abaInicial;
  } else if (estado.idSelecionado !== id) {
    estado.abaDetalheAtiva = abaInicialDoCliente(
      estado.clientes.find((cliente) => cliente.id === id),
    );
  }
  estado.idSelecionado = id;
  renderizar();

  try {
    await recarregarCliente(id);
  } catch (erro) {
    exibirAviso(`Não foi possível carregar o cliente: ${erro.message}`, 'erro');
    return;
  }

  if (estado.idSelecionado === id) {
    renderizar();
    carregarSituacoesDasBasesDoClienteSelecionado();
  }
}

/**
 * Botão de recarregar: mesma releitura, com retorno visível de que rodou.
 *
 * A situação Git é refeita ignorando o cache do servidor — é justamente aqui
 * que o usuário pede o dado do momento, depois de commitar ou dar push.
 */
async function recarregarDetalhe(id) {
  try {
    await recarregarCliente(id);
    await descartarCachesDaSituacao();
  } catch (erro) {
    exibirAviso(`Não foi possível recarregar o cliente: ${erro.message}`, 'erro');
    return;
  }

  // Recarregar de propósito é o único redesenho que deve consultar Agenda e OS de novo.
  descartarSecoesConsultadasDoDetalhe();
  renderizar();
  carregarSituacoesDasBasesDoClienteSelecionado();
  await carregarSituacoesGit(true, false, id);
  exibirAviso('Informações recarregadas.');
}

/* ------------------------------ Git AutoSync ------------------------------ */

/*
 * A tela nunca escreve o `config.json` do autosync: toda mudança é um pedido ao
 * backend, que chama o CLI. Depois de qualquer ação as duas telas (a aba do menu e a
 * aba do cliente aberto) são relidas, porque o autosync pode ter mudado mais do que a
 * linha clicada — um `sync` grava o status de todos.
 */

const AGENTES_DO_AUTOSYNC = [
  { valor: 'auto', rotulo: 'Automático (o primeiro instalado)' },
  { valor: 'claude', rotulo: 'Claude' },
  { valor: 'codex', rotulo: 'Codex' },
  { valor: 'opencode', rotulo: 'OpenCode' },
];

const TEXTO_DA_CONFIRMACAO_DA_IA =
  'O diff das alterações será enviado ao agente escolhido (Claude, Codex ou OpenCode) para escrever a mensagem do commit.';

/* Selo da situação de um repositório de cliente, na seção AutoSync do cliente. */
const SITUACOES_DO_CLIENTE_NO_AUTOSYNC = {
  fora: { severidade: 'desconhecido', rotulo: 'Fora do Git AutoSync' },
  ativo: {
    severidade: 'ok',
    rotulo: 'No Git AutoSync',
    rotuloPelaRaiz: (pasta) => `No Git AutoSync pela pasta ${pasta}`,
  },
  excluido: {
    severidade: 'atencao',
    rotulo: 'Excluído da pasta-raiz',
    rotuloPelaRaiz: (pasta) => `Excluído da pasta ${pasta}`,
  },
  desligado: {
    severidade: 'atencao',
    rotulo: 'Desligado no Git AutoSync',
    rotuloPelaRaiz: (pasta) => `Pasta ${pasta} desligada no Git AutoSync`,
  },
  'pasta-ausente': { severidade: 'erro', rotulo: 'A pasta não existe' },
  'nao-e-repositorio': { severidade: 'erro', rotulo: 'A pasta não é um repositório Git' },
};

/* Até onde a saída do CLI cabe num aviso; o texto inteiro fica na linha, se for erro. */
const TAMANHO_MAXIMO_DO_RESUMO_DA_SAIDA = 220;
const LINHAS_DO_LOG_DO_AUTOSYNC = 200;

/** Mesma chave do backend: barras unificadas, sem barra final, minúsculas. */
function chaveDoCaminhoNoAutosync(caminho) {
  return caminho.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

/** Última linha com texto da saída do CLI: é onde ele diz o resultado (`[OK] ...: ...`). */
function resumirSaidaDoAutosync(saida) {
  const linhas = (saida ?? '')
    .split(/\r?\n/)
    .map((linha) => linha.trim())
    .filter(Boolean);
  const ultima = linhas.at(-1) ?? 'Concluído.';
  return ultima.length > TAMANHO_MAXIMO_DO_RESUMO_DA_SAIDA
    ? `${ultima.slice(0, TAMANHO_MAXIMO_DO_RESUMO_DA_SAIDA)}…`
    : ultima;
}

/** Carrega a visão e os repositórios dos clientes. Falha fica no estado, e a tela a mostra. */
async function carregarAutosync() {
  try {
    const [visao, clientes] = await Promise.all([
      api.visaoDoAutosync(),
      api.repositoriosDosClientesNoAutosync(),
    ]);
    estado.autosync.visao = visao;
    estado.autosync.clientes = clientes;
    estado.autosync.erroDeCarga = null;
    estado.autosync.atualizadoEm = new Date();
  } catch (erro) {
    estado.autosync.erroDeCarga = erro.message;
  }
}

/** Redesenha o que estiver montado, sem consultar o servidor de novo. */
function redesenharAutosync() {
  if (estado.visualizacao === 'autosync') {
    renderizarAutosync();
  }
  estado.autosync.redesenharDoCliente?.();
}

async function recarregarAutosync() {
  await carregarAutosync();
  redesenharAutosync();
}

/**
 * Roda uma ação num repositório. A linha fica bloqueada e diz o que está em andamento
 * (um `sync` pode levar minutos); o erro do CLI fica ao pé da linha, com o texto
 * original, até a próxima ação dar certo.
 */
async function executarNoRepositorioDoAutosync(caminho, rotulo, acao) {
  const chave = chaveDoCaminhoNoAutosync(caminho);
  if (estado.autosync.emAndamento.has(chave)) {
    return;
  }

  estado.autosync.emAndamento.set(chave, rotulo);
  redesenharAutosync();

  try {
    const resposta = await acao();
    estado.autosync.errosPorCaminho.delete(chave);
    exibirAviso(resposta?.saida ? resumirSaidaDoAutosync(resposta.saida) : `${rotulo}: concluído.`);
  } catch (erro) {
    estado.autosync.errosPorCaminho.set(chave, {
      mensagem: erro.message,
      sugestoes: erro.sugestoes ?? [],
    });
    exibirAviso(`${rotulo} falhou em ${nomeDaPasta(caminho)}.`, 'erro');
  } finally {
    estado.autosync.emAndamento.delete(chave);
    await recarregarAutosync();
  }
}

/** Ação que vale para o autosync inteiro: horários, bandeja, IA, rodar agora. */
async function executarNoAutosync(botao, rotulo, acao) {
  // O seletor de agente também passa por aqui, e trocar o texto dele apagaria as opções.
  const trocarTexto = botao.tagName === 'BUTTON' && !botao.classList.contains('botao-icone');
  const textoOriginal = botao.textContent;
  botao.disabled = true;
  if (trocarTexto) {
    botao.textContent = `${rotulo}…`;
  }

  try {
    const resposta = await acao();
    estado.autosync.erroGeral = null;
    estado.autosync.horariosEmEdicao = null;
    exibirAviso(resposta?.saida ? resumirSaidaDoAutosync(resposta.saida) : `${rotulo}: concluído.`);
  } catch (erro) {
    estado.autosync.erroGeral = erro.message;
    exibirAviso(`${rotulo} falhou.`, 'erro');
  } finally {
    botao.disabled = false;
    if (trocarTexto) {
      botao.textContent = textoOriginal;
    }
    await recarregarAutosync();
  }
}

function abrirConfirmacaoDoAutosync({ titulo, texto, rotulo, perigo = false, aoConfirmar }) {
  elementos.tituloConfirmacaoAutosync.textContent = titulo;
  elementos.textoConfirmacaoAutosync.textContent = texto;
  elementos.botaoConfirmarConfirmacaoAutosync.textContent = rotulo;
  elementos.botaoConfirmarConfirmacaoAutosync.className = perigo ? 'btn danger' : 'btn primario';
  estado.autosync.confirmacaoPendente = aoConfirmar;
  elementos.modalConfirmacaoAutosync.showModal();
}

function confirmarNoAutosync() {
  const aoConfirmar = estado.autosync.confirmacaoPendente;
  estado.autosync.confirmacaoPendente = null;
  elementos.modalConfirmacaoAutosync.close();
  aoConfirmar?.();
}

/* ---- linha de repositório, comum à aba do menu e à aba do cliente ---- */

function severidadeDoEstadoNoAutosync(estadoDoRepositorio) {
  if (!estadoDoRepositorio) {
    return 'desconhecido';
  }
  if (estadoDoRepositorio.state === 'pending_push') {
    return 'atencao';
  }
  if (estadoDoRepositorio.success === false || estadoDoRepositorio.state === 'failed') {
    return 'erro';
  }
  return 'ok';
}

/**
 * Último resultado do repositório, com o texto do autosync sem reescrever: é ali que
 * aparece o motivo de um commit recusado (arquivo sensível, branch fora da política).
 */
function criarSeloDoUltimoResultado(estadoDoRepositorio) {
  const severidade = severidadeDoEstadoNoAutosync(estadoDoRepositorio);
  const selo = criarElemento('div', `selo-situacao ${severidade}`);
  selo.append(criarPontoDeSituacao(severidade));

  if (!estadoDoRepositorio) {
    selo.append(criarElemento('span', 'situacao-resumo', 'Ainda não rodou no Git AutoSync'));
    return selo;
  }

  const quando = estadoDoRepositorio.lastRun ? `${estadoDoRepositorio.lastRun} · ` : '';
  selo.append(
    criarElemento('span', 'situacao-resumo', `${quando}${estadoDoRepositorio.message ?? ''}`),
  );
  selo.title = estadoDoRepositorio.lastPush
    ? `Último push: ${estadoDoRepositorio.lastPush}`
    : 'Nenhum push registrado';
  return selo;
}

function criarSeloDoAutosync(severidade, texto) {
  const selo = criarElemento('div', `selo-situacao ${severidade}`);
  selo.append(criarPontoDeSituacao(severidade), criarElemento('span', 'situacao-resumo', texto));
  return selo;
}

/**
 * Os quatro botões do dia a dia. Commit e Sincronizar abrem o modal da mensagem;
 * Push vai direto, porque não há nada a escrever; Merge Request abre o modal do MR.
 */
function criarBotoesDoRepositorioNoAutosync(caminho, habilitados) {
  const botoes = [
    criarBotao('btn tiny', 'Commit', () => abrirModalDoCommitDoAutosync(caminho, 'commit')),
    criarBotao('btn tiny', 'Push', () =>
      executarNoRepositorioDoAutosync(caminho, 'Push', () => api.pushNoAutosync(caminho)),
    ),
    criarBotao('btn tiny primario', 'Sincronizar', () =>
      abrirModalDoCommitDoAutosync(caminho, 'sincronizar'),
    ),
    criarBotao('btn tiny', 'Merge Request', () => abrirModalDoMrDoAutosync(caminho)),
  ];
  botoes[0].title = 'Commit sem push';
  botoes[1].title = 'Push do que já foi commitado';
  botoes[2].title = 'Commit e push';
  botoes[3].title = 'Criar Merge Request no GitLab';
  for (const botao of botoes) {
    botao.disabled = !habilitados;
  }
  return botoes;
}

/**
 * Uma linha de repositório no Git AutoSync.
 *
 * `selos` descrevem onde o repositório está no autosync; `extras` são as ações da
 * segunda linha (histórico, política, ativar/tirar), que variam por aba.
 */
function criarLinhaDoAutosync({
  caminho,
  titulo,
  detalhe,
  selos,
  estadoDoRepositorio,
  acoesHabilitadas,
  extras,
}) {
  const chave = chaveDoCaminhoNoAutosync(caminho);
  const emAndamento = estado.autosync.emAndamento.get(chave);
  const erro = estado.autosync.errosPorCaminho.get(chave);

  const informacoes = criarElemento('div', 'recurso-info');
  informacoes.append(
    criarElemento('p', 'recurso-nome', titulo),
    criarElemento('p', 'recurso-caminho', caminho),
  );
  if (detalhe) {
    informacoes.append(criarElemento('span', 'recurso-url secundaria', detalhe));
  }

  const linhaDeSelos = criarElemento('div', 'selos-do-autosync');
  linhaDeSelos.append(...selos, criarSeloDoUltimoResultado(estadoDoRepositorio));
  informacoes.append(linhaDeSelos);

  if (emAndamento) {
    const andamento = criarElemento('p', 'andamento-do-autosync', `${emAndamento} em andamento…`);
    andamento.setAttribute('role', 'status');
    informacoes.append(andamento);
  }
  if (erro) {
    informacoes.append(criarBlocoDeCorrecaoDoAutosync(caminho, erro));
  }

  const acoes = criarElemento('div', 'recurso-acoes');
  const principais = criarElemento('div', 'recurso-acoes-linha');
  principais.append(
    ...criarBotoesDoRepositorioNoAutosync(caminho, acoesHabilitadas && !emAndamento),
  );
  acoes.append(principais);

  if (extras.length > 0) {
    const secundarias = criarElemento('div', 'recurso-acoes-linha recurso-acoes-extras');
    for (const botao of extras) {
      botao.disabled = botao.disabled || Boolean(emAndamento);
    }
    secundarias.append(...extras);
    acoes.append(secundarias);
  }

  const linha = criarElemento('div', 'linha-recurso');
  linha.append(informacoes, acoes);
  return linha;
}

/** Política gravada do repositório, para abrir o modal a partir da sugestão. */
function politicaDoRepositorioNoAutosync(caminho) {
  const chave = chaveDoCaminhoNoAutosync(caminho);
  return (
    estado.autosync.visao?.repositorios.find(
      (repositorio) => chaveDoCaminhoNoAutosync(repositorio.caminho) === chave,
    )?.politica ?? null
  );
}

async function abrirTerminalDoAutosync(caminho, botao) {
  botao.disabled = true;
  try {
    await api.abrirTerminalNoAutosync(caminho);
  } catch (erro) {
    exibirAviso(erro.message, 'erro');
  } finally {
    botao.disabled = false;
  }
}

function criarComandoDeCorrecao(comando) {
  const linha = criarElemento('div', 'comando-de-correcao');
  linha.append(
    criarElemento('code', null, comando),
    criarBotaoDeIcone('btn tiny ghost', ICONES.copiar, 'Copiar comando', () =>
      copiarParaAreaDeTransferencia(comando, 'Comando copiado. Cole no terminal.'),
    ),
  );
  return linha;
}

/**
 * O que fazer depois de uma falha: a explicação, os comandos para copiar e o terminal
 * já na pasta. Nada é executado pela tela — `pull --rebase` reescreve commits locais e
 * pode parar em conflito, e quem decide é a pessoa, vendo o terminal. A saída do CLI
 * continua inteira, recolhida, para quando a sugestão não bastar.
 */
function criarBlocoDeCorrecaoDoAutosync(caminho, { mensagem, sugestoes }) {
  const bloco = criarElemento('div', 'correcao-do-autosync');
  bloco.append(criarElemento('p', 'correcao-titulo', 'Como resolver'));

  const acoesExtras = [];
  if (sugestoes.length === 0) {
    bloco.append(
      criarElemento(
        'p',
        'texto-auxiliar',
        'O HUB SNK não reconhece este erro. Veja a saída completa abaixo e resolva pelo terminal.',
      ),
    );
  }
  for (const sugestao of sugestoes) {
    const item = criarElemento('div', 'sugestao-de-correcao');
    const explicacao = criarElemento('p', 'sugestao-de-correcao-texto');
    explicacao.append(
      criarPontoDeSituacao('atencao'),
      criarElemento('span', null, sugestao.explicacao),
    );
    item.append(explicacao, ...sugestao.comandos.map(criarComandoDeCorrecao));
    bloco.append(item);

    if (sugestao.acao === 'configurar-gitlab') {
      acoesExtras.push(
        criarBotao('btn tiny', 'Configurar o GitLab', () => abrirConfiguracaoPendente('gitlab')),
      );
    }
    if (sugestao.acao === 'politica') {
      acoesExtras.push(
        criarBotao('btn tiny', 'Política do repositório', () =>
          abrirModalDaPoliticaDoAutosync(caminho, politicaDoRepositorioNoAutosync(caminho)),
        ),
      );
    }
  }

  const botaoTerminal = criarBotao('btn tiny botao-com-icone', undefined, () =>
    abrirTerminalDoAutosync(caminho, botaoTerminal),
  );
  botaoTerminal.append(
    criarIcone(ICONES.terminal),
    criarElemento('span', null, 'Abrir terminal na pasta'),
  );
  botaoTerminal.title = `Abrir o terminal em ${caminho}`;

  const botaoDispensar = criarBotao('btn tiny ghost', 'Dispensar', () => {
    estado.autosync.errosPorCaminho.delete(chaveDoCaminhoNoAutosync(caminho));
    redesenharAutosync();
  });

  const acoes = criarElemento('div', 'correcao-acoes');
  acoes.append(botaoTerminal, ...acoesExtras, botaoDispensar);
  bloco.append(acoes);

  const saida = criarElemento('details', 'saida-do-autosync');
  saida.append(
    criarElemento('summary', null, 'Saída completa do Git AutoSync'),
    criarElemento('pre', 'erro-do-autosync', mensagem),
  );
  bloco.append(saida);
  return bloco;
}

function criarBotaoDeHistoricoDoAutosync(caminho) {
  return criarBotaoDeIcone('btn tiny', ICONES.log, 'Histórico de commits', () =>
    abrirHistoricoDoAutosync(caminho),
  );
}

function criarBotaoDePoliticaDoAutosync(caminho, politica) {
  return criarBotaoDeIcone('btn tiny', ICONES.engrenagem, 'Política do repositório', () =>
    abrirModalDaPoliticaDoAutosync(caminho, politica),
  );
}

/* Adicionar resolve sozinho o caso: `add`, `include` ou tirar e pôr de novo o alvo desligado. */
function adicionarAoAutosync(caminho, tipo = 'repo') {
  return executarNoRepositorioDoAutosync(caminho, 'Adicionar ao Git AutoSync', () =>
    api.adicionarAoAutosync(caminho, tipo),
  );
}

/* Tirar também: alvo próprio sai com `remove`, repositório de pasta-raiz sai com `exclude`. */
function tirarDoAutosync(caminho) {
  return executarNoRepositorioDoAutosync(caminho, 'Tirar do Git AutoSync', () =>
    api.tirarDoAutosync(caminho),
  );
}

/* ---------------------------- aba do menu ---------------------------------- */

function criarAvisoDeAutosyncNaoInstalado() {
  const aviso = criarElemento('div', 'aviso-shell aviso-do-autosync');
  aviso.append(
    criarElemento(
      'p',
      null,
      'O Git AutoSync não está instalado nesta máquina. Instale pela aba Git AutoSync do menu principal.',
    ),
  );
  return aviso;
}

function severidadeDaTarefaDoAgendador(tarefa) {
  if (tarefa.estado === 'Disabled') {
    return 'atencao';
  }
  return tarefa.ultimoResultado && tarefa.ultimoResultado !== 0 ? 'atencao' : 'ok';
}

function descreverTarefaDoAgendador(tarefa) {
  const partes = [tarefa.nome, tarefa.estado === 'Disabled' ? 'desativada' : tarefa.estado];
  if (tarefa.proximaExecucao) {
    partes.push(`próxima ${tarefa.proximaExecucao}`);
  }
  if (tarefa.ultimoResultado) {
    partes.push(`último resultado ${tarefa.ultimoResultado}`);
  }
  return partes.join(' · ');
}

function criarCabecalhoDaSecaoDoAutosync(titulo, ...botoes) {
  const cabecalho = criarElemento('div', 'secao-cabecalho');
  cabecalho.append(criarElemento('h3', null, titulo));
  if (botoes.length > 0) {
    const acoes = criarElemento('div', 'acoes-da-secao-do-autosync');
    acoes.append(...botoes);
    cabecalho.append(acoes);
  }
  return cabecalho;
}

function criarSecaoDeEstadoDoAutosync(visao) {
  const secao = criarElemento('div', 'secao-recursos');
  secao.append(criarCabecalhoDaSecaoDoAutosync('Estado'));

  const linha = criarElemento('div', 'linha-recurso');
  const informacoes = criarElemento('div', 'recurso-info');
  informacoes.append(
    criarElemento('p', 'recurso-nome', `Git AutoSync ${visao.versao ?? ''}`.trim()),
    criarElemento(
      'span',
      'recurso-url secundaria',
      `Última rodada geral: ${visao.ultimaExecucao ?? 'nunca'}`,
    ),
  );

  const selos = criarElemento('div', 'selos-do-autosync');
  if (visao.horarios.length > 0 && visao.tarefas.length === 0) {
    selos.append(criarSeloDoAutosync('erro', 'Horário configurado, tarefa não instalada'));
  } else if (visao.tarefas.length === 0) {
    selos.append(criarSeloDoAutosync('neutro', 'Sem tarefa no Agendador'));
  }
  for (const tarefa of visao.tarefas) {
    selos.append(
      criarSeloDoAutosync(
        severidadeDaTarefaDoAgendador(tarefa),
        descreverTarefaDoAgendador(tarefa),
      ),
    );
  }
  informacoes.append(selos);

  if (estado.autosync.erroGeral) {
    informacoes.append(criarElemento('pre', 'erro-do-autosync', estado.autosync.erroGeral));
  }

  const acoes = criarElemento('div', 'recurso-acoes');
  const linhaDeAcoes = criarElemento('div', 'recurso-acoes-linha');
  if (visao.horarios.length > 0 && visao.tarefas.length === 0) {
    const botaoCriar = criarBotao('btn tiny primario', 'Criar tarefa', () =>
      executarNoAutosync(botaoCriar, 'Criar tarefa', () => api.instalarTarefaDoAutosync()),
    );
    linhaDeAcoes.append(botaoCriar);
  }
  const botaoBandeja = criarBotao(
    'btn tiny',
    visao.bandeja ? 'Desligar bandeja' : 'Ligar bandeja',
    () => {
      if (visao.bandeja) {
        executarNoAutosync(botaoBandeja, 'Desligar bandeja', () =>
          api.definirBandejaDoAutosync(false),
        );
        return;
      }
      abrirConfirmacaoDoAutosync({
        titulo: 'Ligar a bandeja',
        texto:
          'O ícone do Git AutoSync passa a abrir junto com o login. Se já houver um ícone aberto, o Git AutoSync abre outro: feche o antigo.',
        rotulo: 'Ligar',
        aoConfirmar: () =>
          executarNoAutosync(botaoBandeja, 'Ligar bandeja', () =>
            api.definirBandejaDoAutosync(true),
          ),
      });
    },
  );
  botaoBandeja.title = visao.bandeja
    ? 'A bandeja abre junto com o login'
    : 'A bandeja não abre no login';
  linhaDeAcoes.append(botaoBandeja);
  acoes.append(linhaDeAcoes);

  linha.append(informacoes, acoes);
  secao.append(linha);
  return secao;
}

function horariosDoAutosyncEmExibicao(visao) {
  return estado.autosync.horariosEmEdicao ?? visao.horarios;
}

function criarSecaoDeAgendamentoDoAutosync(visao) {
  const horarios = horariosDoAutosyncEmExibicao(visao);
  const alterados =
    estado.autosync.horariosEmEdicao !== null &&
    [...horarios].sort().join(',') !== [...visao.horarios].sort().join(',');

  const botaoRodar = criarBotao('btn tiny primario', 'Rodar agora', () =>
    abrirConfirmacaoDoAutosync({
      titulo: 'Rodar agora',
      texto:
        'Commit e push em todos os repositórios ativos do Git AutoSync, com a mensagem que ele escrever. Pode levar alguns minutos.',
      rotulo: 'Rodar agora',
      aoConfirmar: () =>
        executarNoAutosync(botaoRodar, 'Rodando', () => api.sincronizarNoAutosync()),
    }),
  );

  const temTarefa = visao.tarefas.length > 0;
  const botaoAgendamento = criarBotao(
    'btn tiny',
    temTarefa ? 'Desativar agendamento' : 'Ativar agendamento',
    () => {
      if (!temTarefa) {
        executarNoAutosync(botaoAgendamento, 'Ativar agendamento', () =>
          api.instalarTarefaDoAutosync(),
        );
        return;
      }
      abrirConfirmacaoDoAutosync({
        titulo: 'Desativar o agendamento',
        texto:
          'A tarefa sai do Agendador e a bandeja deixa de abrir no login. Os horários e os repositórios continuam gravados.',
        rotulo: 'Desativar',
        perigo: true,
        aoConfirmar: () =>
          executarNoAutosync(botaoAgendamento, 'Desativar agendamento', () =>
            api.desinstalarTarefaDoAutosync(),
          ),
      });
    },
  );
  botaoAgendamento.disabled = !temTarefa && visao.horarios.length === 0;

  const secao = criarElemento('div', 'secao-recursos');
  secao.append(criarCabecalhoDaSecaoDoAutosync('Quando roda', botaoAgendamento, botaoRodar));

  const chips = criarElemento('div', 'horarios-do-autosync');
  for (const horario of horarios) {
    const chip = criarElemento('span', 'chip-do-autosync');
    chip.append(
      criarElemento('span', null, horario),
      criarBotao('btn tiny ghost', '✕', () => {
        estado.autosync.horariosEmEdicao = horarios.filter((outro) => outro !== horario);
        renderizarAutosync();
      }),
    );
    chip.lastChild.setAttribute('aria-label', `Tirar o horário ${horario}`);
    chips.append(chip);
  }
  if (horarios.length === 0) {
    chips.append(criarElemento('span', 'texto-auxiliar', 'Nenhum horário.'));
  }

  const campo = criarElemento('input', 'campo-horario-do-autosync');
  campo.type = 'time';
  campo.setAttribute('aria-label', 'Novo horário');
  const botaoIncluir = criarBotao('btn tiny', 'Incluir', () => {
    const valor = campo.value;
    if (!valor || horarios.includes(valor)) {
      return;
    }
    estado.autosync.horariosEmEdicao = [...horarios, valor].sort();
    renderizarAutosync();
  });

  const botaoSalvar = criarBotao('btn tiny primario', 'Salvar horários', () =>
    executarNoAutosync(botaoSalvar, 'Salvar horários', () =>
      api.definirHorariosDoAutosync(horarios),
    ),
  );
  botaoSalvar.disabled = !alterados || horarios.length === 0;

  const edicao = criarElemento('div', 'edicao-de-horarios-do-autosync');
  edicao.append(chips, campo, botaoIncluir, botaoSalvar);
  secao.append(
    edicao,
    criarElemento(
      'p',
      'texto-auxiliar',
      'Os horários valem para todo dia. Salvar reinstala a tarefa do Agendador junto. Para parar a rodada automática, desative o agendamento.',
    ),
  );
  return secao;
}

function criarSecaoDaMensagemDoAutosync(visao) {
  const secao = criarElemento('div', 'secao-recursos');
  secao.append(criarCabecalhoDaSecaoDoAutosync('Mensagem do commit'));

  const caixa = criarElemento('input');
  caixa.type = 'checkbox';
  caixa.checked = visao.ia.ligada;
  const rotuloDaCaixa = criarElemento('label', 'campo-checkbox');
  rotuloDaCaixa.append(caixa, ' Escrever a mensagem com IA');

  const agente = criarElemento('select', 'busca seletor-do-autosync');
  agente.setAttribute('aria-label', 'Agente de IA');
  agente.append(...AGENTES_DO_AUTOSYNC.map(({ valor, rotulo }) => criarOpcao(valor, rotulo)));
  agente.value = visao.ia.agente;
  agente.disabled = !visao.ia.ligada;

  const salvar = (ligada) =>
    executarNoAutosync(agente, 'Mensagem do commit', () =>
      api.definirIaDoAutosync(ligada, agente.value),
    );

  caixa.addEventListener('change', () => {
    if (!caixa.checked) {
      salvar(false);
      return;
    }
    // Ligar não é decisão do sistema: volta desmarcada até a pessoa confirmar.
    caixa.checked = false;
    abrirConfirmacaoDoAutosync({
      titulo: 'Escrever a mensagem com IA',
      texto: TEXTO_DA_CONFIRMACAO_DA_IA,
      rotulo: 'Ligar',
      aoConfirmar: () => salvar(true),
    });
  });
  agente.addEventListener('change', () => salvar(true));

  const linha = criarElemento('div', 'edicao-de-horarios-do-autosync');
  linha.append(rotuloDaCaixa, agente);
  secao.append(
    linha,
    criarElemento(
      'p',
      'texto-auxiliar',
      visao.ia.ligada
        ? 'O diff de cada commit vai para o agente escolhido. Se o agente falhar, o commit sai com a mensagem fixa.'
        : 'Desligada, o commit sai com a mensagem fixa "chore: auto-commit AAAA-MM-DD HH:MM" e nada sai da máquina.',
    ),
  );
  if (visao.agenteDaTarefa) {
    secao.append(
      criarElemento(
        'p',
        'texto-auxiliar',
        `A rodada agendada usa o agente ${visao.agenteDaTarefa}, fixado pelo próprio Git AutoSync.`,
      ),
    );
  }
  return secao;
}

function descreverOrigemNoAutosync(repositorio) {
  if (repositorio.alvoProprio) {
    return repositorio.ativo
      ? criarSeloDoAutosync('ok', 'Ativo')
      : criarSeloDoAutosync('atencao', 'Desligado');
  }
  if (repositorio.alvo) {
    return repositorio.ativo
      ? criarSeloDoAutosync('ok', `Ativo pela pasta ${nomeDaPasta(repositorio.alvo)}`)
      : criarSeloDoAutosync('atencao', `Excluído da pasta ${nomeDaPasta(repositorio.alvo)}`);
  }
  return criarSeloDoAutosync('neutro', 'Fora do Git AutoSync');
}

function criarLinhaDoAutosyncGeral(repositorio) {
  const botaoAtivo = repositorio.ativo
    ? criarBotao('btn tiny danger', 'Desativar', () => tirarDoAutosync(repositorio.caminho))
    : criarBotao('btn tiny', 'Ativar', () => adicionarAoAutosync(repositorio.caminho));
  botaoAtivo.title = repositorio.ativo
    ? 'Tirar da rodada automática (o histórico fica)'
    : 'Pôr de volta na rodada automática';

  return criarLinhaDoAutosync({
    caminho: repositorio.caminho,
    titulo: nomeDaPasta(repositorio.caminho),
    detalhe: repositorio.clienteNome ? `Cliente ${repositorio.clienteNome}` : null,
    selos: [descreverOrigemNoAutosync(repositorio)],
    estadoDoRepositorio: repositorio.estado,
    acoesHabilitadas: true,
    extras: [
      criarBotaoDeHistoricoDoAutosync(repositorio.caminho),
      criarBotaoDePoliticaDoAutosync(repositorio.caminho, repositorio.politica),
      botaoAtivo,
    ],
  });
}

function criarLinhaDePastaRaizDoAutosync(alvo, repositorios) {
  const chave = chaveDoCaminhoNoAutosync(alvo.path);
  const cobertos = repositorios.filter(
    (repositorio) => chaveDoCaminhoNoAutosync(repositorio.alvo) === chave,
  );
  const ativos = cobertos.filter((repositorio) => repositorio.ativo).length;

  const informacoes = criarElemento('div', 'recurso-info');
  informacoes.append(
    criarElemento('p', 'recurso-nome', `Pasta-raiz ${nomeDaPasta(alvo.path)}`),
    criarElemento('p', 'recurso-caminho', alvo.path),
    criarElemento(
      'span',
      'recurso-url secundaria',
      `${cobertos.length} repositório(s), ${ativos} ativo(s). Repositório novo nesta pasta entra sozinho.`,
    ),
  );

  const botaoTirar = criarBotao('btn tiny danger', 'Tirar a pasta', () =>
    abrirConfirmacaoDoAutosync({
      titulo: 'Tirar a pasta-raiz',
      texto: `Todos os ${cobertos.length} repositório(s) de ${alvo.path} saem da rodada automática. Os repositórios e o histórico ficam.`,
      rotulo: 'Tirar a pasta',
      perigo: true,
      aoConfirmar: () => tirarDoAutosync(alvo.path),
    }),
  );

  const acoes = criarElemento('div', 'recurso-acoes');
  const linhaDeAcoes = criarElemento('div', 'recurso-acoes-linha');
  linhaDeAcoes.append(botaoTirar);
  acoes.append(linhaDeAcoes);

  const linha = criarElemento('div', 'linha-recurso');
  linha.append(informacoes, acoes);
  return linha;
}

function criarSugestoesDeRaizDoAutosync() {
  const sugestoes = estado.autosync.clientes?.sugestoesDeRaiz ?? [];
  return sugestoes.map((sugestao) => {
    const aviso = criarElemento('div', 'sugestao-do-autosync');
    aviso.append(
      criarElemento(
        'p',
        null,
        `${sugestao.quantidade} repositórios de clientes estão em ${sugestao.pasta}. Cadastrar a pasta cobre todos e os futuros — inclusive os que você não quiser sincronizar, que dá para excluir depois.`,
      ),
      criarBotao('btn tiny', 'Cadastrar a pasta', () =>
        adicionarAoAutosync(sugestao.pasta, 'root'),
      ),
    );
    return aviso;
  });
}

async function adicionarTodosOsRepositoriosDosClientes(botao) {
  botao.disabled = true;
  botao.textContent = 'Adicionando…';

  try {
    const resultado = await api.adicionarRepositoriosDosClientesNoAutosync();
    for (const { caminho, erro } of resultado.falhas) {
      estado.autosync.errosPorCaminho.set(chaveDoCaminhoNoAutosync(caminho), {
        mensagem: erro,
        sugestoes: [],
      });
    }
    const partes = [
      `${resultado.adicionados.length} adicionado(s)`,
      `${resultado.jaEstavam.length} já estava(m)`,
      `${resultado.ignorados.length} ignorado(s)`,
      `${resultado.falhas.length} com falha`,
    ];
    exibirAviso(
      `${partes.join(', ')}. Revise a política de cada repositório: o Git AutoSync commita tudo o que não está no .gitignore.`,
      resultado.falhas.length > 0 ? 'erro' : 'sucesso',
    );
  } catch (erro) {
    estado.autosync.erroGeral = erro.message;
    exibirAviso('Não foi possível adicionar os repositórios dos clientes.', 'erro');
  } finally {
    await recarregarAutosync();
  }
}

function criarSecaoDeRepositoriosDoAutosync(visao) {
  const foraDoAutosync = (estado.autosync.clientes?.repositorios ?? []).filter(
    (repositorio) => repositorio.situacao === 'fora',
  ).length;

  const botaoLote = criarBotao(
    'btn tiny',
    `Adicionar todos os repositórios dos clientes (${foraDoAutosync})`,
    () => adicionarTodosOsRepositoriosDosClientes(botaoLote),
  );
  botaoLote.disabled = foraDoAutosync === 0;
  botaoLote.title =
    foraDoAutosync === 0
      ? 'Todo repositório de cliente com pasta local já está no Git AutoSync'
      : 'Adiciona, um a um, os repositórios de clientes com pasta local que estão fora';

  const secao = criarElemento('div', 'secao-recursos');
  secao.append(criarCabecalhoDaSecaoDoAutosync('Repositórios', botaoLote));
  secao.append(...criarSugestoesDeRaizDoAutosync());

  const raizes = visao.alvos.filter((alvo) => alvo.type === 'root');
  const linhas = [
    ...raizes.map((alvo) => criarLinhaDePastaRaizDoAutosync(alvo, visao.repositorios)),
    ...visao.repositorios.map(criarLinhaDoAutosyncGeral),
  ];

  if (linhas.length === 0) {
    secao.append(
      criarElemento(
        'p',
        'secao-vazia',
        'Nenhum repositório no Git AutoSync. Adicione pela aba Diretórios de cada cliente ou com o botão acima.',
      ),
    );
    return secao;
  }

  const lista = criarElemento('div', 'lista-recursos');
  lista.append(...linhas);
  secao.append(lista);
  return secao;
}

async function carregarLogDoAutosync(destino) {
  destino.textContent = 'Carregando…';
  try {
    const { linhas } = await api.logDoAutosync(LINHAS_DO_LOG_DO_AUTOSYNC);
    destino.textContent = linhas.length > 0 ? linhas.join('\n') : 'O log está vazio.';
    destino.scrollTop = destino.scrollHeight;
  } catch (erro) {
    destino.textContent = erro.message;
  }
}

function criarSecaoDoLogDoAutosync() {
  const grupo = criarElemento('details', 'grupo-recolhivel');
  grupo.append(
    criarElemento(
      'summary',
      null,
      `Log do Git AutoSync (últimas ${LINHAS_DO_LOG_DO_AUTOSYNC} linhas)`,
    ),
  );

  const corpo = criarElemento('div', 'grupo-recolhivel-corpo');
  const texto = criarElemento('pre', 'log-do-autosync');
  const botaoAtualizar = criarBotao('btn tiny', 'Atualizar o log', () =>
    carregarLogDoAutosync(texto),
  );
  const barra = criarElemento('div', 'linha-do-link-sobre');
  barra.append(botaoAtualizar);
  corpo.append(barra, texto);
  grupo.append(corpo);

  grupo.addEventListener('toggle', () => {
    if (grupo.open) {
      carregarLogDoAutosync(texto);
    }
  });

  const secao = criarElemento('div', 'secao-recursos');
  secao.append(grupo);
  return secao;
}

function renderizarUltimaAtualizacaoDoAutosync() {
  const quando = estado.autosync.atualizadoEm;
  elementos.ultimaAtualizacaoAutosync.textContent = quando
    ? `Atualizado às ${quando.toLocaleTimeString('pt-BR')}`
    : '';
}

/**
 * Sem o Git AutoSync, a aba mostra as mesmas seções acinzentadas e inertes: dá para ver
 * o que ele oferece, e só o cabeçalho (instalar e saber mais) responde ao clique.
 */
function criarPreviaDoAutosyncIndisponivel(visaoLida) {
  /* Tarefas do Agendador sobram de uma instalação antiga e dariam a prévia como ativa. */
  const visao = { ...visaoLida, tarefas: [] };
  const previa = criarElemento('div', 'autosync-indisponivel');
  previa.inert = true;
  previa.setAttribute('aria-hidden', 'true');
  previa.append(
    criarSecaoDeEstadoDoAutosync(visao),
    criarSecaoDeAgendamentoDoAutosync(visao),
    criarSecaoDaMensagemDoAutosync(visao),
    criarSecaoDeRepositoriosDoAutosync(visao),
    criarSecaoDoLogDoAutosync(),
  );
  return previa;
}

function renderizarAutosync() {
  renderizarUltimaAtualizacaoDoAutosync();
  const { visao, erroDeCarga } = estado.autosync;
  elementos.botaoInstalarAutosync.hidden = !visao || visao.instalado;

  if (!visao) {
    elementos.mountAutosync.replaceChildren(
      erroDeCarga
        ? criarElemento('p', 'aviso-shell', erroDeCarga)
        : criarElemento('p', 'secao-vazia', 'Carregando…'),
    );
    return;
  }

  const partes = [];
  if (erroDeCarga) {
    partes.push(criarElemento('p', 'aviso-shell', erroDeCarga));
  }

  if (!visao.instalado) {
    partes.push(criarPreviaDoAutosyncIndisponivel(visao));
    elementos.mountAutosync.replaceChildren(...partes);
    return;
  }

  partes.push(
    criarSecaoDeEstadoDoAutosync(visao),
    criarSecaoDeAgendamentoDoAutosync(visao),
    criarSecaoDaMensagemDoAutosync(visao),
    criarSecaoDeRepositoriosDoAutosync(visao),
    criarSecaoDoLogDoAutosync(),
  );
  elementos.mountAutosync.replaceChildren(...partes);
}

async function abrirVisualizacaoDoAutosync() {
  renderizarAutosync();
  await recarregarAutosync();
}

/* ---------------------------- aba do cliente ------------------------------- */

function criarLinhaDoAutosyncDoCliente(item) {
  const situacao = SITUACOES_DO_CLIENTE_NO_AUTOSYNC[item.situacao];
  const rotulo = item.raiz ? situacao.rotuloPelaRaiz(nomeDaPasta(item.raiz)) : situacao.rotulo;
  const pastaUtilizavel =
    item.situacao !== 'pasta-ausente' && item.situacao !== 'nao-e-repositorio';

  const extras = [];
  if (pastaUtilizavel) {
    extras.push(
      criarBotaoDeHistoricoDoAutosync(item.caminho),
      criarBotaoDePoliticaDoAutosync(item.caminho, item.repositorio?.politica ?? null),
    );
  }
  if (item.situacao === 'ativo') {
    extras.push(
      criarBotao('btn tiny danger', 'Tirar do Git AutoSync', () => tirarDoAutosync(item.caminho)),
    );
  } else if (pastaUtilizavel) {
    extras.push(
      criarBotao(
        'btn tiny primario',
        item.situacao === 'fora' ? 'Adicionar ao Git AutoSync' : 'Reativar no Git AutoSync',
        () => adicionarAoAutosync(item.caminho),
      ),
    );
  } else if (item.repositorio?.alvoProprio) {
    extras.push(
      criarBotao('btn tiny danger', 'Tirar do Git AutoSync', () => tirarDoAutosync(item.caminho)),
    );
  }

  return criarLinhaDoAutosync({
    caminho: item.caminho,
    titulo: nomeDaPasta(item.caminho),
    detalhe: item.url,
    selos: [criarSeloDoAutosync(situacao.severidade, rotulo)],
    estadoDoRepositorio: item.repositorio?.estado ?? null,
    acoesHabilitadas: pastaUtilizavel,
    extras,
  });
}

/**
 * Pasta sem Git não tem o que o AutoSync fazer: fica fora da seção. A exceção é a que o
 * AutoSync ainda tem como alvo próprio (o `.git` sumiu depois), para poder tirá-la de lá.
 */
function entraNaSecaoDoAutosyncDoCliente(item) {
  return item.situacao !== 'nao-e-repositorio' || Boolean(item.repositorio?.alvoProprio);
}

/**
 * Seção AutoSync da aba Diretórios do cliente: só os repositórios dele com pasta local. É montada uma
 * vez por cliente (ver `secaoConsultadaDoCliente`) e se redesenha sozinha quando uma
 * ação termina, sem esperar o detalhe inteiro ser refeito.
 */
function criarSecaoDoAutosyncDoCliente(cliente) {
  const secao = criarElemento('div', 'secao-recursos');

  const desenhar = () => {
    const { visao, clientes, erroDeCarga } = estado.autosync;
    const cabecalho = criarElemento('div', 'secao-cabecalho');
    const botaoRecarregar = criarBotaoDeIcone(
      'btn tiny',
      ICONES.recarregar,
      'Atualizar o Git AutoSync',
      () => recarregarAutosync(),
    );
    const titulo = criarElemento('div', 'detalhe-titulo-com-subtitulo');
    titulo.append(
      criarElemento('h3', null, 'AutoSync'),
      criarElemento(
        'p',
        'texto-auxiliar',
        'Commit, push e sincronização dos repositórios deste cliente pelo Git AutoSync.',
      ),
    );
    cabecalho.append(titulo, botaoRecarregar);

    if (!visao || !clientes) {
      secao.replaceChildren(
        cabecalho,
        erroDeCarga
          ? criarElemento('p', 'aviso-shell', erroDeCarga)
          : criarElemento('p', 'secao-vazia', 'Carregando…'),
      );
      return;
    }

    if (!visao.instalado) {
      secao.replaceChildren(cabecalho, criarAvisoDeAutosyncNaoInstalado());
      return;
    }

    const comPasta = clientes.repositorios.filter((item) => item.clienteId === cliente.id);
    const doCliente = comPasta.filter(entraNaSecaoDoAutosyncDoCliente);
    const semPasta = cliente.repositorios.filter((repositorio) => !repositorio.caminhoLocal);
    const partes = [cabecalho];

    if (comPasta.length === 0) {
      partes.push(
        criarElemento(
          'p',
          'secao-vazia',
          'Nenhum diretório deste cliente tem pasta local. Informe o diretório na seção Diretórios, acima.',
        ),
      );
    } else if (doCliente.length === 0) {
      partes.push(
        criarElemento('p', 'secao-vazia', 'Nenhum diretório deste cliente é repositório Git.'),
      );
    } else {
      const lista = criarElemento('div', 'lista-recursos');
      lista.append(...doCliente.map(criarLinhaDoAutosyncDoCliente));
      partes.push(lista);
    }

    const semGit = comPasta.length - doCliente.length;
    if (doCliente.length > 0 && semPasta.length + semGit > 0) {
      partes.push(
        criarElemento(
          'p',
          'texto-auxiliar',
          `${semPasta.length + semGit} diretório(s) sem pasta local ou sem Git ficam de fora.`,
        ),
      );
    }
    secao.replaceChildren(...partes);
  };

  estado.autosync.redesenharDoCliente = () => {
    // A seção de outro cliente fica guardada em memória, mas fora da tela.
    if (secao.isConnected) {
      desenhar();
    }
  };
  desenhar();
  void recarregarAutosync();
  return secao;
}

/* ----------------------------- modais ------------------------------------ */

function abrirModalDoCommitDoAutosync(caminho, modo) {
  estado.autosync.alvoDoCommit = { caminho, modo };
  const sincronizar = modo === 'sincronizar';
  elementos.tituloModalCommitAutosync.textContent = sincronizar ? 'Sincronizar' : 'Commit';
  elementos.subtituloModalCommitAutosync.textContent = sincronizar
    ? `Commit e push em ${caminho}.`
    : `Commit, sem push, em ${caminho}.`;
  elementos.botaoConfirmarCommitAutosync.textContent = sincronizar ? 'Sincronizar' : 'Commit';
  elementos.campoMensagemAutosync.value = '';
  limparErro(elementos.erroCommitAutosync);
  elementos.modalCommitAutosync.showModal();
  elementos.campoMensagemAutosync.focus();
}

async function gerarPreviaDoCommitDoAutosync() {
  const alvo = estado.autosync.alvoDoCommit;
  if (!alvo) {
    return;
  }

  limparErro(elementos.erroCommitAutosync);
  elementos.botaoPreviaAutosync.disabled = true;
  elementos.botaoPreviaAutosync.textContent = 'Gerando…';
  try {
    const previa = await api.previaNoAutosync(alvo.caminho);
    if (previa.semAlteracoes) {
      exibirErro(elementos.erroCommitAutosync, 'Não há alteração para commitar neste repositório.');
      return;
    }
    elementos.campoMensagemAutosync.value = previa.mensagem;
  } catch (erro) {
    exibirErro(elementos.erroCommitAutosync, erro.message);
  } finally {
    elementos.botaoPreviaAutosync.disabled = false;
    elementos.botaoPreviaAutosync.textContent = 'Gerar prévia';
  }
}

function confirmarCommitDoAutosync(evento) {
  evento.preventDefault();
  const alvo = estado.autosync.alvoDoCommit;
  if (!alvo) {
    return;
  }

  const mensagem = elementos.campoMensagemAutosync.value.trim();
  elementos.modalCommitAutosync.close();

  if (alvo.modo === 'sincronizar') {
    executarNoRepositorioDoAutosync(alvo.caminho, 'Sincronizar', () =>
      api.sincronizarNoAutosync(alvo.caminho, mensagem),
    );
  } else {
    executarNoRepositorioDoAutosync(alvo.caminho, 'Commit', () =>
      api.commitNoAutosync(alvo.caminho, mensagem),
    );
  }
}

function abrirModalDoMrDoAutosync(caminho) {
  estado.autosync.alvoDoMr = caminho;
  const ramoPadrao = estado.autosync.visao?.ramoDoMr ?? 'main';
  elementos.subtituloModalMrAutosync.textContent = caminho;
  elementos.campoTituloMrAutosync.value = '';
  elementos.campoDestinoMrAutosync.value = '';
  elementos.campoDestinoMrAutosync.placeholder = `Em branco: ${ramoPadrao}`;
  elementos.campoOrigemMrAutosync.value = '';
  limparErro(elementos.erroMrAutosync);
  elementos.modalMrAutosync.showModal();
}

function confirmarMrDoAutosync(evento) {
  evento.preventDefault();
  const caminho = estado.autosync.alvoDoMr;
  if (!caminho) {
    return;
  }

  const dados = {
    titulo: elementos.campoTituloMrAutosync.value.trim(),
    destino: elementos.campoDestinoMrAutosync.value.trim(),
    origem: elementos.campoOrigemMrAutosync.value.trim(),
  };
  elementos.modalMrAutosync.close();
  executarNoRepositorioDoAutosync(caminho, 'Merge Request', () =>
    api.mergeRequestNoAutosync(caminho, dados),
  );
}

function linhasDoCampo(campo) {
  return campo.value
    .split(/\r?\n/)
    .map((linha) => linha.trim())
    .filter(Boolean);
}

function abrirModalDaPoliticaDoAutosync(caminho, politica) {
  estado.autosync.alvoDaPolitica = { caminho, politica: politica ?? {} };
  const atual = politica ?? {};
  elementos.subtituloModalPoliticaAutosync.textContent = caminho;
  elementos.campoIncludeAutosync.value = (atual.include ?? []).join('\n');
  elementos.campoExcludeAutosync.value = (atual.exclude ?? []).join('\n');
  elementos.campoRamosAutosync.value = (atual.allowedBranches ?? []).join('\n');
  elementos.campoMaxBytesAutosync.value = atual.maxFileBytes ?? '';
  elementos.campoIaRepositorioAutosync.value =
    atual.aiEnabled === undefined ? '' : atual.aiEnabled ? 'on' : 'off';
  limparErro(elementos.erroPoliticaAutosync);
  elementos.modalPoliticaAutosync.showModal();
}

/*
 * Só manda o que mudou: cada flag do `set-policy` substitui o campo inteiro, e uma
 * lista que ficou igual não precisa ser regravada.
 */
async function salvarPoliticaDoAutosync(evento) {
  evento.preventDefault();
  const alvo = estado.autosync.alvoDaPolitica;
  if (!alvo) {
    return;
  }

  const atual = alvo.politica;
  const iguais = (uma, outra) => (uma ?? []).join('\n') === (outra ?? []).join('\n');
  const dados = { caminho: alvo.caminho };

  const include = linhasDoCampo(elementos.campoIncludeAutosync);
  const exclude = linhasDoCampo(elementos.campoExcludeAutosync);
  const ramos = linhasDoCampo(elementos.campoRamosAutosync);
  if (!iguais(include, atual.include)) dados.include = include;
  if (!iguais(exclude, atual.exclude)) dados.exclude = exclude;
  if (!iguais(ramos, atual.allowedBranches)) dados.ramos = ramos;

  const maxBytes = elementos.campoMaxBytesAutosync.value.trim();
  if (maxBytes !== '' && Number(maxBytes) !== atual.maxFileBytes) {
    const numero = Number(maxBytes);
    if (!Number.isInteger(numero) || numero < 1) {
      exibirErro(elementos.erroPoliticaAutosync, 'O tamanho máximo deve ser um inteiro positivo.');
      return;
    }
    dados.maxBytes = numero;
  }

  const ia = elementos.campoIaRepositorioAutosync.value;
  const iaAtual = atual.aiEnabled === undefined ? '' : atual.aiEnabled ? 'on' : 'off';
  if (ia !== '' && ia !== iaAtual) dados.ia = ia;

  limparErro(elementos.erroPoliticaAutosync);
  elementos.botaoSalvarPoliticaAutosync.disabled = true;
  try {
    await api.definirPoliticaNoAutosync(dados);
    elementos.modalPoliticaAutosync.close();
    exibirAviso('Política gravada.');
    await recarregarAutosync();
  } catch (erro) {
    exibirErro(elementos.erroPoliticaAutosync, erro.message);
  } finally {
    elementos.botaoSalvarPoliticaAutosync.disabled = false;
  }
}

function formatarDataDoCommit(data) {
  const convertida = new Date(data);
  return Number.isNaN(convertida.getTime()) ? data : convertida.toLocaleString('pt-BR');
}

async function abrirHistoricoDoAutosync(caminho) {
  elementos.subtituloModalHistoricoAutosync.textContent = caminho;
  elementos.mountHistoricoAutosync.replaceChildren(
    criarElemento('p', 'secao-vazia', 'Carregando…'),
  );
  elementos.modalHistoricoAutosync.showModal();

  try {
    const { commits } = await api.historicoNoAutosync(caminho);
    if (commits.length === 0) {
      elementos.mountHistoricoAutosync.replaceChildren(
        criarElemento('p', 'secao-vazia', 'Nenhum commit neste repositório.'),
      );
      return;
    }

    const lista = criarElemento('ul', 'historico-do-autosync');
    for (const commit of commits) {
      const item = criarElemento('li');
      item.append(
        criarElemento('code', null, commit.hash.slice(0, 8)),
        criarElemento('span', 'texto-auxiliar', formatarDataDoCommit(commit.date)),
        criarElemento('span', null, commit.message),
      );
      lista.append(item);
    }
    elementos.mountHistoricoAutosync.replaceChildren(lista);
  } catch (erro) {
    elementos.mountHistoricoAutosync.replaceChildren(
      criarElemento('p', 'aviso-shell', erro.message),
    );
  }
}

/**
 * O botão Instalar pergunta pelo Git antes de abrir o diálogo: sem ele a instalação seria
 * recusada só depois de a pessoa escolher as opções.
 */
async function iniciarInstalacaoDoAutosync() {
  const botao = elementos.botaoInstalarAutosync;
  botao.disabled = true;
  try {
    const git = await api.gitDaMaquina();
    if (git.instalado) {
      abrirModalDeInstalacaoDoAutosync();
    } else {
      abrirModalSemGitDoAutosync();
    }
  } catch (erro) {
    exibirAviso(erro.message, 'erro');
  } finally {
    botao.disabled = false;
  }
}

function abrirModalSemGitDoAutosync() {
  limparErro(elementos.erroSemGitAutosync);
  if (!elementos.modalSemGitAutosync.open) {
    elementos.modalSemGitAutosync.showModal();
  }
}

async function verificarGitDeNovoParaOAutosync() {
  const botao = elementos.botaoVerificarGitAutosync;
  limparErro(elementos.erroSemGitAutosync);
  botao.disabled = true;
  botao.textContent = 'Verificando…';
  try {
    const git = await api.gitDaMaquina();
    if (git.instalado) {
      elementos.modalSemGitAutosync.close();
      abrirModalDeInstalacaoDoAutosync();
      return;
    }
    exibirErro(
      elementos.erroSemGitAutosync,
      'O Git ainda não foi encontrado. Se acabou de instalá-lo, reinicie o HUB SNK.',
    );
  } catch (erro) {
    exibirErro(elementos.erroSemGitAutosync, erro.message);
  } finally {
    botao.disabled = false;
    botao.textContent = 'Verificar de novo';
  }
}

function abrirModalDeInstalacaoDoAutosync() {
  elementos.campoHorarioInstalacaoAutosync.value = '17:30';
  elementos.campoBandejaInstalacaoAutosync.checked = false;
  elementos.campoAtalhosInstalacaoAutosync.checked = true;
  elementos.campoSkillsInstalacaoAutosync.checked = false;
  elementos.campoPathInstalacaoAutosync.checked = false;
  limparErro(elementos.erroInstalacaoAutosync);
  elementos.modalInstalacaoAutosync.showModal();
}

async function instalarAutosync(evento) {
  evento.preventDefault();
  const horario = elementos.campoHorarioInstalacaoAutosync.value;
  const dados = {
    ...(horario ? { horario } : {}),
    bandeja: elementos.campoBandejaInstalacaoAutosync.checked,
    atalhos: elementos.campoAtalhosInstalacaoAutosync.checked,
    skills: elementos.campoSkillsInstalacaoAutosync.checked,
    path: elementos.campoPathInstalacaoAutosync.checked,
  };

  limparErro(elementos.erroInstalacaoAutosync);
  elementos.botaoConfirmarInstalacaoAutosync.disabled = true;
  elementos.botaoConfirmarInstalacaoAutosync.textContent = 'Instalando…';
  try {
    await api.instalarAutosync(dados);
    elementos.modalInstalacaoAutosync.close();
    exibirAviso('Git AutoSync instalado.');
    await recarregarAutosync();
  } catch (erro) {
    if (erro.gitAusente) {
      elementos.modalInstalacaoAutosync.close();
      abrirModalSemGitDoAutosync();
      return;
    }
    exibirErro(elementos.erroInstalacaoAutosync, erro.message);
  } finally {
    elementos.botaoConfirmarInstalacaoAutosync.disabled = false;
    elementos.botaoConfirmarInstalacaoAutosync.textContent = 'Instalar';
  }
}

function registrarEventosDoAutosync() {
  elementos.botaoVisualizacaoAutosync.addEventListener('click', () =>
    alternarVisualizacao('autosync'),
  );
  elementos.botaoAtualizarAutosync.append(criarIcone(ICONES.recarregar));
  elementos.botaoAtualizarAutosync.addEventListener('click', () => recarregarAutosync());
  elementos.botaoConfiguracaoAutosync.append(criarIcone(ICONES.engrenagem));
  elementos.botaoConfiguracaoAutosync.addEventListener('click', abrirConfiguracaoDoAutosync);
  elementos.formularioConfiguracaoAutosync.addEventListener('submit', salvarConfiguracaoDoAutosync);
  elementos.botaoCancelarConfiguracaoAutosync.addEventListener('click', () =>
    elementos.modalConfiguracaoAutosync.close(),
  );
  elementos.botaoSobreAutosync.append(criarIcone(ICONES.info));
  elementos.botaoSobreAutosync.addEventListener('click', () =>
    elementos.modalSobreAutosync.showModal(),
  );
  elementos.botaoFecharSobreAutosync.addEventListener('click', () =>
    elementos.modalSobreAutosync.close(),
  );
  elementos.botaoInstalarAutosync.addEventListener('click', iniciarInstalacaoDoAutosync);
  elementos.botaoVerificarGitAutosync.addEventListener('click', verificarGitDeNovoParaOAutosync);
  elementos.botaoFecharSemGitAutosync.addEventListener('click', () =>
    elementos.modalSemGitAutosync.close(),
  );

  elementos.formularioCommitAutosync.addEventListener('submit', confirmarCommitDoAutosync);
  elementos.botaoPreviaAutosync.addEventListener('click', gerarPreviaDoCommitDoAutosync);
  elementos.botaoCancelarCommitAutosync.addEventListener('click', () =>
    elementos.modalCommitAutosync.close(),
  );

  elementos.formularioMrAutosync.addEventListener('submit', confirmarMrDoAutosync);
  elementos.botaoCancelarMrAutosync.addEventListener('click', () =>
    elementos.modalMrAutosync.close(),
  );

  elementos.formularioPoliticaAutosync.addEventListener('submit', salvarPoliticaDoAutosync);
  elementos.botaoCancelarPoliticaAutosync.addEventListener('click', () =>
    elementos.modalPoliticaAutosync.close(),
  );

  elementos.botaoFecharHistoricoAutosync.addEventListener('click', () =>
    elementos.modalHistoricoAutosync.close(),
  );

  elementos.formularioInstalacaoAutosync.addEventListener('submit', instalarAutosync);
  elementos.botaoCancelarInstalacaoAutosync.addEventListener('click', () =>
    elementos.modalInstalacaoAutosync.close(),
  );

  elementos.botaoConfirmarConfirmacaoAutosync.addEventListener('click', confirmarNoAutosync);
  elementos.botaoCancelarConfirmacaoAutosync.addEventListener('click', () => {
    estado.autosync.confirmacaoPendente = null;
    elementos.modalConfirmacaoAutosync.close();
  });
}

function registrarEventos() {
  elementos.botaoNovoCliente.append(criarIcone(ICONES.mais));
  elementos.botaoNovoCliente.addEventListener('click', abrirModalDeCadastro);
  atualizarIconeDoTema();
  elementos.botaoTema.addEventListener('click', alternarTema);

  elementos.botaoVisualizacaoResumo.addEventListener('click', () => alternarVisualizacao('resumo'));
  elementos.botaoVisualizacaoClientes.addEventListener('click', () =>
    alternarVisualizacao('clientes'),
  );
  elementos.botaoVisualizacaoKanban.addEventListener('click', () => alternarVisualizacao('kanban'));
  elementos.botaoVisualizacaoLocal.addEventListener('click', () => alternarVisualizacao('local'));
  elementos.botaoVisualizacaoAgenda.addEventListener('click', () => alternarVisualizacao('agenda'));
  elementos.botaoVisualizacaoOs.addEventListener('click', () => alternarVisualizacao('os'));
  elementos.botaoVisualizacaoContatos.addEventListener('click', () =>
    alternarVisualizacao('contatos'),
  );
  elementos.botaoVisualizacaoLembretes.addEventListener('click', () =>
    alternarVisualizacao('lembretes'),
  );
  registrarEventosDasNotificacoes();
  registrarEventosDoAutosync();
  registrarEventosDoLembrete();
  registrarEventosDaCobrancaDaAgenda();
  registrarEventosDosContatos();
  elementos.botaoAtualizarAgenda.append(criarIcone(ICONES.recarregar));
  elementos.indicadorWebConnection.addEventListener('click', iniciarWebConnection);
  elementos.botaoAtualizarAgenda.addEventListener('click', () =>
    executarAcaoDoSistema(async () => {
      await descartarCachesDaSituacao();
      await atualizarAgendaGeral();
    }, elementos.botaoAtualizarAgenda),
  );
  elementos.botaoLancarOcorrencia.addEventListener('click', abrirModalDeOcorrencia);
  elementos.formularioOcorrencia.addEventListener('submit', salvarOcorrencia);
  elementos.botaoCancelarOcorrencia.addEventListener('click', () =>
    elementos.modalOcorrencia.close(),
  );
  elementos.formularioLancarOs.addEventListener('submit', salvarLancamentoDeOs);
  elementos.botaoCancelarLancarOs.addEventListener('click', () => elementos.modalLancarOs.close());
  elementos.mountAgendaGeral.append(widgetAgendaGeral.elemento);
  elementos.botaoAtualizarOs.append(criarIcone(ICONES.recarregar));
  elementos.botaoAtualizarOs.addEventListener('click', atualizarOsGeral);
  elementos.mountOsGeral.append(widgetOsGeral.elemento);

  elementos.botaoAtalhos.append(criarIcone(ICONES.raio));
  elementos.botaoAtalhos.addEventListener('click', alternarListaDeAtalhos);
  registrarEventosDaBuscaRapida();

  /*
   * A lista só fecha por ação: clique em qualquer ponto fora dela ou `Esc`.
   * Passar o mouse por fora não fecha — a lista fica no ar até o usuário
   * decidir.
   */
  document.addEventListener('click', (evento) => {
    if (listaDeAtalhosEstaAberta() && !elementos.menuDeAtalhos.contains(evento.target)) {
      fecharListaDeAtalhos();
    }
  });

  document.addEventListener('keydown', (evento) => {
    if (evento.key === 'Escape' && listaDeAtalhosEstaAberta()) {
      fecharListaDeAtalhos();
    }
  });

  elementos.botaoSalvarCodusu.addEventListener('click', salvarCodusuSankhyaOm);
  // O painel barra o envio do formulário pelo Enter; aqui o Enter grava o próprio campo.
  elementos.campoConfigSankhyaOmCodUsu.addEventListener('keydown', (evento) => {
    if (evento.key === 'Enter') void salvarCodusuSankhyaOm();
  });
  registrarEventosDoSankhyaId(elementosDoSankhyaId());

  elementos.botaoConfiguracao.append(criarIcone(ICONES.engrenagem));
  elementos.botaoConfiguracao.addEventListener('click', abrirModalDeConfiguracao);
  elementos.formularioConfiguracao.addEventListener('submit', salvarConfiguracao);
  elementos.abaConfiguracaoGeral.addEventListener('click', () =>
    selecionarAbaDaConfiguracao(elementos.abaConfiguracaoGeral),
  );
  elementos.abaConfiguracaoSankhyaId.addEventListener('click', () =>
    selecionarAbaDaConfiguracao(elementos.abaConfiguracaoSankhyaId),
  );
  elementos.abaConfiguracaoBackup.addEventListener('click', () =>
    selecionarAbaDaConfiguracao(elementos.abaConfiguracaoBackup),
  );
  // Enter num campo dessas abas não pode enviar o formulário das configurações.
  for (const painel of [
    elementos.painelConfiguracaoSankhyaId,
    elementos.painelConfiguracaoBackup,
  ]) {
    painel.addEventListener('keydown', (evento) => {
      if (evento.key === 'Enter' && evento.target.tagName === 'INPUT') {
        evento.preventDefault();
      }
    });
  }
  elementos.abaConfiguracaoMcp.addEventListener('click', () => {
    selecionarAbaDaConfiguracao(elementos.abaConfiguracaoMcp);
    if (funcionalidadeVisivel('cliente.projetos')) {
      void kanban.carregarMcpDaConfiguracao();
    }
  });
  elementos.abaConfiguracaoAtalhos.addEventListener('click', () =>
    selecionarAbaDaConfiguracao(elementos.abaConfiguracaoAtalhos),
  );
  elementos.abaConfiguracaoSmtp.addEventListener('click', () =>
    selecionarAbaDaConfiguracao(elementos.abaConfiguracaoSmtp),
  );
  elementos.abaConfiguracaoAvisos.addEventListener('click', () =>
    selecionarAbaDaConfiguracao(elementos.abaConfiguracaoAvisos),
  );
  elementos.abaConfiguracaoAcessos.addEventListener('click', () =>
    selecionarAbaDaConfiguracao(elementos.abaConfiguracaoAcessos),
  );
  elementos.botaoVerSenhaSmtp.addEventListener('click', () =>
    definirVisibilidadeDoCampo(
      elementos.campoSmtpSenha,
      elementos.botaoVerSenhaSmtp,
      elementos.campoSmtpSenha.type === 'password',
    ),
  );
  elementos.botaoTestarSmtp.addEventListener('click', testarSmtp);
  // O resultado do teste vale para os campos testados: mudou um, ele some.
  for (const campo of [
    elementos.campoSmtpHost,
    elementos.campoSmtpPorta,
    elementos.campoSmtpSeguranca,
    elementos.campoSmtpUsuario,
    elementos.campoSmtpSenha,
    elementos.campoSmtpRemetente,
    elementos.campoSmtpDestinatario,
  ]) {
    campo.addEventListener('input', () => {
      if (elementos.botaoTestarSmtp.getAttribute('aria-busy') !== 'true') {
        exibirResultadoDoTesteDoSmtp(null);
      }
    });
  }
  elementos.abaConfiguracaoKanban.addEventListener('click', () =>
    selecionarAbaDaConfiguracao(elementos.abaConfiguracaoKanban),
  );
  elementos.abaConfiguracaoIa.addEventListener('click', () => {
    selecionarAbaDaConfiguracao(elementos.abaConfiguracaoIa);
    void carregarAssistentesDeIa();
  });
  Object.values(ASSISTENTES_DA_CONFIGURACAO).forEach(ouvirCamposDoAssistenteDeIa);
  elementos.botaoAtualizarAssistentesIa.addEventListener('click', () =>
    carregarAssistentesDeIa(true),
  );
  elementos.botaoVerTokenGitlab.addEventListener('click', () =>
    definirVisibilidadeDoCampo(
      elementos.campoGitlabToken,
      elementos.botaoVerTokenGitlab,
      elementos.campoGitlabToken.type === 'password',
    ),
  );
  elementos.botaoRemoverTokenGitlab.addEventListener('click', removerTokenDoGitlab);
  elementos.campoPerfil.addEventListener('change', aplicarPresetDoPerfil);
  elementos.campoTerceiro.addEventListener('change', bloquearCaixasQueDependemDoSankhya);
  elementos.abaConfiguracaoSobre.addEventListener('click', () =>
    selecionarAbaDaConfiguracao(elementos.abaConfiguracaoSobre),
  );
  elementos.botaoAdicionarAtalho.addEventListener('click', () => {
    const linha = adicionarLinhaDeAtalho({ id: '', nome: '', caminhoDoExecutavel: '' });
    linha.querySelector('input').focus();
  });
  elementos.botaoAdicionarNomeCompleto.addEventListener('click', () => {
    // Reaproveita a linha em branco: cliques repetidos não podem empilhar campos vazios.
    const campoVazio = buscarCampoDeNomeCompletoVazio();
    if (campoVazio) {
      campoVazio.focus();
      return;
    }

    if (elementos.listaNomesCompletosCliente.children.length >= MAXIMO_DE_NOMES_COMPLETOS) {
      exibirErro(
        elementos.erroCliente,
        `No máximo ${MAXIMO_DE_NOMES_COMPLETOS} nomes completos por cliente.`,
      );
      return;
    }

    const linha = adicionarLinhaDeNomeCompleto('');
    linha.querySelector('input').focus();
  });
  elementos.botaoSelecionarExecutavelDaIde.append(criarIcone(ICONES.pasta));
  elementos.botaoSelecionarExecutavelDaIde.addEventListener('click', () =>
    escolherExecutavelDoAtalho(
      elementos.campoCaminhoExecutavelDaIde,
      elementos.botaoSelecionarExecutavelDaIde,
    ),
  );
  elementos.botaoCancelarConfiguracao.addEventListener('click', () =>
    elementos.modalConfiguracao.close(),
  );
  elementos.botaoImportarEnvMcp.addEventListener('click', importarEnvDoMcpGlobal);
  elementos.botaoVerSenhaConfigMcp.addEventListener('click', () =>
    definirVisibilidadeDoCampo(
      elementos.campoConfigMcpSenha,
      elementos.botaoVerSenhaConfigMcp,
      elementos.campoConfigMcpSenha.type === 'password',
    ),
  );

  elementos.formularioCliente.addEventListener('submit', salvarCliente);
  elementos.botaoCancelarCliente.addEventListener('click', () => elementos.modalCliente.close());

  elementos.formularioBase.addEventListener('submit', salvarBase);
  elementos.botaoCancelarBase.addEventListener('click', () => elementos.modalBase.close());
  elementos.botaoVerSenha.addEventListener('click', () => {
    definirVisibilidadeDaSenha(elementos.campoSenha.type === 'password');
  });
  elementos.campoUrl.addEventListener('input', () => {
    // Só no cadastro: na edição o tipo já foi escolhido e não deve mudar sozinho.
    if (!estado.baseEmEdicao && /teste/i.test(elementos.campoUrl.value)) {
      elementos.campoTipo.value = 'teste';
    }
  });

  elementos.formularioBanco.addEventListener('submit', salvarBanco);
  elementos.botaoCancelarBanco.addEventListener('click', () => elementos.modalBanco.close());
  elementos.botaoDesvincularBanco.addEventListener('click', desvincularBanco);
  elementos.botaoBuscarNoVault.addEventListener('click', buscarNoVault);
  elementos.botaoPreencherDoVault.addEventListener('click', preencherComOVault);
  elementos.botaoVerSenhaBanco.addEventListener('click', () => {
    definirVisibilidadeDaSenhaDoBanco(elementos.campoSenhaBanco.type === 'password');
  });
  elementos.botoesDeCopiarDoBanco.forEach((botao) => {
    botao.append(criarIcone(ICONES.copiar));
    botao.addEventListener('click', () => copiarCampoDoBanco(botao));
  });
  elementos.campoSgbd.addEventListener('change', aplicarPortaPadraoDoSgbd);
  elementos.formularioBanco.addEventListener('input', atualizarCamposDoSgbd);

  elementos.formularioMcp.addEventListener('submit', salvarConfiguracaoMcp);
  elementos.botaoCancelarMcp.addEventListener('click', () => elementos.modalMcp.close());
  elementos.botaoImportarBase.addEventListener('click', importarDadosDaBase);
  elementos.botaoVerSenhaMcp.addEventListener('click', () => {
    definirVisibilidadeDaSenhaDoMcp(elementos.campoMcpSenha.type === 'password');
  });

  elementos.formularioRepositorio.addEventListener('submit', salvarRepositorio);
  elementos.botaoEscolherCaminhoLocal.append(criarIcone(ICONES.pasta));
  elementos.botaoEscolherCaminhoLocal.title = 'Escolher a pasta';
  elementos.botaoEscolherCaminhoLocal.setAttribute('aria-label', 'Escolher a pasta');
  elementos.botaoEscolherCaminhoLocal.addEventListener('click', escolherCaminhoLocalDoRepositorio);
  elementos.campoCaminhoLocal.addEventListener('change', () =>
    sugerirBranchPrincipalDaPasta(elementos.campoCaminhoLocal.value.trim()),
  );
  elementos.botaoCancelarRepositorio.addEventListener('click', () =>
    elementos.modalRepositorio.close(),
  );

  elementos.formularioLink.addEventListener('submit', salvarLink);
  elementos.botaoCancelarLink.addEventListener('click', () => elementos.modalLink.close());

  elementos.formularioProjeto.addEventListener('submit', salvarProjeto);
  elementos.botaoCancelarProjeto.addEventListener('click', () => elementos.modalProjeto.close());

  elementos.formularioBaseLocal.addEventListener('submit', salvarBaseLocal);
  elementos.botaoEscolherCaminhoWildfly.append(criarIcone(ICONES.pasta));
  elementos.botaoEscolherCaminhoWildfly.title = 'Escolher a pasta';
  elementos.botaoEscolherCaminhoWildfly.setAttribute('aria-label', 'Escolher a pasta');
  elementos.botaoEscolherCaminhoWildfly.addEventListener('click', escolherCaminhoDoWildfly);
  elementos.botaoCancelarBaseLocal.addEventListener('click', () =>
    elementos.modalBaseLocal.close(),
  );

  elementos.formularioBancoLocal.addEventListener('submit', salvarBancoLocal);
  elementos.botaoCancelarBancoLocal.addEventListener('click', () =>
    elementos.modalBancoLocal.close(),
  );
  elementos.botaoVerSenhaBancoLocal.addEventListener('click', () => {
    definirVisibilidadeDaSenhaDoBancoLocal(elementos.campoSenhaBancoLocal.type === 'password');
  });
  elementos.campoSgbdLocal.addEventListener('change', atualizarRotuloDoServicoLocal);
  elementos.botaoVerSenhaBaseLocal.addEventListener('click', () => {
    mostrarOuMascararSenha(
      elementos.campoSenhaBaseLocal,
      elementos.botaoVerSenhaBaseLocal,
      elementos.campoSenhaBaseLocal.type === 'password',
    );
  });

  elementos.formularioContainerLocal.addEventListener('submit', criarEmContainer);
  elementos.campoCriarWildfly.addEventListener('change', atualizarCamposDaCriacaoEmContainer);
  elementos.campoCriarBanco.addEventListener('change', atualizarCamposDaCriacaoEmContainer);
  elementos.modalContainerLocal.addEventListener('close', cancelarReconexaoDaCriacaoEmContainer);
  elementos.botaoCancelarContainerLocal.addEventListener('click', () =>
    elementos.modalContainerLocal.close(),
  );
  // Fechar só para de acompanhar: a criação segue no servidor e avisa pelo sino.
  elementos.modalContainerLocal.addEventListener('close', pararDeAcompanharCriacaoEmContainer);

  registrarEventosDaImportacao();

  elementos.botaoConfirmarExclusao.addEventListener('click', confirmarExclusao);
  elementos.botaoCancelarExclusao.addEventListener('click', () => elementos.modalExclusao.close());

  elementos.busca.addEventListener('input', (evento) => {
    estado.filtro = evento.target.value;
    renderizarLista();
  });

  elementos.botaoFiltros.append(criarIcone(ICONES.funil));
  elementos.botaoFiltros.addEventListener('click', () =>
    definirPainelDeFiltros(elementos.painelDeFiltros.hidden),
  );
  elementos.botaoLimparFiltros.addEventListener('click', () => {
    estado.situacoesFiltradas.clear();
    renderizarLista();
  });
  registrarFechamentoDoPainelDeFiltros();
}

function registrarOpcaoDaImportacao(etapa, propriedade) {
  for (const opcao of etapa.querySelectorAll('input[type="radio"]')) {
    opcao.addEventListener('change', () => {
      estado.importacao[propriedade] = opcao.value;
      atualizarBotaoAvancarDaImportacao();
    });
  }
}

/** A área de arquivo aceita as duas entradas: arrastar o arquivo ou clicar e escolher. */
function registrarAreaDeArquivo(area, campo, aoEscolher) {
  const abrirSeletorDeArquivo = () => campo.click();

  area.addEventListener('click', abrirSeletorDeArquivo);
  area.addEventListener('keydown', (evento) => {
    if (evento.key === 'Enter' || evento.key === ' ') {
      evento.preventDefault();
      abrirSeletorDeArquivo();
    }
  });

  area.addEventListener('dragover', (evento) => {
    evento.preventDefault();
    area.classList.add('recebendo');
  });
  area.addEventListener('dragleave', () => {
    area.classList.remove('recebendo');
  });
  area.addEventListener('drop', (evento) => {
    evento.preventDefault();
    area.classList.remove('recebendo');
    aoEscolher(evento.dataTransfer?.files?.[0]);
  });

  campo.addEventListener('change', () => {
    const arquivo = campo.files?.[0];
    /* Zerar o campo permite reescolher o mesmo arquivo depois de um erro. */
    campo.value = '';
    aoEscolher(arquivo);
  });
}

function registrarEventosDaImportacao() {
  /* A origem escolhida decide para qual etapa o "Avançar" leva. */
  registrarOpcaoDaImportacao(elementos.etapaImportacaoOrigem, 'origem');

  elementos.botaoAdicionarPastaVarrida.addEventListener('click', adicionarPastaDaVarredura);
  elementos.botaoMarcarRepositorios.addEventListener('click', () =>
    definirSelecaoDeRepositorios(repositoriosImportaveis(), true),
  );
  elementos.botaoDesmarcarRepositorios.addEventListener('click', () =>
    definirSelecaoDeRepositorios(repositoriosImportaveis(), false),
  );

  registrarAreaDeArquivo(
    elementos.areaDeArquivo,
    elementos.campoArquivoDeFavoritos,
    carregarArquivoDeFavoritos,
  );
  registrarAreaDeArquivo(
    elementos.areaDeArquivoDeCadastros,
    elementos.campoArquivoDeCadastros,
    carregarArquivoDeCadastros,
  );

  elementos.botaoManterAtuais.addEventListener('click', () =>
    definirDecisaoDeTodosOsConflitos(false),
  );
  elementos.botaoSubstituirTodos.addEventListener('click', () =>
    definirDecisaoDeTodosOsConflitos(true),
  );

  elementos.botaoMarcarFavoritos.addEventListener('click', () =>
    definirSelecaoDeFavoritos(favoritosImportaveis(estado.importacao.pastas), true),
  );
  elementos.botaoDesmarcarFavoritos.addEventListener('click', () =>
    definirSelecaoDeFavoritos(favoritosImportaveis(estado.importacao.pastas), false),
  );

  elementos.botaoAvancarImportacao.addEventListener('click', avancarImportacao);
  elementos.botaoVoltarImportacao.addEventListener('click', voltarImportacao);
  elementos.botaoCancelarImportacao.addEventListener('click', () =>
    elementos.modalImportacao.close(),
  );
  elementos.formularioImportacao.addEventListener('submit', concluirImportacao);

  elementos.botaoFecharExportacao.addEventListener('click', () =>
    elementos.modalExportacao.close(),
  );
  elementos.botaoCopiarExportacao.addEventListener('click', copiarExportacao);
  elementos.botaoBaixarExportacao.addEventListener('click', baixarExportacao);

  elementos.botaoMarcarClientesAExportar.addEventListener('click', () =>
    definirSelecaoDeClientesAExportar(true),
  );
  elementos.botaoDesmarcarClientesAExportar.addEventListener('click', () =>
    definirSelecaoDeClientesAExportar(false),
  );
  elementos.botaoAvancarExportacaoDeCadastros.addEventListener(
    'click',
    avancarExportacaoDeCadastros,
  );
  elementos.botaoVoltarExportacaoDeCadastros.addEventListener('click', voltarExportacaoDeCadastros);
  elementos.botaoCancelarExportacaoDeCadastros.addEventListener('click', () =>
    elementos.modalExportacaoDeCadastros.close(),
  );
  elementos.botaoCopiarExportacaoDeCadastros.addEventListener('click', copiarExportacaoDeCadastros);
  elementos.botaoBaixarExportacaoDeCadastros.addEventListener('click', baixarExportacaoDeCadastros);
}

/*
 * O HUB SNK deixou de ser PWA: roda dentro do app desktop. Quem abrir o painel
 * num navegador que ainda guarda o service worker da versão antiga ficaria
 * preso ao cache dela, então o registro remanescente é desfeito aqui.
 */
async function removerServiceWorkerDaVersaoPwa() {
  if (!('serviceWorker' in navigator)) {
    return;
  }

  try {
    const registros = await navigator.serviceWorker.getRegistrations();
    await Promise.all(registros.map((registro) => registro.unregister()));
  } catch (erro) {
    console.error('Falha ao remover o service worker da versão PWA:', erro);
  }
}

/*
 * A versão só aparece se o servidor responder: rodapé com "vX.Y.Z" errado ou com
 * um traço no lugar seria pior do que rodapé sem versão nenhuma.
 */
async function exibirVersaoNoRodape() {
  try {
    const { versao } = await api.lerVersao();
    elementos.rodapeVersao.textContent = `v${versao}`;
  } catch {
    // Sem versão na tela; o resto do HUB SNK continua funcionando.
  }
}

/*
 * O aviso de versão nova entra depois, sozinho: a consulta passa pelo GitHub e
 * pode demorar ou não responder, e nada na tela depende dela. Enquanto isso o
 * rodapé fica como sempre foi.
 */
async function exibirAvisoDeVersaoNova() {
  try {
    const { atualizacaoDisponivel, ultimaVersao, url } = await api.lerAtualizacao();
    if (!atualizacaoDisponivel) {
      return;
    }

    estado.versaoDisponivel = ultimaVersao;
    renderizarNotificacoes();
    elementos.rodapeAtualizacao.textContent = `${ultimaVersao} disponível`;
    elementos.rodapeAtualizacao.href = url;
    elementos.rodapeAtualizacao.hidden = false;
    elementos.rodapeAtualizacao.after(criarBotaoDeAtualizarAgora());
  } catch {
    // Sem internet ou sem release publicada: o rodapé segue sem o aviso.
  }
}

async function iniciar() {
  restaurarTema();
  registrarEventos();
  esconderCaixasDoAutosyncForaDoWindows();
  void removerServiceWorkerDaVersaoPwa();
  void exibirVersaoNoRodape();
  void exibirAvisoDeVersaoNova();

  let clientesCarregados = false;
  try {
    await recarregarClientes();
    clientesCarregados = true;
  } catch (erro) {
    exibirAviso(`Não foi possível carregar os clientes: ${erro.message}`, 'erro');
  }
  // A aba Contatos do cliente e o modal do lembrete leem daqui, sem consulta própria.
  void carregarContatos().then(renderizarDetalhe);

  try {
    let configuracao = await api.lerConfiguracao();
    // Primeiro uso: perfil e Terceiro decidem o que aparece, então vêm antes do resto.
    if (!configuracao.boasVindasConcluidas) {
      configuracao = await abrirBoasVindas(requisitar);
    }
    definirExecucaoAutomatica(
      configuracao.intervaloDeExecucaoAutomaticaSegundos ??
        INTERVALO_DE_EXECUCAO_AUTOMATICA_PADRAO_S,
    );
    estado.atalhos = configuracao.atalhos ?? [];
    estado.ideConfigurada = Boolean(configuracao.caminhoDoExecutavelDaIde);
    estado.assistenteDoRepositorio = configuracao.assistenteDoRepositorio?.assistente ?? 'auto';
    aplicarAcessos(configuracao);
  } catch {
    // Sem a configuração, vale o padrão — não é motivo para outro aviso na tela.
    definirExecucaoAutomatica(INTERVALO_DE_EXECUCAO_AUTOMATICA_PADRAO_S);
  }

  // Cadastro vazio é a primeira abertura: começa pelos clientes e, quem acessa o
  // Sankhya, pelas credenciais. Falha ao ler não conta como vazio.
  if (clientesCarregados && estado.clientes.length === 0) {
    alternarVisualizacao('clientes');
    if (!estado.terceiro) {
      abrirModalDeCredenciaisSankhya();
    }
  }

  renderizarListaDeAtalhos();
  iniciarIndicadorWebConnection();
  // O selo "sem OS" da agenda do Resumo sai das notificações: redesenha quando elas chegam.
  void carregarNotificacoes().then(renderizarResumoSeVisivel);
  conectarFluxoDeNotificacoes();
}

const kanban = iniciarKanban({
  requisitar,
  criarElemento,
  criarBotao,
  criarBotaoDeIcone,
  ICONES,
  exibirAviso,
  exibirErro,
  limparErro,
  pedirExclusao,
  recarregarClientes,
  selecionarPasta: () => api.selecionarPasta(),
  clienteSelecionado,
  listarClientes: () => estado.clientes,
  excluirProjetoSemKanban: pedirExclusaoDeProjetoSemKanban,
  abrirContaDoTrello: () =>
    abrirConfiguracaoNaAba(
      elementos.abaConfiguracaoKanban,
      document.getElementById('btn-trello-autorizar'),
    ),
});

const contaDoTrello = iniciarContaDoTrello({ requisitar, exibirAviso });

const configuracaoDoKanban = iniciarConfiguracaoDoKanban({
  requisitar,
  criarElemento,
  criarBotaoDeIcone,
  ICONES,
  exibirAviso,
});

const backup = iniciarBackup({
  requisitar,
  criarElemento,
  criarBotao,
  exibirAviso,
  selecionarPasta: () => api.selecionarPasta(),
  copiarParaAreaDeTransferencia,
  modal: elementos.modalConfiguracao,
  corpo: elementos.corpoBackup,
});

const escritaDeEmail = iniciarEscritaDeEmail({
  requisitar,
  criarElemento,
  criarBotao,
  criarBotaoDeIcone,
  criarIcone,
  exibirAviso,
  exibirErro,
  limparErro,
  exibirErroComConfiguracao,
  criarLinkDeConfiguracaoPendente,
  lerConfiguracao: () => api.lerConfiguracao(),
  smtpConfigurado,
  contatos: () => estado.contatos,
  carregarContatos,
  clienteDoContato,
  contatosOrdenados,
  cadastrarContato: (aoCadastrar) => abrirModalDeContato(null, null, { aoCadastrar }),
  modalDeConfiguracao: elementos.modalConfiguracao,
});

iniciar();
