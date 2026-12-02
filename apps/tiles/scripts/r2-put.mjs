// Publica .pmtiles e coverage.json no R2 LOCAL do Worker de tiles.
// Uso: pnpm --filter @imobiliary/tiles r2:put <arquivo>... [--persist-to <dir>] [--substituir]
import { open, readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { getPlatformProxy } from 'wrangler';
import { COVERAGE_KEY, isPublishableKey, isVersioned } from '../src/names.ts';
import { appDir, fromCaller, takePersistFlag } from './local.mjs';

// Acima disto o envio é em partes, sem carregar o arquivo inteiro na memória.
const PART_SIZE = 32 * 1024 * 1024;

async function validate(path) {
  const key = basename(path);
  if (!isPublishableKey(key)) {
    throw new Error(`Nome não aceito: ${key} (use <nome>.pmtiles ou ${COVERAGE_KEY})`);
  }
  if (key === COVERAGE_KEY) {
    JSON.parse(await readFile(path, 'utf8'));
  } else {
    const file = await open(path);
    const { buffer } = await file.read(Buffer.alloc(7), 0, 7, 0);
    await file.close();
    if (buffer.toString() !== 'PMTiles') throw new Error(`Não é um arquivo PMTiles: ${path}`);
  }
  return { key, path };
}

async function upload(bucket, { key, path }) {
  const file = await open(path);
  try {
    const { size } = await file.stat();
    const read = async (offset) => {
      const length = Math.min(PART_SIZE, size - offset);
      const { buffer } = await file.read(Buffer.alloc(length), 0, length, offset);
      return buffer;
    };
    if (size <= PART_SIZE) {
      await bucket.put(key, await read(0));
    } else {
      const multipart = await bucket.createMultipartUpload(key);
      const parts = [];
      for (let offset = 0; offset < size; offset += PART_SIZE) {
        parts.push(await multipart.uploadPart(parts.length + 1, await read(offset)));
      }
      await multipart.complete(parts);
    }
    return size;
  } finally {
    await file.close();
  }
}

async function main() {
  const { persist, rest } = takePersistFlag(process.argv.slice(2));
  const replace = rest.includes('--substituir');
  const paths = rest.filter((arg) => arg !== '--substituir');
  if (paths.length === 0) throw new Error('Informe ao menos um arquivo .pmtiles ou coverage.json');

  const files = await Promise.all(paths.map((path) => validate(fromCaller(path))));
  // O manifesto vai por último: só aponta para arquivos que já estão lá.
  files.sort((a, b) => Number(a.key === COVERAGE_KEY) - Number(b.key === COVERAGE_KEY));

  const platform = await getPlatformProxy({
    configPath: join(appDir, 'wrangler.jsonc'),
    persist: { path: join(persist, 'v3') },
    remoteBindings: false,
    envFiles: [],
  });
  try {
    const bucket = platform.env.TILES;
    for (const file of files) {
      const archive = file.key.replace(/\.pmtiles$/, '');
      const versioned = file.key !== COVERAGE_KEY && isVersioned(archive);
      if (versioned && !replace && (await bucket.head(file.key))) {
        throw new Error(
          `${file.key} já existe. Versão publicada é imutável: mude a versão no nome ou use --substituir.`,
        );
      }
      const size = await upload(bucket, file);
      console.log(`publicado ${file.key} (${size} bytes)`);
      if (file.key !== COVERAGE_KEY && !versioned) {
        console.log('  sem versão no nome (ex.: .2026-12.pmtiles): servido sem cache imutável');
      }
    }
  } finally {
    await platform.dispose();
  }
  console.log(`R2 local: ${persist}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
