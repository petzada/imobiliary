// Textos de consentimento e aceite (E18-01, RNF-31). `texto_versao` no banco aponta para cá:
// versão publicada não se edita nem se apaga (um teste cobra). Texto novo = versão nova.
// Redação provisória até a revisão jurídica (P2). Em `termos` e `dpa`, a versão identifica
// também o documento publicado (E18-03).
import type { Consent, ConsentPurpose } from '../contracts';

export type ConsentSubjectType = Consent['titularTipo'];

/** De quem é cada finalidade, e se o formulário só segue com ela marcada. */
export const CONSENT_PURPOSES = {
  contato: { titular: 'lead', obrigatorio: true },
  marketing: { titular: 'lead', obrigatorio: false },
  aviso_whatsapp: { titular: 'usuario', obrigatorio: false },
  termos: { titular: 'usuario', obrigatorio: true },
  dpa: { titular: 'org', obrigatorio: true },
} as const satisfies Record<ConsentPurpose, { titular: ConsentSubjectType; obrigatorio: boolean }>;

/**
 * `contato` e `marketing` aparecem no mesmo formulário e viajam com um só `textoVersao`
 * (`ContactConsents`): mudou um, publique a versão nova dos dois.
 */
export const CONSENT_TEXTS: Record<ConsentPurpose, Readonly<Record<string, string>>> = {
  contato: {
    v1: 'Autorizo o anunciante a usar meu nome e WhatsApp para falar comigo sobre este imóvel.',
  },
  marketing: {
    v1: 'Quero receber ofertas de outros imóveis deste anunciante.',
  },
  aviso_whatsapp: {
    v1: 'Quero receber no meu WhatsApp avisos de leads, visitas e da minha conta. Posso desativar quando quiser.',
  },
  termos: {
    v1: 'Li e aceito os Termos de uso e a Política de privacidade. Declaro ter direito sobre as fotos que enviar.',
  },
  dpa: {
    v1: 'Aceito o Contrato de operador de dados: minha organização é a controladora dos dados dos leads e a Imobiliary é a operadora.',
  },
};

export const CURRENT_CONSENT_VERSION: Record<ConsentPurpose, string> = {
  contato: 'v1',
  marketing: 'v1',
  aviso_whatsapp: 'v1',
  termos: 'v1',
  dpa: 'v1',
};

/** Erro de uso do consentimento. A mensagem nunca repete dados do titular. */
export class ConsentError extends Error {
  override name = 'ConsentError';
}

/** Texto exato de uma versão. Recusa versão desconhecida, que não provaria nada. */
export function consentText(finalidade: ConsentPurpose, versao: string): string {
  const versions = CONSENT_TEXTS[finalidade];
  if (!Object.hasOwn(versions, versao)) {
    throw new ConsentError(`Versão de texto desconhecida para a finalidade ${finalidade}.`);
  }
  return versions[versao]!;
}

export interface ConsentCheckbox {
  /** Nome do campo no formulário: a própria finalidade. */
  name: ConsentPurpose;
  texto: string;
  textoVersao: string;
  required: boolean;
  /** Nunca pré-marcado. */
  defaultChecked: false;
}

/** Definição do checkbox padrão; a tela desenha com o `Checkbox` de `@imobiliary/ui`. */
export function consentCheckbox(
  finalidade: ConsentPurpose,
  versao: string = CURRENT_CONSENT_VERSION[finalidade],
): ConsentCheckbox {
  return {
    name: finalidade,
    texto: consentText(finalidade, versao),
    textoVersao: versao,
    required: CONSENT_PURPOSES[finalidade].obrigatorio,
    defaultChecked: false,
  };
}

/** Pedido de visita e desbloqueio (RF-51, RF-53): finalidade do contato e marketing à parte. */
export const contactCheckboxes = () => [consentCheckbox('contato'), consentCheckbox('marketing')];
