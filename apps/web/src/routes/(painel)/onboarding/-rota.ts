// O que a rota usa fora do `component`: vai para o pacote principal (o da vitrine), então fica
// só o mínimo. Os textos das telas estão em `-passos/textos`.
export const PASSOS = ['dados', 'creci', 'endereco', 'imoveis', 'situacao'] as const;
export type Passo = (typeof PASSOS)[number];

export const TITULO = 'Primeiros passos';
