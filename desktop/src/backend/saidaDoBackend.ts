/**
 * O que o shell faz quando o processo do backend sai. Pura: é o que os testes exercitam.
 */

export interface SaidaDoBackend {
  /** O shell pediu o encerramento (`pararBackend`): saída do app, boot que não respondeu. */
  deProposito: boolean;
  /** O aplicativo está fechando: a saída do backend faz parte disso. */
  appEncerrando: boolean;
}

/**
 * O "parou de responder" (página no Painel, aviso do Windows e dica da bandeja) só aparece
 * para a saída que ninguém pediu: no desligamento proposital ele seria um alarme falso.
 */
export function backendParouSemQuerer({ deProposito, appEncerrando }: SaidaDoBackend): boolean {
  return !deProposito && !appEncerrando;
}

/** Dica do ícone da bandeja: o nome do app, e o estado quando o backend parou. */
export function dicaDaBandeja(nomeDoApp: string, backendParado: boolean): string {
  return backendParado ? `${nomeDoApp}: parou de responder` : nomeDoApp;
}
