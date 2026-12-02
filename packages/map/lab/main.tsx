// Página de laboratório do `<MapView>`: medição (`tests/lab`) e conferência visual. Não é tela.
// Parâmetros: quality=alto|leve|2d  transport=xyz|pmtiles  tiles=<url>  n=<imóveis de fixture>
// imovel=<id> (link direto)  ficha=<px cobertos à direita>  semPredio=1
import type { Filters } from '@imobiliary/shared/contracts';
import listings from 'virtual:listings';
import { createRef, useState } from 'react';
import { createRoot } from 'react-dom/client';

import { MapView, type MapViewComponentProps, type MapViewRef } from '../src';
import { withDemoBuildings } from '../src/test/demo-buildings';
import { fixtures } from './fixtures';
import { probes } from './probes';

const query = new URLSearchParams(location.search);
const count = Number(query.get('n') ?? 0);
// Os dois exatos ganham o prédio real do v0; com `semPredio=1` ficam como no seed (lote).
const demo = query.has('semPredio') ? listings : withDemoBuildings(listings);
const cards = count ? fixtures(demo, count) : demo;
const ref = createRef<MapViewRef>();
const events: [string, unknown][] = [];
let ready: () => void = () => {};
let toggle: (mounted: boolean) => void = () => {};

export interface LabState {
  selectedId?: string | null;
  hoveredId?: string | null;
  filters?: Filters;
}
let setState: (patch: LabState) => void = () => {};
const listeners = { hover: (() => {}) as (id: string | null) => void };

const lab = {
  ref,
  events,
  listeners,
  set: (patch: LabState) => setState(patch),
  /** Desmonta, monta de novo e espera o mapa ficar interativo. */
  async remount() {
    toggle(false);
    await new Promise((ok) => setTimeout(ok, 50));
    const next = new Promise<void>((ok) => (ready = ok));
    toggle(true);
    await next;
  },
};
// Os campos entram nas sondas (e não o contrário) para o `map` seguir sendo um getter.
Object.assign(window, { __lab: Object.assign(probes(lab, cards), lab) });

function Lab() {
  const [mounted, setMounted] = useState(true);
  const [state, patch] = useState<LabState>({ selectedId: query.get('imovel') });
  toggle = setMounted;
  setState = (next) => patch((current) => ({ ...current, ...next }));
  if (!mounted) return null;
  return (
    <MapView
      ref={ref}
      className="mapa"
      mode="vitrine"
      listings={cards}
      {...state}
      cameraPadding={{ right: Number(query.get('ficha') ?? 0) }}
      tilesUrl={query.get('tiles') ?? 'http://127.0.0.1:8788'}
      transport={(query.get('transport') ?? 'xyz') as MapViewComponentProps['transport']}
      quality={(query.get('quality') ?? undefined) as MapViewComponentProps['quality']}
      onReady={() => {
        Object.assign(window, { __mapReady: true });
        events.push(['ready', Math.round(performance.now())]);
        ready();
      }}
      onSelect={(selectedId) => setState({ selectedId })}
      onHover={(id) => listeners.hover(id)}
      onCamera={(camera) => events.push(['camera', camera])}
      onCoverage={(coverage) => events.push(['coverage', coverage])}
      onUnsupported={(reason) => events.push(['unsupported', reason])}
    />
  );
}

createRoot(document.getElementById('app')!).render(<Lab />);
