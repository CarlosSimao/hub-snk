import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  lerCredencialDoGoogle,
  NOME_DO_ARQUIVO_DA_CREDENCIAL,
} from './drive/credencialDoGoogle.ts';

const PORTA_PADRAO = 4100;
const HOST_PADRAO = '127.0.0.1';
const HOSTS_DE_LOOPBACK = new Set(['127.0.0.1', '::1', 'localhost']);
const PONTE_DO_DESKTOP_URL_PADRAO = 'http://127.0.0.1:4103';

const raizDoProjeto = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function lerPorta(): number {
  const bruto = process.env.HUB_PORTA;
  if (!bruto) {
    return PORTA_PADRAO;
  }

  const porta = Number(bruto);
  if (!Number.isInteger(porta) || porta < 1 || porta > 65535) {
    throw new Error(`HUB_PORTA inválida: "${bruto}". Informe um inteiro entre 1 e 65535.`);
  }

  return porta;
}

/**
 * A única autenticação do HUB SNK é o token do shell, um arquivo local, trafegando
 * em HTTP puro. Escutar fora do loopback exporia o token, o cadastro com as senhas e
 * a abertura de executáveis da máquina à rede, e o aplicativo desktop não tem uso
 * para isso: só o loopback é aceito.
 */
function lerHost(): string {
  const bruto = process.env.HUB_HOST;
  if (!bruto) {
    return HOST_PADRAO;
  }

  if (!HOSTS_DE_LOOPBACK.has(bruto)) {
    throw new Error(
      `HUB_HOST="${bruto}" exporia o HUB SNK para outras máquinas da rede. ` +
        'O servidor fala HTTP puro, devolve as senhas do cadastro pela API e ' +
        `abre programas do sistema operacional. Use ${[...HOSTS_DE_LOOPBACK].join(', ')}.`,
    );
  }

  return bruto;
}

/**
 * O diretório de dados é configurável para permitir apontá-lo para uma pasta
 * sincronizada com a nuvem sem alterar código.
 *
 * O nome padrão carrega o do projeto porque a pasta costuma acabar dentro do
 * Drive ou do OneDrive do usuário, ao lado de outras: `dados` sozinho não diria
 * de quem é.
 */
function lerDiretorioDeDados(): string {
  const bruto = process.env.HUB_DADOS_DIR;
  return bruto ? resolve(bruto) : join(raizDoProjeto, 'dados-hub-snk');
}

/**
 * O shell desktop passa o caminho explicitamente. O padrão repete o dele
 * (`app.getPath('appData')`: `%APPDATA%` no Windows, `~/.config` no Linux) para
 * quem sobe o backend sozinho com `npm run dev` enquanto o shell está aberto.
 */
function lerArquivoDeTokenDoDesktop(): string {
  const bruto = process.env.DESKTOP_BRIDGE_TOKEN_FILE;
  if (bruto) {
    return bruto;
  }

  const pastaDeDadosDeAplicativos = process.env.APPDATA ?? join(homedir(), '.config');
  return join(pastaDeDadosDeAplicativos, 'sankhya-hub', 'ipc', 'desktop-token.txt');
}

/**
 * Desliga a exigência do token do shell na API, para desenvolver o painel no
 * navegador com `npm run dev` sem o shell aberto. Precisa ser explícito: com o
 * shell aberto (`SANKHYA_HUB_BACKEND=externo`) o token já chega por cookie.
 */
function lerAutenticacaoDoPainelDesligada(): boolean {
  return process.env.HUB_SEM_TOKEN?.trim() === '1';
}

/**
 * Pasta do Git AutoSync: `config.json`, `status.json`, log e `bin/`. A mesma variável
 * que o próprio autosync respeita, para os dois olharem o mesmo lugar.
 */
function lerPastaDoAutosync(): string {
  const bruto = process.env.GIT_AUTOSYNC_HOME?.trim();
  return bruto ? resolve(bruto) : join(homedir(), '.git-autosync');
}

/**
 * Pasta com um pacote do autosync já extraído, para testar um build antes de publicar
 * a Release. Ausente, o normal: a instalação pela tela baixa da Release mais recente.
 */
function lerPacoteDoAutosync(): string | null {
  const bruto = process.env.HUB_AUTOSYNC_PACOTE?.trim();
  return bruto ? resolve(bruto) : null;
}

/**
 * `%LOCALAPPDATA%\HubSnk` do app instalado, repassado pelo shell desktop só quando
 * empacotado: é onde a instalação pela aba Git deixa o que a desinstalação do HUB SNK
 * usa para remover o Git AutoSync junto.
 */
function lerPastaDoInstalador(): string | null {
  const bruto = process.env.HUB_PASTA_DO_INSTALADOR?.trim();
  return bruto ? resolve(bruto) : null;
}

/**
 * Pasta em que o shell desktop grava `desktop.log` e `backend.log`, repassada por ele.
 * O relato de problema lê o final dos dois arquivos daqui. Sem o shell (`npm run dev`),
 * cai numa subpasta dos dados, que simplesmente não terá log para anexar.
 */
function lerPastaDeLog(): string {
  const bruto = process.env.HUB_PASTA_DE_LOG?.trim();
  return bruto ? resolve(bruto) : join(lerDiretorioDeDados(), 'log');
}

/**
 * Chave da API do Trello do aplicativo HUB SNK (Power-Up no portal do Trello). Não é
 * segredo: o que dá acesso à conta é o token de cada usuário, que fica no cofre. Vazia, a
 * publicação no Trello aparece como não disponível. A variável serve para testar outra chave.
 */
const CHAVE_DA_API_DO_TRELLO = '1299f283472ffd7d4eb8c838302e6331';

function lerChaveDaApiDoTrello(): string {
  return process.env.HUB_TRELLO_API_KEY?.trim() || CHAVE_DA_API_DO_TRELLO;
}

/**
 * Endereço que recebe os relatos de problema e sugestões: o serviço de suporte do HUB
 * SNK, onde o relato vira uma issue num repositório privado do GitHub, visível só ao
 * mantenedor. É o destino que o aviso de privacidade promete.
 *
 * `HUB_ENDERECO_DO_SUPORTE` ausente usa esse padrão. Com valor, aponta outro destino
 * (testes, homologação). Definida mas vazia (ou só espaços), desliga o relato: devolve
 * `null`, o diálogo avisa que o envio está desativado e a rota responde `503`.
 */
const ENDERECO_DO_SUPORTE_PADRAO = 'https://hub-snk-suporte.carlos-snuk.workers.dev/api/relatos';

export function lerEnderecoDoSuporte(ambiente: NodeJS.ProcessEnv = process.env): string | null {
  const bruto = ambiente['HUB_ENDERECO_DO_SUPORTE'];
  if (bruto === undefined) return ENDERECO_DO_SUPORTE_PADRAO;
  return bruto.trim() || null;
}

/**
 * Estado do backup que é desta máquina — quando foi o último, o que já subiu para o
 * Drive, a restauração à espera do reinício. Fica ao lado da pasta de log, e não na de
 * dados, pelo mesmo motivo do id do relato: o que está na pasta de dados entra no backup.
 */
function lerPastaDeEstadoDoBackup(): string {
  return join(lerPastaDeLog(), '..', 'backup');
}

export const configuracao = {
  porta: lerPorta(),
  host: lerHost(),
  diretorioPublico: join(raizDoProjeto, 'public'),
  diretorioDeDados: lerDiretorioDeDados(),
  ponteDoDesktopUrl: process.env.SANKHYA_DESKTOP_BRIDGE_URL ?? PONTE_DO_DESKTOP_URL_PADRAO,
  ponteDoDesktopTokenFile: lerArquivoDeTokenDoDesktop(),
  autenticacaoDoPainelDesligada: lerAutenticacaoDoPainelDesligada(),
  pastaDoAutosync: lerPastaDoAutosync(),
  pacoteDoAutosync: lerPacoteDoAutosync(),
  pastaDoInstalador: lerPastaDoInstalador(),
  pastaDeLog: lerPastaDeLog(),
  enderecoDoSuporte: lerEnderecoDoSuporte(),
  chaveDaApiDoTrello: lerChaveDaApiDoTrello(),
  credencialDoGoogle: lerCredencialDoGoogle(
    join(raizDoProjeto, NOME_DO_ARQUIVO_DA_CREDENCIAL),
    process.env,
  ),
  pastaDeEstadoDoBackup: lerPastaDeEstadoDoBackup(),
} as const;
