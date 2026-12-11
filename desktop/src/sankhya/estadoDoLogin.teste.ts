import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  EstadoDoLogin,
  FOLGA_DO_VENCIMENTO_MS,
  sessaoVencida,
  type GuardaDosPedidos,
  type PedidoAoUsuario,
} from './estadoDoLogin';

const AGORA = new Date('2026-12-10T12:00:00.000Z');
const UMA_HORA_MS = 60 * 60_000;

function horario(deslocamentoMs: number): string {
  return new Date(AGORA.getTime() + deslocamentoMs).toISOString();
}

/** Um "disco" em memória: o mesmo objeto passa de um HUB SNK aberto para o seguinte. */
function discoEmMemoria(): GuardaDosPedidos & { gravados: PedidoAoUsuario[] } {
  const disco = {
    gravados: [] as PedidoAoUsuario[],
    ler: () => disco.gravados.map((pedido) => ({ ...pedido })),
    gravar: (pedidos: PedidoAoUsuario[]) => {
      disco.gravados = pedidos.map((pedido) => ({ ...pedido }));
    },
  };
  return disco;
}

function montar(guarda?: GuardaDosPedidos) {
  const avisos: PedidoAoUsuario[] = [];
  const estado = new EstadoDoLogin({
    avisar: (pedido) => avisos.push(pedido),
    agora: () => AGORA,
    guarda,
  });
  return { estado, avisos };
}

/** Promessa que só termina quando o teste manda. */
function adiada() {
  let terminar: () => void = () => {};
  const promessa = new Promise<void>((resolve) => (terminar = resolve));
  return { promessa, terminar };
}

describe('sessaoVencida', () => {
  it('vence com a folga, e vencimento desconhecido não é vencido', () => {
    assert.equal(sessaoVencida(horario(-1), AGORA), true);
    assert.equal(sessaoVencida(horario(FOLGA_DO_VENCIMENTO_MS), AGORA), true);
    assert.equal(sessaoVencida(horario(FOLGA_DO_VENCIMENTO_MS + 1), AGORA), false);
    assert.equal(sessaoVencida(horario(1_000), AGORA, 0), false);
    assert.equal(sessaoVencida('', AGORA), false);
  });
});

describe('EstadoDoLogin — pedido ao usuário', () => {
  it('precisa do usuário: o pedido avisa uma vez e fica até o login', () => {
    const { estado, avisos } = montar();

    estado.pedirAoUsuario('sankhya-erp', 'codigo', '');
    estado.pedirAoUsuario('sankhya-erp', 'google', '');

    assert.equal(estado.pedido('sankhya-erp')?.motivo, 'codigo');
    assert.equal(estado.pedido('sankhya-experience'), undefined);
    assert.deepEqual(
      avisos.map(({ sistema, motivo, desde }) => [sistema, motivo, desde]),
      [['sankhya-erp', 'codigo', AGORA.toISOString()]],
    );

    estado.concluirLogin('sankhya-erp');
    estado.pedirAoUsuario('sankhya-erp', 'codigo', '');

    assert.equal(avisos.length, 2);
  });

  it('avisa quem acompanha os pedidos ao abrir e ao concluir, e não no pedido repetido', () => {
    const { estado } = montar();
    let mudancas = 0;
    estado.aoMudarPedidos(() => mudancas++);

    estado.pedirAoUsuario('sankhya-erp', 'codigo', '');
    estado.pedirAoUsuario('sankhya-erp', 'google', '');
    assert.equal(mudancas, 1);

    estado.concluirLogin('sankhya-erp');
    estado.concluirLogin('sankhya-erp');
    assert.equal(mudancas, 2);
  });

  it('aguardando código: nenhuma tentativa até alguém entrar', () => {
    const { estado } = montar();
    const vencido = horario(-UMA_HORA_MS);
    estado.pedirAoUsuario('sankhya-experience', 'codigo', vencido);

    // A mesma sessão, ou nenhuma (o cookie que expirou e sumiu), não encerra o pedido.
    assert.equal(estado.pedidoAntesDeTentar('sankhya-experience', vencido)?.motivo, 'codigo');
    assert.equal(estado.pedidoAntesDeTentar('sankhya-experience', '')?.motivo, 'codigo');
    assert.equal(
      estado.pedidoAntesDeTentar('sankhya-experience', horario(-2 * UMA_HORA_MS))?.motivo,
      'codigo',
    );

    // Uma sessão nova e válida é alguém entrando, por qualquer caminho.
    assert.equal(
      estado.pedidoAntesDeTentar('sankhya-experience', horario(72 * UMA_HORA_MS)),
      undefined,
    );
    assert.equal(estado.pedido('sankhya-experience'), undefined);
  });

  it('login pela guia do SankhyaOm encerra o pedido na próxima conferência', () => {
    const disco = discoEmMemoria();
    const { estado } = montar(disco);
    estado.pedirAoUsuario('sankhya-erp', 'codigo', horario(UMA_HORA_MS));

    // O usuário digitou o código na guia: o Sankhya Pass gravou uma sessão nova, de 24 h.
    const pedido = estado.pedidoAntesDeTentar('sankhya-erp', horario(24 * UMA_HORA_MS));

    assert.equal(pedido, undefined);
    assert.deepEqual(disco.gravados, [], 'o pedido encerrado sai do disco');
  });

  it('vencido: pede o usuário sem tentar, com um aviso só', () => {
    const { estado, avisos } = montar();
    const vencido = horario(-UMA_HORA_MS);

    const primeiro = estado.pedidoAntesDeTentar('sankhya-erp', vencido);
    const segundo = estado.pedidoAntesDeTentar('sankhya-erp', vencido);

    assert.equal(primeiro?.motivo, 'vencida');
    assert.equal(segundo, primeiro);
    assert.equal(avisos.length, 1);
  });

  it('na folga do fim, a sessão ainda não vira pedido nem aviso', () => {
    const { estado, avisos } = montar();

    assert.equal(estado.pedidoAntesDeTentar('sankhya-experience', horario(30_000)), undefined);
    assert.deepEqual(avisos, []);
  });

  it('sessão viva ou desconhecida: deixa tentar, sem aviso', () => {
    const { estado, avisos } = montar();

    assert.equal(estado.pedidoAntesDeTentar('sankhya-erp', horario(UMA_HORA_MS)), undefined);
    assert.equal(estado.pedidoAntesDeTentar('sankhya-experience', ''), undefined);
    assert.deepEqual(avisos, []);
  });
});

describe('EstadoDoLogin — reabrir o HUB SNK', () => {
  it('o pedido de antes vale de novo, com o mesmo desde e sem aviso novo', () => {
    const disco = discoEmMemoria();
    const antes = montar(disco);
    antes.estado.pedirAoUsuario('sankhya-experience', 'codigo', '');

    const depois = montar(disco);
    depois.estado.pedirAoUsuario('sankhya-experience', 'codigo', '');

    assert.equal(antes.avisos.length, 1);
    assert.deepEqual(depois.avisos, []);
    assert.equal(depois.estado.pedido('sankhya-experience')?.desde, AGORA.toISOString());
    // Sem token e com o pedido de antes, o boot não tenta o login (que mandaria outro código).
    assert.equal(depois.estado.pedidoAntesDeTentar('sankhya-experience', '')?.motivo, 'codigo');
  });
});

describe('EstadoDoLogin — dono do login', () => {
  it('um login automático por vez: a guia e a janela oculta não entram juntas', async () => {
    const { estado } = montar();
    const guia = adiada();
    let tentativasDaJanelaOculta = 0;

    const daGuia = estado.tentarSozinho('sankhya-experience', () => guia.promessa);
    const daJanela = await estado.tentarSozinho('sankhya-experience', async () => {
      tentativasDaJanelaOculta += 1;
    });

    assert.equal(daJanela, undefined);
    assert.equal(tentativasDaJanelaOculta, 0);
    assert.equal(estado.loginEmCurso('sankhya-experience'), true);
    assert.equal(estado.loginEmCurso('sankhya-erp'), false);

    guia.terminar();
    await daGuia;
    assert.equal(estado.loginEmCurso('sankhya-experience'), false);
  });

  it('com o usuário na janela, nenhum automático começa, e nada é avisado', async () => {
    const { estado, avisos } = montar();
    const janela = adiada();

    const doUsuario = estado.entrarComOUsuario('sankhya-experience', () => janela.promessa);
    await Promise.resolve();
    const automatico = await estado.tentarSozinho('sankhya-experience', async () => 'tentou');

    assert.equal(estado.usuarioEntrando('sankhya-experience'), true);
    assert.equal(automatico, undefined);
    assert.deepEqual(avisos, []);

    janela.terminar();
    await doUsuario;
    assert.equal(estado.usuarioEntrando('sankhya-experience'), false);
  });

  it('a janela do usuário espera o automático em curso, que para na tela do código', async () => {
    const { estado } = montar();
    const automatico = adiada();
    const ordem: string[] = [];

    const daGuia = estado.tentarSozinho('sankhya-experience', async () => {
      await automatico.promessa;
      ordem.push('automático');
    });
    const doUsuario = estado.entrarComOUsuario('sankhya-experience', async () => {
      ordem.push('usuário');
    });
    automatico.terminar();
    await Promise.all([daGuia, doUsuario]);

    assert.deepEqual(ordem, ['automático', 'usuário']);
  });
});
