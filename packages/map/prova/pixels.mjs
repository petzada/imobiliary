// Decodifica capturas numa página em branco do próprio navegador (sem dependência de PNG).

export async function leitor(navegador) {
  const pagina = await navegador.newPage();
  await pagina.evaluate(() => {
    /* global window, createImageBitmap, OffscreenCanvas */
    const cores = {
      magenta: (r, g, b) => Math.min(r, b) - g,
      ciano: (r, g, b) => Math.min(g, b) - r,
      vermelho: (r, g, b) => r - 2 * Math.max(g, b),
      verde: (r, g, b) => g - 2 * Math.max(r, b),
    };
    window.ler = async (b64) => {
      const resposta = await fetch(`data:image/png;base64,${b64}`);
      const imagem = await createImageBitmap(await resposta.blob());
      const tela = new OffscreenCanvas(imagem.width, imagem.height);
      const contexto = tela.getContext('2d', { willReadFrequently: true });
      contexto.drawImage(imagem, 0, 0);
      return contexto.getImageData(0, 0, imagem.width, imagem.height);
    };
    /** Nº de pixels em que a cor domina. */
    window.contar = async (b64, cor) => {
      const { data } = await window.ler(b64);
      let n = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (cores[cor](data[i], data[i + 1], data[i + 2]) > 60) n++;
      }
      return n;
    };
    /** Centro (ponderado, em pixels do aparelho) da mancha de `cor` em volta de cada ponto. */
    window.centros = async (b64, cor, pontos, raio) => {
      const { data, width, height } = await window.ler(b64);
      return pontos.map(({ x, y }) => {
        let [sx, sy, peso, n] = [0, 0, 0, 0];
        for (let j = Math.round(y) - raio; j <= Math.round(y) + raio; j++) {
          for (let i = Math.round(x) - raio; i <= Math.round(x) + raio; i++) {
            if (i < 0 || j < 0 || i >= width || j >= height) continue;
            const k = (j * width + i) * 4;
            const v = cores[cor](data[k], data[k + 1], data[k + 2]);
            if (v <= 20) continue;
            sx += (i + 0.5) * v;
            sy += (j + 0.5) * v;
            peso += v;
            n++;
          }
        }
        return n >= 4 ? { x: sx / peso, y: sy / peso, n } : null;
      });
    };
  });
  const base64 = (buffer) => buffer.toString('base64');
  return {
    contar: (buffer, cor) =>
      pagina.evaluate(([b, c]) => window.contar(b, c), [base64(buffer), cor]),
    centros: (buffer, cor, pontos, raio) =>
      pagina.evaluate(
        ([b, c, p, r]) => window.centros(b, c, p, r),
        [base64(buffer), cor, pontos, raio],
      ),
  };
}
