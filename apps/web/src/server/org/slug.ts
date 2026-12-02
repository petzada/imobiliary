// Endereço da vitrine: `{slug}.imobiliary.com.br`.
import { BASE_DOMAIN, type Transaction } from '@imobiliary/db';
import type { FnOutput } from '@imobiliary/shared/contracts';
import { sql } from 'drizzle-orm';

const MAXIMO = 63;

/** Subdomínios do produto ou que passariam por ele. */
const RESERVADOS = new Set(
  (
    'admin ajuda api app assets autodiscover blog cadastro cdn conta demo dev email entrar ftp ' +
    'imobiliary login mail media oficial painel preview privacidade seguranca smtp staging ' +
    'static status suporte termos test teste tiles vitrine www'
  ).split(' '),
);

export const ehReservado = (slug: string) => RESERVADOS.has(slug);

const comSufixo = (base: string, sufixo: string) =>
  `${base.slice(0, MAXIMO - sufixo.length - 1).replace(/-+$/, '')}-${sufixo}`;

export function slugificar(nome: string): string {
  const slug = nome
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, 50)
    .replace(/-+$/, '');
  return slug.length >= 3 ? slug : slug ? `imoveis-${slug}` : 'imoveis';
}

/** O próprio endereço (se livre para uso) e variações dele, em ordem de preferência. */
export function variacoes(base: string): string[] {
  const sufixos = ['2', '3', '4', '5', '6', '7', '8', '9'];
  if (!base.endsWith('imoveis')) sufixos.unshift('imoveis');
  return [base, ...sufixos.map((s) => comSufixo(base, s))].filter((s) => !ehReservado(s));
}

export const slugAleatorio = (base: string) => comSufixo(base, crypto.randomUUID().slice(0, 8));

/**
 * Disponibilidade vista pelo login da aplicação, que não lê outras organizações: pergunta quem
 * atende o subdomínio (`app.org_por_host`). `orgAtual` não conta como "em uso".
 */
export async function verificarSlug(
  tx: Transaction,
  slug: string,
  orgAtual: string | null,
): Promise<FnOutput<'org.checkSlug'>> {
  const candidatos = variacoes(slug);
  const lista = sql.join(
    [slug, ...candidatos].map((s) => sql`${s}`),
    sql`, `,
  );
  const { rows } = await tx.execute<{ slug: string; org_id: string }>(sql`
    SELECT s.slug, o.org_id
    FROM unnest(ARRAY[${lista}]::text[]) AS s(slug)
    CROSS JOIN LATERAL app.org_por_host(s.slug || ${`.${BASE_DOMAIN}`}, ${BASE_DOMAIN}) AS o`);
  const donos = new Map(rows.map((r) => [r.slug, r.org_id]));
  const dono = donos.get(slug);
  const motivo = ehReservado(slug) ? 'reservado' : dono && dono !== orgAtual ? 'em_uso' : null;
  return {
    disponivel: motivo === null,
    motivo,
    sugestao: motivo ? (candidatos.find((s) => s !== slug && !donos.has(s)) ?? null) : null,
  };
}
