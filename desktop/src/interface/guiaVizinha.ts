/**
 * Guia a `passo` posições da ativa, dando a volta nas pontas. Sem guia ativa (todas
 * escondidas), começa da ponta. `undefined` quando não há para onde ir.
 */
export function guiaVizinha(ids: string[], ativa: string, passo: 1 | -1): string | undefined {
  const atual = ids.indexOf(ativa);
  if (atual === -1) return ids.at(passo === 1 ? 0 : -1);
  const vizinha = ids[(atual + passo + ids.length) % ids.length];
  return vizinha === ativa ? undefined : vizinha;
}
