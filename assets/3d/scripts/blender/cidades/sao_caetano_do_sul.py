"""Marcos de São Caetano do Sul. Plantas do OpenStreetMap; alturas estimadas."""

from kit import pecas

# Estação São Caetano do Sul-Prefeito Walter Braido: plataformas, a passarela metálica nova, a
# antiga, o prédio de apoio e o terminal rodoviário ao lado. +X ao longo dos trilhos
# (+Y no azimute 20,6°).
ESTACAO_CENTRO = (23.0, -19.0)
PISO = 1.1
PLATAFORMAS = (
    [(-107.8, 4.2), (130.0, 3.8), (130.0, 8.4), (-107.9, 8.4)],
    [(-105.0, -8.0), (-104.9, -3.2), (153.6, -4.3), (153.4, -9.6), (-86.0, -8.9)],
    [(-107.9, -11.5), (-77.0, -13.3), (153.0, -13.3), (153.2, -16.5), (90.5, -16.2), (90.6, -19.8), (16.9, -21.2),
     (17.5, -31.8), (-30.7, -32.3), (-31.4, -18.8), (-77.0, -17.2), (-108.3, -14.8)],
)
COBERTURAS = (((-72, 48), (3.4, 9.0)), ((-72, 48), (-10.0, -3.0)), ((-76, 88), (-17.6, -12.8)))
VIAS = (11.4, 0.2, -1.8, -11.0, 18.0)
TERMINAL = ((-58.0, 43.0), (-68.4, -38.2))
PASSARELA_NOVA = -9.4
PASSARELA_ANTIGA = 58.5


def plataformas(o):
    for contorno in PLATAFORMAS:
        pecas.prisma(o, "piso", contorno, (0, PISO), "plataforma")
    for x, y in COBERTURAS:
        meio = (y[0] + y[1]) / 2
        pecas.telhado_arqueado(o, "cobertura", x, (y[0] - 0.3, y[1] + 0.3), 4.7, 0.6, 0.16, 8)
        pecas.pilares(o, "metal", pecas.ao_longo((x[0] + 1, meio), (x[1] - 1, meio), 8), (PISO, 5.2), 0.3)
        for lado in (y[0] - 0.3, y[1] + 0.3):
            pecas.caixa(o, "vermelho", x, (lado - 0.08, lado + 0.08), (4.45, 4.75), "testeira")


def escada(o, de, ate, y, z0, z1, largura=2.2):
    """Lance reto ao longo de X com os dois corrimãos."""
    pecas.barra(o, "concreto-claro", (de, y, z0), (ate, y, z1 - 0.3), largura, 0.3, "lance")
    for lado in (-largura / 2, largura / 2):
        pecas.barra(o, "metal", (de, y + lado, z0 + 1.0), (ate, y + lado, z1 + 0.7), 0.1, 0.12, "corrimao")
        for x, _, z in pecas.ao_longo((de, y, z0), (ate, y, z1 - 0.3), 2.4):
            pecas.caixa(o, "metal", (x - 0.05, x + 0.05), (y + lado - 0.05, y + lado + 0.05), (z, z + 1.1), "montante")


def passarela_nova(o):
    """Estrutura metálica aparente com mezanino envidraçado sobre as vias."""
    x = PASSARELA_NOVA
    faixa_x, faixa_y = (x - 3.6, x + 3.6), (-25.0, 23.0)
    pecas.caixa(o, "concreto-claro", faixa_x, faixa_y, (6.2, 6.7), "tabuleiro")
    pecas.caixa(o, "vidro", (x - 3.2, x + 3.2), (faixa_y[0] + 0.4, faixa_y[1] - 0.4), (6.7, 9.5), "mezanino")
    for borda in faixa_x:
        pecas.aletas(o, "metal", (borda, faixa_y[0]), (borda, faixa_y[1]), (6.7, 9.6), 2.4, 0.18, 0.2, "montante")
    pecas.caixa(o, "cobertura", (x - 4.4, x + 4.4), (faixa_y[0] - 0.8, faixa_y[1] + 0.8), (9.6, 10.0), "teto")
    # Pórticos e torres dos elevadores nas plataformas.
    for y in (-23.0, -15.0, -6.4, 6.2, 14.0, 21.0):
        for borda in faixa_x:
            pecas.caixa(o, "metal", (borda - 0.22, borda + 0.22), (y - 0.22, y + 0.22), (0, 12.2), "coluna")
        for z in (6.0, 10.0, 12.0):
            pecas.barra(o, "metal", (faixa_x[0], y, z), (faixa_x[1], y, z), 0.3, 0.3, "viga")
    for borda in faixa_x:
        for z in (10.0, 12.0):
            pecas.barra(o, "metal", (borda, -23, z), (borda, 21, z), 0.3, 0.3, "longarina")
    for y in (-15.0, 14.0):
        pecas.caixa(o, "vidro", (x - 1.5, x + 1.5), (y - 1.5, y + 1.5), (PISO, 11.6), "elevador")
        pecas.caixa(o, "metal-escuro", (x - 1.7, x + 1.7), (y - 1.7, y + 1.7), (11.6, 12.1), "casa")
    for y in (-22.8, -6.4, 6.2, 20.0):
        escada(o, x + 12.5, x + 3.6, y, PISO, 6.7)
        escada(o, x - 12.5, x - 3.6, y, PISO, 6.7)


def passarela_antiga(o):
    x = PASSARELA_ANTIGA
    pecas.caixa(o, "concreto-claro", (x - 1.6, x + 1.6), (-18.2, 16.6), (5.6, 6.0), "tabuleiro")
    pecas.caixa(o, "cobertura", (x - 1.9, x + 1.9), (-18.4, 16.8), (8.5, 8.7), "abrigo")
    for borda in (x - 1.55, x + 1.55):
        pecas.aletas(o, "metal-escuro", (borda, -18), (borda, 16.4), (6.0, 8.5), 2.2, 0.12, 0.12, "esteio")
        pecas.barra(o, "metal-escuro", (borda, -18, 7.0), (borda, 16.4, 7.0), 0.1, 0.1, "guarda")
    for y in (-16.8, -6.5, 6.6, 15.3):
        pecas.pilares(o, "concreto-claro", [(x, y)], (0, 5.6), 0.7)
        escada(o, x - 9, x - 1.6, y, PISO, 6.0, 1.8)


def predio_de_apoio(o):
    x, y = (-24.2, 6.0), (14.8, 30.2)
    pecas.caixa(o, "concreto-claro", x, y, (0, 7.4), "predio")
    for p0, p1 in pecas.arestas(pecas.retangulo(x, y)):
        for z in ((1.0, 2.9), (4.6, 6.2)):
            pecas.barra(o, "vidro", (*p0, z[0]), (*p1, z[0]), 0.14, z[1] - z[0], "fita")
    pecas.faixa(o, "vermelho", pecas.retangulo(x, y), (3.4, 3.9), 0.18, "faixa")
    pecas.laje_com_platibanda(o, "piso", "concreto-claro", x, y, 7.4, 0.7)


def terminal(o):
    """Terminal Nicolau Delic: três coberturas em arco sobre pilares."""
    x, (y0, y1) = TERMINAL
    vao = (y1 - y0) / 3
    for i in range(3):
        ys = (y0 + i * vao, y0 + (i + 1) * vao)
        pecas.telhado_arqueado(o, "cobertura", x, ys, 5.2, 2.0, 0.2, 10)
        pecas.pilares(o, "metal", pecas.ao_longo((x[0] + 1, ys[0] + 0.2), (x[1] - 1, ys[0] + 0.2), 11), (0, 5.3), 0.35)
        pecas.caixa(o, "piso", (x[0] + 6, x[1] - 6), (ys[0] + 4.2, ys[0] + 6.4), (0, 0.35), "baia")
    pecas.pilares(o, "metal", pecas.ao_longo((x[0] + 1, y1 - 0.2), (x[1] - 1, y1 - 0.2), 11), (0, 5.3), 0.35)
    for lado in (y0, y1):
        pecas.caixa(o, "vermelho", x, (lado - 0.1, lado + 0.1), (4.7, 5.2), "testeira")


def via_ferrea(o):
    """Só para os renders: chão, trilhos, pórticos vermelhos da rede aérea e árvores."""
    pecas.chao(o, (-600, 600), (-600, 600))
    with o.contexto():
        for y in VIAS:
            pecas.caixa(o, "piso", (-190, 220), (y - 1.4, y + 1.4), (-0.12, -0.06), "lastro")
            for bitola in (-0.8, 0.8):
                pecas.caixa(o, "metal-escuro", (-190, 220), (y + bitola - 0.07, y + bitola + 0.07), (-0.06, 0.12), "trilho")
        for x in (-150, -118, -88, 84, 116, 148, 180):
            for y in (-20.5, 20.5):
                pecas.caixa(o, "vermelho", (x - 0.18, x + 0.18), (y - 0.18, y + 0.18), (0, 9), "mastro")
            pecas.caixa(o, "vermelho", (x - 0.14, x + 0.14), (-20.5, 20.5), (8.2, 8.55), "portico")
        for i in range(24):
            pecas.arvore(o, (-140 + i * 12, 40 + (i % 3) * 5), 8 + i % 4)


def estacao_sao_caetano(o):
    plataformas(o)
    passarela_nova(o)
    passarela_antiga(o)
    predio_de_apoio(o)
    terminal(o)
    via_ferrea(o)
    cx, cy = ESTACAO_CENTRO
    o.ancorar(cx, cy)
    return ((-40 - cx, 66 - cx), (-45 - cy, 32 - cy), (0, 13))


# Espaço Verde Chico Mendes: pavilhão sextavado, galeria coberta em L, portal de entrada,
# quiosques, mastros e a borda dos lagos. +Y no azimute 340°.
PARQUE_CENTRO = (79.2, 20.3)
PAVILHAO = [(101.4, 13.5), (88.8, 6.1), (76.7, 14.2), (77.3, 27.7), (89.2, 34.5), (102.0, 26.5)]
GALERIA = (((101.8, 20.8), (148.6, 19.4)), ((144.0, 23.0), (141.8, -87.4)))
ANEXO = [(147.0, -30.5), (158.4, -36.4), (159.2, -17.9), (147.4, -17.4)]
QUIOSQUE_CENTRAL = [(113.9, -30.5), (112.7, -23.4), (119.3, -18.9), (125.2, -23.8), (124.8, -32.8), (125.2, -38.1), (118.5, -43.6), (112.5, -37.7)]
QUIOSQUES = ((22.4, 111.9), (44.8, 57.2), (81.3, 38.0))
PORTAL = [(26.9, 152.1), (16.7, 146.9), (26.2, 128.4), (36.4, 133.6)]
LAGO_SUL = [(16.8, -88.9), (6.2, -88.6), (0.6, -93.6), (-1.2, -102.2), (1.8, -111.6), (9.5, -111.7), (32.6, -108.7),
            (60.4, -107.4), (92.2, -105.5), (129.0, -101.1), (129.4, -91.7), (128.2, -90.2), (48.3, -87.0), (28.3, -85.9)]
LAGO_NORTE = [(59.2, 66.9), (68.3, 65.0), (75.8, 69.9), (92.6, 66.1), (96.2, 72.2), (96.7, 80.5), (89.0, 85.5),
              (82.2, 85.9), (56.2, 100.3), (49.2, 99.8), (43.3, 90.3), (44.3, 86.1)]
CANTEIROS = (
    [(7.5, 15.8), (22.5, 6.9), (16.3, -7.7), (13.0, -26.5), (14.8, -44.8), (19.4, -59.8), (3.2, -67.7), (7.2, 15.2)],
    [(25.8, 4.7), (56.4, -12.9), (51.8, -27.0), (54.7, -43.4), (22.3, -58.6), (16.1, -28.2), (18.6, -11.0)],
    [(27.2, 7.6), (32.5, 16.4), (70.9, 15.1), (85.4, 5.8), (68.5, -0.1), (58.2, -10.1)],
    [(103.8, 14.1), (117.3, 12.7), (97.5, -14.1), (91.3, -11.5), (92.3, 5.4)],
)


def coberto(o, contorno, altura, flecha, secao=0.45):
    """Cobertura cerâmica em ponta sobre esteios de madeira."""
    pecas.prisma(o, "piso", contorno, (0, 0.35), "piso")
    pecas.pilares(o, "madeira", contorno, (0, altura), secao)
    pecas.faixa(o, "madeira", contorno, (altura - 0.4, altura), 0.2, "frechal")
    cx = sum(p[0] for p in contorno) / len(contorno)
    cy = sum(p[1] for p in contorno) / len(contorno)
    beiral = [(cx + (x - cx) * 1.14, cy + (y - cy) * 1.14) for x, y in contorno]
    pecas.telhado_em_ponta(o, "telha", beiral, altura, flecha)
    return cx, cy


def pavilhao_e_galeria(o):
    cx, cy = coberto(o, PAVILHAO, 4.6, 5.2, 0.6)
    pecas.cilindro(o, "madeira", (cx, cy), 2.4, (7.6, 9.8), 6, "lanternim")
    pecas.telhado_em_ponta(o, "telha", [(cx + 3.4, cy), (cx + 1.7, cy + 2.9), (cx - 1.7, cy + 2.9), (cx - 3.4, cy), (cx - 1.7, cy - 2.9), (cx + 1.7, cy - 2.9)], 9.8, 2.2)
    for p0, p1 in GALERIA:
        pecas.telhado_ao_longo(o, "telha", p0, p1, 7.6, 3.6, 1.8)
        dx, dy = p1[0] - p0[0], p1[1] - p0[1]
        n = (dx * dx + dy * dy) ** 0.5
        lx, ly = -dy / n * 2.8, dx / n * 2.8
        for s in (-1, 1):
            a, b = (p0[0] + lx * s, p0[1] + ly * s), (p1[0] + lx * s, p1[1] + ly * s)
            pecas.pilares(o, "madeira", pecas.ao_longo(a, b, 4.6), (0, 3.7), 0.28)
            pecas.barra(o, "madeira", (*a, 3.35), (*b, 3.35), 0.26, 0.3, "frechal")
        pecas.barra(o, "piso", (*p0, 0), (*p1, 0), 6.4, 0.25, "passeio")
    coberto(o, ANEXO, 3.8, 3.0)
    coberto(o, QUIOSQUE_CENTRAL, 3.4, 3.2, 0.35)
    for x, y in QUIOSQUES:
        coberto(o, [(x + 3.1, y), (x + 1.55, y + 2.7), (x - 1.55, y + 2.7), (x - 3.1, y), (x - 1.55, y - 2.7), (x + 1.55, y - 2.7)], 2.8, 2.2, 0.22)


def portal(o):
    """Entrada principal: laje larga sobre paredes de tijolo, guarita e gradil."""
    (a, b, c, d) = PORTAL
    for p0, p1 in ((a, b), (c, d)):
        pecas.barra(o, "tijolo", (*p0, 0), (*p1, 0), 1.4, 5.0, "parede")
    pecas.prisma(o, "concreto-claro", PORTAL, (5.0, 5.7), "laje")
    pecas.faixa(o, "madeira", PORTAL, (5.7, 6.3), 0.35, "testeira")
    pecas.telhado_em_ponta(o, "telha", PORTAL, 6.3, 2.2)
    pecas.cilindro(o, "concreto-claro", (25.4, 142.6), 3.4, (0, 3.6), 6, "guarita")
    for p0, p1 in ((b, c),):
        pecas.aletas(o, "metal-escuro", p0, p1, (0, 2.8), 0.9, 0.09, 0.09, "grade")
        pecas.barra(o, "metal-escuro", (*p0, 2.6), (*p1, 2.6), 0.12, 0.12, "travessa")


def lagos_e_mastros(o):
    for contorno in (LAGO_SUL, LAGO_NORTE):
        pecas.faixa(o, "concreto", contorno, (0, 0.7), 0.35, "arrimo")
        for p0, p1 in pecas.arestas(contorno):
            pecas.aletas(o, "madeira", p0, p1, (0.7, 1.7), 2.6, 0.18, 0.18, "mourao")
            pecas.barra(o, "madeira", (*p0, 1.5), (*p1, 1.5), 0.14, 0.14, "travessa")
    for x, y in ((40.0, -18.0), (63.0, 6.0)):
        pecas.cilindro(o, "metal", (x, y), 0.3, (0, 21), 8, "poste")
        pecas.caixa(o, "metal", (x - 1.5, x + 1.5), (y - 0.5, y + 0.5), (20.6, 21.2), "refletores")
    for i in range(9):
        pecas.cilindro(o, "metal", (6 + i * 3.4, 38 + i * 2.2), 0.11, (0, 10), 6, "bandeira")


def jardins(o):
    """Só para os renders: gramados, lagos, passeio central e arvoredo."""
    pecas.chao(o, (-500, 600), (-500, 500))
    with o.contexto():
        for canteiro in CANTEIROS:
            pecas.prisma(o, "vegetacao", canteiro, (-0.12, -0.04), "canteiro")
        for lago in (LAGO_SUL, LAGO_NORTE):
            pecas.prisma(o, "agua", lago, (-0.12, -0.02), "lago")
        for i in range(40):
            pecas.arvore(o, (-45 + (i * 7) % 29, -110 + i * 6.4), 8 + i % 5)
            pecas.arvore(o, (2 + i * 4.4, -128 - (i % 4) * 7), 8 + i % 4)
        for i in range(16):
            pecas.arvore(o, (106 + (i % 4) * 14, 42 + (i // 4) * 17), 9 + i % 3)


def espaco_verde_chico_mendes(o):
    pavilhao_e_galeria(o)
    portal(o)
    lagos_e_mastros(o)
    jardins(o)
    cx, cy = PARQUE_CENTRO
    o.ancorar(cx, cy)
    return ((68 - cx, 162 - cx), (-45 - cy, 42 - cy), (0, 14))


MARCOS = {"estacao-sao-caetano": estacao_sao_caetano, "espaco-verde-chico-mendes": espaco_verde_chico_mendes}
