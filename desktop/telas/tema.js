'use strict';

/*
 * Tema do Painel nas telas do shell (o preload de cada tela expõe `temaHub`). O inicial vem
 * pronto do preload e é aplicado aqui, no <head>, de forma síncrona: a tela já é desenhada no
 * tema certo. As trocas chegam depois, pelo `aoMudar`.
 */
function aplicarTemaDoPainel(tema) {
  document.documentElement.dataset.theme = tema === 'light' ? 'light' : 'dark';
}
aplicarTemaDoPainel(window.temaHub.inicial);
window.temaHub.aoMudar(aplicarTemaDoPainel);
