"""Peças da ferrovia inglesa da Linha 10: toldos de ferro, passarelas em treliça e via."""

from mathutils import Vector

from . import pecas


def _ao_lado(p0, p1):
    """Unitário horizontal à esquerda do eixo p0-p1."""
    d = Vector(p1[:2]) - Vector(p0[:2])
    return Vector((-d.y, d.x)).normalized()


def toldo(obra, p0, p1, balancos, z=4.3, passo=4.6, base=1.0):
    """Toldo sobre colunas de ferro no eixo p0-p1 (2D), com mãos-francesas e beiral rendilhado.

    `balancos`: avanço da cobertura (à esquerda, à direita) do eixo.
    """
    lado = _ao_lado(p0, p1)
    eixo = (Vector(p1) - Vector(p0)).normalized()
    esquerda, direita = balancos
    meio = lado * ((esquerda - direita) / 2)
    pecas.barra(obra, "ferro", (*(Vector(p0) + meio), z), (*(Vector(p1) + meio), z), esquerda + direita, 0.22, "forro")
    for avanco in (esquerda, -direita):
        if not avanco:
            continue
        a, b = Vector(p0) + lado * avanco, Vector(p1) + lado * avanco
        pecas.barra(obra, "ferro", (*a, z - 0.18), (*b, z - 0.18), 0.14, 0.62, "testeira")
        dentes = pecas.ao_longo(a, b, 0.55)
        for x, y in dentes[:-1]:
            ponta = Vector((x, y)) + eixo * 0.27
            q = [(x, y, z - 0.18), (*(ponta + eixo * 0.2), z - 0.18), (*ponta, z - 0.55)]
            fundo = lado * (0.05 if avanco > 0 else -0.05)
            obra.malha("lambrequim", "concreto-claro", q + [(v[0] - fundo.x, v[1] - fundo.y, v[2]) for v in q],
                       [[0, 1, 2], [5, 4, 3], [0, 3, 4, 1], [1, 4, 5, 2], [2, 5, 3, 0]])
    for x, y in pecas.ao_longo(p0, p1, passo):
        pecas.cilindro(obra, "ferro", (x, y), 0.13, (base, z), 8, "coluna")
        pecas.cilindro(obra, "ferro", (x, y), 0.22, (base, base + 0.5), 8, "base")
        centro = Vector((x, y))
        for direcao, alcance in ((lado, esquerda), (-lado, direita), (eixo, 1.4), (-eixo, 1.4)):
            if alcance:
                ponta = centro + direcao * min(alcance - 0.2, 1.4)
                pecas.barra(obra, "ferro", (x, y, z - 1.15), (*ponta, z - 0.12), 0.08, 0.14, "mao-francesa")


def trelica(obra, material, p0, p1, altura=1.4, passo=0.75):
    """Guarda-corpo em treliça de losangos entre dois pontos 3D (o piso, que pode ser inclinado)."""
    a, b = Vector(p0), Vector(p1)
    comprimento = (b - a).length
    alto = Vector((0, 0, altura))
    largura = min(altura, comprimento)
    n = max(1, int((comprimento - largura) / passo) + 1)
    for i in range(n + 1):
        t = (comprimento - largura) * i / n
        inicio, fim = a.lerp(b, t / comprimento), a.lerp(b, (t + largura) / comprimento)
        pecas.barra(obra, material, inicio, fim + alto, 0.07, 0.09, "diagonal")
        pecas.barra(obra, material, inicio + alto, fim, 0.07, 0.09, "diagonal")
    for desnivel in (Vector((0, 0, 0)), alto):
        pecas.barra(obra, material, a + desnivel, b + desnivel, 0.14, 0.14, "banzo")
    for ponto in pecas.ao_longo(a, b, 3.6):
        pecas.barra(obra, material, ponto, Vector(ponto) + Vector((0.001, 0, altura + 0.2)), 0.16, 0.12, "montante")
        x, y, z = ponto
        pecas.caixa(obra, material, (x - 0.07, x + 0.07), (y - 0.07, y + 0.07), (z, z + altura + 0.15), "montante")


def passarela_inglesa(obra, p0, p1, z=5.8, largura=2.6, escadas=()):
    """Passarela metálica de p0 a p1 (2D) com treliça, arcos sobre o vão e escadas.

    `escadas`: pares (ponta da passarela, pé da escada), ambos 2D.
    """
    lado = _ao_lado(p0, p1) * (largura / 2)
    pecas.barra(obra, "ferro", (*p0, z - 0.45), (*p1, z - 0.45), largura + 0.3, 0.25, "viga")
    pecas.barra(obra, "concreto-claro", (*p0, z - 0.2), (*p1, z - 0.2), largura, 0.2, "piso")
    for s in (-1, 1):
        a, b = Vector(p0) + lado * s, Vector(p1) + lado * s
        trelica(obra, "ferro", (*a, z), (*b, z))
    eixo = (Vector(p1) - Vector(p0)).normalized()
    for k in (0.18, 0.39, 0.61, 0.82):
        centro = Vector(p0).lerp(Vector(p1), k)
        arco = [(-1.0, 1.4), (-0.92, 2.1), (-0.5, 2.55), (0, 2.7), (0.5, 2.55), (0.92, 2.1), (1.0, 1.4)]
        for (u0, h0), (u1, h1) in zip(arco, arco[1:]):
            a, b = centro + lado * u0, centro + lado * u1
            pecas.barra(obra, "ferro", (*a, z + h0), (*(b + eixo * 0.001), z + h1), 0.12, 0.12, "arco")
    for ponta in (p0, p1):
        for s in (-1, 1):
            x, y = Vector(ponta) + lado * s
            pecas.caixa(obra, "ferro", (x - 0.18, x + 0.18), (y - 0.18, y + 0.18), (0, z), "pilar")
    for topo, pe in escadas:
        pecas.barra(obra, "concreto-claro", (*pe, 0.9), (*topo, z - 0.25), largura - 0.5, 0.25, "lance")
        vira = _ao_lado(pe, topo) * ((largura - 0.4) / 2)
        for s in (-1, 1):
            a, b = Vector(pe) + vira * s, Vector(topo) + vira * s
            trelica(obra, "ferro", (*a, 1.1), (*b, z), 1.15, 0.8)
        x, y = Vector(pe).lerp(Vector(topo), 0.55)
        pecas.caixa(obra, "ferro", (x - 0.15, x + 0.15), (y - 0.15, y + 0.15), (0, 3.2), "apoio")


def via(obra, eixos):
    """Só para os renders: lastro e trilhos ao longo de polilinhas 2D."""
    with obra.contexto():
        for eixo in eixos:
            for p0, p1 in zip(eixo, eixo[1:]):
                lado = _ao_lado(p0, p1)
                pecas.barra(obra, "piso", (*p0, -0.12), (*p1, -0.12), 3.0, 0.06, "lastro")
                for bitola in (-0.8, 0.8):
                    a, b = Vector(p0) + lado * bitola, Vector(p1) + lado * bitola
                    pecas.barra(obra, "metal-escuro", (*a, -0.06), (*b, -0.06), 0.14, 0.16, "trilho")
