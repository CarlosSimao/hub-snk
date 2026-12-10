/**
 * Cliente do shell para o backend: empurra a sessão do Experience capturada na aba
 * (ver sessions.ts) para `Credenciais`/`SessaoDoDesktop` do lado do backend, e limpa
 * no logout real — ver src/rotas/rotasSankhya.ts (`POST`/`DELETE /api/sankhya/desktop/sessao/:sistema`).
 * Usa o mesmo token do bridge (mesma direção de confiança, ver bridgeServer.ts).
 */
import { HUB_URL } from '../config';
import { garantirToken } from './tokenStore';
import { logEvento } from '../log';

/** `false` em qualquer falha (rede ou HTTP) — quem chama decide se tenta de novo. */
async function chamar(caminho: string, init: RequestInit): Promise<boolean> {
  try {
    const resposta = await fetch(`${HUB_URL}${caminho}`, {
      ...init,
      headers: { ...init.headers, 'x-hub-token': garantirToken() },
      signal: AbortSignal.timeout(10_000),
    });
    if (!resposta.ok) {
      logEvento('backend-push-falhou', { caminho, status: resposta.status });
      return false;
    }
    return true;
  } catch (err) {
    logEvento('backend-push-indisponivel', { caminho, erro: String(err) });
    return false;
  }
}

export function pushSessaoExperience(dados: {
  usuario: string;
  token: string;
  expira: string;
}): Promise<boolean> {
  return chamar('/api/sankhya/desktop/sessao/sankhya-experience', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(dados),
  });
}

/** `desde` identifica a suspensão: o backend não repete a notificação da mesma. */
export function avisarLoginAutomaticoSuspenso(desde: string): Promise<boolean> {
  return chamar('/api/sistema/login-automatico-suspenso', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ desde }),
  });
}

/** Login pedido sem o Sankhya ID salvo: o backend avisa uma vez por sistema. */
export function avisarSankhyaIdAusente(sistema: string): Promise<boolean> {
  return chamar('/api/sistema/sankhya-id-ausente', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sistema }),
  });
}

/**
 * Entrar no sistema só anda com o usuário (código, Google, sessão vencida). `desde`
 * identifica o pedido: o backend não repete a notificação do mesmo.
 */
export function avisarSankhyaPrecisaDoUsuario(pedido: {
  sistema: string;
  motivo: string;
  desde: string;
}): Promise<boolean> {
  const { sistema, motivo, desde } = pedido;
  return chamar('/api/sistema/sankhya-precisa-do-usuario', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sistema, motivo, desde }),
  });
}

export function limparSessaoExperience(): Promise<boolean> {
  return chamar('/api/sankhya/desktop/sessao/sankhya-experience', { method: 'DELETE' });
}
