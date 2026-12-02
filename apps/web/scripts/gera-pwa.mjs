// Ícones e manifesto do painel instalável (E09-05), gerados a partir dos tokens do
// `@imobiliary/ui`. Rode `pnpm --filter @imobiliary/web pwa` e versione o resultado: o teste
// `pwa.test.ts` falha se os arquivos ficarem para trás. A marca é provisória (DESIGN.md).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { Resvg } from '@resvg/resvg-js';

const PUBLIC = join(import.meta.dirname, '../public');

export function lerTokens() {
  const arquivo = createRequire(import.meta.url).resolve('@imobiliary/ui/tokens.css');
  const css = readFileSync(arquivo, 'utf8');
  const cor = (nome) => {
    const achada = new RegExp(`--color-${nome}:\\s*(#[0-9a-f]{6})`, 'i').exec(css)?.[1];
    if (!achada) throw new Error(`Token --color-${nome} não encontrado`);
    return achada;
  };
  return { fundo: cor('bg'), tinta: cor('ink'), acao: cor('action') };
}

// Alfinete do mapa com uma casa. Cabe na zona segura dos ícones "maskable" (raio de 40%).
const PINO = 'M256 408C256 408 152 302 152 208a104 104 0 1 1 208 0C360 302 256 408 256 408Z';
const CASA = 'M256 150l54 46v66h-36v-40h-36v40h-36v-66Z';

function desenho({ fundo, glifo, raio }) {
  // Sem fundo (selo da notificação), a casa vira um furo no alfinete.
  const marca = fundo
    ? `<rect width="512" height="512" rx="${raio}" fill="${fundo}"/>` +
      `<path d="${PINO}" fill="${glifo}"/><path d="${CASA}" fill="${fundo}"/>`
    : `<path d="${PINO}${CASA}" fill="${glifo}" fill-rule="evenodd"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${marca}</svg>`;
}

const png = (svg, largura) =>
  new Resvg(svg, { fitTo: { mode: 'width', value: largura } }).render().asPng();

/** Caminho em `public/` → conteúdo. */
export function gerar() {
  const { fundo, tinta } = lerTokens();
  const arredondado = desenho({ fundo: tinta, glifo: fundo, raio: 112 });
  // O sistema recorta: quadrado cheio e opaco.
  const cheio = desenho({ fundo: tinta, glifo: fundo, raio: 0 });
  const icone = (src, lado, purpose) => ({
    src,
    sizes: `${lado}x${lado}`,
    type: 'image/png',
    purpose,
  });
  const manifesto = {
    id: '/painel',
    name: 'Imobiliary',
    short_name: 'Imobiliary',
    lang: 'pt-BR',
    start_url: '/painel',
    // As telas do painel ficam na raiz (`/imoveis`, `/leads`…): o escopo é o domínio raiz.
    scope: '/',
    display: 'standalone',
    background_color: fundo,
    theme_color: fundo,
    icons: [
      icone('/pwa/icone-192.png', 192, 'any'),
      icone('/pwa/icone-512.png', 512, 'any'),
      icone('/pwa/icone-mascaravel-512.png', 512, 'maskable'),
    ],
  };
  return {
    'pwa/painel.webmanifest': Buffer.from(`${JSON.stringify(manifesto, null, 2)}\n`),
    'pwa/icone-192.png': png(arredondado, 192),
    'pwa/icone-512.png': png(arredondado, 512),
    'pwa/icone-mascaravel-512.png': png(cheio, 512),
    'pwa/apple-touch-icon.png': png(cheio, 180),
    'pwa/selo-96.png': png(desenho({ glifo: fundo }), 96),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  mkdirSync(join(PUBLIC, 'pwa'), { recursive: true });
  for (const [caminho, conteudo] of Object.entries(gerar())) {
    writeFileSync(join(PUBLIC, caminho), conteudo);
  }
}
