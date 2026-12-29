/**
 * Prints da página Bandeja e segundo plano da wiki (`site/wiki/bandeja.html`).
 *
 * O ícone da bandeja, o menu dele e o aviso do Windows são do sistema: saem da área de
 * trabalho fictícia (`printDoSistema`).
 */
export async function roteiro({ printDoSistema }) {
  // Telas do sistema: área de trabalho fictícia do Windows
  await printDoSistema('fechar-01-aviso', {
    cena: 'aviso',
    titulo: 'O HUB SNK continua aberto',
    corpo:
      'Ele fica na bandeja, perto do relógio. Para encerrar, clique com o botão direito no ícone e escolha Sair.',
  });
  await printDoSistema('fechar-02-icone', { cena: 'bandeja' });
  await printDoSistema('menu-01-menu', { cena: 'menu' });
  await printDoSistema('iniciar-01-caixa', {
    cena: 'menu',
    destaque: 'Iniciar HUB SNK automaticamente',
  });
  await printDoSistema('sair-01-bandeja', { cena: 'menu', destaque: 'Sair' });
}
