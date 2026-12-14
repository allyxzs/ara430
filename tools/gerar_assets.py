#!/usr/bin/env python3
"""Gera assets/print.png e assets/demo.gif (820x460) do ARA 430 Metrô.

Identidade: parede de estação — azulejos azuis e brancos, placa de
esmalte azul-marinho com o círculo vermelho 430, mapa da rede
emoldurado com linhas coloridas e estações, legenda das linhas e
faixa de avisos aos passageiros. Os números desenhados são os reais
da demonstração (12 estações, 13 baldeações, 1 ciclo, 1 órfão,
2 divergentes) e as posições são as coluna/fileira do núcleo.
Requer Pillow; não faz parte do runtime do agente.
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

RAIZ = Path(__file__).resolve().parent.parent
W, H = 820, 460
PAREDE = (238, 244, 249)
JUNTA = (201, 220, 234)
AZULEJO = (220, 235, 246)
ESMALTE = (13, 44, 84)
ESMALTE_CLARO = (188, 214, 242)
VERMELHO = (229, 57, 53)
BRANCO = (255, 255, 255)
TINTA = (16, 42, 67)
CINZA = (69, 90, 100)
AMARELO_FUNDO = (255, 248, 225)
AMARELO_BORDA = (249, 168, 37)
AMARELO_TEXTO = (122, 82, 0)

FONTES = "/usr/share/fonts/truetype/dejavu/"
SANS = FONTES + "DejaVuSans.ttf"
SANS_B = FONTES + "DejaVuSans-Bold.ttf"


def fonte(tamanho, negrito=False):
    return ImageFont.truetype(SANS_B if negrito else SANS, tamanho)


# nome, linha, coluna, fileira — saída real de analisar(exemplo)
ESTACOES = [
    ("admin", "apps", 3, 0),
    ("api", "packages", 1, 1),
    ("auth", "packages", 1, 2),
    ("dados", "packages", 0, 0),
    ("gerador", "ferramentas", 1, 0),
    ("icones", "packages", 1, 3),
    ("legado", "packages", 0, 1),
    ("raiz", "raiz", 0, 3),
    ("sessao", "packages", 1, 4),
    ("tema", "packages", 0, 2),
    ("ui", "packages", 2, 0),
    ("web", "apps", 3, 1),
]
CORES = {
    "apps": (198, 40, 40),
    "ferramentas": (21, 101, 192),
    "packages": (46, 125, 50),
    "raiz": (239, 108, 0),
}
LINHAS = {
    "apps": ["admin", "web"],
    "packages": ["dados", "legado", "tema", "api", "auth", "icones", "sessao", "ui"],
}
BALDEACOES = [
    ("admin", "dados"), ("admin", "ui"), ("api", "dados"), ("auth", "dados"),
    ("auth", "sessao"), ("gerador", "dados"), ("icones", "tema"),
    ("sessao", "auth"), ("ui", "icones"), ("ui", "tema"),
    ("web", "api"), ("web", "auth"), ("web", "ui"),
]
# Itinerário de build parcial: o trem do GIF visita nesta ordem.
ITINERARIO = ["dados", "api", "gerador", "legado", "tema", "icones", "ui", "admin"]

MAPA_X, MAPA_Y = 86, 168
PASSO_X, PASSO_Y = 196, 40


def posicao(nome):
    for estacao, _linha, coluna, fileira in ESTACOES:
        if estacao == nome:
            return (MAPA_X + coluna * PASSO_X, MAPA_Y + fileira * PASSO_Y)
    raise KeyError(nome)


def tracejado(d, a, b, cor, largura=2):
    passos = 14
    for i in range(passos):
        if i % 2 == 0:
            x1 = a[0] + (b[0] - a[0]) * i / passos
            y1 = a[1] + (b[1] - a[1]) * i / passos
            x2 = a[0] + (b[0] - a[0]) * (i + 1) / passos
            y2 = a[1] + (b[1] - a[1]) * (i + 1) / passos
            d.line([x1, y1, x2, y2], fill=cor, width=largura)


def desenhar(acesas=(), trem=None, aviso=True):
    img = Image.new("RGB", (W, H), PAREDE)
    d = ImageDraw.Draw(img)
    # Parede de azulejos.
    for x in range(0, W + 1, 52):
        d.line([x, 0, x, H], fill=JUNTA, width=2)
    for y in range(0, H + 1, 52):
        d.line([0, y, W, y], fill=JUNTA, width=2)
    for i in range(16):
        if i % 2 == 0:
            d.rectangle([i * 52 + 3, 3, i * 52 + 49, 49], fill=AZULEJO)
    # Placa de estação em esmalte.
    d.rounded_rectangle([36, 22, 784, 102], radius=8, fill=ESMALTE,
                        outline=BRANCO, width=4)
    for px in (52, 768):
        d.ellipse([px - 5, 32, px + 5, 42], fill=(176, 190, 197))
    d.ellipse([72, 30, 136, 94], outline=VERMELHO, width=11)
    d.rectangle([60, 52, 148, 74], fill=ESMALTE)
    d.text((104, 63), "430", font=fonte(19, True), fill=BRANCO, anchor="mm")
    d.text((172, 44), "ESTAÇÃO METRÔ", font=fonte(33, True), fill=BRANCO)
    d.text((174, 80), "Cada pacote, uma estação; cada dependência, uma baldeação.",
           font=fonte(15), fill=ESMALTE_CLARO)
    # Moldura do mapa.
    d.rectangle([36, 118, 784, 372], fill=(253, 254, 254), outline=ESMALTE, width=6)
    d.text((54, 128), "MAPA DA REDE — MONOREPO DE EXEMPLO", font=fonte(14, True),
           fill=ESMALTE)
    d.text((766, 128), "12 estações", font=fonte(14), fill=CINZA, anchor="ra")
    # Baldeações tracejadas (ciclo em vermelho).
    for de, para in BALDEACOES:
        em_ciclo = {de, para} == {"auth", "sessao"}
        tracejado(d, posicao(de), posicao(para),
                  (198, 40, 40) if em_ciclo else (144, 164, 174),
                  3 if em_ciclo else 2)
    # Linhas coloridas.
    for linha, estacoes in LINHAS.items():
        pontos = [posicao(nome) for nome in estacoes]
        d.line(pontos, fill=CORES[linha], width=7, joint="curve")
    # Estações.
    for nome, linha, coluna, _fileira in ESTACOES:
        x, y = posicao(nome)
        acesa = nome in acesas
        if acesa:
            d.ellipse([x - 17, y - 17, x + 17, y + 17], fill=(255, 224, 130))
        d.ellipse([x - 11, y - 11, x + 11, y + 11], fill=BRANCO,
                  outline=(38, 50, 56), width=2)
        d.ellipse([x - 7, y - 7, x + 7, y + 7], fill=BRANCO,
                  outline=CORES[linha], width=4)
        if coluna == 3:
            d.text((x - 16, y), nome, font=fonte(15, True), fill=TINTA, anchor="rm")
        else:
            d.text((x + 16, y), nome, font=fonte(15, True), fill=TINTA, anchor="lm")
    if trem is not None:
        x, y = trem
        d.rounded_rectangle([x - 15, y - 26, x + 15, y - 12], radius=4,
                            fill=ESMALTE, outline=BRANCO, width=2)
        d.text((x, y - 19), "430", font=fonte(10, True), fill=BRANCO, anchor="mm")
    # Legenda das linhas.
    legenda = [("apps", "Linha Apps (2)"), ("ferramentas", "Linha Ferramentas (1)"),
               ("packages", "Linha Packages (8)"), ("raiz", "Linha Raiz (1)")]
    x = 54
    for linha, rotulo in legenda:
        d.line([x, 352, x + 34, 352], fill=CORES[linha], width=7)
        d.text((x + 42, 352), rotulo, font=fonte(13), fill=TINTA, anchor="lm")
        x += 48 + int(d.textlength(rotulo, font=fonte(13))) + 22
    # Faixa de avisos aos passageiros.
    if aviso:
        d.rectangle([36, 386, 784, 438], fill=AMARELO_FUNDO,
                    outline=AMARELO_BORDA, width=3)
        d.text((54, 394), "AVISOS AOS PASSAGEIROS", font=fonte(13, True),
               fill=AMARELO_TEXTO)
        d.text((54, 416),
               "Ciclo auth ⇄ sessao · órfão legado · fora dos workspaces gerador · "
               "react e zod divergentes",
               font=fonte(14), fill=TINTA)
    return img


def main():
    assets = RAIZ / "assets"
    assets.mkdir(exist_ok=True)
    desenhar(acesas=set(ITINERARIO)).save(assets / "print.png")

    quadros = []
    # O trem visita o itinerário de build, acendendo estação a estação.
    for i, nome in enumerate(ITINERARIO):
        quadros.append(desenhar(acesas=set(ITINERARIO[: i + 1]),
                                trem=posicao(nome), aviso=i >= 4))
    for i in range(4):
        # No fim, o ciclo auth ⇄ sessao pisca: é ele que bloqueia o resto.
        acesas = set(ITINERARIO) | ({"auth", "sessao"} if i % 2 == 0 else set())
        quadros.append(desenhar(acesas=acesas,
                                trem=posicao(ITINERARIO[-1]), aviso=True))
    quadros[0].save(
        assets / "demo.gif",
        save_all=True,
        append_images=quadros[1:],
        duration=420,
        loop=0,
    )
    print(f"print.png e demo.gif gerados ({len(quadros)} quadros)")


if __name__ == "__main__":
    main()
