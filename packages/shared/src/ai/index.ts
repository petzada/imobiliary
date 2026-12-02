// Parte da IA comum ao app e às filas (E14): modelos, preços, limites, pedidos, prompts e as
// checagens do que a IA devolve. Importa de `../contracts` (as checagens, também das regras de
// `../format` e `../legal`). Não há cliente de API aqui: o navegador nunca fala com a IA.
export * from './avaliacao';
export * from './limites';
export * from './modelos';
export * from './pedido';
export * from './prompts/texto-v1';
export * from './texto';
export * from './trabalho';
