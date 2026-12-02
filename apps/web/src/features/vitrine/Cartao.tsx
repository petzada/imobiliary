// Card do imóvel na lista (RF-04). Vendido e alugado: selo, sem preço e sem contato (D21).
import type { ListingCard } from '@imobiliary/shared/contracts';
import {
  formatArea,
  formatPrice,
  LISTING_TYPE_LABELS,
  PURPOSE_LABELS,
} from '@imobiliary/shared/format';
import { Foto } from './Foto';
import { textos } from './textos';

export interface CartaoProps {
  imovel: ListingCard;
  /** O primeiro card da lista: a foto dele costuma ser o maior elemento da tela (LCP). */
  prioridade?: boolean;
}

export function Cartao({ imovel, prioridade }: CartaoProps) {
  const { capa, status, preco, finalidade, quartos, vagas } = imovel;
  const area = imovel.areaUtil ?? imovel.areaTotal;
  const dados = [
    area && formatArea(area),
    quartos > 0 && textos.quartos(quartos),
    vagas > 0 && textos.vagas(vagas),
  ].filter(Boolean);
  return (
    <article className="vt-card" data-legal="anuncio" data-status={status}>
      <span className="vt-card-foto">
        <Foto foto={capa} sizes="120px" width={120} height={90} prioridade={prioridade} />
      </span>
      <div className="vt-card-texto">
        <p className="vt-card-preco">
          {preco === null
            ? textos.selo[status as 'vendido' | 'alugado']
            : formatPrice(preco, finalidade)}
        </p>
        <p className="vt-card-onde">
          <span className="vt-ponto" data-kind={finalidade} aria-hidden="true" />
          {PURPOSE_LABELS[finalidade]} · {LISTING_TYPE_LABELS[imovel.tipo]} ·{' '}
          {imovel.localizacao.bairro}
        </p>
        <p className="vt-card-dados">{dados.join(' · ')}</p>
      </div>
      {status === 'reservado' && <span className="vt-selo">{textos.selo.reservado}</span>}
    </article>
  );
}
