/** Sem WebGL 2 o mapa nem é baixado e a tela aplica o RF-07. */
export function supportsWebGL2(): boolean {
  try {
    const context = document.createElement('canvas').getContext('webgl2');
    // Libera na hora: o navegador limita os contextos vivos.
    context?.getExtension('WEBGL_lose_context')?.loseContext();
    return Boolean(context);
  } catch {
    return false;
  }
}
