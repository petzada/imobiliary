// Erro padronizado de toda a API: `code` estável para o código, `message` em pt-BR para a tela.
import { z } from 'zod';
import { ptBR } from 'zod/locales';

import { text } from '../primitives';

/** Status HTTP e mensagem padrão de cada código. */
export const ERRORS = {
  validacao: { status: 400, message: 'Confira os campos' },
  captcha_invalido: { status: 400, message: 'Não foi possível confirmar que você é uma pessoa' },
  codigo_invalido: { status: 400, message: 'Código inválido ou vencido' },
  nao_autenticado: { status: 401, message: 'Entre na sua conta' },
  assinatura_invalida: { status: 401, message: 'Assinatura inválida' },
  sem_permissao: { status: 403, message: 'Você não tem permissão para isso' },
  creci_nao_validado: { status: 403, message: 'Aguarde a validação do CRECI' },
  conta_inativa: { status: 403, message: 'A conta não está ativa' },
  suporte_nao_autorizado: { status: 403, message: 'O cliente não autorizou o acesso de suporte' },
  nao_encontrado: { status: 404, message: 'Não encontrado' },
  conflito: { status: 409, message: 'Os dados mudaram. Atualize e tente de novo' },
  slug_indisponivel: { status: 409, message: 'Este endereço já está em uso' },
  imovel_indisponivel: { status: 410, message: 'Este imóvel não está mais disponível' },
  link_expirado: { status: 410, message: 'Este link venceu' },
  arquivo_invalido: { status: 415, message: 'Arquivo não aceito' },
  publicacao_invalida: { status: 422, message: 'Complete o imóvel antes de publicar' },
  limite_fotos: { status: 422, message: 'O imóvel já tem o máximo de fotos' },
  limite_excedido: { status: 429, message: 'Muitas tentativas. Tente mais tarde' },
  limite_ia: { status: 429, message: 'O limite de IA do mês acabou' },
  erro_interno: { status: 500, message: 'Algo deu errado. Tente de novo' },
  nao_implementado: { status: 501, message: 'Recurso ainda não disponível' },
  servico_indisponivel: { status: 503, message: 'Serviço indisponível. Tente de novo' },
} as const satisfies Record<string, { status: number; message: string }>;

export type ErrorCode = keyof typeof ERRORS;
export const ErrorCode = z.enum(Object.keys(ERRORS) as [ErrorCode, ...ErrorCode[]]);

export const FieldError = z.strictObject({ campo: z.string().max(200), mensagem: text(300) });
export type FieldError = z.infer<typeof FieldError>;

/** Corpo de toda resposta de erro (HTTP e server functions). Nunca ecoa o valor recebido. */
export const ApiError = z.strictObject({
  code: ErrorCode,
  message: text(300),
  campos: z.array(FieldError).max(100).optional(),
});
export type ApiError = z.infer<typeof ApiError>;

export function apiError(code: ErrorCode, message?: string, campos?: FieldError[]): ApiError {
  return { code, message: message ?? ERRORS[code].message, ...(campos && { campos }) };
}

export class ApiException extends Error {
  readonly status: number;
  readonly body: ApiError;

  constructor(code: ErrorCode, message?: string, campos?: FieldError[]) {
    const body = apiError(code, message, campos);
    super(body.message);
    this.name = 'ApiException';
    this.status = ERRORS[code].status;
    this.body = body;
  }
}

/** Valida a entrada e lança `validacao` com as mensagens por campo em pt-BR. */
export function parseInput<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const parsed = schema.safeParse(input, { error: ptBR().localeError });
  if (parsed.success) return parsed.data;
  const campos = parsed.error.issues
    .slice(0, 100)
    .map((issue) => ({ campo: issue.path.join('.'), mensagem: issue.message.slice(0, 300) }));
  throw new ApiException('validacao', undefined, campos);
}
