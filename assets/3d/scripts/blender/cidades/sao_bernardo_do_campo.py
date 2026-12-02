"""Marcos de São Bernardo do Campo.

Plantas do OpenStreetMap num sistema alinhado a cada conjunto; alturas pelo `height` do OSM ou
estimadas, fachadas conforme fotos.
"""

from kit import pecas

# Paço Municipal: torre de vidro escuro com o cilindro de concreto encostado, a base baixa e o
# Palácio João Ramalho. +Y no azimute 6,64°.
PACO_CENTRO = (24.7, -27.25)
TORRE = ((51.5, 72.5), (-66.5, -45.4))
CILINDRO = (67.7, -73.4)
BASE = ((-30.5, 28.2), (-78.5, -39.0))
PALACIO = [(-26.2, -27.0), (-13.0, -26.9), (-12.9, 2.5), (-8.8, 2.3), (-8.2, -2.7), (1.5, -2.5), (1.9, 9.9), (26.1, 10.1), (26.0, 23.7), (-12.7, 22.9), (-12.4, 11.0), (-24.9, 11.1)]


def torre(o):
    pecas.prisma(o, "vidro-escuro", pecas.retangulo(*TORRE, 2.6), (0, 6), "saguao")
    for p0, p1 in pecas.arestas(pecas.retangulo(*TORRE, 0.7)):
        pecas.aletas(o, "concreto", p0, p1, (0, 6), 6.6, 0.8, 0.8, "piloti")
    # Pele de vidro com a malha fina de montantes e uma linha por pavimento.
    pecas.prisma(o, "vidro-escuro", pecas.retangulo(*TORRE), (6, 66), "pele")
    pecas.faixa(o, "concreto-claro", pecas.retangulo(*TORRE), (5.6, 6.5), 0.5, "transicao")
    for andar in range(1, 18):
        z = 6 + andar * 3.3
        pecas.faixa(o, "metal", pecas.retangulo(*TORRE), (z, z + 0.16), 0.12, "pavimento")
    for p0, p1 in pecas.arestas(pecas.retangulo(*TORRE, -0.08)):
        pecas.aletas(o, "metal", p0, p1, (6, 66), 1.75, 0.12, 0.26, "montante")
        pecas.aletas(o, "concreto-claro", p0, p1, (6, 66), 7, 0.18, 0.36, "prumada")
    # Coroamento: painel colorido e a grade de lâminas.
    pecas.prisma(o, "concreto-claro", pecas.retangulo(*TORRE, -0.2), (62.6, 63.2), "cinta")
    pecas.prisma(o, "concreto-claro", pecas.retangulo(*TORRE, -0.2), (66, 66.7), "cinta")
    cores = ("telha", "turquesa", "branco", "telha", "concreto", "turquesa", "telha", "branco")
    (x0, x1), (y0, _) = TORRE
    for i, cor in enumerate(cores * 2):
        coluna, linha = i % 8, i // 8
        a = x0 + 0.4 + coluna * (x1 - x0 - 0.8) / 8
        b = a + (x1 - x0 - 0.8) / 8 - 0.15
        cor = cores[(coluna + linha * 3) % 8]
        pecas.caixa(o, cor, (a, b), (y0 - 0.45, y0), (63.2 + linha * 1.4, 64.5 + linha * 1.4), "painel")
    pecas.prisma(o, "concreto", pecas.retangulo(*TORRE, 1.2), (66.7, 70), "ático")
    for p0, p1 in pecas.arestas(pecas.retangulo(*TORRE, -0.5)):
        pecas.aletas(o, "metal", p0, p1, (66.2, 70.4), 1.4, 0.14, 0.7, "grade")
    pecas.faixa(o, "metal", pecas.retangulo(*TORRE, -0.5), (70.2, 70.4), 0.35, "aro")
    pecas.cilindro(o, "metal", (62, -56), 0.18, (70, 83), 6, "antena")


def cilindro_de_circulacao(o):
    pecas.cilindro(o, "concreto", CILINDRO, 3.9, (0, 72), 28, "fuste")
    pecas.cilindro(o, "branco", CILINDRO, 4.05, (72, 76.5), 28, "capitel")
    x, y = CILINDRO
    pecas.caixa(o, "metal", (x - 0.09, x + 0.09), (y - 3.98, y - 3.8), (6, 72), "fresta")
    pecas.caixa(o, "concreto", (66.3, 69.1), (-69.6, -66.4), (0, 70), "ligacao")


def base_e_palacio(o):
    # Bloco baixo e largo ao lado da torre, em faixas horizontais.
    pecas.prisma(o, "vidro-escuro", pecas.retangulo(*BASE, 1.2), (0, 7.4), "bloco")
    for z in ((3.4, 4.3), (7.2, 8.6)):
        pecas.faixa(o, "concreto", pecas.retangulo(*BASE, 0.4), z, 0.5, "laje")
    for p0, p1 in pecas.arestas(pecas.retangulo(*BASE, 0.4)):
        pecas.aletas(o, "concreto", p0, p1, (0, 7.4), 6.5, 0.45, 0.6, "apoio")
    pecas.prisma(o, "piso", pecas.retangulo(*BASE, 0.7), (8.2, 8.5), "cobertura")
    # Plataforma suspensa que envolve o pé da torre.
    pecas.caixa(o, "concreto-claro", (28.2, 80), (-43.5, -37.5), (4.2, 5.1), "passadico")
    pecas.caixa(o, "concreto-claro", (28.2, 49.5), (-70, -43.5), (4.2, 5.1), "terraco")
    pecas.pilares(o, "concreto", [(x, y) for x in (33, 41, 48) for y in (-68, -58, -49, -40.5)], (0, 4.2), 0.6)
    pecas.pilares(o, "concreto", [(x, -40.5) for x in (57, 66, 75)], (0, 4.2), 0.6)
    # Palácio João Ramalho: dois pavimentos brancos com janelas corridas.
    pecas.prisma(o, "branco", PALACIO, (0, 8), "palacio")
    for p0, p1 in pecas.arestas(PALACIO):
        for z in ((1.0, 3.1), (4.8, 6.9)):
            pecas.barra(o, "vidro-escuro", (*p0, z[0]), (*p1, z[0]), 0.16, z[1] - z[0], "fita")
        pecas.aletas(o, "branco", p0, p1, (0, 8), 2.6, 0.2, 0.55, "brise")
    pecas.faixa(o, "concreto-claro", PALACIO, (7.7, 8.7), 0.4, "platibanda")
    pecas.prisma(o, "piso", PALACIO, (8.0, 8.2), "telhado")


def praca_do_paco(o):
    """Só para os renders: esplanada, espelho d'água com chafarizes, mastros e árvores."""
    pecas.chao(o, (-400, 400), (-400, 400))
    with o.contexto():
        pecas.caixa(o, "piso", (20, 110), (-130, -80), (-0.12, -0.08), "esplanada")
        pecas.caixa(o, "concreto", (-20, 55), (-108, -97), (-0.08, 0.35), "borda")
        pecas.caixa(o, "agua", (-19, 54), (-107, -98), (0.3, 0.4), "espelho")
        for i in range(9):
            pecas.piramide(o, "branco", (-14 + i * 8, -102.5), 0.35, (0.4, 3.4), 6, "jato")
        for i in range(6):
            pecas.cilindro(o, "metal", (60 + i * 5, -102), 0.12, (0, 13), 6, "mastro")
        for i in range(22):
            pecas.arvore(o, (-90 + i * 9, 48 + (i % 4) * 7), 7 + i % 5)
        for i in range(8):
            pecas.arvore(o, (96 + (i % 2) * 9, -95 + i * 15), 8 + i % 3)


def paco_municipal(o):
    torre(o)
    cilindro_de_circulacao(o)
    base_e_palacio(o)
    praca_do_paco(o)
    cx, cy = PACO_CENTRO
    o.ancorar(cx, cy)
    return ((24 - cx, 82 - cx), (-82 - cy, -36 - cy), (0, 82))


# Basílica Menor de Nossa Senhora da Boa Viagem (Igreja Matriz): fachada creme com pilastras
# salmão voltada para a praça (oeste) e o campanário alto à direita. +Y no azimute 82,2°.
MATRIZ_CENTRO = (0.8, 43.05)
EIXO = -0.85  # meio da fachada
FRENTE = 17.2
ADRO = 2.4  # altura do piso da igreja sobre a praça
TORRE_SINEIRA = (10.9, 40.6)


def fachada(o):
    y = FRENTE
    z = ADRO
    meia, ala = 5.2, 7.95
    # Corpo central e alas.
    pecas.caixa(o, "reboco", (EIXO - meia, EIXO + meia), (y, y + 2), (z, z + 9.4), "corpo")
    pecas.caixa(o, "reboco", (EIXO - ala, EIXO + ala), (y + 0.25, y + 2), (z, z + 5.4), "alas")
    # Pilastras salmão com base e capitel.
    for dx, topo in ((-4.75, 8.4), (-1.75, 8.4), (1.75, 8.4), (4.75, 8.4), (-7.45, 5.0), (7.45, 5.0)):
        x = EIXO + dx
        recuo = 0.25 if abs(dx) > 6 else 0
        pecas.caixa(o, "coral", (x - 0.5, x + 0.5), (y - 0.32 + recuo, y + recuo), (z, z + topo), "pilastra")
        pecas.caixa(o, "branco", (x - 0.64, x + 0.64), (y - 0.44 + recuo, y + recuo), (z + topo - 0.5, z + topo), "capitel")
        pecas.caixa(o, "branco", (x - 0.62, x + 0.62), (y - 0.42 + recuo, y + recuo), (z, z + 0.35), "base")
    # Cintas do primeiro andar e entablamento com a faixa da inscrição.
    pecas.caixa(o, "branco", (EIXO - ala - 0.1, EIXO + ala + 0.1), (y - 0.2, y + 0.3), (z + 4.7, z + 4.95), "cinta")
    pecas.caixa(o, "coral", (EIXO - ala - 0.15, EIXO + ala + 0.15), (y - 0.18, y + 0.3), (z + 5.25, z + 5.5), "cornija-ala")
    pecas.caixa(o, "coral", (EIXO - meia - 0.2, EIXO + meia + 0.2), (y - 0.5, y + 0.2), (z + 8.4, z + 8.75), "arquitrave")
    pecas.caixa(o, "branco", (EIXO - meia, EIXO + meia), (y - 0.4, y), (z + 8.75, z + 9.55), "friso")
    pecas.caixa(o, "coral", (EIXO - meia - 0.35, EIXO + meia + 0.35), (y - 0.65, y + 0.3), (z + 9.55, z + 9.95), "cornija")
    # Frontão triangular com moldura salmão e brasão.
    base, apice = z + 9.95, z + 12.5
    pecas.empena(o, "reboco", [(EIXO - meia, base), (EIXO + meia, base), (EIXO, apice)], (y - 0.15, y + 1.4), "frontao")
    for lado in (-1, 1):
        pe = EIXO + lado * (meia + 0.35)
        secao = [(pe, base), (pe, base + 0.42), (EIXO, apice + 0.45), (EIXO, apice - 0.02)]
        pecas.empena(o, "coral", secao, (y - 0.6, y + 1.5), "rampante")
    pecas.empena(o, "coral", pecas.secao_arco(EIXO, base + 0.5, 0.8, base + 0.95), (y - 0.24, y - 0.15), "brasao")
    cruz(o, (EIXO, y + 0.2), apice + 0.45, 2.0)
    # Três portas em arco e as janelas das alas, com molduras brancas.
    for dx in (-3.25, 0, 3.25):
        vao_arco(o, EIXO + dx, y, z, 1.8, z + 2.3, "vidro-escuro", "branco")
    for dx in (-6.45, 6.45):
        vao_arco(o, EIXO + dx, y + 0.25, z + 0.8, 0.95, z + 2.7, "vidro-escuro", "branco")
    # Andar de cima: janela central e dois nichos com imagens.
    vao_arco(o, EIXO, y, z + 5.5, 1.35, z + 7.2, "vidro-escuro", "branco")
    for dx in (-3.25, 3.25):
        vao_arco(o, EIXO + dx, y, z + 5.8, 1.05, z + 7.15, "branco", "coral")
        imagem(o, (EIXO + dx, y - 0.2), z + 5.85, 1.3, "concreto")
    pecas.caixa(o, "branco", (EIXO - 1.1, EIXO + 1.1), (y - 0.3, y), (z + 5.0, z + 5.45), "dom")
    # Volutas que ligam as alas ao corpo e as imagens sobre os cantos.
    for lado in (-1, 1):
        pe = EIXO + lado * meia
        curva = [(0, 8.1), (0.35, 6.9), (1.0, 6.3), (1.8, 6.15), (2.1, 5.8), (2.1, 5.5), (0, 5.5)]
        pecas.empena(o, "branco", [(pe + lado * a, z + b) for a, b in curva], (y + 0.05, y + 0.65), "voluta")
        pecas.caixa(o, "coral", (EIXO + lado * 7.45 - 0.45, EIXO + lado * 7.45 + 0.45), (y - 0.05, y + 0.75), (z + 5.5, z + 6.1), "pedestal")
        imagem(o, (EIXO + lado * 7.45, y + 0.3), z + 6.1, 1.7, "concreto")
        pecas.caixa(o, "coral", (pe - lado * 0.4 - 0.3, pe - lado * 0.4 + 0.3), (y - 0.3, y + 0.4), (base + 0.3, base + 0.8), "pedestal")
        imagem(o, (pe - lado * 0.4, y), base + 0.8, 1.7, "concreto")


def vao_arco(o, x, y, z, largura, imposta, fundo, moldura):
    pecas.empena(o, moldura, pecas.secao_arco(x, z, largura + 0.4, imposta), (y - 0.12, y + 0.05), "moldura")
    pecas.empena(o, fundo, pecas.secao_arco(x, z + 0.02, largura, imposta), (y - 0.17, y), "vao")


def imagem(o, centro, z, altura, material):
    pecas.piramide(o, material, centro, 0.4, (z, z + altura * 1.15), 8, "manto")
    pecas.cupula(o, material, centro, 0.2, z + altura * 0.72, 0.34, 8, 3, "cabeca")


def cruz(o, centro, z, altura):
    x, y = centro
    pecas.caixa(o, "reboco", (x - 0.35, x + 0.35), (y - 0.35, y + 0.35), (z - 0.1, z + 0.5), "acroterio")
    pecas.caixa(o, "metal-escuro", (x - 0.09, x + 0.09), (y - 0.09, y + 0.09), (z + 0.5, z + 0.5 + altura), "haste")
    pecas.caixa(o, "metal-escuro", (x - altura * 0.28, x + altura * 0.28), (y - 0.09, y + 0.09), (z + altura * 0.78, z + altura * 0.78 + 0.18), "bracos")


def nave(o):
    z = ADRO
    # Nave principal com telhado de duas águas ao longo de Y.
    x0, x1 = EIXO - 7.4, EIXO + 7.4
    pecas.caixa(o, "reboco", (x0, x1), (FRENTE + 2, 62), (z, z + 8.6), "nave")
    pecas.empena(o, "telha", [(x0 - 0.5, z + 8.6), (x1 + 0.5, z + 8.6), (EIXO, z + 12.2)], (FRENTE + 1.4, 62.4), "telhado")
    pecas.faixa(o, "coral", pecas.retangulo((x0, x1), (FRENTE + 2, 62)), (z + 8.15, z + 8.55), 0.22, "beiral")
    for x, sentido in ((x0, -1), (x1, 1)):
        for yj in (22.5, 28, 33.5, 48):
            secao = pecas.secao_arco(yj, z + 2.6, 1.5, z + 5.4)
            pecas.perfil(o, "branco", pecas.secao_arco(yj, z + 2.4, 1.9, z + 5.4), (x - 0.1, x + 0.1), "moldura")
            pecas.perfil(o, "vidro-escuro", secao, (x + sentido * 0.04 - 0.1, x + sentido * 0.04 + 0.1), "janela")
        pecas.aletas(o, "coral", (x, 25.25), (x, 58), (z, z + 8.2), 5.4, 0.6, 0.45, "contraforte")
    # Capelas laterais e a abside.
    pecas.caixa(o, "reboco", (-12.7, 12.4), (51.7, 62.1), (z, z + 6.4), "transepto")
    pecas.perfil(o, "telha", [(51.4, z + 6.4), (62.4, z + 6.4), (56.9, z + 9.4)], (-13.0, 12.7), "telhado-transepto")
    pecas.faixa(o, "coral", pecas.retangulo((-12.7, 12.4), (51.7, 62.1)), (z + 6.0, z + 6.35), 0.2, "beiral")
    pecas.caixa(o, "reboco", (-10.6, 7.2), (62, 69.9), (z, z + 7), "abside")
    pecas.piramide(o, "telha", (-1.7, 65.95), 12.5, (z + 7, z + 9.6), 4, "telhado-abside")


def campanario(o):
    x, y = TORRE_SINEIRA
    z = ADRO - 3  # cota de referência do campanário; o fuste nasce no adro

    def corpo(material, meia, de, ate, nome):
        pecas.caixa(o, material, (x - meia, x + meia), (y - meia, y + meia), (z + de, z + ate), nome)

    corpo("reboco", 2.7, 3, 20.5, "fuste")
    for face in pecas.arestas(pecas.retangulo((x - 2.7, x + 2.7), (y - 2.7, y + 2.7))):
        pecas.aletas(o, "coral", *face, (ADRO, z + 19.6), 1.8, 0.4, 0.3, "estria")
    for face_y in (y - 2.75, y + 2.75):
        for k in range(4):
            pecas.empena(o, "vidro-escuro", pecas.secao_arco(x, z + 8.6 + k * 2.9, 0.45, z + 9.1 + k * 2.9, 5), (face_y - 0.1, face_y + 0.1), "oculo")
    corpo("coral", 3.15, 20.2, 20.8, "cornija")
    corpo("reboco", 2.65, 20.8, 23.4, "painel")
    corpo("coral", 3.3, 23.4, 24.1, "cornija")
    # Sineira: três arcos por face.
    corpo("vidro-escuro", 2.0, 24.1, 26.8, "vazio")
    for dx in (-2.25, -0.75, 0.75, 2.25):
        for dy in (-2.25, 2.25):
            pecas.caixa(o, "reboco", (x + dx - 0.24, x + dx + 0.24), (y + dy - 0.24, y + dy + 0.24), (z + 24.1, z + 26.8), "colunelo")
            pecas.caixa(o, "reboco", (x + dy - 0.24, x + dy + 0.24), (y + dx - 0.24, y + dx + 0.24), (z + 24.1, z + 26.8), "colunelo")
    corpo("reboco", 2.55, 26.6, 27.3, "vergas")
    corpo("coral", 3.0, 27.3, 27.8, "cornija")
    corpo("reboco", 2.3, 27.8, 30.4, "relogio")
    for dx, dy in ((0, -2.33), (0, 2.33), (-2.33, 0), (2.33, 0)):
        disco = [(1.0 * c, 1.0 * s) for c, s in ((1, 0), (0.71, 0.71), (0, 1), (-0.71, 0.71), (-1, 0), (-0.71, -0.71), (0, -1), (0.71, -0.71))]
        if dx == 0:
            pecas.empena(o, "metal-escuro", [(x + a, z + 29.1 + b) for a, b in disco], (y + dy - 0.08, y + dy + 0.08), "mostrador")
        else:
            pecas.perfil(o, "metal-escuro", [(y + a, z + 29.1 + b) for a, b in disco], (x + dx - 0.08, x + dx + 0.08), "mostrador")
    corpo("coral", 2.75, 30.4, 31, "cornija")
    pecas.piramide(o, "coral", (x, y), 3.5, (z + 31, z + 35.4), 4, "agulha")
    pecas.piramide(o, "reboco", (x, y), 3.3, (z + 31.2, z + 35.7), 4, "agulha-clara")
    cruz(o, (x, y), z + 35.5, 1.6)


def adro_e_escadaria(o):
    pecas.caixa(o, "piso", (-12.7, 14.6), (FRENTE - 0.8, 51.7), (0, ADRO), "adro")
    pecas.caixa(o, "piso", (-10.6, 12.4), (51.7, 69.9), (0, ADRO), "adro-fundos")
    degraus = 12
    for i in range(degraus):
        avanco = (degraus - i) * 0.42
        pecas.caixa(o, "piso", (-10.2, 8.5), (FRENTE - 0.8 - avanco, FRENTE - 0.8 - avanco + 0.42), (0, ADRO * (i + 1) / (degraus + 1)), "degrau")
    for x in (EIXO - 5, EIXO + 5):
        pecas.barra(o, "metal-escuro", (x, FRENTE - 5.9, 1.0), (x, FRENTE - 0.8, ADRO + 1.0), 0.1, 0.1, "corrimao")
        for k in range(4):
            yk = FRENTE - 5.7 + k * 1.6
            pecas.caixa(o, "metal-escuro", (x - 0.05, x + 0.05), (yk - 0.05, yk + 0.05), (0, 1.0 + k * 0.75), "balaustre")


def praca_da_matriz(o):
    pecas.chao(o, (-250, 250), (-250, 350))
    with o.contexto():
        pecas.caixa(o, "piso", (-23, 23), (-72, 10), (-0.12, -0.07), "praca")
        for i in range(7):
            for lado in (-17, 17):
                pecas.arvore(o, (lado + (i % 2) * 2, -66 + i * 11), 7 + i % 3)
        for i in range(3):
            pecas.palmeira(o, (19, 22 + i * 9), 11 + i)


def igreja_matriz(o):
    adro_e_escadaria(o)
    fachada(o)
    nave(o)
    campanario(o)
    praca_da_matriz(o)
    cx, cy = MATRIZ_CENTRO
    o.ancorar(cx, cy)
    return ((-10 - cx, 15 - cx), (11 - cy, 42 - cy), (0, 33))


MARCOS = {"paco-municipal-sao-bernardo": paco_municipal, "igreja-matriz-boa-viagem": igreja_matriz}
