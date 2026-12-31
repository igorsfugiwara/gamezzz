"""Texturas pintadas (estilo lutador de PS2): a sombra é "assada" na pele e na roupa e a pintura vai por cima.

1. No Blender (Cycles) assa: oclusão (AO), cavidade (pointiness), posição e normal de cada texel, e qual peça é dona dele.
2. Em numpy pinta, usando a posição 3D de cada texel: tom de pele com variação, lábio, sobrancelha, barba,
   cabeça raspada, meia listrada; roupa com trama, estampa e sola do tênis; olho com íris.
3. Salva JPG (cor) em modelos/ e devolve o dicionário de texturas para o JSON do boneco.
"""
import math
import os

import bpy
import numpy as np
from mathutils import Vector

RES = 2048


# ─── cozimento ───────────────────────────────────────────

def _img(nome, res=RES, flt=True):
    if nome in bpy.data.images:
        bpy.data.images.remove(bpy.data.images[nome])
    return bpy.data.images.new(nome, res, res, alpha=True, float_buffer=flt)


def _mat_bake(obj, img, emissao=None):
    """Material só para assar: nó de imagem ativo (alvo) e, se pedido, emissão com um campo (posição, normal...)."""
    m = bpy.data.materials.new('bake_' + obj.name)
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    tx = nt.nodes.new('ShaderNodeTexImage')
    tx.image = img
    nt.nodes.active = tx
    if emissao is None:
        bsdf = nt.nodes.new('ShaderNodeBsdfDiffuse')
        nt.links.new(bsdf.outputs[0], out.inputs[0])
    else:
        em = nt.nodes.new('ShaderNodeEmission')
        emissao(nt, em)
        nt.links.new(em.outputs[0], out.inputs[0])
    obj.data.materials.clear()
    obj.data.materials.append(m)
    return m


def _campo_geo(saida, escala, desloc):
    def f(nt, em):
        g = nt.nodes.new('ShaderNodeNewGeometry')
        mp = nt.nodes.new('ShaderNodeVectorMath')
        mp.operation = 'MULTIPLY_ADD'
        mp.inputs[1].default_value = escala
        mp.inputs[2].default_value = desloc
        nt.links.new(g.outputs[saida], mp.inputs[0])
        nt.links.new(mp.outputs[0], em.inputs[0])
    return f


def _cor_fixa(c):
    def f(nt, em):
        em.inputs[0].default_value = (c[0], c[1], c[2], 1)
    return f


def _assar(objs, img, tipo, emissao=None, amostras=1):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = amostras
    sc.render.bake.margin = 6
    sc.render.bake.use_clear = True
    for k, o in enumerate(objs):
        em = emissao(o) if callable(emissao) and emissao.__code__.co_argcount == 1 else emissao
        _mat_bake(o, img, em)
        bpy.ops.object.select_all(action='DESELECT')
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        sc.render.bake.use_clear = k == 0
        bpy.ops.object.bake(type=tipo)
    a = np.empty(RES * RES * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(RES, RES, 4)  # linha 0 = v 0 (baixo da imagem)


# ─── ruído e ajudas ──────────────────────────────────────

def _ruido3(P, escala, sem=0):
    """Ruído de valor 3D barato (soma de senos rodados), em -1..1."""
    rng = np.random.default_rng(sem)
    acc = np.zeros(P.shape[:2], dtype=np.float32)
    for _ in range(6):
        d = rng.normal(size=3)
        d /= np.linalg.norm(d)
        f = escala * (0.7 + rng.random() * 0.6)
        acc += np.sin((P @ d) * f + rng.random() * 6.28)
    return acc / 6 * 1.6


def _suave(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def _hex(c):
    c = c.lstrip('#')
    return np.array([int(c[i:i + 2], 16) / 255 for i in (0, 2, 4)], dtype=np.float32) ** 2.2  # linear


def _salvar(rgb, nome, pasta, alfa=None):
    img = _img('saida_' + nome, flt=False)
    a = np.ones((RES, RES, 4), dtype=np.float32)
    a[..., :3] = np.clip(rgb, 0, 1) ** (1 / 2.2)
    if alfa is not None:
        a[..., 3] = alfa
    img.pixels.foreach_set(a.ravel())
    sc = bpy.context.scene
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    sc.render.image_settings.file_format = 'JPEG' if nome.endswith('.jpg') else 'PNG'
    sc.render.image_settings.color_mode = 'RGBA' if alfa is not None and nome.endswith('.png') else 'RGB'
    sc.render.image_settings.quality = 88
    img.save_render(os.path.join(pasta, nome), scene=sc)
    return nome


def _mascara_faces(obj, grupo):
    """Máscara (RES x RES) das faces cujos vértices estão todos no grupo (ou na soma dos grupos), rasterizada no UV."""
    grupos = [grupo] if isinstance(grupo, str) else list(grupo)
    gis = {obj.vertex_groups[g].index for g in grupos if g in obj.vertex_groups}
    if not gis:
        return np.zeros((RES, RES), dtype=np.float32)
    dentro = np.zeros(len(obj.data.vertices), dtype=bool)
    for v in obj.data.vertices:
        dentro[v.index] = sum(g.weight for g in v.groups if g.group in gis) > 0.5
    uv = obj.data.uv_layers.active.data
    m = np.zeros((RES, RES), dtype=np.float32)
    yy, xx = np.mgrid[0:RES, 0:RES]
    for p in obj.data.polygons:
        if not all(dentro[i] for i in p.vertices):
            continue
        pts = np.array([uv[li].uv[:] for li in p.loop_indices]) * RES
        x0, y0 = np.floor(pts.min(0)).astype(int)
        x1, y1 = np.ceil(pts.max(0)).astype(int) + 1
        x0, y0 = max(x0, 0), max(y0, 0)
        sub_x, sub_y = xx[y0:y1, x0:x1] + 0.5, yy[y0:y1, x0:x1] + 0.5
        dentro_p = np.ones_like(sub_x, dtype=bool)
        n = len(pts)
        sinal = None
        for i in range(n):
            a, b = pts[i], pts[(i + 1) % n]
            c = (b[0] - a[0]) * (sub_y - a[1]) - (b[1] - a[1]) * (sub_x - a[0])
            s = c >= 0
            if sinal is None:
                sinal = np.sign(np.sum(c))
            dentro_p &= (c * sinal) >= -1e-9
        m[y0:y1, x0:x1] = np.maximum(m[y0:y1, x0:x1], dentro_p.astype(np.float32))
    return m


def _borrar(m, r=3):
    """Desfoque de caixa separável (r em pixels), para bordas macias."""
    k = 2 * r + 1
    c = np.cumsum(np.pad(m, ((0, 0), (r + 1, r)), mode='edge'), axis=1)
    m = (c[:, k:] - c[:, :-k]) / k
    c = np.cumsum(np.pad(m, ((r + 1, r), (0, 0)), mode='edge'), axis=0)
    return (c[k:] - c[:-k]) / k


def _polilinha(X, Z, pts, n=6):
    """Distância de cada ponto (X, Z) até a polilinha pts [(x, z)...] (densificada) e o parâmetro 0..1 do mais perto."""
    pts = np.array(pts, dtype=np.float32)
    dens = [pts[0]]
    for a, b in zip(pts[:-1], pts[1:]):
        for k in range(1, n + 1):
            dens.append(a + (b - a) * k / n)
    pts = np.array(dens)
    best = np.full(X.shape, 9.0, np.float32)
    tb = np.zeros(X.shape, np.float32)
    m = len(pts) - 1
    for i in range(m):
        ax, az = pts[i]
        dx, dz = pts[i + 1] - pts[i]
        L2 = max(dx * dx + dz * dz, 1e-12)
        t = np.clip(((X - ax) * dx + (Z - az) * dz) / L2, 0, 1)
        d = np.hypot(X - (ax + t * dx), Z - (az + t * dz))
        k = d < best
        best = np.where(k, d, best)
        tb = np.where(k, (i + t) / m, tb)
    return best, tb


def _rugas(P, Nn, M, cfg, nw):
    """Escuro (vinco) e claro (volume ao lado) do rosto: bigode chinês, olheira, pé de galinha, testa,
    dobra do queixo, bochecha funda e maçã. Tudo na projeção de frente (x, z), só na pele virada para a frente."""
    esc = np.zeros(P.shape[:2], np.float32)
    claro = np.zeros(P.shape[:2], np.float32)
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    ax = np.abs(x)
    sel = (y < M['nariz'].y + 0.07) & (Nn[..., 1] < -0.1) & (z > M['queixo'].z - 0.02) & (z < M['zo'] + 0.07)
    iy, ix = np.nonzero(sel)
    X, Z, Y = ax[iy, ix], z[iy, ix], y[iy, ix]
    e = np.zeros(len(X), np.float32)
    c = np.zeros(len(X), np.float32)
    sn, sto, dobra, w, zo = M['sn'], M['sto'], M['dobra'], M['boca_w'], M['zo']
    ox = float(np.mean([abs(o.x) for o in M['olhos']]))
    oz = float(np.mean([o.z for o in M['olhos']]))
    k = cfg.get('nasolabial', 0.0)
    if k:
        linha = [(nw + 0.001, sn + 0.007), (nw + 0.006, sn - 0.001), (w + 0.003, sto + 0.003),
                 (w + 0.0065, sto - 0.007), (w + 0.0075, sto - 0.017 - 0.006 * k)]
        d, t = _polilinha(X, Z, linha)
        xc = np.interp(t, np.linspace(0, 1, len(linha)), [p[0] for p in linha])
        forca = k * (1 - 0.6 * _suave(t, 0.5, 1.0))
        e += np.exp(-(d / (0.0016 + 0.0012 * k)) ** 2) * forca * 0.55
        fora = X > xc
        c += np.exp(-((d - 0.0045) / 0.003) ** 2) * fora * forca * 0.18  # a bochecha que dobra por cima
        e += np.exp(-((d - 0.0035) / 0.003) ** 2) * (~fora) * forca * 0.12  # sombra do lado da boca
    k = cfg.get('queixo', 0.0)
    if k:
        d, t = _polilinha(X, Z, [(0.0, dobra - 0.0045), (0.008, dobra - 0.004), (0.015, dobra - 0.001)])
        e += np.exp(-(d / 0.002) ** 2) * k * 0.35
    k = cfg.get('olheira', 0.0)
    if k:
        dd = ((X - ox - 0.002) / 0.016) ** 2 + ((Z - (oz - 0.014)) / 0.0075) ** 2
        e += np.exp(-dd * 1.6) * k * 0.3
        d, t = _polilinha(X, Z, [(ox - 0.013, oz - 0.0105), (ox, oz - 0.0145), (ox + 0.015, oz - 0.0135)])
        e += np.exp(-(d / 0.0011) ** 2) * k * 0.3
    k = cfg.get('pes_galinha', 0.0)
    if k:
        for ang in (-0.5, -0.1, 0.3):
            a0 = (ox + 0.021, oz + 0.001)
            a1 = (a0[0] + 0.012 * np.cos(ang), a0[1] + 0.012 * np.sin(ang))
            d, t = _polilinha(X, Z, [a0, a1])
            e += np.exp(-(d / 0.0007) ** 2) * k * 0.35 * (1 - t)
    k = cfg.get('testa', 0.0)
    if k:
        for j in range(3):
            zl = oz + 0.031 + j * 0.0085 + 0.0012 * np.sin(X * 95 + j)
            e += np.exp(-((Z - zl) / 0.0008) ** 2) * (1 - _suave(X, 0.028, 0.045)) * k * 0.3
    k = cfg.get('bochecha_funda', 0.0)
    if k:
        dd = ((X - (w + 0.024)) / 0.017) ** 2 + ((Z - (sto + 0.013)) / 0.022) ** 2
        e += np.exp(-dd * 1.4) * k * 0.28
    k = cfg.get('macas', 0.0)
    if k:
        dd = ((X - (ox + 0.008)) / 0.016) ** 2 + ((Z - (oz - 0.03)) / 0.011) ** 2
        c += np.exp(-dd * 1.5) * k * 0.12
    k = cfg.get('fundo_olho', 0.0)
    if k:  # órbita funda: sombra em volta do olho, mais em cima (pálpebra caída)
        dd = ((X - ox) / 0.02) ** 2 + ((Z - (oz + 0.002)) / 0.014) ** 2
        e += np.exp(-dd * 1.2) * k * 0.22
    esc[iy, ix] = np.clip(e, 0, 0.8)
    claro[iy, ix] = np.clip(c, 0, 0.4)
    return esc, claro


def _mascara_png(nome):
    """Máscara de estampas/ (linha 0 = topo), em 0..1."""
    arq = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'estampas', nome + '.png')
    img = bpy.data.images.load(arq, check_existing=True)
    a = np.empty(img.size[0] * img.size[1] * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(img.size[1], img.size[0], 4)[::-1, :, 0].copy()


def _decalque(mk, U, V):
    """Amostra a máscara em (U, V) 0..1 (V = 0 no topo); fora dela, 0."""
    h, w = mk.shape
    dentro = (U >= 0) & (U < 1) & (V >= 0) & (V < 1)
    xi = np.clip((U * w).astype(int), 0, w - 1)
    yi = np.clip((V * h).astype(int), 0, h - 1)
    return np.where(dentro, mk[yi, xi], 0.0)


# ─── pintura ─────────────────────────────────────────────

def _pintar_bone(quem, ficha, bone, M, pasta):
    """Boné preto de sarja: costura dos gomos, botão, debrum da aba, estampa na frente e o avesso da aba."""
    cfg = ficha.get('bone', {})
    pos = _assar([bone], _img('posB'), 'EMIT', _campo_geo('Position', (0.5, 0.5, 0.5), (0.5, 0.5, 0.0)))
    nor = _assar([bone], _img('norB'), 'EMIT', _campo_geo('Normal', (0.5, 0.5, 0.5), (0.5, 0.5, 0.5)))[..., :3] * 2 - 1
    ao = _assar([bone], _img('aoB'), 'AO', amostras=32)[..., 0]
    P = (pos[..., :3] - np.array([0.5, 0.5, 0.0])) / 0.5
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    cy, zo = M['cy_cab'], M['zo']
    cor = np.broadcast_to(_hex(cfg.get('cor', '#141316')), P.shape).copy()
    cor *= (1 + _ruido3(P * np.array([1, 1, 1]), 3000, 31) * 0.06 + _ruido3(P, 90, 32) * 0.05)[..., None]
    # gomos: costuras saindo do topo (6 gomos) e a costura da faixa
    ang = np.arctan2(x, -(y - cy))
    costura = 1 - _suave(np.abs(np.sin(ang * 3)), 0.0, 0.04)
    cor *= (1 - costura[..., None] * 0.35)
    import cabeca
    A = cabeca.ANEL
    if A:
        c0 = A['c0']
        an = A['anel']
        th_a = np.arctan2(an[:, 0] - c0[0], -(an[:, 1] - c0[1]))
        o = np.argsort(th_a)
        th_a, r_a, z_a = th_a[o], np.hypot(an[o, 0] - c0[0], an[o, 1] - c0[1]), an[o, 2]
        th = np.arctan2(x - c0[0], -(y - c0[1]))
        per = lambda v: np.concatenate([v[-1:], v, v[:1]])  # noqa: E731
        thp = np.concatenate([th_a[-1:] - 2 * np.pi, th_a, th_a[:1] + 2 * np.pi])
        r_t = np.interp(th, thp, per(r_a))
        z_t = np.interp(th, thp, per(z_a))
        h_faixa = z - z_t  # altura sobre a borda
        aba = (np.hypot(x - c0[0], y - c0[1]) > r_t + 0.004) & (h_faixa < 0.012) & (np.abs(th) < 1.6)
    else:
        h_faixa = np.zeros_like(z)
        aba = ((nor[..., 2] > 0.75) | (nor[..., 2] < -0.75)) & (y < cy - 0.06)
    forma = cfg.get('forma', 'bone')
    if forma == 'bone':
        pass
    else:  # quepe e capacete não têm gomos: desfaz a costura pintada acima
        cor = np.broadcast_to(_hex(cfg.get('cor', '#141316')), P.shape).copy()
        cor *= (1 + _ruido3(P, 3000, 31) * 0.04 + _ruido3(P, 90, 32) * 0.04)[..., None]
    if cfg.get('aba_cor'):
        cor[aba] = _hex(cfg['aba_cor'])
    if cfg.get('faixa'):  # faixa colorida do quepe
        fx = (~aba) & (h_faixa > 0.003) & (h_faixa < 0.03)
        cor[fx] = _hex(cfg['faixa'])
    if cfg.get('emblema'):  # emblema dourado na frente (genérico: escudo com estrela)
        ze = cfg.get('emblema_z', 0.02)
        fr = (~aba) & (nor[..., 1] < -0.5)
        u, v = x, h_faixa - ze
        larg = 0.011 * (1 - _suave(-v, 0.002, 0.014) * 0.85)
        esc = (np.abs(u) < larg) & (v < 0.011) & (v > -0.016) & fr
        cor[esc] = _hex(cfg['emblema'])
        miolo = esc & (np.abs(u) < larg - 0.002) & (v < 0.009) & (v > -0.013)
        cor[miolo] = _hex(cfg.get('emblema_miolo', '#1d2340'))
    if cfg.get('aba_baixo'):
        mb = aba & (nor[..., 2] < -0.5)
        cor[mb] = _hex(cfg['aba_baixo'])
        fl = cfg.get('aba_flores')
        if fl:  # avesso da aba estampado: flor vermelha com folha verde em fundo escuro (o boné do Henrique)
            cel = fl.get('cel', 0.017)
            gx, gy = x / cel, y / cel
            ix, iy = np.floor(gx), np.floor(gy)
            flor, miolo, folha, petala = (np.zeros_like(x) for _ in range(4))
            hs = lambda a, b, c: (lambda h: h - np.floor(h))(np.sin(a * 127.1 + b * 311.7 + c) * 43758.5453)  # noqa: E731
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    cx, cy2 = ix + dx, iy + dy
                    h1, h2, h3 = hs(cx, cy2, 0.0), hs(cx, cy2, 1.7), hs(cx, cy2, 3.1)
                    px_, py_ = cx + 0.2 + 0.6 * h1 - gx, cy2 + 0.2 + 0.6 * h2 - gy
                    d = np.hypot(px_, py_)
                    th = np.arctan2(py_, px_) + h3 * 6.28
                    rr = 0.3 * (0.72 + 0.28 * np.cos(5 * th))
                    f = _suave(rr - d, 0.0, 0.03)
                    flor = np.maximum(flor, f)
                    petala = np.maximum(petala, f * _suave(d, 0.08, rr * 0.9))
                    miolo = np.maximum(miolo, _suave(0.07 - d, 0.0, 0.02))
                    for k_f, ang in ((0, h3 * 6.28), (1, h3 * 6.28 + 2.4)):
                        fx_, fy_ = px_ + 0.4 * np.cos(ang), py_ + 0.4 * np.sin(ang)
                        u_ = fx_ * np.cos(ang) + fy_ * np.sin(ang)
                        v_ = -fx_ * np.sin(ang) + fy_ * np.cos(ang)
                        folha = np.maximum(folha, _suave(1 - (u_ / 0.24) ** 2 - (v_ / 0.1) ** 2, 0.0, 0.2))
            c = cor[mb]
            verde = _hex(fl.get('folha', '#46b456')) * (1 + _ruido3(P, 700, 34)[mb][..., None] * 0.12)
            verm = _hex(fl.get('flor', '#e0383a'))
            c = np.where((folha[mb] > 0.5)[..., None], verde, c)
            c = np.where((flor[mb] > 0.5)[..., None], verm * (1 - 0.35 * petala[mb][..., None]), c)
            c = np.where((miolo[mb] > 0.5)[..., None], _hex(fl.get('miolo', '#e0b43a')), c)
            cor[mb] = c
    # estampa na frente da copa (centro em x=0, na altura do meio da frente)
    zf = cfg.get('z_estampa', zo + cfg.get('testa', 0.032) + 0.034)
    frente = (~aba) & (nor[..., 1] < -0.45) & (h_faixa > 0.002)
    u, v = x, z - zf
    est = cfg.get('estampa')
    if est == 'escudo':  # escudo genérico prateado com uma faixa no meio
        larg = 0.021 * (1 - _suave(-v, 0.004, 0.026) * 0.9)
        esc = _suave(larg - np.abs(u), 0.0, 0.0012) * _suave(0.019 - v, 0.0, 0.0012) * _suave(v + 0.028, 0.0, 0.0012)
        borda = esc * (1 - _suave(larg - 0.0025 - np.abs(u), 0.0, 0.001) * _suave(0.0165 - v, 0.0, 0.001)
                       * _suave(v + 0.0245, 0.0, 0.001))
        faixa = esc * _suave(0.003 - np.abs(v - 0.004), 0.0, 0.0008)
        cor = np.where((frente & (esc > 0.5))[..., None], _hex('#3a3a3e'), cor)
        cor = np.where((frente & ((borda > 0.5) | (faixa > 0.5)))[..., None], _hex('#cfcfd2'), cor)
    elif est == 'verde':  # figura verde no meio e traços brancos dos lados (estampa de banda)
        cab = _suave(1 - ((u / 0.013) ** 2 + ((v - 0.002) / 0.017) ** 2), 0.0, 0.08)
        olho = _suave(1 - (((np.abs(u) - 0.005) / 0.004) ** 2 + ((v - 0.004) / 0.0025) ** 2), 0.0, 0.1)
        cor = np.where((frente & (cab > 0.5))[..., None], _hex('#5fbf6a') * (1 + _ruido3(P, 900, 33)[..., None] * 0.1), cor)
        cor = np.where((frente & (cab > 0.5) & (olho > 0.5))[..., None], _hex('#101a12'), cor)
        letra = (1 - _suave(np.abs(np.sin(u * 900)), 0.0, 0.35)) * _suave(0.009 - np.abs(v - 0.006), 0.0, 0.001)
        letra *= _suave(np.abs(u), 0.017, 0.019) * (1 - _suave(np.abs(u), 0.04, 0.042))
        cor = np.where((frente & (letra > 0.5))[..., None], _hex('#e6e2da'), cor)
    k_ao = 0.25 + 0.75 * np.clip(ao, 0, 1) ** 1.2
    if cfg.get('aba_flores') and cfg.get('aba_baixo'):  # o avesso estampado fica sempre embaixo da cabeça: sombra leve
        mb = aba & (nor[..., 2] < -0.5)
        k_ao[mb] = 0.9 + 0.1 * np.clip(ao[mb], 0, 1)
    cor *= k_ao[..., None]
    return _salvar(cor, f'{quem}-bone.jpg', pasta)


def pintar(quem, ficha, pecas, pasta):
    obj = {p['parte']: p['obj'] for p in pecas}
    pele, olhos = obj['pele'], obj['olhos'] if 'olhos' in obj else obj.get('olho')
    roupas = [p['obj'] for p in pecas if p.get('textura') == 'roupa']
    todos = [p['obj'] for p in pecas]
    texturas = {}

    # marcos do rosto (coordenadas do Blender: z para cima, rosto para -y)
    from marcos import marcos
    M = marcos(pele, olhos)
    oe, zo, nariz, queixo, cy_cab = M['olhos'], M['zo'], M['nariz'], M['queixo'], M['cy_cab']
    print('marcos', 'olhos', [tuple(round(x, 3) for x in o) for o in oe], 'nariz', tuple(round(x, 3) for x in nariz), 'queixo', tuple(round(x, 3) for x in queixo))

    # ─── pele ───
    # sombra só de perto (dobra, orelha, olho, dedo, barra da manga): de longe o braço em pose A ficava escuro
    # por causa do tronco e da camiseta, e a mão (longe deles) saía bem mais clara que o antebraço
    if bpy.context.scene.world is None:  # sem mundo o Cycles não tem onde guardar a distância da sombra
        bpy.context.scene.world = bpy.data.worlds.new('mundo')
    mundo = bpy.context.scene.world
    dist0 = mundo.light_settings.distance
    print('distância da sombra (antes):', dist0)
    if mundo:
        mundo.light_settings.distance = 0.07
    # barba clara: os fios não fazem sombra na pele (o lábio no meio da barba saía escuro, como um buraco)
    sem_pelo = [o for o in (obj.get('barba'),) if o is not None and ficha.get('ao_sem_pelo')]
    for o in sem_pelo:
        o.hide_render = True
    ao = _assar(todos and [pele], _img('ao'), 'AO', amostras=48)[..., 0]
    for o in sem_pelo:
        o.hide_render = False
    if mundo:
        mundo.light_settings.distance = dist0
    # AO só da pele não vê a roupa: assa de novo com a roupa na cena (ela já está, o AO do Cycles enxerga todo mundo)
    pos = _assar([pele], _img('pos'), 'EMIT', _campo_geo('Position', (0.5, 0.5, 0.5), (0.5, 0.5, 0.0)))[..., :3]
    P = (pos - np.array([0.5, 0.5, 0.0])) / 0.5
    nor = _assar([pele], _img('nor'), 'EMIT', _campo_geo('Normal', (0.5, 0.5, 0.5), (0.5, 0.5, 0.5)))[..., :3]
    Nn = nor * 2 - 1
    cav = _assar([pele], _img('cav'), 'EMIT', lambda nt, em: nt.links.new(nt.nodes.new('ShaderNodeNewGeometry').outputs['Pointiness'], em.inputs[0]))[..., 0]
    from marcos import no_labio
    labios = _borrar(_mascara_faces(pele, 'mh_labios'), 2)
    escalpo = _borrar(_mascara_faces(pele, 'mh_escalpo'), 6)

    base = _hex(ficha['pele'])
    x, y, z = P[..., 0], P[..., 1], P[..., 2]

    rosto = (z > queixo.z - 0.05) & (y < cy_cab + 0.02)
    cor = np.broadcast_to(base, P.shape).copy()
    # variação de tom: vermelho no nariz, bochecha, orelha e nós dos dedos; mais claro no alto da testa; manchas largas
    d_nariz = np.linalg.norm(P - np.array(nariz[:]), axis=-1)
    verm = np.exp(-(d_nariz / 0.025) ** 2) * 0.5
    for s in (-1, 1):
        bo = np.array([s * 0.045, nariz.y + 0.035, nariz.z + 0.005])
        verm += np.exp(-(np.linalg.norm(P - bo, axis=-1) / 0.03) ** 2) * 0.35
        orelha = np.array([s * 0.075, cy_cab + 0.01, zo - 0.01])
        verm += np.exp(-(np.linalg.norm(P - orelha, axis=-1) / 0.03) ** 2) * 0.4
    tom = _ruido3(P, 40, 1) * 0.04 + _ruido3(P, 160, 2) * 0.025
    cor *= (1 + tom)[..., None]
    cor = cor * (1 - verm[..., None] * 0.25) + verm[..., None] * 0.25 * cor * np.array([1.25, 0.82, 0.75])
    # poro: ruído fino + cavidade (pointiness < 0.5 é vão)
    poro = _ruido3(P, 900, 3) * 0.035
    cor *= (1 + poro)[..., None]
    cav_n = np.clip((cav - 0.5) * 6, -1, 1)
    cor *= (1 + cav_n * 0.12)[..., None]
    # lábio: só a parte vermelha (o grupo do MakeHuman pega também a pele entre o nariz e a boca)
    labios = labios * _borrar(no_labio(P, M).astype(np.float32), 2)
    lab = _hex(ficha.get('labio', '#a06a55'))
    cor = cor * (1 - labios[..., None] * 0.7) + lab * labios[..., None] * 0.7 * (1 + _ruido3(P, 500, 4)[..., None] * 0.05)

    # rugas e volumes pintados (idade, cara fechada)
    if ficha.get('rugas'):
        co = np.array([v.co[:] for v in pele.data.vertices])
        asa = co[(np.abs(co[:, 2] - (M['sn'] + 0.006)) < 0.003) & (co[:, 1] < nariz.y + 0.03)]
        nw = float(np.abs(asa[:, 0]).max()) if len(asa) else 0.018
        r_esc, r_claro = _rugas(P, Nn, M, ficha['rugas'], nw)
        cor *= (1 - r_esc[..., None] * np.array([0.95, 1.0, 1.0]))
        cor *= (1 + r_claro[..., None])

    # sobrancelha (a dele): grossa e escura, cabeça um pouco mais baixa e rala, sobe até um arco marcado a uns
    # 2/3 e a cauda afina descendo; fica perto do olho (pálpebra pesada)
    cfg_s = ficha.get('sobrancelha', {})
    sob = np.zeros(P.shape[:2], dtype=np.float32)
    for o in oe:
        s = 1 if o.x > 0 else -1
        u = (x - o.x) * s  # para fora do rosto (cabeça da sobrancelha em u ~ -0,02, cauda em u ~ +0,03)
        tt = (u + 0.021) / 0.052  # 0 na cabeça, 1 na cauda (sem cortar: é ele que limita a ponta)
        t = np.clip(tt, 0, 1)
        # sobe em linha reta da cabeça até o pico, faz ângulo e a cauda desce curvando e afinando
        pico = cfg_s.get('pico', 0.64)
        sobe = cfg_s.get('arco', 0.0068) * np.clip(t / pico, 0, 1)
        desce = cfg_s.get('queda', 0.0068) * np.clip((t - pico) / (1 - pico), 0, 1) ** 1.6
        zc = o.z + cfg_s.get('altura', 0.0112) + sobe - desce
        esp = cfg_s.get('espessura', 0.0068) * (0.88 + 0.12 * _suave(t, 0.0, 0.3)) * (1 - 0.72 * _suave(t, pico - 0.1, 1.0))
        # a borda de baixo sobe menos que a de cima (a sobrancelha abre para cima na cabeça)
        zc = zc - 0.0006 * (1 - t) - cfg_s.get('bravo', 0.0) * (1 - t) ** 2  # bravo: a cabeça desce (cara fechada)
        dz = z - zc
        faixa = _suave(esp / 2 - np.abs(dz), -0.0006, 0.0006) * _suave(tt, -0.05, 0.03) * (1 - _suave(tt, 0.95, 1.02))
        faixa *= 0.88 + 0.12 * _suave(t, 0.0, 0.2)  # cabeça mais rala
        sob = np.maximum(sob, faixa * _suave(-Nn[..., 1], 0.15, 0.45))
    # fio inclinado: na cabeça sobe, no resto deita para fora
    fio = 0.9 + 0.1 * _suave(_ruido3(P * np.array([0.35, 1, 1]), 2600, 5), -0.3, 0.5)
    sob *= fio
    pelo = _hex(ficha.get('barba', '#1d1716'))
    cor_sob = _hex(ficha.get('sobrancelha_cor', ficha.get('barba', '#1d1716')))
    cor = cor * (1 - sob[..., None] * 0.97) + cor_sob * sob[..., None] * 0.97

    # barba cheia (com bigode): da costeleta ao queixo e embaixo do queixo; não cobre o lábio
    if ficha.get('barba_cheia'):
        import pelos
        regiao = pelos.densidade(P, Nn, M, None, ficha.get('barba_cfg'))
        regiao = _borrar(regiao.astype(np.float32), 2) * (1 - labios * 0.95)
        fios = 0.7 + 0.3 * _suave(_ruido3(P * np.array([1, 1, 0.25]), 1800, 7), -0.3, 0.5)
        b = np.clip(regiao * 1.3, 0, 1) * fios
        forca = 0.4 if (ficha.get('barba_cfg') or {}).get('estilo') in ('ralo', 'contorno') else 0.92  # ralo: só sombra
        # barba_fundo: cor da pele embaixo dos fios (barba preta com fundo marrom, como na foto do Lingão)
        fundo = _hex(ficha['barba_fundo']) if ficha.get('barba_fundo') else pelo
        cor = cor * (1 - b[..., None] * forca) + fundo * b[..., None] * forca
    elif ficha.get('sombra_barba'):
        regiao = _suave(zo - 0.035 - z, 0, 0.01) * _suave(z, queixo.z - 0.04, queixo.z - 0.02) * (y < cy_cab) * (1 - labios)
        cor *= (1 - regiao[..., None] * ficha['sombra_barba'] * 0.25 * np.array([1.0, 0.95, 0.85]))

    # barba por fazer: pontilhado escuro na área da barba (por baixo dos cards, ou sozinho)
    if ficha.get('barba_rala'):
        import pelos
        br = ficha['barba_rala']
        reg = pelos.densidade(P, Nn, M, None, br.get('cfg', {})) * (1 - labios)
        reg = _borrar(reg.astype(np.float32), br.get('borrar', 6))
        reg = np.clip(reg * br.get('ganho', 1.0), 0, 1)  # ganho > 1: bigode cheio (a densidade dos pelos é fraca no buço)
        pont = _suave(_ruido3(P, 6400, 41) + _ruido3(P, 3900, 42) * 0.6, -0.2, 0.7)
        pp = br.get('pontilhado', 0.35)  # quanto o pontilhado da barba por fazer aparece (bigode fino: pouco, vira fio)
        fio = 0.85 + 0.15 * _suave(_ruido3(P * np.array([1.0, 1.0, 0.2]), 2600, 44), -0.3, 0.5)
        b = np.clip(reg * (1 - pp + pp * pont) * fio, 0, 1) * br.get('forca', 0.35)
        cor = cor * (1 - b[..., None]) + _hex(br.get('cor', ficha.get('barba', '#1d1716'))) * b[..., None]
    # cabelo raspado / curto no couro cabeludo (o que aparece embaixo do boné e entre as mechas)
    if ficha.get('cabelo_curto'):
        cc = ficha['cabelo_curto']
        reg = _borrar(_mascara_faces(pele, 'mh_escalpo'), 10)
        reg = _suave(reg, 0.15, 0.75)
        pont = 0.75 + 0.25 * _suave(_ruido3(P, 4800, 43), -0.4, 0.5)
        b = reg * pont * cc.get('forca', 0.85)
        cor = cor * (1 - b[..., None]) + _hex(cc.get('cor', '#1a1412')) * b[..., None]

    # careca raspada: leve sombra azulada do couro cabeludo
    if ficha.get('careca'):
        cor *= (1 - escalpo[..., None] * 0.09 * np.array([1.0, 0.92, 0.8]))

    # meia (listrada) por cima do tornozelo
    rp = ficha.get('roupa', {})
    if rp.get('meia'):
        topo = rp.get('meia_topo', 0.34)
        m = _suave(topo - z, -0.003, 0.003) * (z > 0.0)
        cm = _hex(rp.get('cor_meia', '#18161c'))
        cm = np.broadcast_to(cm, P.shape).copy()
        if rp['meia'] == 'listrada':
            for k in range(2):
                zc = topo - 0.025 - k * 0.025
                lis = _suave(0.006 - np.abs(z - zc), -0.001, 0.001)
                cm = cm * (1 - lis[..., None]) + _hex(rp.get('cor_listra', '#8e8b97')) * lis[..., None]
        trama = 1 + _ruido3(P * np.array([1, 1, 0.3]), 1500, 8) * 0.06
        cor = cor * (1 - m[..., None]) + cm * trama[..., None] * m[..., None]

    # tatuagem: braço fechado (ombro ao punho) e perna (abaixo da bermuda); traço, preenchimento e sombreado
    tat = ficha.get('tatuagem')
    if tat:
        regioes = []
        if tat.get('bracos'):
            regioes.append(['upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r'])
        if tat.get('pernas'):
            regioes.append(['calf_l', 'calf_r'] + (['thigh_l', 'thigh_r'] if tat.get('coxa') else []))
        area = np.zeros(P.shape[:2], dtype=np.float32)
        for g in regioes:
            area = np.maximum(area, _mascara_faces(pele, g))
        area = _borrar(area, 3)
        n1 = _ruido3(P, tat.get('escala', 140), 21)
        n2 = _ruido3(P * np.array([1.0, 1.0, 0.6]), tat.get('escala', 140) * 0.55, 22)
        n3 = _ruido3(P, 480, 23)
        traco = 1 - _suave(np.abs(n1), 0.05, 0.075)  # contorno grosso e definido (de longe é o que aparece)
        cheio = _suave(n2, 0.12, 0.18)  # áreas pretas cheias
        sombra = _suave(n2, -0.12, 0.12) * _suave(n3, 0.0, 0.25) * 0.75  # sombreado em pontilhado
        tinta = np.clip(np.maximum(np.maximum(traco, cheio), sombra), 0, 1) * area
        tinta *= 0.9 + 0.1 * _ruido3(P, 1500, 24)
        cor_t = np.broadcast_to(_hex(tat.get('cor', '#121418')), P.shape).copy()
        if tat.get('colorida'):
            n4 = _ruido3(P, 70, 25)
            for c, lim in ((tat.get('cor2', '#8a2a22'), 0.25), (tat.get('cor3', '#2f6a3a'), -0.3)):
                mk = ((n4 > lim) if lim > 0 else (n4 < lim)) & (cheio < 0.5) & (sombra > 0.3)
                cor_t[mk] = _hex(c)
        cor = cor * (1 - tinta[..., None] * 0.93) + cor_t * tinta[..., None] * 0.93

    w_foto = 0.0
    # sombra assada (o jeito "pintado" do PS2): AO forte e um pouco quente nas dobras; na foto, suave (ela já tem)
    k_ao = np.clip(ao, 0, 1) ** (1.25 - 0.85 * w_foto)
    cor *= (0.18 + 0.82 * k_ao)[..., None] * np.array([1.0, 0.97, 0.95]) + (1 - k_ao)[..., None] * np.array([0.04, 0.0, -0.01])
    texturas['pele'] = _salvar(cor, f'{quem}-pele.jpg', pasta)

    # ─── olho ───
    posO = _assar([olhos], _img('posO'), 'EMIT', _campo_geo('Position', (0.5, 0.5, 0.5), (0.5, 0.5, 0.0)))
    PO = (posO[..., :3] - np.array([0.5, 0.5, 0.0])) / 0.5
    corO = np.broadcast_to(_hex('#d9cfc4'), PO.shape).copy()
    for o in oe:
        d = PO - np.array(o[:])
        r = np.linalg.norm(d, axis=-1) + 1e-6
        frente = -d[..., 1] / r  # cos do ângulo com a frente
        ang = np.arccos(np.clip(frente, -1, 1))
        lado = (PO[..., 0] > 0) == (o.x > 0)
        raio_iris, raio_pupila = 0.42, 0.17
        iris = (ang < raio_iris) & lado
        pupila = (ang < raio_pupila) & lado
        ci = _hex(ficha.get('olhos', '#3a2416'))
        fibra = 1 + 0.25 * np.sin(np.arctan2(d[..., 2], d[..., 0]) * 40) * (ang / raio_iris)
        anel = _suave(ang, raio_iris * 0.75, raio_iris)
        corI = ci * fibra[..., None] * (1 - anel[..., None] * 0.6)
        corO = np.where(iris[..., None], corI, corO)
        corO = np.where(pupila[..., None], np.array([0.01, 0.01, 0.012]), corO)
        canto = _suave(ang, 0.9, 1.5) * lado
        corO *= (1 - canto[..., None] * 0.35 * np.array([0.8, 1.0, 1.0]))
    texturas['olho'] = _salvar(corO, f'{quem}-olho.jpg', pasta)

    # ─── barba e cabelo (atlas de fios dos cards) ───
    import pelos
    if 'barba' in obj:
        texturas['pelo'] = pelos.textura(quem, ficha, pasta, mistura=ficha.get('barba_mistura'))
    if 'cabelo' in obj:
        texturas['cabelo'] = pelos.textura(quem, ficha, pasta, nome=f'{quem}-cabelo.png', cor=ficha.get('cabelo', '#141114'),
                                           claro=ficha.get('cabelo_claro', '#3a3030'), liso=True)

    # ─── boné ───
    if 'bone' in obj:
        texturas['bone'] = _pintar_bone(quem, ficha, obj['bone'], M, pasta)

    # ─── roupa (no UV do corpo) e calçado/cinto (UV próprio): texturas separadas, senão um pinta por cima do outro ───
    for tex_nome in ('roupa', 'calca', 'calcado', 'colete'):
        roupas = [p['obj'] for p in pecas if p.get('textura') == tex_nome]
        if not roupas:
            continue
        # sombra da roupa sem o corpo: onde o pano encosta, o mamilo e o ombro do corpo furam o pano e a sombra
        # desenha um círculo (a pele embaixo da roupa nem aparece no jogo)
        corpo = [p['obj'] for p in pecas if p.get('parte') == 'pele']
        for o in corpo:
            o.hide_render = True
        mundo = bpy.context.scene.world
        dist0 = mundo.light_settings.distance if mundo else None
        if mundo:
            mundo.light_settings.distance = 0.1  # só a sombra de dobra e de vinco (perto), não de longe
        aoR = _assar(roupas, _img('aoR'), 'AO', amostras=48)[..., 0]
        if mundo:
            mundo.light_settings.distance = dist0
        for o in corpo:
            o.hide_render = False
        posR = _assar(roupas, _img('posR'), 'EMIT', _campo_geo('Position', (0.5, 0.5, 0.5), (0.5, 0.5, 0.0)))[..., :3]
        PR = (posR - np.array([0.5, 0.5, 0.0])) / 0.5
        ids = {o.name: k + 1 for k, o in enumerate(roupas)}
        idm = _assar(roupas, _img('idR'), 'EMIT', lambda o: _cor_fixa((ids[o.name] / 8, 0, 0)))[..., 0]
        dono = np.rint(idm * 8).astype(int)
        corR = np.zeros_like(PR)
        for p in pecas:
            if p.get('textura') != tex_nome:
                continue
            mk = dono == ids[p['obj'].name]
            c = _hex(p.get('cor', '#151317'))
            corR[mk] = c
        NR = _assar(roupas, _img('norR'), 'EMIT', _campo_geo('Normal', (0.5, 0.5, 0.5), (0.5, 0.5, 0.5)))[..., :3] * 2 - 1
        xr, yr, zr = PR[..., 0], PR[..., 1], PR[..., 2]
        import roupa as _roupa
        EX = _roupa.EXTRA
        rp = ficha.get('roupa', {})
        parte = lambda nome: (dono == ids[obj[nome].name]) if nome in obj and obj[nome].name in ids else np.zeros(dono.shape, bool)  # noqa: E731
        # algodão: trama fina e mescla larga; desbotado nos ombros e na barriga (lavagem)
        trama = 1 + _ruido3(PR, 2400, 9) * 0.07 + _ruido3(PR, 60, 10) * 0.08
        corR *= trama[..., None]
        mc = parte('camisa')
        # ribana da gola: faixa de 1,3 cm logo abaixo da borda, com canelado vertical
        if EX.get('gola'):
            G = np.array(EX['gola'])
            gx, gy = float(G[:, 0].mean()), float(G[:, 1].mean())
            thg = np.arctan2(G[:, 0] - gx, -(G[:, 1] - gy))
            o = np.argsort(thg)
            thg, zg = thg[o], G[o, 2]
            rg = np.hypot(G[o, 0] - gx, G[o, 1] - gy)
            thp = np.concatenate([thg[-1:] - 2 * np.pi, thg, thg[:1] + 2 * np.pi])
            per = lambda v: np.concatenate([v[-1:], v, v[:1]])  # noqa: E731
            th = np.arctan2(xr - gx, -(yr - gy))
            dzg = np.interp(th, thp, per(zg)) - zr
            perto = np.hypot(xr - gx, yr - gy) < np.interp(th, thp, per(rg)) + 0.03
            rib = mc & perto & (dzg > -0.002) & (dzg < 0.013)
            canel = 0.9 + 0.1 * np.sin(th * 220)
            corR[rib] *= (0.82 * canel[rib])[..., None]
            costura = mc & perto & (np.abs(dzg - 0.0135) < 0.0009)
            corR[costura] *= 0.7
        # estampa da camiseta (peito), tinta rachada de tanto lavar
        est = rp.get('estampa')
        if est:
            zc = EX['peito_z'] + est.get('dz', -0.13)
            # tinta rachada (camiseta lavada); o letreiro e o distintivo da farda saem inteiros (racha: False)
            racha = _suave(_ruido3(PR, 2600, 44) + 0.35, -0.2, 0.3) * (0.8 + 0.2 * _suave(_ruido3(PR, 300, 45), -0.5, 0.5))
            if est.get('racha') is False:
                racha = np.ones_like(racha)
            for item in est.get('itens', []):
                # cada item vai numa peça (camiseta por padrão; o colete da polícia leva o letreiro) e na frente ou nas costas
                costas = item.get('costas', False)
                sel = parte(item.get('parte', 'camisa')) & ((NR[..., 1] > 0.3) if costas else (NR[..., 1] < -0.3)) & (np.abs(xr) < 0.2)
                if not sel.any():
                    continue
                mk = _mascara_png(item['arq'])
                larg = item.get('larg', 0.2)
                alt = larg * mk.shape[0] / mk.shape[1]
                z0 = zc + item.get('dz', 0.0)
                U = ((-1 if costas else 1) * (xr - item.get('dx', 0.0))) / larg + 0.5  # de costas, lido por quem está atrás
                V = (z0 + alt / 2 - zr) / alt
                a = np.clip(_decalque(mk, U, V) * sel * racha, 0, 1) * item.get('forca', est.get('forca', 0.9))
                corR = corR * (1 - a[..., None]) + _hex(item.get('cor', est.get('cor', '#e6e2da'))) * a[..., None]
        if rp.get('bracal') and mc.any() and EX.get('cotovelos'):
            for i in (1,):  # braço esquerdo (x > 0)
                Sx, Ex = np.array(EX['ombros'][i]), np.array(EX['cotovelos'][i])
                eixo = Ex - Sx
                t = ((PR - Sx) @ eixo) / (eixo @ eixo)
                radial = np.linalg.norm(PR - (Sx + t[..., None] * eixo), axis=-1)
                faixa = mc & (t > rp.get('bracal_t', (0.22, 0.4))[0]) & (t < rp.get('bracal_t', (0.22, 0.4))[1]) & (radial < 0.085)
                corR[faixa] = _hex(rp['bracal']) * (1 + _ruido3(PR, 2400, 61)[faixa][..., None] * 0.05)
        jeans = rp.get('jeans')
        mb = parte('bermuda')
        if jeans and mb.any():
            sarja = 1 + 0.07 * np.sin((xr * 0.7 + zr) * 2600) + _ruido3(PR, 900, 51) * 0.05
            corR[mb] *= sarja[mb][..., None]
            Kz, Hz, Az = EX.get('joelho_z', 0.5), EX.get('quadril_z', 0.9), EX.get('tornozelo_z', 0.08)
            frente = NR[..., 1] < -0.3
            desb = (np.exp(-((zr - (Kz + 0.12)) / 0.1) ** 2) * 0.6 + np.exp(-((zr - Kz) / 0.035) ** 2) * 0.5) * frente
            desb *= 0.7 + 0.3 * _suave(_ruido3(PR, 40, 52), -0.5, 0.5)
            corR[mb] *= (1 + desb[mb] * jeans.get('desbote', 0.5))[..., None]
            lado = mb & (np.abs(NR[..., 0]) > 0.93) & (zr < Hz - 0.05)
            corR[lado] *= 0.7
            pilha = mb & (zr < Az + 0.16)
            ondas = 0.5 + 0.5 * np.sin(zr * 210 + np.sin(np.arctan2(yr, xr) * 3) * 2.5)
            corR[pilha] *= (1 - 0.25 * ondas[pilha] * _suave(Az + 0.16 - zr[pilha], 0.0, 0.08))[..., None]
        # tênis: sola (branca no tênis, preta de cravo no coturno), entressola, cadarço no peito do pé
        if 'tenis' in obj and obj['tenis'].name in ids:
            mt = dono == ids[obj['tenis'].name]
            coturno = rp.get('tenis') == 'coturno'
            sola = mt & (zr < (0.026 if coturno else 0.022))
            cs = _hex(rp.get('cor_sola', '#141416' if coturno else '#e9e6df'))
            corR[sola] = cs * (1 + _ruido3(PR, 800, 11)[sola][..., None] * 0.03)
            if coturno:
                cravo = sola & (np.sin(xr * 700) * np.sin(yr * 700) > 0.3)
                corR[cravo] *= 0.6
            else:
                faixa = mt & (zr >= 0.022) & (zr < 0.028)
                corR[faixa] = _hex(rp.get('cor_faixa_sola', '#2a282c'))
                det = rp.get('detalhe_tenis')
                if det:  # painel em volta do calcanhar e biqueira em outra cor (tênis de basquete genérico)
                    for tz in EX.get('tornozelos', []):
                        lado_pe = mt & ((xr > 0) == (tz[0] > 0))
                        calc = lado_pe & (yr > tz[1] - 0.005) & (zr > 0.028)
                        corR[calc] = _hex(det)
                        bic = lado_pe & (yr < tz[1] - 0.13) & (zr > 0.028) & (zr < 0.05)
                        corR[bic] = _hex(det)
            # cadarço: no meio do peito do pé (normal para a frente e para cima), traços cruzados
            topo = EX.get('cano', 0.12)
            for tz in EX.get('tornozelos', []):
                tx, ty = tz[0], tz[1]
                # lingueta: faixa estreita no meio, da frente do tornozelo até o meio do pé, virada para cima
                lin = mt & (np.abs(xr - tx) < 0.0135) & (yr < ty - 0.015) & (yr > ty - 0.085) & (zr > 0.04) \
                    & (zr < topo - 0.006) & (NR[..., 2] > 0.3)
                corR[lin] *= 0.78
                laco = lin & (np.abs(np.sin(yr * 260)) > 0.82) & (np.abs(xr - tx) < 0.012)
                corR[laco] = _hex(rp.get('cor_cadarco', '#1d1c20' if coturno else '#d9d6cf'))
        k_ao = np.clip(aoR, 0, 1) ** 1.4
        corR *= (0.12 + 0.88 * k_ao)[..., None]
        # brilho de contorno pintado (o PS2 pinta luz no alto do ombro e na dobra de cima)
        texturas[tex_nome] = _salvar(corR, f'{quem}-{tex_nome}.jpg', pasta)

    # cor da parte vira multiplicador neutro (a cor já está na textura)
    for p in pecas:
        if p.get('textura') in texturas:
            p['cor'] = '#ffffff'
    return texturas
