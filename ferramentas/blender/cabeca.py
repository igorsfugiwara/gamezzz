"""O que vai na cabeça além da pele: boné (copa feita da própria cabeça + aba) e cabelo comprido de cards.

Coordenadas do Blender: z para cima, rosto olhando para -y. Os marcos vêm de marcos.marcos().
"""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from marcos import _snp

ANEL = {}  # anel da faixa do último boné (a pintura separa faixa, copa e aba por ele)


def _faixa(m, cfg):
    """Altura da borda do boné em cada y: mais alta na testa, baixa atrás (o boné senta inclinado)."""
    zo, cy = m['zo'], m['cy_cab']
    frente, atras = zo + cfg.get('testa', 0.032), zo + cfg.get('nuca', 0.0)

    def z_faixa(y):
        return frente + (atras - frente) * _snp(y, cy - 0.05, cy + 0.06)
    return z_faixa


def bone(pele, m, cfg):
    """Boné de copa moldada (não é a cabeça inflada): a faixa contorna a cabeça na altura da testa e desce atrás;
    a copa sobe quase reta e arredonda no topo (perfil de superelipse) e nunca entra no crânio; a aba sai da frente.
    cfg: aba 'reta' ou 'curva', testa/nuca (altura da faixa), alto (quanto a copa passa do topo da cabeça),
    quina (2 = redonda, 3 = quadrada), aba_comp, aba_incl, cor, estampa."""
    dg = bpy.context.evaluated_depsgraph_get()
    bvh = BVHTree.FromObject(pele, dg)
    zo, cy = m['zo'], m['cy_cab']
    zf, zb = zo + cfg.get('testa', 0.032), zo + cfg.get('nuca', 0.0)
    folga = cfg.get('folga', 0.005)
    co = np.array([v.co[:] for v in pele.data.vertices])
    topo = float(co[:, 2].max())
    NA, NR = 48, 12
    anel, angs = [], []
    for k in range(NA):
        f = 2 * math.pi * k / NA
        d = Vector((math.sin(f), -math.cos(f), 0.0))
        zk = zf + (zb - zf) * (1 - math.cos(f)) / 2 - cfg.get('lado', 0.0) * math.sin(f) ** 2  # capacete desce no lado
        if cfg.get('forma') == 'capacete':
            # o capacete desce até a orelha e a nuca: daí para baixo o raio de dentro bate na cavidade do olho e da
            # boca e o anel encolhia (cobria só a testa). Vem de fora para dentro: o primeiro toque é a pele de fora.
            hit = bvh.ray_cast(Vector((0.0, cy, zk)) + d * 0.3, -d, 0.3)
        else:
            hit = bvh.ray_cast(Vector((0.0, cy, zk)), d, 0.4)
        p = (hit[0] if hit[0] is not None else Vector((0.0, cy, zk)) + d * 0.09) + d * folga
        anel.append(p)
        angs.append(f)
    c0 = sum(anel, Vector()) / NA
    z_top = topo + cfg.get('alto', 0.012)
    q = cfg.get('quina', 2.6)
    forma = cfg.get('forma', 'bone')
    # quepe: faixa reta, a copa abre para cima e fecha num tampo quase plano (escala do anel, altura sobre a faixa)
    PERFIL_QUEPE = [(1.0, 0.0), (1.0, 0.012), (1.005, 0.028), (1.03, 0.042), (1.08, 0.056), (1.13, 0.068),
                    (1.15, 0.075), (1.12, 0.08), (0.95, 0.083), (0.72, 0.085), (0.45, 0.086), (0.2, 0.087), (0.0, 0.087)]
    if forma == 'quepe':
        NR = len(PERFIL_QUEPE) - 1
    verts = []
    for j in range(NR + 1):
        a = (math.pi / 2) * j / NR
        sh = max(0.0, math.cos(a)) ** (2 / q)
        sv = max(0.0, math.sin(a)) ** (2 / q)
        for k in range(NA):
            r = anel[k]
            if forma == 'quepe':
                sc, hh = PERFIL_QUEPE[j]
                hh *= cfg.get('alto_quepe', 1.0)
                p = Vector((c0.x + (r.x - c0.x) * sc, c0.y + (r.y - c0.y) * sc, r.z + hh))
                verts.append(p)
                continue
            p = Vector((c0.x + (r.x - c0.x) * sh, c0.y + (r.y - c0.y) * sh, r.z + (z_top - r.z) * sv))
            if 0 < j < NR:  # nunca dentro do crânio
                loc, nor, _, dist = bvh.find_nearest(p)
                if loc is not None and (p - loc).dot(nor) < folga:
                    p = loc + nor * folga
            verts.append(p)
    # copa monotônica: de baixo para cima nunca alarga (senão a faixa aperta e o boné vira chapéu-coco)
    for k in (range(NA) if forma != 'quepe' else []):
        rmax = 0.0
        for j in range(NR, -1, -1):
            p = verts[j * NA + k]
            h = Vector((p.x - c0.x, p.y - c0.y, 0.0))
            r = h.length
            if r < rmax and h.length > 1e-6:
                h = h.normalized() * rmax
                verts[j * NA + k] = Vector((c0.x + h.x, c0.y + h.y, p.z))
            rmax = max(rmax, r)
    if forma == 'capacete':
        # capacete: casco liso. Empurrado para fora do crânio ponto a ponto, ele ficava com um vinco no meio da testa;
        # o raio de cada anel é dilatado (nunca entra no crânio) e alisado em volta.
        for j in range(0, NR):  # inclui a borda (o vinco descia até ela)
            pts = verts[j * NA:(j + 1) * NA]
            dx = np.array([p.x - c0.x for p in pts]); dy = np.array([p.y - c0.y for p in pts])
            rho, phi = np.hypot(dx, dy), np.arctan2(dy, dx)
            rho = np.maximum(rho, np.maximum(np.roll(rho, 1), np.roll(rho, -1)))
            for _ in range(3):
                rho = (np.roll(rho, 2) + 2 * np.roll(rho, 1) + 3 * rho + 2 * np.roll(rho, -1) + np.roll(rho, -2)) / 9
            for k in range(NA):
                verts[j * NA + k] = Vector((c0.x + rho[k] * math.cos(phi[k]), c0.y + rho[k] * math.sin(phi[k]), pts[k].z))
    anel = [verts[k].copy() for k in range(NA)]
    grade = [v.copy() for v in verts]
    ANEL.clear()
    ANEL.update(c0=(c0.x, c0.y, c0.z), anel=np.array([v[:] for v in anel]), forma=forma)
    faces = []
    for j in range(NR):
        for k in range(NA):
            a0, a1 = j * NA + k, j * NA + (k + 1) % NA
            faces.append((a0, a1, a1 + NA, a0 + NA))
    copa_me = bpy.data.meshes.new('bone')
    copa_me.from_pydata([tuple(v) for v in verts], [], faces)
    bmc = bmesh.new()
    bmc.from_mesh(copa_me)
    bmesh.ops.remove_doubles(bmc, verts=bmc.verts, dist=0.0005)  # o último anel vira o topo
    bmesh.ops.recalc_face_normals(bmc, faces=bmc.faces)
    bmc.to_mesh(copa_me)
    bmc.free()
    for pl in copa_me.polygons:
        pl.use_smooth = True
    bc = np.array([v[:] for v in anel])
    ang = np.array([((f + math.pi) % (2 * math.pi)) - math.pi for f in angs])  # -pi..pi, 0 na frente

    if not cfg.get('aba'):
        copa = bpy.data.objects.new('bone', copa_me)
        bpy.context.collection.objects.link(copa)
        if cfg.get('espessura'):
            sol = copa.modifiers.new('esp', 'SOLIDIFY')
            sol.thickness = cfg['espessura']
            sol.offset = 1.0
            bpy.context.view_layer.objects.active = copa
            bpy.ops.object.select_all(action='DESELECT')
            copa.select_set(True)
            bpy.ops.object.modifier_apply(modifier='esp')
        _uv_smart(copa)
        pecas = [dict(obj=copa, parte='bone', textura='bone', cor='#ffffff', aspereza=cfg.get('aspereza', 0.85),
                      rim=0.16, duplo=True, osso='cabeca')]
        if cfg.get('viseira'):
            pecas.append(_viseira(grade, NR, NA, angs, c0, cfg))
        return pecas

    # ─── aba ───
    meia = math.radians(cfg.get('aba_abre', 64))
    sel = np.abs(ang) < meia + 0.15
    bc, ang = bc[sel], ang[sel]
    ordem = np.argsort(ang)
    bc, ang = bc[ordem], ang[ordem]
    cols = np.linspace(-meia, meia, 25)
    zf = np.interp(cols, ang, bc[:, 2]) + 0.002
    xs = np.interp(cols, ang, bc[:, 0])
    ys = np.interp(cols, ang, bc[:, 1])
    comp = cfg.get('aba_comp', 0.075)
    incl = math.radians(cfg.get('aba_incl', 10))  # aba aponta um pouco para baixo
    curva = cfg.get('aba') == 'curva'
    LIN = 6
    verts, faces = [], []
    for j, a in enumerate(cols):
        dirh = Vector((math.sin(a), -math.cos(a), 0.0))
        L = comp * max(0.0, math.cos(min(1.0, abs(a) / meia) * math.pi / 2)) ** 0.6  # meia elipse: some nas pontas
        for i in range(LIN + 1):
            t = i / LIN
            p = Vector((xs[j], ys[j], zf[j])) + dirh * (L * t) * math.cos(incl)
            p.z -= L * t * math.sin(incl)
            if curva:  # aba curva: os lados dobram para baixo
                p.z -= 0.022 * (abs(a) / meia) ** 2 * t
            verts.append(p)
    for j in range(len(cols) - 1):
        for i in range(LIN):
            a0 = j * (LIN + 1) + i
            b0 = (j + 1) * (LIN + 1) + i
            faces.append((a0, b0, b0 + 1, a0 + 1))
    aba_me = bpy.data.meshes.new('aba')
    aba_me.from_pydata([tuple(v) for v in verts], [], faces)
    aba = bpy.data.objects.new('aba', aba_me)
    sol = aba.modifiers.new('espessura', 'SOLIDIFY')
    sol.thickness = 0.004
    sol.offset = 0.0
    copa = bpy.data.objects.new('bone', copa_me)
    for o in (copa, aba):
        bpy.context.collection.objects.link(o)
    # uma peça só (UV próprio para a pintura do boné)
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = aba
    aba.select_set(True)
    bpy.ops.object.modifier_apply(modifier='espessura')
    copa.select_set(True)
    bpy.context.view_layer.objects.active = copa
    bpy.ops.object.join()
    _uv_smart(copa)
    return [dict(obj=copa, parte='bone', textura='bone', cor='#ffffff', aspereza=cfg.get('aspereza', 0.85), rim=0.16,
                 duplo=True, osso='cabeca')]


def _uv_smart(ob):
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    while ob.data.uv_layers:
        ob.data.uv_layers.remove(ob.data.uv_layers[0])
    ob.data.uv_layers.new(name='UVMap')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(50), island_margin=0.01)
    bpy.ops.object.mode_set(mode='OBJECT')


def _viseira(grade, NR, NA, angs, c0, cfg):
    """Viseira levantada do capacete da tropa de choque: casca curva por fora da frente da copa."""
    j0, j1 = cfg.get('viseira_j', (3, 8))
    meia = math.radians(cfg.get('viseira_abre', 80))
    ks = sorted([k for k in range(NA) if abs(((angs[k] + math.pi) % (2 * math.pi)) - math.pi) <= meia],
                key=lambda k: ((angs[k] + math.pi) % (2 * math.pi)) - math.pi)
    verts, faces = [], []
    # a copa tem vincos (onde ela desvia do crânio): copiada ponto a ponto, a viseira saía em duas placas tortas.
    # Aqui o raio horizontal de cada linha é dilatado (fica por fora da copa) e alisado ao longo da linha e entre linhas.
    n = j1 - j0 + 1
    # faixa de altura fixa (borda reta): seguindo as linhas da copa, a borda de baixo caía nas laterais e a viseira
    # virava duas asas. Cada coluna da copa é interpolada nas mesmas alturas, da testa para cima.
    G = np.array([[grade[j * NA + k][:] for j in range(NR + 1)] for k in ks])  # (colunas, todas as linhas, 3)
    meio = int(np.argmin([abs(((angs[k] + math.pi) % (2 * math.pi)) - math.pi) for k in ks]))
    za = G[meio, 0, 2] + cfg.get('viseira_sobe', 0.012)
    zb = min(za + cfg.get('viseira_alto', 0.055), G[meio, :, 2].max() - 0.025)
    zs = np.linspace(za, zb, n)
    P = np.zeros((len(ks), n, 3))
    for a in range(len(ks)):
        col = G[a]
        ordem = np.argsort(col[:, 2])
        zc, rc = col[ordem, 2], np.hypot(col[ordem, 0] - c0.x, col[ordem, 1] - c0.y)
        ph = math.atan2(col[0, 1] - c0.y, col[0, 0] - c0.x)
        r = np.interp(zs, zc, rc)
        P[a, :, 0], P[a, :, 1], P[a, :, 2] = c0.x + r * math.cos(ph), c0.y + r * math.sin(ph), zs
    dx, dy = P[..., 0] - c0.x, P[..., 1] - c0.y
    rho, phi = np.hypot(dx, dy), np.arctan2(dy, dx)
    m = len(ks)
    for _ in range(2):
        rho = np.max([rho[np.clip(np.arange(m) + d, 0, m - 1)] for d in range(-2, 3)], axis=0)
    for _ in range(6):
        rho = np.mean([rho[np.clip(np.arange(m) + d, 0, m - 1)] for d in range(-3, 4)], axis=0)
    for _ in range(2):
        rho = (rho[:, np.clip(np.arange(n) - 1, 0, n - 1)] + 2 * rho + rho[:, np.clip(np.arange(n) + 1, 0, n - 1)]) / 4
    rho = rho + cfg.get('viseira_folga', 0.011)
    for a in range(m):
        for b in range(n):
            verts.append(Vector((c0.x + rho[a, b] * math.cos(phi[a, b]), c0.y + rho[a, b] * math.sin(phi[a, b]), P[a, b, 2])))
    for a in range(len(ks) - 1):
        for b in range(n - 1):
            q0, q1 = a * n + b, (a + 1) * n + b
            faces.append((q0, q1, q1 + 1, q0 + 1))
    me = bpy.data.meshes.new('viseira')
    me.from_pydata([tuple(v) for v in verts], [], faces)
    for pl in me.polygons:
        pl.use_smooth = True
    ob = bpy.data.objects.new('viseira', me)
    bpy.context.collection.objects.link(ob)
    sol = ob.modifiers.new('esp', 'SOLIDIFY')
    sol.thickness = 0.004
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.ops.object.modifier_apply(modifier='esp')
    _uv_smart(ob)
    return dict(obj=ob, parte='viseira', textura=None, cor=cfg.get('viseira_cor', '#26303a'), aspereza=0.12, rim=0.3,
                metal=0.3, duplo=True, osso='cabeca')


def mascara_gas(pele, m, cfg):
    """Meia máscara de gás (nariz, boca e queixo) com filtro na frente: casca moldada pela frente do rosto.
    Cada ponto de uma grade (x, z) é o primeiro toque de um raio vindo da frente (a cavidade da boca e do nariz não
    entra); a frente é "dilatada" (a casca passa por cima do nariz e do lábio sem encostar) e alisada."""
    import bmesh as _bm
    zo, nar = m['zo'], m['nariz']
    qz = m['queixo'].z
    dg = bpy.context.evaluated_depsgraph_get()
    bvh = BVHTree.FromObject(pele, dg)
    z0, z1 = qz - 0.018, zo - 0.016  # do queixo até o meio do nariz
    xw = cfg.get('largura', 0.064)
    NX, NZ = 25, 21
    zs = np.linspace(z0, z1, NZ)
    # contorno de superelipse (mais redondo em cima, no nariz; mais cheio embaixo, no queixo): cada linha da grade
    # vai de borda a borda, então o contorno sai liso (recortar a grade retangular deixava degraus)
    zc, hz = (z0 + z1) / 2, (z1 - z0) / 2
    tz = np.clip(np.abs((zs - zc) / hz), 0, 1)
    pz = np.where(zs > zc, 2.2, 3.2)
    larg = xw * np.maximum(0.3, (1 - tz ** pz) ** (1 / pz))
    X = np.array([np.linspace(-l, l, NX) for l in larg])
    Y = np.full((NZ, NX), np.nan)
    for a, z in enumerate(zs):
        for b in range(NX):
            hit = bvh.ray_cast(Vector((float(X[a, b]), -0.6, float(z))), Vector((0, 1, 0)), 0.8)
            if hit[0] is not None:
                Y[a, b] = hit[0].y
    # buraco (fora do rosto): o vizinho mais atrás
    # embaixo do queixo o raio pega o pescoço lá atrás: a casca não recua além do queixo (nem buraco)
    Y = np.where(np.isnan(Y), m['queixo'].y + 0.03, np.minimum(Y, m['queixo'].y + 0.03))
    # dilata para a frente (y menor = mais à frente) e alisa: a casca não segue o vão entre nariz e lábio
    for _ in range(3):
        Yp = np.pad(Y, 1, mode='edge')
        Y = np.min([Yp[1 + da:NZ + 1 + da, 1 + db:NX + 1 + db] for da in (-1, 0, 1) for db in (-1, 0, 1)], axis=0)
    for _ in range(6):
        Yp = np.pad(Y, 1, mode='edge')
        Y = (Yp[:-2, 1:-1] + Yp[2:, 1:-1] + Yp[1:-1, :-2] + Yp[1:-1, 2:] + 2 * Y) / 6
    Y -= cfg.get('folga', 0.006)
    # as laterais recuam para a bochecha (a máscara abraça o rosto)
    Y = Y + (np.abs(X) / xw) ** 2 * cfg.get('abraco', 0.012)
    idx = -np.ones((NZ, NX), int)
    verts, faces = [], []
    for a in range(NZ):
        for b in range(NX):
            idx[a, b] = len(verts)
            verts.append((float(X[a, b]), float(Y[a, b]), float(zs[a])))
    for a in range(NZ - 1):
        for b in range(NX - 1):
            q = (idx[a, b], idx[a, b + 1], idx[a + 1, b + 1], idx[a + 1, b])
            if min(q) >= 0:
                faces.append(q)
    me = bpy.data.meshes.new('mascara')
    me.from_pydata(verts, [], faces)
    for pl in me.polygons:
        pl.use_smooth = True
    ob = bpy.data.objects.new('mascara', me)
    bpy.context.collection.objects.link(ob)
    bm = _bm.new()
    bm.from_mesh(me)
    _bm.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    sol = ob.modifiers.new('esp', 'SOLIDIFY')
    sol.thickness = 0.005
    sol.offset = 0
    bpy.ops.object.modifier_apply(modifier='esp')
    _uv_smart(ob)
    # y da frente da casca na linha da boca (o filtro encosta nela)
    b0 = NX // 2
    a0 = int(np.argmin(np.abs(zs - (m['sto'] - 0.004))))
    yb = float(Y[a0, b0])
    # filtro redondo na frente da boca, apontando para a frente e um pouco para baixo
    bmf = _bm.new()
    from mathutils import Matrix
    c = Vector((0.0, yb - 0.008, m['sto'] - 0.004))
    eixo = Vector((0.0, -1.0, -0.45)).normalized()
    rot = Vector((0, 0, 1)).rotation_difference(eixo).to_matrix().to_4x4()
    _bm.ops.create_cone(bmf, cap_ends=True, segments=24, radius1=0.024, radius2=0.022, depth=0.03,
                        matrix=Matrix.Translation(c) @ rot)
    for s in (-1, 1):  # dois filtros menores dos lados
        cs = Vector((s * 0.034, yb + 0.018, m['sto'] - 0.002))
        es = Vector((s * 0.8, -0.6, -0.3)).normalized()
        rs = Vector((0, 0, 1)).rotation_difference(es).to_matrix().to_4x4()
        _bm.ops.create_cone(bmf, cap_ends=True, segments=18, radius1=0.016, radius2=0.015, depth=0.018,
                            matrix=Matrix.Translation(cs) @ rs)
    mf = bpy.data.meshes.new('filtro')
    bmf.to_mesh(mf)
    bmf.free()
    for pl in mf.polygons:
        pl.use_smooth = len(pl.vertices) == 4
    fo = bpy.data.objects.new('filtro', mf)
    bpy.context.collection.objects.link(fo)
    _uv_smart(fo)
    return [dict(obj=ob, parte='mascara', textura=None, cor=cfg.get('cor', '#25262a'), aspereza=0.6, rim=0.18, osso='cabeca'),
            dict(obj=fo, parte='filtro', textura=None, cor=cfg.get('cor_filtro', '#3a3d43'), aspereza=0.4, rim=0.2,
                 metal=0.2, osso='cabeca')]


def oculos(pele, m, cfg=None):
    """Óculos escuros de aviador (o jogo liga ou desliga por boneco)."""
    import bmesh as _bm
    from mathutils import Matrix
    cfg = cfg or {}
    bm = _bm.new()
    co = np.array([v.co[:] for v in pele.data.vertices])
    for o in m['olhos']:
        s = 1 if o.x > 0 else -1
        c = Vector((o.x + s * 0.002, o.y - 0.026, o.z - 0.002))
        rot = Matrix.Rotation(math.radians(90), 4, 'X') @ Matrix.Rotation(math.radians(-8 * s), 4, 'Z')
        esc = Matrix.Diagonal((0.0185, 0.0145, 1.0, 1.0))
        r = _bm.ops.create_circle(bm, cap_ends=True, segments=28, radius=1.0, matrix=Matrix.Translation(c) @ rot @ esc)
        # haste: da borda de fora até a orelha
        lado = co[(np.abs(co[:, 2] - o.z) < 0.01) & (co[:, 1] < m['orelha_y'] + 0.01) & (co[:, 1] > m['orelha_y'] - 0.06)]
        xo = float(np.abs(lado[:, 0]).max()) + 0.003 if len(lado) else 0.075
        a = Vector((s * (abs(o.x) + 0.019), o.y - 0.022, o.z + 0.004))
        b = Vector((s * xo, m['orelha_y'] + 0.008, o.z + 0.006))
        meio = (a + b) / 2
        d = b - a
        rot_h = Vector((1, 0, 0)).rotation_difference(d.normalized()).to_matrix().to_4x4()
        _bm.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation(meio) @ rot_h @ Matrix.Diagonal((d.length, 0.0022, 0.003, 1.0)))
    ponte = Vector((0.0, m['olhos'][0].y - 0.028, m['olhos'][0].z + 0.006))
    _bm.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation(ponte) @ Matrix.Diagonal((0.018, 0.002, 0.0025, 1.0)))
    me = bpy.data.meshes.new('oculos')
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new('oculos', me)
    bpy.context.collection.objects.link(ob)
    sol = ob.modifiers.new('esp', 'SOLIDIFY')
    sol.thickness = 0.0015
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.ops.object.modifier_apply(modifier='esp')
    _uv_smart(ob)
    return dict(obj=ob, parte='oculos', textura=None, cor=cfg.get('cor', '#101418'), aspereza=0.08, rim=0.4, metal=0.6,
                osso='cabeca')


def cabelo_longo(pele, m, cfg, juntas_b):
    """Cabelo liso comprido saindo de baixo do boné (lados e nuca), caindo até o peito por cima dos ombros.
    Cada fita cresce em segmentos com o peso e é empurrada para fora do corpo (não atravessa ombro nem peito).
    juntas_b: {'N0': Vector, 'S': [Vector, Vector]} no espaço do Blender."""
    rng = np.random.default_rng(cfg.get('semente', 3))
    z_faixa = _faixa(m, cfg)
    me = pele.data
    me.calc_loop_triangles()
    co = np.array([v.co[:] for v in me.vertices])
    vn = np.array([v.normal[:] for v in me.vertices])
    bvh = BVHTree.FromObject(pele, bpy.context.evaluated_depsgraph_get())
    tris = np.array([t.vertices[:] for t in me.loop_triangles])
    cy, oy, zo = m['cy_cab'], m['orelha_y'], m['zo']
    zc = co[tris][:, :, 2].mean(1)
    yc = co[tris][:, :, 1].mean(1)
    zf = np.array([z_faixa(y) for y in yc])
    # raiz: faixa logo abaixo da borda do boné, das têmporas para trás
    cand = tris[(zc < zf + 0.004) & (zc > zf - cfg.get('raiz_alt', 0.03)) & (yc > oy - cfg.get('temporas', 0.03))
                & (zc > zo - 0.06)]
    A, B, C = co[cand[:, 0]], co[cand[:, 1]], co[cand[:, 2]]
    area = np.linalg.norm(np.cross(B - A, C - A), axis=1) / 2
    nper = rng.poisson(area * cfg.get('cards_m2', 120000))
    idx = np.repeat(np.arange(len(cand)), nper)
    r1, r2 = rng.random(len(idx)), rng.random(len(idx))
    s1 = np.sqrt(r1)
    bw = np.stack([1 - s1, s1 * (1 - r2), s1 * r2], 1)
    T = cand[idx]
    P0 = (co[T] * bw[:, :, None]).sum(1)
    N0 = (vn[T] * bw[:, :, None]).sum(1)
    N0 /= np.linalg.norm(N0, axis=1, keepdims=True)
    k = len(P0)
    print('cabelo', k, 'mechas')
    L = cfg.get('comp', 0.3) * rng.uniform(0.8, 1.1, k)
    W = cfg.get('largura', 0.011) * rng.uniform(0.8, 1.25, k)
    SEG = cfg.get('seg', 10)
    folga = cfg.get('folga', 0.018)  # longe da pele o bastante para passar por cima da camiseta
    # tras > 0: o cabelo cai para trás (atrás da orelha e do ombro, pelas costas)
    baixo_tras = Vector((0, cfg.get('tras', 0.0), -1)).normalized()
    # mechas da frente: parte das que nascem perto da orelha cai para a frente do ombro (por cima do peito)
    frente = (P0[:, 1] < oy + cfg.get('frente_ate', 0.03)) & (rng.random(k) < cfg.get('frente_frac', 0.0))
    print('cabelo', int(frente.sum()), 'mechas na frente do ombro')
    n0z = juntas_b['N0'].z
    verts, faces, uvs, nors, pesos = [], [], [], [], []
    col = rng.integers(0, 4, k)
    for i in range(k):
        baixo = Vector((0.18 * np.sign(P0[i][0]), cfg.get('frente', -0.3), -1)).normalized() if frente[i] else baixo_tras
        fg = folga + (cfg.get('frente_folga', 0.02) if frente[i] else 0.0)  # na frente a camiseta larga fica mais longe do peito
        p = Vector(P0[i]) + Vector(N0[i]) * (0.0015 + rng.random() * 0.0035)
        d = (Vector(N0[i]) * 0.15 + baixo).normalized()
        pts, nrs = [p.copy()], [Vector(N0[i])]
        for s in range(SEG):
            d = (d * 0.55 + baixo * 0.45 + Vector(rng.normal(0, cfg.get('ruido', 0.012), 3))).normalized()
            q = p + d * (L[i] / SEG)
            loc, nor, _, dist = bvh.find_nearest(q)
            if loc is not None:
                fora = (q - loc).dot(nor)
                f_alvo = cfg.get('folga_cabeca', 0.005) + (fg - cfg.get('folga_cabeca', 0.005)) * float(_snp(n0z + 0.03 - q.z, 0.0, 0.06))
                if fora < f_alvo:
                    q = q + nor * (f_alvo - fora)
            d = (q - p).normalized()
            p = q
            pts.append(p.copy())
            nrs.append(nor if loc is not None else nrs[-1])
        base = len(verts)
        u0, u1 = col[i] / 4 + 0.008, (col[i] + 1) / 4 - 0.008
        for s, (pp, nn) in enumerate(zip(pts, nrs)):
            f = s / SEG
            dd = (pts[min(s + 1, SEG)] - pts[max(s - 1, 0)]).normalized()
            a = dd.cross(nn)
            a = a.normalized() if a.length > 1e-6 else Vector((1, 0, 0))
            meia = W[i] * (1 - 0.35 * f) / 2
            verts += [pp - a * meia, pp + a * meia]
            uvs += [(u0, f), (u1, f)]
            nors += [nn, nn]
            wc = float(_snp(pp.z, n0z - 0.02, n0z + 0.05))  # embaixo do pescoço segue o peito
            pesos += [wc, wc]
            if s > 0:
                q0 = base + 2 * (s - 1)
                faces.append((q0, q0 + 1, q0 + 3, q0 + 2))
    mesh = bpy.data.meshes.new('cabelo')
    mesh.from_pydata([tuple(v) for v in verts], [], faces)
    uvl = mesh.uv_layers.new(name='UVMap')
    for poly in mesh.polygons:
        for li in poly.loop_indices:
            uvl.data[li].uv = uvs[mesh.loops[li].vertex_index]
    mesh.normals_split_custom_set_from_vertices([tuple(v) for v in nors])
    ob = bpy.data.objects.new('cabelo', mesh)
    bpy.context.collection.objects.link(ob)
    gc, gp = ob.vertex_groups.new(name='head'), ob.vertex_groups.new(name='spine_03')
    for vi, w in enumerate(pesos):
        if w > 0:
            gc.add([vi], w, 'REPLACE')
        if w < 1:
            gp.add([vi], 1 - w, 'REPLACE')
    return dict(obj=ob, parte='cabelo', textura='cabelo', cor='#ffffff', aspereza=0.62, rim=0.1, transp=True)
