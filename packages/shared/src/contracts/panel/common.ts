// Base das server functions (PRD §10.5.2). `orgId` e `userId` vêm sempre da sessão, nunca da
// entrada (só `admin.*` escolhe organização). Entradas estritas: campo extra é rejeitado.
import { z } from 'zod';

import { AssetUrl, Id, Timestamp } from '../primitives';
import { OkResponse } from '../api/public';
import type { Epic } from '../api/version';

/**
 * `usuario`: logado, com ou sem organização. `membro`: vínculo ativo (o servidor ainda aplica
 * responsável e visibilidade, E12-02). `gestor`: owner ou admin. `plataforma`: admin com 2FA.
 */
export type Access = 'usuario' | 'membro' | 'gestor' | 'plataforma';

export interface ServerFn<I extends z.ZodType = z.ZodType, O extends z.ZodType = z.ZodType> {
  acesso: Access;
  epico: Epic;
  input: I;
  output: O;
}

export const fnFactory =
  (epico: Epic) =>
  <I extends z.ZodType, O extends z.ZodType>(
    acesso: Access,
    input: I,
    output: O,
  ): ServerFn<I, O> => ({ acesso, epico, input, output });

export const NoInput = z.strictObject({});
export const Done = OkResponse;

export const PAGE_SIZE_MAX = 500;
export const pageInput = {
  pagina: z.int().min(1).default(1),
  porPagina: z.int().min(1).max(PAGE_SIZE_MAX).default(20),
};
export const paginated = <S extends z.ZodType>(item: S) =>
  z.strictObject({
    itens: z.array(item),
    total: z.int().min(0),
    pagina: z.int().min(1),
    porPagina: z.int().min(1),
  });

export const Total = z.int().min(0);

/** Situação de trabalhos assíncronos (importação, exportação, IA). */
export const JobStatus = z.enum(['pendente', 'processando', 'concluido', 'erro']);
export type JobStatus = z.infer<typeof JobStatus>;

/** URL assinada de envio direto ao R2. */
export const SignedUpload = z.strictObject({
  metodo: z.literal('PUT'),
  url: AssetUrl,
  headers: z.record(z.string(), z.string()),
  expiraEm: Timestamp,
});
export type SignedUpload = z.infer<typeof SignedUpload>;

export const CsvFile = z.strictObject({
  nomeArquivo: z.string().regex(/^[\w.-]+\.csv$/),
  /** UTF-8 com BOM e `;`, para o Excel abrir com acentos (E11-05). */
  conteudo: z.string(),
});
export type CsvFile = z.infer<typeof CsvFile>;

export const ListingRef = z.strictObject({
  id: Id,
  codigo: z.string(),
  titulo: z.string().nullable(),
});
export type ListingRef = z.infer<typeof ListingRef>;
