"""Marcos de Diadema. Plantas do OpenStreetMap; alturas estimadas, volumes conforme fotos."""

from kit import pecas

# Paço Municipal: bloco em L de três andares, com a estrutura de concreto aparente, os
# peitoris corridos e a testeira azul do letreiro. +Y no azimute 293,6°.
PACO_CENTRO = (9.88, 1.87)
PACO = [(-14.0, -25.1), (29.6, -24.5), (25.4, -0.7), (11.7, -1.3), (10.0, 32.0), (-14.0, 30.2)]
ANDAR = 3.6


def recuo(contorno, fator):
    """Contorno encolhido em direção ao miolo do bloco."""
    cx, cy = -1.0, -9.0
    return [(x - fator * (1 if x > cx else -1), y - fator * (1 if y > cy else -1)) for x, y in contorno]


def bloco_do_paco(o):
    pecas.prisma(o, "vidro-escuro", recuo(PACO, 1.5), (0, 3 * ANDAR), "miolo")
    for andar in (1, 2, 3):
        z = andar * ANDAR
        pecas.prisma(o, "concreto-claro", PACO, (z - 0.35, z), "laje")
        if andar < 3:
            pecas.faixa(o, "concreto-claro", recuo(PACO, 0.35), (z, z + 1.05), 0.12, "peitoril")
    for p0, p1 in pecas.arestas(PACO):
        pecas.aletas(o, "concreto", p0, p1, (0, 3 * ANDAR), 3.4, 0.32, 1.0, "pilar")
        pecas.aletas(o, "metal-escuro", p0, p1, (3 * ANDAR - 2.4, 3 * ANDAR - 0.35), 1.13, 0.08, 0.1, "caixilho")
    pecas.prisma(o, "piso", recuo(PACO, 0.4), (3 * ANDAR, 3 * ANDAR + 0.25), "cobertura")
    pecas.faixa(o, "azul-fosco", PACO, (3 * ANDAR, 3 * ANDAR + 1.35), 0.42, "testeira")
    pecas.faixa(o, "concreto-claro", PACO, (3 * ANDAR + 1.35, 3 * ANDAR + 1.55), 0.5, "rufo")
    pecas.caixa(o, "concreto", (-9, 1), (-18, -8), (3 * ANDAR + 0.2, 3 * ANDAR + 2.8), "casa-de-maquinas")


def entrada_e_escada(o):
    # Marquise azul da entrada, voltada para a rua.
    pecas.caixa(o, "azul-fosco", (-1.5, 11.5), (-28.8, -24.6), (3.0, 4.1), "marquise")
    pecas.pilares(o, "metal-escuro", [(-0.9, -28.2), (10.9, -28.2)], (0, 3.0), 0.25)
    pecas.caixa(o, "vidro-escuro", (1.5, 8.5), (-25.4, -23.0), (0, 3.0), "porta")
    # Escada externa que sobe pela lateral até o primeiro andar.
    for i in range(16):
        pecas.caixa(o, "piso", (30.6, 33.8), (-3 - (i + 1) * 0.9, -3 - i * 0.9), (0, ANDAR * (16 - i) / 16), "degrau")
    pecas.caixa(o, "concreto", (33.8, 34.3), (-17.6, -2.6), (0, 1.4), "mureta")
    pecas.caixa(o, "concreto-claro", (25.8, 33.8), (-3.0, -0.8), (ANDAR - 0.35, ANDAR), "patamar")


def entorno_do_paco(o):
    """Só para os renders."""
    pecas.chao(o, (-300, 300), (-300, 300))
    with o.contexto():
        pecas.caixa(o, "piso", (-45, 55), (-52, -39), (-0.12, -0.06), "rua")
        for i in range(8):
            pecas.palmeira(o, (-24, -24 + i * 8), 12 + i % 3)
        for i in range(22):
            pecas.arvore(o, (22 + (i % 5) * 9, 12 + (i // 5) * 9), 9 + i % 4)


def paco_municipal(o):
    bloco_do_paco(o)
    entrada_e_escada(o)
    entorno_do_paco(o)
    cx, cy = PACO_CENTRO
    o.ancorar(cx, cy)
    return ((-15 - cx, 35 - cx), (-30 - cy, 6 - cy), (0, 14))


# Terminal Metropolitano Diadema: coberturas com testeira azul, o salão central mais alto com
# fileiras de sheds e o bloco de concreto da entrada. +Y no azimute 352,41°.
TERMINAL_CENTRO = (-3.01, -0.9)
X = (-36.5, 44.2)
ALAS = ((-49.0, -17.0), (16.0, 47.2))
SALAO = (-17.0, 16.0)
BAIAS = (-28.0, -19.0, -6.8, 7.2, 39.0)


def sheds(o, xs, y, z, passo=3.0, largura=4.2):
    x0, x1 = xs
    n = round((x1 - x0) / passo)
    for i in range(n):
        a = x0 + i * (x1 - x0) / n
        pecas.empena(o, "telha", [(a, z), (a + passo * 0.85, z), (a + passo * 0.85, z + 0.95)], (y - largura / 2, y + largura / 2), "shed")


def alas(o):
    for ys in ALAS:
        contorno = pecas.retangulo(X, ys)
        pecas.caixa(o, "cobertura", X, ys, (6.0, 6.4), "cobertura")
        pecas.faixa(o, "azul-fosco", contorno, (4.7, 6.75), 0.28, "testeira")
        for x in (-35.6, -23.5, -13.0, 0.2, 14.0, 28.0, 43.3):
            pecas.pilares(o, "concreto", pecas.ao_longo((x, ys[0] + 0.9), (x, ys[1] - 0.9), 9.8), (0, 6.0), 0.45)
        meio = (ys[0] + ys[1]) / 2
        sheds(o, (X[0] + 8, X[1] - 12), meio, 6.4, 2.6, 3.0)
        pecas.caixa(o, "concreto-claro", (X[0] + 3, X[1] - 3), (meio - 9.5, meio - 5.5), (6.4, 6.62), "telha-clara")


def salao_central(o):
    secao = [(-36.5, 5.2), (44.2, 5.2), (44.2, 6.8), (32.0, 11.2), (-27.0, 11.2), (-36.5, 8.6)]
    pecas.empena(o, "azul-fosco", secao, SALAO, "salao")
    topo = [(-26.8, 11.2), (31.8, 11.2), (31.8, 11.45), (-26.8, 11.45)]
    pecas.empena(o, "concreto-claro", topo, (SALAO[0] + 0.5, SALAO[1] - 0.5), "telhado")
    sheds(o, (-24, 30), 0.0, 11.45, 3.0, 5.0)
    # Empenas envidraçadas sob o salão e a treliça aparente.
    for y in SALAO:
        pecas.caixa(o, "vidro-escuro", (-35.5, 2.0), (y - 0.2, y + 0.2), (2.4, 5.2), "pano")
        pecas.aletas(o, "metal-escuro", (-35.5, y), (2.0, y), (2.4, 5.2), 2.5, 0.14, 0.55, "montante")
        pecas.pilares(o, "concreto", pecas.ao_longo((-35.8, y), (43.5, y), 11.3), (0, 5.2), 0.6)


def entrada(o):
    xs, ys = (-48.9, -36.6), (-17.0, 11.2)
    secao = [(xs[0], 0), (xs[1], 0), (xs[1], 8.2), (xs[0], 4.6)]
    pecas.empena(o, "concreto-claro", secao, ys, "bloco")
    for y in pecas.ao_longo((0, ys[0] + 1.2), (0, ys[1] - 1.2), 3.2):
        pecas.barra(o, "metal-escuro", (xs[0] - 0.1, y[1], 4.65), (xs[1], y[1], 8.25), 0.7, 0.2, "nervura")
    pecas.janelas(o, "vidro-escuro", (xs[0], ys[0] + 5), (xs[0], ys[1] - 5), (2.2, 3.8), 6, 0.8, 0.12)
    pecas.caixa(o, "azul-fosco", (xs[0] - 1.6, xs[0]), (ys[0], ys[1]), (1.9, 2.2), "marquise")


def baias(o):
    for x in BAIAS:
        pecas.caixa(o, "piso", (x - 1.6, x + 1.6), (-32.0, 34.0), (0, 0.35), "plataforma")


def vias_do_terminal(o):
    """Só para os renders: pátio, postes da rede do trólebus e prédios vizinhos genéricos."""
    pecas.chao(o, (-400, 400), (-400, 400))
    with o.contexto():
        pecas.caixa(o, "piso", (-62, 58), (-62, 60), (-0.12, -0.08), "patio")
        for i in range(9):
            for x in (-56, 53):
                pecas.cilindro(o, "metal-escuro", (x, -52 + i * 13), 0.14, (0, 8.5), 6, "poste")
        pecas.caixa(o, "concreto-claro", (56, 68), (-30, 38), (0, 12), "vizinho")
        for i in range(10):
            pecas.arvore(o, (-60 + i * 13, -66), 7 + i % 3)


def terminal_diadema(o):
    alas(o)
    salao_central(o)
    entrada(o)
    baias(o)
    vias_do_terminal(o)
    cx, cy = TERMINAL_CENTRO
    o.ancorar(cx, cy)
    return ((-52 - cx, 46 - cx), (-40 - cy, 30 - cy), (0, 14))


MARCOS = {"paco-municipal-diadema": paco_municipal, "terminal-diadema": terminal_diadema}
