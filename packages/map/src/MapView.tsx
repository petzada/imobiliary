// `<MapView>` (§10.5.4). Só esta casca vai no pacote da tela: o MapLibre e o motor vêm por
// `import()` depois do HTML (§9.7).
import type { QualityProfile } from '@imobiliary/shared/contracts';
import { useEffect, useImperativeHandle, useLayoutEffect, useRef } from 'react';

import type { Engine } from './engine/engine';
import { DEFAULT_SUN } from './style/theme';
import type { MapViewComponentProps, MapViewRef } from './types';
import { supportsWebGL2 } from './webgl';

/** Chamadas feitas antes de o motor ficar pronto esperam na fila. */
function createBridge() {
  let engine: Engine | null = null;
  const queue: ((engine: Engine) => void)[] = [];
  const run = (task: (engine: Engine) => void) => (engine ? task(engine) : void queue.push(task));
  /** Inscrições devolvem o cancelamento na hora, mesmo antes do motor. */
  const subscribe = (task: (engine: Engine) => () => void) => {
    let cancelled = false;
    let undo: (() => void) | undefined;
    run((ready) => {
      if (!cancelled) undo = task(ready);
    });
    return () => {
      cancelled = true;
      undo?.();
    };
  };
  const handle: MapViewRef = {
    flyToListing: (id) => run((e) => e.flyToListing(id)),
    fitPortfolio: () => run((e) => e.fitPortfolio()),
    orbit: () => run((e) => e.orbit()),
    setSunTime: (date) => run((e) => e.setSunTime(date)),
    setQuality: (profile: QualityProfile) => run((e) => e.setQuality(profile)),
    registerImmersion: (layer) => subscribe((e) => e.registerImmersion(layer)),
    setFocusBuildings: (ids, oculto) => run((e) => e.setFocusBuildings(ids, oculto)),
    getSunDirection: () => engine?.getSunDirection() ?? DEFAULT_SUN,
    onQualityChange: (listener) => subscribe((e) => e.onQualityChange(listener)),
  };
  return {
    handle,
    current: () => engine,
    attach(ready: Engine) {
      engine = ready;
      for (const task of queue.splice(0)) task(ready);
    },
    detach() {
      engine?.destroy();
      engine = null;
      queue.length = 0;
    },
  };
}

export function MapView(props: MapViewComponentProps) {
  const container = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  const bridge = useRef<ReturnType<typeof createBridge>>(null);
  bridge.current ??= createBridge();

  useLayoutEffect(() => {
    latest.current = props;
  });
  useImperativeHandle(props.ref, () => bridge.current!.handle, []);

  const { tilesUrl, transport, mode, listings, filters, selectedId, hoveredId, quality } = props;
  useEffect(() => {
    const current = bridge.current!;
    if (!supportsWebGL2()) {
      latest.current.onUnsupported?.('sem_webgl2');
      return;
    }
    const abort = new AbortController();
    // Um mapa por montagem: o MapLibre ocupa um elemento próprio, trocado a cada remontagem.
    const element = document.createElement('div');
    element.style.cssText = 'width:100%;height:100%';
    // `appendChild`: no app, os tipos do Workers trocam a assinatura de `Element.append`.
    container.current!.appendChild(element);
    void import('./engine/engine')
      .then(({ createEngine }) =>
        createEngine({ container: element, props: () => latest.current, signal: abort.signal }),
      )
      .then((engine) => {
        if (!engine) return;
        if (abort.signal.aborted) return engine.destroy();
        current.attach(engine);
        engine.update();
      })
      .catch((error: unknown) => {
        if (abort.signal.aborted) return;
        console.error('Mapa não iniciou', error);
        latest.current.onUnsupported?.('falha_inicial');
      });
    return () => {
      abort.abort();
      current.detach();
      element.remove();
    };
  }, [tilesUrl, transport, mode]);

  useEffect(() => {
    bridge.current!.current()?.update();
  }, [listings, filters, selectedId, hoveredId, quality]);

  return (
    <div ref={container} className={props.className} style={{ height: '100%', ...props.style }} />
  );
}
