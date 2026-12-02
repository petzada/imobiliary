// O que a rota usa fora do `component` e vai para o pacote principal (o da vitrine): só o
// mínimo. O título está em `../-titulos` e os textos das telas em `-passos/textos`.
export const PASSOS = ['dados', 'creci', 'endereco', 'imoveis', 'situacao'] as const;
export type Passo = (typeof PASSOS)[number];
