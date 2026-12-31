"""Roupa a partir do próprio corpo: copia a região (camiseta, bermuda, tênis), infla, suaviza (o pano não entra
nas reentrâncias do corpo) e esconde a pele que ficou por baixo. As peças herdam o UV e os pesos do corpo.
"""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

EXTRA = {}  # medidas que a pintura usa (borda da gola, altura do peito, cinto)


def _b(p):  # jogo (x, y, z) -> Blender (x, -z, y)
    return Vector((p[0], -p[2], p[1]))


def _peso(obj, v, nomes):
    idx = {obj.vertex_groups[n].index for n in nomes if n in obj.vertex_groups}
    return sum(g.weight for g in v.groups if g.group in idx)


BRACO = {L: [f'upperarm_{L}', f'lowerarm_{L}', f'hand_{L}'] + [f'{d}_0{k}_{L}' for d in ('thumb', 'index', 'middle', 'ring', 'pinky') for k in (1, 2, 3)] for L in ('l', 'r')}
TRONCO = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'clavicle_l', 'clavicle_r']
PERNA = {L: [f'thigh_{L}', f'calf_{L}', f'foot_{L}', f'ball_{L}'] for L in ('l', 'r')}


OSSOS_MH = set(TRONCO + BRACO['l'] + BRACO['r'] + PERNA['l'] + PERNA['r'] + ['neck_01', 'head'])


def _aplicar(obj, mod):
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.ops.object.modifier_apply(modifier=mod.name)


def _uv_auto(obj):
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    if not obj.data.uv_layers:
        obj.data.uv_layers.new(name='UVMap')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.004)
    bpy.ops.object.mode_set(mode='OBJECT')


def pesos_de(obj, fonte, idx=None, k=4):
    """Pesos de cada vértice de obj = média dos k vértices mais perto do corpo (fonte), por 1/distância."""
    me = fonte.data
    idx = list(range(len(me.vertices))) if idx is None else list(idx)
    kd = KDTree(len(idx))
    for j, i in enumerate(idx):
        kd.insert(me.vertices[i].co, j)
    kd.balance()
    nomes = {g.index: g.name for g in fonte.vertex_groups if g.name in OSSOS_MH}
    vgs = {}
    for v in obj.data.vertices:
        acc = {}
        tot = 0.0
        for co, j, d in kd.find_n(v.co, k):
            w = 1.0 / max(d, 1e-4)
            tot += w
            for g in me.vertices[idx[j]].groups:
                if g.group in nomes:
                    acc[g.group] = acc.get(g.group, 0.0) + g.weight * w
        for gi, w in acc.items():
            nome = nomes[gi]
            if nome not in vgs:
                vgs[nome] = obj.vertex_groups.get(nome) or obj.vertex_groups.new(name=nome)
            vgs[nome].add([v.index], w / tot, 'REPLACE')


def _peso_fixo(obj, nome):
    g = obj.vertex_groups.new(name=nome)
    g.add(list(range(len(obj.data.vertices))), 1.0, 'REPLACE')


def _calcado(pele, Az, cano, nome='tenis'):
    """Tênis ou coturno: casco convexo do pé (e do cano), unido por remesh e alisado. Não copia o dedo do pé
    (o pé copiado e inflado virava garra). Os pesos vêm da pele mais perto."""
    me = pele.data
    co = [v.co.copy() for v in me.vertices]
    bm = bmesh.new()
    for s in (-1, 1):
        grupos = [[c for c in co if (c.x > 0) == (s > 0) and c.z < Az + 0.045]]
        if cano > 0.05:
            grupos.append([c for c in co if (c.x > 0) == (s > 0) and Az - 0.02 < c.z < Az + cano])
        for pts in grupos:
            vs = [bm.verts.new(c) for c in pts]
            bmesh.ops.convex_hull(bm, input=vs, use_existing_faces=False)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    nm = bpy.data.meshes.new(nome)
    bm.to_mesh(nm)
    bm.free()
    ob = bpy.data.objects.new(nome, nm)
    bpy.context.collection.objects.link(ob)
    rm = ob.modifiers.new('rm', 'REMESH')
    rm.mode = 'VOXEL'
    rm.voxel_size = 0.0042
    rm.adaptivity = 0.0
    _aplicar(ob, rm)
    sm = ob.modifiers.new('sm', 'SMOOTH')
    sm.factor = 0.6
    sm.iterations = 6
    _aplicar(ob, sm)
    dec = ob.modifiers.new('dec', 'DECIMATE')
    dec.ratio = min(1.0, 5000 / max(1, len(ob.data.polygons)))
    _aplicar(ob, dec)
    sm = ob.modifiers.new('sm2', 'SMOOTH')
    sm.factor = 0.5
    sm.iterations = 3
    _aplicar(ob, sm)
    ob.data.update()
    for v in ob.data.vertices:
        v.co += v.normal * (0.011 if v.co.z > 0.02 else 0.008)  # tênis grandão (Def Jam)
    for v in ob.data.vertices:
        if v.co.z < 0.014:
            v.co.z = -0.012  # sola grossa e reta, um pouco abaixo do chão do corpo
    for pl in ob.data.polygons:
        pl.use_smooth = True
    _uv_auto(ob)
    sel = [i for i, c in enumerate(co) if c.z < Az + max(cano, 0.045) + 0.03]
    pesos_de(ob, pele, sel)
    return ob


def _tenis_perfil(pele, Az, cano, nome='tenis', folga=0.013, bico=0.028, NS=28, NA=28, folga_cano=None, envolver=None):
    """Tênis de perfil (Def Jam): seções em superelipse ao longo do pé (calcanhar ao bico), sola reta e um pouco
    mais larga, bico arredondado; cano em volta do tornozelo no tênis alto e no coturno. UV limpo por pé."""
    me = pele.data
    co = np.array([v.co[:] for v in me.vertices])
    verts, uvs, faces = [], [], []

    def grade(pts, u0, u1, v0, v1, fechar=False):
        """pts[i][j]: anel i, ponto j (j de 0 a NA, o último repete o primeiro)."""
        base = len(verts)
        ni, nj = len(pts), len(pts[0])
        for i in range(ni):
            for j in range(nj):
                verts.append(tuple(pts[i][j]))
                uvs.append((u0 + (u1 - u0) * j / (nj - 1), v0 + (v1 - v0) * i / (ni - 1)))
        for i in range(ni - 1):
            for j in range(nj - 1):
                a = base + i * nj + j
                faces.append((a, a + 1, a + nj + 1, a + nj))
        if fechar:  # tampa as duas pontas (bico e calcanhar) com um leque até o centro do anel
            for i, sen in ((0, -1), (ni - 1, 1)):
                c = np.mean(np.array(pts[i][:-1]), axis=0)
                ic = len(verts)
                verts.append(tuple(c))
                uvs.append((u0 + (u1 - u0) * 0.5, v0 if i == 0 else v1))
                for j in range(nj - 1):
                    a = base + i * nj + j
                    faces.append((a + 1, a, ic) if sen < 0 else (a, a + 1, ic))

    for k, sx in enumerate((-1, 1)):
        F = co[((co[:, 0] > 0) == (sx > 0)) & (co[:, 2] < Az + 0.05)]
        m = F[:, :2].mean(0)
        C = np.cov((F[:, :2] - m).T)
        w_, V_ = np.linalg.eigh(C)
        d = V_[:, np.argmax(w_)]
        if d[1] > 0:
            d = -d  # para o bico (-y)
        pr = np.array([-d[1], d[0]])
        a = (F[:, :2] - m) @ d
        b = (F[:, :2] - m) @ pr
        a0, a1 = a.min() - 0.012, a.max() + bico
        aneis = []
        for i in range(NS + 1):
            t = i / NS
            at = a0 + (a1 - a0) * t
            sel = np.abs(a - at) < 0.014
            if sel.sum() < 4:  # além do pé: usa a fatia válida mais perto
                at_c = np.clip(at, a.min() + 0.01, a.max() - 0.01)
                sel = np.abs(a - at_c) < 0.016
            bl, bh = b[sel].min(), b[sel].max()
            bc, w = (bl + bh) / 2, (bh - bl) / 2 + folga
            ztop = max(0.058, min(F[sel, 2].max() + folga + 0.002, Az + 0.045))
            # bico e calcanhar arredondados
            fb = np.sqrt(max(0.0, 1 - ((t - 0.8) / 0.2) ** 2)) if t > 0.8 else 1.0
            fc = np.sqrt(max(0.0, 1 - ((0.1 - t) / 0.1) ** 2)) if t < 0.1 else 1.0
            fw = max(0.08, min(fb, fc) ** 0.7)
            zmid = 0.022
            zt = zmid + (ztop - zmid) * max(0.12, min(fb, fc) ** 0.9)
            anel = []
            for j in range(NA + 1):
                th = 2 * math.pi * j / NA - math.pi / 2  # começa embaixo, no meio
                c, sn = math.cos(th), math.sin(th)
                xb = math.copysign(abs(c) ** (2 / 2.6), c) * w * fw
                if sn >= 0:
                    zz = zmid + (zt - zmid) * abs(sn) ** (2 / 2.4)
                else:
                    zz = zmid - (zmid + 0.012) * abs(sn) ** (2 / 9.0)  # sola quase reta
                    xb *= 1.06  # a sola sai um pouco para fora
                pxy = m + d * at + pr * (bc + xb)
                anel.append((float(pxy[0]), float(pxy[1]), float(zz)))
            aneis.append(anel)
        u0 = 0.02 + 0.5 * k
        grade(aneis, u0, u0 + 0.46, 0.02, 0.6, fechar=True)
        if cano > 0.05:  # cano: tubo em volta do tornozelo, do pé até o topo
            # envolver: peças que entram no cano (calça por dentro do coturno); o tubo passa por fora delas também
            Lc = co if not envolver else np.vstack([co] + [np.array([v.co[:] for v in o.data.vertices]) for o in envolver])
            L = Lc[((Lc[:, 0] > 0) == (sx > 0)) & (Lc[:, 2] > Az - 0.02) & (Lc[:, 2] < Az + cano + 0.01)]
            zs = np.linspace(Az - 0.01, Az + cano, 7)
            R = np.zeros((len(zs), NA + 1))
            centros = []
            for k_, zz in enumerate(zs):
                # a canela do MakeHuman tem anéis espaçados: no cano alto do coturno a fatia pode cair entre dois
                for jan in (0.012, 0.02, 0.03, 0.045):
                    fa = L[np.abs(L[:, 2] - zz) < jan]
                    if len(fa) >= 6:
                        break
                cxy = fa[:, :2].mean(0)
                centros.append(cxy)
                for j in range(NA + 1):
                    th = 2 * math.pi * j / NA
                    dr = np.array([math.sin(th), -math.cos(th)])
                    R[k_, j] = max(0.03, ((fa[:, :2] - cxy) @ dr).max())
            # cada anel saía com o seu contorno (fatias da canela em alturas diferentes): o topo ficava serrilhado e a
            # calça furava o couro. Agora o raio é o maior dos vizinhos (de cima e de baixo) e é alisado em volta.
            R = np.maximum(R, (np.vstack([R[:1], R[:-1]]) + 2 * R + np.vstack([R[1:], R[-1:]])) / 4)  # só alarga
            Rc = R[:, :-1]
            Rc = (np.roll(Rc, 2, 1) + np.roll(Rc, 1, 1) * 2 + Rc * 3 + np.roll(Rc, -1, 1) * 2 + np.roll(Rc, -2, 1)) / 9
            R = np.hstack([Rc, Rc[:, :1]])
            tubo = []
            for k_, zz in enumerate(zs):
                cxy = centros[k_]
                anel = []
                for j in range(NA + 1):
                    th = 2 * math.pi * j / NA
                    dr = np.array([math.sin(th), -math.cos(th)])
                    boca = 0.003 if envolver else 0.006  # a boca do cano abre um pouco (com a calça dentro, quase nada)
                    r = R[k_, j] + (folga if folga_cano is None else folga_cano) + 0.002 + boca * (zz > Az + cano - 0.02)
                    pxy = cxy + dr * r
                    anel.append((float(pxy[0]), float(pxy[1]), float(zz)))
                tubo.append(anel)
            grade(tubo, u0, u0 + 0.46, 0.66, 0.98)
    nm = bpy.data.meshes.new(nome)
    nm.from_pydata(verts, [], faces)
    uvl = nm.uv_layers.new(name='UVMap')
    for pl in nm.polygons:
        pl.use_smooth = True
        for li in pl.loop_indices:
            uvl.data[li].uv = uvs[nm.loops[li].vertex_index]
    bm = bmesh.new()
    bm.from_mesh(nm)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)  # a costura do anel some (normal lisa); o UV fica
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(nm)
    bm.free()
    ob = bpy.data.objects.new(nome, nm)
    bpy.context.collection.objects.link(ob)
    sel = [i for i, c in enumerate(co) if c[2] < Az + max(cano, 0.045) + 0.03]
    pesos_de(ob, pele, sel)
    return ob


def _anel_fora(objs, centro, zs, nang=48, folga=0.005):
    """Anéis horizontais (um por z) logo por fora dos objetos: raio do centro até a superfície mais de fora."""
    dg = bpy.context.evaluated_depsgraph_get()
    bvhs = [BVHTree.FromObject(o, dg) for o in objs]
    aneis = []
    for z in zs:
        anel = []
        for k in range(nang):
            f = 2 * math.pi * k / nang
            d = Vector((math.sin(f), -math.cos(f), 0.0))
            o = Vector((centro[0], centro[1], z))
            r = 0.0
            for b in bvhs:
                hit = b.ray_cast(o, d, 0.5)
                if hit[0] is not None:
                    r = max(r, (hit[0] - o).length)
            anel.append(o + d * ((r or 0.14) + folga))
        aneis.append(anel)
    return aneis


def _faixa_de_aneis(aneis, nome):
    nang = len(aneis[0])
    verts = [tuple(p) for a in aneis for p in a]
    faces = [(j * nang + k, j * nang + (k + 1) % nang, (j + 1) * nang + (k + 1) % nang, (j + 1) * nang + k)
             for j in range(len(aneis) - 1) for k in range(nang)]
    me = bpy.data.meshes.new(nome)
    me.from_pydata(verts, [], faces)
    for pl in me.polygons:
        pl.use_smooth = True
    ob = bpy.data.objects.new(nome, me)
    bpy.context.collection.objects.link(ob)
    return ob


def _copiar(obj, manter, nome):
    novo = obj.copy()
    novo.data = obj.data.copy()
    novo.name = nome
    bpy.context.collection.objects.link(novo)
    bm = bmesh.new()
    bm.from_mesh(novo.data)
    bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.verts[i] for i in range(len(bm.verts)) if not manter[i]], context='VERTS')
    bm.to_mesh(novo.data)
    bm.free()
    return novo


def _aneis(obj, regiao, n):
    """Vértices da região a até n arestas da borda (para não abrir buraco na pele perto da barra)."""
    me = obj.data
    viz = [[] for _ in me.vertices]
    for e in me.edges:
        a, b = e.vertices
        viz[a].append(b)
        viz[b].append(a)
    perto = {i for i in range(len(me.vertices)) if regiao[i] and any(not regiao[j] for j in viz[i])}
    fronteira = set(perto)
    for _ in range(n):
        nova = {j for i in fronteira for j in viz[i] if regiao[j] and j not in perto}
        perto |= nova
        fronteira = nova
    return perto


def _inflar(obj, desloc, suave, repete, folga_baixo=0.0, z_barra=None, abrir=0.0):
    """Empurra pela normal, suaviza e, na barra, abre um pouco (pano largo)."""
    me = obj.data
    me.calc_normals_split() if hasattr(me, 'calc_normals_split') else None
    for v in me.vertices:
        d = desloc(v.co)
        v.co += v.normal * d
    m = obj.modifiers.new('suave', 'SMOOTH')
    m.factor = suave
    m.iterations = repete
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.ops.object.modifier_apply(modifier='suave')
    # a suavização encolhe: devolve parte pela normal
    me.update()
    for v in me.vertices:
        v.co += v.normal * 0.004
    if z_barra is not None and abrir:
        cx = sum(v.co.x for v in me.vertices) / len(me.vertices)
        cy = sum(v.co.y for v in me.vertices) / len(me.vertices)
        for v in me.vertices:
            t = max(0.0, min(1.0, (z_barra + 0.08 - v.co.z) / 0.08))
            if t > 0:
                r = Vector((v.co.x - cx, v.co.y - cy, 0))
                if r.length > 1e-6:
                    v.co += r.normalized() * abrir * t * t


def _suave01(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def _bilinear(T, fa, fk, nb, nk):
    """T[a][k] com a circular (em volta) e k preso nas pontas, interpolado (sem degrau entre faixas)."""
    a0 = math.floor(fa)
    wa = fa - a0
    k0 = max(0, min(nk - 1, math.floor(fk)))
    k1 = max(0, min(nk - 1, k0 + 1))
    wk = max(0.0, min(1.0, fk - math.floor(fk))) if k1 != k0 else 0.0
    a0, a1 = a0 % nb, (a0 + 1) % nb
    return ((T[a0][k0] * (1 - wa) + T[a1][k0] * wa) * (1 - wk) + (T[a0][k1] * (1 - wa) + T[a1][k1] * wa) * wk)


def _por_fora(de_fora, de_dentro, z_max, folga=0.008):
    """Empurra a peça de fora (camiseta) para fora da de dentro (calça) onde as duas se cruzam."""
    dg = bpy.context.evaluated_depsgraph_get()
    bvh = BVHTree.FromObject(de_dentro, dg)
    me = de_fora.data
    n = 0
    for v in me.vertices:
        if v.co.z > z_max:
            continue
        loc, nor, _, d = bvh.find_nearest(v.co)
        if loc is None or d > 0.06:
            continue
        s = (v.co - loc).dot(nor)
        if s < folga:
            v.co = loc + nor * folga + (v.co - loc - nor * s)
            n += 1
    me.update()
    print('por fora:', n, 'vértices da', de_fora.name, 'saíram de dentro da', de_dentro.name)


def _casco2d(pts):
    """Casco convexo 2D (cadeia monótona), no sentido anti-horário."""
    P = sorted(set(pts))
    if len(P) < 3:
        return P
    cr = lambda o, a, b: (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, hi = [], []
    for p in P:
        while len(lo) >= 2 and cr(lo[-2], lo[-1], p) <= 0:
            lo.pop()
        lo.append(p)
    for p in reversed(P):
        while len(hi) >= 2 and cr(hi[-2], hi[-1], p) <= 0:
            hi.pop()
        hi.append(p)
    return lo[:-1] + hi[:-1]


def _raio_casco(H, th, c=(0.0, 0.0)):
    """Distância de c até a borda do polígono H na direção th (0 se o raio não cruza)."""
    dx, dy = math.cos(th), math.sin(th)
    best = 0.0
    n = len(H)
    for j in range(n):
        ax, ay = H[j][0] - c[0], H[j][1] - c[1]
        bx, by = H[(j + 1) % n][0] - c[0], H[(j + 1) % n][1] - c[1]
        ex, ey = bx - ax, by - ay
        den = dx * ey - dy * ex
        if abs(den) < 1e-12:
            continue
        t = (ax * ey - ay * ex) / den
        u = (ax * dy - ay * dx) / den
        if t > 0 and -1e-9 <= u <= 1 + 1e-9:
            best = max(best, t)
    return best


def _tubo_manga(obj, S, E, lados=(0, 1), nb=24, dt=0.04, encolhe=0.996, t_ini=0.12):
    """Manga de camiseta larga: em volta do eixo ombro→cotovelo cada fatia vira o casco convexo do braço e o raio
    nunca diminui até a barra (cai como tubo solto, em vez de abraçar o músculo)."""
    me = obj.data
    me.update()
    for i in lados:
        L = BRACO['r' if i == 0 else 'l']
        ids = [v.index for v in me.vertices if _peso(obj, v, L) > 0.5]
        if not ids:
            continue
        u = (E[i] - S[i])
        comp = u.length
        u = u.normalized()
        p1 = Vector((0, 0, 1)) - u * u.z
        if p1.length < 1e-6:
            p1 = Vector((0, 1, 0)) - u * u.y
        p1.normalize()
        p2 = u.cross(p1)
        ts = {}
        nk = int(1.6 / dt) + 2
        fat = [[] for _ in range(nk)]
        for vi in ids:
            d = me.vertices[vi].co - S[i]
            t = d.dot(u) / comp
            k = max(0, min(nk - 1, int((t + 0.2) / dt)))
            x, y = d.dot(p1), d.dot(p2)
            ts[vi] = (t, k, x, y)
            fat[k].append((x, y))
        alvo = [[0.0] * nk for _ in range(nb)]
        for k in range(nk):
            if len(fat[k]) < 6:
                continue
            H = _casco2d(fat[k])
            for a in range(nb):
                th = -math.pi + (a + 0.5) * 2 * math.pi / nb
                alvo[a][k] = _raio_casco(H, th)
        for a in range(nb):  # do ombro para a barra o raio não diminui
            for k in range(1, nk):
                alvo[a][k] = max(alvo[a][k], alvo[a][k - 1] * encolhe)
        for _ in range(3):  # alisa em volta
            alvo = [[(alvo[(a - 1) % nb][k] + 2 * alvo[a][k] + alvo[(a + 1) % nb][k]) / 4 for k in range(nk)] for a in range(nb)]
        for vi, (t, k, x, y) in ts.items():
            r = math.hypot(x, y)
            if r < 1e-6:
                continue
            th = math.atan2(y, x)
            al = _bilinear(alvo, (th + math.pi) / (2 * math.pi) * nb - 0.5, (t + 0.2) / dt - 0.5, nb, nk)
            if al <= r:
                continue
            w = _suave01((t - t_ini) / 0.12)  # perto do sovaco entra aos poucos
            nr = r + (al - r) * w
            v = me.vertices[vi]
            v.co += (p1 * (x / r) + p2 * (y / r)) * (nr - r)


def _alisar_gola(obj, centro, z_min, r_max, passes=4, janela=6):
    """Borda da gola sem dente: alisa altura e raio da borda em volta do pescoço (média móvel circular)."""
    import bmesh as _bm
    me = obj.data
    bm = _bm.new()
    bm.from_mesh(me)
    borda = [v for v in bm.verts if v.is_boundary and v.co.z > z_min
             and Vector((v.co.x - centro[0], v.co.y - centro[1], 0)).length < r_max]
    if len(borda) < 8:
        bm.free()
        return
    ang = lambda v: math.atan2(v.co.y - centro[1], v.co.x - centro[0])
    borda.sort(key=ang)
    n = len(borda)
    for _ in range(passes):
        zs = [v.co.z for v in borda]
        rs = [Vector((v.co.x - centro[0], v.co.y - centro[1], 0)).length for v in borda]
        for j, v in enumerate(borda):
            viz = [(j + d) % n for d in range(-janela, janela + 1)]
            z = sum(zs[q] for q in viz) / len(viz)
            r = sum(rs[q] for q in viz) / len(viz)
            a = ang(v)
            v.co.z = z
            v.co.x = centro[0] + r * math.cos(a)
            v.co.y = centro[1] + r * math.sin(a)
    bm.to_mesh(me)
    bm.free()
    me.update()


def _cair(obj, peito_z, barra, folga=0.016, folga_manga=0.022, nb=48, dz=0.02, folga_ombro=None):
    """Pano largo: abaixo do peito, a camiseta cai reta do ponto mais largo acima (peito, barriga, omoplata).
    A manga fica folgada e abre na ponta. folga_ombro: folga em cima do peito (o ombro não estufa)."""
    import math
    me = obj.data
    me.update()
    eh_braco = [max(_peso(obj, v, BRACO[L]) for L in ('l', 'r')) > 0.5 for v in me.vertices]
    fo = folga if folga_ombro is None else folga_ombro
    for v in me.vertices:
        if eh_braco[v.index]:
            v.co += v.normal * folga_manga
        else:
            t = _suave01((peito_z + 0.07 - v.co.z) / 0.09)  # 0 no ombro, 1 do peito para baixo
            v.co += v.normal * (fo + (folga - fo) * t)
    zs = [v.co.z for v in me.vertices]
    z0 = min(zs)
    nz = int((peito_z - z0) / dz) + 2
    rmax = [[0.0] * nz for _ in range(nb)]
    cil = {}
    for v in me.vertices:
        if eh_braco[v.index]:
            continue
        th = math.atan2(v.co.y, v.co.x)
        r = math.hypot(v.co.x, v.co.y)
        a = int((th + math.pi) / (2 * math.pi) * nb) % nb
        k = max(0, min(nz - 1, int((v.co.z - z0) / dz)))
        cil[v.index] = (th, r, a, k)
        rmax[a][k] = max(rmax[a][k], r)
    # cada fatia vira o casco convexo do tronco (o pano estica por cima do vão entre os peitos e da coluna)
    fatias = [[] for _ in range(nz)]
    for i, (th, r, a, k) in cil.items():
        c = me.vertices[i].co
        fatias[k].append((c.x, c.y))
    for k in range(nz):
        if len(fatias[k]) < 8:
            continue
        H = _casco2d(fatias[k])
        for a in range(nb):
            th = -math.pi + (a + 0.5) * 2 * math.pi / nb
            rmax[a][k] = max(rmax[a][k], _raio_casco(H, th))
    # máximo de cima para baixo (o pano pendura) e alisado em volta
    for a in range(nb):
        for k in range(nz - 2, -1, -1):
            rmax[a][k] = max(rmax[a][k], rmax[a][k + 1] * 0.992)
    # alisa o raio-alvo em volta e na altura (o pano não copia calombo pequeno, como mamilo e costela)
    liso = rmax
    for _ in range(4):
        liso = [[(sum(liso[(a + d) % nb][k] for d in (-2, -1, 0, 1, 2)) / 5) * 0.5 + max(liso[a][max(0, k - 1):k + 2]) * 0.5 for k in range(nz)] for a in range(nb)]
    for i, (th, r, a, k) in cil.items():
        v = me.vertices[i]
        if v.co.z >= peito_z:
            continue
        alvo = _bilinear(liso, (th + math.pi) / (2 * math.pi) * nb - 0.5, (v.co.z - z0) / dz - 0.5, nb, nz)
        if alvo > r:
            t = _suave01((peito_z - v.co.z) / 0.045)  # entra logo abaixo da linha do ombro
            nr = r + (alvo - r) * t
            v.co.x, v.co.y = nr * math.cos(th), nr * math.sin(th)


def _cair_perna(obj, z_ini, folga, nb=36, dz=0.02, encolhe=0.997):
    """Calça e bermuda largas: abaixo da virilha cada perna cai reta do ponto mais largo da coxa
    (o raio em volta do centro da perna, em cada faixa de altura, nunca diminui descendo)."""
    me = obj.data
    me.update()
    for v in me.vertices:
        v.co += v.normal * folga
    for s in (-1, 1):
        ids = [v.index for v in me.vertices if (v.co.x > 0) == (s > 0) and v.co.z < z_ini]
        if not ids:
            continue
        zs = [me.vertices[i].co.z for i in ids]
        z0 = min(zs)
        nz = int((z_ini - z0) / dz) + 2
        cx = [0.0] * nz
        cy = [0.0] * nz
        cn = [0] * nz
        for i in ids:
            c = me.vertices[i].co
            k = max(0, min(nz - 1, int((c.z - z0) / dz)))
            cx[k] += c.x
            cy[k] += c.y
            cn[k] += 1
        for k in range(nz):
            if cn[k]:
                cx[k] /= cn[k]
                cy[k] /= cn[k]
            elif k:
                cx[k], cy[k] = cx[k - 1], cy[k - 1]
        rmax = [[0.0] * nz for _ in range(nb)]
        pol = {}
        for i in ids:
            c = me.vertices[i].co
            k = max(0, min(nz - 1, int((c.z - z0) / dz)))
            th = math.atan2(c.y - cy[k], c.x - cx[k])
            r = math.hypot(c.x - cx[k], c.y - cy[k])
            a = int((th + math.pi) / (2 * math.pi) * nb) % nb
            pol[i] = (th, r, a, k)
            rmax[a][k] = max(rmax[a][k], r)
        for a in range(nb):
            for k in range(nz - 2, -1, -1):
                rmax[a][k] = max(rmax[a][k], rmax[a][k + 1] * encolhe)
        liso = rmax
        for _ in range(3):
            liso = [[sum(liso[(a + d) % nb][k] for d in (-2, -1, 0, 1, 2)) / 5 for k in range(nz)] for a in range(nb)]
        for i, (th, r, a, k) in pol.items():
            alvo = liso[a][k]
            if alvo > r:
                t = _suave01((z_ini - me.vertices[i].co.z) / 0.08)
                nr = r + (alvo - r) * t
                v = me.vertices[i]
                v.co.x, v.co.y = cx[k] + nr * math.cos(th), cy[k] + nr * math.sin(th)


def _suavizar(obj, fator, vezes):
    m = obj.modifiers.new('suave0', 'SMOOTH')
    m.factor = fator
    m.iterations = vezes
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.ops.object.modifier_apply(modifier='suave0')
    obj.data.update()


def _desdobrar(obj, z_min, z_max, raio=0.03, perto=0.004, passes=5, log=''):
    """Desfaz dobrinha do pano sobre ele mesmo (no mamilo do corpo a malha copiada fica com uma prega de 1 mm que
    vira um calombo e uma sombra assada redonda). Acha o vértice do tronco cujo raio para fora bate no próprio pano
    logo ali e alisa só a vizinhança dele (o caimento do resto não muda)."""
    me = obj.data
    braco = [max(_peso(obj, v, BRACO[L]) for L in ('l', 'r')) > 0.3 for v in me.vertices]
    viz = [[] for _ in me.vertices]
    for e in me.edges:
        i, j = e.vertices
        viz[i].append(j)
        viz[j].append(i)
    for passe in range(passes):
        me.update()
        bvh = BVHTree.FromPolygons([v.co.copy() for v in me.vertices], [p.vertices[:] for p in me.polygons])
        dobra = []
        for v in me.vertices:
            if braco[v.index] or not (z_min < v.co.z < z_max):
                continue
            n = v.normal
            h = bvh.ray_cast(v.co + n * 0.0003, n, perto)
            if h[0] is not None:
                dobra.append(v.co.copy())
        print('pano', obj.name, log, 'passe', passe, 'dobras', len(dobra))
        if not dobra:
            return
        kd = KDTree(len(dobra))
        for k, c in enumerate(dobra):
            kd.insert(c, k)
        kd.balance()
        peso = {}
        for v in me.vertices:
            _, _, d = kd.find(v.co)
            if d is not None and d < raio:
                peso[v.index] = _suave01(1 - d / raio)
        for _ in range(12):
            novo = {}
            for i, w in peso.items():
                if viz[i]:
                    m = sum((me.vertices[j].co for j in viz[i]), Vector()) / len(viz[i])
                    novo[i] = me.vertices[i].co.lerp(m, 0.6 * w)
            for i, c in novo.items():
                me.vertices[i].co = c


def _espessura(obj, e=0.004):
    m = obj.modifiers.new('esp', 'SOLIDIFY')
    m.thickness = e
    m.offset = -1
    m.use_rim = True
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.ops.object.modifier_apply(modifier='esp')


def _colete(camisa, pele, S, Hz, nY, rp):
    """Colete à prova de bala: copia a camisa já vestida, subdivide (borda fina), corta a barra reta num plano e
    a cava e a gola por curvas lisas, relaxa a borda, afasta do pano e dá espessura. UV próprio (textura 'colete'):
    no UV do corpo ele dividia o peito com a camisa e uma pintava por cima da outra."""
    col = camisa.copy()
    col.data = camisa.data.copy()
    col.name = 'colete'
    bpy.context.collection.objects.link(col)
    bm = bmesh.new()
    bm.from_mesh(col.data)
    dl = bm.verts.layers.deform.active
    gb = {col.vertex_groups[n].index for L in ('l', 'r') for n in BRACO[L] if n in col.vertex_groups}
    zb = Hz + rp.get('colete_barra', 0.05)
    tira = [v for v in bm.verts if v.co.z < zb - 0.03 or (dl and sum(w for g, w in v[dl].items() if g in gb) > 0.45)]
    bmesh.ops.delete(bm, geom=tira, context='VERTS')
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=1, use_grid_fill=True)
    # alisa antes de cortar: depois do corte a suavização puxava a borda e a barra saía serrilhada
    for _ in range(4):
        bmesh.ops.smooth_vert(bm, verts=bm.verts[:], factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, zb), plane_no=(0, 0, 1),
                           clear_inner=True)
    so = abs(S[0].x)
    x_in, x_out = rp.get('alca', (0.07, so - 0.05))  # alça do ombro: da gola até antes do ombro
    x_lado = so + 0.02  # na altura da axila a cava chega à lateral do tronco
    za, zt = S[0].z - rp.get('cava', 0.12), S[0].z + 0.03

    def fora(c):
        ax, frente = abs(c.x), c.y < nY - 0.01
        if ax < x_in and c.z > S[0].z - (0.085 if frente else 0.035):  # gola: U funda na frente, rasa atrás
            return True
        if c.z > za:  # cava: quarto de elipse da lateral (axila) até a borda de fora da alça
            t = min(1.0, (c.z - za) / (zt - za))
            return ax > x_out + (x_lado - x_out) * math.sqrt(max(0.0, 1 - t * t))
        return False
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if fora(f.calc_center_median())], context='FACES')
    soltos = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=soltos, context='VERTS')
    # pedaços soltos (sobra da manga) saem: fica só a maior ilha
    ilhas, visto = [], set()
    for f0 in bm.faces:
        if f0.index in visto:
            continue
        pilha, ilha = [f0], []
        visto.add(f0.index)
        while pilha:
            f = pilha.pop()
            ilha.append(f)
            for e in f.edges:
                for g in e.link_faces:
                    if g.index not in visto:
                        visto.add(g.index)
                        pilha.append(g)
        ilhas.append(ilha)
    bm.faces.index_update()
    if len(ilhas) > 1:
        ilhas.sort(key=len)
        bmesh.ops.delete(bm, geom=[f for il in ilhas[:-1] for f in il], context='FACES')
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    # borda lisa: cada vértice da borda vai para a média dos vizinhos de borda (a barra fica no plano)
    for _ in range(8):
        borda = [v for v in bm.verts if v.is_boundary]
        alvo = {}
        for v in borda:
            viz = [e.other_vert(v) for e in v.link_edges if e.is_boundary]
            if len(viz) == 2:
                m = (viz[0].co + viz[1].co) / 2
                alvo[v] = v.co * 0.4 + m * 0.6
        for v, c in alvo.items():
            if abs(v.co.z - zb) > 1e-4:
                v.co = c
    # afasta do pano pela normal (sem suavizar de novo: a borda fica onde o corte deixou)
    bm.normal_update()
    folga = rp.get('colete_folga', 0.012)
    for v in bm.verts:
        v.co += v.normal * folga
    bm.to_mesh(col.data)
    bm.free()
    for g in list(col.vertex_groups):
        col.vertex_groups.remove(g)
    _espessura(col, 0.009)
    _uv_auto(col)
    pesos_de(col, pele)
    return col


def vestir(ficha, pele, tights, juntas):
    rp = ficha['roupa']
    me = pele.data
    N0z = juntas['N0'][1]
    Hz = juntas['H0'][1]
    Kz = juntas['K'][0][1]
    Az = juntas['A'][0][1]
    S = [_b(juntas['S'][i]) for i in (0, 1)]
    E = [_b(juntas['E'][i]) for i in (0, 1)]
    W = [_b(juntas['W'][i]) for i in (0, 1)]
    pecas = []
    esconder = [False] * len(me.vertices)
    EXTRA.clear()
    EXTRA.update(peito_z=S[0].z, ombros=[tuple(S[0]), tuple(S[1])], cotovelos=[tuple(E[0]), tuple(E[1])], quadril_z=Hz,
                 joelho_z=Kz, tornozelo_z=Az)

    # ─── camiseta (larga, de show) ou farda (por dentro da calça, manga curta ou comprida) ───
    barra = Hz + rp.get('barra', -0.11 if rp.get('camisa') == 'larga' else -0.07)
    nY = -juntas['N0'][2]
    manga = rp.get('manga', 0.8)  # fração do braço; passa de 1 = entra no antebraço (1,95 = até o punho)
    gola_r = rp.get('gola_r', 0.078)
    cam = [False] * len(me.vertices)
    for v in me.vertices:
        z = v.co.z
        wb = [_peso(pele, v, BRACO[L]) for L in ('r', 'l')]
        wt = _peso(pele, v, TRONCO)
        wn = _peso(pele, v, ['neck_01', 'head'])
        # gola redonda justa: abre em volta do pescoço (um pouco mais funda na frente); o ombro fica coberto
        dh = Vector((v.co.x, v.co.y - nY, 0)).length
        frente = v.co.y < nY - 0.02
        if wn > 0.6 or (dh < gola_r and z > N0z - 0.045 - (0.016 if frente else 0.0)) or z > N0z + 0.01:
            continue
        if max(wb) > 0.5:
            i = 0 if wb[0] > wb[1] else 1
            if _peso(pele, v, [f'hand_{"r" if i == 0 else "l"}']) > 0.4:
                continue
            eixo = E[i] - S[i]
            t = (v.co - S[i]).dot(eixo) / eixo.length_squared
            if manga <= 1:
                cam[v.index] = t <= manga
            else:
                eixo2 = W[i] - E[i]
                t2 = (v.co - E[i]).dot(eixo2) / eixo2.length_squared
                cam[v.index] = t <= 1 or t2 <= manga - 1
        elif z >= barra and (wt > 0.2 or z > Hz):
            cam[v.index] = True
    camisa = _copiar(pele, cam, 'camisa')
    larga = rp.get('camisa') == 'larga'  # camiseta grandona de show (Def Jam): cai solta e a manga abre
    _suavizar(camisa, 1.0, 22 if larga else 10)  # tira mamilo, peitoral, umbigo e vão das costelas antes de vestir
    # peito e barriga da frente: alisa mais forte (o pano não desenha seio nem mamilo)
    vg = camisa.vertex_groups.new(name='alisa_peito')
    for v in camisa.data.vertices:
        w = _suave01((S[0].z - 0.03 - v.co.z) / 0.05) * _suave01((v.co.z - (Hz - 0.02)) / 0.06) * _suave01((nY - 0.02 - v.co.y) / 0.04)
        if w > 0:
            vg.add([v.index], w, 'REPLACE')
    m = camisa.modifiers.new('alisa_peito', 'SMOOTH')
    m.factor = 1.0
    m.iterations = 40
    m.vertex_group = 'alisa_peito'
    _aplicar(camisa, m)
    _cair(camisa, peito_z=S[0].z - (0.035 if larga else 0.07), barra=barra, folga=rp.get('folga', 0.03 if larga else 0.012),
          folga_manga=rp.get('folga_manga', 0.009 if larga else 0.012), folga_ombro=0.012 if larga else None)
    m = camisa.modifiers.new('alisa_peito2', 'SMOOTH')
    m.factor = 0.8
    m.iterations = 12
    m.vertex_group = 'alisa_peito'
    _aplicar(camisa, m)
    if larga:
        _tubo_manga(camisa, S, E)
    abre = rp.get('abre_manga', 0.018 if larga else 0.0)
    if abre:
        cm = camisa.data
        for v in cm.vertices:
            wb = [_peso(camisa, v, BRACO[L]) for L in ('r', 'l')]
            if max(wb) < 0.5:
                continue
            i = 0 if wb[0] > wb[1] else 1
            eixo = E[i] - S[i]
            t = (v.co - S[i]).dot(eixo) / eixo.length_squared
            q = S[i] + eixo * max(0.0, min(1.0, t))
            r = v.co - q
            r -= eixo.normalized() * r.dot(eixo.normalized())
            if r.length > 1e-6:  # manga reta que abre em cone até a barra (não estufa)
                v.co += r.normalized() * abre * max(0.0, min(1.0, (t - 0.1) / max(min(manga, 1.0) - 0.1, 0.1)))
    _inflar(camisa, lambda co: 0.006, 0.5, 20, z_barra=barra,
            abrir=0.03 if rp.get('barra', -0.07) < 0 and not rp.get('por_dentro') else 0.004)  # por dentro da calça: não abre
    _alisar_gola(camisa, (0.0, nY), S[0].z - 0.07, gola_r + 0.05)
    _desdobrar(camisa, barra + 0.03, S[0].z - 0.02, log=ficha.get('nome', ''))
    # borda da gola (a pintura faz a ribana em volta)
    bm = bmesh.new()
    bm.from_mesh(camisa.data)
    EXTRA['gola'] = [tuple(v.co) for v in bm.verts if v.is_boundary and v.co.z > S[0].z - 0.07
                     and Vector((v.co.x, v.co.y - nY, 0)).length < gola_r + 0.05]
    bm.free()
    perto = _aneis(pele, cam, 3)
    for i, k in enumerate(cam):
        if k and i not in perto:
            esconder[i] = True
    pecas.append(dict(obj=camisa, parte='camisa', textura='roupa', cor=rp.get('cor_camisa', '#151317'), aspereza=0.9, rim=0.16, duplo=True, normal='roupa_relevo'))

    # ─── colete (polícia): por cima da camisa, cava funda, rígido ───
    if rp.get('colete'):
        colete = _colete(camisa, pele, S, Hz, nY, rp)
        pecas.append(dict(obj=colete, parte='colete', textura='colete', cor=rp['colete'], aspereza=0.75, rim=0.14))

    # ─── bermuda (larga, abaixo do joelho) ou calça (jeans até o tênis, ou farda por dentro do coturno) ───
    bermuda = None
    if rp.get('calca') in ('bermuda', 'calca'):
        longa = rp['calca'] == 'calca'
        fim = Az + rp.get('calca_fim', 0.06) if longa else Kz - rp.get('bermuda_abaixo', 0.12)
        ber = [False] * len(me.vertices)
        topo = Hz + rp.get('calca_topo', 0.1)
        for v in me.vertices:
            z = v.co.z
            if z < fim or z > topo:
                continue
            wl = max(_peso(pele, v, PERNA[L]) for L in ('l', 'r'))
            wt = _peso(pele, v, ['pelvis', 'spine_01'])
            ber[v.index] = wl + wt > 0.5
        bermuda = _copiar(pele, ber, 'bermuda')
        folgada = rp.get('larga_baixo', True)  # calça e bermuda largonas (Def Jam); farda fica reta
        if folgada:  # cai reta da coxa (bermuda até abaixo do joelho; calça empilha em cima do tênis)
            _suavizar(bermuda, 0.8, 6)
            _cair_perna(bermuda, z_ini=Hz - 0.07, folga=0.012, encolhe=rp.get('afunila', 0.997))
            _inflar(bermuda, lambda co: 0.008 + 0.012 * max(0.0, min(1.0, (Hz - 0.06 - co.z) / 0.25)), 0.7, 14,
                    z_barra=fim, abrir=0.018 if longa else 0.012)
        elif longa:  # reta (farda) ou justa (folga_justa: jeans colado do Henrique)
            f0, f1 = rp.get('folga_justa', (0.01, 0.008))
            _inflar(bermuda, lambda co: f0 + f1 * max(0.0, min(1.0, (Kz - co.z) / 0.3)), 0.7, 10, z_barra=fim, abrir=rp.get('abrir', 0.008))
        else:
            _inflar(bermuda, lambda co: 0.022 + 0.012 * max(0.0, min(1.0, (Hz - 0.1 - co.z) / 0.3)), 0.7, 10, z_barra=fim, abrir=0.018)
        perto = _aneis(pele, ber, 3)
        for i, k in enumerate(ber):
            if k and i not in perto:
                esconder[i] = True
        if rp.get('camisa') == 'larga' and camisa is not None:
            _por_fora(camisa, bermuda, z_max=topo + 0.03, folga=0.009)
        elif rp.get('por_dentro') and camisa is not None:  # farda: camisa por dentro, a calça veste por fora
            _por_fora(bermuda, camisa, z_max=topo + 0.01, folga=0.004)
        pecas.append(dict(obj=bermuda, parte='bermuda', textura='calca', cor=rp.get('cor_calca', '#141216'), aspereza=0.92, rim=0.14, duplo=True, normal='roupa_relevo'))

    # ─── cinto (polícia): faixa por fora da camisa e da calça, com fivela e coldre ───
    if rp.get('cinto'):
        zc = Hz + rp.get('cinto_z', 0.055)
        faixa = [v.co for v in me.vertices if abs(v.co.z - zc) < 0.02 and max(_peso(pele, v, BRACO[L]) for L in ('l', 'r')) < 0.2]
        cx = sum(c.x for c in faixa) / len(faixa)
        cy = sum(c.y for c in faixa) / len(faixa)
        aneis = _anel_fora([o for o in (camisa, bermuda) if o], (cx, cy), [zc - 0.021, zc, zc + 0.021], folga=0.004)
        cinto = _faixa_de_aneis(aneis, 'cinto')
        _espessura(cinto, 0.005)
        EXTRA['cinto'] = (zc, cx, cy)
        # coldre no quadril direito (x < 0)
        lado = min(aneis[1], key=lambda p: p.x)
        bmc = bmesh.new()
        bmesh.ops.create_cube(bmc, size=1.0, matrix=Matrix.Translation(lado + Vector((-0.016, 0.01, -0.06)))
                              @ Matrix.Diagonal((0.032, 0.06, 0.13, 1.0)))
        mc = bpy.data.meshes.new('coldre')
        bmc.to_mesh(mc)
        bmc.free()
        coldre = bpy.data.objects.new('coldre', mc)
        bpy.context.collection.objects.link(coldre)
        bpy.ops.object.select_all(action='DESELECT')
        coldre.select_set(True)
        cinto.select_set(True)
        bpy.context.view_layer.objects.active = cinto
        bpy.ops.object.join()
        _uv_auto(cinto)
        _peso_fixo(cinto, 'pelvis')
        pecas.append(dict(obj=cinto, parte='cinto', textura='calcado', cor=rp.get('cor_cinto', '#121214'), aspereza=0.5, rim=0.12))

    # ─── luva (choque) ───
    if rp.get('luvas'):
        mao = [_peso(pele, v, [n for L in ('l', 'r') for n in BRACO[L][2:]]) > 0.5 for v in me.vertices]
        luva = _copiar(pele, mao, 'luva')
        _inflar(luva, lambda co: 0.0028, 0.3, 3)
        perto = _aneis(pele, mao, 2)
        for i, k in enumerate(mao):
            if k and i not in perto:
                esconder[i] = True
        pecas.append(dict(obj=luva, parte='luva', textura='roupa', cor=rp['luvas'], aspereza=0.55, rim=0.12))

    # ─── tênis ou coturno ───
    cano = rp.get('cano', {'cano_alto': 0.085, 'coturno': 0.16}.get(rp.get('tenis'), 0.045))
    dentro_bota = [bermuda] if bermuda is not None and longa and cano > 0.1 else None  # calça por dentro do coturno
    tenis = _tenis_perfil(pele, Az, cano, folga_cano=rp.get('folga_cano'), envolver=dentro_bota)
    for v in me.vertices:
        if v.co.z < Az + cano - 0.012:
            esconder[v.index] = True
    pecas.append(dict(obj=tenis, parte='tenis', textura='calcado', cor=rp.get('cor_tenis', '#1b191d'), aspereza=0.6 if cano < 0.1 else 0.42, rim=0.12))
    EXTRA['cano'] = Az + cano
    EXTRA['tornozelos'] = [tuple(_b(juntas['A'][i])) for i in (0, 1)]

    # pele coberta sai (não fura a roupa na animação)
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.verts[i] for i, k in enumerate(esconder) if k], context='VERTS')
    bm.to_mesh(me)
    bm.free()
    return pecas
