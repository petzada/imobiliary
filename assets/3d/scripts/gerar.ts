// Blender -> .blend + GLB bruto + renders -> gltfpack (Meshopt) -> validação.
//   pnpm --filter @imobiliary/assets-3d gerar [municipio[/marco]] [--sem-render] [--do-blend]
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { relatorio, validarMarcos } from '../src/validacao.ts';

const raiz = join(import.meta.dirname, '..');
const argumentos = process.argv.slice(2).filter((a) => a !== '--');
const opcoes = argumentos.filter((a) => a.startsWith('--'));
const filtro = argumentos.find((a) => !a.startsWith('--')) ?? '';

const marcos = readdirSync(join(raiz, 'marcos'), { recursive: true, encoding: 'utf8' })
  .map((caminho) => caminho.replaceAll('\\', '/'))
  .filter((caminho) => caminho.endsWith('.json'))
  .map((caminho) => caminho.slice(0, -'.json'.length))
  .filter((marco) => !filtro || marco === filtro || marco.startsWith(`${filtro}/`));
if (!marcos.length) throw new Error(`nenhum manifesto em marcos/ para "${filtro}"`);

/** O gltfpack do npm não comprime texturas; com textura, aponte GLTFPACK para o binário oficial. */
function comprimir(entrada: string, saida: string) {
  const bruto = readFileSync(entrada);
  const json = bruto.toString('utf8', 20, 20 + bruto.readUInt32LE(12));
  const temTextura = 'images' in (JSON.parse(json) as object);
  const nativo = process.env.GLTFPACK;
  if (temTextura && !nativo) {
    throw new Error(
      'o modelo tem texturas: defina GLTFPACK com o binário de github.com/zeux/meshoptimizer/releases (KTX2)',
    );
  }
  const cli = fileURLToPath(new URL('cli.js', import.meta.resolve('gltfpack/package.json')));
  const args = ['-i', entrada, '-o', saida, '-cc', '-km', ...(temTextura ? ['-tc'] : [])];
  execFileSync(nativo ?? process.execPath, nativo ? args : [cli, ...args], { stdio: 'inherit' });
}

mkdirSync(join(raiz, '.cache'), { recursive: true });
for (const marco of marcos) {
  const [municipio = '', id = ''] = marco.split('/');
  const pasta = join(raiz, 'marcos', municipio);
  const bruto = join(raiz, '.cache', `${id}.bruto.glb`);
  execFileSync(
    process.env.BLENDER ?? 'blender',
    [
      '--background',
      '--factory-startup',
      '--python-exit-code',
      '1',
      '--python',
      join(raiz, 'scripts', 'blender', 'gerar_marco.py'),
      '--',
      pasta,
      id,
      bruto,
      ...opcoes,
    ],
    { stdio: 'inherit' },
  );
  comprimir(bruto, join(pasta, `${id}.glb`));
}

const resultados = (await validarMarcos(join(raiz, 'marcos'))).filter((r) =>
  marcos.includes(r.marco),
);
console.log(relatorio(resultados));
if (resultados.some((r) => r.erros.length)) process.exitCode = 1;
