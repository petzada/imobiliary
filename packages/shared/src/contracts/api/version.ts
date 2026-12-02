// Versão dos contratos (PRD §10.5). Mudança incompatível cria `v2`; qualquer mudança exige ADR.
export const API_VERSION = 'v1';
export const API_PREFIX = `/api/${API_VERSION}` as const;

/** Épico dono da implementação real de cada contrato. */
export type Epic =
  | 'E01'
  | 'E04'
  | 'E07'
  | 'E08'
  | 'E09'
  | 'E10'
  | 'E11'
  | 'E12'
  | 'E13'
  | 'E14'
  | 'E15'
  | 'E16'
  | 'E17'
  | 'E18';
