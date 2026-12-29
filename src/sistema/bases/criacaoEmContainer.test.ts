import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:net';
import {
  CriacoesEmContainer,
  escolherPortaLivre,
  gerarSenhaDoSys,
  IMAGEM_DO_ORACLE,
  IMAGEM_DO_WILDFLY,
  montarPlanoDeCriacao,
  type EventoDaCriacao,
} from './criacaoEmContainer.ts';

test('banco e WildFly juntos dividem uma rede e o WildFly acha o banco pelo apelido', () => {
  const plano = montarPlanoDeCriacao({
    nome: 'dev',
    banco: { sgbd: 'oracle', porta: 1522 },
    wildfly: { porta: 8081 },
  });

  assert.equal(plano.rede, 'dev-rede');
  assert.deepEqual(plano.imagens, [IMAGEM_DO_ORACLE, IMAGEM_DO_WILDFLY]);
  assert.deepEqual(plano.banco?.volumes, ['dev-oracle-dados', 'dev-oracle-dbs']);
  assert.ok(plano.banco?.argumentosDoRun.includes('127.0.0.1:1522:1521'));
  assert.ok(plano.banco?.argumentosDoRun.includes('--network-alias'));
  assert.ok(plano.wildfly?.argumentosDoRun.includes('127.0.0.1:8081:8080'));
  assert.equal(plano.banco?.cadastro.porta, 1522);
  assert.equal(plano.wildfly?.cadastro.container, 'dev-wildfly');
});

test('a senha do SYS não vai na linha de comando: o -e leva só o nome da variável', () => {
  const plano = montarPlanoDeCriacao({ nome: 'dev', banco: { sgbd: 'oracle', porta: 1521 } });
  const argumentos = plano.banco!.argumentosDoRun;

  assert.equal(argumentos[argumentos.indexOf('-e') + 1], 'ORACLE_PWD');
  assert.equal(plano.rede, null);
  assert.ok(!argumentos.includes('--network'));
});

test('SQL Server cadastra o database jiva com o usuário da imagem', () => {
  const plano = montarPlanoDeCriacao({ nome: 'sql', banco: { sgbd: 'sqlserver', porta: 1433 } });

  assert.equal(plano.banco?.container, 'sql-sqlserver');
  assert.equal(plano.banco?.cadastro.nomeDoServico, 'jiva');
  assert.equal(plano.banco?.cadastro.sgbd, 'sqlserver');
});

test('senha do SYS começa por letra e só tem letra e número', () => {
  assert.match(gerarSenhaDoSys(), /^[A-Za-z][A-Za-z0-9]+$/);
});

/*
 * Fora da faixa efêmera (49152+): no Windows ela tem blocos reservados pelo Hyper-V, e a
 * busca a partir de uma porta efêmera podia cair num bloco inteiro indisponível.
 */
const INICIO_DA_FAIXA_DO_TESTE = 30_000;

/** Ocupa a primeira porta que abrir a partir de `INICIO_DA_FAIXA_DO_TESTE`. */
async function ocuparUmaPorta(): Promise<{ porta: number; servidor: Server }> {
  for (let porta = INICIO_DA_FAIXA_DO_TESTE; ; porta++) {
    const servidor = createServer();
    const abriu = await new Promise<boolean>((resolver) => {
      servidor.once('error', () => resolver(false));
      servidor.listen(porta, '127.0.0.1', () => resolver(true));
    });
    if (abriu) return { porta, servidor };
  }
}

test('porta ocupada por outro programa ou por cadastro é pulada', async () => {
  const { porta: ocupada, servidor } = await ocuparUmaPorta();

  try {
    const escolhida = await escolherPortaLivre(ocupada, new Set([ocupada + 1]));
    assert.ok(escolhida > ocupada + 1);
  } finally {
    servidor.close();
  }
});

test('quem assina depois recebe o que já saiu e o fim', async () => {
  const criacoes = new CriacoesEmContainer();
  let terminou: (evento: EventoDaCriacao) => void = () => {};
  const fim = new Promise<EventoDaCriacao>((resolver) => (terminou = resolver));

  const id = criacoes.iniciar(async (escrever) => {
    escrever('baixando');
    return { banco: null, base: null, senhaDoSys: null, conexaoParaOWpm: null };
  }, terminou);
  await fim;

  const recebidos: string[] = [];
  criacoes.assinar(id, (evento) => recebidos.push(evento.tipo));

  assert.deepEqual(recebidos, ['saida', 'concluida']);
  assert.equal(criacoes.emAndamento(), null);
  assert.equal(
    criacoes.assinar('desconhecida', () => {}),
    null,
  );
});
