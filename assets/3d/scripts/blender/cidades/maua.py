"""Marcos de Mauá. Plantas do OpenStreetMap; alturas estimadas, fachadas conforme fotos."""

from kit import ferrovia, pecas

# Paço Municipal: a lâmina longa coberta por uma colmeia de brises de concreto, a Câmara e o
# Fórum. +Y no azimute 214,3°; a fachada das bandeiras olha para -Y.
PACO_CENTRO = (-10.7, -4.0)
LAMINA = ((-73.0, 13.7), (7.0, 22.1))
PRUMADAS = (((-72.9, -58.3), (22.1, 22.3)), ((-58.3, -44.0), (22.1, 28.1)), ((-14.8, 0.3), (22.1, 28.0)))
CAMARA = [(50.7, 39.8), (50.5, 28.5), (45.9, 28.5), (45.6, 17.9), (94.7, 17.2), (93.7, -33.7), (48.5, -33.0), (49.3, 7.4), (37.3, 7.5), (38.0, 40.0)]
FORUM = [(-76.2, -47.2), (-76.6, -9.2), (-116.2, -9.9), (-115.8, -47.9)]


def lamina(o):
    x, y = LAMINA
    # Térreo recuado, envidraçado, sobre pilotis.
    pecas.caixa(o, "vidro-escuro", (x[0] + 2, x[1] - 2), (y[0] + 1.8, y[1] - 1), (0, 4.2), "terreo")
    for linha in (y[0] + 0.5, y[1] - 0.4):
        pecas.pilares(o, "concreto", pecas.ao_longo((x[0] + 0.6, linha), (x[1] - 0.6, linha), 6.2), (0, 4.4), 0.55)
    pecas.caixa(o, "vidro-escuro", (x[0] + 0.7, x[1] - 0.7), (y[0] + 0.7, y[1] - 0.7), (4.4, 15.6), "miolo")
    # Colmeia: uma prateleira a cada meio pavimento e lâminas verticais contínuas.
    for i in range(8):
        z = 4.4 + i * 1.55
        espessura = 0.34 if i % 2 == 0 else 0.16
        pecas.faixa(o, "concreto", pecas.retangulo(x, y, 0.45), (z, z + espessura), 0.45, "prateleira")
    for linha in (y[0], y[1]):
        pecas.aletas(o, "concreto", (x[0] + 0.3, linha), (x[1] - 0.3, linha), (4.4, 15.7), 1.75, 0.2, 1.25, "lamina")
    for linha in (x[0], x[1]):
        pecas.caixa(o, "reboco", (linha - 0.45, linha + 0.45), (y[0] - 0.6, y[1] + 0.6), (4.2, 18.4), "empena")
    # Viga de coroamento onde fica o letreiro.
    pecas.faixa(o, "concreto-claro", pecas.retangulo(x, y, 0.3), (16.8, 18.2), 0.45, "coroamento")
    pecas.caixa(o, "vidro-escuro", (x[0] + 1, x[1] - 1), (y[0] + 1, y[1] - 1), (15.6, 16.8), "sombra")
    pecas.aletas(o, "concreto", (x[0] + 2, y[0] + 0.2), (x[1] - 2, y[0] + 0.2), (15.6, 16.8), 3.5, 0.35, 0.8, "consolo")
    pecas.caixa(o, "piso", x, y, (18.0, 18.3), "cobertura")
    pecas.caixa(o, "metal-escuro", (-52, -9), (y[0] - 0.62, y[0] - 0.4), (17.2, 17.9), "letreiro")
    for xs, ys in PRUMADAS:
        if ys[1] - ys[0] > 1:
            pecas.caixa(o, "reboco", xs, ys, (0, 19.6), "prumada")
            pecas.janelas(o, "vidro-escuro", (xs[0] + 1, ys[1]), (xs[1] - 1, ys[1]), (5, 17), 3, 0.35)
    # Marquise da entrada.
    pecas.caixa(o, "azul-fosco", (-38, -20), (1.6, 7.0), (3.7, 4.3), "marquise")
    pecas.pilares(o, "branco", pecas.ao_longo((-37.4, 2.2), (-20.6, 2.2), 5.6), (0, 3.7), 0.3)


def bloco(o, contorno, andares, material="concreto-claro"):
    topo = andares * 3.5
    pecas.prisma(o, "vidro-escuro", contorno, (0, topo), "miolo")
    for i in range(andares + 1):
        z = i * 3.5
        pecas.faixa(o, material, contorno, (z, z + (1.3 if i else 0.6)), 0.35, "peitoril")
    for p0, p1 in pecas.arestas(contorno):
        pecas.aletas(o, "concreto", p0, p1, (0, topo + 1.3), 4.0, 0.35, 0.95, "brise")
    pecas.prisma(o, "piso", contorno, (topo, topo + 0.5), "cobertura")


def praca(o):
    """Só para os renders: pátio, espelho d'água, bandeiras, palmeiras e arvoredo."""
    pecas.chao(o, (-400, 400), (-400, 400))
    with o.contexto():
        pecas.caixa(o, "piso", (-70, 20), (-48, -8), (-0.12, -0.08), "patio")
        pecas.caixa(o, "agua", (-40, -18), (-34, -22), (-0.08, 0.05), "espelho")
        for i in range(5):
            x = -42 + i * 5
            pecas.cilindro(o, "metal", (x, -3), 0.1, (0, 11), 6, "mastro")
            pecas.caixa(o, "branco" if i % 2 else "vermelho", (x + 0.1, x + 2.4), (-3.04, -2.96), (9.2, 10.8), "bandeira")
        for x in (-62, -54, 2, 9):
            pecas.palmeira(o, (x, -4), 13)
        for i in range(24):
            pecas.arvore(o, (-110 + i * 9, 48 + (i % 3) * 6), 8 + i % 4)
            if i % 3 == 0:
                pecas.arvore(o, (-80 + i * 7, -62 - (i % 2) * 6), 7 + i % 4)


def paco_municipal(o):
    lamina(o)
    bloco(o, CAMARA, 2)
    bloco(o, FORUM, 3, "reboco")
    praca(o)
    cx, cy = PACO_CENTRO
    o.ancorar(cx, cy)
    return ((-76 - cx, 18 - cx), (0 - cy, 30 - cy), (0, 21))


# Estação Mauá: plataformas, mezanino central, a torre cilíndrica com a passarela azul, a
# passarela norte e o terminal de ônibus ao lado. +X ao longo dos trilhos (+Y no azimute 35,6°).
ESTACAO_CENTRO = (-3.39, 58.98)
PLATAFORMAS = (((-109.4, 131.2), (13.9, 17.0)), ((-108.8, 129.2), (-3.0, 0.8)), ((-109.5, 131.3), (-13.6, -10.1)))
VIAS = (7.4, -6.5, 22.0)
TORRE = (81.0, 70.7)
# Passarela da torre: pontos (x, y) sobre o terminal e as vias.
TRAJETO = ((75.5, 61.5), (64.0, 55.0), (61.1, 34.7), (51.0, -18.9), (45.9, -45.8))
BAIAS = (((148.7, 37.8), (53.7, 42.8)), ((142.6, 28.3), (32.5, 26.0)), ((102.1, 55.6), (31.8, 52.3)))
BAIAS_NORTE = (((91.5, 102.4), (61.6, 184.7)), ((82.8, 101.1), (52.9, 178.5)), ((73.9, 99.9), (45.8, 169.4)), ((64.5, 98.5), (38.4, 162.0)))
PREDIOS_NORTE = (((-24.8, -12.8), (31.5, 41.6)), ((-36.7, -26.6), (31.8, 43.1)), ((-50.8, -40.2), (30.1, 42.2)), ((-78.9, -61.2), (27.0, 42.6)))


def plataformas(o):
    for x, y in PLATAFORMAS:
        pecas.caixa(o, "piso", x, y, (0, 1.1), "plataforma")
        meio = (y[0] + y[1]) / 2
        for trecho in ((x[0] + 14, -27), (34, x[1] - 14)):
            pecas.telhado_duas_aguas(o, "cobertura", trecho, (meio - 2.7, meio + 2.7), 4.9, -0.45, 0.16)
            pecas.pilares(o, "amarelo", pecas.ao_longo((trecho[0] + 1, meio), (trecho[1] - 1, meio), 7), (1.1, 4.6), 0.36)
            pecas.caixa(o, "vermelho", trecho, (meio - 0.18, meio + 0.18), (4.15, 4.5), "viga")
            for px, py in pecas.ao_longo((trecho[0] + 1, meio), (trecho[1] - 1, meio), 7):
                pecas.caixa(o, "vermelho", (px - 0.12, px + 0.12), (py - 2.6, py + 2.6), (4.2, 4.42), "travessa")


def mezanino(o):
    """Corpo central de dois pavimentos que atravessa as vias, com estrutura vermelha."""
    x, y = (-25.0, 29.6), (-21.5, 21.2)
    pecas.caixa(o, "concreto-claro", x, y, (6.2, 6.8), "laje")
    pecas.caixa(o, "vidro-escuro", (x[0] + 0.8, x[1] - 0.8), (y[0] + 0.8, y[1] - 0.8), (6.8, 9.6), "salao")
    pecas.faixa(o, "vermelho", pecas.retangulo(x, y, 0.3), (8.9, 9.6), 0.35, "faixa")
    for p0, p1 in pecas.arestas(pecas.retangulo(x, y)):
        pecas.aletas(o, "vermelho", p0, p1, (6.2, 9.8), 4.4, 0.32, 0.4, "montante")
    pecas.telhado_duas_aguas(o, "cobertura", (x[0] - 1, x[1] + 1), (y[0] - 1, y[1] + 1), 9.8, 2.0, 0.25)
    for px in (x[0] + 0.8, -9.5, 13.5, x[1] - 0.8):
        for py in (y[0] + 1, -11.8, -1.1, 15.4, y[1] - 1):
            pecas.caixa(o, "amarelo", (px - 0.25, px + 0.25), (py - 0.25, py + 0.25), (0, 6.2), "pilar")
    # Acesso norte, de dois andares, e as lojas ao longo da calçada.
    pecas.caixa(o, "concreto-claro", (-10.1, 11.3), (21.2, 44.1), (0, 7.4), "acesso")
    pecas.faixa(o, "vermelho", pecas.retangulo((-10.1, 11.3), (21.2, 44.1)), (3.5, 4.1), 0.2, "faixa")
    pecas.janelas(o, "vidro-escuro", (-9, 44.1), (10, 44.1), (0.2, 3.1), 5, 0.85)
    pecas.laje_com_platibanda(o, "piso", "concreto-claro", (-10.1, 11.3), (21.2, 44.1), 7.4, 0.6)
    for xs, ys in PREDIOS_NORTE:
        pecas.caixa(o, "concreto-claro", xs, ys, (0, 3.6), "loja")
        pecas.janelas(o, "vidro-escuro", (xs[0], ys[1]), (xs[1], ys[1]), (0.2, 2.7), 3, 0.8)
        pecas.caixa(o, "piso", (xs[0] - 0.3, xs[1] + 0.3), (ys[0] - 0.3, ys[1] + 0.3), (3.6, 3.9), "laje")


def torre_e_passarela(o):
    x, y = TORRE
    pecas.cilindro(o, "concreto-claro", TORRE, 11.4, (0, 27), 36, "torre")
    for z in (4.0, 8.2, 12.4, 16.6, 20.8):
        pecas.cilindro(o, "vidro-escuro", TORRE, 11.55, (z, z + 1.9), 36, "janelas")
    pecas.cilindro(o, "vermelho", TORRE, 11.9, (25.0, 25.8), 36, "aro")
    pecas.cilindro(o, "concreto-claro", TORRE, 12.0, (27, 27.6), 36, "beiral")
    pecas.cilindro(o, "cobertura", TORRE, 6.0, (27.6, 30), 24, "casa")
    pecas.aletas(o, "concreto-claro", (x - 1.2, y - 11.6), (x + 1.2, y - 11.6), (0, 27), 1.2, 0.5, 0.8, "prumada")
    for p0, p1 in zip(TRAJETO, TRAJETO[1:]):
        pecas.barra(o, "azul-fosco", (*p0, 6.3), (*p1, 6.3), 3.6, 0.7, "tabuleiro")
        pecas.barra(o, "azul-fosco", (*p0, 9.5), (*p1, 9.5), 4.2, 0.35, "abrigo")
        pontos = pecas.ao_longo(p0, p1, 3.4)
        d = (p1[0] - p0[0], p1[1] - p0[1])
        n = (d[0] ** 2 + d[1] ** 2) ** 0.5
        lx, ly = -d[1] / n * 1.7, d[0] / n * 1.7
        for s in (-1, 1):
            pecas.barra(o, "azul-fosco", (p0[0] + lx * s, p0[1] + ly * s, 8.0), (p1[0] + lx * s, p1[1] + ly * s, 8.0), 0.12, 0.14, "guarda")
            for px, py in pontos:
                pecas.caixa(o, "azul-fosco", (px + lx * s - 0.09, px + lx * s + 0.09), (py + ly * s - 0.09, py + ly * s + 0.09), (7.0, 9.5), "esteio")
        pecas.pilares(o, "metal-escuro", [p1], (0, 6.3), 0.7)
    pecas.barra(o, "azul-fosco", (45.9, -64, 0.2), (45.9, -45.8, 6.4), 3.0, 0.5, "rampa")


def passarela_norte(o):
    x = -134.4
    pecas.barra(o, "azul-fosco", (x, -65.7, 6.0), (x, 26.2, 6.0), 3.0, 0.6, "tabuleiro")
    for s in (-1.45, 1.45):
        pecas.barra(o, "azul-fosco", (x + s, -65.7, 7.7), (x + s, 26.2, 7.7), 0.14, 0.16, "guarda")
        pecas.aletas(o, "azul-fosco", (x + s, -65.7), (x + s, 26.2), (6.6, 7.7), 2.6, 0.12, 0.12, "montante")
    pecas.pilares(o, "metal-escuro", [(x, v) for v in (-64, -40, -16, 8, 25)], (0, 6.0), 0.8)
    for de, ate in (((x + 0.6, 53.3), (x + 0.6, 26.2)), ((-155.6, -66.2), (x, -66.2))):
        pecas.barra(o, "azul-fosco", (*de, 0.2), (*ate, 6.1), 2.4, 0.45, "rampa")


def terminal(o):
    for lista, largura in ((BAIAS, 3.8), (BAIAS_NORTE, 3.8)):
        for p0, p1 in lista:
            pecas.barra(o, "piso", (*p0, 0), (*p1, 0), largura - 0.8, 0.35, "baia")
            pecas.barra(o, "cobertura", (*p0, 3.9), (*p1, 3.9), largura, 0.22, "abrigo")
            pecas.barra(o, "vermelho", (*p0, 3.65), (*p1, 3.65), 0.3, 0.25, "viga")
            pecas.pilares(o, "metal-escuro", pecas.ao_longo(p0, p1, 9), (0, 3.7), 0.24)


def entorno(o):
    """Só para os renders: chão, vias, rede aérea e árvores."""
    pecas.chao(o, (-600, 600), (-600, 600))
    ferrovia.via(o, [[(-190, y), (200, y)] for y in VIAS])
    with o.contexto():
        for x in (-100, -72, -44, 44, 100, 160):
            for y in (-16, 25):
                pecas.caixa(o, "metal-escuro", (x - 0.15, x + 0.15), (y - 0.15, y + 0.15), (0, 8.6), "mastro")
            pecas.caixa(o, "metal-escuro", (x - 0.12, x + 0.12), (-16, 25), (8.2, 8.5), "portico")
        for i in range(26):
            pecas.arvore(o, (-150 + i * 11, -80 - (i % 3) * 6), 7 + i % 4)


def estacao_maua(o):
    plataformas(o)
    mezanino(o)
    torre_e_passarela(o)
    passarela_norte(o)
    terminal(o)
    entorno(o)
    cx, cy = ESTACAO_CENTRO
    o.ancorar(cx, cy)
    return ((-45 - cx, 100 - cx), (-45 - cy, 85 - cy), (0, 31))


MARCOS = {"paco-municipal-maua": paco_municipal, "estacao-maua": estacao_maua}
