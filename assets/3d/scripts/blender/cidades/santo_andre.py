"""Marcos de Santo André."""

import math

from kit import pecas

# Estação Prefeito Celso Daniel-Santo André.
# Plantas medidas no OpenStreetMap (prototype/data/santo-andre.json) num sistema (u, v) em metros:
# origem no prédio da estação, u ao longo dos trilhos (azimute 143,85°) e v para o lado do
# terminal (azimute 233,85°). Pano de vidro e dobras da cobertura conforme fotos; alturas estimadas.
U0, V0 = -8.33, -32.0  # centro da base do conjunto, que vira a origem do modelo

PISO = 1.1  # altura das plataformas sobre os trilhos
PREDIO_U, PREDIO_V = (-24.2, 24.2), (-8.0, 8.0)
PLATAFORMAS = (((-167.0, 65.0), (-8.7, -2.0)), ((-166.6, 75.2), (-19.3, -12.5)), ((-167.1, 75.2), (-33.0, -27.0)))
# A plataforma junto ao prédio tem a cobertura interrompida por ele.
COBERTURAS = (((-167.0, -24.2), (-8.7, -2.0)), ((24.2, 65.0), (-8.4, -2.0)), PLATAFORMAS[1], PLATAFORMAS[2])
TRILHOS = (-10.2, -20.7, -24.8, -35.0, -38.8)
# Passarela sobre os trilhos, com as rampas: (u, v, altura do tabuleiro).
PASSARELA = (
    (87.8, -62.7, 0.35), (124.5, -71.6, 5.2), (133.4, -73.8, 6.6), (143.3, -34.6, 6.6),
    (148.8, -12.3, 6.6), (131.0, -8.9, 4.4), (106.6, -2.8, 0.35),
)


def x(u):
    return u - U0


def y(v):
    return V0 - v


def xs(u):
    return (x(u[0]), x(u[1]))


def ys(v):
    return (y(v[1]), y(v[0]))


def pregas(o, material, faixa_x, faixa_y, z, passo=1.8, flecha=0.55):
    """Cobertura em dobras triangulares, atravessadas à via: o beiral serrilhado da estação."""
    x0, x1 = faixa_x
    n = max(1, round((x1 - x0) / passo))
    largura = (x1 - x0) / n
    for i in range(n):
        a = x0 + i * largura
        meio, b = a + largura / 2, a + largura
        secao = [(a, z), (meio, z + flecha), (b, z), (b, z + 0.14), (meio, z + flecha + 0.14), (a, z + 0.14)]
        pecas.empena(o, material, secao, faixa_y, "prega")


def plataformas(o):
    for u, v in PLATAFORMAS:
        pecas.caixa(o, "piso", xs(u), ys(v), (0, PISO), "plataforma")
        for borda in (v[0] + 0.25, v[1] - 0.25):
            pecas.caixa(o, "concreto-claro", xs(u), (y(borda) - 0.2, y(borda) + 0.2), (PISO, PISO + 0.04), "borda")


def coberturas(o):
    for u, v in COBERTURAS:
        meio = (v[0] + v[1]) / 2
        pregas(o, "cobertura", xs(u), ys(v), 4.9)
        apoios = pecas.ao_longo((x(u[0]) + 2, y(meio)), (x(u[1]) - 2, y(meio)), 12)
        pecas.pilares(o, "concreto-claro", apoios, (PISO, 4.8), 0.4)
        pecas.caixa(o, "metal-escuro", xs(u), (y(meio) - 0.14, y(meio) + 0.14), (4.6, 4.92), "viga")
        for px, py in apoios:
            pecas.caixa(o, "metal", (px - 0.1, px + 0.1), (py - 2.6, py + 2.6), (4.62, 4.8), "tesoura")


def predio(o):
    u, v = PREDIO_U, PREDIO_V
    frente, fundo = y(v[1]), y(v[0])  # a fachada principal olha para o terminal (-Y)
    esquerda, direita = x(u[0]), x(u[1])
    # Pano de vidro de dois andares, com a malha de montantes e travessas.
    pecas.caixa(o, "vidro", (esquerda + 2.4, direita - 0.4), (frente + 0.3, fundo - 0.3), (0, 7.4), "pano")
    for linha in (frente + 0.3, fundo - 0.3):
        a, b = (esquerda + 2.4, linha), (direita - 0.4, linha)
        pecas.aletas(o, "metal-escuro", a, b, (0, 7.4), 1.5, 0.1, 0.16, "montante")
        for z in (2.7, 4.1, 5.6):
            pecas.barra(o, "metal-escuro", (*a, z), (*b, z), 0.14, 0.12, "travessa")
        pecas.aletas(o, "concreto-claro", a, b, (0, 7.5), 7.4, 0.4, 0.55, "pilar-fachada")
    # Empena branca cega numa ponta.
    pecas.caixa(o, "concreto-claro", (esquerda, esquerda + 2.4), (frente, fundo), (0, 7.5), "empena")
    pecas.caixa(o, "concreto-claro", (direita - 0.4, direita), (frente, fundo), (0, 7.5), "lateral")
    # Faixa turquesa da Linha 10 sob a cobertura.
    pecas.faixa(o, "turquesa", pecas.retangulo((esquerda, direita), (frente, fundo)), (6.75, 7.2), 0.14)
    # Laje com grande beiral e cobertura pregueada, a assinatura do prédio.
    pecas.caixa(o, "concreto", (esquerda - 1, direita + 1), (frente - 1.8, fundo + 1.2), (7.5, 7.85), "beiral")
    pregas(o, "concreto", (esquerda - 1, direita + 1), (frente - 2, fundo + 1.4), 7.85, 1.6, 0.8)
    # Marquise baixa da entrada.
    pecas.caixa(o, "concreto-claro", (x(-13), x(13)), (frente - 3.2, frente), (2.9, 3.15), "marquise")
    pecas.pilares(o, "metal-escuro", pecas.ao_longo((x(-12.4), frente - 2.8), (x(12.4), frente - 2.8), 6.2), (0, 2.9), 0.18)


def passarela(o):
    pecas.passarela(o, "concreto", "metal-escuro", [(x(u), y(v), z) for u, v, z in PASSARELA])
    trecho = [(x(u), y(v), z + 2.6) for u, v, z in PASSARELA[2:5]]
    for p0, p1 in zip(trecho, trecho[1:]):
        pecas.barra(o, "cobertura", p0, p1, 3.4, 0.14, "abrigo")
        for px, py, pz in pecas.ao_longo(p0, p1, 5):
            pecas.caixa(o, "metal", (px - 0.07, px + 0.07), (py - 0.07, py + 0.07), (pz - 2.6, pz), "esteio")


def entorno(o):
    """Só para os renders: chão e via férrea."""
    pecas.chao(o, (-600, 600), (-600, 600))
    with o.contexto():
        for v in TRILHOS:
            pecas.caixa(o, "piso", (x(-180), x(175)), (y(v) - 1.5, y(v) + 1.5), (-0.12, -0.06), "lastro")
            for bitola in (-0.8, 0.8):
                pecas.caixa(o, "metal-escuro", (x(-180), x(175)), (y(v) + bitola - 0.07, y(v) + bitola + 0.07), (-0.06, 0.12), "trilho")
        for i in range(14):
            pecas.arvore(o, (x(-150 + i * 17), y(20 + (i % 3) * 4)), 7 + i % 4)


def estacao_prefeito_celso_daniel(o):
    plataformas(o)
    coberturas(o)
    predio(o)
    passarela(o)
    entorno(o)
    return ((x(-34), x(34)), (y(14), y(-20)), (0, 11))


# Paço Municipal (Centro Cívico de Rino Levi): torre do Executivo, Fórum, Câmara com a
# cobertura pregueada e o bloco do teatro e da biblioteca. Plantas do OpenStreetMap num sistema
# alinhado aos prédios (+Y no azimute 25°); alturas e fachadas conforme fotos e `height` do OSM.
PACO_CENTRO = (15.35, 24.0)
FORUM = ((10.6, 61.0), (-72.9, -22.2))
TORRE = ((-56.4, -27.9), (-16.6, 12.3))
ESCADA = [(-34.9, -16.6), (-34.8, -19.6), (-32.5, -21.9), (-36.0, -25.5), (-39.6, -22.0), (-37.2, -19.6), (-37.2, -16.6)]
CAMARA = ((40.6, 87.1), (3.0, 49.3))
CUPULA = (63.85, 26.1)
BIBLIOTECA = ((-50.1, 10.3), (54.0, 74.0))
TEATRO = (-16.3, 102.4)


def torre_executivo(o):
    contorno = pecas.retangulo(*TORRE)
    # Pilotis duplos e saguão recuado.
    pecas.prisma(o, "vidro-escuro", pecas.retangulo(*TORRE, 4.5), (0, 7.4), "saguao")
    for p0, p1 in pecas.arestas(contorno):
        pecas.aletas(o, "concreto", p0, p1, (0, 8), 4.8, 0.7, 1.1, "piloti")
    pecas.prisma(o, "concreto-claro", pecas.retangulo(*TORRE, -0.3), (7.4, 8.4), "transicao")
    # Corpo: vidro ao fundo, um brise horizontal por andar e lâminas verticais contínuas.
    pecas.prisma(o, "vidro-escuro", pecas.retangulo(*TORRE, 0.7), (8.4, 60), "corpo")
    for andar in range(1, 17):
        z = 8.4 + andar * 3.2
        pecas.faixa(o, "concreto", pecas.retangulo(*TORRE, 0.45), (z - 0.5, z), 0.45, "brise")
        pecas.faixa(o, "metal", pecas.retangulo(*TORRE, 0.1), (z - 1.7, z - 1.55), 0.12, "paleta")
    for p0, p1 in pecas.arestas(contorno):
        pecas.aletas(o, "concreto", p0, p1, (8, 65.5), 2.6, 0.36, 1.0, "lamina")
    pecas.prisma(o, "concreto", pecas.retangulo(*TORRE, 0.4), (60, 60.5), "laje")
    pecas.caixa(o, "concreto-claro", (-50.4, -34.0), (-10.1, 5.7), (60.5, 64.4), "casa-de-maquinas")
    # Caixa de escada envidraçada encostada na face sul.
    pecas.prisma(o, "turquesa", ESCADA, (0, 63), "escada")
    for andar in range(1, 20):
        pecas.faixa(o, "metal", ESCADA, (andar * 3.2, andar * 3.2 + 0.16), 0.12, "caixilho")
    pecas.prisma(o, "concreto", ESCADA, (63, 63.5), "tampa")


def forum(o):
    pecas.prisma(o, "vidro-escuro", pecas.retangulo(*FORUM, 2.4), (0, 3.6), "terreo")
    for p0, p1 in pecas.arestas(pecas.retangulo(*FORUM, 0.6)):
        pecas.aletas(o, "concreto", p0, p1, (0, 3.6), 7.1, 0.6, 0.6, "piloti")
    pecas.prisma(o, "vidro-escuro", pecas.retangulo(*FORUM, 0.9), (3.6, 13), "corpo")
    for z in (3.6, 6.8, 10.0, 12.9):
        pecas.faixa(o, "concreto-claro", pecas.retangulo(*FORUM, 0.7), (z, z + 0.55), 0.2, "laje")
    for p0, p1 in pecas.arestas(pecas.retangulo(*FORUM)):
        pecas.aletas(o, "concreto", p0, p1, (3.2, 15.2), 2.3, 0.42, 1.2, "brise")
    pecas.laje_com_platibanda(o, "piso", "concreto-claro", (11.8, 59.8), (-71.7, -23.4), 13.4, 0.5)
    pecas.caixa(o, "concreto-claro", (24, 40), (-58, -38), (13.6, 15.4), "volume")


def camara(o):
    pecas.prisma(o, "vidro-escuro", pecas.retangulo(*CAMARA, 7), (0, 4.4), "terreo")
    for p0, p1 in pecas.arestas(pecas.retangulo(*CAMARA, 1.4)):
        pecas.aletas(o, "concreto", p0, p1, (0, 4.4), 7.3, 0.55, 0.55, "piloti")
    pecas.prisma(o, "vidro", pecas.retangulo(*CAMARA, 1.0), (4.4, 9.6), "plenario")
    for z in ((4.1, 4.9), (9.4, 10.5)):
        pecas.faixa(o, "concreto", pecas.retangulo(*CAMARA, 0.5), z, 0.5, "viga")
    for p0, p1 in pecas.arestas(pecas.retangulo(*CAMARA, 0.3)):
        pecas.aletas(o, "concreto-claro", p0, p1, (4.3, 10.2), 3.8, 0.3, 0.9, "montante")
    pecas.prisma(o, "piso", pecas.retangulo(*CAMARA, 0.8), (10.0, 10.4), "laje")
    cupula_pregueada(o, CUPULA)


def cupula_pregueada(o, centro, pontas=16):
    """Casca cônica em dobras: base em estrela, com as pontas erguidas, e topo achatado."""
    cx, cy = centro
    n = pontas * 2
    base, topo = [], []
    for i in range(n):
        a = 2 * math.pi * i / n
        fora = i % 2 == 0
        raio, z = (14.8, 12.8) if fora else (12.4, 10.9)
        base.append((cx + raio * math.cos(a), cy + raio * math.sin(a), z))
        topo.append((cx + 4.6 * math.cos(a), cy + 4.6 * math.sin(a), 18.4 if fora else 17.4))
    vertices = base + topo + [(cx, cy, 10.4), (cx, cy, 18.7)]
    faces = []
    for i in range(n):
        j = (i + 1) % n
        faces += [[i, j, n + j], [i, n + j, n + i], [n + i, n + j, 2 * n + 1], [j, i, 2 * n]]
    o.malha("casca", "branco", vertices, faces)
    pecas.cilindro(o, "concreto-claro", centro, 12.2, (10.4, 11.2), 32, "anel")


def biblioteca_e_teatro(o):
    pecas.prisma(o, "vidro-escuro", pecas.retangulo(*BIBLIOTECA, 0.6), (0, 11.4), "corpo")
    for z in (0, 3.6, 7.4, 11.2):
        pecas.faixa(o, "concreto-claro", pecas.retangulo(*BIBLIOTECA, 0.4), (z, z + 0.9), 0.4, "laje")
    for p0, p1 in pecas.arestas(pecas.retangulo(*BIBLIOTECA)):
        pecas.aletas(o, "concreto", p0, p1, (0, 12.4), 3.0, 0.28, 0.7, "brise")
    pecas.prisma(o, "piso", pecas.retangulo(*BIBLIOTECA, 0.5), (11.9, 12.3), "cobertura")
    # Auditório circular do teatro e a ligação.
    pecas.prisma(o, "concreto", [(-20.4, 74), (-7.3, 74), (-9.5, 86), (-20.4, 86)], (0, 7), "foyer")
    pecas.cilindro(o, "concreto-claro", TEATRO, 18.6, (0, 9), 40, "auditorio")
    pecas.cilindro(o, "concreto", TEATRO, 18.9, (8.4, 9.4), 40, "cornija")
    pecas.cilindro(o, "piso", (-15.4, 98.4), 10.2, (9.4, 12), 28, "urdimento")


def marquise(o):
    """Passeio coberto entre a torre e a biblioteca, com o painel de elementos vazados."""
    pecas.caixa(o, "concreto-claro", (-49, -41), (12.3, 54), (3.4, 4.3), "marquise")
    pecas.pilares(o, "concreto", pecas.ao_longo((-42, 16), (-42, 50), 6.8), (0, 3.4), 0.35)
    pecas.aletas(o, "concreto", (-48.4, 13), (-48.4, 53), (0, 3.4), 0.9, 0.18, 0.3, "vazado")
    for z in (0.2, 1.2, 2.3):
        pecas.barra(o, "concreto", (-48.4, 13, z), (-48.4, 53, z), 0.3, 0.16, "vazado")


def praca(o):
    """Só para os renders: calçadão de Burle Marx, espelho d'água, mastros e palmeiras."""
    pecas.chao(o, (-400, 400), (-400, 400))
    with o.contexto():
        for i in range(11):
            base = -100 + i * 13
            curva = ((66, 0), (96, 4), (122, -3), (150, 2))
            faixa = [(a, base + b) for a, b in curva] + [(a, base + b + 4.5) for a, b in reversed(curva)]
            pecas.prisma(o, "metal", faixa, (-0.12, -0.06), "mosaico")
        pecas.caixa(o, "agua", (-18, 32), (-8, 24), (-0.12, -0.04), "espelho")
        for i in range(22):
            pecas.cilindro(o, "metal", (156, -76 + i * 4), 0.12, (0, 12), 6, "mastro")
        for i in range(6):
            pecas.palmeira(o, (-14 + i * 5.5, -14 - (i % 2) * 4), 13 + i % 3)
        for i in range(16):
            pecas.arvore(o, (-80 + i * 11, 135 + (i % 3) * 5), 8 + i % 4)


def paco_municipal(o):
    torre_executivo(o)
    forum(o)
    camara(o)
    biblioteca_e_teatro(o)
    marquise(o)
    praca(o)
    cx, cy = PACO_CENTRO
    o.ancorar(cx, cy)
    return ((-58 - cx, 88 - cx), (-30 - cy, 52 - cy), (0, 66))


MARCOS = {
    "estacao-prefeito-celso-daniel": estacao_prefeito_celso_daniel,
    "paco-municipal-santo-andre": paco_municipal,
}
