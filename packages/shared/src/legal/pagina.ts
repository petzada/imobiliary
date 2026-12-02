// As regras legais de uma tela de vitrine ou ficha já renderizada (E18-05).
import type { PublicListingStatus } from '../contracts';
import { checarIdentificacao, type Identificacao, lerCreci } from './creci';
import { distanciasSemLinhaReta, temDistancia } from './distancia';
import { type Bloco, type Controle, type Pagina, textoDoBloco, type Violacao } from './tipos';

/** O que a tela registrada promete mostrar. */
export type Esperado = {
  tipo: 'vitrine' | 'ficha';
  /** Obrigatório na vitrine (RF-03). */
  cabecalho?: Identificacao[];
  /** Obrigatório na ficha (RF-15): o F do corretor e, se houver, o J da imobiliária. */
  ficha?: { status: PublicListingStatus; identificacoes: Identificacao[]; distancias?: boolean };
  /** A tela tem mapa e precisa das atribuições. Padrão: só a vitrine. */
  mapa?: boolean;
};
export type Resultado = {
  violacoes: Violacao[];
  /** Regras que não encontraram o que conferir nesta página: não é aprovação. */
  semAlvo: string[];
};

const STATUS: readonly string[] = ['publicado', 'reservado', 'vendido', 'alugado'];
const MEDIDAS: readonly string[] = ['altitude', 'escala', 'raio', 'dimensao'];
const ATRIBUICOES: readonly [string, RegExp][] = [
  ['OpenStreetMap', /OpenStreetMap/i],
  ['Overture', /Overture/i],
  ['ANADEM ou Copernicus', /ANADEM|Copernicus/i],
];
const PRECO = /R\$\s*\d/;
const LINK_CONTATO =
  /^(?:tel:|sms:|whatsapp:\/\/send\?phone|mailto:[^?])|wa\.me\/\d|whatsapp\.com\/send\/?\?(?:.*&)?phone=/i;
const ROTULO_CONTATO =
  /whats\s?app|(?:pedir|agendar|marcar)\s+(?:uma\s+)?visita|\bligar\b|falar\s+com|enviar\s+mensagem|tenho\s+interesse|ver\s+localização\s+exata/i;

export const ehContato = ({ marca, href, rotulo }: Controle): boolean =>
  marca === 'contato' ||
  LINK_CONTATO.test(href ?? '') ||
  (ROTULO_CONTATO.test(rotulo) && !/^\s*compartilhar/i.test(rotulo));

export const atribuicoesAusentes = (texto: string): string[] =>
  ATRIBUICOES.filter(([, regex]) => !regex.test(texto)).map(([nome]) => nome);

/** Problemas no próprio registro: sem eles a tela passaria sem ser conferida. */
export function errosDoRegistro({ tipo, cabecalho, ficha }: Esperado): string[] {
  if (tipo === 'vitrine') return cabecalho?.length ? [] : ['vitrine sem `cabecalho` esperado'];
  if (tipo !== 'ficha') return [`tipo desconhecido: ${String(tipo)}`];
  if (!ficha || !STATUS.includes(ficha.status)) return ['ficha sem `ficha.status` válido'];
  const temF = ficha.identificacoes?.some((i) => lerCreci(i.creci)?.endsWith('-F'));
  return temF ? [] : ['ficha sem o CRECI-F do corretor em `ficha.identificacoes`'];
}

export function checarDistancias(pagina: Pagina): Violacao[] {
  return pagina.blocos.flatMap((bloco): Violacao[] => {
    const texto = textoDoBloco(bloco).replace(/\s+/g, ' ').trim();
    if (bloco.medida !== null) {
      if (MEDIDAS.includes(bloco.medida)) return [];
      return [{ regra: 'distancia', mensagem: `data-medida="${bloco.medida}" não existe` }];
    }
    return distanciasSemLinhaReta(texto, bloco).map((distancia) => ({
      regra: 'distancia',
      mensagem: `"${distancia}" sem "linha reta" ao lado, em "${texto.slice(0, 120)}"`,
    }));
  });
}

/** Vendido e alugado: selo, sem preço e sem contato (D21, RF-45). */
export function checarAnuncios({ escopos, blocos, controles }: Pagina) {
  const violacoes: Violacao[] = [];
  let encerrados = 0;
  const anuncioDe = (indices: number[]) =>
    indices.findLast((i) => escopos[i]!.tipo !== 'cabecalho');
  escopos.forEach(({ tipo, status }, i) => {
    if (tipo === 'cabecalho') return;
    const falha = (mensagem: string) =>
      violacoes.push({
        regra: 'anuncio',
        mensagem: `${tipo} ${status ?? 'sem status'}: ${mensagem}`,
      });
    if (!status || !STATUS.includes(status)) return void falha('falta um data-status válido');
    if (status !== 'vendido' && status !== 'alugado') return;
    encerrados++;
    const meus = <T extends { escopos: number[] }>(lista: T[]) =>
      lista.filter((item) => anuncioDe(item.escopos) === i);
    const textos = meus(blocos).map(textoDoBloco);
    if (!textos.some((t) => new RegExp(`\\b${status}\\b`, 'i').test(t))) falha('falta o selo');
    const preco = textos.find((t) => PRECO.test(t));
    if (preco) falha(`mostra preço: "${preco.trim()}"`);
    for (const controle of meus(controles)) {
      if (controle.marca === 'preco') falha('mostra preço');
      else if (ehContato(controle)) falha(`oferece contato: "${controle.rotulo.trim()}"`);
    }
  });
  return { violacoes, encerrados };
}

export function checarPagina(pagina: Pagina, esperado: Esperado): Resultado {
  const violacoes: Violacao[] = errosDoRegistro(esperado).map((mensagem) => ({
    regra: 'registro',
    mensagem,
  }));
  const semAlvo: string[] = [];
  const dentroDe = (tipo: string): Bloco[] =>
    pagina.blocos.filter((b) => b.escopos.some((i) => pagina.escopos[i]!.tipo === tipo));
  const identificar = (tipo: 'cabecalho' | 'ficha', lista: Identificacao[]) => {
    if (!pagina.escopos.some((e) => e.tipo === tipo)) {
      violacoes.push({ regra: 'creci', mensagem: `não há data-legal="${tipo}" visível` });
      return;
    }
    const blocos = dentroDe(tipo);
    violacoes.push(...lista.flatMap((item) => checarIdentificacao(blocos, item, tipo)));
  };

  if (esperado.cabecalho?.length) identificar('cabecalho', esperado.cabecalho);
  const { ficha } = esperado;
  if (ficha) {
    identificar('ficha', ficha.identificacoes ?? []);
    if (!pagina.escopos.some((e) => e.tipo === 'ficha' && e.status === ficha.status))
      violacoes.push({ regra: 'anuncio', mensagem: `a ficha não está como "${ficha.status}"` });
    const mostra = dentroDe('ficha').some((b) => !b.medida && temDistancia(textoDoBloco(b)));
    if (ficha.distancias && !mostra)
      violacoes.push({ regra: 'distancia', mensagem: 'a ficha deveria mostrar distâncias' });
  }

  violacoes.push(...checarDistancias(pagina));
  if (!pagina.blocos.some((b) => !b.medida && temDistancia(textoDoBloco(b))))
    semAlvo.push('distância: nenhuma na página');

  const anuncios = checarAnuncios(pagina);
  violacoes.push(...anuncios.violacoes);
  if (!anuncios.encerrados) semAlvo.push('vendido/alugado: nenhum anúncio nesse estado');

  if (esperado.mapa ?? esperado.tipo === 'vitrine') {
    const ausentes = atribuicoesAusentes(pagina.blocos.map(textoDoBloco).join(' '));
    violacoes.push(
      ...ausentes.map((nome): Violacao => ({
        regra: 'atribuicao',
        mensagem: `o mapa não mostra a atribuição de ${nome}`,
      })),
    );
  } else semAlvo.push('atribuições: tela sem mapa');

  return { violacoes, semAlvo };
}
