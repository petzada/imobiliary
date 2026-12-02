"""A obra: cena vazia em metros, duas coleções (marco e contexto), materiais da paleta.

Eixos no Blender: X leste, Y norte, Z cima. No GLB viram X, -Z e Y (norte = -Z).
"""

import json
from contextlib import contextmanager
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector

PALETA = json.loads((Path(__file__).parents[3] / "paleta.json").read_text(encoding="utf-8"))
MARCO = "Marco"
CONTEXTO = "Contexto"


def linear(cor):
    """'#rrggbb' sRGB -> RGBA linear, como o glTF grava."""
    canais = [int(cor[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in canais] + [1.0]


class Obra:
    def __init__(self):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        for nome in (MARCO, CONTEXTO):
            bpy.context.scene.collection.children.link(bpy.data.collections.new(nome))
        self.colecao = MARCO

    @classmethod
    def aberta(cls):
        """Obra sobre um .blend já carregado."""
        obra = cls.__new__(cls)
        obra.colecao = MARCO
        return obra

    @contextmanager
    def contexto(self):
        """Peças criadas aqui só aparecem nos renders (chão, trilhos); não vão para o GLB."""
        anterior, self.colecao = self.colecao, CONTEXTO
        try:
            yield
        finally:
            self.colecao = anterior

    def material(self, nome):
        if nome in bpy.data.materials:
            return bpy.data.materials[nome]
        ficha = PALETA[nome]  # KeyError: acrescente a cor em paleta.json
        material = bpy.data.materials.new(nome)
        material.use_nodes = True
        material.use_backface_culling = True
        shader = next(n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        shader.inputs["Base Color"].default_value = linear(ficha["cor"])
        shader.inputs["Roughness"].default_value = ficha["rugosidade"]
        shader.inputs["Metallic"].default_value = 0.0
        material.diffuse_color = linear(ficha["cor"])
        return material

    def malha(self, nome, material, vertices, faces, suave=False):
        """Cria um sólido fechado; as normais são orientadas para fora."""
        dados = bpy.data.meshes.new(nome)
        dados.from_pydata(vertices, [], faces)
        rascunho = bmesh.new()
        rascunho.from_mesh(dados)
        bmesh.ops.recalc_face_normals(rascunho, faces=rascunho.faces)
        for face in rascunho.faces:
            face.smooth = suave
        rascunho.to_mesh(dados)
        rascunho.free()
        dados.materials.append(self.material(material))
        objeto = bpy.data.objects.new(nome, dados)
        bpy.data.collections[self.colecao].objects.link(objeto)
        return objeto

    def objetos(self):
        return [o for o in bpy.data.collections[MARCO].all_objects if o.type == "MESH"]

    def cantos(self):
        """Cantos das caixas de todos os objetos do marco, em coordenadas do mundo."""
        bpy.context.view_layer.update()
        return [o.matrix_world @ Vector(c) for o in self.objetos() for c in o.bound_box]

    def limites(self):
        cantos = self.cantos()
        return [(min(c[i] for c in cantos), max(c[i] for c in cantos)) for i in range(3)]

    def ancorar(self, x, y):
        """Leva o ponto (x, y) da planta para a origem: marco e contexto andam juntos."""
        for colecao in (MARCO, CONTEXTO):
            for objeto in bpy.data.collections[colecao].objects:
                objeto.data.transform(Matrix.Translation((-x, -y, 0)))

    def fechar(self):
        """Junta as peças por material: o .blend continua editável e o GLB, enxuto."""
        for colecao in (MARCO, CONTEXTO):
            grupos = {}
            for objeto in bpy.data.collections[colecao].objects:
                grupos.setdefault(objeto.data.materials[0].name, []).append(objeto)
            for material, objetos in sorted(grupos.items()):
                if len(objetos) > 1:
                    with bpy.context.temp_override(
                        active_object=objetos[0], selected_editable_objects=objetos
                    ):
                        bpy.ops.object.join()
                objetos[0].name = objetos[0].data.name = f"{colecao.lower()}-{material}"

    def conferir_origem(self):
        (x0, x1), (y0, y1), (z0, z1) = self.limites()
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        print(f"[kit] caixa X {x0:.2f}..{x1:.2f}  Y {y0:.2f}..{y1:.2f}  Z {z0:.2f}..{z1:.2f}")
        if abs(cx) > 0.5 or abs(cy) > 0.5 or abs(z0) > 0.05:
            print(f"[kit] ATENÇÃO: origem fora do centro da base: mova ({-cx:.2f}, {-cy:.2f}, {-z0:.2f})")

    def salvar(self, caminho):
        """Grava só a cena: o salvamento normal leva junto caminhos da máquina (repositório público)."""
        novo = caminho.with_name(f"{caminho.stem}.novo.blend")
        bpy.data.libraries.write(str(novo), {bpy.context.scene}, compress=True)
        novo.replace(caminho)

    def exportar(self, caminho):
        bpy.ops.object.select_all(action="DESELECT")
        for objeto in self.objetos():
            objeto.select_set(True)
        bpy.ops.export_scene.gltf(
            filepath=str(caminho),
            export_format="GLB",
            use_selection=True,
            export_yup=True,
            export_apply=True,
            export_animations=False,
            export_cameras=False,
            export_lights=False,
        )
