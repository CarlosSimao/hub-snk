/**
 * Memória, no shell, de quando entrar no Sankhya só anda com o usuário: o SankhyaOm pede o
 * Google e o código do app autenticador; o Experience, o código enviado por e-mail. O HUB
 * SNK nunca faz o segundo fator.
 *
 * Por que existe: sem ela, cada consulta da Agenda e cada volta do laço do Experience
 * refaziam o login, e o servidor recebia o mesmo pedido de código a cada poucos segundos.
 * Com o pedido guardado (em disco, para valer depois de reabrir o HUB SNK), nenhuma tarefa
 * tenta de novo sozinha até alguém entrar, e o aviso sai uma vez por pedido.
 *
 * Também é o dono do login de cada sistema: um login automático por vez (a guia e a janela
 * oculta dividem a partição, e dois logins mandariam dois códigos, o segundo invalidando o
 * primeiro), e nenhum enquanto o usuário entra pela janela dele.
 *
 * Fica fora dos módulos do Electron porque é pura: é o que os testes exercitam.
 */

export type SistemaDoLogin = 'sankhya-erp' | 'sankhya-experience';

/**
 * - `codigo`: a tela do código (app autenticador ou e-mail) apareceu;
 * - `google`: o Google pediu o login;
 * - `vencida`: a sessão venceu, e entrar de novo passa pelo código.
 */
export type MotivoDoPedido = 'codigo' | 'google' | 'vencida';

export interface PedidoAoUsuario {
  sistema: SistemaDoLogin;
  motivo: MotivoDoPedido;
  /** Quando o pedido nasceu: identifica o aviso, para não repeti-lo. */
  desde: string;
  /**
   * Vencimento da sessão que se conhecia no pedido. Outro vencimento depois quer dizer que
   * alguém entrou, por qualquer caminho (a guia, a janela de login).
   */
  venceEm: string;
}

/** Onde os pedidos sobrevivem ao fechamento do HUB SNK. */
export interface GuardaDosPedidos {
  ler(): PedidoAoUsuario[];
  gravar(pedidos: PedidoAoUsuario[]): void;
}

export interface DependenciasDoEstadoDoLogin {
  avisar(pedido: PedidoAoUsuario): void;
  agora?: () => Date;
  guarda?: GuardaDosPedidos;
}

/** Tão perto do vencimento, a sessão já não serve: a consulta sairia com ela vencida. */
export const FOLGA_DO_VENCIMENTO_MS = 60_000;

/** Vencimento conhecido e já passado (com a folga). Vazio é desconhecido, não vencido. */
export function sessaoVencida(
  venceEm: string,
  agora: Date,
  folgaMs = FOLGA_DO_VENCIMENTO_MS,
): boolean {
  const vencimento = Date.parse(venceEm);
  if (Number.isNaN(vencimento)) return false;
  return vencimento - agora.getTime() <= folgaMs;
}

/** Um login em curso: o automático (guia, janela oculta) ou o do usuário, na janela dele. */
interface LoginEmCurso {
  doUsuario: boolean;
  fim: Promise<unknown>;
}

export class EstadoDoLogin {
  readonly #pedidos = new Map<SistemaDoLogin, PedidoAoUsuario>();
  readonly #emCurso = new Map<SistemaDoLogin, LoginEmCurso>();
  readonly #avisar: (pedido: PedidoAoUsuario) => void;
  readonly #agora: () => Date;
  readonly #guarda: GuardaDosPedidos | undefined;
  readonly #ouvintes = new Set<() => void>();

  constructor({ avisar, agora = () => new Date(), guarda }: DependenciasDoEstadoDoLogin) {
    this.#avisar = avisar;
    this.#agora = agora;
    this.#guarda = guarda;
    // O pedido de antes de fechar continua valendo, sem aviso novo: já foi avisado.
    for (const pedido of guarda?.ler() ?? []) this.#pedidos.set(pedido.sistema, pedido);
  }

  /** Um aviso por pedido: as guias e as janelas que param juntas não o repetem. */
  pedirAoUsuario(sistema: SistemaDoLogin, motivo: MotivoDoPedido, venceEm: string): void {
    if (this.#pedidos.has(sistema)) return;
    const pedido = { sistema, motivo, desde: this.#agora().toISOString(), venceEm };
    this.#pedidos.set(sistema, pedido);
    this.#gravar();
    this.#avisar(pedido);
  }

  /** Pedido aberto ou concluído: a barra de guias marca a guia que pede login. */
  aoMudarPedidos(ouvinte: () => void): void {
    this.#ouvintes.add(ouvinte);
  }

  pedido(sistema: SistemaDoLogin): PedidoAoUsuario | undefined {
    return this.#pedidos.get(sistema);
  }

  concluirLogin(sistema: SistemaDoLogin): void {
    if (this.#pedidos.delete(sistema)) this.#gravar();
  }

  /**
   * O que vale antes de tentar entrar sozinho: o pedido em aberto, enquanto ninguém entrou,
   * ou um novo pedido, se o vencimento guardado já passou. Nos dois casos, tentar só
   * repetiria o pedido de código, e a resposta já é conhecida sem chamar o servidor.
   *
   * "Alguém entrou" é uma sessão nova e válida: um vencimento que só sumiu (o cookie que
   * expirou) não encerra o pedido.
   */
  pedidoAntesDeTentar(sistema: SistemaDoLogin, venceEm: string): PedidoAoUsuario | undefined {
    const agora = this.#agora();
    const emAberto = this.#pedidos.get(sistema);
    if (emAberto) {
      const alguemEntrou =
        Boolean(venceEm) && venceEm !== emAberto.venceEm && !sessaoVencida(venceEm, agora);
      if (!alguemEntrou) return emAberto;
      this.concluirLogin(sistema);
      return undefined;
    }
    // Só o vencimento já passado vira pedido: na folga, a sessão pode ainda se renovar
    // sozinha, e o aviso sairia à toa.
    if (!sessaoVencida(venceEm, agora, 0)) return undefined;
    this.pedirAoUsuario(sistema, 'vencida', venceEm);
    return this.#pedidos.get(sistema);
  }

  /** Há login do sistema em curso: quem tentaria sozinho agora espera a próxima vez. */
  loginEmCurso(sistema: SistemaDoLogin): boolean {
    return this.#emCurso.has(sistema);
  }

  /** O usuário está entrando pela janela dele: as tarefas em segundo plano não o atrapalham. */
  usuarioEntrando(sistema: SistemaDoLogin): boolean {
    return this.#emCurso.get(sistema)?.doUsuario ?? false;
  }

  /**
   * Login automático, só se nenhum outro do sistema estiver em curso; `undefined` quando
   * outro já está (a guia e a janela oculta não entram ao mesmo tempo).
   */
  async tentarSozinho<T>(
    sistema: SistemaDoLogin,
    tentar: () => Promise<T>,
  ): Promise<T | undefined> {
    if (this.#emCurso.has(sistema)) return undefined;
    return this.#executar(sistema, false, tentar);
  }

  /**
   * Login do usuário: espera o automático em curso terminar (ele para na tela do código) e
   * só então abre a janela; enquanto ela está aberta, nenhum automático começa.
   */
  async entrarComOUsuario<T>(sistema: SistemaDoLogin, entrar: () => Promise<T>): Promise<T> {
    await this.#emCurso.get(sistema)?.fim.catch(() => undefined);
    return this.#executar(sistema, true, entrar);
  }

  async #executar<T>(sistema: SistemaDoLogin, doUsuario: boolean, tarefa: () => Promise<T>) {
    // Registrado antes de a tarefa começar: ela já roda como dona do login.
    const fim = Promise.resolve().then(tarefa);
    const login = { doUsuario, fim };
    this.#emCurso.set(sistema, login);
    try {
      return await fim;
    } finally {
      if (this.#emCurso.get(sistema) === login) this.#emCurso.delete(sistema);
    }
  }

  #gravar(): void {
    this.#guarda?.gravar([...this.#pedidos.values()]);
    for (const ouvinte of this.#ouvintes) ouvinte();
  }
}
