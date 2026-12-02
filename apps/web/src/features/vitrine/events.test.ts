import { readFileSync } from 'node:fs';
import { httpPath, UsageEvent } from '@imobiliary/shared/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sendBeacon = vi.fn<(url: string, body: string) => boolean>(() => true);
const sent = () =>
  sendBeacon.mock.calls.map(([url, body]) => [url, UsageEvent.parse(JSON.parse(body))] as const);

beforeEach(() => {
  vi.resetModules();
  sendBeacon.mockClear();
  vi.stubGlobal('navigator', { sendBeacon });
  vi.stubGlobal('location', { host: 'alfa.localhost:5173' });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('eventos no navegador', () => {
  it('manda pelo sendBeacon, no contrato e só com tipo, imóvel e host', async () => {
    const { sendUsageEvent } = await import('./events');
    sendUsageEvent('listing_open', 'a3');
    sendUsageEvent('share');
    expect(sent()).toEqual([
      [httpPath('event'), { tipo: 'listing_open', listingId: 'a3', host: 'alfa.localhost:5173' }],
      [httpPath('event'), { tipo: 'share', host: 'alfa.localhost:5173' }],
    ]);
  });

  it('conta uma visita por carregamento da página', async () => {
    const { trackVitrineView } = await import('./events');
    trackVitrineView();
    trackVitrineView();
    expect(sent()).toEqual([
      [httpPath('event'), { tipo: 'vitrine_view', host: 'alfa.localhost:5173' }],
    ]);
  });

  it('não traz dependências (nem zod) nem usa cookie ou armazenamento', () => {
    const source = readFileSync(new URL('./events.ts', import.meta.url), 'utf8');
    expect(source.match(/^import(?! type).*$/gm)).toBeNull();
    expect(source).not.toMatch(/document\.cookie|localStorage|sessionStorage|indexedDB|randomUUID/);
  });
});
