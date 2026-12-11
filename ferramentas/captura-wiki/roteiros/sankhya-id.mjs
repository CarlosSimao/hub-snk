/**
 * Prints da página Sankhya ID e login automático da wiki (`site/wiki/sankhya-id.html`).
 *
 * Nada aqui fala com o Sankhya: o cofre do aplicativo e a janela de login (rota
 * `/api/sankhya/navegador/entrar/:sistema`) respondem por rotas simuladas, e o e-mail e a senha
 * são fictícios. As janelas "Entrar — SankhyaOm" e "Entrar — Experience" e as telas do
 * SankhyaOm e do Experience ficam de fora (são de terceiros). A ordem importa: cada passo
 * parte do estado que o anterior deixou na tela.
 */
export const EMAIL_FICTICIO = 'ana.souza@consultoria.example';
export const SENHA_FICTICIA = 'senha-ficticia';
const CODUSU_FICTICIO = '4817';
const HORAS_DE_SESSAO = 8;

const caminhoE = (caminho) => (url) => url.pathname === caminho;
const comecaCom = (prefixo) => (url) => url.pathname.startsWith(prefixo);

/** Cofre e sessões de mentira, no formato de `/api/sankhya/credenciais`. */
export async function simularCofre(painel, cofre) {
  const venceEm = (sistema) =>
    cofre.sessoes[sistema] ? new Date(Date.now() + HORAS_DE_SESSAO * 3_600_000).toISOString() : '';
  const status = (sistema) => ({
    sistema,
    usuario: cofre.email,
    // O SankhyaOm entra só com o e-mail; o Experience precisa também da senha.
    definido: Boolean(cofre.email && (sistema === 'sankhya-erp' || cofre.senha)),
    aviso: '',
    sessaoCapturada: cofre.sessoes[sistema],
    sessaoExpiraEm: venceEm(sistema),
    // O selo mostra o estado real: conectado até o vencimento, ou desconectado.
    estado: cofre.sessoes[sistema] ? 'conectado' : 'desconectado',
    venceEm: venceEm(sistema),
    renovarHoje: false,
  });
  const sistemaDaUrl = (rota) => new URL(rota.request().url()).pathname.split('/').pop();

  await painel.route(caminhoE('/api/sankhya/shell'), (rota) =>
    rota.fulfill({ json: { disponivel: true } }),
  );
  await painel.route(caminhoE('/api/sankhya/credenciais'), (rota) =>
    rota.fulfill({ json: { credenciais: ['sankhya-erp', 'sankhya-experience'].map(status) } }),
  );
  await painel.route(caminhoE('/api/sankhya/id/senha'), (rota) =>
    rota.fulfill({ json: { senha: cofre.senha } }),
  );
  await painel.route(caminhoE('/api/sankhya/id'), (rota) => {
    if (rota.request().method() === 'POST') {
      const { usuario, senha } = rota.request().postDataJSON();
      Object.assign(cofre, { email: usuario, senha });
    } else {
      Object.assign(cofre, { email: '', senha: '' });
      cofre.sessoes = { 'sankhya-erp': false, 'sankhya-experience': false };
    }
    const { usuario, definido, aviso } = status('sankhya-erp');
    rota.fulfill({ json: { usuario, definido, aviso } });
  });
  // Nenhuma janela nem guia do Sankhya é aberta: a sessão só vira "conectada".
  await painel.route(comecaCom('/api/sankhya/navegador/entrar/'), (rota) => {
    cofre.sessoes[sistemaDaUrl(rota)] = true;
    rota.fulfill({ json: { ok: true, cookies: 3 } });
  });
}

export async function roteiro({ painel, print }) {
  const cofre = {
    email: '',
    senha: '',
    sessoes: { 'sankhya-erp': false, 'sankhya-experience': false },
  };
  await simularCofre(painel, cofre);

  const cartaoDoId = (papel) => painel.locator(`#cartao-sankhya-id [data-papel="${papel}"]`);
  const seloDoSankhyaOm = cartaoDoId('status-sankhya-erp');
  const seloDaExperience = cartaoDoId('status-sankhya-experience');
  const fecharAvisos = () => painel.waitForTimeout(3500);
  const abrirAbaSankhyaId = async () => {
    await painel.click('#btn-configuracao');
    await painel.click('#aba-configuracao-sankhya-id');
    await painel.waitForSelector('#painel-configuracao-sankhya-id:not([hidden])');
  };

  // Conectar o SankhyaOm (Entrar com Google, que abre a janela de login) e o Experience (senha e Conectar)
  await abrirAbaSankhyaId();
  await print('salvar-01-aba', { destacando: ['#aba-configuracao-sankhya-id'] });
  await cartaoDoId('usuario').fill(EMAIL_FICTICIO);
  await print('salvar-02-email', {
    destacando: [cartaoDoId('usuario'), cartaoDoId('entrar-com-google')],
  });
  await cartaoDoId('entrar-com-google').click();
  await seloDoSankhyaOm.filter({ hasText: 'Conectado' }).waitFor();
  await fecharAvisos();
  await print('salvar-03-sankhyaom', { destacando: [seloDoSankhyaOm] });
  await cartaoDoId('senha').fill(SENHA_FICTICIA);
  await print('salvar-04-experience', {
    destacando: [cartaoDoId('senha'), cartaoDoId('conectar-experience')],
  });
  await cartaoDoId('conectar-experience').click();
  await seloDaExperience.filter({ hasText: 'Conectado' }).waitFor();
  await painel.waitForSelector('.aviso');
  await print('salvar-05-conectado', { destacando: [seloDoSankhyaOm, seloDaExperience] });
  await fecharAvisos();
  await print('salvar-06-remover', { destacando: [cartaoDoId('remover')] });

  // Meu código de usuário SankhyaOm (gravado de verdade, nos dados fictícios)
  await painel.fill('#campo-sankhya-om-codusu', CODUSU_FICTICIO);
  await print('codigo-01-preencher', {
    destacando: ['#campo-sankhya-om-codusu', '#btn-salvar-codusu'],
  });
  await painel.click('#btn-salvar-codusu');
  await painel.waitForSelector('.aviso');
  await print('codigo-02-salvo', { destacando: ['.aviso'] });
  await fecharAvisos();

  // Sessão do Experience em segundo plano: o selo mostra que ela vale.
  await print('sessao-experience-01', { destacando: [seloDaExperience] });
  await painel.click('#btn-cancelar-configuracao');

  // Terceiro: só marcado na tela, sem salvar (salvar recarregaria o Painel).
  await painel.click('#btn-configuracao');
  await painel.click('#aba-configuracao-acessos');
  await painel.check('#campo-terceiro');
  const caixaDoMenu = (chave) =>
    painel.locator('label.campo-checkbox', {
      has: painel.locator(`[data-funcionalidade="${chave}"]`),
    });
  await print('terceiro-01-marcar', {
    destacando: [
      painel.locator('label.campo-checkbox', { has: painel.locator('#campo-terceiro') }),
      caixaDoMenu('agenda'),
      caixaDoMenu('os'),
    ],
  });
  await painel.click('#btn-cancelar-configuracao');
}
