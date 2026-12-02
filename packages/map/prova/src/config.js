/** Centro de Santo André (a mesma origem do protótipo). Lido também pelo `amostra.py`. */
export const FOCO = [-46.533, -23.659];

export const TILES = 'http://127.0.0.1:8788';

/** Sol fixo da prova (manhã): azimute horário a partir do norte e elevação, em graus. */
export const SOL = { azimute: 50, elevacao: 38 };

export const CAMERA = { center: FOCO, zoom: 16, pitch: 55, bearing: -20 };

export const RAIO_FOCO_M = 500;

export const CIRCUNFERENCIA_M = 2 * Math.PI * 6371008.8;
