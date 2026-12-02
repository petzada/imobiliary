// PNG liso e válido, sem dependências, para o stub da imagem de prévia.
function crc32(bytes: readonly number[]): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

const u32 = (value: number) => [24, 16, 8, 0].map((shift) => (value >>> shift) & 0xff);

function chunk(type: string, data: readonly number[]): number[] {
  const body = [...Array.from(type, (char) => char.charCodeAt(0)), ...data];
  return [...u32(data.length), ...body, ...u32(crc32(body))];
}

/** zlib com blocos sem compressão; `size` bytes zerados (Adler-32 de zeros é direto). */
function zeros(size: number): number[] {
  const out = [0x78, 0x01];
  for (let left = size; left > 0; left -= 0xffff) {
    const length = Math.min(left, 0xffff);
    out.push(left <= 0xffff ? 1 : 0, length & 0xff, length >> 8);
    out.push(~length & 0xff, (~length >> 8) & 0xff);
    for (let i = 0; i < length; i++) out.push(0);
  }
  return [...out, ...u32((((size % 65521) << 16) | 1) >>> 0)];
}

/** Imagem de uma cor só: paleta de 1 bit. */
export function solidPng(width: number, height: number, rgb: readonly [number, number, number]) {
  return new Uint8Array([
    ...[137, 80, 78, 71, 13, 10, 26, 10],
    ...chunk('IHDR', [...u32(width), ...u32(height), 1, 3, 0, 0, 0]),
    ...chunk('PLTE', rgb),
    ...chunk('IDAT', zeros((Math.ceil(width / 8) + 1) * height)),
    ...chunk('IEND', []),
  ]);
}
