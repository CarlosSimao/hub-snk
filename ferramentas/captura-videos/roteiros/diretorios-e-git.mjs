/**
 * Vídeo da aba "Diretórios e Git" do site (`site/videos/diretorios-e-git.mp4`).
 *
 * O HUB SNK roda sobre os dados fictícios da captura da wiki: o diagnóstico do Git é de
 * verdade, sobre os repositórios de mentira de `preparar-dados.mjs` (um em dia, um com
 * arquivo alterado fora da branch principal, um sem remoto). `semear` cadastra na Fazenda Boa
 * Vista uma pasta de entregas sem Git, ao lado dos clones. A tela mostra os clones em
 * `C:\Workspace` e o Git AutoSync é o simulado da página dele
 * (`captura-wiki/roteiros/git-autosync.mjs`), como no roteiro de Diretórios da wiki.
 *
 * Nada roda na máquina nem sai dela: os botões de abrir a pasta, o terminal e a IDE só são
 * apontados, e as rotas deles ficam bloqueadas mesmo assim; todo `/api/autosync` (commit,
 * push, sincronizar) responde pela simulação; Copiar comando e o link do remoto não são
 * clicados.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  idFicticio,
  marcarPastaSemGit,
  mostrarRepositoriosEmCWorkspace,
  simularAutosync,
} from '../../captura-wiki/roteiros/git-autosync.mjs';
import { rolarAte } from './agenda-e-os.mjs';

export const titulo = 'Diretórios e Git';
export const texto = 'As pastas de cada cliente, com o Git conferido sozinho.';
export const topicos = [
  'Diretórios com ou sem Git',
  'Pasta, terminal e IDE com um clique',
  'Diagnóstico e bolinhas coloridas',
  'Branch principal e remoto',
  'Git AutoSync: commit e push automáticos',
];

const LEITURA_CURTA_MS = 2500;
const LEITURA_MS = 4000;
const LEITURA_LONGA_MS = 5000;
const PAUSA_ENTRE_BOTOES_MS = 1200;
const CLIENTE_EM_DIA = 'Fazenda Boa Vista';
const CLIENTE_COM_PENDENCIA = 'Indústria Alfa';
const REPOSITORIO_EM_DIA = 'boavista-pesagem';
const REPOSITORIO_COM_PENDENCIA = 'alfa-embalagens';
const PASTA_SEM_GIT = 'boavista-entregas';
/** Os botões que abririam programas da máquina: nenhum pedido deles chega ao HUB SNK. */
const ROTA_DE_ABRIR_PROGRAMA = /\/api\/clientes\/[^/]+\/repositorios\/[^/]+\/abrir-/;

export function semear(pastaDeDados) {
  const arquivo = join(pastaDeDados, 'clientes.json');
  const dados = JSON.parse(readFileSync(arquivo, 'utf8'));
  const cliente = dados.clientes.find((item) => item.nome === CLIENTE_EM_DIA);
  const pasta = join(dirname(cliente.repositorios[0].caminhoLocal), PASTA_SEM_GIT);
  mkdirSync(pasta, { recursive: true });
  writeFileSync(join(pasta, 'Manual da pesagem.md'), '# Manual da pesagem em grupo\n');
  cliente.repositorios.push({ id: idFicticio(`r-${PASTA_SEM_GIT}`), caminhoLocal: pasta });
  writeFileSync(arquivo, JSON.stringify(dados, null, 2));
  marcarPastaSemGit(PASTA_SEM_GIT);
}

const itemDaLista = (painel, nome) => painel.locator('.item-cliente', { hasText: nome });
const secao = (painel, tituloDaSecao) =>
  painel.locator('.detalhe .secao-recursos', {
    has: painel.locator('h3', { hasText: tituloDaSecao }),
  });
const linhaDoDiretorio = (painel, nome) =>
  secao(painel, 'Diretórios').locator('.linha-recurso', { hasText: nome });

export async function preparar({ painel, pausa }) {
  await mostrarRepositoriosEmCWorkspace(painel);
  await simularAutosync(painel);
  await painel.route(ROTA_DE_ABRIR_PROGRAMA, (rota) => rota.abort());
  await painel.click('#btn-visualizacao-clientes');
  await itemDaLista(painel, CLIENTE_COM_PENDENCIA).locator('.ponto-situacao').waitFor();
  await painel.mouse.move(0, 0);
  await pausa(1000);
}

async function abrirDiretoriosDoCliente(cena, nome) {
  const { painel } = cena;
  await cena.clicar(painel, itemDaLista(painel, nome));
  await cena.clicar(painel, painel.locator('.detalhe-abas button', { hasText: 'Diretórios' }));
  await secao(painel, 'Diretórios').locator('.situacao-git').first().waitFor();
}

async function mostrarBolinhas(cena) {
  const { painel, legenda, pausa } = cena;
  await legenda(
    painel,
    'Bolinhas da situação do Git',
    'Cada cliente mostra a pior situação entre os repositórios dele.',
    { lado: 'direita' },
  );
  await cena.apontar(painel, itemDaLista(painel, CLIENTE_COM_PENDENCIA).locator('.ponto-situacao'));
  await pausa(LEITURA_MS);
  await legenda(
    painel,
    'Bolinha do topo',
    'Resume todos os clientes e pisca quando algum repositório pede atenção.',
    { lado: 'direita' },
  );
  await cena.apontar(painel, '#indicador-git-global');
  await pausa(LEITURA_MS);
}

async function mostrarDiretorios(cena) {
  const { painel, legenda, pausa } = cena;
  await abrirDiretoriosDoCliente(cena, CLIENTE_EM_DIA);
  await legenda(
    painel,
    'Diretórios do cliente',
    'As pastas dele na sua máquina: o clone de um repositório ou qualquer outra.',
    { lado: 'direita' },
  );
  await cena.apontar(painel, secao(painel, 'Diretórios').locator('h3'));
  await pausa(LEITURA_MS);
  await legenda(painel, 'Pasta sem Git', 'Fica sem selo, e isso não é erro.', { lado: 'direita' });
  await cena.apontar(painel, linhaDoDiretorio(painel, PASTA_SEM_GIT).locator('.recurso-info'));
  await pausa(LEITURA_CURTA_MS);
  await legenda(
    painel,
    'Diagnóstico do Git',
    'Repositório ganha o selo com a branch e a pendência mais grave. Verde: em dia.',
    { lado: 'direita' },
  );
  await cena.apontar(painel, linhaDoDiretorio(painel, REPOSITORIO_EM_DIA).locator('.situacao-git'));
  cena.poster();
  await pausa(LEITURA_LONGA_MS);
}

async function mostrarBotoesDeAbrir(cena) {
  const { painel, legenda, pausa } = cena;
  const linha = linhaDoDiretorio(painel, REPOSITORIO_EM_DIA);
  await legenda(
    painel,
    'Pasta, terminal e IDE',
    'Um clique abre a pasta, o terminal ou a IDE já no diretório.',
    { lado: 'direita' },
  );
  for (const rotulo of ['Abrir a pasta', 'Abrir o terminal', 'Abrir IDE']) {
    await cena.apontar(painel, linha.locator(`[aria-label^="${rotulo}"]`));
    await pausa(PAUSA_ENTRE_BOTOES_MS);
  }
  await pausa(LEITURA_CURTA_MS);
}

async function mostrarAutosyncDoCliente(cena) {
  const { painel, legenda, pausa } = cena;
  const autosync = secao(painel, 'AutoSync');
  await rolarAte(painel, autosync, 'center');
  await legenda(
    painel,
    'Git AutoSync (opcional, Windows)',
    'Commit e push automáticos todo dia; aqui o repositório entra ou sai da rodada.',
    { lado: 'direita' },
  );
  await cena.apontar(
    painel,
    autosync
      .locator('.linha-recurso', { hasText: REPOSITORIO_EM_DIA })
      .locator('.selos-do-autosync'),
  );
  await pausa(LEITURA_LONGA_MS);
}

async function mostrarBranchPrincipalERemoto(cena) {
  const { painel, legenda, pausa } = cena;
  await abrirDiretoriosDoCliente(cena, CLIENTE_COM_PENDENCIA);
  const linha = linhaDoDiretorio(painel, REPOSITORIO_COM_PENDENCIA);
  await legenda(
    painel,
    'Branch principal',
    'O repositório está fora da develop, a principal cadastrada: o selo fica amarelo.',
    { lado: 'direita' },
  );
  await cena.clicar(painel, linha.locator('.situacao-git button.selo-situacao'));
  await linha.locator('.lista-pendencias').waitFor();
  await cena.apontar(painel, linha.locator('.lista-pendencias'));
  await pausa(LEITURA_MS);
  await legenda(
    painel,
    'Pendências e comandos',
    'Cada uma com o comando Git que resolve, pronto para copiar. Nada é executado.',
    { lado: 'direita' },
  );
  await cena.apontar(painel, linha.locator('.pendencia-comando code').first());
  await pausa(LEITURA_MS);
  await legenda(
    painel,
    'Remoto',
    'A seta abre o remoto; o diagnóstico compara com a última posição que o clone conhece.',
    { lado: 'direita' },
  );
  await cena.apontar(painel, linha.locator('.recurso-url'));
  await pausa(LEITURA_MS);
}

async function mostrarAbaDoAutosync(cena) {
  const { painel, legenda, pausa } = cena;
  await cena.clicar(painel, '#btn-visualizacao-autosync');
  const quandoRoda = painel.locator('#mount-autosync .secao-recursos', {
    has: painel.locator('h3', { hasText: 'Quando roda' }),
  });
  await quandoRoda.waitFor();
  await legenda(
    painel,
    'Aba Git AutoSync',
    'Os horários da rodada, os repositórios e o log, num lugar só.',
    { lado: 'direita' },
  );
  await cena.apontar(painel, quandoRoda);
  await pausa(LEITURA_LONGA_MS);
}

export async function roteiro(cena) {
  await mostrarBolinhas(cena);
  await mostrarDiretorios(cena);
  await mostrarBotoesDeAbrir(cena);
  await mostrarAutosyncDoCliente(cena);
  await mostrarBranchPrincipalERemoto(cena);
  await mostrarAbaDoAutosync(cena);
}
