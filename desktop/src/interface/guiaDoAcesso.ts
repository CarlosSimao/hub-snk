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

/** Trocar o usuário de um acesso faz dele outro acesso; trocar só a senha, não. */
export function chaveDoAcesso({ baseId, usuario }: { baseId: string; usuario: string }): string {
  return baseId ? `${baseId}:${usuario.trim().toLowerCase()}` : '';
}

/** De quem é a sessão de uma guia. `acesso` é vazio quando só um link a usou. */
export interface DonoDaSessao {
  origin: string;
  acesso: string;
}

/**
 * O primeiro acesso aberto numa origem fica com a guia da origem, e é dono da sessão dela
 * enquanto o aplicativo estiver aberto: fechar a guia não apaga os cookies. Outro acesso da
 * mesma origem ganha guia e sessão próprias.
 *
 * Da sessão usada só por um link não se sabe o usuário: só a base de um usuário só a aproveita.
 * O número no id novo não se repete, porque `donos` só cresce.
 */
export function idDaGuiaDoAcesso(
  origin: string,
  acesso: string,
  donos: ReadonlyMap<string, DonoDaSessao>,
  compartilhada: boolean,
): string {
  const doAcesso = [...donos].find(([, dono]) => dono.origin === origin && dono.acesso === acesso);
  if (doAcesso) return doAcesso[0];
  const daOrigem = donos.get(origin);
  const livre = !daOrigem || (daOrigem.acesso === '' && !compartilhada);
  return livre ? origin : `${origin}#${donos.size}`;
}
