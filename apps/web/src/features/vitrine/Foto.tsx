// Foto de imóvel com as variantes do contrato (§9.9 item 8) e o estado "foto indisponível"
// (RF-05): sem foto, ou se o arquivo falhar, fica o aviso no lugar.
import type { PhotoPublic } from '@imobiliary/shared/contracts';
import { useState } from 'react';
import { textos } from './textos';

export interface FotoProps {
  foto: PhotoPublic | null;
  /** Largura ocupada na tela, para o navegador escolher a variante. */
  sizes: string;
  width: number;
  height: number;
  /** A primeira foto da tela carrega já e com prioridade; as outras, quando chegam perto. */
  prioridade?: boolean;
  alt?: string;
}

export function Foto({ foto, sizes, width, height, prioridade, alt = '' }: FotoProps) {
  const [falhou, setFalhou] = useState(false);
  if (!foto || falhou) return <span className="vt-sem-foto">{textos.semFoto}</span>;
  const { w320, w800, w1600 } = foto.urls;
  return (
    <img
      // O erro pode acontecer antes de o React assumir a página: confere também ao montar.
      ref={(img) => {
        if (img?.complete && !img.naturalWidth) setFalhou(true);
      }}
      src={w320}
      srcSet={`${w320} 320w, ${w800} 800w, ${w1600} 1600w`}
      sizes={sizes}
      alt={alt}
      width={width}
      height={height}
      loading={prioridade ? 'eager' : 'lazy'}
      fetchPriority={prioridade ? 'high' : undefined}
      decoding="async"
      onError={() => setFalhou(true)}
    />
  );
}
