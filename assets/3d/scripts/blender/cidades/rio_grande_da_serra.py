"""Marcos de Rio Grande da Serra. Plantas do OpenStreetMap; alturas estimadas, formas conforme fotos."""

import math

from kit import ferrovia, pecas

# Estação Rio Grande da Serra: prédio de tijolo e toldos de ferro da São Paulo Railway,
# cabine de comando, armazém e a passarela em treliça junto à passagem de nível.
# +X ao longo dos trilhos (+Y no azimute 46,7°).
ESTACAO_CENTRO = (-15.51, 27.95)
PREDIO = ((-34.6, 14.2), (7.4, 17.2))
PLATAFORMA_SUL = [(38.5, -11.4), (38.6, -6.6), (11.6, -5.1), (-11.6, -4.6), (-34.6, -5.2), (-34.3, -9.9), (-7.6, -8.4)]
ARMAZEM = [(5.4, 43.4), (1.4, 31.0), (-19.2, 38.1), (-15.1, 50.0)]
CABINE = ((33.5, 41.0), (4.8, 12.9))
ABRIGOS = ([(-63.4, 35.1), (-45.1, 68.5), (-38.7, 65.0), (-57.5, 31.9)], [(-72.7, 13.3), (-65.4, 31.3), (-58.6, 28.9), (-65.8, 10.9)])
PASSARELA_X = -43.0
VIAS = (
    [(-176.2, -19.8), (-114.8, -6.4), (-60.1, 1.3), (-3.8, 2.0), (8.7, 1.9), (67.6, -3.9), (151.9, -20.4)],
    [(-173.5, -23.4), (-103.1, -8.5), (-60.1, -3.1), (-12.1, -2.3), (37.8, -4.3), (95.2, -12.4), (151.1, -23.9)],
    [(-22.0, 36.5), (30.1, 20.2), (63.7, 11.4), (118.0, 0.4), (165.4, -12.5)],
)


def janelas_inglesas(o, contorno, altura, vao):
    for p0, p1 in pecas.arestas(contorno):
        n = max(1, round(math.dist(p0, p1) / vao))
        pecas.janelas(o, "turquesa", p0, p1, (1.1, altura - 0.7), n, 0.46, 0.09, "caixilho")
        pecas.janelas(o, "vidro-escuro", p0, p1, (1.3, altura - 0.9), n, 0.32, 0.13)


def predio_da_estacao(o):
    xs, ys = PREDIO
    contorno = pecas.retangulo(xs, ys)
    pecas.caixa(o, "vermelho", xs, ys, (0, 5.2), "alvenaria")
    janelas_inglesas(o, contorno, 5.2, 3.2)
    pecas.faixa(o, "concreto-claro", contorno, (0.8, 1.1), 0.12, "soco")
    pecas.telhado_duas_aguas(o, "telha-escura", (xs[0] - 0.6, xs[1] + 0.6), (ys[0] - 0.7, ys[1] + 0.9), 5.2, 3.1)
    for x in (-27.0, -10.0, 7.0):
        pecas.caixa(o, "vermelho", (x - 0.5, x + 0.5), (13.4, 14.5), (6.8, 9.6), "chamine")
        pecas.caixa(o, "concreto-claro", (x - 0.65, x + 0.65), (13.25, 14.65), (9.6, 9.85), "capelo")
    # Plataforma norte e o toldo rendilhado encostado no prédio.
    pecas.caixa(o, "piso", (xs[0] - 0.4, xs[1] + 0.4), (3.2, ys[0]), (0, 1.05), "plataforma")
    ferrovia.toldo(o, (xs[0], 5.0), (xs[1] + 2, 5.0), (2.5, 1.7), 4.3, 4.4, 1.05)


def plataforma_sul(o):
    pecas.prisma(o, "piso", PLATAFORMA_SUL, (0, 1.05), "plataforma")
    ferrovia.toldo(o, (-31, -7.6), (6, -6.9), (2.3, 2.3), 4.3, 4.4, 1.05)
    pecas.caixa(o, "vermelho", (-24, -12), (-10.0, -9.3), (1.05, 4.2), "parede")
    for x in (-22.5, -19.0, -15.5):
        pecas.caixa(o, "vidro-escuro", (x, x + 1.6), (-9.35, -9.2), (2.0, 3.4), "vao")


def cabine_e_armazem(o):
    xs, ys = CABINE
    pecas.caixa(o, "vermelho", xs, ys, (0, 3.6), "base")
    janelas_inglesas(o, pecas.retangulo(xs, ys), 3.4, 2.6)
    pecas.caixa(o, "turquesa", (xs[0] - 0.3, xs[1] + 0.3), (ys[0] - 0.3, ys[1] + 0.3), (3.6, 3.95), "sacada")
    pecas.caixa(o, "vidro-escuro", xs, ys, (3.95, 6.2), "vidraca")
    for p0, p1 in pecas.arestas(pecas.retangulo(xs, ys)):
        pecas.aletas(o, "concreto-claro", p0, p1, (3.95, 6.2), 1.2, 0.15, 0.15, "montante")
    pecas.telhado_em_ponta(o, "telha-escura", pecas.retangulo(xs, ys, -0.8), 6.2, 2.6)
    pecas.prisma(o, "vermelho", ARMAZEM, (0, 5.0), "armazem")
    janelas_inglesas(o, ARMAZEM, 4.8, 4.6)
    pecas.telhado_ao_longo(o, "telha-escura", (3.9, 37.0), (-17.7, 44.2), 13.8, 5.0, 3.4)
    for contorno in ABRIGOS:
        pecas.pilares(o, "ferro", contorno, (0, 3.0), 0.25)
        pecas.prisma(o, "cobertura", contorno, (3.0, 3.3), "abrigo")


def passarela(o):
    x = PASSARELA_X
    norte, sul = (x, 11.0), (x, -11.0)
    ferrovia.passarela_inglesa(o, sul, norte, 5.9, 2.5, [(norte, (x + 0.1, 24.0)), (sul, (x + 11.5, -11.6))])


def entorno(o):
    """Só para os renders: chão, vias, passagem de nível e árvores."""
    pecas.chao(o, (-500, 500), (-500, 500))
    ferrovia.via(o, VIAS)
    with o.contexto():
        pecas.caixa(o, "concreto", (-60, -54), (-40, 45), (-0.08, 0.02), "passagem")
        for i in range(26):
            pecas.arvore(o, (-110 + i * 9, -36 - (i % 3) * 7), 7 + i % 4)
            if i > 10:
                pecas.arvore(o, (-70 + i * 7, 33 + (i % 3) * 8), 8 + i % 3)


def estacao_rio_grande_da_serra(o):
    predio_da_estacao(o)
    plataforma_sul(o)
    cabine_e_armazem(o)
    passarela(o)
    entorno(o)
    cx, cy = ESTACAO_CENTRO
    o.ancorar(cx, cy)
    return ((-48 - cx, 18 - cx), (-13 - cy, 18 - cy), (0, 10))


# Igreja Matriz (São Sebastião): a fachada de tijolo com três torrinhas e, ao lado, a capela
# histórica branca com o campanário. +Y no azimute 213°, para dentro das igrejas.
MATRIZ_CENTRO = (-50.74, 131.77)
CORPO = [(-47.4, 119.2), (-52.5, 119.2), (-63.9, 119.4), (-67.0, 124.5), (-70.0, 131.3), (-71.5, 136.9), (-69.5, 142.7), (-65.9, 148.1), (-60.6, 151.5), (-49.1, 147.5), (-43.6, 143.8), (-42.1, 141.6), (-45.0, 135.1), (-42.5, 133.4), (-45.4, 122.0)]
FACHADA = 118.6
EIXO = -55.5
CAPELA = ((-41.0, -30.2), (133.5, 143.8))


def cruz(o, material, x, y, z, altura, braco=None):
    braco = braco or altura * 0.3
    e = altura * 0.06
    pecas.caixa(o, material, (x - e, x + e), (y - e, y + e), (z, z + altura), "haste")
    pecas.caixa(o, material, (x - braco, x + braco), (y - e, y + e), (z + altura * 0.64, z + altura * 0.64 + 2 * e), "bracos")


def ogiva(centro, z, largura, imposta, apice):
    meia = largura / 2
    return [(centro - meia, z), (centro + meia, z), (centro + meia, imposta), (centro + meia * 0.6, (imposta + apice) / 2 + 0.2),
            (centro, apice), (centro - meia * 0.6, (imposta + apice) / 2 + 0.2), (centro - meia, imposta)]


def matriz(o):
    pecas.prisma(o, "vermelho", CORPO, (0, 6.8), "nave")
    pecas.faixa(o, "amarelo", CORPO, (6.5, 6.9), 0.15, "beiral")
    pecas.telhado_em_ponta(o, "telha", CORPO, 6.9, 4.4)
    for p0, p1 in list(pecas.arestas(CORPO))[3:11]:
        pecas.janelas(o, "vidro-escuro", p0, p1, (2.2, 4.8), 2, 0.3, 0.12)
    # Fachada-biombo de tijolo, com o coroamento recortado em curvas.
    recorte = [(-10.0, 0), (10.0, 0), (10.0, 8.6), (9.2, 9.4), (8.4, 8.4), (7.4, 8.1), (6.8, 8.6), (2.6, 8.8), (2.2, 9.8),
               (-2.2, 9.8), (-2.6, 8.8), (-6.8, 8.6), (-7.4, 8.1), (-8.4, 8.4), (-9.2, 9.4), (-10.0, 8.6)]
    pecas.empena(o, "vermelho", [(EIXO + x, z) for x, z in recorte], (FACHADA - 0.6, FACHADA + 0.9), "biombo")
    for dx, base, topo, meia in ((-4.9, 8.4, 11.6, 1.75), (0.0, 9.4, 13.6, 1.8), (4.9, 8.4, 11.6, 1.75)):
        x = EIXO + dx
        ys = (FACHADA - 0.8, FACHADA + 1.8)
        pecas.caixa(o, "vermelho", (x - meia, x + meia), ys, (base, topo), "torrinha")
        pecas.caixa(o, "amarelo", (x - meia - 0.2, x + meia + 0.2), (ys[0] - 0.2, ys[1] + 0.2), (topo, topo + 0.35), "cornija")
        pecas.telhado_em_ponta(o, "telha", pecas.retangulo((x - meia - 0.35, x + meia + 0.35), (ys[0] - 0.35, ys[1] + 0.35)), topo + 0.35, 1.2)
        pecas.empena(o, "vidro-escuro", pecas.secao_arco(x, topo - 2.3, 0.85, topo - 1.1, 6), (ys[0] - 0.12, ys[0] + 0.1), "sineira")
    cruz(o, "branco", EIXO, FACHADA + 0.4, 15.0, 3.6, 1.15)
    cruz(o, "branco", EIXO, FACHADA - 0.75, 4.9, 3.1, 0.85)
    # Três portas em ogiva sob arcos claros.
    for dx in (-5.4, 0.0, 5.4):
        pecas.empena(o, "amarelo", ogiva(EIXO + dx, 0, 4.0, 2.5, 4.5), (FACHADA - 0.75, FACHADA - 0.5), "arco")
        pecas.empena(o, "vidro-escuro", ogiva(EIXO + dx, 0, 3.3, 2.4, 4.0), (FACHADA - 0.86, FACHADA - 0.6), "porta")


def capela(o):
    xs, ys = CAPELA
    frente = ys[0]
    meio = (xs[0] + xs[1]) / 2 - 0.9
    largura = xs[1] - xs[0]
    pecas.caixa(o, "branco", xs, ys, (0, 5.0), "capela")
    empena = [(xs[0], 5.0), (xs[1] - 2.6, 5.0), (meio, 7.7)]
    pecas.empena(o, "branco", empena, (frente - 0.25, frente + 0.5), "frontao")
    pecas.telhado_ao_longo(o, "telha", (meio, frente + 0.5), (meio, ys[1] + 0.4), largura - 1.0, 5.0, 2.5)
    pecas.empena(o, "concreto", pecas.secao_arco(meio, 0, 2.7, 3.2), (frente - 0.32, frente - 0.1), "moldura")
    pecas.empena(o, "madeira", pecas.secao_arco(meio, 0, 2.0, 3.2), (frente - 0.42, frente - 0.2), "porta")
    cruz(o, "metal-escuro", meio, frente + 0.1, 7.7, 1.7)
    # Campanário à direita, com o sino à mostra.
    tx, ty = (xs[1] - 2.8, xs[1] + 0.2), (frente - 0.3, frente + 2.6)
    cx, cy = (tx[0] + tx[1]) / 2, (ty[0] + ty[1]) / 2
    pecas.caixa(o, "branco", tx, ty, (0, 6.8), "torre")
    pecas.faixa(o, "branco", pecas.retangulo(tx, ty), (6.8, 7.1), 0.22, "cornija")
    pecas.pilares(o, "branco", [(a, b) for a in (tx[0] + 0.45, tx[1] - 0.45) for b in (ty[0] + 0.45, ty[1] - 0.45)], (7.1, 9.1), 0.9)
    pecas.caixa(o, "branco", tx, ty, (9.1, 9.8), "arquitrave")
    pecas.faixa(o, "branco", pecas.retangulo(tx, ty), (9.8, 10.1), 0.22, "cornija")
    pecas.piramide(o, "metal-escuro", (cx, cy), 0.55, (7.9, 9.0), 10, "sino")
    pecas.cupula(o, "branco", (cx, cy), 1.25, 10.1, 1.2, 12, 4)
    for a in (tx[0] + 0.25, tx[1] - 0.25):
        for b in (ty[0] + 0.25, ty[1] - 0.25):
            pecas.piramide(o, "branco", (a, b), 0.32, (10.1, 11.0), 4, "pinaculo")
    cruz(o, "metal-escuro", cx, cy, 11.2, 1.8)


def adro(o):
    """Mureta amarela com gradil à frente das duas igrejas."""
    for trecho in (((-69.0, 112.0), (-58.5, 112.0)), ((-52.5, 112.0), (-30.0, 112.0))):
        pecas.barra(o, "amarelo", (*trecho[0], 0), (*trecho[1], 0), 0.35, 1.0, "mureta")
        pecas.aletas(o, "metal-escuro", *trecho, (1.0, 1.9), 0.8, 0.09, 0.09, "gradil")
        pecas.barra(o, "metal-escuro", (*trecho[0], 1.85), (*trecho[1], 1.85), 0.1, 0.1, "corrimao")
    pecas.caixa(o, "concreto", (-69, -30), (112.2, 118.0), (0, 0.15), "adro")
    pecas.caixa(o, "concreto", (-39, -34), (118.0, 133.3), (0, 0.15), "caminho")


def morro(o):
    """Só para os renders: gramado e árvores."""
    pecas.chao(o, (-400, 300), (-200, 500))
    with o.contexto():
        pecas.caixa(o, "vegetacao", (-90, -12), (100, 112), (-0.12, -0.07), "talude")
        for i in range(10):
            pecas.palmeira(o, (-96 + i * 4 if i < 5 else -42 + i * 4, 104), 6 + i % 2)
            pecas.arvore(o, (-88 + i * 8, 164 + (i % 3) * 5), 7 + i % 4)


def igreja_matriz(o):
    matriz(o)
    capela(o)
    adro(o)
    morro(o)
    cx, cy = MATRIZ_CENTRO
    o.ancorar(cx, cy)
    return ((-68 - cx, -29 - cx), (112 - cy, 140 - cy), (0, 16))


MARCOS = {
    "estacao-rio-grande-da-serra": estacao_rio_grande_da_serra,
    "igreja-matriz-rio-grande-da-serra": igreja_matriz,
}
