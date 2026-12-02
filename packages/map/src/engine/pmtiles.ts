// Protocolo `pmtiles://`. O registro vale para a página inteira e a biblioteca só é baixada
// quando alguém pede esse transporte.
import { addProtocol } from 'maplibre-gl';

let registered: Promise<void> | undefined;

export const registerPmtiles = () =>
  (registered ??= import('pmtiles').then(({ Protocol }) => {
    addProtocol('pmtiles', new Protocol().tile);
  }));
