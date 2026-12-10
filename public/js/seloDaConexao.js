/**
 * O selo de cada sistema em Configurações › Sankhya, a partir do estado real que o backend
 * devolve em `/api/sankhya/credenciais` (`src/sankhya/estadoDaConexao.ts`): o mesmo do
 * sino. O texto diz o estado (não só a cor), e a ação é o botão ao lado.
 */

function doisDigitos(valor) {
  return String(valor).padStart(2, '0');
}

/** `DD/MM HH:MM` no horário local. */
function diaEHora(iso) {
  const data = new Date(iso);
  return (
    `${doisDigitos(data.getDate())}/${doisDigitos(data.getMonth() + 1)} ` +
    `${doisDigitos(data.getHours())}:${doisDigitos(data.getMinutes())}`
  );
}

/**
 * `{ texto, classe, acao }`: `classe` é a da paleta dos selos (`ok`, `atencao`, `erro` ou
 * nenhuma); `acao` é `entrar`, `renovar` ou `null` (sem botão).
 */
export function seloDaConexao(status = {}) {
  if (status.estado === 'conectado') {
    return {
      texto: status.venceEm ? `Conectado até ${diaEHora(status.venceEm)}` : 'Conectado',
      classe: 'ok',
      acao: status.renovarHoje ? 'renovar' : null,
    };
  }
  if (status.estado === 'pede-codigo') {
    return { texto: 'Pede código', classe: 'atencao', acao: 'entrar' };
  }
  if (status.estado === 'vencida') {
    return { texto: 'Vencida', classe: 'erro', acao: 'entrar' };
  }
  // Sem Sankhya ID não há como entrar: os campos do cartão é que pedem o e-mail e a senha.
  return { texto: 'Desconectado', classe: '', acao: status.definido ? 'entrar' : null };
}
