'use strict';

const containerGuias = document.getElementById('guias');
const botoesFixos = document.querySelectorAll('#abas [role="tab"]');
const containerClientes = document.getElementById('abasClientes');
const containerAvulsas = document.getElementById('abasAvulsas');
let abaAtiva = 'hub';
/** Estado de carga de cada guia, vindo do shell: `carregando`, `erro` ou `pede-login`. */
let estadosDasGuias = {};

/** Nome que o leitor de tela lê junto da guia, e a dica do ponto ao parar o mouse em cima. */
const DESCRICAO_DO_ESTADO = {
  carregando: { nome: 'carregando', dica: 'Carregando…' },
  erro: { nome: 'não carregou', dica: 'Não carregou: abra a guia para ver o motivo' },
  'pede-login': { nome: 'pede login', dica: 'O Sankhya pede login nesta guia' },
};

/** O elemento com `data-id`: o botão da guia fixa ou a moldura da guia que fecha. */
function elementosDasGuias() {
  return containerGuias.querySelectorAll('[data-id]');
}

/** O botão com o papel de guia dentro do elemento (ou ele mesmo, na guia fixa). */
function botaoDaGuia(elemento) {
  return elemento.matches('[role="tab"]') ? elemento : elemento.querySelector('[role="tab"]');
}

function guiasVisiveis() {
  return [...containerGuias.querySelectorAll('[role="tab"]')].filter(
    (botao) => !botao.closest('[hidden]'),
  );
}

/** Uma guia só entra no Tab: a ativa, ou a primeira visível quando nenhuma está na tela. */
function atualizarFocoDasGuias() {
  const visiveis = guiasVisiveis();
  const alvo =
    visiveis.find((botao) => botao.getAttribute('aria-selected') === 'true') ?? visiveis[0];
  for (const botao of containerGuias.querySelectorAll('[role="tab"]')) {
    botao.tabIndex = botao === alvo ? 0 : -1;
  }
}

function marcarAtiva(id) {
  abaAtiva = id;
  for (const elemento of elementosDasGuias()) {
    const ativa = elemento.dataset.id === id;
    elemento.classList.toggle('ativa', ativa);
    botaoDaGuia(elemento).setAttribute('aria-selected', String(ativa));
  }
  atualizarFocoDasGuias();
  atualizarBarraDeEndereco();
  atualizarRecarregar();
}

async function mostrarAba(id) {
  const resultado = await window.hub.tabs.mostrar(id);
  if (resultado.ok) marcarAtiva(id);
}

function definirVisibilidade(botao, visivel) {
  if (!botao) return;
  botao.hidden = !visivel;
  botao.setAttribute('aria-hidden', String(!visivel));
}

for (const botao of botoesFixos) {
  botao.addEventListener('click', () => mostrarAba(botao.dataset.id));
}

/*
 * Teclado na lista de guias, como numa lista de guias de verdade: setas e Home/End andam entre
 * as guias visíveis, Enter ou espaço abre a guia focada e Delete fecha a que tem ×.
 */
const PASSO_DA_SETA = { ArrowRight: 1, ArrowLeft: -1 };

function guiaDestinoDaTecla(tecla, visiveis, indice) {
  if (tecla in PASSO_DA_SETA) {
    return visiveis[(indice + PASSO_DA_SETA[tecla] + visiveis.length) % visiveis.length];
  }
  if (tecla === 'Home') return visiveis[0];
  if (tecla === 'End') return visiveis[visiveis.length - 1];
  return null;
}

containerGuias.addEventListener('keydown', (evento) => {
  const atual = evento.target.closest('[role="tab"]');
  if (!atual) return;
  if (evento.key === 'Delete') {
    const fechar = atual.parentElement.querySelector('.fechar');
    if (!fechar) return;
    evento.preventDefault();
    fechar.click();
    return;
  }
  const visiveis = guiasVisiveis();
  const destino = guiaDestinoDaTecla(evento.key, visiveis, visiveis.indexOf(atual));
  if (!destino) return;
  evento.preventDefault();
  for (const botao of visiveis) botao.tabIndex = botao === destino ? 0 : -1;
  destino.focus();
});

/** Ponto de estado ao lado do nome da guia; some quando a guia está quieta. */
function aplicarIndicador(elemento) {
  const botao = botaoDaGuia(elemento);
  const estado = estadosDasGuias[elemento.dataset.id];
  let indicador = botao.querySelector('.indicador');
  if (!estado) {
    indicador?.remove();
    return;
  }
  if (!indicador) {
    indicador = document.createElement('span');
    indicador.setAttribute('role', 'img');
    botao.appendChild(indicador);
  }
  indicador.className = `indicador ${estado}`;
  indicador.setAttribute('aria-label', DESCRICAO_DO_ESTADO[estado].nome);
  indicador.title = DESCRICAO_DO_ESTADO[estado].dica;
}

function aplicarIndicadores() {
  for (const elemento of elementosDasGuias()) aplicarIndicador(elemento);
  atualizarRecarregar();
}

window.hub.guias.aoMudarCarga((estados) => {
  estadosDasGuias = estados;
  aplicarIndicadores();
});
window.hub.guias.carga().then((estados) => {
  estadosDasGuias = estados;
  aplicarIndicadores();
});

const botaoRecarregar = document.getElementById('recarregar');
const DICA_DO_RECARREGAR = 'Recarregar a guia ativa (Shift+clique: sem cache)';
botaoRecarregar.addEventListener('click', (evento) => {
  // Shift+clique é o Ctrl+F5: busca tudo de novo no servidor, sem o cache.
  if (evento.shiftKey) {
    window.hub.tabs.recarregarSemCache(abaAtiva);
  } else {
    window.hub.tabs.recarregar(abaAtiva);
  }
});

/** Gira enquanto a guia ativa carrega de verdade, e não um tanto fixo por clique. */
function atualizarRecarregar() {
  const carregando = estadosDasGuias[abaAtiva] === 'carregando';
  botaoRecarregar.classList.toggle('girando', carregando);
  botaoRecarregar.title = carregando ? `Carregando… ${DICA_DO_RECARREGAR}` : DICA_DO_RECARREGAR;
}

document.getElementById('wiki').addEventListener('click', () => window.hub.atalhos.abrirWiki());
document.getElementById('ajuda').addEventListener('click', () => window.hub.atalhos.abrirRelato());

/*
 * Botão de downloads: pulsa enquanto baixa e ganha um ponto vermelho quando um download falha,
 * até a lista ser aberta — a falha fica à vista mesmo com a lista fechada.
 */
const botaoBaixados = document.getElementById('baixados');
const falhasJaVistas = new Set();
let downloads = [];

function falhou(download) {
  return download.estado === 'interrompido';
}

function atualizarBotaoDeDownloads(lista) {
  downloads = lista;
  // Como no navegador: só aparece depois do primeiro download.
  botaoBaixados.hidden = lista.length === 0;
  botaoBaixados.classList.toggle(
    'baixando',
    lista.some((d) => d.estado === 'baixando'),
  );
  const falhaNova = lista.some((d) => falhou(d) && !falhasJaVistas.has(d.id));
  botaoBaixados.classList.toggle('falhou', falhaNova);
  const rotulo = falhaNova ? 'Downloads: um download falhou' : 'Downloads';
  botaoBaixados.title = rotulo;
  botaoBaixados.setAttribute('aria-label', rotulo);
}
botaoBaixados.addEventListener('click', () => {
  for (const download of downloads) if (falhou(download)) falhasJaVistas.add(download.id);
  atualizarBotaoDeDownloads(downloads);
  const { right, bottom } = botaoBaixados.getBoundingClientRect();
  window.hub.downloads.abrir(right, bottom);
});
window.hub.downloads.aoAtualizar(atualizarBotaoDeDownloads);
window.hub.downloads.estado().then(atualizarBotaoDeDownloads);

/** Clique vindo do Enter ou do espaço (`detail` zero): o menu abre com o foco no primeiro item. */
function abertoPeloTeclado(evento) {
  return evento.detail === 0;
}

document.getElementById('menu').addEventListener('click', (evento) => {
  const { left, bottom } = evento.currentTarget.getBoundingClientRect();
  window.hub.menu.abrir(left, bottom, abertoPeloTeclado(evento));
});

/**
 * Guia de cliente ou avulsa: a moldura leva o rótulo, que é a guia de verdade (botão com o
 * papel de guia), e o × que fecha. O × fica fora do Tab: pelo teclado, Delete fecha.
 */
function criarGuiaFechavel(id, titulo, visivel, fecharGuia) {
  const moldura = document.createElement('span');
  moldura.className = 'guia aba-cliente' + (id === abaAtiva ? ' ativa' : '');
  moldura.dataset.id = id;
  definirVisibilidade(moldura, visivel);

  const guia = document.createElement('button');
  guia.type = 'button';
  guia.setAttribute('role', 'tab');
  guia.setAttribute('aria-selected', String(id === abaAtiva));
  guia.title = titulo;
  const rotulo = document.createElement('span');
  rotulo.className = 'rotulo';
  rotulo.textContent = titulo;
  guia.appendChild(rotulo);
  guia.addEventListener('click', () => mostrarAba(id));
  moldura.appendChild(guia);

  const fechar = document.createElement('button');
  fechar.type = 'button';
  fechar.className = 'fechar';
  fechar.tabIndex = -1;
  fechar.textContent = '×';
  fechar.title = 'Fechar (Delete)';
  fechar.setAttribute('aria-label', `Fechar ${titulo}`);
  fechar.addEventListener('click', async (evento) => {
    evento.stopPropagation();
    await fecharGuia(id);
  });
  moldura.appendChild(fechar);
  aplicarIndicador(moldura);
  return moldura;
}

/**
 * Redesenha uma fileira de guias sem tirar o foco de quem usa o teclado: ele volta para a
 * mesma guia (ou o mesmo ×), pelo id. Se a guia saiu (fechada pelo Delete), vai para a guia
 * que entra no Tab.
 */
function redesenharMantendoFoco(container, redesenhar) {
  const focado = container.contains(document.activeElement) ? document.activeElement : null;
  const id = focado?.closest('[data-id]')?.dataset.id;
  const noFechar = focado?.classList.contains('fechar') ?? false;
  redesenhar();
  atualizarFocoDasGuias();
  if (!focado) return;
  const moldura = id ? container.querySelector(`[data-id="${CSS.escape(id)}"]`) : null;
  const alvo = moldura?.querySelector(noFechar ? '.fechar' : '[role="tab"]');
  (alvo ?? containerGuias.querySelector('[role="tab"][tabindex="0"]'))?.focus();
}

function renderizarAbasClientes(lista) {
  // A barra pode crescer (quebrar linha) conforme guias de cliente abrem/fecham — o
  // shell reposiciona as WebContentsView pela altura informada, então precisa saber.
  setTimeout(informarAlturaTopo, 0);
  redesenharMantendoFoco(containerClientes, () =>
    containerClientes.replaceChildren(
      ...lista.map(({ origin, titulo, visivel }) =>
        criarGuiaFechavel(origin, titulo, visivel, window.hub.links.fechar),
      ),
    ),
  );
}

window.hub.links.aoAtualizarLista(renderizarAbasClientes);
window.hub.links.listar().then(renderizarAbasClientes);

/*
 * Guias avulsas do `+`: navegação livre, com barra de endereço. A lista chega a cada
 * navegação, com URL e histórico — a barra de endereço desenha a da guia ativa.
 */
const barraEndereco = document.getElementById('barraEndereco');
const campoEndereco = document.getElementById('endereco');
const botaoVoltar = document.getElementById('voltar');
const botaoAvancar = document.getElementById('avancar');
let abasAvulsas = [];

function avulsaAtiva() {
  return abasAvulsas.find((aba) => aba.id === abaAtiva);
}

/** Digitando: a página pode navegar sozinha no meio, e não pode apagar o que foi escrito. */
function digitandoEndereco() {
  return document.hasFocus() && document.activeElement === campoEndereco;
}

function atualizarBarraDeEndereco() {
  const aba = avulsaAtiva();
  if (barraEndereco.hidden !== !aba) {
    barraEndereco.hidden = !aba;
    setTimeout(informarAlturaTopo, 0);
  }
  if (!aba) return;
  botaoVoltar.disabled = !aba.podeVoltar;
  botaoAvancar.disabled = !aba.podeAvancar;
  if (!digitandoEndereco()) campoEndereco.value = aba.url;
}

function renderizarAbasAvulsas(lista) {
  abasAvulsas = lista;
  // Chega a cada navegação da guia avulsa: sem manter o foco, as setas paravam de andar.
  redesenharMantendoFoco(containerAvulsas, () =>
    containerAvulsas.replaceChildren(
      ...lista.map(({ id, titulo, visivel }) => {
        const guia = criarGuiaFechavel(id, titulo, visivel, window.hub.avulsas.fechar);
        guia.classList.add('aba-avulsa');
        return guia;
      }),
    ),
  );
  atualizarBarraDeEndereco();
  setTimeout(informarAlturaTopo, 0);
}

window.hub.avulsas.aoAtualizarLista(renderizarAbasAvulsas);
window.hub.avulsas.listar().then(renderizarAbasAvulsas);

// Como no Chrome: a guia nova já abre com o cursor no endereço.
document.getElementById('novaGuia').addEventListener('click', async () => {
  await window.hub.avulsas.abrir();
  campoEndereco.focus();
});

campoEndereco.addEventListener('focus', () => campoEndereco.select());
campoEndereco.addEventListener('keydown', async (evento) => {
  const aba = avulsaAtiva();
  if (!aba) return;
  if (evento.key === 'Escape') {
    campoEndereco.value = aba.url;
    campoEndereco.blur();
    return;
  }
  if (evento.key !== 'Enter') return;
  const resultado = await window.hub.avulsas.navegar(aba.id, campoEndereco.value);
  campoEndereco.blur();
  // Recusado (vazio, `file:`): volta a mostrar onde a guia está.
  if (!resultado.ok) campoEndereco.value = aba.url;
});

botaoVoltar.addEventListener('click', () => window.hub.avulsas.voltar(abaAtiva));
botaoAvancar.addEventListener('click', () => window.hub.avulsas.avancar(abaAtiva));

window.hub.tabs.aoMostrar(marcarAtiva);

// Clique direito em qualquer guia: recarregar, com ou sem cache, aquela guia — não a ativa.
document.getElementById('barra').addEventListener('contextmenu', (evento) => {
  const guia = evento.target.closest('#guias [data-id]');
  if (!guia) return;
  evento.preventDefault();
  window.hub.tabs.abrirMenuDaGuia(guia.dataset.id, evento.clientX, evento.clientY);
});

function informarAlturaTopo() {
  window.hub.layout.definirAlturaTopo(document.getElementById('barra').offsetHeight);
}
window.addEventListener('resize', informarAlturaTopo);
informarAlturaTopo();

/**
 * Guias escondidas pelo menu do aplicativo.
 *
 * Esconder e' so' visual: a guia continua carregada no shell, entao trazer de volta e'
 * instantaneo. O botao sai da barra, e a altura muda — por isso informa a altura de novo,
 * senao o conteudo das guias fica com um vao (ou sobrepondo a barra).
 */
function aplicarEstadoDasGuias(guias) {
  for (const { id, visivel } of guias) {
    definirVisibilidade(containerGuias.querySelector(`[data-id="${CSS.escape(id)}"]`), visivel);
  }
  atualizarFocoDasGuias();
  setTimeout(informarAlturaTopo, 0);
}

window.hub.guias.aoAtualizar(aplicarEstadoDasGuias);
window.hub.guias.estado().then(aplicarEstadoDasGuias);

/**
 * Barra lateral de comunicação: cada botão abre o serviço no painel por cima das guias, ou o
 * esconde se ele já estiver aberto — quem decide é o shell (src/interface/comunicacao.ts).
 */
const barraLateral = document.getElementById('lateral');
const botoesComunicacao = document.querySelectorAll('#servicos button[data-servico]');
const botaoAlternarLateral = document.getElementById('alternarLateral');
/** Preferência só desta tela: nada no shell depende dela, então não vai para o `userData`. */
const CHAVE_LATERAL_OCULTA = 'hub.lateralOculta';
let servicoAtivo = null;
/** Conversas não lidas por serviço, pelo título da página (só o WhatsApp informa). */
const naoLidasPorServico = new Map();
const LIMITE_DO_CONTADOR = 99;

const botaoSalvarContato = document.getElementById('salvarContato');
/** Só nestes serviços há uma conversa de onde tirar o contato. */
const SERVICOS_COM_CONTATO = new Set(['whatsapp', 'chat']);

function marcarServicoAtivo(servico) {
  servicoAtivo = servico;
  botaoSalvarContato.hidden = !SERVICOS_COM_CONTATO.has(servico);
  for (const botao of botoesComunicacao) {
    botao.classList.toggle('ativa', botao.dataset.servico === servico);
  }
  atualizarPiscar();
}

/** Pisca quem tem não lidas e não está aberto: aberto, você já está vendo. */
function atualizarPiscar() {
  for (const botao of botoesComunicacao) {
    const servico = botao.dataset.servico;
    const temNaoLidas = (naoLidasPorServico.get(servico) ?? 0) > 0;
    botao.classList.toggle('piscando', temNaoLidas && servico !== servicoAtivo);
  }
}

function botaoDoServico(servico) {
  return document.querySelector(`#servicos button[data-servico="${CSS.escape(servico)}"]`);
}

function textoDoContador(quantidade, exata) {
  if (!exata) return '';
  return quantidade > LIMITE_DO_CONTADOR ? `${LIMITE_DO_CONTADOR}+` : String(quantidade);
}

function mostrarNaoLidas({ servico, quantidade, exata }) {
  naoLidasPorServico.set(servico, quantidade);
  const contador = botaoDoServico(servico)?.querySelector('.contador');
  if (contador) {
    contador.hidden = quantidade === 0;
    contador.classList.toggle('ponto', !exata);
    contador.textContent = textoDoContador(quantidade, exata);
  }
  atualizarPiscar();
}

/** Botão de serviço desabilitado no menu da engrenagem some da barra. */
function aplicarServicosHabilitados(servicos) {
  for (const { servico, habilitado } of servicos) {
    const botao = botaoDoServico(servico);
    if (botao) botao.hidden = !habilitado;
  }
}

for (const botao of botoesComunicacao) {
  botao.addEventListener('click', () => window.hub.comunicacao.alternar(botao.dataset.servico));
}
botaoSalvarContato.addEventListener('click', () => window.hub.comunicacao.salvarContato());
window.hub.comunicacao.aoMudarAtivo(marcarServicoAtivo);
window.hub.comunicacao.aoMudarNaoLidas(mostrarNaoLidas);
window.hub.comunicacao.aoMensagemNova(tocarSomDeMensagemNova);
window.hub.comunicacao.aoMudarServicos(aplicarServicosHabilitados);
window.hub.comunicacao.estado().then(aplicarServicosHabilitados);

document.getElementById('configurarServicos').addEventListener('click', (evento) => {
  const { right, top } = evento.currentTarget.getBoundingClientRect();
  window.hub.comunicacao.abrirMenu(right, top, abertoPeloTeclado(evento));
});

/*
 * Som sintetizado com Web Audio, como o das notificações do Painel (public/js/app.js), mas
 * com duas notas subindo — dá para distinguir de ouvido uma mensagem de um aviso do HUB.
 */
const NOTAS_DA_MENSAGEM_HZ = [784, 1175];
const DURACAO_DA_NOTA_S = 0.18;
const INTERVALO_ENTRE_NOTAS_S = 0.12;
const VOLUME_DA_MENSAGEM = 0.2;
const VOLUME_SILENCIOSO = 0.0001;
const SUBIDA_DO_VOLUME_S = 0.02;
/* Criado no primeiro som: o navegador pode recusar um contexto de áudio antes disso. */
let contextoDeAudio = null;

function tocarSomDeMensagemNova() {
  try {
    contextoDeAudio ??= new AudioContext();
    void contextoDeAudio.resume();
    const inicio = contextoDeAudio.currentTime;
    NOTAS_DA_MENSAGEM_HZ.forEach((frequencia, indice) => {
      const comeco = inicio + indice * INTERVALO_ENTRE_NOTAS_S;
      const oscilador = contextoDeAudio.createOscillator();
      const volume = contextoDeAudio.createGain();
      oscilador.type = 'sine';
      oscilador.frequency.value = frequencia;
      volume.gain.setValueAtTime(VOLUME_SILENCIOSO, comeco);
      volume.gain.exponentialRampToValueAtTime(VOLUME_DA_MENSAGEM, comeco + SUBIDA_DO_VOLUME_S);
      volume.gain.exponentialRampToValueAtTime(VOLUME_SILENCIOSO, comeco + DURACAO_DA_NOTA_S);
      oscilador.connect(volume).connect(contextoDeAudio.destination);
      oscilador.start(comeco);
      oscilador.stop(comeco + DURACAO_DA_NOTA_S);
    });
  } catch (erro) {
    // Sem áudio (sem saída de som): o ícone pisca mesmo assim.
    console.warn('Som de mensagem nova indisponível:', erro);
  }
}

// Clique fora do painel que cai nesta página (a barra de guias): esconde o painel. Clique
// numa guia o shell já percebe pela troca de foco.
document.addEventListener('mousedown', (evento) => {
  if (!servicoAtivo || barraLateral.contains(evento.target)) return;
  window.hub.comunicacao.ocultar('clique-fora-do-painel');
});

function informarLarguraLateral() {
  window.hub.layout.definirLarguraLateral(barraLateral.offsetWidth);
}

function lerLateralOculta() {
  try {
    return localStorage.getItem(CHAVE_LATERAL_OCULTA) === 'S';
  } catch {
    // Armazenamento indisponível: abre com a barra visível, que é o padrão.
    return false;
  }
}

function gravarLateralOculta(oculta) {
  try {
    localStorage.setItem(CHAVE_LATERAL_OCULTA, oculta ? 'S' : 'N');
  } catch (err) {
    console.error('preferência da barra lateral não gravada', err);
  }
}

function aplicarLateralOculta(oculta) {
  document.body.classList.toggle('lateral-oculta', oculta);
  const rotulo = oculta ? 'Exibir barra de comunicação' : 'Ocultar barra de comunicação';
  botaoAlternarLateral.title = rotulo;
  botaoAlternarLateral.setAttribute('aria-label', rotulo);
  botaoAlternarLateral.setAttribute('aria-expanded', String(!oculta));
  // Sem os botões à vista, o painel aberto ficaria sem como ser fechado pela barra.
  if (oculta && servicoAtivo) window.hub.comunicacao.ocultar('barra-lateral-ocultada');
  informarLarguraLateral();
  // A barra de guias perde ou ganha largura e pode quebrar linha, mudando de altura.
  setTimeout(informarAlturaTopo, 0);
}

botaoAlternarLateral.addEventListener('click', () => {
  const oculta = !document.body.classList.contains('lateral-oculta');
  gravarLateralOculta(oculta);
  aplicarLateralOculta(oculta);
});

aplicarLateralOculta(lerLateralOculta());
