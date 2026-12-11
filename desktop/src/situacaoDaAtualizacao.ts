/**
 * Estado da atualização automática como o menu Ajuda mostra: verificando, baixando (com a
 * porcentagem), pronta para instalar ou falhou (com o motivo e o "Tentar de novo"). Pura: é o
 * que os testes exercitam.
 */

export type EstadoDaAtualizacao =
  | { fase: 'parada' }
  | { fase: 'verificando' }
  | { fase: 'baixando'; versao: string; porcentagem: number }
  | { fase: 'pronta'; versao: string }
  | { fase: 'falhou'; motivo: string };

/** Texto da linha de estado no menu; `null` quando não há nada em andamento para mostrar. */
export function rotuloDaAtualizacao(estado: EstadoDaAtualizacao): string | null {
  switch (estado.fase) {
    case 'parada':
      return null;
    case 'verificando':
      return 'Verificando atualizações…';
    case 'baixando':
      return `Baixando a versão ${estado.versao}: ${estado.porcentagem}%`;
    case 'pronta':
      return `Versão ${estado.versao} pronta para instalar`;
    case 'falhou':
      return `A atualização falhou: ${estado.motivo}`;
  }
}

/** O `download-progress` do `electron-updater` manda fração com casas: o menu mostra inteiro. */
export function porcentagemInteira(porcentagem: number): number {
  if (!Number.isFinite(porcentagem)) return 0;
  return Math.min(100, Math.max(0, Math.floor(porcentagem)));
}

const TAMANHO_MAXIMO_DO_MOTIVO = 120;

/** Erros que o `electron-updater` repassa crus, traduzidos para quem lê o menu. */
const MOTIVOS_CONHECIDOS: ReadonlyArray<[RegExp, string]> = [
  [/INTERNET_DISCONNECTED|ENOTFOUND|EAI_AGAIN|NAME_NOT_RESOLVED/i, 'sem conexão com o GitHub'],
  [/ETIMEDOUT|TIMED_OUT/i, 'o GitHub demorou demais para responder'],
  [/checksum|sha512/i, 'o arquivo baixado veio corrompido'],
  [/ENOSPC/i, 'sem espaço em disco'],
  [/\b(403|429)\b|rate limit/i, 'o GitHub recusou o pedido agora; tente mais tarde'],
];

export function motivoDaFalhaDaAtualizacao(mensagem: string): string {
  const conhecido = MOTIVOS_CONHECIDOS.find(([padrao]) => padrao.test(mensagem));
  if (conhecido) return conhecido[1];
  const primeiraLinha = mensagem.split('\n')[0]?.trim() || 'erro desconhecido';
  return primeiraLinha.length > TAMANHO_MAXIMO_DO_MOTIVO
    ? `${primeiraLinha.slice(0, TAMANHO_MAXIMO_DO_MOTIVO - 1)}…`
    : primeiraLinha;
}
