/**
 * Permissões do navegador nas guias fixas, de base, de link e avulsas.
 *
 * Sem handler, o Electron concede tudo o que a página pede, sem perguntar: câmera,
 * microfone, localização. Aqui vale o contrário: só passa o que está na lista.
 */

/**
 * O que o uso normal das telas exige. As três de rede cobrem os nomes que o Chromium dá ao
 * mesmo acesso: sem elas, a tela do Sankhya não alcança o Web Connection em
 * `localhost:9096`, que imprime e lê o certificado.
 */
export const PERMISSOES_DAS_GUIAS: ReadonlySet<string> = new Set([
  'local-network-access',
  'local-network',
  'loopback-network',
  'clipboard-read',
  'clipboard-sanitized-write',
  'fullscreen',
]);

/**
 * `mailto:` e `tel:` abrem o programa de e-mail ou de telefone do usuário. Os outros protocolos
 * podem iniciar qualquer programa da máquina.
 */
const PROTOCOLOS_EXTERNOS_LIBERADOS: ReadonlySet<string> = new Set(['mailto:', 'tel:']);

/** `protocolo` só vem na abertura de outro programa; o endereço inteiro nunca é repassado. */
type AoNegar = (permissao: string, url: string, protocolo?: string) => void;

function protocoloExterno(detalhes: Electron.OpenExternalPermissionRequest): string {
  try {
    return new URL(detalhes.externalURL ?? '').protocol;
  } catch {
    return '';
  }
}

/**
 * Filtra só o pedido, como os painéis de comunicação fazem. A guia de um link do Google usa a
 * partição deles, e o handler é um só por sessão: filtrar também a checagem mudaria o Gmail.
 */
export function filtrarPedidosDePermissao(
  sessao: Electron.Session,
  liberadas: ReadonlySet<string>,
  aoNegar: AoNegar,
): void {
  sessao.setPermissionRequestHandler((_conteudo, permissao, responder, detalhes) => {
    const protocolo = permissao === 'openExternal' ? protocoloExterno(detalhes) : undefined;
    const concedida =
      protocolo === undefined
        ? liberadas.has(permissao)
        : PROTOCOLOS_EXTERNOS_LIBERADOS.has(protocolo);
    if (!concedida) aoNegar(permissao, detalhes.requestingUrl, protocolo);
    responder(concedida);
  });
}

/** Nega o pedido e a checagem de tudo o que está fora de `PERMISSOES_DAS_GUIAS`. */
export function negarPermissoesPorPadrao(sessao: Electron.Session, aoNegar: AoNegar): void {
  filtrarPedidosDePermissao(sessao, PERMISSOES_DAS_GUIAS, aoNegar);
  sessao.setPermissionCheckHandler((_conteudo, permissao) => PERMISSOES_DAS_GUIAS.has(permissao));
}
