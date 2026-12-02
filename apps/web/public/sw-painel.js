// Service worker do painel (E09-05). Registrado só por telas do painel no domínio raiz; a vitrine
// não registra. Guarda apenas arquivos públicos do build (`/assets/`, `/pwa/`): páginas, server
// functions e `/api/` vão sempre à rede e nunca são guardados. Não há modo offline com edição.
/* global self, caches */

const CACHE = 'painel-shell-v1';
const MAXIMO = 120;
const INICIAIS = ['/pwa/painel.webmanifest', '/pwa/icone-192.png', '/pwa/selo-96.png'];
const TELAS = [
  'painel',
  'imoveis',
  'leads',
  'visitas',
  'equipe',
  'convite',
  'importar',
  'plano',
  'dominio',
  'perfil',
  'onboarding',
  'entrar',
  'cadastro',
  'verificar-email',
  'recuperar-senha',
  'nova-senha',
];

const ehTela = (caminho) => TELAS.includes(caminho.split('/')[1]);

// Cores dos tokens (`pwa.test.ts` confere).
const SEM_CONEXAO = `<!doctype html><html lang="pt-BR"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Sem conexão</title>
<style>body{margin:0;min-height:100vh;display:grid;place-content:center;justify-items:center;
gap:16px;background:#fefefe;color:#000000;font-family:system-ui,sans-serif}
h1{margin:0;font-weight:300}a{padding:12px 24px;border-radius:12px;background:#0096f7;
color:#000000;text-decoration:none}</style>
<body><main><h1>Sem conexão</h1></main><a href="">Tentar de novo</a></body></html>`;

const semConexao = () =>
  new Response(SEM_CONEXAO, {
    status: 503,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
  });

function podeGuardar(resposta) {
  const controle = resposta.headers.get('cache-control') ?? '';
  const tipo = resposta.headers.get('content-type') ?? '';
  return (
    resposta.status === 200 &&
    resposta.type !== 'opaque' &&
    !/no-store|private/i.test(controle) &&
    !tipo.includes('text/html')
  );
}

async function doShell(pedido) {
  const cache = await caches.open(CACHE);
  const guardada = await cache.match(pedido);
  if (guardada) return guardada;
  const resposta = await fetch(pedido);
  if (podeGuardar(resposta)) {
    await cache.put(pedido, resposta.clone());
    // Cada publicação traz nomes novos: os mais antigos saem.
    const chaves = await cache.keys();
    await Promise.all(chaves.slice(0, -MAXIMO).map((chave) => cache.delete(chave)));
  }
  return resposta;
}

self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(INICIAIS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches
      .keys()
      .then((nomes) => nomes.filter((n) => n.startsWith('painel-') && n !== CACHE))
      .then((antigos) => Promise.all(antigos.map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (evento) => {
  const pedido = evento.request;
  const url = new URL(pedido.url);
  if (pedido.method !== 'GET' || url.origin !== self.location.origin) return;
  if (pedido.mode === 'navigate') {
    if (ehTela(url.pathname)) evento.respondWith(fetch(pedido).catch(semConexao));
  } else if (/^\/(assets|pwa)\//.test(url.pathname) && !url.search) {
    evento.respondWith(doShell(pedido));
  }
});

/** Corpo do aviso: `{ titulo, texto, caminho }` (`server/notifications/web-push.ts`). */
function lerAviso(dados) {
  try {
    const { titulo, texto, caminho } = dados.json();
    if (typeof titulo === 'string' && titulo) return { titulo, texto, caminho };
  } catch {
    // Corpo vazio ou inválido: o navegador exige mostrar algo mesmo assim.
  }
  return { titulo: 'Imobiliary', texto: 'Novo aviso' };
}

/** Só endereços deste site. */
function destino(caminho) {
  const painel = new URL('/painel', self.location.origin);
  if (typeof caminho !== 'string') return painel.href;
  const url = new URL(caminho, painel);
  return url.origin === painel.origin ? url.href : painel.href;
}

self.addEventListener('push', (evento) => {
  const { titulo, texto, caminho } = lerAviso(evento.data);
  evento.waitUntil(
    self.registration.showNotification(titulo, {
      body: typeof texto === 'string' ? texto : '',
      icon: '/pwa/icone-192.png',
      badge: '/pwa/selo-96.png',
      lang: 'pt-BR',
      data: { url: destino(caminho) },
    }),
  );
});

self.addEventListener('notificationclick', (evento) => {
  evento.notification.close();
  const url = destino(evento.notification.data?.url);
  evento.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((janelas) => {
      // Outra tela aberta fica como está: nada digitado se perde.
      const aberta = janelas.find((janela) => janela.url === url);
      return aberta ? aberta.focus() : self.clients.openWindow(url);
    }),
  );
});
