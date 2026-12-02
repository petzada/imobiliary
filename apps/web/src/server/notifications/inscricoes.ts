// Inscrições de Web Push (E09-05): são do usuário, não da organização (RLS `app_proprio`).
// Sem APIs do Worker: os testes rodam este mesmo código.
import { pushSubscription } from '@imobiliary/db';
import { ApiException, type FnParsed } from '@imobiliary/shared/contracts';
import { deBase64Url } from '@imobiliary/shared/notify';
import { and, desc, eq, inArray } from 'drizzle-orm';

import type { ContextoUsuario } from '../org/acesso';

export const LIMITE_DE_APARELHOS = 10;

/** Serviços de push dos navegadores. O servidor envia ao endpoint: nada fora desta lista. */
const SERVICOS = [
  'fcm.googleapis.com',
  '.push.services.mozilla.com',
  '.push.apple.com',
  '.notify.windows.com',
];
const LOCAIS = ['localhost', '127.0.0.1', '[::1]'];

/** `local`: modo de desenvolvimento, em que o serviço de push dos testes roda na máquina. */
export function endpointAceito(endpoint: string, local = false): boolean {
  const url = new URL(endpoint);
  if (url.username || url.password) return false;
  if (local && LOCAIS.includes(url.hostname)) return true;
  return (
    url.protocol === 'https:' &&
    url.port === '' &&
    SERVICOS.some((s) => (s.startsWith('.') ? url.hostname.endsWith(s) : url.hostname === s))
  );
}

function tamanho(valor: string): number {
  try {
    return deBase64Url(valor).length;
  } catch {
    return 0;
  }
}

function recusar(campo: string, mensagem: string): never {
  throw new ApiException('validacao', mensagem, [{ campo, mensagem }]);
}

export async function inscrever(
  { noBanco, userId }: ContextoUsuario,
  { endpoint, chaves }: FnParsed<'notifications.subscribePush'>,
  { local = false } = {},
) {
  if (!endpointAceito(endpoint, local)) recusar('endpoint', 'Navegador sem suporte a avisos');
  if (tamanho(chaves.p256dh) !== 65 || tamanho(chaves.auth) !== 16) {
    recusar('chaves', 'Chaves de aviso inválidas');
  }
  await noBanco(async (tx) => {
    const minha = and(eq(pushSubscription.endpoint, endpoint), eq(pushSubscription.userId, userId));
    const novas = await tx
      .insert(pushSubscription)
      .values({ userId, endpoint, chaves })
      .onConflictDoNothing({ target: pushSubscription.endpoint })
      .returning({ id: pushSubscription.id });
    if (novas.length === 0) {
      const atualizadas = await tx
        .update(pushSubscription)
        .set({ chaves })
        .where(minha)
        .returning({ id: pushSubscription.id });
      // Outra conta usou este navegador: a tela descarta a inscrição e cria outra.
      if (atualizadas.length === 0) {
        throw new ApiException('conflito', 'Este navegador recebe avisos de outra conta');
      }
    }
    const antigas = await tx
      .select({ id: pushSubscription.id })
      .from(pushSubscription)
      .where(eq(pushSubscription.userId, userId))
      .orderBy(desc(pushSubscription.criadoEm), desc(pushSubscription.id))
      .offset(LIMITE_DE_APARELHOS);
    const ids = antigas.map((antiga) => antiga.id);
    if (ids.length > 0) await tx.delete(pushSubscription).where(inArray(pushSubscription.id, ids));
  });
  return { ok: true as const };
}

export async function cancelar(
  { noBanco, userId }: ContextoUsuario,
  { endpoint }: FnParsed<'notifications.unsubscribePush'>,
) {
  await noBanco((tx) =>
    tx
      .delete(pushSubscription)
      .where(and(eq(pushSubscription.endpoint, endpoint), eq(pushSubscription.userId, userId))),
  );
  return { ok: true as const };
}
