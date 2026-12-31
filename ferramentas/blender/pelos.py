"""Barba de cards de pelo (o jeito dos jogos): milhares de fitas finas nascendo da pele, deitadas na superfície,
penteadas para baixo e caindo com o peso. Cada fita usa uma coluna de uma textura de fios com transparência.

O formato é o dele nas fotos (marcos.na_barba_np): bigode caindo sobre o lábio, cantos da boca descendo até o queixo,
queixo cheio e comprido (corte arredondado uns 5 cm abaixo do queixo), bochecha limpa, faixa na mandíbula e costeleta
fina. A normal de cada fita é a normal da pele, então a luz trata a barba como um volume só.
"""
import os

import bpy
import numpy as np

from marcos import na_barba_np, no_labio, _snp


def densidade(P, N=None, m=None, enc=None, cfg=None):
    """0..1 de barba em cada ponto (..., 3). (N e enc ficam pela compatibilidade: a foto não decide mais nada.)
    cfg['estilo'] == 'ralo': só bigode fino e um tufo embaixo do lábio (o do Pucci)."""
    cfg = cfg or {}
    if cfg.get('estilo') == 'contorno':
        # bigode fino + faixa rala no contorno da mandíbula (da costeleta ao queixo, onde a pele vira para baixo)
        x, y, z = P[..., 0], P[..., 1], P[..., 2]
        ax = np.abs(x)
        frente = y < m['nariz'].y + 0.045
        bigode = (_snp(m['sn'] - 0.001 - z, 0.0, 0.002) * _snp(z - (m['sn'] - 0.0075), 0.0, 0.0015)
                  * (1 - _snp(ax, m['boca_w'] - 0.002, m['boca_w'] + 0.004)) * frente * cfg.get('bigode', 0.6))
        if cfg.get('bigode_cheio'):
            # bigode fino de verdade (o do Henrique na foto): ocupa a pele toda entre o nariz e o lábio, mais ralo
            # perto do nariz, e desce um pouco pelos cantos da boca
            w, sn, sto = m['boca_w'], m['sn'], m['sto']
            topo = sn + cfg.get('sobe_nariz', 0.0)
            faixa = (_snp(topo - z, 0.0, 0.0015) * _snp(z - (sn - 0.0125), 0.0, 0.0015)
                     * (1 - _snp(ax, w - 0.001, w + 0.005)))
            ralo = cfg.get('topo_dens', 0.5) + (1 - cfg.get('topo_dens', 0.5)) * _snp(topo - z, 0.002, 0.007)
            canto = (_snp(ax, w - 0.009, w - 0.004) * (1 - _snp(ax, w + 0.001, w + 0.005))
                     * _snp(z - (sto - cfg.get('cantos', 0.006)), 0.0, 0.002) * _snp(sto + 0.004 - z, 0.0, 0.002))
            if N is not None:  # embaixo do nariz (pele virada para o chão) não pinta
                faixa = faixa * (1 - _snp(-N[..., 2], 0.55, 0.8))
            bigode = np.maximum(faixa * ralo, canto * 0.8) * frente * cfg.get('bigode', 1.0)
        reg = na_barba_np(P, m, {'pescoco': 0.012})
        if N is not None:
            nz = -N[..., 2]
            faixa = _snp(nz, cfg.get('borda0', 0.12), cfg.get('borda1', 0.32)) * (1 - _snp(nz, 0.82, 0.95))
        else:
            faixa = _snp(m['queixo'].z + 0.02 - z, 0.0, 0.01)
        cont = reg * faixa * _snp(z, m['queixo'].z - 0.03, m['queixo'].z - 0.015) * cfg.get('contorno', 0.7)
        return np.clip((bigode + cont) * (1 - no_labio(P, m)), 0, 1)
    if cfg.get('estilo') == 'ralo':
        x, y, z = P[..., 0], P[..., 1], P[..., 2]
        ax = np.abs(x)
        frente = y < m['nariz'].y + 0.045
        bigode = (_snp(m['sn'] - 0.001 - z, 0.0, 0.002) * _snp(z - (m['sn'] - 0.0075), 0.0, 0.0015)
                  * (1 - _snp(ax, m['boca_w'] - 0.004, m['boca_w'] + 0.002)) * cfg.get('bigode', 0.5))
        tufo = (_snp(m['dobra'] + 0.001 - z, 0.0, 0.002) * _snp(z - (m['dobra'] - cfg.get('tufo', 0.016)), 0.0, 0.003)
                * (1 - _snp(ax, 0.006, 0.011)) * cfg.get('tufo_dens', 0.7))
        return np.clip((bigode + tufo) * frente * (1 - no_labio(P, m)), 0, 1)
    return np.clip(na_barba_np(P, m, cfg) * (1 - no_labio(P, m)), 0, 1)


def _norm(v):
    n = np.linalg.norm(v, axis=-1, keepdims=True)
    return v / np.maximum(n, 1e-9)


def barba(ficha, pele, m, enc=None):
    cfg = ficha.get('barba_cfg', {})
    rng = np.random.default_rng(cfg.get('semente', 7))
    me = pele.data
    me.calc_loop_triangles()
    co = np.array([v.co[:] for v in me.vertices])
    vn = np.array([v.normal[:] for v in me.vertices])
    qz, sto, dobra, w, oy = m['queixo'].z, m['sto'], m['dobra'], m['boca_w'], m['orelha_y']

    tris = np.array([t.vertices[:] for t in me.loop_triangles])
    # parte vermelha do lábio (e a de dentro da boca): grupo de lábio do MakeHuman abaixo da borda do lábio de cima.
    # O grupo inclui a pele entre o nariz e a boca, e é ali que nasce o bigode.
    gl = pele.vertex_groups['mh_labios'].index
    grupo = np.array([any(g.group == gl and g.weight > 0.5 for g in v.groups) for v in me.vertices])
    # (o grupo também cobre a pele embaixo do lábio de baixo até a dobra: ali nasce a barba do queixo)
    lab_v = (grupo & (co[:, 2] < m['sn'] - 0.0075) & (co[:, 2] > m['dobra'] + 0.004)) | (no_labio(co, m) > 0.5)
    # dentro da boca (o lábio dobra para dentro até a gengiva) e embaixo do nariz não nasce pelo: só pele virada para fora
    lab_v |= grupo & (vn[:, 1] > -0.35)
    lab_v |= (co[:, 2] > m['sn'] - 0.002) & (np.abs(co[:, 0]) < 0.026) & (vn[:, 2] < -0.45) & (co[:, 1] < m['cy_cab'])
    cand = tris[(co[tris][:, :, 2].max(1) < m['zo']) & (co[tris][:, :, 2].min(1) > qz - 0.06) & ~lab_v[tris].any(1)]
    A, B, C = co[cand[:, 0]], co[cand[:, 1]], co[cand[:, 2]]
    area = np.linalg.norm(np.cross(B - A, C - A), axis=1) / 2
    bd = cfg.get('bigode_dens', 1.0)  # bigode mais cheio que o resto (sorteia mais e afina fora do bigode)
    nper = rng.poisson(area * cfg.get('cards_m2', 200000) * bd)
    idx = np.repeat(np.arange(len(cand)), nper)
    r1, r2 = rng.random(len(idx)), rng.random(len(idx))
    s1 = np.sqrt(r1)
    bw = np.stack([1 - s1, s1 * (1 - r2), s1 * r2], 1)
    T = cand[idx]
    p = (co[T] * bw[:, :, None]).sum(1)
    n = _norm((vn[T] * bw[:, :, None]).sum(1))
    d = densidade(p, n, m, None, cfg)

    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    ax = np.abs(x)
    canto = _snp(ax, w - 0.002, w + 0.006)
    bigode = _snp(z, sto + 0.004, sto + 0.009) * (1 - canto)  # acima da boca, entre os cantos
    queixo = _snp(0.047 - ax, 0.0, 0.02) * _snp(dobra + 0.002 - z, 0.0, 0.008)  # do lábio de baixo para baixo
    rec = _snp(y, -0.105, oy - 0.012)  # 0 na frente, 1 chegando na orelha
    cost = _snp(y, oy - 0.03, oy - 0.016)
    # a barba dele cai reta: da frente da mandíbula ao queixo tudo é comprido e desce até um corte reto;
    # só perto da orelha ela fica curta
    longo = (1 - bigode) * (1 - rec)
    ok = rng.random(len(p)) < (np.clip(d * 1.4, 0, 1) * (0.62 + 0.38 * np.maximum(np.maximum(queixo, longo), bigode))
                               * (1 + (bd - 1) * bigode) / bd)
    p, n, x, y, z, ax = p[ok], n[ok], x[ok], y[ok], z[ok], ax[ok]
    bigode, queixo, cost, longo, rec = bigode[ok], queixo[ok], cost[ok], longo[ok], rec[ok]
    k = len(p)
    print('barba', k, 'cards')

    L = cfg.get('L_lado', 0.012) * (1 - longo) + cfg.get('L_longo', 0.06) * longo
    L = L * (1 - bigode) + cfg.get('L_bigode', 0.0125) * bigode
    L = L * (1 - cost) + cfg.get('L_costeleta', 0.007) * cost
    if cfg.get('estilo') in ('ralo', 'contorno'):
        L = np.full(k, cfg.get('L_ralo', 0.007))
    L *= rng.uniform(0.85, 1.1, k)
    W = cfg.get('largura', 0.0042) * rng.uniform(0.8, 1.3, k) * (1 + 0.5 * longo)
    # corte de baixo reto (só a quina arredonda um pouco)
    corte = qz - cfg.get('corte', 0.046) + 0.01 * _snp(ax, 0.04, 0.065) + cfg.get('ponta', 0.0) * ax

    baixo = np.array([0.0, 0.0, -1.0])
    t = baixo - n * (n @ baixo)[:, None]
    fraco = np.linalg.norm(t, axis=1) < 0.25  # embaixo do queixo a normal já aponta para baixo
    t[fraco] = np.array([0.0, -1.0, 0.0]) - n[fraco] * (n[fraco] @ np.array([0.0, -1.0, 0.0]))[:, None]
    t = _norm(t)
    # bigode abre um pouco para os cantos da boca
    lado = np.stack([np.sign(x), np.zeros(k), np.zeros(k)], 1)
    t = _norm(t + lado * (0.45 * bigode)[:, None])
    ang = rng.normal(0, 0.24, k)  # fios não são paralelos
    b = np.cross(n, t)
    t = _norm(t * np.cos(ang)[:, None] + b * np.sin(ang)[:, None])
    lift = 0.3 + 0.15 * longo - 0.1 * bigode
    g = _norm(t + n * lift[:, None])
    grav = 0.25 + 1.6 * longo  # o peso endireita o fio: cai na vertical

    SEG = 3
    verts, faces, uvs, nors = [], [], [], []
    raiz = p - n * 0.0006 + n * (rng.random(k) * 0.0025)[:, None]  # camadas: umas mais por fora
    col = rng.integers(0, 4, k)
    for i in range(k):
        pos = raiz[i].copy()
        base = len(verts)
        u0, u1 = col[i] / 4 + 0.008, (col[i] + 1) / 4 - 0.008
        for s in range(SEG + 1):
            f = s / SEG
            dirc = g[i] + baixo * grav[i] * f
            dirc /= np.linalg.norm(dirc)
            a = np.cross(dirc, n[i])
            a /= max(np.linalg.norm(a), 1e-9)
            meia = W[i] * (1 - 0.25 * f) / 2
            verts += [pos - a * meia, pos + a * meia]
            uvs += [(u0, f), (u1, f)]
            nors += [n[i], n[i]]
            if s < SEG:
                passo = L[i] / SEG
                if dirc[2] < -0.05 and pos[2] - passo * -dirc[2] < corte[i]:  # não passa do corte
                    passo = max(0.0, (pos[2] - corte[i]) / -dirc[2])
                pos = pos + dirc * passo
            if s > 0:
                q = base + 2 * (s - 1)
                faces.append((q, q + 1, q + 3, q + 2))

    mesh = bpy.data.meshes.new('barba')
    mesh.from_pydata([tuple(v) for v in verts], [], faces)
    uvl = mesh.uv_layers.new(name='UVMap')
    for poly in mesh.polygons:
        for li in poly.loop_indices:
            uvl.data[li].uv = uvs[mesh.loops[li].vertex_index]
    mesh.normals_split_custom_set_from_vertices([tuple(v) for v in nors])
    ob = bpy.data.objects.new('barba', mesh)
    bpy.context.collection.objects.link(ob)
    return dict(obj=ob, parte='barba', textura='pelo', cor='#ffffff', aspereza=0.7, rim=0.25, transp=True,
                osso='cabeca')


def alargadores(m, cfg=None):
    """Alargador preto em cada lóbulo (os dele são pretos, uns 12 mm)."""
    cfg = cfg or {}
    r, prof = cfg.get('raio', 0.0062), cfg.get('prof', 0.0075)
    lx, ly, lz = m['lobo']
    import bmesh
    from mathutils import Matrix, Vector
    bm = bmesh.new()
    for s in (-1, 1):
        c = Vector((s * (lx - cfg.get('dentro', 0.001)), ly + cfg.get('atras', 0.0), lz + cfg.get('sobe', 0.0065)))
        eixo = Vector((s, cfg.get('frente', -0.25), 0.0)).normalized()
        rot = Vector((0, 0, 1)).rotation_difference(eixo).to_matrix().to_4x4()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=20, radius1=r, radius2=r, depth=prof,
                              matrix=Matrix.Translation(c) @ rot)
    me = bpy.data.meshes.new('alargador')
    bm.to_mesh(me)
    bm.free()
    for pl in me.polygons:
        pl.use_smooth = len(pl.vertices) == 4  # lado liso, tampa reta
    ob = bpy.data.objects.new('alargador', me)
    bpy.context.collection.objects.link(ob)
    return dict(obj=ob, parte='alargador', textura=None, cor=cfg.get('cor', '#0d0c0e'), aspereza=0.32, rim=0.2,
                osso='cabeca')


def textura(quem, ficha, pasta, res=1024, nome=None, cor=None, claro=None, mistura=None, liso=False):
    """Atlas de fios: 4 colunas, cada uma uma mecha de ~30 fios. Raiz embaixo (v=0), ponta em cima.
    mistura: cor de uma parte dos fios (barba grisalha mesclada)."""
    rng = np.random.default_rng(11)
    hx = lambda c: np.array([int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)]) ** 2.2  # noqa: E731
    cor = hx(cor or ficha.get('barba', '#1d1716'))
    claro = hx(claro or ficha.get('barba_claro', '#6a5242'))
    mistura = hx(mistura) if mistura else None
    H = W = res
    cw = W // 4
    alfa = np.zeros((H, W), np.float32)
    rgb = np.broadcast_to(cor, (H, W, 3)).copy()
    v = (np.arange(H) + 0.5) / H
    X = np.arange(cw)[None, :]
    for c in range(4):
        sub_a = np.zeros((H, cw), np.float32)
        sub_c = np.broadcast_to(cor, (H, cw, 3)).copy()
        for _ in range(55 if liso else 30):
            x0 = rng.uniform(0.08, 0.92) * cw
            fim = rng.uniform(0.75, 1.0) if liso else rng.uniform(0.6, 1.0)
            curva = rng.normal(0, 0.03 if liso else 0.12) * cw
            onda = rng.uniform(0, 6.28)
            xs = x0 + curva * v ** 2 + (0.4 if liso else 2.0) * np.sin(v * 9 + onda)
            esp = (cw / 256) * (3.2 * (1 - (v / fim) ** 1.6) + 0.6)
            dist = np.abs(X - xs[:, None])
            a = np.clip(esp[:, None] / 2 - dist + 0.5, 0, 1) * (v < fim)[:, None]
            br = rng.uniform(0.0, 1.0)
            fio_c = cor * (1 - br) + claro * br
            if mistura is not None and rng.random() < 0.35:
                fio_c = mistura * rng.uniform(0.8, 1.1)
            # meio do fio mais claro (o brilho de pelo)
            brilho = np.clip(1 - dist / np.maximum(esp[:, None] / 2, 0.5), 0, 1) ** 2 * 0.35
            fc = fio_c[None, None, :] * (1 + brilho[..., None])
            sub_c = sub_c * (1 - a[..., None]) + fc * a[..., None]
            sub_a = np.maximum(sub_a, a)
        # raiz cheia (cobre a pele) e mais escura
        sub_a = np.maximum(sub_a, (_snp(0.22 - v, 0.0, 0.16) * 0.95)[:, None])
        if liso:  # mecha de cabelo comprido: fundo opaco escuro com borda e ponta recortadas
            borda = _snp(np.minimum(X, cw - 1 - X) / cw, 0.02, 0.14)
            ponta = _snp(0.92 - v, 0.0, 0.25)[:, None]
            fundo = np.clip(borda * ponta * 0.75, 0, 1)
            sub_c = sub_c * (1 - (fundo * (1 - sub_a))[..., None] * 0.6)
            sub_a = np.maximum(sub_a, fundo)
        sub_c *= (0.5 + 0.5 * _snp(v, 0.0, 0.5))[:, None, None]
        alfa[:, c * cw:(c + 1) * cw] = sub_a
        rgb[:, c * cw:(c + 1) * cw] = sub_c
    nome = nome or f'{quem}-pelo.png'
    img = bpy.data.images.new('saida_' + nome, W, H, alpha=True)
    a = np.ones((H, W, 4), np.float32)
    a[..., :3] = np.clip(rgb, 0, 1) ** (1 / 2.2)
    a[..., 3] = alfa
    img.pixels.foreach_set(a.ravel())
    sc = bpy.context.scene
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    img.save_render(os.path.join(pasta, nome), scene=sc)
    return nome
