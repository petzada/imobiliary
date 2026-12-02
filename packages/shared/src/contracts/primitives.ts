// Tipos de base. Tudo é serializável em JSON: datas viajam como texto ISO.
import { z } from 'zod';

/** Identificador opaco (UUID, nanoid ou id do Better Auth). */
export const Id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, 'Identificador inválido');

/** Instante ISO 8601 com fuso (`2026-12-02T17:30:00Z`). */
export const Timestamp = z.iso.datetime({ offset: true });
/** Dia civil (`2026-12-02`), sem hora nem fuso. */
export const DateOnly = z.iso.date();
export const TimeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Horário inválido');

export const text = (max: number, min = 1) => z.string().trim().min(min).max(max);

/** Valor em reais, com até 2 casas. */
export const Money = z.number().nonnegative().max(1e12).multipleOf(0.01);
export const Price = Money.positive('O preço deve ser maior que zero');
/** Área em m². */
export const Area = z.number().positive('A área deve ser maior que zero').max(1e9);
export const Count = z.int().min(0).max(99);

export const GeoPoint = z.strictObject({
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
});
/** Ponto dentro do retângulo que envolve o Brasil. */
export const BrazilPoint = z.strictObject({
  lat: z.number().min(-34, 'Fora do Brasil').max(5.3, 'Fora do Brasil'),
  lon: z.number().min(-74, 'Fora do Brasil').max(-28.6, 'Fora do Brasil'),
});

const IBGE_UF = {
  ...{ 11: 'RO', 12: 'AC', 13: 'AM', 14: 'RR', 15: 'PA', 16: 'AP', 17: 'TO' },
  ...{ 21: 'MA', 22: 'PI', 23: 'CE', 24: 'RN', 25: 'PB', 26: 'PE', 27: 'AL', 28: 'SE', 29: 'BA' },
  ...{ 31: 'MG', 32: 'ES', 33: 'RJ', 35: 'SP', 41: 'PR', 42: 'SC', 43: 'RS' },
  ...{ 50: 'MS', 51: 'MT', 52: 'GO', 53: 'DF' },
} as const;

export const Uf = z.enum(Object.values(IBGE_UF), 'UF inválida');
export type Uf = z.infer<typeof Uf>;

/** UF de um código IBGE de município (os dois primeiros dígitos). */
export const ufFromCodigoIbge = (codigo: string): Uf | null =>
  (IBGE_UF as Record<string, Uf>)[codigo.slice(0, 2)] ?? null;

export const CodigoIbge = z
  .string()
  .regex(/^\d{7}$/, 'Código IBGE inválido')
  .refine((codigo) => ufFromCodigoIbge(codigo) !== null, 'Código IBGE inválido');

/** Aceita `09015-000` ou `09015000`; guarda só os dígitos. */
export const Cep = z
  .string()
  .trim()
  .regex(/^\d{5}-?\d{3}$/, 'CEP inválido')
  .transform((cep) => cep.replace('-', ''));

/** Telefone brasileiro com DDD, com ou sem máscara e +55; guarda DDD + número. */
export const PhoneBr = z
  .string()
  .max(25)
  .regex(/^[\d\s()+.-]+$/, 'Telefone inválido')
  .transform((phone) => {
    const digits = phone.replace(/\D/g, '');
    return digits.length > 11 && digits.startsWith('55') ? digits.slice(2) : digits;
  })
  .pipe(z.string().regex(/^[1-9]{2}(9\d{8}|[2-8]\d{7})$/, 'Informe um número com DDD'));

export const PersonName = z.string().trim().min(2, 'Digite o nome').max(120, 'Nome muito longo');
export const Email = z.email('E-mail inválido').max(254);

/** Só `http` e `https`: bloqueia `javascript:` e afins. */
export const HttpUrl = z.url({ protocol: /^https?$/, error: 'Link inválido' }).max(2048);
/** URL pública de arquivo: absoluta ou relativa à raiz do site. */
export const AssetUrl = z.union([
  HttpUrl,
  z
    .string()
    .regex(/^\/(?!\/)[^\s\\]*$/)
    .max(2048),
]);
/** Chave de objeto no R2. Nunca vai para respostas públicas. */
export const StorageKey = z.string().min(1).max(512);

export const CreciType = z.enum(['F', 'J']);
export type CreciType = z.infer<typeof CreciType>;

export const Creci = z.strictObject({
  numero: z.string().regex(/^\d{1,7}$/, 'CRECI inválido: use só números'),
  uf: Uf,
  tipo: CreciType,
});
export type Creci = z.infer<typeof Creci>;
export const CreciF = Creci.extend({ tipo: z.literal('F') });
export const CreciJ = Creci.extend({ tipo: z.literal('J') });

export type GeoPoint = z.infer<typeof GeoPoint>;
