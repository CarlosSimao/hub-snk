/**
 * Ponte da camada do menu flutuante (menu.html) — só o que ela precisa: receber os
 * itens, escolher um e pedir para fechar. Nenhuma outra página recebe este preload.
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

interface ItemDoMenu {
  id: string;
  tipo: 'titulo' | 'nota' | 'acao' | 'caixa';
  rotulo: string;
  marcado: boolean;
  atalho: string;
}

contextBridge.exposeInMainWorld('menuHub', {
  /** Itens e o ponto (coordenadas da janela) onde o menu abre. */
  aoMostrar: (
    cb: (dados: { itens: ItemDoMenu[]; focarPrimeiro: boolean; x: number; y: number }) => void,
  ) => ipcRenderer.on('menuFlutuante:mostrar', (_e, dados) => cb(dados)),
  escolher: (id: string) => ipcRenderer.invoke('menuFlutuante:escolher', id),
  fechar: () => ipcRenderer.invoke('menuFlutuante:fechar'),
});
