// A fila `notify.send` nos bindings do Worker; quem consome é a E11-04.
import '@tanstack/react-start/server-only';
import { env } from 'cloudflare:workers';
import type { PublicarAviso } from './convites';

export const publicarAviso: PublicarAviso = (mensagem) => env.QUEUE_NOTIFY_SEND.send(mensagem);
