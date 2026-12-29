/**
 * Ponte da barra do Ctrl+F (barraDeBusca.html) — só o que ela precisa: saber que abriu,
 * buscar, receber o contador e pedir para fechar. Nenhuma outra página recebe este preload.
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

interface ResultadoDaBusca {
  atual: number;
  total: number;
}

contextBridge.exposeInMainWorld('barraDeBusca', {
  aoAbrir: (cb: () => void) => ipcRenderer.on('barraDeBusca:abrir', () => cb()),
  aoResultado: (cb: (resultado: ResultadoDaBusca) => void) =>
    ipcRenderer.on('barraDeBusca:resultado', (_e, resultado) => cb(resultado)),
  buscar: (texto: string, paraTras: boolean) =>
    ipcRenderer.invoke('barraDeBusca:buscar', texto, paraTras),
  fechar: () => ipcRenderer.invoke('barraDeBusca:fechar'),
});
