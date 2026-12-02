// Conta de administrador da plataforma (E16). Só o dono do banco concede `admin_plataforma`, então
// é por comando, nunca por tela. A conta nasce sem poder usar nada: no primeiro acesso a
// verificação em duas etapas é obrigatória (RNF-23, `exigirSessao`).
import { account, auditLog, user, type Database } from '@imobiliary/db';
import { Email, PersonName } from '@imobiliary/shared/contracts';
import { hashPassword } from 'better-auth/crypto';
import { eq } from 'drizzle-orm';

/** Mais exigente que o mínimo dos clientes (`SENHA_MINIMA`): esta conta alcança a plataforma. */
export const SENHA_MINIMA_DO_ADMIN = 14;

export interface NovoAdmin {
  email: string;
  nome: string;
  senha: string;
}

/**
 * Cria a conta (e-mail e senha) já como administradora. E-mail que já tem conta é recusado:
 * promover uma conta que não nasceu aqui herdaria a senha e as sessões de quem a criou.
 * `db` é a conexão do dono do banco. Mensagens de erro sem o e-mail.
 */
export async function criarAdmin(db: Database, dados: NovoAdmin): Promise<{ userId: string }> {
  const email = Email.safeParse(dados.email.trim().toLowerCase());
  const nome = PersonName.safeParse(dados.nome);
  if (!email.success) throw new Error('E-mail inválido.');
  if (!nome.success) throw new Error('Nome inválido.');
  if (dados.senha.length < SENHA_MINIMA_DO_ADMIN || dados.senha.length > 128) {
    throw new Error(`A senha precisa ter de ${SENHA_MINIMA_DO_ADMIN} a 128 caracteres.`);
  }
  const senha = await hashPassword(dados.senha);

  return db.transaction(async (tx) => {
    const [existente] = await tx
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, email.data));
    if (existente) throw new Error('Já existe uma conta com este e-mail. Use outro.');
    const [criado] = await tx
      .insert(user)
      .values({ nome: nome.data, email: email.data, emailVerificado: true, adminPlataforma: true })
      .returning({ id: user.id });
    const userId = criado!.id;
    // A conta de senha como o Better Auth a grava.
    await tx
      .insert(account)
      .values({ userId, accountId: userId, providerId: 'credential', password: senha });
    await tx.insert(auditLog).values({ acao: 'plataforma.admin_criado', alvo: userId });
    return { userId };
  });
}
