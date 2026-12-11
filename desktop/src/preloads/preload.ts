/**
 * Bridge mínima, só para a UI local confiável (index.html, carregado por loadFile).
 * Nenhuma aba remota (Hub/ERP/Experience/Link/avulsa) recebe este preload.
 *
 * Sem `agenda.fetch`/`experience.*`/`os.*`: essas operações continuam sendo chamadas
 * HTTP normais feitas pelo próprio painel (rodando dentro da aba Hub) contra o
 * backend, como hoje — o shell não duplica esse caminho, só dá a barra de abas e o
 * status.
 */
import { contextBridge, ipcRenderer } from 'electron';

/*
 * Tema do Painel nesta tela (aplicado por `telas/tema.js`). Repetido em cada preload porque o
 * preload com sandbox não importa arquivo local.
 */
contextBridge.exposeInMainWorld('temaHub', {
  /** Lido na carga do preload, síncrono: a tela já nasce no tema certo, sem piscar. */
  inicial: ipcRenderer.sendSync('tema:atual') as unknown,
  aoMudar: (cb: (tema: string) => void) => ipcRenderer.on('tema:mudou', (_e, tema) => cb(tema)),
});

contextBridge.exposeInMainWorld('hub', {
  tabs: {
    mostrar: (id: string) => ipcRenderer.invoke('tabs:mostrar', id),
    recarregar: (id: string) => ipcRenderer.invoke('tabs:recarregar', id),
    recarregarSemCache: (id: string) => ipcRenderer.invoke('tabs:recarregarSemCache', id),
    /** Menu do clique direito numa guia, na posição informada (coordenadas da janela). */
    abrirMenuDaGuia: (id: string, x: number, y: number) =>
      ipcRenderer.invoke('tabs:abrirMenuDaGuia', id, x, y),
    aoMostrar: (cb: (id: string) => void) => ipcRenderer.on('tabs:ativa', (_e, id) => cb(id)),
  },
  guias: {
    /** Estado das guias de cima (rotulo e se estao visiveis) — a barra redesenha com isto. */
    aoAtualizar: (cb: (guias: Array<{ id: string; rotulo: string; visivel: boolean }>) => void) =>
      ipcRenderer.on('guias:estado', (_e, guias) => cb(guias)),
    estado: () => ipcRenderer.invoke('guias:estado'),
    /** Guias com estado a mostrar (`carregando`, `erro`, `pede-login`), por id. */
    carga: () => ipcRenderer.invoke('guias:carga'),
    aoMudarCarga: (cb: (estados: Record<string, string>) => void) =>
      ipcRenderer.on('guias:carga', (_e, estados) => cb(estados)),
  },
  links: {
    listar: () => ipcRenderer.invoke('links:lista'),
    fechar: (origin: string) => ipcRenderer.invoke('links:fechar', origin),
    aoAtualizarLista: (
      cb: (lista: Array<{ origin: string; titulo: string; visivel: boolean }>) => void,
    ) => ipcRenderer.on('links:lista', (_e, lista) => cb(lista)),
  },
  avulsas: {
    /** Guia de navegação livre do botão `+`, aberta no Google. */
    abrir: () => ipcRenderer.invoke('avulsas:abrir'),
    listar: () => ipcRenderer.invoke('avulsas:lista'),
    /** Texto da barra de endereço: URL, domínio sem protocolo ou termo de busca. */
    navegar: (id: string, texto: string) => ipcRenderer.invoke('avulsas:navegar', id, texto),
    voltar: (id: string) => ipcRenderer.invoke('avulsas:voltar', id),
    avancar: (id: string) => ipcRenderer.invoke('avulsas:avancar', id),
    fechar: (id: string) => ipcRenderer.invoke('avulsas:fechar', id),
    aoAtualizarLista: (
      cb: (
        lista: Array<{
          id: string;
          titulo: string;
          url: string;
          podeVoltar: boolean;
          podeAvancar: boolean;
          visivel: boolean;
        }>,
      ) => void,
    ) => ipcRenderer.on('avulsas:lista', (_e, lista) => cb(lista)),
  },
  atalhos: {
    /** A wiki numa guia avulsa (foca a que já estiver aberta). */
    abrirWiki: () => ipcRenderer.invoke('atalhos:wiki'),
    /** O "Reportar problema ou sugerir" do painel. */
    abrirRelato: () => ipcRenderer.invoke('atalhos:relato'),
  },
  menu: {
    /**
     * Abre o menu do aplicativo na posição informada (coordenadas da janela). Aberto pelo
     * teclado, o foco já vai para o primeiro item.
     */
    abrir: (x: number, y: number, porTeclado: boolean) =>
      ipcRenderer.invoke('menu:abrir', x, y, porTeclado),
  },
  comunicacao: {
    /** Abre o serviço no painel de meia tela, ou o esconde se já estiver aberto. */
    alternar: (servico: string) => ipcRenderer.invoke('comunicacao:alternar', servico),
    /** `origem` só entra no log de quem escondeu o painel. */
    ocultar: (origem: string) => ipcRenderer.invoke('comunicacao:ocultar', origem),
    /** Serviço aberto no painel, ou `null` quando ele some — a barra destaca o botão. */
    aoMudarAtivo: (cb: (servico: string | null) => void) =>
      ipcRenderer.on('comunicacao:ativo', (_e, servico) => cb(servico)),
    /** Quais botões aparecem na barra — escolha feita no menu da engrenagem. */
    estado: () => ipcRenderer.invoke('comunicacao:estado'),
    aoMudarServicos: (cb: (servicos: Array<{ servico: string; habilitado: boolean }>) => void) =>
      ipcRenderer.on('comunicacao:servicos', (_e, servicos) => cb(servicos)),
    abrirMenu: (x: number, y: number, porTeclado: boolean) =>
      ipcRenderer.invoke('comunicacao:abrirMenu', x, y, porTeclado),
    /** Lê a conversa aberta no WhatsApp/Chat e leva o contato para o HUB salvar. */
    salvarContato: () => ipcRenderer.invoke('comunicacao:salvarContato'),
    /** `exata` falso: o serviço só diz que há não lidas, sem quantas (o Chat). */
    aoMudarNaoLidas: (
      cb: (dados: { servico: string; quantidade: number; exata: boolean }) => void,
    ) => ipcRenderer.on('comunicacao:naoLidas', (_e, dados) => cb(dados)),
    /** Só chega quando você não está vendo o serviço: é a hora de tocar o som. */
    aoMensagemNova: (cb: (servico: string) => void) =>
      ipcRenderer.on('comunicacao:mensagemNova', (_e, servico) => cb(servico)),
  },
  downloads: {
    estado: () => ipcRenderer.invoke('downloads:estado'),
    aoAtualizar: (
      cb: (
        lista: Array<{
          id: number;
          nome: string;
          recebidos: number;
          total: number;
          estado: 'baixando' | 'concluido' | 'cancelado' | 'interrompido';
          motivo: string;
          sumiu: boolean;
          podeTentarDeNovo: boolean;
        }>,
      ) => void,
    ) => ipcRenderer.on('downloads:estado', (_e, lista) => cb(lista)),
    /** Abre a lista com a borda direita no ponto dado (coordenadas da janela). */
    abrir: (x: number, y: number) => ipcRenderer.invoke('downloads:abrir', x, y),
  },
  layout: {
    definirAlturaTopo: (altura: number) => ipcRenderer.invoke('layout:definirAlturaTopo', altura),
    definirLarguraLateral: (largura: number) =>
      ipcRenderer.invoke('layout:definirLarguraLateral', largura),
  },
});
