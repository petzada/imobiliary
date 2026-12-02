// `@imobiliary/shared/notify` (E11-04): canais de aviso, regras de envio e textos. Só no servidor.
// Quem consome a fila `notify.send` é `apps/jobs/src/notify`.
export * from './canal';
export * from './email';
export * from './modelos';
export * from './politica';
export * from './preferencias';
export type { Buscar, PedidoHttp, RespostaHttp } from './web';
export * from './web-push';
