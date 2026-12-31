"""Marcos do rosto medidos na malha (coordenadas do Blender: z para cima, rosto olhando para -y)."""
import numpy as np
from mathutils import Vector


def marcos(pele, olhos):
    vs = [v.co.copy() for v in olhos.data.vertices]
    oe = [Vector(np.mean([v[:] for v in vs if (v.x > 0) == (k == 1)], axis=0)) for k in (0, 1)]  # direito (x<0), esquerdo
    zo = (oe[0].z + oe[1].z) / 2
    cab = [v.co for v in pele.data.vertices if v.co.z > zo - 0.16]
    nariz = min((c for c in cab if abs(c.x) < 0.012 and zo - 0.08 < c.z < zo), key=lambda c: c.y)
    queixo = min((c for c in cab if abs(c.x) < 0.012 and c.y < nariz.y + 0.06 and c.z < nariz.z - 0.03), key=lambda c: c.z)
    cy_cab = float(np.mean([c.y for c in cab if c.z > zo]))
    m = {'olhos': oe, 'zo': zo, 'nariz': nariz.copy(), 'queixo': queixo.copy(), 'cy_cab': cy_cab}
    m.update(perfil(pele, m))
    return m


def perfil(pele, m):
    """Pontos do perfil do meio do rosto (a frente de cada fatia de z) e da orelha:
    sn = base do nariz, sto = linha da boca, dobra = dobra embaixo do lábio de baixo, boca_w = meia largura da boca,
    orelha_y = frente da orelha, lobo = (x, y, z) do lóbulo esquerdo (o direito é o espelho)."""
    co = np.array([v.co[:] for v in pele.data.vertices])
    nz, qz, nz_y = m['nariz'].z, m['queixo'].z, m['nariz'].y
    meio = co[(np.abs(co[:, 0]) < 0.004) & (co[:, 1] < m['cy_cab']) & (co[:, 2] > qz) & (co[:, 2] < nz)]
    zs = np.arange(qz + 0.004, nz, 0.001)
    fr = np.array([meio[np.abs(meio[:, 2] - z) < 0.0018, 1].min() if (np.abs(meio[:, 2] - z) < 0.0018).any() else np.nan
                   for z in zs])
    # fatia sem vértice da frente (só de dentro da narina ou da boca) não conta
    viz = np.array([np.nanmedian(fr[max(0, i - 3):i + 4]) for i in range(len(fr))])
    fr[fr > viz + 0.004] = np.nan

    def recuo(lo, hi):  # ponto mais para dentro (maior y) da frente entre lo e hi
        k = (zs > lo) & (zs < hi) & ~np.isnan(fr)
        return float(zs[k][np.argmax(fr[k])])

    def saliente(lo, hi):
        k = (zs > lo) & (zs < hi) & ~np.isnan(fr)
        return float(zs[k][np.argmin(fr[k])])
    # descendo pelo perfil: base do nariz, lábio de cima (saliente), boca (recuo), lábio de baixo, dobra do queixo
    sn = recuo(nz - 0.022, nz - 0.004)
    labio_sup = saliente(sn - 0.02, sn - 0.004)
    sto = recuo(labio_sup - 0.014, labio_sup - 0.002)
    labio_inf = saliente(sto - 0.012, sto - 0.001)
    dobra = recuo(labio_inf - 0.018, labio_inf - 0.003)
    gl = pele.vertex_groups['mh_labios'].index
    lab = np.array([any(g.group == gl and g.weight > 0.5 for g in v.groups) for v in pele.data.vertices])
    boca_w = float(np.abs(co[lab, 0]).max())
    # a dobra embaixo do lábio some quando o queixo é recuado: o fim do grupo de lábio do MakeHuman no meio é mais firme
    fim_labio = co[lab & (np.abs(co[:, 0]) < 0.004) & (co[:, 1] < nz_y + 0.03), 2]
    if len(fim_labio):
        dobra = float(fim_labio.min())
    zo = m['zo']
    lado = co[(co[:, 0] > 0) & (co[:, 2] > zo - 0.07) & (co[:, 2] < zo + 0.04)]
    xm = lado[:, 0].max()
    ore = lado[lado[:, 0] > xm - 0.012]
    lobo = ore[ore[:, 2] < ore[:, 2].min() + 0.008].mean(0)
    r = {'sn': sn, 'sto': sto, 'dobra': dobra, 'boca_w': boca_w, 'orelha_y': float(ore[:, 1].min()),
         'lobo': tuple(float(v) for v in lobo)}
    print('perfil', {k: (round(v, 4) if isinstance(v, float) else tuple(round(x, 4) for x in v)) for k, v in r.items()})
    return r


def _snp(x, a, b):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def na_barba_np(P, m, barba=None):
    """Barba cheia do jeito dele (fotos do sofá, do grafite e do xadrez), para qualquer forma (..., 3):
    bigode da base do nariz até a borda do lábio, descendo pelos cantos da boca até o queixo; queixo e embaixo
    do queixo cheios; bochecha limpa acima de uma linha que sai do canto da boca e desce até a mandíbula;
    na lateral, faixa ao longo da mandíbula que sobe numa costeleta fina na frente da orelha."""
    b = barba or {}
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    zo, qz = m['zo'], m['queixo'].z
    sn, sto, dobra, w = m['sn'], m['sto'], m['dobra'], m['boca_w']
    ax = np.abs(x)
    oy = m['orelha_y']
    # recuo: 0 na frente do rosto, 1 chegando na orelha
    rec = _snp(y, -0.11 if 'rec0' not in b else b['rec0'], oy - 0.016)
    # linha de cima da barba
    topo_bigode = sn + b.get('sobe_nariz', 0.0018)  # o bigode dele começa colado no nariz
    # o bigode passa um pouco do canto da boca e desce por ele até o queixo; dali a linha da bochecha
    # vai para fora quase reta e sobe no lado do rosto (a barba cobre a mandíbula inteira)
    canto = _snp(ax, w + 0.002, w + 0.012)
    bochecha = sto - b.get('bochecha', 0.006) + b.get('lado', 0.011) * _snp(ax, w + 0.012, w + 0.036)
    bochecha = bochecha + b.get('subida', 0.02) * rec  # perto da orelha a faixa da mandíbula é mais alta
    linha = topo_bigode * (1 - canto) + bochecha * canto
    # costeleta: faixa estreita logo na frente da orelha, até a altura do olho
    cost = _snp(y, oy - 0.02, oy - 0.013) * (1 - _snp(y, oy - 0.003, oy + 0.001))
    linha = np.maximum(linha, (zo - b.get('costeleta', 0.012)) * cost + (1 - cost) * -9)
    r = _snp(linha - z, -0.0015, 0.0025)
    # embaixo: no meio vai até a garganta; nos lados segue a mandíbula (o pescoço do lado fica limpo)
    baixo = qz - b.get('pescoco', 0.035) + (b.get('pescoco', 0.035) + 0.03) * rec * _snp(ax, 0.03, 0.05)
    r = r * _snp(z, baixo, baixo + 0.012)
    r = r * (y < oy - 0.001)  # nada atrás da orelha
    return r


def no_labio(P, m):
    """1 na parte vermelha dos lábios (onde não nasce pelo), 0 fora."""
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    sn, sto, dobra, w = m['sn'], m['sto'], m['dobra'], m['boca_w']
    topo = sn - 0.0085 - 0.004 * _snp(np.abs(x), 0.0, w)  # borda do lábio de cima (desce para o canto)
    base = dobra + 0.0025 + 0.006 * _snp(np.abs(x), 0.0, w)
    return (_snp(topo - z, -0.0008, 0.0008) * _snp(z - base, -0.0008, 0.0008)
            * (1 - _snp(np.abs(x), w - 0.003, w + 0.001)) * (y < m['nariz'].y + 0.045))  # só na frente do rosto
