/**
 * Qual guia (e qual sessão) é de cada acesso, quando a mesma base está cadastrada com mais
 * de um usuário. Sem o Electron, para os testes.
 */

/**
 * O Painel põe o id da base no fim do fragmento do endereço: só pela URL, o shell não sabe
 * qual dos usuários foi clicado. Sai antes de a guia abrir e nunca chega ao servidor.
 */
const MARCADOR_DA_BASE = /[#&]__hubbase=([^#&]+)$/;

export function separarMarcadorDaBase(alvo: string): { alvo: string; baseId: string } {
  const achado = MARCADOR_DA_BASE.exec(alvo);
  if (!achado) return { alvo, baseId: '' };
  return { alvo: alvo.slice(0, achado.index), baseId: achado[1] ?? '' };
}

/** Base sem usuário não conta: é só o endereço, e abre com o acesso que tiver login. */
export function temMaisDeUmUsuario(acessos: ReadonlyArray<{ usuario: string }>): boolean {
  const usuarios = acessos.map(({ usuario }) => usuario.trim().toLowerCase()).filter(Boolean);
  return new Set(usuarios).size > 1;
}

/**
 * A primeira base aberta numa origem fica com a guia da origem, e é dona da sessão dela
 * enquanto o aplicativo estiver aberto: fechar a guia não apaga os cookies. Outro acesso da
 * mesma origem ganha guia e sessão próprias.
 *
 * `dono` é `undefined` com a origem nunca usada, e vazio quando quem a usou foi um link, sem
 * acesso: aí só a base de um usuário só pode aproveitar a guia.
 */
export function idDaGuiaDoAcesso(
  origin: string,
  baseId: string,
  dono: string | undefined,
  compartilhada: boolean,
): string {
  const daOrigem = dono === undefined || dono === baseId || (dono === '' && !compartilhada);
  return daOrigem ? origin : `${origin}#${baseId}`;
}
