// Números escritos em pt-BR. `emAlgarismos` troca por algarismos o que vier por extenso ou com
// multiplicador ("dois quartos", "R$ 1,48 mi", "nono andar"), para as checagens verem tudo.

const PALAVRAS: Readonly<Record<string, number>> = {
  ...{ um: 1, uma: 1, dois: 2, duas: 2, três: 3, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7 },
  ...{ oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14 },
  ...{ quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20 },
  ...{ trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80 },
  ...{ noventa: 90, cem: 100, cento: 100, duzentos: 200, duzentas: 200, trezentos: 300 },
  ...{ trezentas: 300, quatrocentos: 400, quatrocentas: 400, quinhentos: 500, quinhentas: 500 },
  ...{ seiscentos: 600, seiscentas: 600, setecentos: 700, setecentas: 700, oitocentos: 800 },
  ...{ oitocentas: 800, novecentos: 900, novecentas: 900 },
};
const MULTIPLICADORES: Readonly<Record<string, number>> = {
  ...{ mil: 1e3, k: 1e3, mi: 1e6, milhão: 1e6, milhões: 1e6, bilhão: 1e9, bilhões: 1e9 },
};
const ORDINAIS: Readonly<Record<string, number>> = {
  ...{ primeiro: 1, segundo: 2, terceiro: 3, quarto: 4, quinto: 5, sexto: 6, sétimo: 7 },
  ...{ oitavo: 8, nono: 9, décimo: 10, vigésimo: 20 },
};
/** "um" e "uma" são artigo, a menos que contem uma destas coisas. */
const CONTAVEL = /^(quartos?|dormit[óo]rio|su[íi]te|banheiro|vaga|pavimento|metro|minuto|hora)$/;

interface Ficha {
  texto: string;
  inicio: number;
  fim: number;
}

/** `1.480.000` → 1480000; `62,5` e `62.5` → 62.5. */
export function lerNumero(texto: string): number {
  const milhares = /^\d{1,3}(\.\d{3})+(,\d+)?$/.test(texto);
  return Number((milhares ? texto.replaceAll('.', '') : texto).replace(',', '.'));
}

const escrever = (valor: number) => String(Math.round(valor * 100) / 100).replace('.', ',');

const ehAlgarismo = (texto: string) => /^\d/.test(texto);

export function emAlgarismos(texto: string): string {
  const fichas: Ficha[] = [...texto.matchAll(/\d+(?:[.,]\d+)*|\p{L}+|[^\s\p{L}\d]/gu)].map((m) => ({
    texto: m[0].toLowerCase(),
    inicio: m.index,
    fim: m.index + m[0].length,
  }));
  const em = (i: number) => fichas[i]?.texto ?? '';
  const trocas: { inicio: number; fim: number; por: string }[] = [];

  for (let i = 0; i < fichas.length; i++) {
    const primeira = em(i);
    // "décimo segundo andar", "nono andar".
    if (primeira in ORDINAIS) {
      const composto = ORDINAIS[primeira]! >= 10 && em(i + 1) in ORDINAIS;
      const fim = composto ? i + 1 : i;
      if (/^(andar|pavimento)$/.test(em(fim + 1))) {
        const valor = ORDINAIS[primeira]! + (composto ? ORDINAIS[em(fim)]! : 0);
        trocas.push({ inicio: fichas[i]!.inicio, fim: fichas[fim]!.fim, por: `${valor}º` });
        i = fim;
      }
      continue;
    }
    if (primeira === 'meia' && em(i + 1) === 'hora') {
      trocas.push({ inicio: fichas[i]!.inicio, fim: fichas[i + 1]!.fim, por: '30 minutos' });
      i += 1;
      continue;
    }
    const porExtenso = primeira in PALAVRAS || primeira === 'mil';
    if (!porExtenso && !ehAlgarismo(primeira)) continue;

    let total = 0;
    let parcela = ehAlgarismo(primeira) ? lerNumero(primeira) : (PALAVRAS[primeira] ?? 1);
    let escala = primeira === 'mil' ? 1e3 : 0;
    if (escala) [total, parcela] = [1e3, 0];
    let fim = i;
    for (;;) {
      const proxima = em(fim + 1);
      // "k" só vale colado ao número: "450k".
      const colada = proxima !== 'k' || fichas[fim + 1]!.inicio === fichas[fim]!.fim;
      if (proxima in MULTIPLICADORES && colada && parcela > 0) {
        escala = MULTIPLICADORES[proxima]!;
        total += parcela * escala;
        parcela = 0;
        fim += 1;
        continue;
      }
      if (proxima in PALAVRAS && parcela === 0 && escala) {
        parcela = PALAVRAS[proxima]!;
        fim += 1;
        continue;
      }
      if (proxima !== 'e') break;
      const depois = em(fim + 2);
      if (escala && parcela === 0 && (depois === 'meio' || depois === 'meia')) {
        total += escala / 2;
        fim += 2;
        break;
      }
      const valor = ehAlgarismo(depois) ? lerNumero(depois) : PALAVRAS[depois];
      if (valor === undefined) break;
      // "vinte e dois", "cento e cinco", "1 milhão e 200 mil"; "2 e 3 quartos" não soma.
      const cabe =
        parcela === 0
          ? escala > 0 && valor < escala
          : porExtenso &&
            ((parcela >= 100 && parcela % 100 === 0 && valor < 100) ||
              (parcela % 100 >= 20 && parcela % 10 === 0 && valor < 10));
      if (!cabe) break;
      parcela += valor;
      fim += 2;
    }
    if (fim === i) {
      if (!porExtenso) continue;
      if ((primeira === 'um' || primeira === 'uma') && !CONTAVEL.test(em(i + 1))) continue;
    }
    trocas.push({
      inicio: fichas[i]!.inicio,
      fim: fichas[fim]!.fim,
      por: escrever(total + parcela),
    });
    i = fim;
  }

  return trocas.reduceRight(
    (saida, { inicio, fim, por }) => saida.slice(0, inicio) + por + saida.slice(fim),
    texto,
  );
}
