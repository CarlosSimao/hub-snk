import { PonteDoDesktopIndisponivelError } from '../sankhya/ponteDoDesktop.ts';
import type { SistemaSankhya } from '../tipos.ts';
import type { DadosDeNotificacao, RegistradorDeNotificacoes } from './centralDeNotificacoes.ts';
import {
  dataIsoLocal,
  ehFeriado,
  ehHorarioComercial,
  fimDoHorarioComercial,
  horaLocal,
} from './relogio.ts';

/**
 * Avisa, uma vez por dia de expediente, a sessão do SankhyaOm ou do Experience que vence
 * antes de o expediente acabar, com o botão Renovar. Todo login novo pede um código que só
 * o usuário tem: renovar quando ele está à mesa evita que o HUB SNK pare no meio do dia (a
 * agenda, as ocorrências, as OS) esperando por ele.
 *
 * O aviso sai na primeira conferência dentro do expediente (dia útil, 08:00 às 17:59, fora
 * dos feriados nacionais) com o HUB SNK aberto. A chave é do sistema e do dia: a central
 * descarta a repetida, mesmo com o HUB SNK reiniciado.
 */

/** O painel reconhece o aviso por este prefixo, seguido de `<sistema>:<dia>`, e põe o botão Renovar. */
export const PREFIXO_DO_AVISO_DE_VENCIMENTO = 'sessao-vence:';

/* O shell precisa subir e ler as sessões antes da primeira conferência. */
const ESPERA_ANTES_DA_PRIMEIRA_CONFERENCIA_MS = 2 * 60_000;
const INTERVALO_ENTRE_CONFERENCIAS_MS = 60_000;

const NOME_DO_SISTEMA: Record<SistemaSankhya, string> = {
  'sankhya-erp': 'SankhyaOm',
  'sankhya-experience': 'Experience',
};

const MENSAGEM_DO_AVISO =
  'Renove agora para o HUB SNK não parar no meio do expediente: clique em Renovar e entre ' +
  'na janela que abrir, com o código.';

/** Até quando vale a sessão de um sistema (ISO-8601); vazio quando não se sabe. */
export interface VencimentoDaSessao {
  sistema: SistemaSankhya;
  venceEm: string;
}

export interface DependenciasDoAvisoDeVencimento {
  vencimentos(): Promise<VencimentoDaSessao[]>;
  /** Terceiro não usa o Sankhya: não há sessão a renovar. */
  terceiro(): Promise<boolean>;
  emitir(dados: DadosDeNotificacao): Promise<unknown>;
  agora(): Date;
  registrador: RegistradorDeNotificacoes;
}

function ehExpediente(momento: Date): boolean {
  return ehHorarioComercial(momento) && !ehFeriado(dataIsoLocal(momento));
}

/**
 * A sessão vence ainda no expediente de hoje, depois de agora: é quando vale renovar. A já
 * vencida não entra: o login que parar nela pede o usuário. Também decide o botão Renovar
 * do selo em Configurações › Sankhya.
 */
export function venceNoExpedienteDeHoje(venceEm: string, agora: Date): boolean {
  const vencimento = new Date(venceEm);
  if (Number.isNaN(vencimento.getTime()) || !ehExpediente(agora)) return false;
  return vencimento > agora && vencimento <= fimDoHorarioComercial(agora);
}

function descreverErro(erro: unknown): string {
  return erro instanceof Error ? erro.message : String(erro);
}

export class AvisoDeVencimentoDaSessao {
  readonly #dependencias: DependenciasDoAvisoDeVencimento;
  #espera: NodeJS.Timeout | null = null;
  #intervalo: NodeJS.Timeout | null = null;

  constructor(dependencias: DependenciasDoAvisoDeVencimento) {
    this.#dependencias = dependencias;
  }

  iniciar(): void {
    this.#espera = setTimeout(() => {
      void this.#conferirSemFalhar();
      this.#intervalo = setInterval(
        () => void this.#conferirSemFalhar(),
        INTERVALO_ENTRE_CONFERENCIAS_MS,
      );
    }, ESPERA_ANTES_DA_PRIMEIRA_CONFERENCIA_MS);
  }

  parar(): void {
    if (this.#espera) clearTimeout(this.#espera);
    if (this.#intervalo) clearInterval(this.#intervalo);
  }

  async conferir(): Promise<void> {
    const momento = this.#dependencias.agora();
    const hoje = dataIsoLocal(momento);
    if (!ehExpediente(momento)) return;
    if (await this.#dependencias.terceiro()) return;

    for (const { sistema, venceEm } of await this.#dependencias.vencimentos()) {
      if (!venceNoExpedienteDeHoje(venceEm, momento)) continue;
      const vencimento = new Date(venceEm);
      await this.#dependencias.emitir({
        origem: 'sistema',
        chave: `${PREFIXO_DO_AVISO_DE_VENCIMENTO}${sistema}:${hoje}`,
        titulo: `${NOME_DO_SISTEMA[sistema]} vence às ${horaLocal(vencimento)} — renovar agora?`,
        mensagem: MENSAGEM_DO_AVISO,
        enviarEmail: false,
      });
    }
  }

  /** O shell fora do ar (o backend rodando sozinho) não é falha: não há sessão a conferir. */
  async #conferirSemFalhar(): Promise<void> {
    try {
      await this.conferir();
    } catch (erro) {
      if (erro instanceof PonteDoDesktopIndisponivelError) return;
      this.#dependencias.registrador.warn(
        `Conferência do vencimento das sessões falhou: ${descreverErro(erro)}`,
      );
    }
  }
}
