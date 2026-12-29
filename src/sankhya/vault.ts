/**
 * Credencial de banco das bases de cliente no Vault da Sankhya, lida pelo shell desktop
 * (`desktop/src/sankhya/vault.ts`), que cuida do login e guarda o token. Aqui ficam a
 * sugestão da pasta do cliente e a tradução do segredo para o banco da base; o formulário
 * só preenche os campos, e quem grava é o Salvar de sempre.
 */
import type { PonteDoDesktop } from './ponteDoDesktop.ts';
import type { BancoDeDados } from '../tipos.ts';

/** Repetido em `desktop/src/sankhya/vault.ts`: o shell e o backend não compartilham código. */
export const AMBIENTES_DO_VAULT = ['prd', 'tst'] as const;
export type AmbienteDoVault = (typeof AMBIENTES_DO_VAULT)[number];

/** Pasta de cliente num secrets engine KV v2: `<mount>/<pasta>/<prd|tst>`. Repetida no shell. */
export interface PastaDoVault {
  mount: string;
  pasta: string;
}

/** O segredo existe, mas sem algum campo que o banco precisa. A mensagem nunca traz valor. */
export class CredencialDoVaultIncompletaError extends Error {}

/*
 * Prazos somados do pior caso do shell, cada chamada ao Vault com até 15 s. Listagem:
 * conferir o token, 5 min de login (mais a última conferência), os mounts e as pastas,
 * cerca de 6 min e meio. Leitura: o segredo e, se recusado, a conferência do token.
 */
const TIMEOUT_DA_LISTAGEM_MS = 8 * 60_000;
const TIMEOUT_DA_LEITURA_MS = 45_000;

/** Abaixo disto, "contém" casaria sigla com qualquer nome (`sa` em `sankhya`). */
const TAMANHO_MINIMO_PARA_CONTER = 4;
/** Coeficiente de Dice dos bigramas: abaixo disto, a pasta não é sugerida. */
const SEMELHANCA_MINIMA = 0.6;

const CAMPOS_DO_SEGREDO = ['hostname', 'port', 'servicename', 'username', 'password'] as const;

/** Minúsculas, sem acento, sem espaço nem pontuação: `Comelli Transportes` vira `comellitransportes`. */
export function normalizarNome(nome: string): string {
  return nome
    .normalize('NFD')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function bigramas(texto: string): string[] {
  return Array.from({ length: texto.length - 1 }, (_, i) => texto.slice(i, i + 2));
}

function semelhanca(a: string, b: string): number {
  const deA = bigramas(a);
  const restantes = bigramas(b);
  const total = deA.length + restantes.length;
  if (!total) return 0;
  let comuns = 0;
  for (const bigrama of deA) {
    const posicao = restantes.indexOf(bigrama);
    if (posicao >= 0) {
      restantes.splice(posicao, 1);
      comuns += 1;
    }
  }
  return (2 * comuns) / total;
}

/**
 * A pasta do Vault mais parecida com o nome do cliente no HUB SNK: igual, depois uma
 * contendo a outra, depois a mais semelhante. Nada razoável fica sem sugestão.
 */
export function sugerirPasta<T extends PastaDoVault>(nomeDoCliente: string, pastas: T[]): T | null {
  const alvo = normalizarNome(nomeDoCliente);
  if (!alvo) return null;
  const candidatas = pastas
    .map((pasta) => ({ pasta, nome: normalizarNome(pasta.pasta) }))
    .filter((candidata) => candidata.nome);

  const igual = candidatas.find((candidata) => candidata.nome === alvo);
  if (igual) return igual.pasta;

  const pontuadas = candidatas
    .map((candidata) => ({ ...candidata, nota: semelhanca(alvo, candidata.nome) }))
    .sort((a, b) => b.nota - a.nota);
  const contida = pontuadas.find(
    ({ nome }) =>
      Math.min(nome.length, alvo.length) >= TAMANHO_MINIMO_PARA_CONTER &&
      (alvo.includes(nome) || nome.includes(alvo)),
  );
  if (contida) return contida.pasta;

  const maisParecida = pontuadas[0];
  return maisParecida && maisParecida.nota >= SEMELHANCA_MINIMA ? maisParecida.pasta : null;
}

function textoDoCampo(segredo: Record<string, unknown>, campo: string): string {
  const valor = segredo[campo];
  return typeof valor === 'string' || typeof valor === 'number' ? String(valor).trim() : '';
}

/**
 * O segredo do Vault (`hostname`, `port`, `servicename`, `username`, `password`) como o
 * banco da base. O Vault não diz o SGBD: as bases da nuvem são Oracle por service name.
 */
export function bancoDoSegredo(segredo: Record<string, unknown>): BancoDeDados {
  const faltando = CAMPOS_DO_SEGREDO.filter((campo) => !textoDoCampo(segredo, campo));
  if (faltando.length) {
    throw new CredencialDoVaultIncompletaError(
      `o segredo do Vault está sem ${faltando.join(', ')} — nada foi preenchido`,
    );
  }
  const porta = Number(textoDoCampo(segredo, 'port'));
  if (!Number.isInteger(porta) || porta < 1 || porta > 65535) {
    throw new CredencialDoVaultIncompletaError(
      'o campo port do segredo do Vault não é uma porta válida — nada foi preenchido',
    );
  }
  return {
    sgbd: 'oracle',
    identificadorOracle: 'service-name',
    host: textoDoCampo(segredo, 'hostname'),
    porta,
    nomeDoServico: textoDoCampo(segredo, 'servicename'),
    usuario: textoDoCampo(segredo, 'username'),
    // Senha vai como está: espaço nas pontas pode fazer parte dela.
    senha: String(segredo['password']),
  };
}

export class Vault {
  readonly #ponte: PonteDoDesktop;

  constructor(ponte: PonteDoDesktop) {
    this.#ponte = ponte;
  }

  /** Abre o login no shell quando ainda não há sessão do Vault, e espera o usuário. */
  async listarPastas(): Promise<PastaDoVault[]> {
    const { pastas } = await this.#ponte.requisitar<{ pastas: PastaDoVault[] }>(
      '/vault/pastas',
      { method: 'POST' },
      { timeoutMs: TIMEOUT_DA_LISTAGEM_MS },
    );
    return pastas;
  }

  async lerBanco(pasta: PastaDoVault, ambiente: AmbienteDoVault): Promise<BancoDeDados> {
    const { segredo } = await this.#ponte.requisitar<{ segredo: Record<string, unknown> }>(
      '/vault/segredo',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...pasta, ambiente }),
      },
      { timeoutMs: TIMEOUT_DA_LEITURA_MS },
    );
    return bancoDoSegredo(segredo);
  }
}
