"""Roda dentro do Blender: constrói um marco, salva o .blend, exporta o GLB bruto e renderiza.

blender -b --factory-startup --python gerar_marco.py -- <pasta do município> <id> <glb bruto>
        [--sem-render] [--do-blend]

`--do-blend` parte do .blend versionado (retoque manual) em vez do script da cidade.
"""

import importlib
import json
import sys
from pathlib import Path

import bpy

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).parent))

from kit import cena, render  # noqa: E402


def principal():
    pasta, marco, bruto, *opcoes = sys.argv[sys.argv.index("--") + 1 :]
    pasta = Path(pasta)
    manifesto = json.loads((pasta / f"{marco}.json").read_text(encoding="utf-8"))
    fonte = pasta / f"{marco}.blend"
    detalhe = None

    if "--do-blend" in opcoes:
        bpy.ops.wm.open_mainfile(filepath=str(fonte))
        obra = cena.Obra.aberta()
    else:
        cidade = importlib.import_module("cidades." + pasta.name.replace("-", "_"))
        obra = cena.Obra()
        detalhe = cidade.MARCOS[marco](obra)
        obra.fechar()

    obra.salvar(fonte)
    obra.conferir_origem()
    obra.exportar(bruto)
    if "--sem-render" not in opcoes:
        render.renderizar(obra, pasta / "renders", marco, manifesto["rotacao"], detalhe)


principal()
