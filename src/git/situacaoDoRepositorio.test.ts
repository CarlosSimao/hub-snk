import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import type { ConsultaDoRemoto } from './consultaDoRemoto.ts';
import {
  interpretarArvore,
  lerSituacaoDoRepositorio,
  verificarBranchPrincipal,
  type Coleta,
} from './situacaoDoRepositorio.ts';

const CABECALHO = (branch: string, distancia: string): string =>
  [
    '# branch.oid abc123',
    `# branch.head ${branch}`,
    '# branch.upstream origin/main',
    `# branch.ab ${distancia}`,
  ].join('\n');

interface Opcoes {
  branch?: string;
  distancia?: string;
  arquivos?: string[];
  branchPrincipal?: string | undefined;
  consulta?: ConsultaDoRemoto | undefined;
  principalExisteNoRemoto?: boolean | null;
}

const CONSULTA_OK: ConsultaDoRemoto = { consultadoEm: 1, ok: true };

function coletaDe(opcoes: Opcoes = {}): Coleta {
  const saida = [
    CABECALHO(opcoes.branch ?? 'main', opcoes.distancia ?? '+0 -0'),
    ...(opcoes.arquivos ?? []),
  ];

  return {
    arvore: interpretarArvore(saida.join('\n')),
    urlDoRemoto: 'https://exemplo.com/alfa.git',
    operacaoEmAndamento: null,
    itensNoStash: 0,
    mcpRastreado: false,
    branchPrincipal: 'branchPrincipal' in opcoes ? opcoes.branchPrincipal : 'main',
    consultaDoRemoto: 'consulta' in opcoes ? opcoes.consulta : CONSULTA_OK,
    principalExisteNoRemoto: opcoes.principalExisteNoRemoto ?? true,
  };
}

function codigos(coleta: Coleta): string[] {
  return verificarBranchPrincipal(coleta).map((pendencia) => pendencia.codigo);
}

describe('interpretarArvore — distância para o remoto', () => {
  it('lê os commits à frente e atrás do remoto', () => {
    const arvore = interpretarArvore(CABECALHO('main', '+2 -3'));

    assert.equal(arvore.commitsAFrente, 2);
    assert.equal(arvore.commitsAtras, 3);
    assert.equal(arvore.remotoDoUpstream, 'origin');
  });

  it('sem upstream não há distância nem remoto', () => {
    const arvore = interpretarArvore('# branch.oid abc\n# branch.head main');

    assert.equal(arvore.commitsAtras, 0);
    assert.equal(arvore.remotoDoUpstream, null);
  });
});

describe('verificarBranchPrincipal', () => {
  it('sem branch principal no cadastro, não gera pendência', () => {
    assert.deepEqual(codigos(coletaDe({ branchPrincipal: undefined, branch: 'feat/x' })), []);
  });

  it('acusa estar fora da principal, com o comando para voltar', () => {
    const [pendencia] = verificarBranchPrincipal(coletaDe({ branch: 'feat/x' }));

    assert.equal(pendencia?.codigo, 'fora-da-branch-principal');
    assert.equal(pendencia?.severidade, 'atencao');
    assert.equal(pendencia?.comandoSugerido, 'git switch main');
  });

  it('trata o HEAD desanexado como fora da principal', () => {
    assert.deepEqual(codigos(coletaDe({ branch: '(detached)' })), ['fora-da-branch-principal']);
  });

  it('fetch nunca rodado: não avisa atraso, mesmo com o -M velho do status', () => {
    assert.deepEqual(codigos(coletaDe({ consulta: undefined, distancia: '+0 -4' })), []);
  });

  it('fetch falhou: remoto não consultado, severidade desconhecido', () => {
    const [pendencia] = verificarBranchPrincipal(
      coletaDe({ consulta: { consultadoEm: 1, ok: false }, distancia: '+0 -4' }),
    );

    assert.equal(pendencia?.codigo, 'remoto-nao-consultado');
    assert.equal(pendencia?.severidade, 'desconhecido');
    assert.equal(pendencia?.comandoSugerido, 'git fetch');
  });

  it('atrás, sem alterações: pull --ff-only', () => {
    const [pendencia] = verificarBranchPrincipal(coletaDe({ distancia: '+0 -2' }));

    assert.equal(pendencia?.codigo, 'branch-principal-atras');
    assert.equal(pendencia?.comandoSugerido, 'git pull --ff-only');
  });

  it('atrás, com alteração rastreada ou arquivo novo: pendência com alterações', () => {
    assert.deepEqual(codigos(coletaDe({ distancia: '+0 -2', arquivos: ['1 .M N... a'] })), [
      'branch-principal-atras-com-alteracoes',
    ]);
    assert.deepEqual(codigos(coletaDe({ distancia: '+0 -2', arquivos: ['? novo.txt'] })), [
      'branch-principal-atras-com-alteracoes',
    ]);
  });

  it('à frente e atrás: divergente, com severidade erro', () => {
    const [pendencia] = verificarBranchPrincipal(coletaDe({ distancia: '+1 -2' }));

    assert.equal(pendencia?.codigo, 'branch-principal-divergente');
    assert.equal(pendencia?.severidade, 'erro');
    assert.equal(pendencia?.comandoSugerido, 'git pull --rebase');
  });

  it('só à frente ou em dia: nenhuma pendência da principal', () => {
    assert.deepEqual(codigos(coletaDe({ distancia: '+3 -0' })), []);
    assert.deepEqual(codigos(coletaDe({ distancia: '+0 -0' })), []);
  });

  it('fetch ok e a principal não existe no remoto', () => {
    assert.deepEqual(codigos(coletaDe({ principalExisteNoRemoto: false, distancia: '+0 -2' })), [
      'branch-principal-ausente-no-remoto',
    ]);
  });
});

describe('lerSituacaoDoRepositorio — pasta sem Git e pasta ausente', () => {
  it('pasta que existe e não é repositório é "Sem Git" (null), não erro', async () => {
    const pasta = await mkdtemp(join(tmpdir(), 'hub-sem-git-'));
    try {
      assert.equal(await lerSituacaoDoRepositorio({ caminhoLocal: pasta }), null);
    } finally {
      await rm(pasta, { recursive: true, force: true });
    }
  });

  it('pasta ausente é erro; o clone só é sugerido com URL cadastrada', async () => {
    const caminhoLocal = join(tmpdir(), 'hub-pasta-que-nao-existe-123');

    const semUrl = await lerSituacaoDoRepositorio({ caminhoLocal });
    assert.equal(semUrl?.severidade, 'erro');
    assert.equal(semUrl?.pendencias[0]?.mensagem, `A pasta ${caminhoLocal} não existe.`);
    assert.equal(semUrl?.pendencias[0]?.comandoSugerido, undefined);

    const comUrl = await lerSituacaoDoRepositorio({
      caminhoLocal,
      urlCadastrada: 'https://exemplo.com/alfa',
    });
    assert.equal(
      comUrl?.pendencias[0]?.comandoSugerido,
      `git clone https://exemplo.com/alfa "${caminhoLocal}"`,
    );
  });
});
