// Formato do `{marco}.json`. Sem dependências: o mapa (E06-10) importa este arquivo no navegador.

/** Municípios do Grande ABC; a chave é o nome da pasta em `marcos/`. */
export const MUNICIPIOS = {
  'santo-andre': { ibge: '3547809', nome: 'Santo André' },
  'sao-bernardo-do-campo': { ibge: '3548708', nome: 'São Bernardo do Campo' },
  'sao-caetano-do-sul': { ibge: '3548807', nome: 'São Caetano do Sul' },
  diadema: { ibge: '3513801', nome: 'Diadema' },
  maua: { ibge: '3529401', nome: 'Mauá' },
  'ribeirao-pires': { ibge: '3543303', nome: 'Ribeirão Pires' },
  'rio-grande-da-serra': { ibge: '3544103', nome: 'Rio Grande da Serra' },
} as const;

export interface Marco {
  /** Igual ao nome do arquivo. */
  id: string;
  nome: string;
  municipio: { ibge: string; nome: string };
  /** WGS84 da origem do modelo (centro da base). */
  lat: number;
  lon: number;
  /** Azimute, em graus no sentido horário, para onde aponta o −Z do modelo (0 = norte). */
  rotacao: number;
  /** Multiplicador uniforme; 1 quando o modelo está em metros. */
  escala: number;
  /** GLB, relativo à pasta do manifesto. */
  arquivo: string;
  status: 'inicial' | 'revisado';
  /** Referências usadas na modelagem (com a licença, quando houver). */
  fontes: string[];
  /** Anéis [lon, lat] onde o mapa esconde os prédios substituídos pelo marco. */
  ocultar: [number, number][][];
}

/** Caixa folgada do Grande ABC: marcos fora dela são erro de coordenada. */
const ABC = { lat: [-23.95, -23.55], lon: [-46.7, -46.25] } as const;

/** `object3d.rotation.y` do three.js (Y para cima, −Z norte) equivalente a `rotacao`. */
export const rotacaoY = (rotacao: number) => (-rotacao * Math.PI) / 180;

const texto = (v: unknown) => typeof v === 'string' && v.trim() !== '';
const entre = (v: unknown, [min, max]: readonly [number, number]) =>
  typeof v === 'number' && v >= min && v <= max;

/** Lista os problemas de um manifesto; vazia quando ele é um `Marco` válido. */
export function errosDoManifesto(dado: unknown, pasta: string, id: string): string[] {
  if (typeof dado !== 'object' || dado === null) return ['manifesto não é um objeto JSON'];
  const m = dado as Partial<Record<keyof Marco, unknown>>;
  const municipio = MUNICIPIOS[pasta as keyof typeof MUNICIPIOS] as
    { ibge: string; nome: string } | undefined;
  const informado = m.municipio as Partial<Marco['municipio']> | undefined;
  const aneis = m.ocultar;
  const regras: [boolean, string][] = [
    [m.id === id && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(id), `id deve ser "${id}", em kebab-case`],
    [texto(m.nome), 'nome vazio'],
    [municipio !== undefined, `pasta "${pasta}" não é um município do Grande ABC`],
    [
      informado?.ibge === municipio?.ibge && informado?.nome === municipio?.nome,
      `municipio deve ser ${JSON.stringify(municipio)}`,
    ],
    [entre(m.lat, ABC.lat) && entre(m.lon, ABC.lon), 'lat/lon fora do Grande ABC'],
    [entre(m.rotacao, [0, 360]) && m.rotacao !== 360, 'rotacao deve estar em [0, 360)'],
    [entre(m.escala, [0.1, 10]), 'escala deve estar entre 0,1 e 10'],
    [m.arquivo === `${id}.glb`, `arquivo deve ser "${id}.glb"`],
    [m.status === 'inicial' || m.status === 'revisado', 'status deve ser "inicial" ou "revisado"'],
    [Array.isArray(m.fontes) && m.fontes.length > 0 && m.fontes.every(texto), 'fontes vazias'],
    [
      Array.isArray(aneis) &&
        aneis.every(
          (anel) =>
            Array.isArray(anel) &&
            anel.length >= 3 &&
            anel.every((p) => Array.isArray(p) && entre(p[0], ABC.lon) && entre(p[1], ABC.lat)),
        ),
      'ocultar deve ser uma lista de anéis [lon, lat] (pode ser vazia)',
    ],
  ];
  return regras.filter(([ok]) => !ok).map(([, erro]) => erro);
}
