"""Rosto com textura de foto (como os lutadores do PS2, feitos de foto dos rappers).

A foto frontal é encaixada no rosto 3D pelos marcos (olhos, nariz, cantos da boca, queixo): acha giro, inclinação,
escala e posição que melhor levam os pontos 3D aos pontos medidos na foto. Depois:
  - tira a luz da foto (gradiente largo ajustado só na pele clara), para a luz do jogo mandar;
  - devolve, para cada texel com posição P e normal N, a cor da foto e o peso (de frente para a câmera da foto);
  - devolve a máscara de barba da foto (pelo escuro na parte de baixo do rosto), que recorta a casca da barba.
"""
import math
import os

import bpy
import numpy as np

AQUI = os.path.dirname(os.path.abspath(__file__))


def carregar(arq):
    img = bpy.data.images.load(os.path.join(AQUI, 'fotos', arq), check_existing=True)
    a = np.empty(img.size[0] * img.size[1] * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    a = a.reshape(img.size[1], img.size[0], 4)[::-1, :, :3].copy()  # linha 0 = topo (como no editor de imagem)
    return a ** 2.2  # linear


def _rot(P, giro, incl):
    """Gira em z (o rosto vira para o lado) e inclina no plano da foto."""
    c, s = math.cos(giro), math.sin(giro)
    x = P[..., 0] * c - P[..., 1] * s
    y = P[..., 0] * s + P[..., 1] * c
    z = P[..., 2]
    ci, si = math.cos(incl), math.sin(incl)
    u = x * ci - z * si
    v = x * si + z * ci
    return u, v, y


def ajustar(p3, p2):
    """p3: (n,3) pontos do Blender; p2: (n,2) pixels. Devolve parâmetros e erro médio em pixels."""
    p3 = np.asarray(p3, dtype=np.float64)
    p2 = np.asarray(p2, dtype=np.float64)
    melhor = None
    for giro in np.linspace(-0.6, 0.6, 61):
        for incl in np.linspace(-0.25, 0.25, 51):
            u, v, _ = _rot(p3, giro, incl)
            # px = s*u + tx ; py = -s*v + ty  (mínimos quadrados em s, tx, ty)
            A = np.zeros((2 * len(u), 3))
            b = np.zeros(2 * len(u))
            A[0::2, 0] = u
            A[0::2, 1] = 1
            b[0::2] = p2[:, 0]
            A[1::2, 0] = -v
            A[1::2, 2] = 1
            b[1::2] = p2[:, 1]
            x, *_ = np.linalg.lstsq(A, b, rcond=None)
            err = np.sqrt(np.mean((A @ x - b) ** 2))
            if melhor is None or err < melhor[0]:
                melhor = (err, giro, incl, *x)
    err, giro, incl, s, tx, ty = melhor
    return {'giro': giro, 'incl': incl, 's': s, 'tx': tx, 'ty': ty, 'erro': err}


def amostrar(foto, prm, P, N):
    """Cor da foto em cada ponto P (H,W,3) e peso pela normal N virada para a câmera da foto."""
    u, v, _ = _rot(P, prm['giro'], prm['incl'])
    px = prm['s'] * u + prm['tx']
    py = -prm['s'] * v + prm['ty']
    h, w = foto.shape[:2]
    x0 = np.clip(np.floor(px).astype(int), 0, w - 2)
    y0 = np.clip(np.floor(py).astype(int), 0, h - 2)
    fx = np.clip(px - x0, 0, 1)[..., None]
    fy = np.clip(py - y0, 0, 1)[..., None]
    c = (foto[y0, x0] * (1 - fx) * (1 - fy) + foto[y0, x0 + 1] * fx * (1 - fy)
         + foto[y0 + 1, x0] * (1 - fx) * fy + foto[y0 + 1, x0 + 1] * fx * fy)
    # direção da câmera da foto, no espaço do Blender: o rosto olha para -y, girado
    cg, sg = math.cos(prm['giro']), math.sin(prm['giro'])
    d = np.array([-sg, -cg, 0.0])  # normal girada vira para -y (a câmera) quando N·d > 0
    frente = N @ d
    dentro = (px > 1) & (px < w - 2) & (py > 1) & (py < h - 2)
    return c, frente, dentro


def tirar_luz(foto, pele_mask):
    """Divide a foto por um gradiente quadrático de brilho ajustado só nos pixels de pele."""
    h, w = foto.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    X = xx / w - 0.5
    Y = yy / h - 0.5
    lum = foto @ np.array([0.2126, 0.7152, 0.0722])
    m = pele_mask & (lum > 1e-4)
    F = np.stack([np.ones_like(X), X, Y, X * X, Y * Y, X * Y], -1)
    coef, *_ = np.linalg.lstsq(F[m], np.log(lum[m]), rcond=None)
    luz = np.exp(F @ coef)
    alvo = np.exp(np.median(np.log(lum[m])))
    return foto * (alvo / luz)[..., None], alvo


def _lum(c):
    return c @ np.array([0.2126, 0.7152, 0.0722])


def encaixar(F, pele, m):
    """Encaixa a foto da ficha no rosto. Devolve dict com a foto sem luz, parâmetros, tom de pele e máscara do rosto."""
    img = carregar(F['arq'])
    gl = pele.vertex_groups['mh_labios'].index
    lab_v = [v.co for v in pele.data.vertices if any(g.group == gl and g.weight > 0.5 for g in v.groups)]
    bocaD = min(lab_v, key=lambda c: c.x)  # canto direito dele (x<0) = esquerda da foto
    bocaE = max(lab_v, key=lambda c: c.x)
    oe = m['olhos']
    p3 = [tuple(c) for c in (oe[0], oe[1], m['nariz'], bocaD, bocaE, m['queixo'])]
    p2 = [F['olhos'][0], F['olhos'][1], F['nariz'], F['boca'][0], F['boca'][1], F['queixo']]
    prm = ajustar(p3, p2)
    print('foto: giro %.2f incl %.2f escala %.0f px/m erro %.1f px' % (prm['giro'], prm['incl'], prm['s'], prm['erro']))
    hh, ww = img.shape[:2]
    yy, xx = np.mgrid[0:hh, 0:ww]
    ex, ey, rx, ry = F['rosto']
    mk = np.clip((1 - (((xx - ex) / rx) ** 2 + ((yy - ey) / ry) ** 2)) * 4, 0, 1).astype(np.float32)
    lum = _lum(img)
    pele_f = (mk > 0.5) & (lum > np.percentile(lum[mk > 0.5], 45))
    imgL, alvo = tirar_luz(img, pele_f)
    return {'img': imgL, 'prm': prm, 'alvo': alvo, 'mk': np.repeat(mk[..., None], 3, -1),
            'tom': np.median(imgL[pele_f], axis=0)}


def barba_foto(enc, P, N):
    """(pelo, visível): onde a foto mostra barba (escuro no rosto) e o quanto o ponto aparece de frente na foto."""
    c, frente, dentro = amostrar(enc['img'], enc['prm'], P, N)
    mk = amostrar(enc['mk'], enc['prm'], P, N)[0][..., 0]
    lum_r = _lum(c) / enc['alvo']
    pelo = np.clip((0.62 - lum_r) / 0.2, 0, 1) * mk * dentro
    t = np.clip((frente - 0.2) / 0.3, 0, 1)
    vis = t * t * (3 - 2 * t) * mk * dentro
    return pelo, vis
