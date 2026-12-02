"""Renders de inspeção em PNG: duas perspectivas, o topo com o norte para cima e um detalhe."""

import math

import bpy
from mathutils import Euler, Vector

from .cena import linear

LARGURA, ALTURA = 1200, 750


def _sem_metadados(caminho):
    """Tira os blocos de texto do PNG: o Blender grava neles o caminho local do .blend."""
    dados = caminho.read_bytes()
    limpo, i = bytearray(dados[:8]), 8
    while i < len(dados):
        fim = i + 12 + int.from_bytes(dados[i : i + 4], "big")
        if dados[i + 4 : i + 8] not in (b"tEXt", b"zTXt", b"iTXt"):
            limpo += dados[i:fim]
        i = fim
    caminho.write_bytes(limpo)


def _ambiente():
    cena = bpy.context.scene
    try:
        cena.render.engine = "BLENDER_EEVEE"
    except TypeError:
        cena.render.engine = "BLENDER_EEVEE_NEXT"
    cena.render.resolution_x, cena.render.resolution_y = LARGURA, ALTURA
    cena.render.image_settings.file_format = "PNG"
    cena.render.image_settings.compression = 100
    cena.render.dither_intensity = 0.0
    cena.view_settings.view_transform = "Standard"
    mundo = bpy.data.worlds.new("ceu")
    mundo.use_nodes = True
    fundo = next(n for n in mundo.node_tree.nodes if n.type == "BACKGROUND")
    fundo.inputs["Color"].default_value = linear("#e9eef2")
    fundo.inputs["Strength"].default_value = 0.75
    cena.world = mundo
    sol = bpy.data.objects.new("sol", bpy.data.lights.new("sol", "SUN"))
    sol.data.energy = 2.2
    sol.data.color = (1.0, 0.95, 0.88)
    sol.data.angle = math.radians(1)
    sol.rotation_euler = (math.radians(48), 0, math.radians(-35))
    cena.collection.objects.link(sol)
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    camera.data.clip_end = 5000
    cena.collection.objects.link(camera)
    cena.camera = camera
    return cena, camera


def _enquadrar(camera, cantos, rotacao, topo=False):
    camera.data.type = "ORTHO" if topo else "PERSP"
    camera.data.lens = 60
    camera.rotation_euler = Euler(rotacao)
    bpy.context.view_layer.update()
    coordenadas = [v for c in cantos for v in c]
    posicao, escala = camera.camera_fit_coords(bpy.context.evaluated_depsgraph_get(), coordenadas)
    recuo = camera.rotation_euler.to_matrix() @ Vector((0, 0, 1))
    if topo:
        camera.location = posicao + recuo * 500
        camera.data.ortho_scale = escala * 1.08
    else:
        centro = sum(cantos, Vector()) / len(cantos)
        camera.location = posicao + recuo * (posicao - centro).length * 0.04


def renderizar(obra, pasta, marco, rotacao_geografica, detalhe=None):
    """`detalhe`: ((x0, x1), (y0, y1), (z0, z1)) da parte que merece um close."""
    pasta.mkdir(parents=True, exist_ok=True)
    cena, camera = _ambiente()
    tudo = obra.cantos()
    inclinacao = math.radians(58)
    vistas = {
        "frente": (tudo, (inclinacao, 0, math.radians(-38))),
        "fundos": (tudo, (inclinacao, 0, math.radians(142))),
        "topo": (tudo, (0, 0, math.radians(rotacao_geografica))),
    }
    if detalhe:
        cantos = [Vector((x, y, z)) for x in detalhe[0] for y in detalhe[1] for z in detalhe[2]]
        vistas["detalhe"] = (cantos, (math.radians(68), 0, math.radians(-32)))
    for nome, (cantos, rotacao) in vistas.items():
        _enquadrar(camera, cantos, rotacao, topo=nome == "topo")
        destino = pasta / f"{marco}-{nome}.png"
        cena.render.filepath = str(destino)
        bpy.ops.render.render(write_still=True)
        _sem_metadados(destino)
