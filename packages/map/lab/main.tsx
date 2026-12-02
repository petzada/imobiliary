// Página de laboratório do `<MapView>`: medição (`tests/lab`) e conferência visual. Não é tela.
// Parâmetros: quality=alto|leve|2d  transport=xyz|pmtiles  tiles=<url>
import listings from 'virtual:listings';
import { createRef, useState } from 'react';
import { createRoot } from 'react-dom/client';

import { MapView, type MapViewComponentProps, type MapViewRef } from '../src';

const query = new URLSearchParams(location.search);
const ref = createRef<MapViewRef>();
const events: [string, unknown][] = [];
let ready: () => void = () => {};
let toggle: (mounted: boolean) => void = () => {};

const lab = {
  ref,
  events,
  /** Desmonta, monta de novo e espera o mapa ficar interativo. */
  async remount() {
    toggle(false);
    await new Promise((ok) => setTimeout(ok, 50));
    const next = new Promise<void>((ok) => (ready = ok));
    toggle(true);
    await next;
  },
};
Object.assign(window, { __lab: lab });

function Lab() {
  const [mounted, setMounted] = useState(true);
  toggle = setMounted;
  if (!mounted) return null;
  return (
    <MapView
      ref={ref}
      className="mapa"
      mode="vitrine"
      listings={listings}
      tilesUrl={query.get('tiles') ?? 'http://127.0.0.1:8788'}
      transport={(query.get('transport') ?? 'xyz') as MapViewComponentProps['transport']}
      quality={(query.get('quality') ?? undefined) as MapViewComponentProps['quality']}
      onReady={() => {
        Object.assign(window, { __mapReady: true });
        events.push(['ready', Math.round(performance.now())]);
        ready();
      }}
      onCamera={(camera) => events.push(['camera', camera])}
      onCoverage={(coverage) => events.push(['coverage', coverage])}
      onUnsupported={(reason) => events.push(['unsupported', reason])}
    />
  );
}

createRoot(document.getElementById('app')!).render(<Lab />);
