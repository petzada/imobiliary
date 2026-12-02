// CRECI em anúncios: Lei 6.530/78, Res. COFECI 1.065/2007 e manual CRECISP (PRD §16, RF-03,
// RF-15, RF-90).
import type { Creci, Org } from '../contracts';
import { formatCreci } from '../format/br';
import { type Bloco, ocorrencias, type Violacao } from './tipos';

/** Tamanho mínimo do CRECI em relação ao do nome. */
export const CRECI_RAZAO_MINIMA = 0.25;
/** Piso de leitura para o CRECI contar como visível, mesmo ao lado de um nome pequeno. */
export const CRECI_FONTE_MINIMA_PX = 10;

const CRECI =
  /CRECI\s*[-–/]?\s*([A-Z]{2})\s*(?:n[º°.]\s*)?(\d{1,3}(?:\.\d{3})+|\d{1,7})\s*[-–/]\s*([FJ])(?![\p{L}\d])/giu;

const chave = (uf: string, numero: string, tipo: string) =>
  formatCreci({
    uf: uf.toUpperCase(),
    numero: numero.replaceAll('.', ''),
    tipo: tipo.toUpperCase() as Creci['tipo'],
  });

/** O primeiro CRECI completo (UF, número e F ou J) do texto, no formato `CRECI-SP 123456-F`. */
export function lerCreci(texto: string): string | null {
  const [match] = texto.matchAll(CRECI);
  return match ? chave(match[1]!, match[2]!, match[3]!) : null;
}

export type Identificacao = { nome: string; creci: string };

const literal = (texto: string) =>
  texto
    .trim()
    .split(/\s+/)
    .map((parte) => parte.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('\\s+');

/** Nome e CRECI visíveis nos blocos, com o CRECI em destaque proporcional ao nome. */
export function checarIdentificacao(
  blocos: readonly Bloco[],
  { nome, creci }: Identificacao,
  onde: string,
): Violacao[] {
  const falha = (mensagem: string): Violacao[] => [
    { regra: 'creci', mensagem: `${onde}: ${mensagem}` },
  ];
  const esperado = lerCreci(creci);
  if (!esperado) return falha(`CRECI esperado ilegível: "${creci}"`);

  const nomes = blocos.flatMap((bloco) =>
    ocorrencias(bloco, new RegExp(literal(nome), 'giu')).flatMap((o) => o.trechos),
  );
  if (!nomes.length) return falha(`o nome "${nome}" não aparece; não há como medir o destaque`);

  // Em cada aparição, vale a menor letra; entre as aparições, a melhor.
  const tamanhos = blocos.flatMap((bloco) =>
    ocorrencias(bloco, CRECI)
      .filter(({ match }) => chave(match[1]!, match[2]!, match[3]!) === esperado)
      .filter(({ trechos }) => !trechos.some((t) => t.cortado))
      .map(({ trechos }) => Math.min(...trechos.map((t) => t.fontePx))),
  );
  if (!tamanhos.length) return falha(`${esperado} não aparece visível e inteiro`);

  const maiorNome = Math.max(...nomes.map((t) => t.fontePx));
  const minimo = Math.max(maiorNome * CRECI_RAZAO_MINIMA, CRECI_FONTE_MINIMA_PX);
  const melhor = Math.max(...tamanhos);
  // Folga de arredondamento do navegador.
  return melhor + 0.01 >= minimo
    ? []
    : falha(`${esperado} com ${melhor}px; o mínimo é ${minimo}px (nome com ${maiorNome}px)`);
}

type OrgParaPublicar = Pick<Org, 'tipo' | 'creci' | 'statusConta'> & {
  /** Como sai do contrato (texto) ou do banco (`Date`). */
  creciValidadoEm: Org['creciValidadoEm'] | Date;
};

/** Publicação bloqueada sem CRECI validado (§16). Lista vazia = pode publicar, quanto ao CRECI. */
export function bloqueiosPorCreci(
  org: OrgParaPublicar,
  responsavel: { creci: Creci | null },
): Violacao[] {
  const bloqueios: string[] = [];
  const tipo = org.tipo === 'imobiliaria' ? 'J' : 'F';
  if (!org.creci?.numero || org.creci.tipo !== tipo)
    bloqueios.push(`A conta precisa de um CRECI-${tipo}`);
  if (!org.creciValidadoEm || org.statusConta === 'em_validacao')
    bloqueios.push('CRECI aguardando validação');
  if (!responsavel.creci?.numero || responsavel.creci.tipo !== 'F')
    bloqueios.push('O corretor responsável precisa de um CRECI-F');
  return bloqueios.map((mensagem) => ({ regra: 'publicacao', mensagem }));
}
