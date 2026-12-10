/**
 * Sankhya ID (o e-mail, o mesmo para o SankhyaOm e para o Experience, e a senha do Experience) e a sessão
 * de cada um dos dois, guardados pelo cofre do shell desktop (`safeStorage` do Electron)
 * — nunca em texto puro pelo HUB SNK.
 *
 * `revelar()` não tem rota HTTP correspondente, de propósito: cookies e token
 * só existem dentro do backend, para autenticar chamadas server-to-server
 * (`Experience`). A senha, e só ela, vai ao navegador por `revelarSenha()`:
 * a janela de credenciais a mostra, decisão consciente de quem usa o hub.
 */
import type { NovaOcorrencia } from './ocorrencias.ts';
import { ehAcaoDoUsuario } from './acaoDoUsuario.ts';
import { estadoDaConexao, type MotivoDoPedido } from './estadoDaConexao.ts';
import type { ArquivoDaPonte, OpcoesDaPonte, PonteDoDesktop } from './ponteDoDesktop.ts';
import type { SessaoDoDesktop, SessaoEmpurrada } from './sessaoDoDesktop.ts';
import type { PedidoDeAnexo, SolicitacaoBruta } from './solicitacaoServicos.ts';
import { SISTEMAS_SANKHYA, type SistemaSankhya, type StatusCredencial } from '../tipos.ts';

/** O que sai do cofre decriptado. Nunca sai do backend. */
export interface SegredoSankhya {
  usuario: string;
  senha: string;
  /** Cookies serializados como cabeçalho `Cookie`. */
  sessao: string;
  /** JWT do `localStorage` — é o que a API do Experience aceita. */
  token: string;
  /** ISO-8601 do `exp` do JWT, quando há um. */
  expira: string;
}

/** A consulta atravessa o shell, a guia do ERP e o Sankhya — bem além do padrão. */
const TIMEOUT_DAS_CONSULTAS_NA_GUIA_MS = 120_000;
/** A janela do shell espera a pessoa até 5 minutos; o minuto a mais cobre a captura. */
const TIMEOUT_DO_LOGIN_COM_O_USUARIO_MS = 6 * 60_000;
/**
 * A ação do usuário com a sessão caída espera ele entrar na janela de login, e só então a
 * consulta acontece.
 */
const TIMEOUT_DAS_CONSULTAS_DO_USUARIO_MS =
  TIMEOUT_DO_LOGIN_COM_O_USUARIO_MS + TIMEOUT_DAS_CONSULTAS_NA_GUIA_MS;

/**
 * Marca o pedido feito em segundo plano: o shell não abre janela de login para ele (ver
 * `bridgeServer.ts`, no desktop).
 */
const CABECALHO_DE_SEGUNDO_PLANO = { 'x-hub-segundo-plano': '1' };

export interface OpcoesDasCredenciais {
  /**
   * Quem usa é uma tarefa em segundo plano (o alerta da agenda): com a sessão caída, a
   * consulta falha em vez de abrir a janela de login para o usuário.
   */
  segundoPlano?: boolean;
}

/** O que o shell devolve nas rotas de credencial, sem o `sistema`. */
type RespostaCredencial = Pick<
  StatusCredencial,
  'usuario' | 'definido' | 'aviso' | 'sessaoCapturada' | 'sessaoExpiraEm'
> & {
  /** Motivo do pedido ao usuário em aberto no shell; vazio sem pedido. */
  pedido?: MotivoDoPedido;
  /** Vencimento da sessão que o shell conhece (o do Sankhya Pass, no SankhyaOm). */
  venceEm?: string;
};

/** O Sankhya ID sozinho: o que o shell devolve ao gravar e ao remover. */
export type StatusDoSankhyaId = Pick<StatusCredencial, 'usuario' | 'definido' | 'aviso'>;

/** O que a aba ERP devolve das consultas: o JSON do Sankhya, ainda em texto. */
interface ConsultaNaGuia {
  conteudo: string;
}

export function ehSistemaValido(valor: string): valor is SistemaSankhya {
  return (SISTEMAS_SANKHYA as readonly string[]).includes(valor);
}

/**
 * Monta o status campo a campo em vez de espalhar a resposta do shell: ele
 * devolve um `ok` de transporte que não tem nada a ver com o estado da
 * credencial e que acabaria vazando para a API do hub.
 */
function montar(sistema: SistemaSankhya, corpo: RespostaCredencial): StatusCredencial {
  const definido = Boolean(corpo.definido);
  const venceEm = corpo.venceEm ?? '';
  return {
    sistema,
    usuario: corpo.usuario ?? '',
    definido,
    aviso: corpo.aviso ?? '',
    sessaoCapturada: Boolean(corpo.sessaoCapturada),
    sessaoExpiraEm: corpo.sessaoExpiraEm ?? '',
    ...estadoDaConexao({ definido, pedido: corpo.pedido ?? '', venceEm }, new Date()),
    venceEm,
  };
}

export class Credenciais {
  readonly #ponte: PonteDoDesktop;
  readonly #sessaoDoDesktop: SessaoDoDesktop;
  readonly #segundoPlano: boolean;

  constructor(
    ponte: PonteDoDesktop,
    sessaoDoDesktop: SessaoDoDesktop,
    opcoes: OpcoesDasCredenciais = {},
  ) {
    this.#ponte = ponte;
    this.#sessaoDoDesktop = sessaoDoDesktop;
    this.#segundoPlano = opcoes.segundoPlano ?? false;
  }

  /**
   * Em segundo plano, a sessão caída não chama o usuário: a consulta só falha. É segundo
   * plano tudo o que não veio de um clique marcado pelo painel (`ehAcaoDoUsuario`).
   */
  get emSegundoPlano(): boolean {
    return this.#segundoPlano || !ehAcaoDoUsuario();
  }

  #requisitar<T>(caminho: string, init: RequestInit = {}, opcoes: OpcoesDaPonte = {}): Promise<T> {
    return this.#ponte.requisitar<T>(caminho, this.#marcado(init), opcoes);
  }

  #marcado(init: RequestInit): RequestInit {
    if (!this.emSegundoPlano) return init;
    return { ...init, headers: { ...init.headers, ...CABECALHO_DE_SEGUNDO_PLANO } };
  }

  /** A da consulta na guia: a do usuário espera também o login dele. */
  #opcoesDaConsulta(): OpcoesDaPonte {
    return {
      timeoutMs: this.emSegundoPlano
        ? TIMEOUT_DAS_CONSULTAS_NA_GUIA_MS
        : TIMEOUT_DAS_CONSULTAS_DO_USUARIO_MS,
    };
  }

  /** Shell no ar. Best-effort: alimenta o aviso na tela, nunca lança. */
  async disponivel(): Promise<boolean> {
    try {
      await this.#requisitar('/health');
      return true;
    } catch {
      return false;
    }
  }

  /**
   * O status sempre passa pelo shell, que guarda o pedido ao usuário: é o mesmo estado do
   * sino. A sessão do Experience que o shell empurra vale mais que a do cofre: é a que está
   * em uso, renovada a cada ciclo, e o vencimento dela é o do selo.
   */
  async status(sistema: SistemaSankhya): Promise<StatusCredencial> {
    const corpo = await this.#requisitar<RespostaCredencial>(`/credentials/${sistema}`);
    const sessaoEmpurrada = this.#sessaoDaExperience(sistema);
    const status = montar(sistema, corpo);
    if (sistema === 'sankhya-erp') return status;

    const venceEm = sessaoEmpurrada?.expira ?? '';
    return {
      ...status,
      ...(sessaoEmpurrada
        ? { usuario: sessaoEmpurrada.usuario, sessaoCapturada: true, sessaoExpiraEm: venceEm }
        : {}),
      ...estadoDaConexao(
        { definido: status.definido, pedido: corpo.pedido ?? '', venceEm },
        new Date(),
      ),
      venceEm,
    };
  }

  /**
   * O JWT que o shell lê da guia Experience vale mais que o do cofre: é o da
   * sessão que o usuário está usando agora, renovado a cada ciclo.
   */
  #sessaoDaExperience(sistema: SistemaSankhya): SessaoEmpurrada | undefined {
    return sistema === 'sankhya-experience' ? this.#sessaoDoDesktop.obter() : undefined;
  }

  async gravar(usuario: string, senha: string): Promise<StatusDoSankhyaId> {
    const corpo = await this.#requisitar<StatusDoSankhyaId>('/credentials/id', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ usuario, senha }),
    });
    return this.#statusDoId(corpo);
  }

  /**
   * Tira o Sankhya ID e as sessões dos dois sistemas. A do Experience que o shell empurrou
   * sai junto: sem isso, a tela a mostraria conectada até o próximo ciclo do shell.
   */
  async remover(): Promise<StatusDoSankhyaId> {
    const corpo = await this.#requisitar<StatusDoSankhyaId>('/credentials/id', {
      method: 'DELETE',
    });
    this.#sessaoDoDesktop.limpar();
    return this.#statusDoId(corpo);
  }

  #statusDoId(corpo: StatusDoSankhyaId): StatusDoSankhyaId {
    return {
      usuario: corpo.usuario ?? '',
      definido: Boolean(corpo.definido),
      aviso: corpo.aviso ?? '',
    };
  }

  /**
   * A senha guardada no cofre, e nada mais — nem a sessão empurrada do
   * Experience, que não tem senha, serve aqui.
   */
  async revelarSenha(): Promise<string> {
    const segredo = await this.#requisitar<SegredoSankhya>('/credentials/id/reveal');
    return segredo.senha ?? '';
  }

  /**
   * Tudo em claro: senha, cookies e o JWT. Uso interno do backend — nunca
   * exponha por rota HTTP nem devolva ao navegador.
   */
  async revelar(sistema: SistemaSankhya): Promise<SegredoSankhya> {
    const sessaoEmpurrada = this.#sessaoDaExperience(sistema);
    if (sessaoEmpurrada) {
      return {
        usuario: sessaoEmpurrada.usuario,
        senha: '',
        sessao: '',
        token: sessaoEmpurrada.token,
        expira: sessaoEmpurrada.expira,
      };
    }

    return this.#requisitar<SegredoSankhya>(`/credentials/${sistema}/reveal`);
  }

  /**
   * Busca a Agenda de Recursos chamando `service.sbr` de DENTRO da aba ERP
   * autenticada do shell — a ACL do Sankhya nega essa chamada quando ela vem de
   * fora do navegador.
   */
  consultarAgendaDeRecursos(de: string, ate: string): Promise<ConsultaNaGuia> {
    return this.#requisitar<ConsultaNaGuia>(
      '/agenda/fetch',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ de, ate }),
      },
      this.#opcoesDaConsulta(),
    );
  }

  /** Negociações de um parceiro do ERP — de onde saem os números de FAP dele. */
  consultarNegociacoesDoParceiro(codParceiro: number): Promise<ConsultaNaGuia> {
    return this.#requisitar<ConsultaNaGuia>(
      '/agenda/negociacoes',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ codParceiro: String(codParceiro) }),
      },
      this.#opcoesDaConsulta(),
    );
  }

  /** Quem está logado no ERP pela janela oculta — o único em nome de quem se lança ocorrência. */
  usuarioDaOcorrencia(): Promise<{ codusu: number; nomeusu: string }> {
    return this.#requisitar<{ codusu: number; nomeusu: string }>(
      '/ocorrencias/usuario',
      { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' },
      this.#opcoesDaConsulta(),
    );
  }

  /**
   * GRAVA no ERP pelo botão "Criar ocorrência". `codusuEsperado` é o CODUSU configurado no
   * hub: o shell recusa se a sessão for de outro usuário.
   */
  criarOcorrencia(
    nova: NovaOcorrencia,
    codusuEsperado: number | null,
  ): Promise<{ mensagem: string }> {
    return this.#requisitar<{ mensagem: string }>(
      '/ocorrencias/criar',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...nova, codusuEsperado }),
      },
      this.#opcoesDaConsulta(),
    );
  }

  /** Solicitação de Serviços (DS) com histórico e anexos — o JSON cru de cada consulta. */
  consultarSolicitacao(codigo: number): Promise<SolicitacaoBruta> {
    return this.#requisitar<SolicitacaoBruta>(
      '/solicitacoes/consultar',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ codigo }),
      },
      this.#opcoesDaConsulta(),
    );
  }

  /** Arquivo de um anexo da DS, em fluxo: vídeo de dezenas de MB não cabe num JSON. */
  baixarAnexoDaSolicitacao(pedido: PedidoDeAnexo): Promise<ArquivoDaPonte> {
    return this.#ponte.requisitarArquivo(
      '/solicitacoes/anexo',
      this.#marcado({
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(pedido),
      }),
      this.#opcoesDaConsulta(),
    );
  }

  /**
   * Abre no shell a janela de login do sistema e espera o usuário terminar nela: o Google e
   * o código do app autenticador no SankhyaOm, o código por e-mail no Experience. Com
   * `renovar`, o shell descarta a sessão atual antes, para a nova vir com prazo novo.
   */
  entrarComOUsuario(
    sistema: SistemaSankhya,
    renovar = false,
  ): Promise<{ ok: boolean; cookies: number; erro?: string }> {
    return this.#requisitar<{ ok: boolean; cookies: number; erro?: string }>(
      `/browser/entrar/${sistema}`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ renovar }),
      },
      { timeoutMs: TIMEOUT_DO_LOGIN_COM_O_USUARIO_MS },
    );
  }

  /** Até quando vale a sessão do Sankhya Pass do SankhyaOm (ISO-8601); vazio se não se sabe. */
  async vencimentoDoSankhyaOm(): Promise<string> {
    const { venceEm } = await this.#requisitar<{ venceEm?: string }>(
      '/browser/vencimento/sankhya-erp',
    );
    return venceEm ?? '';
  }
}
