// `notifications.preferences` (E11-04): cada pessoa lê e muda os próprios avisos. Ligar o WhatsApp
// é um consentimento registrado (D22, RF-57, RNF-31); desligar revoga. Sem APIs do Worker.
import { grantConsent, revokeConsent, user } from '@imobiliary/db';
import { CURRENT_CONSENT_VERSION } from '@imobiliary/shared/consent';
import { ApiException, type FnParsed } from '@imobiliary/shared/contracts';
import { lerPreferencias, preferenciasParaGravar } from '@imobiliary/shared/notify';
import { eq } from 'drizzle-orm';

import type { ContextoUsuario } from '../org/acesso';

export function preferencias(
  { noBanco, userId }: ContextoUsuario,
  { alterar }: FnParsed<'notifications.preferences'>,
) {
  const dono = eq(user.id, userId);
  const colunas = {
    avisoWhatsappOptin: user.avisoWhatsappOptin,
    preferenciasNotificacao: user.preferenciasNotificacao,
  };
  return noBanco(async (tx) => {
    const ler = async () => {
      const [conta] = await tx.select(colunas).from(user).where(dono);
      if (!conta) throw new ApiException('nao_encontrado');
      return conta;
    };
    if (!alterar) return lerPreferencias(await ler());

    const atual = await ler();
    const { whatsapp, ...demais } = alterar;
    if (whatsapp !== undefined && whatsapp !== atual.avisoWhatsappOptin) {
      const ref = { finalidade: 'aviso_whatsapp' as const, titularId: userId };
      if (whatsapp) {
        await grantConsent(tx, { ...ref, textoVersao: CURRENT_CONSENT_VERSION.aviso_whatsapp });
      } else {
        await revokeConsent(tx, ref);
        // Opt-in vindo do cadastro pode não ter registro para revogar: desliga mesmo assim.
        await tx.update(user).set({ avisoWhatsappOptin: false }).where(dono);
      }
    }
    if (Object.values(demais).some((valor) => valor !== undefined)) {
      await tx
        .update(user)
        .set({ preferenciasNotificacao: preferenciasParaGravar(atual, demais) })
        .where(dono);
    }
    return lerPreferencias(await ler());
  });
}
