// O pouco de XML que o feed precisa. Todo texto vindo do cadastro passa por aqui.

/** Fora do XML 1.0: controles (menos tab e quebras de linha) e substitutos soltos. */
const INVALID = /[^\t\n\r\u{20}-\u{D7FF}\u{E000}-\u{FFFD}\u{10000}-\u{10FFFF}]/gu;
const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

const clean = (value: string): string => value.replace(INVALID, '');

export const escapeXml = (value: string): string =>
  clean(value).replace(/[&<>"]/g, (char) => ENTITIES[char]!);

/** O Grupo OLX recomenda CDATA para acentos; `]]>` no texto não fecha o bloco. */
export const cdata = (value: string): string =>
  `<![CDATA[${clean(value).replaceAll(']]>', ']]]]><![CDATA[>')}]]>`;

/** Texto sem HTML (os portais recusam tags), com as quebras de linha preservadas. */
export const plainText = (value: string | null): string =>
  clean(value ?? '')
    .replace(/<\/?[a-z!][^<>]*>/gi, ' ')
    .replace(/\r\n?/g, '\n')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .trim();

type Attributes = Record<string, string>;

/** `content` já é XML. `null` omite o elemento. */
export function element(name: string, content: string | null, attributes: Attributes = {}): string {
  if (content === null) return '';
  const list = Object.entries(attributes).map(([key, value]) => ` ${key}="${escapeXml(value)}"`);
  return `<${name}${list.join('')}>${content}</${name}>`;
}

/** Elemento de texto simples; vazio ou ausente fica de fora. */
export const textElement = (name: string, value: string | null, attributes?: Attributes): string =>
  element(name, value?.trim() ? escapeXml(value.trim()) : null, attributes);
