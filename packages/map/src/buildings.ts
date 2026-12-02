// Id numérico de um prédio no tile (E04-04): os 13 últimos dígitos hexadecimais do ID GERS (o
// `buildingRef`), 52 bits que cabem num inteiro seguro. É o id que o `feature-state` usa.
export function buildingFeatureId(gersId: string): number | null {
  const hex = gersId.replaceAll('-', '').slice(-13);
  return /^[0-9a-f]{13}$/i.test(hex) ? parseInt(hex, 16) : null;
}
