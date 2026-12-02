// @vitest-environment jsdom
// Ciclo de vida da casca com o motor falso: o MapLibre de verdade é provado no laboratório.
import { cleanup, render } from '@testing-library/react';
import { createRef, StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MapView } from './MapView';
import type { MapViewRef } from './types';

const engine = vi.hoisted(() => ({ created: [] as unknown[], create: vi.fn() }));
vi.mock('./engine/engine', () => ({ createEngine: engine.create }));
const webgl = vi.hoisted(() => ({ ok: true }));
vi.mock('./webgl', () => ({ supportsWebGL2: () => webgl.ok }));

function fakeEngine() {
  const unregister = vi.fn();
  return {
    update: vi.fn(),
    destroy: vi.fn(),
    flyToListing: vi.fn(),
    registerImmersion: vi.fn(() => unregister),
    unregister,
  };
}
const props = { mode: 'vitrine', listings: [], tilesUrl: 'http://tiles.test' } as const;
const settle = () => new Promise((ok) => setTimeout(ok, 20));

beforeEach(() => {
  webgl.ok = true;
  engine.created = [];
  engine.create.mockImplementation(() => {
    const created = fakeEngine();
    engine.created.push(created);
    return Promise.resolve(created);
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('<MapView>', () => {
  it('sem WebGL 2 avisa a tela e nem baixa o motor (RF-07)', async () => {
    webgl.ok = false;
    const onUnsupported = vi.fn();
    render(<MapView {...props} onUnsupported={onUnsupported} />);
    await settle();
    expect(onUnsupported).toHaveBeenCalledExactlyOnceWith('sem_webgl2');
    expect(engine.create).not.toHaveBeenCalled();
  });

  it('guarda as chamadas feitas antes de o motor ficar pronto e destrói ao desmontar', async () => {
    const ref = createRef<MapViewRef>();
    const view = render(<MapView {...props} ref={ref} />);
    ref.current!.flyToListing('a1');
    const layer = { id: 'imersao', onAdd() {}, render() {}, onRemove() {} };
    const cancel = ref.current!.registerImmersion(layer);
    await settle();
    const [created] = engine.created as ReturnType<typeof fakeEngine>[];
    expect(created!.flyToListing).toHaveBeenCalledExactlyOnceWith('a1');
    expect(created!.registerImmersion).toHaveBeenCalledExactlyOnceWith(layer);
    cancel();
    expect(created!.unregister).toHaveBeenCalledOnce();
    view.rerender(<MapView {...props} listings={[]} ref={ref} quality="2d" />);
    expect(created!.update).toHaveBeenCalledTimes(2);
    view.unmount();
    expect(created!.destroy).toHaveBeenCalledOnce();
  });

  it('todo motor criado é destruído, mesmo desmontando no meio da carga', async () => {
    for (let i = 0; i < 20; i++) {
      const view = render(
        <StrictMode>
          <MapView {...props} />
        </StrictMode>,
      );
      if (i % 2) await settle();
      view.unmount();
    }
    await settle();
    const created = engine.created as ReturnType<typeof fakeEngine>[];
    expect(created.length).toBeGreaterThanOrEqual(10);
    for (const item of created) expect(item.destroy).toHaveBeenCalledOnce();
    expect(document.body.querySelectorAll('div div')).toHaveLength(0);
  });

  it('falha na partida vira `falha_inicial`', async () => {
    engine.create.mockRejectedValue(new Error('coverage.json: HTTP 500'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const onUnsupported = vi.fn();
    render(<MapView {...props} onUnsupported={onUnsupported} />);
    await settle();
    expect(onUnsupported).toHaveBeenCalledExactlyOnceWith('falha_inicial');
  });
});
