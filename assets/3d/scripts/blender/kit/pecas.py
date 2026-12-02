"""Peças reutilizáveis. Todas recebem a obra e o nome de um material da paleta; medidas em metros.

`xs`, `ys` e `zs` são intervalos (início, fim); pontos 2D são (x, y) e 3D, (x, y, z).
"""

import math

from mathutils import Vector


def _prisma(obra, material, base, topo, nome):
    """Sólido entre dois anéis de mesmo tamanho."""
    n = len(base)
    faces = [list(range(n))[::-1], [n + i for i in range(n)]]
    faces += [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)]
    return obra.malha(nome, material, list(base) + list(topo), faces)


def prisma(obra, material, pontos, zs, nome="prisma"):
    """Extrusão vertical de um polígono (pegadas do OSM, lajes, plataformas)."""
    return _prisma(obra, material, [(x, y, zs[0]) for x, y in pontos], [(x, y, zs[1]) for x, y in pontos], nome)


def caixa(obra, material, xs, ys, zs, nome="caixa"):
    (x0, x1), (y0, y1) = xs, ys
    return prisma(obra, material, [(x0, y0), (x1, y0), (x1, y1), (x0, y1)], zs, nome)


def barra(obra, material, p0, p1, largura, altura, nome="barra"):
    """Viga entre dois pontos 3D, horizontal ou inclinada; (p0, p1) passam pelo meio da base."""
    a, b = Vector(p0), Vector(p1)
    direcao = b - a
    lado = Vector((-direcao.y, direcao.x, 0)).normalized() * (largura / 2)
    cima = Vector((0, 0, altura))
    anel = lambda p: [p - lado, p + lado, p + lado + cima, p - lado + cima]  # noqa: E731
    return _prisma(obra, material, anel(a), anel(b), nome)


def perfil(obra, material, secao, xs, nome="perfil"):
    """Extrusão ao longo de X de uma seção (y, z): telhados de qualquer desenho."""
    return _prisma(obra, material, [(xs[0], y, z) for y, z in secao], [(xs[1], y, z) for y, z in secao], nome)


def telhado_duas_aguas(obra, material, xs, ys, z, flecha, espessura=None, nome="telhado"):
    """Cumeeira ao longo de X. Sem `espessura` é maciço (casa); com ela, duas chapas (galpão)."""
    (y0, y1), meio = ys, (ys[0] + ys[1]) / 2
    secao = [(y0, z), (meio, z + flecha), (y1, z)]
    if espessura:
        secao += [(y, h + espessura) for y, h in reversed(secao)]
    return perfil(obra, material, secao, xs, nome)


def telhado_ao_longo(obra, material, p0, p1, largura, z, flecha, nome="cumeeira"):
    """Duas águas maciças sobre um eixo qualquer, de p0 a p1 (2D): galerias, naves, quiosques."""
    a, b = Vector(p0), Vector(p1)
    lado = Vector((a.y - b.y, b.x - a.x)).normalized() * (largura / 2)
    anel = lambda p: [(*(p - lado), z), (*(p + lado), z), (*p, z + flecha)]  # noqa: E731
    return _prisma(obra, material, anel(a), anel(b), nome)


def telhado_em_ponta(obra, material, pontos, z, flecha, nome="ponta"):
    """Pirâmide sobre qualquer polígono, com o vértice no centro."""
    n = len(pontos)
    apice = (sum(p[0] for p in pontos) / n, sum(p[1] for p in pontos) / n, z + flecha)
    faces = [list(range(n))[::-1]] + [[i, (i + 1) % n, n] for i in range(n)]
    return obra.malha(nome, material, [(x, y, z) for x, y in pontos] + [apice], faces)


def telhado_arqueado(obra, material, xs, ys, z, flecha, espessura=0.15, gomos=12, nome="arqueado"):
    (y0, y1) = ys
    curva = [
        (y0 + (y1 - y0) * i / gomos, z + flecha * math.sin(math.pi * i / gomos))
        for i in range(gomos + 1)
    ]
    return perfil(obra, material, curva + [(y, h + espessura) for y, h in reversed(curva)], xs, nome)


def _anel(centro, raio, z, lados, giro=0.0):
    return [
        (centro[0] + raio * math.cos(giro + 2 * math.pi * i / lados), centro[1] + raio * math.sin(giro + 2 * math.pi * i / lados), z)
        for i in range(lados)
    ]


def cilindro(obra, material, centro, raio, zs, lados=12, nome="cilindro"):
    return _prisma(obra, material, _anel(centro, raio, zs[0], lados), _anel(centro, raio, zs[1], lados), nome)


def piramide(obra, material, centro, raio, zs, lados=4, nome="piramide"):
    """Cobertura de torre; com muitos lados vira cone. Com 4 lados, as faces alinham em X e Y."""
    anel = _anel(centro, raio, zs[0], lados, math.pi / lados)
    faces = [list(range(lados))[::-1]] + [[i, (i + 1) % lados, lados] for i in range(lados)]
    return obra.malha(nome, material, anel + [(centro[0], centro[1], zs[1])], faces)


def cupula(obra, material, centro, raio, z, altura=None, lados=16, aneis=5, nome="cupula"):
    altura = altura or raio
    vertices, faces = [], [list(range(lados))[::-1]]
    for a in range(aneis):
        t = math.pi / 2 * a / aneis
        vertices += _anel(centro, raio * math.cos(t), z + altura * math.sin(t), lados)
    for a in range(aneis - 1):
        base = a * lados
        faces += [[base + i, base + (i + 1) % lados, base + lados + (i + 1) % lados, base + lados + i] for i in range(lados)]
    ultimo, apice = (aneis - 1) * lados, len(vertices)
    faces += [[ultimo + i, ultimo + (i + 1) % lados, apice] for i in range(lados)]
    return obra.malha(nome, material, vertices + [(centro[0], centro[1], z + altura)], faces, suave=True)


def arco(obra, material, centro, vao, imposta, espessura, profundidade, gomos=10, nome="arco"):
    """Portal em arco pleno, de frente para Y: dois pés-direitos e as aduelas."""
    cx, cy = centro
    ys = (cy - profundidade / 2, cy + profundidade / 2)
    for lado in (-1, 1):
        x = cx + lado * (vao + espessura) / 2
        caixa(obra, material, (x - espessura / 2, x + espessura / 2), ys, (0, imposta), nome)

    def ponto(raio, i, y):
        t = math.pi * i / gomos
        return (cx + raio * math.cos(t), y, imposta + raio * math.sin(t))

    r0, r1 = vao / 2, vao / 2 + espessura
    for i in range(gomos):
        aduela = lambda y: [ponto(r0, i, y), ponto(r1, i, y), ponto(r1, i + 1, y), ponto(r0, i + 1, y)]  # noqa: E731
        _prisma(obra, material, aduela(ys[0]), aduela(ys[1]), nome)


def ao_longo(p0, p1, passo):
    """Pontos igualmente espaçados de p0 a p1 (2D ou 3D), incluindo as pontas."""
    a, b = Vector(p0), Vector(p1)
    n = max(1, round((b - a).length / passo))
    return [tuple(a.lerp(b, i / n)) for i in range(n + 1)]


def pilares(obra, material, pontos, zs, secao=0.3, nome="pilar"):
    for x, y in pontos:
        caixa(obra, material, (x - secao / 2, x + secao / 2), (y - secao / 2, y + secao / 2), zs, nome)


def janelas(obra, material, p0, p1, zs, quantidade, cheio=0.75, saliencia=0.06, nome="janela"):
    """Vãos repetidos na fachada que vai de p0 a p1 (2D); `cheio` é a fração envidraçada."""
    a, b = Vector(p0), Vector(p1)
    for i in range(quantidade):
        folga = (1 - cheio) / 2
        inicio = a.lerp(b, (i + folga) / quantidade)
        fim = a.lerp(b, (i + 1 - folga) / quantidade)
        barra(obra, material, (*inicio, zs[0]), (*fim, zs[0]), saliencia * 2, zs[1] - zs[0], nome)


def laje_com_platibanda(obra, laje, murete, xs, ys, z, altura=0.6, espessura=0.25, nome="laje"):
    (x0, x1), (y0, y1), e = xs, ys, espessura
    caixa(obra, laje, xs, ys, (z, z + e), nome)
    zs = (z + e, z + e + altura)
    for faixa_x, faixa_y in (((x0, x1), (y0, y0 + e)), ((x0, x1), (y1 - e, y1)), ((x0, x0 + e), (y0 + e, y1 - e)), ((x1 - e, x1), (y0 + e, y1 - e))):
        caixa(obra, murete, faixa_x, faixa_y, zs, nome)


def passarela(obra, piso, estrutura, pontos, largura=2.8, vao=12.0, guarda=1.1):
    """Tabuleiro que segue pontos 3D (z = face superior), com guarda-corpo e pilares."""
    for p0, p1 in zip(pontos, pontos[1:]):
        a, b = Vector(p0), Vector(p1)
        barra(obra, piso, (a.x, a.y, max(a.z - 0.35, 0)), (b.x, b.y, max(b.z - 0.35, 0)), largura, 0.35, "tabuleiro")
        lado = Vector((a.y - b.y, b.x - a.x, 0)).normalized() * (largura / 2 - 0.05)
        for s in (-1, 1):
            c0, c1 = a + lado * s, b + lado * s
            barra(obra, estrutura, (c0.x, c0.y, c0.z + guarda), (c1.x, c1.y, c1.z + guarda), 0.08, 0.08, "corrimao")
            for x, y, z in ao_longo(c0, c1, 2.5):
                caixa(obra, estrutura, (x - 0.03, x + 0.03), (y - 0.03, y + 0.03), (z, z + guarda), "montante")
        for x, y, z in ao_longo(a, b, vao):
            if z > 1.5:
                caixa(obra, piso, (x - 0.25, x + 0.25), (y - 0.25, y + 0.25), (0, z - 0.35), "apoio")


def retangulo(xs, ys, recuo=0.0):
    """Contorno de um retângulo; `recuo` positivo encolhe, negativo alarga."""
    (x0, x1), (y0, y1) = xs, ys
    return [(x0 + recuo, y0 + recuo), (x1 - recuo, y0 + recuo), (x1 - recuo, y1 - recuo), (x0 + recuo, y1 - recuo)]


def arestas(pontos):
    """Lados de um polígono fechado: pares (p0, p1)."""
    return list(zip(pontos, pontos[1:] + pontos[:1]))


def aletas(obra, material, p0, p1, zs, passo, largura=0.3, saliencia=0.8, nome="aleta"):
    """Lâminas verticais repetidas na fachada de p0 a p1 (2D): brises, montantes, nervuras."""
    meia = (Vector(p1) - Vector(p0)).normalized() * (largura / 2)
    for ponto in ao_longo(p0, p1, passo):
        a, b = Vector(ponto) - meia, Vector(ponto) + meia
        barra(obra, material, (*a, zs[0]), (*b, zs[0]), saliencia, zs[1] - zs[0], nome)


def faixa(obra, material, pontos, zs, saliencia=0.3, nome="faixa"):
    """Cinta horizontal em volta de um polígono: lajes aparentes, cornijas, vigas."""
    for p0, p1 in arestas(pontos):
        sobra = (Vector(p1) - Vector(p0)).normalized() * saliencia
        barra(obra, material, (*(Vector(p0) - sobra), zs[0]), (*(Vector(p1) + sobra), zs[0]), saliencia * 2, zs[1] - zs[0], nome)


def empena(obra, material, secao, ys, nome="empena"):
    """Extrusão ao longo de Y de uma seção (x, z): frontões, vãos em arco, dobras de cobertura."""
    return _prisma(obra, material, [(x, ys[0], z) for x, z in secao], [(x, ys[1], z) for x, z in secao], nome)


def secao_arco(centro, z, largura, imposta, gomos=8):
    """Contorno (horizontal, z) de um vão em arco pleno: peitoril em z, arco a partir de `imposta`."""
    raio = largura / 2
    curva = [(centro + raio * math.cos(math.pi * i / gomos), imposta + raio * math.sin(math.pi * i / gomos)) for i in range(gomos + 1)]
    return [(centro - raio, z), (centro + raio, z)] + curva


def chao(obra, xs, ys, material="concreto-claro"):
    """Só nos renders."""
    with obra.contexto():
        caixa(obra, material, xs, ys, (-0.6, -0.12), "chao")


def palmeira(obra, centro, altura=12.0):
    x, y = centro
    cilindro(obra, "madeira", centro, 0.22, (0, altura), 6, "estipe")
    for i in range(7):
        a = 2 * math.pi * i / 7
        ponta = (x + 3 * math.cos(a), y + 3 * math.sin(a))
        barra(obra, "vegetacao", (x, y, altura), (*ponta, altura - 0.9), 0.7, 0.14, "folha")
    cupula(obra, "vegetacao", centro, 0.7, altura - 0.2, 0.9, 8, 3, "palmito")


def arvore(obra, centro, altura=8.0, copa="vegetacao"):
    x, y = centro
    cilindro(obra, "madeira", centro, altura * 0.035, (0, altura * 0.45), 6, "tronco")
    cupula(obra, copa, (x, y), altura * 0.3, altura * 0.45, altura * 0.55, 10, 4, "copa")
    piramide(obra, copa, (x, y), altura * 0.3, (altura * 0.45, altura * 0.33), 10, "saia")
