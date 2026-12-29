/**
 * Painel de comunicação: WhatsApp Web, Gmail e Google Chat abertos por cima das guias,
 * logo abaixo da barra de guias, pelos botões da barra lateral.
 *
 * Cada serviço é uma `WebContentsView` criada no primeiro clique e depois só escondida:
 * o login fica salvo na partição persistente, e a página continua viva em segundo plano
 * para os avisos de mensagem chegarem. Desabilitar o serviço no menu da barra destrói a
 * view — é o que devolve a memória (o WhatsApp Web logado passa de 600 MB).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BrowserWindow,
  Menu,
  Notification,
  WebContentsView,
  app,
  session,
  shell,
  webContents,
} from 'electron';
import {
  FRACAO_LARGURA_PAINEL_COMUNICACAO,
  ICONE,
  HOSTS_INTERNOS_COMUNICACAO,
  LARGURA_MINIMA_PAINEL_COMUNICACAO,
  PERMISSOES_COMUNICACAO,
  SERVICOS_COMUNICACAO,
  type ServicoComunicacao,
} from '../config';
import { janelaEmUso } from './janelaEmUso';
import { logEvento, origemSemQuery } from '../log';
import { escolherFonteDeTela } from './seletorDeTela';
import { acompanharCarga } from './cargaDaPagina';
import { ehEnderecoWeb } from './tabs';

export interface EstadoServicoComunicacao {
  servico: ServicoComunicacao;
  habilitado: boolean;
}

const SERVICOS = Object.keys(SERVICOS_COMUNICACAO) as ServicoComunicacao[];

/** O que a página escreve no console quando uma notificação dela é clicada. */
const MARCADOR_DA_NOTIFICACAO_CLICADA = 'hub-snk:notificacao-clicada';

/**
 * Injetado em cada página do painel, no contexto dela.
 *
 * O WhatsApp Web mostra a notificação de mensagem com `registration.showNotification`, e o
 * clique numa notificação de service worker o Electron não entrega a ninguém. Aqui ela vira
 * uma notificação comum da página, cujo clique chega, e toda notificação da página avisa o
 * shell do clique pelo console — a página não tem ponte nenhuma com o shell.
 *
 * Os botões (`actions`) saem porque a notificação comum não os aceita. Se ainda assim a
 * conversão falhar, vale a notificação original, sem o clique.
 */
const SCRIPT_DAS_NOTIFICACOES = `(() => {
  if (window.__hubSnkNotificacoes) return;
  window.__hubSnkNotificacoes = true;
  const avisarClique = console.info.bind(console, ${JSON.stringify(MARCADOR_DA_NOTIFICACAO_CLICADA)});
  const Original = window.Notification;
  window.Notification = class extends Original {
    constructor(titulo, opcoes) {
      super(titulo, opcoes);
      this.addEventListener('click', () => avisarClique());
    }
  };
  const mostrarOriginal = ServiceWorkerRegistration.prototype.showNotification;
  ServiceWorkerRegistration.prototype.showNotification = function (titulo, opcoes = {}) {
    try {
      const { actions, ...semBotoes } = opcoes;
      const notificacao = new window.Notification(titulo, semBotoes);
      notificacao.addEventListener('click', () => notificacao.close());
      return Promise.resolve();
    } catch {
      return mostrarOriginal.call(this, titulo, opcoes);
    }
  };
})();`;

/**
 * Injetado em cada página do painel, no contexto dela.
 *
 * O Gmail aberto direto na tela de e-mail novo (o botão do contato) se fecha com
 * `window.close()` ao enviar ou descartar o rascunho, e isso destrói a página do painel.
 * Em vez de fechar, a página volta para o início do serviço.
 */
function scriptQueTrocaOFechamento(inicioDoServico: string): string {
  // Em função, para o script não devolver nada: o `executeJavaScript` recusa devolver uma.
  return `(() => {
    window.close = () => location.assign(${JSON.stringify(inicioDoServico)});
  })();`;
}

function ehServicoComunicacao(valor: string): valor is ServicoComunicacao {
  return Object.hasOwn(SERVICOS_COMUNICACAO, valor);
}

/** O serviço é achado pelo host do endereço dele: `web.whatsapp.com`, `mail.google.com`. */
function servicoDoEndereco(url: string): ServicoComunicacao | null {
  let endereco: URL;
  try {
    endereco = new URL(url);
  } catch {
    return null;
  }
  if (endereco.protocol !== 'https:') return null;
  const mesmoHost = (servico: ServicoComunicacao) =>
    new URL(SERVICOS_COMUNICACAO[servico].url).hostname === endereco.hostname;
  return SERVICOS.find(mesmoHost) ?? null;
}

function ehHostInterno(url: string): boolean {
  try {
    return HOSTS_INTERNOS_COMUNICACAO.has(new URL(url).hostname);
  } catch {
    return false;
  }
}

const HOST_DO_MEET = 'meet.google.com';

/**
 * Cancelar o seletor de tela faz o `getDisplayMedia` do Electron rejeitar com `AbortError`,
 * e o Meet mostra "Algo deu errado"; com `NotAllowedError` ele pede permissão de tela. Em vez
 * de rejeitar, a janela da reunião recebe uma apresentação que termina na hora, o mesmo que
 * o Meet vê quando o usuário clica em "Parar compartilhamento".
 */
const SCRIPT_DO_CANCELAMENTO_DA_APRESENTACAO = `(() => {
  const midia = navigator.mediaDevices;
  if (!midia || midia.__hubCancelamento) return;
  const original = midia.getDisplayMedia.bind(midia);
  const apresentacaoEncerrada = () => {
    const fluxo = document.createElement('canvas').captureStream();
    const faixa = fluxo.getVideoTracks()[0];
    setTimeout(() => {
      faixa.stop();
      faixa.dispatchEvent(new Event('ended'));
    }, 150);
    return fluxo;
  };
  midia.getDisplayMedia = (...argumentos) =>
    original(...argumentos).catch((erro) => {
      if (erro && erro.name === 'AbortError') return apresentacaoEncerrada();
      throw erro;
    });
  midia.__hubCancelamento = true;
})()`;

/**
 * Lê a conversa aberta do WhatsApp Web. O DOM da conversa só dá o nome do cabeçalho: os
 * `data-id` das mensagens viraram hash e o contato salvo é `@lid`, sem número. Quem diz se é
 * grupo, o telefone (já no formato que o WhatsApp mostra) e o e-mail da conta comercial é o
 * painel "Dados do perfil" — o e-mail nem fica no banco, só chega do servidor ao abrir o painel.
 * Por isso o script abre o painel e fecha o que abriu; o painel do WhatsApp some logo depois para
 * o modal abrir, e quem vê o perfil não avisa ninguém.
 *
 * Se o painel não abrir (o layout mudou), o banco local (`model-storage`) é a reserva: grupo pelo
 * `subject` (só os grupos que ele guarda) e telefone pelo `name` do contato — nome com mais de um
 * telefone fica sem, escolher um seria chute.
 */
const SCRIPT_DA_LEITURA_DO_WHATSAPP = String.raw`(async () => {
  const ESPERA_MAXIMA_DO_PERFIL_MS = 1500;
  const ESPERA_PELO_SELO_COMERCIAL_MS = 500;
  const INTERVALO_MS = 100;
  const PADRAO_EMAIL = /^[\w.+-]+@[\w-]+(\.[\w-]+)+$/;
  const ehTelefone = (texto) => /^\+?[\d\s().-]+$/.test(texto) && texto.replace(/\D/g, '').length >= 8;
  const lerPainel = (perfil) => {
    if (perfil.querySelector('[data-testid="group-info-header"]')) return { grupo: true };
    if (!perfil.querySelector('[data-testid="contact-info-header"]')) return null;
    // O número não tem data-testid: é o primeiro texto com cara de telefone, no topo do painel.
    const textoDoTelefone = [...perfil.querySelectorAll('span')]
      .filter((elemento) => !elemento.childElementCount)
      .map((elemento) => elemento.textContent.trim())
      .find(ehTelefone);
    const link = perfil.querySelector('[data-testid="business-info-email"]');
    const email = link ? link.textContent.trim() : '';
    return {
      grupo: false,
      telefone: textoDoTelefone || null,
      email: PADRAO_EMAIL.test(email) ? email : null,
    };
  };
  const lerPerfil = async (cabecalho) => {
    const gatilho = cabecalho.querySelector('[data-testid="conversation-info-header"]');
    const jaAberto = document.querySelector('[data-testid="chat-info-drawer"]');
    if (!gatilho) return null;
    if (!jaAberto) gatilho.click();
    const inicio = Date.now();
    let perfil = null;
    while (Date.now() - inicio < ESPERA_MAXIMA_DO_PERFIL_MS) {
      await new Promise((resolver) => setTimeout(resolver, INTERVALO_MS));
      perfil = document.querySelector('[data-testid="chat-info-drawer"]');
      if (!perfil) continue;
      if (perfil.querySelector('[data-testid="group-info-header"], [data-testid="business-info-email"]')) break;
      // Conta comercial mostra o selo antes do e-mail chegar; sem selo, não há e-mail a esperar.
      const pessoaComum =
        perfil.querySelector('[data-testid="contact-info-header"]') &&
        !perfil.querySelector('[data-testid="business-title"]');
      if (pessoaComum && Date.now() - inicio >= ESPERA_PELO_SELO_COMERCIAL_MS) break;
    }
    const leitura = perfil ? lerPainel(perfil) : null;
    // Esc sem o perfil aberto fecha a conversa: só fecha o que este script abriu e ainda está lá.
    const perfilAberto = document.querySelector('[data-testid="chat-info-drawer"]');
    if (!jaAberto && perfilAberto) {
      const fechar = perfilAberto.querySelector('button[aria-label="Fechar"]');
      if (fechar) fechar.click();
      else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    }
    return leitura;
  };
  const lerDoBanco = async (nome) => {
    const banco = await new Promise((resolver, rejeitar) => {
      const pedido = indexedDB.open('model-storage');
      pedido.onsuccess = () => resolver(pedido.result);
      pedido.onerror = () => rejeitar(pedido.error);
    });
    const lerTudo = (loja) => new Promise((resolver, rejeitar) => {
      const pedido = banco.transaction(loja).objectStore(loja).getAll();
      pedido.onsuccess = () => resolver(pedido.result);
      pedido.onerror = () => rejeitar(pedido.error);
    });
    const [grupos, contatos] = await Promise.all([lerTudo('group-metadata'), lerTudo('contact')]);
    banco.close();
    const telefones = new Set(
      contatos
        .filter((contato) => contato.name === nome && /^\d+@c\.us$/.test(contato.phoneNumber || ''))
        .map((contato) => contato.phoneNumber.split('@')[0]),
    );
    return {
      grupo: grupos.some((grupo) => grupo.subject === nome),
      telefone: telefones.size === 1 ? [...telefones][0] : null,
    };
  };
  try {
    const conversa = document.querySelector('#main');
    if (!conversa) return { situacao: 'sem-conversa' };
    const cabecalho = conversa.querySelector('header');
    // Conta comercial tem o selo "Conta Comercial" num span[title] antes do nome.
    const titulo =
      cabecalho &&
      (cabecalho.querySelector('[data-testid="conversation-info-header-chat-title"]') ||
        cabecalho.querySelector('span[title]') ||
        cabecalho.querySelector('span[dir="auto"]'));
    const nome = titulo ? (titulo.getAttribute('title') || titulo.textContent || '').trim() : '';
    if (!nome) return { situacao: 'falhou' };
    const perfil = await lerPerfil(cabecalho);
    if (perfil && perfil.grupo) return { situacao: 'grupo' };
    // Contato não salvo mostra o número no lugar do nome.
    const nomeEhTelefone = ehTelefone(nome);
    const nomeDoContato = nomeEhTelefone ? null : nome;
    const email = perfil ? perfil.email : null;
    if (perfil && perfil.telefone) {
      return { situacao: 'ok', nome: nomeDoContato, telefone: perfil.telefone, email };
    }
    if (nomeEhTelefone) return { situacao: 'ok', nome: null, telefone: nome, email };
    const doBanco = await lerDoBanco(nome);
    if (!perfil && doBanco.grupo) return { situacao: 'grupo' };
    return { situacao: 'ok', nome, telefone: doBanco.telefone, email };
  } catch {
    return { situacao: 'falhou' };
  }
})()`;

/**
 * Lê a conversa aberta do Google Chat. O endereço fica em `/app/home` com a conversa aberta,
 * então quem diz DM ou space é o `data-group-id` (`dm/...`, `space/...`) da área principal, e o
 * `aria-label` dela é o nome. Grupo sem nome também é `dm/`: mais de dois autores denunciam.
 * Menção (`@Fulano`) também tem `data-member-id`, mas não é autor: fica fora da contagem.
 * O e-mail é o `data-hovercard-id` das mensagens da outra pessoa — sem mensagem dela, fica nulo.
 */
const SCRIPT_DA_LEITURA_DO_CHAT = String.raw`(() => {
  try {
    const principal = document.querySelector('[role="main"][data-group-id]');
    if (!principal) return { situacao: 'sem-conversa' };
    const conversa = principal.getAttribute('data-group-id') || '';
    if (!conversa.startsWith('dm/')) return { situacao: 'grupo' };
    const autores = new Set(
      [...principal.querySelectorAll('[data-member-id^="user/human/"]:not([data-user-mention-type])')].map((e) => e.getAttribute('data-member-id')),
    );
    if (autores.size > 2) return { situacao: 'grupo' };
    const nome = (principal.getAttribute('aria-label') || '').trim();
    if (!nome) return { situacao: 'falhou' };
    const daOutraPessoa = [...principal.querySelectorAll('[data-hovercard-id][data-name]')].find(
      (e) => e.getAttribute('data-name') === nome,
    );
    const achado = daOutraPessoa && /^[\w.+-]+@[\w-]+(?:\.[\w-]+)+$/.exec(daOutraPessoa.getAttribute('data-hovercard-id') || '');
    return { situacao: 'ok', nome, telefone: null, email: achado ? achado[0] : null };
  } catch {
    return { situacao: 'falhou' };
  }
})()`;

export type SituacaoDaLeituraDoContato = 'ok' | 'sem-conversa' | 'grupo' | 'falhou';

export interface ContatoDaConversa {
  situacao: SituacaoDaLeituraDoContato;
  nome: string | null;
  telefone: string | null;
  email: string | null;
}

/** Quando mais de um frame responde, vale o que tem mais informação sobre a conversa. */
const PRIORIDADE_DA_LEITURA: SituacaoDaLeituraDoContato[] = [
  'ok',
  'grupo',
  'falhou',
  'sem-conversa',
];

const CODIGO_DO_BRASIL = '55';
const DIGITOS_DO_DDD = 2;
const DIGITOS_DO_CELULAR = 9;
const DIGITOS_DO_FIXO = 8;

/** Só dígitos vira o formato que o WhatsApp mostra; texto já formatado segue como veio. */
function formatarTelefone(telefone: string | null): string | null {
  if (!telefone || !/^\d+$/.test(telefone)) return telefone;
  const nacional = telefone.slice(CODIGO_DO_BRASIL.length);
  const ehBrasil =
    telefone.startsWith(CODIGO_DO_BRASIL) &&
    [DIGITOS_DO_FIXO, DIGITOS_DO_CELULAR].includes(nacional.length - DIGITOS_DO_DDD);
  if (!ehBrasil) return `+${telefone}`;
  const ddd = nacional.slice(0, DIGITOS_DO_DDD);
  const numero = nacional.slice(DIGITOS_DO_DDD);
  const corte = numero.length - 4;
  return `+${CODIGO_DO_BRASIL} ${ddd} ${numero.slice(0, corte)}-${numero.slice(corte)}`;
}

function textoOuNulo(valor: unknown): string | null {
  return typeof valor === 'string' && valor.trim() ? valor.trim() : null;
}

function leituraValida(valor: unknown): ContatoDaConversa | null {
  const leitura = valor as Partial<ContatoDaConversa> | null;
  if (!leitura || !PRIORIDADE_DA_LEITURA.includes(leitura.situacao as SituacaoDaLeituraDoContato)) {
    return null;
  }
  return {
    situacao: leitura.situacao as SituacaoDaLeituraDoContato,
    nome: textoOuNulo(leitura.nome),
    telefone: formatarTelefone(textoOuNulo(leitura.telefone)),
    email: textoOuNulo(leitura.email),
  };
}

/**
 * Caminho de uma sala do Meet: o código `abc-defg-hij` (também sob `/meet/`, que é por onde a
 * reunião instantânea chega), o `new` da "Nova reunião" e o
 * `lookup/…` por onde o Google às vezes chega à sala. A página inicial fica de fora.
 */
const CAMINHO_DE_SALA_DO_MEET = /^\/(?:meet\/)?(?:[a-z]{3}-[a-z]{4}-[a-z]{3}|new|lookup\/[^/]+)$/;

/** Sala do Meet do endereço (o caminho, que identifica a reunião), ou `null` se não for uma. */
function salaDoMeet(url: string): string | null {
  let endereco: URL;
  try {
    endereco = new URL(url);
  } catch {
    return null;
  }
  if (endereco.protocol !== 'https:' || endereco.hostname !== HOST_DO_MEET) return null;
  const caminho = endereco.pathname.replace(/\/$/, '').toLowerCase();
  if (!CAMINHO_DE_SALA_DO_MEET.test(caminho)) return null;
  // `/meet/abc-defg-hij` e `/abc-defg-hij` são a mesma sala.
  return caminho.replace(/^\/meet\//, '/');
}

/**
 * O WhatsApp Web lê o user agent e recusa ("funciona no Google Chrome 100 ou posterior")
 * quando há um produto entre o `(KHTML, like Gecko)` e o `Chrome/` — é onde o Chromium
 * põe o nome do app, sem os espaços.
 */
function userAgentDeNavegador(padrao: string): string {
  return padrao.replace(/\(KHTML, like Gecko\).*?Chrome\//, '(KHTML, like Gecko) Chrome/');
}

/** Texto sem o padrão (nada não lido, ou página ainda carregando) conta como zero. */
function quantidadeNoTexto(padrao: RegExp, texto: string): number {
  const encontrado = padrao.exec(texto);
  return encontrado ? Number(encontrado[1]) : 0;
}

/** Um e-mail não lido como o feed Atom do Gmail o descreve. */
interface MensagemDoFeed {
  id: string;
  autor: string;
  assunto: string;
}

/**
 * Chegando vários e-mails de uma vez (volta de um período offline), mostra alguns e
 * resume o resto numa notificação só, em vez de encher o canto da tela.
 */
const LIMITE_DE_NOTIFICACOES_POR_CONSULTA = 3;

/** Maior código Unicode válido: acima disso `String.fromCodePoint` lança erro. */
const MAIOR_CODIGO_UNICODE = 0x10ffff;

const ENTIDADES_XML: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

function decodificarEntidade(inteira: string, codigo: string): string {
  if (!codigo.startsWith('#')) return ENTIDADES_XML[codigo] ?? inteira;
  const hexadecimal = codigo[1]?.toLowerCase() === 'x';
  const numero = parseInt(codigo.slice(hexadecimal ? 2 : 1), hexadecimal ? 16 : 10);
  if (Number.isNaN(numero) || numero > MAIOR_CODIGO_UNICODE) return inteira;
  return String.fromCodePoint(numero);
}

function decodificarXml(texto: string): string {
  return texto.replace(/&(#x?[\da-f]+|\w+);/gi, decodificarEntidade);
}

function conteudoDaTag(xml: string, tag: string): string {
  const encontrado = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(xml);
  return encontrado ? decodificarXml(encontrado[1].trim()) : '';
}

/** O `<name>` que existe na entrada é o do remetente (`<author><name>`). */
function mensagensDoFeed(xml: string): MensagemDoFeed[] {
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)]
    .map(([, entrada]) => ({
      id: conteudoDaTag(entrada, 'id'),
      autor: conteudoDaTag(entrada, 'name'),
      assunto: conteudoDaTag(entrada, 'title'),
    }))
    .filter((mensagem) => mensagem.id);
}

/** O favicon só diz se há não lidas: o contador do botão vira um ponto, sem número. */
function temContagemExata(servico: ServicoComunicacao): boolean {
  return SERVICOS_COMUNICACAO[servico].sinal.origem !== 'favicon';
}

/**
 * Abrir um e-mail muda o título antes de o Gmail registrar a leitura no servidor: a
 * consulta imediata ainda vê o e-mail como não lido. A segunda, depois desta espera, vê.
 */
const ESPERA_DA_RELEITURA_DO_FEED_MS = 3_000;

/**
 * Espera entre a janela abrir e os serviços carregarem sozinhos: o Painel e o login
 * automático no Sankhya vêm primeiro, sem disputar rede e processador com o WhatsApp.
 */
const ESPERA_PARA_CARREGAR_AO_ABRIR_MS = 5_000;

/** Tecla ou clique: só isso é ação da pessoa. Passar o mouse por cima de uma guia não é. */
const ENTRADAS_DO_USUARIO = new Set(['mouseDown', 'rawKeyDown', 'keyDown']);

/**
 * Guia que navegou há menos que isso e levou o foco foi ela mesma (o Experience caindo no
 * login), não um clique fora do painel.
 */
const JANELA_DE_FOCO_POR_NAVEGACAO_MS = 3_000;

/**
 * Escolhas do menu da engrenagem da barra lateral.
 *
 * `carregarAoAbrir` vem desligado: o WhatsApp Web logado passa de 600 MB, e ninguém deve
 * pagar isso sem pedir.
 */
interface PreferenciasDaComunicacao {
  desabilitados: ServicoComunicacao[];
  carregarAoAbrir: boolean;
}

/** Onde as escolhas do menu da barra lateral sobrevivem ao fechamento do aplicativo. */
function arquivoServicos(): string {
  return join(app.getPath('userData'), 'comunicacao.json');
}

function lerPreferencias(): PreferenciasDaComunicacao {
  try {
    const dados = JSON.parse(readFileSync(arquivoServicos(), 'utf8')) as {
      desabilitados?: unknown;
      carregarAoAbrir?: unknown;
    };
    const desabilitados = Array.isArray(dados.desabilitados)
      ? dados.desabilitados.filter(
          (servico): servico is ServicoComunicacao =>
            typeof servico === 'string' && ehServicoComunicacao(servico),
        )
      : [];
    return { desabilitados, carregarAoAbrir: dados.carregarAoAbrir === true };
  } catch {
    // Primeira execução, ou arquivo corrompido: todos os serviços habilitados.
    return { desabilitados: [], carregarAoAbrir: false };
  }
}

function gravarPreferencias(preferencias: PreferenciasDaComunicacao): void {
  try {
    writeFileSync(arquivoServicos(), JSON.stringify(preferencias, null, 2), 'utf8');
  } catch (err) {
    // Preferência de tela não vale travar o aplicativo: a sessão atual respeita a escolha,
    // a próxima abre com o padrão.
    logEvento('comunicacao-servicos-nao-gravados', { erro: (err as Error).message });
  }
}

export class GerenciadorComunicacao {
  readonly #janela: BrowserWindow;
  readonly #paineis = new Map<ServicoComunicacao, WebContentsView>();
  readonly #naoLidas = new Map<ServicoComunicacao, number>();
  readonly #particoesConfiguradas = new Set<string>();
  /** Feed que já falhou: loga a primeira falha, não uma por minuto. */
  readonly #feedsComFalha = new Set<ServicoComunicacao>();
  /** Releitura pendente do feed por serviço: nova mudança de página reinicia a espera. */
  readonly #releiturasDoFeed = new Map<ServicoComunicacao, NodeJS.Timeout>();
  /** E-mails já conhecidos por serviço: o que não estiver aqui na próxima consulta é novo. */
  readonly #mensagensConhecidas = new Map<ServicoComunicacao, Set<string>>();
  /**
   * Referência forte às notificações na tela: sem ela o coletor de lixo pode levar o
   * objeto e, com ele, o clique que abre o painel.
   */
  readonly #notificacoes = new Set<Notification>();
  readonly #desabilitados: Set<ServicoComunicacao>;
  /** Janelas de reunião do Meet abertas, uma por sala. */
  /** Janela da reunião -> sala, gravada na abertura: a URL da janela ainda é vazia nos primeiros ms. */
  readonly #reunioes = new Map<BrowserWindow, string>();
  #carregarAoAbrir: boolean;
  #ativo: ServicoComunicacao | null = null;
  #larguraLateral = 0;
  #alturaTopo = 0;
  #ultimaEntrada: { pagina: Electron.WebContents; momento: number } | null = null;
  readonly #ultimaNavegacao = new WeakMap<Electron.WebContents, number>();

  constructor(janela: BrowserWindow) {
    this.#janela = janela;
    const preferencias = lerPreferencias();
    this.#desabilitados = new Set(preferencias.desabilitados);
    this.#carregarAoAbrir = preferencias.carregarAoAbrir;
    janela.on('focus', () => {
      // O Windows pisca o ícone na barra de tarefas até alguém mandar parar.
      janela.flashFrame(false);
      this.#retomarFocoDoPainel();
    });
    this.#iniciarConsultaDosFeeds();
    this.#registrarEntradasDoUsuario();
  }

  /** Clicar no serviço aberto o esconde; clicar em outro troca um pelo outro. */
  alternar(servico: string): boolean {
    if (!ehServicoComunicacao(servico) || this.#desabilitados.has(servico)) return false;
    if (this.#ativo === servico) {
      this.ocultar('botao-da-barra');
      return true;
    }
    this.#mostrar(servico);
    return true;
  }

  /**
   * Link do Painel que é de um serviço (a conversa do WhatsApp pelo número, o e-mail novo
   * no Gmail) abre no painel dele. Serviço desabilitado fica de fora: o botão do contato
   * não carrega de volta o que foi desligado para poupar memória. Reunião do Meet abre na
   * janela dela mesmo com o botão do Meet desligado: a janela não fica carregada à toa.
   */
  abrirEndereco(url: string): boolean {
    if (salaDoMeet(url)) {
      this.#abrirReuniao(url);
      return true;
    }
    const servico = servicoDoEndereco(url);
    if (!servico || this.#desabilitados.has(servico)) return false;
    logEvento('comunicacao-endereco-aberto', { servico, url: origemSemQuery(url) });
    this.#mostrar(servico, url);
    return true;
  }

  /** Chamado pelas guias do HUB: só uma sala do Meet vira janela, o resto segue com quem chamou. */
  abrirReuniao(url: string): boolean {
    if (!salaDoMeet(url)) return false;
    this.#abrirReuniao(url);
    return true;
  }

  /** Há painel aberto por cima das guias. */
  get aberto(): boolean {
    return this.#ativo !== null;
  }

  /** `origem` só entra no log: mostra o que escondeu o painel quando ninguém clicou nele. */
  ocultar(origem = 'externo'): void {
    if (!this.#ativo) return;
    logEvento('comunicacao-painel-ocultado', {
      servico: this.#ativo,
      origem,
      focoEm: this.#descreverPagina(webContents.getFocusedWebContents()),
      ultimaEntradaEm: this.#descreverPagina(this.#ultimaEntrada?.pagina),
      msDesdeUltimaEntrada: this.#ultimaEntrada ? Date.now() - this.#ultimaEntrada.momento : null,
    });
    this.#paineis.get(this.#ativo)?.setVisible(false);
    this.#definirAtivo(null);
  }

  /**
   * Lê o contato da conversa aberta no painel ativo, ou `null` se o ativo não for o WhatsApp
   * nem o Chat. Nunca lança: falha de leitura volta como `falhou`, para quem chamou avisar.
   */
  async lerContatoDaConversa(): Promise<{
    servico: ServicoComunicacao;
    contato: ContatoDaConversa;
  } | null> {
    const servico = this.#ativo;
    const pagina = servico ? this.#paineis.get(servico)?.webContents : undefined;
    if ((servico !== 'whatsapp' && servico !== 'chat') || !pagina || pagina.isDestroyed())
      return null;
    const script = servico === 'chat' ? SCRIPT_DA_LEITURA_DO_CHAT : SCRIPT_DA_LEITURA_DO_WHATSAPP;
    // Os frames do Chat só se enxergam por aqui: o mesmo script roda em cada um.
    const leituras = await Promise.all(
      pagina.mainFrame.framesInSubtree.map((frame) =>
        frame.executeJavaScript(script).then(leituraValida, (erro: Error) => {
          logEvento('comunicacao-leitura-do-contato-erro', { servico, erro: erro.message });
          return null;
        }),
      ),
    );
    const contato = PRIORIDADE_DA_LEITURA.map((situacao) =>
      leituras.find((leitura) => leitura?.situacao === situacao),
    ).find(Boolean) ?? { situacao: 'falhou', nome: null, telefone: null, email: null };
    logEvento('comunicacao-leitura-do-contato', {
      servico,
      situacao: contato.situacao,
      frames: leituras.length,
      nome: !!contato.nome,
      telefone: !!contato.telefone,
      email: !!contato.email,
    });
    return { servico, contato };
  }

  estadoDosServicos(): EstadoServicoComunicacao[] {
    return SERVICOS.map((servico) => ({ servico, habilitado: !this.#desabilitados.has(servico) }));
  }

  /** Menu da engrenagem, montado com o estado atual — quem o desenha é o `MenuFlutuante`. */
  menuDeServicos(): Menu {
    return Menu.buildFromTemplate([
      {
        label: 'Botões da barra',
        submenu: SERVICOS.map((servico) => ({
          label: SERVICOS_COMUNICACAO[servico].rotulo,
          type: 'checkbox' as const,
          checked: !this.#desabilitados.has(servico),
          click: () => this.#alternarHabilitado(servico),
        })),
      },
      // Submenu só para ganhar título próprio: solta, a caixa pareceria mais um serviço.
      {
        label: 'Ao abrir o HUB SNK',
        submenu: [
          {
            label: 'Carregar WhatsApp e Google Chat',
            type: 'checkbox',
            checked: this.#carregarAoAbrir,
            click: () => this.#alternarCarregarAoAbrir(),
          },
        ],
      },
    ]);
  }

  /** Chamado uma vez, com a janela aberta: carrega os serviços se a escolha estiver ligada. */
  carregarAoAbrirSeEscolhido(): void {
    if (!this.#carregarAoAbrir) return;
    setTimeout(() => this.#carregarEmSegundoPlano(), ESPERA_PARA_CARREGAR_AO_ABRIR_MS);
  }

  definirLarguraLateral(largura: number): void {
    this.#larguraLateral = Math.max(0, Math.round(largura || 0));
    this.reposicionar();
  }

  definirAlturaTopo(altura: number): void {
    this.#alturaTopo = Math.max(0, Math.round(altura || 0));
    this.reposicionar();
  }

  reposicionar(): void {
    const limites = this.#limitesDoPainel();
    for (const painel of this.#paineis.values()) painel.setBounds(limites);
  }

  #alternarHabilitado(servico: ServicoComunicacao): void {
    if (this.#desabilitados.delete(servico)) {
      logEvento('comunicacao-servico-habilitado', { servico });
      this.#consultarFeed(servico);
    } else {
      this.#desabilitados.add(servico);
      this.#descarregar(servico);
      logEvento('comunicacao-servico-desabilitado', { servico });
    }
    this.#gravarPreferencias();
    this.#janela.webContents.send('comunicacao:servicos', this.estadoDosServicos());
  }

  /** Ligar já carrega, sem esperar a próxima abertura. Desligar não descarrega nada. */
  #alternarCarregarAoAbrir(): void {
    this.#carregarAoAbrir = !this.#carregarAoAbrir;
    this.#gravarPreferencias();
    logEvento('comunicacao-carregar-ao-abrir', { ligado: this.#carregarAoAbrir });
    if (this.#carregarAoAbrir) this.#carregarEmSegundoPlano();
  }

  #gravarPreferencias(): void {
    gravarPreferencias({
      desabilitados: [...this.#desabilitados],
      carregarAoAbrir: this.#carregarAoAbrir,
    });
  }

  /**
   * Carrega escondidos os serviços habilitados que avisam pela página, como o painel fica
   * depois de aberto e fechado uma vez. O Gmail fica de fora: o feed já avisa do e-mail
   * novo sem a página, e carregá-la só gastaria memória.
   */
  #carregarEmSegundoPlano(): void {
    for (const servico of SERVICOS) {
      if (this.#desabilitados.has(servico) || this.#paineis.has(servico)) continue;
      const { sinal } = SERVICOS_COMUNICACAO[servico];
      if (sinal.origem === 'feed' || sinal.origem === 'nenhum') continue;
      const painel = this.#criarPainel(servico);
      this.#janela.contentView.addChildView(painel);
      painel.setBounds(this.#limitesDoPainel());
      painel.setVisible(false);
      logEvento('comunicacao-carregado-em-segundo-plano', { servico });
    }
  }

  /**
   * Fecha a página do serviço: sem ela, nada dele roda nem ocupa memória. O feed também
   * para — a consulta periódica pula serviço desabilitado.
   */
  #descarregar(servico: ServicoComunicacao): void {
    if (this.#ativo === servico) this.ocultar('servico-desabilitado');
    this.#esquecerNaoLidas(servico);
    const painel = this.#paineis.get(servico);
    if (!painel) return;
    this.#paineis.delete(servico);
    this.#janela.contentView.removeChildView(painel);
    painel.webContents.close();
  }

  /** `endereco`: página a abrir no serviço; sem ele, o painel volta como estava. */
  /**
   * Página destruída por fora (ela mesma se fechou, o processo caiu): sem esquecê-la, o
   * botão da barra tentaria mostrar a página morta e nada apareceria. O próximo clique
   * cria o painel de novo. O `#descarregar` já tira o painel do mapa antes de fechá-lo.
   */
  #esquecerPainel(servico: ServicoComunicacao, painel: WebContentsView): void {
    // No fechamento do HUB a janela morre antes dos painéis: não há mais o que atualizar.
    if (this.#janela.isDestroyed()) return;
    if (this.#paineis.get(servico) !== painel) return;
    this.#paineis.delete(servico);
    this.#janela.contentView.removeChildView(painel);
    this.#esquecerNaoLidas(servico);
    if (this.#ativo === servico) this.#definirAtivo(null);
    logEvento('comunicacao-painel-destruido', { servico });
  }

  #mostrar(servico: ServicoComunicacao, endereco?: string): void {
    if (this.#ativo) this.#paineis.get(this.#ativo)?.setVisible(false);
    const existente = this.#paineis.get(servico);
    if (existente && endereco) void existente.webContents.loadURL(endereco);
    const painel = existente ?? this.#criarPainel(servico, endereco);
    // Readicionar leva a view para o topo: uma guia de cliente aberta depois do painel
    // ficaria por cima dele.
    this.#janela.contentView.addChildView(painel);
    painel.setBounds(this.#limitesDoPainel());
    painel.setVisible(true);
    // Com o foco no painel, o clique numa guia dispara o `blur` que o esconde.
    painel.webContents.focus();
    this.#definirAtivo(servico);
  }

  /**
   * Reunião numa janela própria, ao lado do HUB: a chamada não cabe num painel que some ao
   * clicar numa guia. Uma janela por sala; a sala que já está aberta só vem para a frente.
   * O título acompanha o da página, que traz o código da reunião.
   */
  #abrirReuniao(endereco: string): void {
    const sala = salaDoMeet(endereco);
    const existente = [...this.#reunioes].find(
      ([janela, salaDaJanela]) =>
        !janela.isDestroyed() &&
        (salaDaJanela === sala || salaDoMeet(janela.webContents.getURL()) === sala),
    )?.[0];
    if (existente) {
      if (existente.isMinimized()) existente.restore();
      existente.show();
      existente.focus();
      return;
    }
    const { particao, rotulo } = SERVICOS_COMUNICACAO.meet;
    this.#prepararParticao(particao);
    const nova = new BrowserWindow({
      width: 1100,
      height: 760,
      title: rotulo,
      icon: ICONE,
      autoHideMenuBar: true,
      webPreferences: {
        partition: particao,
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        webSecurity: true,
      },
    });
    nova.setMenuBarVisibility(false);
    nova.webContents.on('dom-ready', () => {
      nova.webContents
        .executeJavaScript(SCRIPT_DO_CANCELAMENTO_DA_APRESENTACAO)
        .catch((erro: Error) => {
          logEvento('comunicacao-cancelamento-nao-convertido', { erro: erro.message });
        });
    });
    // Link aberto de dentro da chamada não pode tomar o lugar dela: outra sala ganha a
    // janela dela, e o resto vai para o navegador do sistema.
    nova.webContents.setWindowOpenHandler(({ url: alvo }) => {
      if (salaDoMeet(alvo)) {
        this.#abrirReuniao(alvo);
      } else if (ehEnderecoWeb(alvo)) {
        void shell.openExternal(alvo);
      }
      return { action: 'deny' };
    });
    acompanharCarga(nova.webContents, { nome: () => rotulo });
    nova.on('closed', () => this.#reunioes.delete(nova));
    void nova.loadURL(endereco);
    // `/new` vira outra sala quando o Meet redireciona: não serve para reconhecer duplicata.
    this.#reunioes.set(nova, sala === '/new' ? '' : (sala ?? ''));
    logEvento('comunicacao-reuniao-aberta', { url: origemSemQuery(endereco) });
  }

  /**
   * Entrar numa reunião pelo painel (link da Agenda, do Gmail, a "Nova reunião" do Meet)
   * abre a sala na janela dela, e o painel volta à página inicial do serviço.
   */
  #desviarReunioesParaJanela(servico: ServicoComunicacao, painel: WebContentsView): void {
    // A página já se preparou para entrar na sala: com a navegação cancelada, o Meet fica no
    // "Participando…" travando a lista; com a troca de endereço feita pela própria página
    // (pushState), que não se cancela, voltar no histórico entraria na chamada por baixo da
    // janela dela. Recarregar a página inicial descarta os dois.
    const levarParaJanela = (url: string) => {
      void painel.webContents.loadURL(SERVICOS_COMUNICACAO[servico].url);
      this.#abrirReuniao(url);
    };
    const desviar = (evento: Electron.Event<{ url: string }>) => {
      if (!salaDoMeet(evento.url)) return;
      evento.preventDefault();
      levarParaJanela(evento.url);
    };
    painel.webContents.on('will-navigate', desviar);
    painel.webContents.on('will-redirect', desviar);
    painel.webContents.on('did-navigate-in-page', (_e, url, principal) => {
      if (!principal || !salaDoMeet(url)) return;
      levarParaJanela(url);
    });
    // Rede de segurança: a sala pode chegar por caminhos que os três eventos acima não pegam
    // (navegação iniciada pela própria página, troca de endereço sem evento de "navegou").
    // O desvio repetido cai na janela da sala que já está aberta.
    painel.webContents.on('did-start-navigation', (detalhes) => {
      if (!detalhes.isMainFrame) return;
      logEvento('comunicacao-navegacao', {
        servico,
        url: origemSemQuery(detalhes.url),
        mesmoDocumento: detalhes.isSameDocument,
      });
      if (salaDoMeet(detalhes.url)) levarParaJanela(detalhes.url);
    });
    painel.webContents.on('did-navigate', (_e, url) => {
      if (salaDoMeet(url)) levarParaJanela(url);
    });
  }

  #criarPainel(
    servico: ServicoComunicacao,
    endereco = SERVICOS_COMUNICACAO[servico].url,
  ): WebContentsView {
    const { particao } = SERVICOS_COMUNICACAO[servico];
    this.#prepararParticao(particao);
    const painel = new WebContentsView({
      webPreferences: {
        partition: particao,
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        webSecurity: true,
        // Nenhum preload: zero bridge para conteúdo de fora, como nas guias remotas.
      },
    });
    painel.webContents.setWindowOpenHandler(({ url: alvo }) =>
      this.#tratarJanelaNova(servico, painel, alvo),
    );
    painel.webContents.on('blur', () => this.#ocultarSeOFocoFoiParaUmaGuia(painel));
    this.#desviarReunioesParaJanela(servico, painel);
    this.#observarSinalDaPagina(servico, painel);
    this.#ouvirCliquesNasNotificacoes(servico, painel);
    this.#trocarFechamentoDaPagina(servico, painel);
    painel.webContents.on('destroyed', () => this.#esquecerPainel(servico, painel));
    painel.webContents.on('did-fail-load', (_e, codigo, descricao, alvo) => {
      logEvento('comunicacao-falha-carregar', {
        servico,
        codigo,
        descricao,
        url: origemSemQuery(alvo),
      });
    });
    // Sem rede ou com o serviço fora do ar, a página do shell explica e tenta de novo.
    acompanharCarga(painel.webContents, { nome: () => SERVICOS_COMUNICACAO[servico].rotulo });
    painel.webContents.loadURL(endereco);
    this.#paineis.set(servico, painel);
    logEvento('comunicacao-painel-criado', { servico });
    return painel;
  }

  #observarSinalDaPagina(servico: ServicoComunicacao, painel: WebContentsView): void {
    const { sinal } = SERVICOS_COMUNICACAO[servico];
    if (sinal.origem === 'nenhum') return;
    if (sinal.origem === 'titulo') {
      painel.webContents.on('page-title-updated', (_e, titulo) =>
        this.#definirNaoLidas(servico, quantidadeNoTexto(sinal.padrao, titulo)),
      );
      return;
    }
    if (sinal.origem === 'favicon') {
      painel.webContents.on('page-favicon-updated', (_e, icones) =>
        this.#definirNaoLidas(servico, icones.some((icone) => sinal.padrao.test(icone)) ? 1 : 0),
      );
      return;
    }
    // Ler um e-mail muda o título: com a página aberta, a consulta não espera o minuto.
    const consultarAgoraEDepois = () => {
      this.#consultarFeed(servico);
      clearTimeout(this.#releiturasDoFeed.get(servico));
      this.#releiturasDoFeed.set(
        servico,
        setTimeout(() => this.#consultarFeed(servico), ESPERA_DA_RELEITURA_DO_FEED_MS),
      );
    };
    painel.webContents.on('page-title-updated', consultarAgoraEDepois);
    painel.webContents.on('did-navigate-in-page', consultarAgoraEDepois);
  }

  #iniciarConsultaDosFeeds(): void {
    for (const servico of SERVICOS) {
      const { sinal } = SERVICOS_COMUNICACAO[servico];
      if (sinal.origem !== 'feed') continue;
      this.#consultarFeed(servico);
      setInterval(() => this.#consultarFeed(servico), sinal.intervaloMs);
    }
  }

  /** Sem login na sessão o Google devolve a página de entrada, sem `fullcount`: só loga. */
  #consultarFeed(servico: ServicoComunicacao): void {
    const { sinal, particao } = SERVICOS_COMUNICACAO[servico];
    if (sinal.origem !== 'feed' || this.#desabilitados.has(servico)) return;
    this.#prepararParticao(particao);
    void session
      .fromPartition(particao)
      .fetch(sinal.url)
      .then(async (resposta) => {
        const corpo = await resposta.text();
        if (!resposta.ok || !sinal.padrao.test(corpo)) {
          this.#registrarFalhaDoFeed(servico, `status ${resposta.status}`);
          return;
        }
        this.#feedsComFalha.delete(servico);
        this.#notificarMensagensNovas(servico, mensagensDoFeed(corpo));
        this.#definirNaoLidas(servico, quantidadeNoTexto(sinal.padrao, corpo));
      })
      .catch((err: Error) => this.#registrarFalhaDoFeed(servico, err.message));
  }

  /**
   * A primeira consulta só aprende o que já estava na caixa. Com o serviço na tela não há
   * o que avisar: você já está vendo.
   */
  #notificarMensagensNovas(servico: ServicoComunicacao, mensagens: MensagemDoFeed[]): void {
    const conhecidas = this.#mensagensConhecidas.get(servico);
    this.#mensagensConhecidas.set(servico, new Set(mensagens.map((mensagem) => mensagem.id)));
    if (!conhecidas || this.#estaSendoVisto(servico)) return;
    const novas = mensagens.filter((mensagem) => !conhecidas.has(mensagem.id));
    const { rotulo } = SERVICOS_COMUNICACAO[servico];
    for (const { autor, assunto } of novas.slice(0, LIMITE_DE_NOTIFICACOES_POR_CONSULTA)) {
      // O topo da notificação é o nome do app (HUB SNK): o serviço vai no título.
      const titulo = autor ? `${rotulo} · ${autor}` : rotulo;
      this.#mostrarNotificacao(servico, titulo, assunto || '(sem assunto)');
    }
    const restantes = novas.length - LIMITE_DE_NOTIFICACOES_POR_CONSULTA;
    if (restantes > 0) {
      this.#mostrarNotificacao(servico, rotulo, `E mais ${restantes} e-mail(s) novo(s)`);
    }
  }

  /** Sem som: quem toca é a barra, no mesmo aviso que faz o ícone piscar. */
  #mostrarNotificacao(servico: ServicoComunicacao, titulo: string, corpo: string): void {
    if (!Notification.isSupported()) return;
    const notificacao = new Notification({ title: titulo, body: corpo, icon: ICONE, silent: true });
    this.#notificacoes.add(notificacao);
    notificacao.on('click', () => {
      this.#notificacoes.delete(notificacao);
      this.#abrirPelaNotificacao(servico);
    });
    notificacao.on('close', () => this.#notificacoes.delete(notificacao));
    notificacao.show();
    logEvento('comunicacao-notificacao-mostrada', { servico });
  }

  #abrirPelaNotificacao(servico: ServicoComunicacao): void {
    if (this.#janela.isMinimized()) this.#janela.restore();
    this.#janela.show();
    this.#janela.focus();
    if (this.#desabilitados.has(servico) || this.#ativo === servico) return;
    this.#mostrar(servico);
  }

  #registrarFalhaDoFeed(servico: ServicoComunicacao, motivo: string): void {
    if (this.#feedsComFalha.has(servico)) return;
    this.#feedsComFalha.add(servico);
    logEvento('comunicacao-feed-indisponivel', { servico, motivo });
  }

  /**
   * A primeira leitura só mostra o que já estava pendente: tocar ao abrir o app, com
   * e-mails de ontem na caixa, seria alarme falso. No WhatsApp a contagem é de conversas:
   * mensagem nova numa conversa que já estava não lida não aumenta o número.
   */
  #definirNaoLidas(servico: ServicoComunicacao, quantidade: number): void {
    const anterior = this.#naoLidas.get(servico);
    if (quantidade === anterior) return;
    this.#naoLidas.set(servico, quantidade);
    this.#enviarNaoLidas(servico, quantidade);
    const aumentou = anterior !== undefined && quantidade > anterior;
    if (aumentou && !this.#estaSendoVisto(servico)) this.#avisarMensagemNova(servico);
  }

  /** Reabilitar volta à primeira leitura, sem tocar pelo que acumulou no meio tempo. */
  #esquecerNaoLidas(servico: ServicoComunicacao): void {
    this.#mensagensConhecidas.delete(servico);
    if (!this.#naoLidas.delete(servico)) return;
    this.#enviarNaoLidas(servico, 0);
  }

  #enviarNaoLidas(servico: ServicoComunicacao, quantidade: number): void {
    this.#janela.webContents.send('comunicacao:naoLidas', {
      servico,
      quantidade,
      exata: temContagemExata(servico),
    });
  }

  #estaSendoVisto(servico: ServicoComunicacao): boolean {
    return this.#ativo === servico && janelaEmUso(this.#janela);
  }

  #avisarMensagemNova(servico: ServicoComunicacao): void {
    if (SERVICOS_COMUNICACAO[servico].tocarSom) {
      this.#janela.webContents.send('comunicacao:mensagemNova', servico);
    }
    if (!janelaEmUso(this.#janela)) this.#janela.flashFrame(true);
    logEvento('comunicacao-mensagem-nova', { servico });
  }

  /** Gmail e Chat dividem a partição: a sessão é configurada uma vez só. */
  #prepararParticao(particao: string): void {
    if (this.#particoesConfiguradas.has(particao)) return;
    this.#particoesConfiguradas.add(particao);
    const sessao = session.fromPartition(particao);
    sessao.setUserAgent(userAgentDeNavegador(sessao.getUserAgent()));
    sessao.setPermissionRequestHandler((_wc, permissao, responder) => {
      const concedida = PERMISSOES_COMUNICACAO.has(permissao);
      if (!concedida) logEvento('comunicacao-permissao-negada', { particao, permissao });
      responder(concedida);
    });
    // Sem este handler o Electron recusa o getDisplayMedia, e o Meet acusa erro ao apresentar.
    // No Windows não há seletor do sistema: uma janela própria lista telas e janelas com miniatura.
    sessao.setDisplayMediaRequestHandler((pedido, responder) => {
      const origem = pedido.frame ? webContents.fromFrame(pedido.frame) : null;
      const janelaDaReuniao = origem ? BrowserWindow.fromWebContents(origem) : null;
      // `null` recusa o pedido: o Meet recebe "permissão negada", como ao cancelar no Chrome.
      const recusar = () => responder(null);
      escolherFonteDeTela(janelaDaReuniao, pedido.audioRequested)
        .then((escolha) => {
          if (!escolha) return recusar();
          responder(
            escolha.comAudio
              ? { video: escolha.fonte, audio: 'loopback' }
              : { video: escolha.fonte },
          );
          logEvento('comunicacao-tela-compartilhada', { particao });
        })
        .catch((erro: Error) => {
          logEvento('comunicacao-seletor-de-tela-falhou', { particao, erro: erro.message });
          recusar();
        });
    });
  }

  #trocarFechamentoDaPagina(servico: ServicoComunicacao, painel: WebContentsView): void {
    const script = scriptQueTrocaOFechamento(SERVICOS_COMUNICACAO[servico].url);
    painel.webContents.on('dom-ready', () => {
      painel.webContents.executeJavaScript(script).catch((erro: Error) => {
        logEvento('comunicacao-fechamento-nao-trocado', { servico, erro: erro.message });
      });
    });
  }

  /** A cada página carregada, converte as notificações e escuta o clique nelas. */
  #ouvirCliquesNasNotificacoes(servico: ServicoComunicacao, painel: WebContentsView): void {
    painel.webContents.on('dom-ready', () => {
      painel.webContents.executeJavaScript(SCRIPT_DAS_NOTIFICACOES).catch((erro: Error) => {
        logEvento('comunicacao-notificacoes-nao-convertidas', { servico, erro: erro.message });
      });
    });
    painel.webContents.on('console-message', (evento) => {
      if (evento.message !== MARCADOR_DA_NOTIFICACAO_CLICADA) return;
      logEvento('comunicacao-notificacao-da-pagina-clicada', { servico });
      this.#abrirPelaNotificacao(servico);
    });
  }

  /**
   * Reunião do Meet abre na janela dela. Login do Google e páginas do próprio serviço
   * continuam no painel. Link de mensagem ou de e-mail abre no navegador do sistema: uma
   * janela filha aqui ficaria perdida atrás da janela principal.
   */
  #tratarJanelaNova(
    servico: ServicoComunicacao,
    painel: WebContentsView,
    alvo: string,
  ): Electron.WindowOpenHandlerResponse {
    if (salaDoMeet(alvo)) {
      this.#abrirReuniao(alvo);
      return { action: 'deny' };
    }
    if (ehHostInterno(alvo)) {
      logEvento('comunicacao-janela-no-painel', { servico, alvo: origemSemQuery(alvo) });
      void painel.webContents.loadURL(alvo);
      return { action: 'deny' };
    }
    if (!ehEnderecoWeb(alvo)) {
      logEvento('comunicacao-link-recusado', { servico, alvo: origemSemQuery(alvo) });
      return { action: 'deny' };
    }
    logEvento('comunicacao-link-externo', { servico, alvo: origemSemQuery(alvo) });
    void shell.openExternal(alvo);
    return { action: 'deny' };
  }

  /**
   * Clique fora do painel. Numa guia (outra `WebContentsView`) o processo principal não
   * enxerga o mouse, só a troca de foco. Foco que foi para a própria janela (barra lateral
   * ou de guias) fica com o `renderer.js`, que sabe se o clique foi num botão da barra; e
   * janela sem foco (Alt+Tab) não é clique fora.
   */
  #ocultarSeOFocoFoiParaUmaGuia(painel: WebContentsView): void {
    // O `blur` chega antes de o destino receber o foco: só no próximo tick dá para saber
    // quem ficou com ele.
    setImmediate(() => {
      if (!this.#ativo || this.#paineis.get(this.#ativo) !== painel) return;
      if (!this.#focoEstaNumaGuia(painel)) return;
      // Guia que navega sozinha (o Experience caindo no login) também leva o foco. O clique
      // dentro do ERP nem sempre chega como `input-event` (telas ficam em iframes), então
      // vale como clique fora a guia que recebeu a última entrada ou que não navegou agora.
      const focado = webContents.getFocusedWebContents();
      if (this.#ultimaEntrada?.pagina === focado || !this.#navegouAgora(focado)) {
        this.ocultar('blur-foco-na-guia');
        return;
      }
      logEvento('comunicacao-foco-roubado', {
        servico: this.#ativo,
        focoEm: this.#descreverPagina(focado),
        ultimaEntradaEm: this.#descreverPagina(this.#ultimaEntrada?.pagina),
      });
      painel.webContents.focus();
    });
  }

  /**
   * Guarda a última tecla ou clique em qualquer página do aplicativo. Sem isso, o log de
   * quem escondeu o painel não separa o clique numa guia do foco roubado sem ninguém mexer.
   */
  #registrarEntradasDoUsuario(): void {
    const ouvir = (pagina: Electron.WebContents) => {
      pagina.on('input-event', (_e, entrada) => {
        if (!ENTRADAS_DO_USUARIO.has(entrada.type)) return;
        this.#ultimaEntrada = { pagina, momento: Date.now() };
      });
      pagina.on('did-start-navigation', (detalhes) => {
        if (detalhes.isMainFrame) this.#ultimaNavegacao.set(pagina, Date.now());
      });
    };
    webContents.getAllWebContents().forEach(ouvir);
    app.on('web-contents-created', (_e, pagina) => ouvir(pagina));
  }

  #navegouAgora(pagina: Electron.WebContents | null): boolean {
    if (!pagina) return false;
    const momento = this.#ultimaNavegacao.get(pagina);
    return momento !== undefined && Date.now() - momento < JANELA_DE_FOCO_POR_NAVEGACAO_MS;
  }

  /** Origem (sem query) da página, para o log de quem escondeu o painel. */
  #descreverPagina(pagina: Electron.WebContents | null | undefined): string | null {
    if (!pagina || pagina.isDestroyed()) return null;
    if (pagina === this.#janela.webContents) return 'barra-do-hub';
    return origemSemQuery(pagina.getURL());
  }

  /** Foco dentro da janela, mas fora do painel e da barra: está numa guia. */
  #focoEstaNumaGuia(painel: WebContentsView): boolean {
    if (!this.#janela.isFocused()) return false;
    const focado = webContents.getFocusedWebContents();
    return Boolean(focado) && focado !== painel.webContents && focado !== this.#janela.webContents;
  }

  /**
   * Volta ao HUB SNK vindo de outro programa. O Windows devolve o foco à barra de guias, e
   * não ao painel: sem o foco nele, o clique seguinte numa guia não dispararia o `blur` que
   * o recolhe. Se o clique que reativou a janela já caiu numa guia, recolhe aqui mesmo.
   */
  #retomarFocoDoPainel(): void {
    // A janela avisa que ganhou o foco antes de ele chegar a uma das páginas dela.
    setImmediate(() => {
      const painel = this.#ativo ? this.#paineis.get(this.#ativo) : undefined;
      if (!painel) return;
      if (this.#focoEstaNumaGuia(painel)) {
        this.ocultar('retomar-foco-na-guia');
        return;
      }
      painel.webContents.focus();
    });
  }

  /** Abaixo da barra de guias, que continua visível com o painel aberto. */
  #limitesDoPainel(): Electron.Rectangle {
    const [largura, altura] = this.#janela.getContentSize();
    const disponivel = Math.max(0, largura - this.#larguraLateral);
    const fracaoDaTela = Math.round(largura * FRACAO_LARGURA_PAINEL_COMUNICACAO);
    return {
      x: this.#larguraLateral,
      y: this.#alturaTopo,
      width: Math.min(disponivel, Math.max(LARGURA_MINIMA_PAINEL_COMUNICACAO, fracaoDaTela)),
      height: Math.max(0, altura - this.#alturaTopo),
    };
  }

  #definirAtivo(servico: ServicoComunicacao | null): void {
    this.#ativo = servico;
    this.#janela.webContents.send('comunicacao:ativo', servico);
    logEvento('comunicacao-ativo', { servico });
  }
}
