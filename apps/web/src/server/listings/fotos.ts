// Endereço público das fotos no painel. As variantes sem EXIF nascem no processamento
// (E10-05, D14): até lá não há URL segura para devolver, e a original nunca sai (RNF-24).

/** Miniatura de 320 px da capa. O E10-05 troca o corpo pela URL da variante. */
export function urlDaCapa(r2Key: string): string | null {
  void r2Key;
  return null;
}
