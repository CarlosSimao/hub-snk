/**
 * O estado real da conexão de cada sistema, para o selo de Configurações › Sankhya, a
 * partir do que o shell já sabe sem chamar o servidor de login: o pedido ao usuário em
 * aberto (o mesmo que avisa no sino) e o vencimento da sessão. "Sessão guardada alguma vez"
 * não é conexão: um cookie qualquer do domínio deixava o SankhyaOm verde depois de vencido.
 */
import { venceNoExpedienteDeHoje } from '../notificacoes/avisoDeVencimentoDaSessao.ts';
import type { EstadoDaConexao } from '../tipos.ts';

/** Os motivos do pedido ao usuário, como o shell os guarda (`desktop/src/sankhya/estadoDoLogin.ts`). */
export type MotivoDoPedido = 'codigo' | 'google' | 'vencida' | '';

export interface DadosDaConexao {
  /** Há Sankhya ID salvo para o sistema. */
  definido: boolean;
  pedido: MotivoDoPedido;
  /** ISO-8601; vazio quando não há sessão conhecida. */
  venceEm: string;
}

export interface Conexao {
  estado: EstadoDaConexao;
  /** Vence ainda no expediente de hoje: o selo oferece Renovar, como o aviso do sino. */
  renovarHoje: boolean;
}

export function estadoDaConexao(dados: DadosDaConexao, agora: Date): Conexao {
  const estado = estadoSemRenovar(dados, agora);
  const renovarHoje = estado === 'conectado' && venceNoExpedienteDeHoje(dados.venceEm, agora);
  return { estado, renovarHoje };
}

function estadoSemRenovar({ definido, pedido, venceEm }: DadosDaConexao, agora: Date) {
  if (!definido) return 'desconectado';
  if (pedido === 'codigo' || pedido === 'google') return 'pede-codigo';
  if (pedido === 'vencida') return 'vencida';
  const vencimento = Date.parse(venceEm);
  if (Number.isNaN(vencimento)) return 'desconectado';
  return vencimento > agora.getTime() ? 'conectado' : 'vencida';
}
