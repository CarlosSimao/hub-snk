/**
 * Menu do aplicativo.
 *
 * Substitui o menu padrão do Electron (File/Edit/View/Window, em inglês e cheio de itens
 * que não significam nada aqui) por um menu que fala das guias do hub.
 */
import {
  Menu,
  app,
  type BrowserWindow,
  type MenuItem,
  type MenuItemConstructorOptions,
} from 'electron';
import type { SituacaoDoAtalhoGlobal } from './atalhoGlobal';
import { abrirJanelaDeAtalhos } from './janelaDeAtalhos';
import { ID_DO_MENU_EDITAR, PREFIXO_DE_ITEM_RECUADO } from './menuFlutuante';
import {
  alternarInspetor,
  alternarObjetosDoBanco,
  alternarRaioX,
  preferenciasDoInspetor,
} from './inspetor';
import { alternarRuffle, ruffleLigado } from './ruffle';
import {
  ATUALIZACAO_AUTOMATICA_SUPORTADA,
  alternarAtualizacaoAutomatica,
  atualizacaoAutomaticaLigada,
  estadoDaAtualizacao,
  procurarAtualizacoes,
  reiniciarParaAtualizar,
  tentarAtualizarDeNovo,
  versaoProntaParaInstalar,
} from '../atualizacao';
import { rotuloDaAtualizacao } from '../situacaoDaAtualizacao';
import type { TabManager } from './tabs';

const EH_MAC = process.platform === 'darwin';

/**
 * No Mac as teclas passam pelo menu antes de chegar à página: sem um item com o papel de
 * copiar, colar e companhia, Cmd+C e Cmd+V não fazem nada nos campos de texto. No Windows
 * e no Linux o Chromium as trata sozinho.
 */
const MENU_EDITAR: MenuItemConstructorOptions = {
  id: ID_DO_MENU_EDITAR,
  label: 'Editar',
  submenu: [
    { label: 'Desfazer', role: 'undo' },
    { label: 'Refazer', role: 'redo' },
    { type: 'separator' },
    { label: 'Recortar', role: 'cut' },
    { label: 'Copiar', role: 'copy' },
    { label: 'Colar', role: 'paste' },
    { label: 'Selecionar tudo', role: 'selectAll' },
  ],
};

/** O que o menu aciona fora dele: as buscas, as guias e o estado do atalho global. */
export interface AcoesDoMenu {
  abrirBuscaRapida(): void;
  buscarNaPagina(): void;
  fecharGuia(): void;
  alternarGuia(passo: 1 | -1): void;
  situacaoDoAtalhoGlobal(): SituacaoDoAtalhoGlobal;
}

export function montarMenu(
  janela: () => BrowserWindow | null,
  tabs: () => TabManager | null,
  acoes: AcoesDoMenu,
): void {
  const gerenciador = tabs();
  const guiaBloqueada = (id: string): boolean => gerenciador?.guiaBloqueada(id) ?? false;
  const guias = (gerenciador?.guiasAbertas() ?? []).filter((guia) => !guiaBloqueada(guia.id));
  const versaoPronta = versaoProntaParaInstalar();
  const atualizacao = estadoDaAtualizacao();
  const situacaoDaAtualizacao = rotuloDaAtualizacao(atualizacao);
  const inspetor = preferenciasDoInspetor();
  // O menu vale também para os pop-ups e a janela do Meet: um Ctrl+W neles não pode fechar a
  // guia que ficou atrás.
  const soNaJanelaPrincipal =
    (acao: () => void): MenuItemConstructorOptions['click'] =>
    (_item, janelaComFoco) => {
      if (janelaComFoco && janelaComFoco === janela()) acao();
    };
  const menu = Menu.buildFromTemplate([
    {
      label: 'Hub',
      submenu: [
        {
          label: 'Recarregar a guia atual',
          accelerator: 'CmdOrCtrl+R',
          click: () => tabs()?.recarregar(),
        },
        // No Mac o Cmd+F5 liga o VoiceOver e nunca chega ao app.
        {
          label: 'Recarregar sem cache',
          accelerator: EH_MAC ? 'Cmd+Shift+R' : 'CmdOrCtrl+F5',
          click: () => tabs()?.recarregarSemCache(),
        },
        // Segunda tecla do mesmo comando, como no Chrome: o Electron aceita uma só por item,
        // e o item invisível continua respondendo ao atalho no Windows.
        {
          label: 'Recarregar sem cache',
          accelerator: 'CmdOrCtrl+Shift+R',
          visible: false,
          click: () => tabs()?.recarregarSemCache(),
        },
        // No menu, e não só no painel: dentro da guia do SankhyaOm ou de uma base, o
        // Ctrl+K nunca chegaria à página do painel.
        {
          label: 'Busca rápida',
          accelerator: 'CmdOrCtrl+K',
          click: () => acoes.abrirBuscaRapida(),
        },
        // Pelo menu, como o Ctrl+K: com o foco no Experience, a tecla nunca sairia da página.
        {
          label: 'Buscar na página',
          accelerator: 'CmdOrCtrl+F',
          click: () => acoes.buscarNaPagina(),
        },
        { type: 'separator' },
        // Vale para as telas abertas depois: a tela Flex já aberta segue como está até
        // recarregar a guia.
        {
          label: 'Compatibilidade com Flash (Ruffle)',
          type: 'checkbox',
          checked: ruffleLigado(),
          click: () => alternarRuffle(),
        },
        // Tudo vale na hora; desligado, o script das telas abertas só sai ao recarregar.
        {
          label: 'Inspetor de campos do Sankhya',
          type: 'checkbox',
          checked: inspetor.ligado,
          click: () => {
            alternarInspetor();
            montarMenu(janela, tabs, acoes);
          },
        },
        {
          id: `${PREFIXO_DE_ITEM_RECUADO}objetos-do-banco`,
          label: 'Objetos do banco no Inspetor',
          type: 'checkbox',
          visible: inspetor.ligado,
          checked: inspetor.objetosDoBanco,
          click: () => alternarObjetosDoBanco(),
        },
        {
          id: `${PREFIXO_DE_ITEM_RECUADO}raio-x`,
          label: 'Raio-x dos campos',
          type: 'checkbox',
          visible: inspetor.ligado,
          checked: inspetor.raioX,
          click: () => alternarRaioX(),
        },
        // Sair fica na bandeja. No Mac continua aqui: sem o papel `quit` no menu, o Cmd+Q
        // não encerra o aplicativo.
        ...(EH_MAC
          ? [{ type: 'separator' as const }, { label: 'Sair', role: 'quit' as const }]
          : []),
      ],
    },
    ...(EH_MAC ? [MENU_EDITAR] : []),
    {
      label: 'Guias',
      submenu: [
        {
          label: 'Ir para o Painel',
          click: () => tabs()?.mostrar('hub'),
        },
        // Com o acesso de terceiro, as duas guias nem existem para o usuário.
        {
          label: 'Ir para o SankhyaOm',
          visible: !guiaBloqueada('erp'),
          click: () => tabs()?.mostrar('erp'),
        },
        {
          label: 'Ir para o Experience',
          visible: !guiaBloqueada('experience'),
          click: () => tabs()?.mostrar('experience'),
        },
        {
          label: 'Nova guia',
          accelerator: 'CmdOrCtrl+T',
          click: () => tabs()?.abrirAbaAvulsa(),
        },
        {
          label: 'Fechar guia',
          accelerator: 'CmdOrCtrl+W',
          click: soNaJanelaPrincipal(() => acoes.fecharGuia()),
        },
        // Ctrl também no Mac, como nos navegadores: o Cmd+Tab é do sistema.
        {
          label: 'Próxima guia',
          accelerator: 'Ctrl+Tab',
          click: soNaJanelaPrincipal(() => acoes.alternarGuia(1)),
        },
        {
          label: 'Guia anterior',
          accelerator: 'Ctrl+Shift+Tab',
          click: soNaJanelaPrincipal(() => acoes.alternarGuia(-1)),
        },
        // Só agem na guia avulsa: o resto das guias ignora. No Mac, Option+seta pula
        // palavra nos campos de texto: o menu a roubaria de todas as guias.
        {
          label: 'Voltar',
          accelerator: EH_MAC ? 'Cmd+[' : 'Alt+Left',
          click: () => tabs()?.voltar(),
        },
        {
          label: 'Avançar',
          accelerator: EH_MAC ? 'Cmd+]' : 'Alt+Right',
          click: () => tabs()?.avancar(),
        },
        { type: 'separator' },
        { label: 'Mostrar na barra', enabled: false },
        // Uma caixa por guia: marcada = aparece na barra. Esconder nao fecha nem
        // recarrega — a guia continua viva, so' sai de vista.
        ...guias.map((guia) => ({
          label: guia.rotulo,
          type: 'checkbox' as const,
          checked: guia.visivel,
          click: (itemMenu: MenuItem) => {
            const gerenciador = tabs();
            if (!gerenciador) return;
            // O estado real da caixa e' a fonte da visibilidade. Inclusive a ultima
            // guia pode ser ocultada: a view continua carregada em segundo plano.
            const alterou = gerenciador.definirGuiaVisivel(guia.id, itemMenu.checked);
            if (!alterou) montarMenu(janela, tabs, acoes);
          },
        })),
      ],
    },
    {
      label: 'Janela',
      submenu: [
        { label: 'Minimizar', role: 'minimize' },
        { label: 'Tela cheia', role: 'togglefullscreen' },
        { type: 'separator' },
        {
          label: 'Ferramentas de desenvolvedor da guia atual',
          accelerator: 'F12',
          click: () => tabs()?.alternarFerramentasDesenvolvedor(),
        },
        {
          label: 'Ferramentas de desenvolvedor da barra superior',
          accelerator: 'CmdOrCtrl+Shift+I',
          click: () => janela()?.webContents.toggleDevTools(),
        },
      ],
    },
    {
      label: 'Ajuda',
      submenu: [
        {
          label: 'Atalhos',
          click: () => {
            const principal = janela();
            if (principal) abrirJanelaDeAtalhos(principal, acoes.situacaoDoAtalhoGlobal());
          },
        },
        { type: 'separator' },
        // Linha de estado (verificando, baixando, falhou). A versão pronta já tem o item de
        // reiniciar logo abaixo, que diz a mesma coisa.
        {
          label: situacaoDaAtualizacao ?? '',
          enabled: false,
          visible: situacaoDaAtualizacao !== null && versaoPronta === null,
        },
        {
          label: 'Tentar atualizar de novo',
          visible: atualizacao.fase === 'falhou',
          click: () => tentarAtualizarDeNovo(),
        },
        {
          label: `Reiniciar para atualizar para a versão ${versaoPronta ?? ''}`,
          visible: versaoPronta !== null,
          click: () => reiniciarParaAtualizar(),
        },
        {
          label: 'Procurar atualizações',
          click: () => void procurarAtualizacoes(),
        },
        {
          label: 'Atualizar automaticamente',
          visible: ATUALIZACAO_AUTOMATICA_SUPORTADA,
          type: 'checkbox',
          checked: atualizacaoAutomaticaLigada(),
          click: () => alternarAtualizacaoAutomatica(),
        },
        { label: `Versão ${app.getVersion()}`, enabled: false },
      ],
    },
  ]);

  Menu.setApplicationMenu(menu);
  // O menu nativo nao e' reativo: abrir ou fechar uma aba exige reconstruir a lista.
  gerenciador?.aoMudarGuias(() => montarMenu(janela, tabs, acoes));
}

/** Clique direito numa guia: age nela, mesmo que não seja a que está na tela. */
export function menuDaGuia(tabs: () => TabManager | null, id: string): Menu {
  return Menu.buildFromTemplate([
    { label: 'Recarregar', click: () => tabs()?.recarregar(id) },
    { label: 'Recarregar sem cache', click: () => tabs()?.recarregarSemCache(id) },
    {
      label: 'Limpar sessão e recarregar',
      visible: tabs()?.podeLimparSessao(id) ?? false,
      click: () => void tabs()?.limparSessaoERecarregar(id),
    },
  ]);
}
