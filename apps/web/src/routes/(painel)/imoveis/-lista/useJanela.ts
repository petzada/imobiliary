// Virtualização da lista (E10-01): só as linhas perto da área visível existem no DOM. Linhas de
// altura fixa e rolagem da própria página, então o cálculo é uma divisão.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

export interface Faixa {
  inicio: number;
  /** Exclusivo. */
  fim: number;
}

/** Linhas a mais em cada ponta: a próxima já existe quando o Tab ou a rolagem chegam nela. */
export const SOBRA = 6;
/** Primeira pintura, antes de medir (e no servidor). */
const INICIAL = 20;

export function calcularFaixa(
  { topo, alturaVisivel }: { topo: number; alturaVisivel: number },
  total: number,
  alturaLinha: number,
  sobra = SOBRA,
): Faixa {
  const primeira = Math.floor(-topo / alturaLinha);
  const ultima = Math.ceil((-topo + alturaVisivel) / alturaLinha);
  const inicio = Math.min(Math.max(primeira - sobra, 0), Math.max(total - 1, 0));
  return { inicio, fim: Math.min(Math.max(ultima + sobra, inicio + 1), total) };
}

/** `ref` vai no contêiner das linhas, que precisa ter `total * alturaLinha` de altura. */
export function useJanela(total: number, alturaLinha: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [faixa, setFaixa] = useState<Faixa>({ inicio: 0, fim: Math.min(total, INICIAL) });

  useEffect(() => {
    let quadro = 0;
    const medir = () => {
      quadro = 0;
      const caixa = ref.current?.getBoundingClientRect();
      if (!caixa) return;
      const nova = calcularFaixa(
        { topo: caixa.top, alturaVisivel: window.innerHeight },
        total,
        alturaLinha,
      );
      setFaixa((atual) => (atual.inicio === nova.inicio && atual.fim === nova.fim ? atual : nova));
    };
    // Um cálculo por quadro, por mais eventos de rolagem que cheguem.
    const agendar = () => (quadro ||= requestAnimationFrame(medir));
    medir();
    window.addEventListener('scroll', agendar, { passive: true });
    window.addEventListener('resize', agendar);
    return () => {
      cancelAnimationFrame(quadro);
      window.removeEventListener('scroll', agendar);
      window.removeEventListener('resize', agendar);
    };
  }, [total, alturaLinha]);

  return { ref, inicio: faixa.inicio, fim: Math.min(faixa.fim, total) };
}

const LARGO = '(min-width: 900px)';
const assinar = (avisar: () => void) => {
  const consulta = window.matchMedia(LARGO);
  consulta.addEventListener('change', avisar);
  return () => consulta.removeEventListener('change', avisar);
};

/** Tabela (desktop) ou lista (celular). No servidor vale a tabela. */
export const useLargo = () =>
  useSyncExternalStore(
    assinar,
    () => window.matchMedia(LARGO).matches,
    () => true,
  );
