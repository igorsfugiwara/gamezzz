"""Exporta bonecos do Blender para o formato do Escombro 2.0 (jogos/escombro2/modelos/<id>.json + .bin).

Uso dentro do Blender (não roda sozinho):
    from exportar import exportar
    exportar([(obj, 'pele'), ...], partes, juntas, mapa_ossos, '/caminho/modelos/igor')

- Coordenadas: Blender é Z para cima e o rosto olha para -Y; o jogo é Y para cima e o rosto olha para +Z.
- Pesos: os grupos de vértice (ossos do MakeHuman) são somados nos 17 ossos do jogo pelo mapa_ossos;
  ficam os 4 maiores por vértice, em 0..255.
"""
import json
import struct

import bmesh
import bpy
import numpy as np

OSSOS = ['quadril', 'barriga', 'peito', 'pescoco', 'cabeca', 'bracoR', 'anteR', 'maoR', 'bracoL', 'anteL', 'maoL',
         'coxaR', 'canelaR', 'peR', 'coxaL', 'canelaL', 'peL']


def para_jogo(v):
    return [float(v[0]), float(v[2]), float(-v[1])]


def _malha_avaliada(obj):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=dg)
    me.transform(obj.matrix_world)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    return me


def _pesos(obj, me, mapa_ossos, osso_fixo):
    """matriz (nverts, 17) de pesos no esqueleto do jogo."""
    n = len(me.vertices)
    W = np.zeros((n, len(OSSOS)), dtype=np.float32)
    if osso_fixo:
        W[:, OSSOS.index(osso_fixo)] = 1
        return W
    nomes = {g.index: g.name for g in obj.vertex_groups}
    for v in me.vertices:
        for g in v.groups:
            alvo = mapa_ossos.get(nomes.get(g.group, ''))
            if alvo:
                W[v.index, OSSOS.index(alvo)] += g.weight
    sem = W.sum(1) < 1e-6
    if sem.any():
        print('aviso:', obj.name, int(sem.sum()), 'vértices sem peso -> peito')
        W[sem, OSSOS.index('peito')] = 1
    return W


def exportar(pecas, juntas, mapa_ossos, saida, extra=None):
    """pecas: lista de dict(obj=, parte=nome, textura=, osso=None|nome fixo, ...demais campos da parte)."""
    P, N, U, SI, SW, IDX = [], [], [], [], [], []
    partes = []
    base = 0
    for pc in pecas:
        obj = pc['obj']
        me = _malha_avaliada(obj)
        me.calc_loop_triangles()
        W = _pesos(obj, me, mapa_ossos, pc.get('osso'))
        uvl = me.uv_layers.active.data if me.uv_layers.active else None
        cn = me.corner_normals if hasattr(me, 'corner_normals') else None
        chave = {}
        ini = len(IDX)
        for tri in me.loop_triangles:
            for k in (0, 1, 2):  # (x, y, z) -> (x, z, -y) é rotação, não espelha: mantém a ordem
                li = tri.loops[k]
                vi = me.loops[li].vertex_index
                uv = tuple(uvl[li].uv) if uvl else (0.0, 0.0)
                nv = tuple(cn[li].vector) if cn is not None else tuple(me.vertices[vi].normal)
                kk = (vi, round(uv[0], 5), round(uv[1], 5), round(nv[0], 3), round(nv[1], 3), round(nv[2], 3))
                j = chave.get(kk)
                if j is None:
                    j = base + len(chave)
                    chave[kk] = j
                    P.append(para_jogo(me.vertices[vi].co))
                    N.append(para_jogo(nv))
                    U.append([uv[0], 1.0 - uv[1]])
                    w = W[vi]
                    top = np.argsort(-w)[:4]
                    ww = w[top]
                    s = ww.sum() or 1.0
                    q = np.round(ww / s * 255).astype(np.int32)
                    q[0] += 255 - q.sum()
                    SI.append([int(t) for t in top])
                    SW.append([int(max(0, x)) for x in q])
                IDX.append(j)
        base += len(chave)
        parte = {k: v for k, v in pc.items() if k not in ('obj', 'osso')}
        parte.update(ini=ini, n=len(IDX) - ini)
        partes.append(parte)
        bpy.data.meshes.remove(me)

    blob = bytearray()
    atributos = {}

    def junta(nome, arr, dtype):
        nonlocal blob
        while len(blob) % 4:
            blob += b'\0'
        a = np.asarray(arr, dtype=dtype).ravel()
        atributos[nome] = {'ini': len(blob), 'n': int(a.size)}
        blob += a.tobytes()

    junta('position', P, np.float32)
    junta('normal', N, np.float32)
    junta('uv', U, np.float32)
    junta('index', IDX, np.uint32)
    junta('skinIndex', SI, np.uint8)
    junta('skinWeight', SW, np.uint8)
    info = {'versao': 1, 'vertices': len(P), 'triangulos': len(IDX) // 3, 'ossos': OSSOS, 'atributos': atributos,
            'partes': partes, 'juntas': juntas}
    if extra:
        info.update(extra)
    with open(saida + '.bin', 'wb') as f:
        f.write(blob)
    with open(saida + '.json', 'w') as f:
        json.dump(info, f, ensure_ascii=False)
    print('exportado', saida, len(P), 'vértices', len(IDX) // 3, 'triângulos')
    import compactar  # posição, normal e UV em 16 bits: o jogo baixa um terço a menos
    return compactar.compactar(saida)
