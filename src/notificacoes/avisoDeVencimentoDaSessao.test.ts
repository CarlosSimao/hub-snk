import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { DadosDeNotificacao } from './centralDeNotificacoes.ts';
import {
  AvisoDeVencimentoDaSessao,
  PREFIXO_DO_AVISO_DE_VENCIMENTO,
  type VencimentoDaSessao,
} from './avisoDeVencimentoDaSessao.ts';

/* Quinta-feira, 10/12/2026, horário local. */
function quinta(hora: number, minuto = 0): Date {
  return new Date(2026, 11, 10, hora, minuto);
}

function montar(agora: Date, vencimentos: VencimentoDaSessao[], terceiro = false) {
  const emitidas: DadosDeNotificacao[] = [];
  const aviso = new AvisoDeVencimentoDaSessao({
    vencimentos: async () => vencimentos,
    terceiro: async () => terceiro,
    emitir: async (dados) => emitidas.push(dados),
    agora: () => agora,
    registrador: { info: () => {}, warn: () => {} },
  });
  return { aviso, emitidas };
}

describe('AvisoDeVencimentoDaSessao', () => {
  it('avisa a sessão que vence ainda no expediente, com o horário e a chave do dia', async () => {
    const { aviso, emitidas } = montar(quinta(8, 5), [
      { sistema: 'sankhya-erp', venceEm: quinta(8, 30).toISOString() },
      { sistema: 'sankhya-experience', venceEm: quinta(16, 45).toISOString() },
    ]);

    await aviso.conferir();

    assert.deepEqual(
      emitidas.map((dados) => [dados.chave, dados.titulo, dados.enviarEmail]),
      [
        [
          `${PREFIXO_DO_AVISO_DE_VENCIMENTO}sankhya-erp:2026-12-10`,
          'SankhyaOm vence às 08:30 — renovar agora?',
          false,
        ],
        [
          `${PREFIXO_DO_AVISO_DE_VENCIMENTO}sankhya-experience:2026-12-10`,
          'Experience vence às 16:45 — renovar agora?',
          false,
        ],
      ],
    );
  });

  it('não avisa a que vence depois do expediente, a já vencida nem a sem vencimento', async () => {
    const { aviso, emitidas } = montar(quinta(9), [
      { sistema: 'sankhya-erp', venceEm: quinta(18, 1).toISOString() },
      { sistema: 'sankhya-experience', venceEm: quinta(8, 59).toISOString() },
      { sistema: 'sankhya-erp', venceEm: '' },
    ]);

    await aviso.conferir();

    assert.deepEqual(emitidas, []);
  });

  it('não confere fora do expediente, no fim de semana, no feriado nem para o Terceiro', async () => {
    const vencendo = (agora: Date) => [
      {
        sistema: 'sankhya-erp' as const,
        venceEm: new Date(agora.getTime() + 60_000).toISOString(),
      },
    ];
    const cenarios = [
      montar(quinta(7, 50), vencendo(quinta(7, 50))),
      montar(new Date(2026, 11, 12, 10), vencendo(new Date(2026, 11, 12, 10))),
      montar(new Date(2026, 11, 25, 10), vencendo(new Date(2026, 11, 25, 10))),
      montar(quinta(10), vencendo(quinta(10)), true),
    ];

    for (const { aviso } of cenarios) await aviso.conferir();

    assert.deepEqual(
      cenarios.flatMap(({ emitidas }) => emitidas),
      [],
    );
  });
});
