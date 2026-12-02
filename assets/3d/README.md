# Marcos 3D (D30)

Modelos dos marcos do Grande ABC, do Blender ao GLB que o mapa carrega.

| Comando (`pnpm --filter @imobiliary/assets-3d …`) | O que faz |
|---|---|
| `gerar [municipio[/marco]]` | Blender → `.blend`, GLB e renders → `gltfpack` (Meshopt) → validação |
| `gerar … --sem-render` | O mesmo, sem os PNG |
| `gerar … --do-blend` | Exporta a partir do `.blend` retocado à mão, sem rodar o script |
| `validar` | Orçamento e convenções dos GLB versionados (também roda no `pnpm verify`, sem Blender) |
| `ver` | Visualizador three.js em http://127.0.0.1:4173/ (`PORTA` muda a porta) |

`gerar` precisa do Blender 5.3 no `PATH` (ou em `BLENDER`).

## Pastas

```
marcos/<municipio>/<marco>.json    manifesto
marcos/<municipio>/<marco>.blend   fonte (gerada pelo script; versionada)
marcos/<municipio>/<marco>.glb     modelo comprimido
marcos/<municipio>/renders/        <marco>-{frente,fundos,topo,detalhe}.png
scripts/blender/cidades/<municipio_com_sublinhado>.py   modelagem da cidade
scripts/blender/kit/               peças compartilhadas
paleta.json                        únicos materiais permitidos
```

Cada cidade só toca os próprios arquivos, então a E06-07 pode ser feita em paralelo. Não há índice central.

## Convenções do modelo

- Metros reais. Origem no centro da base: caixa do modelo centrada em X e Z (±0,5 m), base em Y = 0.
- GLB: Y para cima, −Z é o norte do modelo, +X o leste. No Blender: +Y norte, +X leste, Z para cima.
- Modele alinhado aos eixos do próprio prédio e informe o azimute em `rotacao`.
- Estilo maquete: cor por material, só os nomes e cores de `paleta.json`; sem textura fotográfica, texto, pessoas, carros, câmera, luz ou animação. Azul `#0096f7` é reservado para ação (DESIGN.md).
- Chão, trilhos e árvores do entorno vão em `obra.contexto()`: aparecem no render, não no GLB.

## Orçamento por marco

≤ 30 mil triângulos, ≤ 1.000.000 bytes, ≤ 8 materiais (uma chamada de desenho cada), compressão Meshopt, sem arquivo externo.

O repositório é público: `.blend` e PNG com caminho da pasta pessoal reprovam. `gerar` grava os dois sem isso; depois de salvar um `.blend` pela interface, rode `gerar <marco> --do-blend`.

Textura é exceção: só KTX2. O `gltfpack` do npm não comprime textura; baixe o binário das releases oficiais do [meshoptimizer](https://github.com/zeux/meshoptimizer/releases) e aponte `GLTFPACK` para ele.

## Manifesto (`<marco>.json`)

Tipo `Marco` em `src/manifesto.ts`.

| Campo | Conteúdo |
|---|---|
| `id`, `arquivo` | Nome do arquivo em kebab-case e `<id>.glb` |
| `nome`, `municipio` | Nome exibido e `{ "ibge", "nome" }` (tabela `MUNICIPIOS`) |
| `lat`, `lon` | WGS84 da origem do modelo |
| `rotacao` | Graus, horário a partir do norte, para onde aponta o −Z. No three.js: `rotation.y = rotacaoY(rotacao)` |
| `escala` | Multiplicador uniforme (1) |
| `status` | `inicial` ou `revisado` (conferido com fotos) |
| `fontes` | Referências e licenças |
| `ocultar` | Anéis `[lon, lat]` onde esconder os prédios substituídos (pode ser `[]`) |

## Marco novo

1. Crie `marcos/<municipio>/<marco>.json`.
2. Em `scripts/blender/cidades/<municipio>.py`, escreva `def meu_marco(obra)` e registre em `MARCOS = {"<marco>": meu_marco}`. A função pode devolver `((x0, x1), (y0, y1), (z0, z1))` para o render de detalhe.
3. `gerar <municipio>/<marco>`. Se a origem estiver fora, o console diz quanto mover; ajuste também `lat`/`lon`.
4. Confira os PNG e o `ver`.

`santo_andre.py` é o exemplo completo. Para conjuntos grandes, modele nas coordenadas da planta e feche com `obra.ancorar(x, y)`, que leva o centro da base para a origem.

## Kit (`kit/pecas.py`)

| Peça | Uso típico |
|---|---|
| `caixa`, `prisma`, `barra`, `perfil`, `empena` | Volumes, pegadas do OSM, vigas e rampas, seções extrudadas em X ou Y |
| `retangulo`, `arestas`, `faixa` | Contornos, lajes aparentes e cornijas em volta de um polígono |
| `telhado_duas_aguas`, `telhado_arqueado`, `laje_com_platibanda` | Coberturas |
| `cilindro`, `cupula`, `piramide`, `arco`, `secao_arco` | Torres, cúpulas, agulhas, portais, vãos em arco |
| `janelas`, `aletas`, `pilares`, `ao_longo` | Fachadas, brises e repetições |
| `passarela`, `arvore`, `palmeira`, `chao` | Estações e entorno |

Telhados sobre qualquer eixo ou polígono: `telhado_ao_longo`, `telhado_em_ponta`. A ferrovia inglesa da Linha 10 (toldos de ferro, passarela em treliça, via nos renders) está em `kit/ferrovia.py`.

Peça que só uma cidade usa fica no arquivo da cidade. Cor nova entra em `paleta.json` (arquivo compartilhado: acrescente só a sua linha).

## Os 14 marcos (E06-07)

Dois por município, um arquivo de script por cidade. `status: "inicial"` marca os que dependem de conferência por quem conhece o lugar (obra em andamento ou referência pobre); o motivo está em `fontes`. As referências foram só consultadas: nenhuma foto é versionada.

## Uso no mapa (E06-10)

```ts
import { rotacaoY, type Marco } from '@imobiliary/assets-3d/manifesto';
const manifestos = import.meta.glob<Marco>('<caminho>/assets/3d/marcos/*/*.json', { import: 'default' });
```

O GLB exige `GLTFLoader.setMeshoptDecoder(MeshoptDecoder)`. Ancorar a origem no relevo e esconder o que cair em `ocultar`.

## Atribuição

Plantas derivadas do OpenStreetMap: © OpenStreetMap contributors (ODbL).
