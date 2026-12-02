// Registro do service worker e convite de instalação (E09-05).
import { useSyncExternalStore } from 'react';

interface ConviteDoNavegador extends Event {
  prompt(): Promise<unknown>;
}

export async function registrarServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  // Navegação privada e políticas do aparelho podem recusar: o painel segue sem.
  await navigator.serviceWorker
    .register('/sw-painel.js', { scope: '/', updateViaCache: 'none' })
    .catch(() => undefined);
}

const DISPENSADO = 'imobiliary.instalar';
let guardado: ConviteDoNavegador | null = null;
let dispensado = false;
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach((ouvinte) => ouvinte());

// Na carga do módulo: o evento pode chegar antes de a tela montar.
if (typeof window !== 'undefined') {
  try {
    dispensado = localStorage.getItem(DISPENSADO) !== null;
  } catch {
    // Sem armazenamento, o convite volta na próxima visita.
  }
  window.addEventListener('beforeinstallprompt', (evento) => {
    evento.preventDefault();
    guardado = evento as ConviteDoNavegador;
    avisar();
  });
  window.addEventListener('appinstalled', () => {
    guardado = null;
    avisar();
  });
}

const instalado = () =>
  matchMedia('(display-mode: standalone)').matches ||
  (navigator as { standalone?: boolean }).standalone === true;

/** iPad recente se apresenta como Mac; o toque o denuncia. */
const ehIos = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

export type Convite = 'botao' | 'ios' | null;

function convite(): Convite {
  if (dispensado || instalado()) return null;
  if (guardado) return 'botao';
  // O Safari não tem convite próprio: só o caminho pelo menu.
  return ehIos() ? 'ios' : null;
}

function assinar(ouvinte: () => void) {
  ouvintes.add(ouvinte);
  return () => void ouvintes.delete(ouvinte);
}

async function instalar() {
  const pedido = guardado;
  // Cada convite do navegador só serve uma vez.
  guardado = null;
  await pedido?.prompt();
  avisar();
}

function dispensar() {
  dispensado = true;
  try {
    localStorage.setItem(DISPENSADO, '1');
  } catch {
    // Vale até fechar a página.
  }
  avisar();
}

export function useInstalacao() {
  return { convite: useSyncExternalStore(assinar, convite, () => null), instalar, dispensar };
}
