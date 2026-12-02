// Escreve um PMTiles v3 mínimo (cabeçalho, diretório raiz, metadados e tiles).
import { gzipSync } from 'node:zlib';
import { Compression, TileType, zxyToTileId } from 'pmtiles';

export interface FixtureTile {
  z: number;
  x: number;
  y: number;
  data: Buffer;
}

function varints(values: number[]): Buffer {
  const bytes: number[] = [];
  for (let value of values) {
    while (value >= 0x80) {
      bytes.push((value % 0x80) | 0x80);
      value = Math.floor(value / 0x80);
    }
    bytes.push(value);
  }
  return Buffer.from(bytes);
}

export function buildPmtiles(tiles: FixtureTile[], type = TileType.Mvt): Buffer {
  const compression = type === TileType.Mvt ? Compression.Gzip : Compression.None;
  const entries = tiles
    .map((t) => ({
      id: zxyToTileId(t.z, t.x, t.y),
      data: compression === Compression.Gzip ? gzipSync(t.data) : t.data,
    }))
    .sort((a, b) => a.id - b.id);
  const directory = gzipSync(
    varints([
      entries.length,
      ...entries.map((e, i) => e.id - (entries[i - 1]?.id ?? 0)),
      ...entries.map(() => 1),
      ...entries.map((e) => e.data.length),
      // 0 = logo depois do anterior; senão, posição + 1.
      ...entries.map((_, i) => (i === 0 ? 1 : 0)),
    ]),
  );
  const metadata = gzipSync(
    JSON.stringify({ name: 'teste', attribution: 'teste', vector_layers: [{ id: 'roads' }] }),
  );
  const data = Buffer.concat(entries.map((e) => e.data));

  const header = Buffer.alloc(127);
  header.write('PMTiles');
  header[7] = 3;
  const directoryAt = header.length;
  const metadataAt = directoryAt + directory.length;
  const dataAt = metadataAt + metadata.length;
  const sections = [directoryAt, directory.length, metadataAt, metadata.length, dataAt, 0];
  const counts = [dataAt, data.length, entries.length, entries.length, entries.length];
  [...sections, ...counts].forEach((v, i) => header.writeBigUInt64LE(BigInt(v), 8 + i * 8));
  const zooms = tiles.map((t) => t.z);
  header.set([1, Compression.Gzip, compression, type, Math.min(...zooms), Math.max(...zooms)], 96);
  // Bbox aproximado de Santo André.
  [-46.6, -23.8, -46.3, -23.6].forEach((v, i) => header.writeInt32LE(v * 1e7, 102 + i * 4));
  header[118] = Math.min(...zooms);
  header.writeInt32LE(-46.45 * 1e7, 119);
  header.writeInt32LE(-23.7 * 1e7, 123);
  return Buffer.concat([header, directory, metadata, data]);
}
