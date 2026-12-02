"""Marcos de Santo André."""

from kit import pecas

# Estação Prefeito Celso Daniel-Santo André (versão inicial).
# Plantas medidas no OpenStreetMap (prototype/data/santo-andre.json) num sistema (u, v) em metros:
# origem no prédio da estação, u ao longo dos trilhos (azimute 143,85°) e v para o lado do
# terminal (azimute 233,85°). Alturas e fachadas são estimadas.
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


def plataformas(o):
    for u, v in PLATAFORMAS:
        pecas.caixa(o, "piso", xs(u), ys(v), (0, PISO), "plataforma")
        for borda in (v[0] + 0.25, v[1] - 0.25):
            pecas.caixa(o, "concreto-claro", xs(u), (y(borda) - 0.2, y(borda) + 0.2), (PISO, PISO + 0.04), "borda")


def coberturas(o):
    for u, v in COBERTURAS:
        meio = (v[0] + v[1]) / 2
        pecas.telhado_duas_aguas(o, "cobertura", xs(u), ys(v), 4.7, 0.7, 0.18)
        apoios = pecas.ao_longo((x(u[0]) + 2, y(meio)), (x(u[1]) - 2, y(meio)), 12)
        pecas.pilares(o, "metal", apoios, (PISO, 5.4), 0.32)
        pecas.caixa(o, "metal-escuro", xs(u), (y(meio) - 0.12, y(meio) + 0.12), (5.1, 5.4), "viga")
        for px, py in apoios:
            pecas.caixa(o, "metal", (px - 0.1, px + 0.1), (py - 2.6, py + 2.6), (4.62, 4.8), "tesoura")
        for lado in ys(v):
            pecas.caixa(o, "metal-escuro", xs(u), (lado - 0.08, lado + 0.08), (4.55, 4.9), "calha")


def predio(o):
    u, v = PREDIO_U, PREDIO_V
    frente, fundo = y(v[1]), y(v[0])  # a fachada principal olha para o terminal (-Y)
    # Térreo recuado e envidraçado atrás de uma colunata.
    pecas.caixa(o, "concreto", (x(u[0]) + 1.2, x(u[1]) - 1.2), (frente + 1.4, fundo - 0.6), (0, 4), "terreo")
    pecas.janelas(o, "vidro", (x(u[0]) + 2, frente + 1.4), (x(u[1]) - 2, frente + 1.4), (0.15, 3.3), 14, 0.86)
    for linha in (frente + 0.4, fundo - 0.3):
        pecas.pilares(o, "concreto", pecas.ao_longo((x(u[0]) + 0.4, linha), (x(u[1]) - 0.4, linha), 6), (0, 4), 0.55)
    # Pavimento superior: bloco horizontal com fita de janelas e brises verticais.
    pecas.caixa(o, "concreto-claro", xs(u), (frente, fundo), (4, 7.6), "superior")
    for linha, sentido in ((frente, -1), (fundo, 1)):
        a, b = (x(u[0]) + 0.8, linha), (x(u[1]) - 0.8, linha)
        pecas.janelas(o, "vidro", a, b, (5.0, 6.7), 24, 0.9)
        brises = pecas.ao_longo((a[0], linha + sentido * 0.28), (b[0], linha + sentido * 0.28), 3.9)
        for bx, by in brises:
            pecas.caixa(o, "concreto-claro", (bx - 0.09, bx + 0.09), (by - 0.25, by + 0.25), (4.75, 6.95), "brise")
    for lado in xs(u):
        pecas.janelas(o, "vidro", (lado, frente + 2), (lado, fundo - 2), (5.0, 6.7), 5, 0.8)
    # Faixa turquesa da Linha 10 contornando o prédio.
    pecas.caixa(o, "turquesa", (x(u[0]) - 0.1, x(u[1]) + 0.1), (frente - 0.1, fundo + 0.1), (4.1, 4.55), "faixa")
    # Cobertura plana com beiral, platibanda e casa de máquinas.
    pecas.caixa(o, "concreto", (x(u[0]) - 0.8, x(u[1]) + 0.8), (frente - 0.8, fundo + 0.8), (7.6, 7.95), "beiral")
    pecas.laje_com_platibanda(o, "piso", "concreto-claro", xs(u), (frente, fundo), 7.95, 0.55)
    pecas.caixa(o, "concreto-claro", (x(-9), x(1)), (y(3), y(-3)), (8.2, 10.4), "casa-de-maquinas")
    pecas.caixa(o, "concreto", (x(-9.4), x(1.4)), (y(3.4), y(-3.4)), (10.4, 10.65), "tampa")
    # Marquise da entrada.
    pecas.caixa(o, "concreto-claro", (x(-13), x(13)), (frente - 3.2, frente), (3.45, 3.75), "marquise")
    pecas.pilares(o, "metal-escuro", pecas.ao_longo((x(-12.4), frente - 2.8), (x(12.4), frente - 2.8), 6.2), (0, 3.45), 0.18)


def passarela(o):
    pecas.passarela(o, "concreto", "metal-escuro", [(x(u), y(v), z) for u, v, z in PASSARELA])
    trecho = [(x(u), y(v), z + 2.6) for u, v, z in PASSARELA[2:5]]
    for p0, p1 in zip(trecho, trecho[1:]):
        pecas.barra(o, "cobertura", p0, p1, 3.4, 0.14, "abrigo")
        for px, py, pz in pecas.ao_longo(p0, p1, 5):
            pecas.caixa(o, "metal", (px - 0.07, px + 0.07), (py - 0.07, py + 0.07), (pz - 2.6, pz), "esteio")


def entorno(o):
    """Só para os renders: chão e via férrea."""
    with o.contexto():
        pecas.caixa(o, "concreto-claro", (-600, 600), (-600, 600), (-0.6, -0.12), "chao")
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


MARCOS = {"estacao-prefeito-celso-daniel": estacao_prefeito_celso_daniel}
