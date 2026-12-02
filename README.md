# Imobiliary

Protótipo clicável de portfólio para corretores e imobiliárias: o visitante navega num mapa 3D (three.js) de Santo André (Grande ABC), com relevo e ruas reais, clica no imóvel e vê fotos, ficha técnica, coordenadas e entorno. O corretor cadastra imóveis marcando o ponto no mapa.

- Protótipo publicado: https://claude.ai/artifact/VJHWrJKfcgt58bBoYHDrrj (privado)
- PRD (requisitos, fluxos, stack, infraestrutura, mapa e performance): [docs/PRD.md](docs/PRD.md)
- Plano de execução: PRD §19 + épicos e issues em [docs/epicos/](docs/epicos/) (um arquivo por épico, pensado para agentes de código em paralelo)
- Brief e decisões de design: [DESIGN.md](DESIGN.md)
- Guia de estilo de referência (Samara): [STYLE-REFERENCE.md](STYLE-REFERENCE.md)

## Estrutura

| Caminho | Conteúdo |
|---|---|
| `index.html` | O protótipo inteiro (HTML, CSS e JS; three.js 0.160 via CDN) |
| `data/santo-andre.json` | Relevo SRTM (grade 181×181), ruas, prédios, áreas verdes, rios, pontos de interesse e bairros |
| `fotos/` | Fotos de exemplo dos imóveis (Unsplash) |

## Rodar localmente

O `index.html` é escrito sem `<!doctype>`/`<head>`/`<body>` (a publicação como Artifact adiciona esse esqueleto). Para abrir localmente, sirva a pasta por HTTP, porque o JSON é carregado com `fetch`:

```powershell
python -m http.server 8765
```

Depois abra http://127.0.0.1:8765/ no navegador.

## Fontes de dados

- Ruas, edificações, praças e bairros: © OpenStreetMap contributors (ODbL), extraídos via Overpass API em 2026-12-02.
- Relevo: SRTM/NASA, via AWS Terrain Tiles (Terrarium, zoom 14).
- Fotos: Unsplash.
- Imóveis, preços e corretora são fictícios.
