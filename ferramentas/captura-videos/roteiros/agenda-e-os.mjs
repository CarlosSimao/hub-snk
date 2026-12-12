/**
 * Vídeo da aba "Agenda e OS" do site (`site/videos/agenda-e-os.mp4`).
 *
 * O HUB SNK roda sobre os dados fictícios da captura da wiki, e a agenda, a situação no
 * Experience e os lançamentos vêm das mesmas rotas simuladas da página Agenda de Recursos
 * (`captura-wiki/roteiros/agenda-de-recursos.mjs`). O lançamento de OS e o de ocorrência
 * vão só até o formulário preenchido e são cancelados; mesmo assim, as rotas de gravação
 * ficam bloqueadas aqui, para nada chegar ao SankhyaOm nem ao Experience.
 *
 * A guia Experience é a real, com a sessão do usuário (`node gravar.mjs --entrar`), e sai
 * inteira borrada (`borrao.mjs`): só menus e cabeçalhos ficam legíveis. Nela o roteiro só
 * olha a tela inicial, sem abrir nem alterar nada.
 */
import {
  DIA_DE_HOJE,
  dia,
  outroDiaQueNaoHoje,
  simularAgenda,
  simularConsulta,
} from '../../captura-wiki/roteiros/agenda-de-recursos.mjs';

export const usaSessaoDoExperience = true;
export const titulo = 'Agenda e OS';
export const texto = 'A Agenda de Recursos no HUB, ligada ao Experience.';
export const topicos = [
  'Agenda de Recursos em calendário',
  'Situação de cada evento no Experience',
  'Lançar OS pelo evento',
  'Lançar ocorrência: férias, folga, atestado',
];

const LEITURA_CURTA_MS = 2500;
const LEITURA_MS = 4000;
const LEITURA_LONGA_MS = 5000;
const ROLAGEM_MS = 1200;
/** O que grava no ERP ou no Experience: bloqueado durante a gravação inteira. */
const ROTAS_QUE_GRAVAM = ['/api/agenda/lancar-os', '/api/agenda/ocorrencias'];
const HOST_DO_EXPERIENCE = 'experience.sankhya.com.br';
const ESPERA_DO_EXPERIENCE_MS = 60_000;
const guiaExperience = (moldura) => moldura.locator('#abas button[data-id="experience"]');
const guiaPainel = (moldura) => moldura.locator('#abas button[data-id="hub"]');

/** A guia Experience recarregada: assim o documento já nasce com o borrão. */
async function prepararExperience(pagina) {
  const experience = await pagina(
    (url) => URL.canParse(url) && new URL(url).hostname === HOST_DO_EXPERIENCE,
  );
  await experience.reload();
  await experience.locator('thead th').first().waitFor({ timeout: ESPERA_DO_EXPERIENCE_MS });
  return experience;
}

const agenda = (painel, seletor) => painel.locator(`#visualizacao-agenda ${seletor}`);
const celula = (painel, numero) => agenda(painel, `.celula-calendario[data-dia="${dia(numero)}"]`);

async function esperarSituacoes(painel) {
  await painel.waitForFunction(
    () =>
      ![...document.querySelectorAll('.selo-situacao')].some(
        (selo) => selo.checkVisibility() && selo.textContent.startsWith('Verificando'),
      ),
  );
}

/** Rolagem suave até o elemento, como a de quem usa a roda do mouse. */
export async function rolarAte(painel, alvo, bloco = 'center') {
  await alvo.evaluate(
    (elemento, posicao) => elemento.scrollIntoView({ behavior: 'smooth', block: posicao }),
    bloco,
  );
  await painel.waitForTimeout(ROLAGEM_MS);
}

/** Guia Experience, pronta em `preparar`. */
let experience;

export async function preparar({ painel, pagina, pausa }) {
  experience = await prepararExperience(pagina);
  // Com a sessão do Experience, o HUB consultaria as OS reais: nenhuma entra na tela.
  await painel.route(/\/api\/os\//, (rota) =>
    rota.request().method() === 'GET' ? rota.fulfill({ json: { itens: [] } }) : rota.abort(),
  );
  const estado = { importadoEm: Date.now() - 20 * 60_000 };
  await simularAgenda(painel, estado);
  await simularConsulta(painel, estado);
  for (const caminho of ROTAS_QUE_GRAVAM) {
    await painel.route(
      (url) => url.pathname === caminho,
      (rota) => (rota.request().method() === 'GET' ? rota.fallback() : rota.abort()),
    );
  }
  await painel.click('#btn-visualizacao-agenda');
  await agenda(painel, '.celula-calendario').first().waitFor();
  await painel.waitForSelector('.camada-carregando', { state: 'detached' });
  await esperarSituacoes(painel);
  await painel.mouse.move(0, 0);
  await pausa(1000);
}

export async function roteiro(cena) {
  const { painel, legenda, pausa } = cena;

  // Calendário
  await legenda(
    painel,
    'Agenda de Recursos',
    'A sua agenda do SankhyaOm num calendário, com os eventos do mês.',
  );
  await cena.apontar(painel, celula(painel, 21));
  await pausa(LEITURA_MS);
  cena.poster();

  // Situação no Experience
  await cena.clicar(painel, celula(painel, DIA_DE_HOJE));
  await esperarSituacoes(painel);
  const detalhe = agenda(painel, '.detalhe-dia-agenda');
  await rolarAte(painel, detalhe, 'end');
  await legenda(
    painel,
    'Situação no Experience',
    'Cada evento mostra se já tem OS lançada, tarefa aberta ou nada lançado.',
    { lado: 'direita' },
  );
  await cena.apontar(painel, detalhe.locator('.selo-situacao').first());
  await pausa(LEITURA_LONGA_MS);

  // Lançar OS pelo evento
  const botaoLancarOs = agenda(painel, 'button').filter({ hasText: 'Lançar OS' }).first();
  await legenda(
    painel,
    'Lançar OS pelo evento',
    'Sem abrir o Experience: os dados vêm do evento.',
    {
      lado: 'direita',
    },
  );
  await cena.clicar(painel, botaoLancarOs, { pausaDepois: 800 });
  await painel.waitForSelector('#modal-lancar-os[open]');
  await legenda(
    painel,
    'Lançar OS pelo evento',
    'Data, horário e intervalo já vêm preenchidos; descreva as tarefas.',
    {
      lado: 'direita',
    },
  );
  await cena.apontar(painel, '#campo-inicio-os');
  await pausa(LEITURA_CURTA_MS);
  await cena.digitar(painel, '#campo-tarefas-os', 'Treinamento do módulo de compras.');
  await pausa(1000);
  await cena.apontar(painel, '#btn-salvar-lancar-os');
  await legenda(
    painel,
    'Um clique e a OS está no Experience',
    'O selo do evento passa a mostrar a OS lançada.',
    {
      lado: 'direita',
    },
  );
  await pausa(LEITURA_MS);
  await cena.clicar(painel, '#btn-cancelar-lancar-os');

  // No Experience real (borrado)
  await cena.clicar(cena.moldura, guiaExperience(cena.moldura), { pausaDepois: 1200 });
  await legenda(
    experience,
    'No Experience',
    'A OS lançada pelo HUB vai para a tarefa do projeto, aqui no Experience.',
    {
      lado: 'direita',
    },
  );
  await cena.apontar(experience, experience.locator('thead th', { hasText: 'Status' }));
  await pausa(LEITURA_LONGA_MS);
  await legenda(experience, null);
  await cena.clicar(cena.moldura, guiaPainel(cena.moldura), { pausaDepois: 800 });

  // Lançar ocorrência
  await rolarAte(painel, painel.locator('#btn-lancar-ocorrencia'), 'center');
  await legenda(
    painel,
    'Lançar ocorrência',
    'Férias, folga, atestado e os outros motivos do SankhyaOm.',
    {
      lado: 'direita',
    },
  );
  await cena.clicar(painel, '#btn-lancar-ocorrencia', { pausaDepois: 800 });
  await painel.waitForSelector('#modal-ocorrencia[open]');
  await painel.waitForSelector('#btn-salvar-ocorrencia:not([disabled])');
  await cena.apontar(painel, '#campo-motivo-ocorrencia');
  await painel.selectOption('#campo-motivo-ocorrencia', { label: 'Férias' });
  await pausa(LEITURA_CURTA_MS);
  await cena.digitar(painel, '#campo-observacao-ocorrencia', 'Férias de fim de ano');
  await legenda(painel, 'Lançar ocorrência', 'Vai direto para o SankhyaOm, sem sair do HUB.', {
    lado: 'direita',
  });
  await cena.apontar(painel, '#btn-salvar-ocorrencia');
  await pausa(LEITURA_MS);
  await cena.clicar(painel, '#btn-cancelar-ocorrencia');
  await legenda(painel, 'Agenda e OS', 'E o aviso de evento sem OS, para nada ficar sem lançar.', {
    lado: 'direita',
  });
  await pausa(LEITURA_MS);
}
