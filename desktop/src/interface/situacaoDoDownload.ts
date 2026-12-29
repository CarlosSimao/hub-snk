/**
 * Estado de um download como a lista e a barra mostram. Pura: é o que os testes exercitam.
 */

export type EstadoDoDownload = 'baixando' | 'concluido' | 'cancelado' | 'interrompido';

/** O `done` do `DownloadItem` termina em concluído, cancelado ou interrompido (falhou). */
export function estadoDoDownloadTerminado(estadoDoElectron: string): EstadoDoDownload {
  if (estadoDoElectron === 'completed') return 'concluido';
  if (estadoDoElectron === 'cancelled') return 'cancelado';
  return 'interrompido';
}

/**
 * Por que o download falhou. O Electron não diz o motivo da interrupção: o que se sabe é se
 * chegou a vir alguma coisa, e quanto.
 */
export function motivoDaFalhaDoDownload(recebidos: number, total: number): string {
  if (recebidos <= 0) return 'O servidor não entregou o arquivo.';
  if (total > 0) {
    const porcentagem = Math.floor((recebidos / total) * 100);
    return `Parou em ${porcentagem}%: a conexão caiu ou o servidor parou de enviar.`;
  }
  return 'Parou no meio: a conexão caiu ou o servidor parou de enviar.';
}

/**
 * Só baixa de novo o que veio de um GET http(s): `blob:` e `data:` só existiam dentro da
 * página, e repetir um POST reenviaria o formulário.
 */
export function podeTentarDeNovo(url: string, veioDeEnvio: boolean): boolean {
  if (veioDeEnvio) return false;
  try {
    const { protocol } = new URL(url);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}
