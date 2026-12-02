// Uma linha em `notification` por evento, destinatário e canal. O id sai desses três, então a
// chave primária é a idempotência: reentrega da fila não repete o que já saiu.
import { createHash } from 'node:crypto';
import { type Database, leadEvent, notification, withJob } from '@imobiliary/db';
import type { Canal } from '@imobiliary/shared/notify';
import { eq } from 'drizzle-orm';
import type { Escopo } from './dados';

export const MAX_TENTATIVAS = 8;
/** Enquanto uma tentativa está em andamento, ninguém mais envia a mesma linha. */
const POSSE_MS = 30_000;

/** Espera exponencial: 15 s, 30 s, 1 min, 2 min… até 1 h (cerca de 30 min no total). */
export const esperaEmSegundos = (tentativa: number) => Math.min(15 * 2 ** (tentativa - 1), 3600);

export const idDoAviso = (evento: string, destinatario: string, canal: Canal) =>
  `aviso-${createHash('sha256').update(`${evento}|${destinatario}|${canal}`).digest('hex').slice(0, 48)}`;

export interface Linha {
  id: string;
  orgId: string | null;
  userId: string | null;
  leadId: string | null;
  canal: Canal;
  tipo: string;
  /** Id da mensagem da fila. Sem dado pessoal. */
  evento: string;
}

export type Posse =
  | { estado: 'enviar'; tentativa: number }
  | { estado: 'enviado' | 'falhou' }
  /** Outra tentativa em andamento, ou ainda na espera. */
  | { estado: 'esperar'; segundos: number };

interface Controle {
  evento: string;
  /** Antes deste instante não se tenta de novo. */
  liberadoEm?: string;
}

export function reservar(db: Database, escopo: Escopo, linha: Linha, agora: Date): Promise<Posse> {
  const { evento, ...colunas } = linha;
  return withJob(db, escopo, async (tx): Promise<Posse> => {
    await tx
      .insert(notification)
      .values({ ...colunas, dados: { evento } })
      .onConflictDoNothing({ target: notification.id });
    const [atual] = await tx
      .select()
      .from(notification)
      .where(eq(notification.id, linha.id))
      .for('update');
    if (!atual) throw new Error('Aviso sem registro no escopo da mensagem');
    if (atual.status === 'enviado' || atual.status === 'entregue') return { estado: 'enviado' };
    if (atual.status === 'falhou') return { estado: 'falhou' };
    const { liberadoEm } = (atual.dados ?? {}) as unknown as Controle;
    const falta = liberadoEm ? Date.parse(liberadoEm) - agora.getTime() : 0;
    if (falta > 0) return { estado: 'esperar', segundos: Math.ceil(falta / 1000) };
    const tentativa = atual.tentativas + 1;
    const ate = new Date(agora.getTime() + POSSE_MS).toISOString();
    await tx
      .update(notification)
      .set({ tentativas: tentativa, dados: { evento, liberadoEm: ate } })
      .where(eq(notification.id, linha.id));
    return { estado: 'enviar', tentativa };
  });
}

export type Resultado =
  | { estado: 'enviado'; externoId?: string }
  | { estado: 'falhou'; codigo: string }
  | { estado: 'repetir'; codigo: string; segundos: number };

export function concluir(
  db: Database,
  escopo: Escopo,
  linha: Linha,
  resultado: Resultado,
  agora: Date,
) {
  const { id, evento, orgId, leadId, userId, canal } = linha;
  return withJob(db, escopo, async (tx) => {
    if (resultado.estado === 'enviado') {
      await tx
        .update(notification)
        .set({
          status: 'enviado',
          enviadoEm: agora,
          externoId: resultado.externoId ?? null,
          erro: null,
          dados: { evento },
        })
        .where(eq(notification.id, id));
      // Registro de quem recebeu o contato (RF-72).
      if (orgId && leadId && userId) {
        await tx
          .insert(leadEvent)
          .values({ orgId, leadId, tipo: 'aviso', dados: { canal, userId } });
      }
      return;
    }
    const liberadoEm =
      resultado.estado === 'repetir'
        ? new Date(agora.getTime() + resultado.segundos * 1000).toISOString()
        : undefined;
    await tx
      .update(notification)
      .set({
        status: resultado.estado === 'falhou' ? 'falhou' : 'pendente',
        erro: resultado.codigo,
        dados: { evento, liberadoEm },
      })
      .where(eq(notification.id, id));
  });
}
