// Carteira grande e repetível para medir: cópias dos imóveis de demonstração espalhadas em volta
// do centro de Santo André.
import type { ListingCard } from '@imobiliary/shared/contracts';

export function fixtures(base: readonly ListingCard[], count: number): ListingCard[] {
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const extra = Array.from({ length: Math.max(0, count - base.length) }, (_, index) => {
    const model = base[index % base.length]!;
    const ponto = {
      lat: -23.66 + (random() - 0.5) * 0.07,
      lon: -46.532 + (random() - 0.5) * 0.07,
    };
    return {
      ...model,
      id: `fixture-${index}`,
      preco: model.preco === null ? null : Math.round(model.preco * (0.6 + random())),
      localizacao: { ...model.localizacao, ponto },
    };
  });
  return [...base, ...extra];
}
