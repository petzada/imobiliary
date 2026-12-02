"""Marcos de Ribeirão Pires. Plantas do OpenStreetMap; alturas estimadas, formas conforme fotos."""

import math

from kit import ferrovia, pecas

# Estação Ribeirão Pires: o prédio de tijolo da São Paulo Railway com o toldo de ferro, a
# Passarela Inglesa em treliça, a cabine de manobras e o armazém. +Y no azimute 137,5°
# (ao longo dos trilhos).
ESTACAO_CENTRO = (-3.88, -66.15)
PREDIO = ((-20.8, -12.8), (-87.0, -37.0))
ARMAZEM = ((-24.9, -12.2), (-177.8, -157.5))
APOIO = ((-42.9, -29.8), (-133.7, -104.3))
BAR = ((-22.0, -16.0), (-126.1, -120.3))
CABINE = ((1.7, 5.9), (-130.4, -123.1))
CAIXA_DAGUA = (32.5, -18.3)


def casa_inglesa(o, xs, ys, altura, vaos, flecha=2.2):
    """Volume de tijolo com cunhais claros, esquadrias verdes e duas águas no maior eixo."""
    (x0, x1), (y0, y1) = xs, ys
    pecas.caixa(o, "vermelho", xs, ys, (0, altura), "alvenaria")
    pecas.faixa(o, "concreto-claro", pecas.retangulo(xs, ys), (0.9, 1.2), 0.12, "soco")
    pecas.faixa(o, "turquesa", pecas.retangulo(xs, ys), (altura - 0.45, altura), 0.14, "frechal")
    for p0, p1 in pecas.arestas(pecas.retangulo(xs, ys)):
        comprimento = math.dist(p0, p1)
        n = max(1, round(comprimento / vaos))
        pecas.janelas(o, "turquesa", p0, p1, (1.2, altura - 0.8), n, 0.46, 0.09, "caixilho")
        pecas.janelas(o, "vidro-escuro", p0, p1, (1.4, altura - 1.0), n, 0.32, 0.13)
    if x1 - x0 > y1 - y0:
        pecas.telhado_duas_aguas(o, "telha-escura", (x0 - 0.5, x1 + 0.5), (y0 - 0.6, y1 + 0.6), altura, flecha)
    else:
        pecas.telhado_ao_longo(o, "telha-escura", ((x0 + x1) / 2, y0 - 0.5), ((x0 + x1) / 2, y1 + 0.5), x1 - x0 + 1.2, altura, flecha)


def predio_da_estacao(o):
    xs, ys = PREDIO
    casa_inglesa(o, xs, ys, 5.0, 3.3, 2.4)
    for y in (ys[0] + 6, (ys[0] + ys[1]) / 2, ys[1] - 6):
        pecas.caixa(o, "vermelho", (-17.4, -16.2), (y - 0.5, y + 0.5), (5.8, 8.6), "chamine")
        pecas.caixa(o, "concreto-claro", (-17.55, -16.05), (y - 0.65, y + 0.65), (8.6, 8.85), "capelo")
    # Toldo sobre a plataforma e a entrada coberta, com escadaria, do lado da cidade.
    ferrovia.toldo(o, (-9.0, ys[0] - 5), (-9.0, ys[1] + 9), (3.4, 3.4), 4.35, 4.6, 1.1)
    ferrovia.toldo(o, (-23.4, -74), (-23.4, -50), (1.8, 2.5), 4.35, 4.0, 1.1)
    pecas.caixa(o, "piso", (-23.4, -20.8), (-74, -50), (0, 1.1), "patamar")
    for i in range(4):
        pecas.caixa(o, "piso", (-25.8 + i * 0.6, -25.2 + i * 0.6), (-72, -52), (0, 0.22 * (i + 1)), "degrau")


def plataformas(o):
    for xs, ys in (((-12.8, -5.6), (-123.0, 40.0)), ((4.0, 10.8), (-123.0, 46.0))):
        pecas.caixa(o, "piso", xs, ys, (0, 1.1), "plataforma")
        for borda in xs:
            pecas.caixa(o, "concreto-claro", (borda - 0.15, borda + 0.15), ys, (0.95, 1.14), "borda")
    ferrovia.toldo(o, (7.6, -76), (7.6, -30), (2.9, 2.9), 4.35, 4.6, 1.1)
    for y in range(-5, 40, 11):
        pecas.caixa(o, "madeira", (8.6, 9.4), (y, y + 2.4), (1.45, 1.6), "banco")
        pecas.caixa(o, "madeira", (9.25, 9.4), (y, y + 2.4), (1.6, 2.1), "encosto")


def passarela(o):
    escadas = []
    for x, pe_x in ((-14.7, -14.7), (6.8, 6.8)):
        for y_pe in (-117.9, -98.3):
            escadas.append(((x, -108.2), (pe_x, y_pe - 2 if y_pe < -108 else y_pe + 2)))
    ferrovia.passarela_inglesa(o, (-14.7, -108.2), (6.8, -108.2), 5.9, 2.6, escadas)


def cabine_armazem_e_vizinhos(o):
    xs, ys = CABINE
    pecas.caixa(o, "vermelho", xs, ys, (0, 3.4), "base")
    pecas.caixa(o, "turquesa", (xs[0] - 0.3, xs[1] + 0.3), (ys[0] - 0.3, ys[1] + 0.3), (3.4, 3.75), "sacada")
    pecas.caixa(o, "vidro-escuro", xs, ys, (3.75, 5.9), "vidraca")
    for p0, p1 in pecas.arestas(pecas.retangulo(xs, ys)):
        pecas.aletas(o, "concreto-claro", p0, p1, (3.75, 5.9), 1.1, 0.14, 0.14, "montante")
    pecas.telhado_em_ponta(o, "telha-escura", pecas.retangulo(xs, ys, -0.7), 5.9, 2.1)
    casa_inglesa(o, *ARMAZEM, 5.6, 4.6, 3.0)
    casa_inglesa(o, *APOIO, 4.2, 3.6, 2.6)
    casa_inglesa(o, *BAR, 3.2, 2.6, 1.4)
    # Caixa-d'água sobre pernas de ferro.
    x, y = CAIXA_DAGUA
    pecas.pilares(o, "ferro", [(x + dx, y + dy) for dx in (-1.8, 1.8) for dy in (-1.8, 1.8)], (0, 7.2), 0.3)
    for z in (2.6, 5.0):
        pecas.faixa(o, "ferro", pecas.retangulo((x - 1.8, x + 1.8), (y - 1.8, y + 1.8)), (z, z + 0.14), 0.08, "travamento")
    pecas.cilindro(o, "ferro", CAIXA_DAGUA, 3.1, (7.2, 10.6), 18, "reservatorio")
    pecas.piramide(o, "telha-escura", CAIXA_DAGUA, 3.3, (10.6, 11.9), 18, "tampa")


def entorno(o):
    """Só para os renders: chão, vias e árvores."""
    pecas.chao(o, (-500, 500), (-500, 500))
    ferrovia.via(o, [[(-3.8, -200), (-3.6, 65), (-1.9, 175)], [(1.0, -200), (0.9, -90), (2.8, 131), (2.7, 175)]])
    with o.contexto():
        for i in range(24):
            pecas.arvore(o, (22 + (i % 3) * 7, -170 + i * 13), 7 + i % 4)
            if i % 2:
                pecas.arvore(o, (-36 - (i % 3) * 6, -60 + i * 9), 8 + i % 3)


def estacao_ribeirao_pires(o):
    plataformas(o)
    predio_da_estacao(o)
    passarela(o)
    cabine_armazem_e_vizinhos(o)
    entorno(o)
    cx, cy = ESTACAO_CENTRO
    o.ancorar(cx, cy)
    return ((-28 - cx, 12 - cx), (-135 - cy, -45 - cy), (0, 11))


# Complexo Ayrton Senna: a tenda de lona azul e branca, o Teatro Euclides Menato, as
# secretarias de tijolo, o ginásio e o capacete gigante. +Y no azimute 14,2°.
SENNA_CENTRO = (7.3, 2.7)
TENDA = ((-5.1, 39.3), (16.5, 8.7), (58.8, 41.8), (41.1, 71.6))
TEATRO = ((40.6, 62.0), (-5.5, 26.5))
EDUCACAO = [(2.7, 2.7), (-0.1, 3.0), (0.3, 8.2), (28.2, 7.3), (27.7, -7.6), (22.4, -7.6), (21.8, -13.0), (8.4, -12.6), (8.6, -7.8), (1.8, -7.5)]
ESPORTES = [(-62.8, -90.5), (-55.9, -61.9), (-77.6, -56.8), (-84.5, -85.4)]
GINASIO = ((71.4, 99.0), (73.3, 95.8))
CAPACETE = (33.0, -22.0)


def mistura(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(len(a)))


def lona(o, material, a, b, apice):
    """Um gomo de lona: do beiral a-b ao mastro, com a barriga côncava das tendas de circo."""
    meio_a = (*mistura(a[:2], apice[:2], 0.55), a[2] + (apice[2] - a[2]) * 0.33)
    meio_b = (*mistura(b[:2], apice[:2], 0.55), b[2] + (apice[2] - b[2]) * 0.33)
    topo = [a, b, meio_b, apice, meio_a]
    fundo = [(x, y, z - 0.18) for x, y, z in topo]
    n = len(topo)
    faces = [[0, 1, 2, 4], [4, 2, 3], [n + 4, n + 2, n + 1, n], [n + 3, n + 2, n + 4]]
    faces += [[i, n + i, n + (i + 1) % n, (i + 1) % n] for i in range(n)]
    o.malha("gomo", material, topo + fundo, faces)


def tenda(o, colunas=5, linhas=2, beiral=5.0, pico=12.5):
    c0, c1, c2, c3 = TENDA

    def ponto(u, v):
        return mistura(mistura(c0, c3, u), mistura(c1, c2, u), v)

    for i in range(colunas):
        for j in range(linhas):
            u0, u1, v0, v1 = i / colunas, (i + 1) / colunas, j / linhas, (j + 1) / linhas
            cantos = [(*ponto(u, v), beiral) for u, v in ((u0, v0), (u1, v0), (u1, v1), (u0, v1))]
            apice = (*ponto((u0 + u1) / 2, (v0 + v1) / 2), pico)
            for k in range(4):
                lona(o, "azul-fosco" if k % 2 == (i + j) % 2 else "branco", cantos[k], cantos[(k + 1) % 4], apice)
            pecas.piramide(o, "telha-escura", apice[:2], 0.75, (pico - 0.45, pico + 1.5), 8, "ponteira")
            pecas.cilindro(o, "metal", apice[:2], 0.12, (pico + 1.2, pico + 2.4), 6, "agulha")
    for i in range(colunas + 1):
        for j in range(linhas + 1):
            pecas.cilindro(o, "metal", ponto(i / colunas, j / linhas), 0.2, (0, beiral), 8, "mastro")
    pecas.prisma(o, "azul-fosco", [c0, c1, c2, c3], (0, 0.12), "piso-da-tenda")


def teatro(o):
    xs, ys = TEATRO
    pecas.caixa(o, "tijolo", xs, ys, (0, 8), "teatro")
    meio = (xs[0] + xs[1]) / 2
    pecas.telhado_ao_longo(o, "telha-escura", (meio, ys[0] - 0.8), (meio, ys[1] + 0.8), xs[1] - xs[0] + 1.8, 8, 3.8)
    pecas.faixa(o, "branco", pecas.retangulo(xs, ys), (7.6, 8.0), 0.15, "beiral")
    pecas.caixa(o, "vidro-escuro", (meio - 3.5, meio + 3.5), (ys[0] - 0.2, ys[0]), (0, 3.4), "portas")
    pecas.caixa(o, "branco", (meio - 5.5, meio + 5.5), (ys[0] - 2.4, ys[0]), (3.6, 4.0), "marquise")
    pecas.pilares(o, "metal", [(meio - 5, ys[0] - 2.1), (meio + 5, ys[0] - 2.1)], (0, 3.6), 0.2)
    pecas.janelas(o, "vidro-escuro", (xs[1], ys[0] + 3), (xs[1], ys[1] - 3), (3.0, 4.6), 6, 0.4)


def secretaria_de_educacao(o):
    pecas.prisma(o, "tijolo", EDUCACAO, (0, 6.8), "sobrado")
    pecas.faixa(o, "branco", EDUCACAO, (3.15, 3.5), 0.12, "cinta")
    pecas.faixa(o, "branco", EDUCACAO, (6.5, 6.8), 0.15, "beiral")
    # Torre de vidro da entrada e toldo azul.
    pecas.caixa(o, "vidro-escuro", (9.2, 21.2), (-13.2, -12.4), (0.2, 6.4), "vitrine")
    pecas.aletas(o, "branco", (9.2, -13.25), (21.2, -13.25), (0.2, 6.5), 2.4, 0.22, 0.2, "montante")
    pecas.barra(o, "branco", (9.2, -13.25, 3.2), (21.2, -13.25, 3.2), 0.24, 0.3, "travessa")
    pecas.caixa(o, "azul-fosco", (8.2, 22.2), (-15.4, -13.0), (2.7, 3.05), "toldo")
    for p0, p1 in (((1.8, -7.5), (8.6, -7.8)), ((22.4, -7.6), (27.7, -7.6)), ((27.7, -7.6), (28.2, 7.3))):
        for z in ((1.0, 2.5), (4.2, 5.7)):
            pecas.janelas(o, "vidro-escuro", p0, p1, z, 3, 0.55, 0.12)
    pecas.telhado_duas_aguas(o, "telha-escura", (-0.6, 28.8), (-8.4, 8.6), 6.8, 3.0)
    pecas.telhado_ao_longo(o, "telha-escura", (15.2, -13.8), (15.2, 0), 15.0, 6.8, 2.6)


def secretaria_de_esportes_e_ginasio(o):
    pecas.prisma(o, "tijolo", ESPORTES, (0, 5.2), "esportes")
    pecas.faixa(o, "branco", ESPORTES, (4.8, 5.2), 0.2, "beiral")
    pecas.telhado_em_ponta(o, "telha-escura", ESPORTES, 5.2, 4.0)
    for p0, p1 in pecas.arestas(ESPORTES):
        pecas.janelas(o, "vidro-escuro", p0, p1, (1.2, 3.4), 6, 0.45, 0.12)
    xs, ys = GINASIO
    pecas.caixa(o, "tijolo", xs, ys, (0, 7), "ginasio")
    pecas.telhado_arqueado(o, "metal", (xs[0] - 0.4, xs[1] + 0.4), (ys[0] - 0.4, ys[1] + 0.4), 7, 3.6, 0.25)
    for lado in xs:
        arco = [(ys[0] + (ys[1] - ys[0]) * i / 10, 7 + 3.6 * math.sin(math.pi * i / 10)) for i in range(11)]
        pecas.perfil(o, "tijolo", arco, (lado - 0.2, lado + 0.2), "timpano")


def bola(o, material, centro, raio, z, fatia, lados=24, aneis=4):
    """Faixa horizontal de uma esfera achatada: `fatia` são as latitudes (radianos)."""
    x, y = centro
    vertices = []
    for a in range(aneis + 1):
        t = fatia[0] + (fatia[1] - fatia[0]) * a / aneis
        r, h = raio * math.cos(t), z + raio * 0.95 * math.sin(t)
        vertices += [(x + r * math.cos(2 * math.pi * i / lados), y + r * 1.15 * math.sin(2 * math.pi * i / lados), h) for i in range(lados)]
    faces = [list(range(lados))[::-1], [aneis * lados + i for i in range(lados)]]
    faces += [[a * lados + i, a * lados + (i + 1) % lados, (a + 1) * lados + (i + 1) % lados, (a + 1) * lados + i] for a in range(aneis) for i in range(lados)]
    o.malha("casco", material, vertices, faces, suave=False)


def capacete(o):
    """O capacete amarelo de Ayrton Senna, com as faixas verde e azul, sobre o pedestal."""
    x, y = CAPACETE
    pecas.caixa(o, "metal", (x - 2.4, x + 2.4), (y - 2.6, y + 2.6), (0, 1.3), "pedestal")
    z = 3.2
    bola(o, "amarelo", CAPACETE, 2.3, z, (-0.95, -0.35))
    bola(o, "azul-fosco", CAPACETE, 2.31, z, (-0.35, -0.12), aneis=1)
    bola(o, "amarelo", CAPACETE, 2.3, z, (-0.12, 0.42))
    bola(o, "evergreen", CAPACETE, 2.31, z, (0.42, 0.66), aneis=1)
    bola(o, "amarelo", CAPACETE, 2.3, z, (0.66, 1.52), aneis=6)
    pecas.empena(o, "vidro-escuro", [(x - 1.65, z + 0.05), (x + 1.65, z + 0.05), (x + 1.45, z + 0.85), (x - 1.45, z + 0.85)], (y - 2.72, y - 2.2), "viseira")


def patio(o):
    """Só para os renders: estacionamento, rua e arvoredo."""
    pecas.chao(o, (-400, 400), (-400, 400))
    with o.contexto():
        pecas.prisma(o, "piso", [(-60, -45), (70, -40), (75, 30), (30, 5), (-5, 30), (-45, 5)], (-0.12, -0.08), "patio")
        pecas.caixa(o, "concreto", (-120, 130), (-60, -48), (-0.08, -0.04), "avenida")
        for i in range(22):
            pecas.arvore(o, (-100 + i * 10, -68 - (i % 3) * 4), 7 + i % 3)
            if i % 2:
                pecas.arvore(o, (-70 + i * 4, 50 + (i % 3) * 9), 7 + i % 4)


def complexo_ayrton_senna(o):
    tenda(o)
    teatro(o)
    secretaria_de_educacao(o)
    secretaria_de_esportes_e_ginasio(o)
    capacete(o)
    patio(o)
    cx, cy = SENNA_CENTRO
    o.ancorar(cx, cy)
    return ((-6 - cx, 64 - cx), (-27 - cy, 55 - cy), (0, 14))


MARCOS = {"estacao-ribeirao-pires": estacao_ribeirao_pires, "complexo-ayrton-senna": complexo_ayrton_senna}
