// O MapLibre aceita uma única fonte de relevo: um protocolo próprio atende cada tile com o
// pacote municipal que o tenha (E04-03).
import { addProtocol, removeProtocol, type SourceSpecification } from 'maplibre-gl';

import { archiveName, type Municipality, packageForTile, unionBbox } from '../coverage';

let sequence = 0;

// Com `status` 404 o MapLibre fica com o tile do zoom acima, sem registrar erro.
const missing = () => Object.assign(new Error('Sem relevo neste ponto'), { status: 404 });

export function registerTerrain(tilesUrl: string, municipalities: readonly Municipality[]) {
  const protocol = `relevo-${++sequence}`;
  addProtocol(protocol, async ({ url }, abort) => {
    const [z = 0, x = 0, y = 0] = url
      .slice(protocol.length + 3)
      .split('/')
      .map(Number);
    const town = packageForTile(municipalities, z, x, y);
    if (!town) throw missing();
    const tile = `${tilesUrl}/${archiveName(town.arquivos.dem)}/${z}/${x}/${y}`;
    const response = await fetch(tile, { signal: abort.signal });
    if (!response.ok || response.status === 204) throw missing();
    return { data: await response.arrayBuffer() };
  });
  const bounds = unionBbox(municipalities.map((town) => town.bbox));
  const source: SourceSpecification = {
    type: 'raster-dem',
    tiles: [`${protocol}://{z}/{x}/{y}`],
    encoding: 'terrarium',
    tileSize: 256,
    minzoom: 8,
    maxzoom: 14,
    ...(bounds ? { bounds } : {}),
  };
  return { source, release: () => removeProtocol(protocol) };
}
