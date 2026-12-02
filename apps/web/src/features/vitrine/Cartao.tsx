// Card do imóvel na lista (RF-04). Vendido e alugado: selo, sem preço e sem contato (D21).
import type { ListingCard } from '@imobiliary/shared/contracts';
import {
  formatArea,
  formatPrice,
  LISTING_TYPE_LABELS,
  PURPOSE_LABELS,
} from '@imobiliary/shared/format';
import { textos } from './textos';

export function Cartao({ imovel }: { imovel: ListingCard }) {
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
        {textos.semFoto}
        {capa && (
          <img
            src={capa.urls.w320}
            srcSet={`${capa.urls.w320} 320w, ${capa.urls.w800} 800w`}
            sizes="120px"
            alt=""
            width={120}
            height={90}
            loading="lazy"
            decoding="async"
          />
        )}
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
