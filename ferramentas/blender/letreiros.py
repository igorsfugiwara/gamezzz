"""Gera as máscaras de texto das estampas e fardas (PNG em tons de cinza: branco = tinta).

Roda com o python do sistema (precisa do PIL), não no Blender:
    python3 ferramentas/blender/letreiros.py
A pintura (pintura.py) projeta cada máscara no peito ou nas costas pela posição 3D.
"""
import os

from PIL import Image, ImageDraw, ImageFont

AQUI = os.path.dirname(os.path.abspath(__file__))
SAIDA = os.path.join(AQUI, 'estampas')
FONTES = '/usr/share/fonts/truetype/noto/'

# nome do arquivo: (texto, fonte, altura da letra em px)
TEXTOS = {
    'policia': ('POLÍCIA', 'NotoSans-CondensedBlack.ttf', 200),
    'gcm': ('GCM', 'NotoSans-CondensedBlack.ttf', 200),
    'choque': ('CHOQUE', 'NotoSans-CondensedBlack.ttf', 200),
    'escombro': ('ESCOMBRO', 'NotoSans-ExtraCondensedBlack.ttf', 200),
    'escombro_gotico': ('Escombro', 'NotoSerif-Black.ttf', 200),
    'hc': ('HC', 'NotoSans-Black.ttf', 200),
}


def letreiro(texto, fonte, alt):
    f = ImageFont.truetype(os.path.join(FONTES, fonte), alt)
    x0, y0, x1, y1 = f.getbbox(texto)
    m = alt // 8
    im = Image.new('L', (x1 - x0 + 2 * m, y1 - y0 + 2 * m), 0)
    ImageDraw.Draw(im).text((m - x0, m - y0), texto, fill=255, font=f)
    return im


def raio(w=220, h=420):
    """Raio de estampa de banda (zigue-zague cheio)."""
    im = Image.new('L', (w, h), 0)
    pts = [(0.62, 0.0), (0.18, 0.55), (0.46, 0.55), (0.3, 1.0), (0.86, 0.38), (0.56, 0.38), (0.78, 0.0)]
    ImageDraw.Draw(im).polygon([(x * w, y * h) for x, y in pts], fill=255)
    return im


def distintivo(w=300, h=360):
    """Distintivo genérico da farda: escudo com uma estrela vazada no meio (nenhum brasão de verdade)."""
    import math
    im = Image.new('L', (w, h), 0)
    d = ImageDraw.Draw(im)
    esc = [(0.06, 0.04), (0.94, 0.04), (0.94, 0.5), (0.5, 0.98), (0.06, 0.5)]
    d.polygon([(x * w, y * h) for x, y in esc], fill=255)
    cx, cy, R, r = 0.5 * w, 0.43 * h, 0.27 * w, 0.11 * w
    est = [(cx + (R if k % 2 == 0 else r) * math.sin(math.pi * k / 5), cy - (R if k % 2 == 0 else r) * math.cos(math.pi * k / 5))
           for k in range(10)]
    d.polygon(est, fill=0)
    return im


if __name__ == '__main__':
    os.makedirs(SAIDA, exist_ok=True)
    for nome, (t, f, a) in TEXTOS.items():
        im = letreiro(t, f, a)
        im.save(os.path.join(SAIDA, nome + '.png'))
        print(nome, im.size)
    raio().save(os.path.join(SAIDA, 'raio.png'))
    distintivo().save(os.path.join(SAIDA, 'distintivo.png'))
    print('raio')
