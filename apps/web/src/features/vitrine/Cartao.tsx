// Card do imóvel na lista (RF-04). Vendido e alugado: selo, sem preço e sem contato (D21).
// É um link para a página do imóvel: funciona sem o mapa e sem JavaScript (RNF-40).
import type { ListingCard } from '@imobiliary/shared/contracts';
import {
  formatArea,
  formatPrice,
  LISTING_TYPE_LABELS,
  PURPOSE_LABELS,
} from '@imobiliary/shared/format';
import { memo } from 'react';
import { Foto } from './Foto';
import { textos } from './textos';

export interface CartaoProps {
  imovel: ListingCard;
  /** Imóvel aberto: o card fica marcado. */
  atual?: boolean;
  /** O primeiro card da lista: a foto dele costuma ser o maior elemento da tela (LCP). */
  prioridade?: boolean;
}

/** Endereço canônico do imóvel: `/{slug}-{codigo}` (RF-12). */
export const caminhoDoImovel = ({ slug, codigo }: Pick<ListingCard, 'slug' | 'codigo'>) =>
  `${slug}-${codigo}`;

/**
 * Um `<a>` simples, sem o `Link` do roteador: 500 deles se redesenhariam a cada filtro. O clique
 * é tratado uma vez só, na lista (`Vitrine`), que navega sem recarregar e mantém os filtros.
 */
export const Cartao = memo(function Cartao({ imovel, atual, prioridade }: CartaoProps) {
  const { capa, status, preco, finalidade, quartos, vagas } = imovel;
  const area = imovel.areaUtil ?? imovel.areaTotal;
  const dados = [
    area && formatArea(area),
    quartos > 0 && textos.quartos(quartos),
    vagas > 0 && textos.vagas(vagas),
  ].filter(Boolean);
  return (
    <a
      href={`/${caminhoDoImovel(imovel)}`}
      className="vt-card"
      aria-current={atual || undefined}
      data-legal="anuncio"
      data-status={status}
    >
      <span className="vt-card-foto">
        <Foto foto={capa} sizes="120px" width={120} height={90} prioridade={prioridade} />
      </span>
      <span className="vt-card-texto">
        <span className="vt-card-preco">
          {preco === null
            ? textos.selo[status as 'vendido' | 'alugado']
            : formatPrice(preco, finalidade)}
        </span>
        <span className="vt-card-onde">
          <span className="vt-ponto" data-kind={finalidade} aria-hidden="true" />
          {PURPOSE_LABELS[finalidade]} · {LISTING_TYPE_LABELS[imovel.tipo]} ·{' '}
          {imovel.localizacao.bairro}
        </span>
        <span className="vt-card-dados">{dados.join(' · ')}</span>
      </span>
      {status === 'reservado' && <span className="vt-selo">{textos.selo.reservado}</span>}
    </a>
  );
});
