"""Cria um integrante da banda a partir da base humana do MakeHuman (MPFB, CC0) e exporta para o jogo.

    ~/apps/blender-4.5.18-linux-x64/blender -b --python ferramentas/blender/criar_boneco.py -- igor [--blend]

Etapas: corpo (macros + ajustes do rosto) -> esqueleto de jogo com pesos -> separa pele e olhos
-> (roupa e pintura: roupa.py e pintura.py) -> exporta (exportar.py) em jogos/escombro2/modelos/.
"""
import os
import sys

import bpy
from mathutils import Vector

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
RAIZ = os.path.abspath(os.path.join(AQUI, '..', '..'))
# BONECO_SAIDA: rodar de uma cópia das ferramentas (dá para editar o original enquanto a montagem roda)
SAIDA = os.environ.get('BONECO_SAIDA') or os.path.join(RAIZ, 'jogos', 'escombro2', 'modelos')

import fichas  # noqa: E402
from exportar import exportar, para_jogo  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['igor']
QUEM = args[0]
FICHA = fichas.FICHAS[QUEM]

# ─── MPFB ───
bpy.ops.preferences.addon_enable(module='bl_ext.user_default.mpfb')
from bl_ext.user_default.mpfb.services.humanservice import HumanService  # noqa: E402
from bl_ext.user_default.mpfb.services.targetservice import TargetService  # noqa: E402
from bl_ext.user_default.mpfb.services.locationservice import LocationService  # noqa: E402

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)

macro = TargetService.get_default_macro_info_dict()
macro.update({k: v for k, v in FICHA['macro'].items() if k != 'race'})
macro['race'].update(FICHA['macro'].get('race', {}))
corpo = HumanService.create_human(mask_helpers=False, detailed_helpers=True, extra_vertex_groups=True,
                                  feet_on_ground=True, scale=0.1, macro_detail_dict=macro)
alvos = LocationService.get_mpfb_data('targets')
# todos de camiseta: mamilo some (senão marca o pano)
# estilo Def Jam caricato: mão e pé grandes, antebraço grosso, ombro largo (a ficha pode mudar cada um)
CARICATO = {'l-hand-scale-incr': 1.0, 'r-hand-scale-incr': 1.0, 'l-foot-scale-incr': 1.0, 'r-foot-scale-incr': 1.0,
            'l-lowerarm-muscle-incr': 0.35, 'r-lowerarm-muscle-incr': 0.35, 'measure-shoulder-dist-incr': 0.3,
            'l-hand-fingers-diameter-incr': 0.4, 'r-hand-fingers-diameter-incr': 0.4}
CARICATO.update(FICHA.get('caricato', {}))
for nome, peso in {'nipple-point-decr': 1.0, 'nipple-size-decr': 1.0, **CARICATO, **FICHA.get('alvos', {})}.items():
    cat = nome.split('-')[0] if not nome.startswith(('l-', 'r-')) else nome.split('-')[1]
    cat = {'measure': 'torso', 'eyebrows': 'eyebrows'}.get(cat, cat)
    caminho = None
    for raiz, _, arqs in os.walk(alvos):
        if nome + '.target.gz' in arqs:
            caminho = os.path.join(raiz, nome + '.target.gz')
            break
    if not caminho:
        print('alvo não achado:', nome)
        continue
    TargetService.load_target(corpo, caminho, weight=peso)
bpy.context.view_layer.update()

# regiões marcadas pelo MakeHuman (faces da base): lábio e couro cabeludo viram grupos de vértice para a pintura
import gzip  # noqa: E402
import json  # noqa: E402
for arq, grupo in (('lips_solid', 'mh_labios'), ('scalp_solid', 'mh_escalpo'), ('eyelids_solid', 'mh_palpebras')):
    faces = json.load(gzip.open(os.path.join(LocationService.get_mpfb_data('uv_layers'), arq + '.json.gz')))
    vg = corpo.vertex_groups.new(name=grupo)
    vids = {vi for fi in faces for vi in corpo.data.polygons[int(fi)].vertices}
    vg.add(list(vids), 1.0, 'REPLACE')

# altura: a ficha diz a altura no jogo (o esqueleto do jogo foi feito para ~1,85 m de ombro a 1,43)
arm = HumanService.add_builtin_rig(corpo, 'game_engine', import_weights=True)
bpy.context.view_layer.update()


DZ = 0.0


def cabeca_osso(nome, cauda=False):
    b = arm.data.bones[nome]
    return arm.matrix_world @ (b.tail_local if cauda else b.head_local) + Vector((0, 0, DZ))


def J(nome, cauda=False):
    return para_jogo(cabeca_osso(nome, cauda))


juntas = {
    'H0': [0.0, (J('thigh_l')[1] + J('thigh_r')[1]) / 2, (J('thigh_l')[2] + J('thigh_r')[2]) / 2],
    'S': [J('upperarm_r'), J('upperarm_l')],
    'E': [J('lowerarm_r'), J('lowerarm_l')],
    'W': [J('hand_r'), J('hand_l')],
    'Q': [J('thigh_r'), J('thigh_l')],
    'K': [J('calf_r'), J('calf_l')],
    'A': [J('foot_r'), J('foot_l')],
    'N0': J('neck_01'),
    'Hd0': J('head'),
}
print('juntas', {k: v for k, v in juntas.items()})

MAPA = {
    'pelvis': 'quadril', 'spine_01': 'barriga', 'spine_02': 'peito', 'spine_03': 'peito', 'neck_01': 'pescoco', 'head': 'cabeca',
    'Root': 'quadril',
}
for lado, L in (('l', 'L'), ('r', 'R')):
    MAPA.update({f'clavicle_{lado}': 'peito', f'upperarm_{lado}': 'braco' + L, f'lowerarm_{lado}': 'ante' + L, f'hand_{lado}': 'mao' + L,
                 f'thigh_{lado}': 'coxa' + L, f'calf_{lado}': 'canela' + L, f'foot_{lado}': 'pe' + L, f'ball_{lado}': 'pe' + L})
    for dedo in ('thumb', 'index', 'middle', 'ring', 'pinky'):
        for k in (1, 2, 3):
            MAPA[f'{dedo}_0{k}_{lado}'] = 'mao' + L

# aplica os alvos, fecha as mãos com os ossos dos dedos (punho de lutador, com furo para baqueta e microfone)
# e tira o esqueleto do Blender (o jogo usa o próprio, com um osso só por mão)
bpy.context.view_layer.objects.active = corpo
corpo.select_set(True)
if corpo.data.shape_keys:
    bpy.ops.object.shape_key_remove(all=True, apply_mix=True)
PUNHO = None
if FICHA.get('maos', {}).get('fechar', True):
    import maos  # noqa: E402
    PUNHO = maos.fechar(corpo, arm, FICHA.get('maos'))
for m in list(corpo.modifiers):
    if m.type == 'ARMATURE':
        corpo.modifiers.remove(m)
# mão grande (Def Jam): escala em volta do punho, misturada pelo peso da mão (o punho não quebra)
ESC_MAO = FICHA.get('mao_extra', 0.1)
if ESC_MAO:
    for L, i in (('r', 0), ('l', 1)):
        Wp = cabeca_osso(f'hand_{L}')
        if PUNHO:
            G, g = PUNHO[i]
            PUNHO[i] = (Wp + (G - Wp) * (1 + ESC_MAO), g)
        nomes = {corpo.vertex_groups[n].index for n in [f'hand_{L}'] + [f'{d}_0{k}_{L}' for d in ('thumb', 'index', 'middle', 'ring', 'pinky') for k in (1, 2, 3)] if n in corpo.vertex_groups}
        for v in corpo.data.vertices:
            w = sum(g.weight for g in v.groups if g.group in nomes)
            if w > 0.01:
                v.co = Wp + (v.co - Wp) * (1 + ESC_MAO * min(1.0, w))
# o pé maior pode descer abaixo do chão: sobe tudo (malha e juntas) até a sola tocar z = 0
gb = corpo.vertex_groups['body'].index
z_min = min(v.co.z for v in corpo.data.vertices if any(g.group == gb and g.weight > 0.5 for g in v.groups))
print('chão: sola em z = %.4f' % z_min)
DZ = -z_min if abs(z_min) > 0.0005 else 0.0
if DZ:
    for v in corpo.data.vertices:
        v.co.z += DZ
    for k, jv in juntas.items():
        if isinstance(jv[0], list):
            for p in jv:
                p[1] += DZ
        else:
            jv[1] += DZ
if PUNHO:  # furo do punho (onde o jogo encaixa o objeto) e o eixo dele, do dedinho para o indicador
    juntas['G'] = [para_jogo(PUNHO[i][0] + Vector((0, 0, DZ))) for i in (0, 1)]
    juntas['g'] = [para_jogo(PUNHO[i][1]) for i in (0, 1)]


def separar(obj, grupos, nome):
    """Copia do obj só com os vértices dos grupos (helpers viram peças: olho, dente...)."""
    bpy.ops.object.select_all(action='DESELECT')
    novo = obj.copy()
    novo.data = obj.data.copy()
    novo.name = nome
    bpy.context.collection.objects.link(novo)
    idx = {novo.vertex_groups[g].index for g in grupos if g in novo.vertex_groups}
    manter = [any(gr.group in idx and gr.weight > 0.5 for gr in v.groups) for v in novo.data.vertices]
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(novo.data)
    bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.verts[i] for i, k in enumerate(manter) if not k], context='VERTS')
    bm.to_mesh(novo.data)
    bm.free()
    return novo


pele = separar(corpo, ['body'], 'pele')
olhos = separar(corpo, ['helper-l-eye', 'helper-r-eye'], 'olhos')
calca_base = separar(corpo, ['helper-tights'], 'tights')
bpy.data.objects.remove(corpo, do_unlink=True)


def reabrir_cabeca(obj):
    """Refaz o UV da ilha da cabeça (o do MakeHuman espreme a fileira da sobrancelha e a textura estica ali).
    A pintura é toda pela posição 3D, então qualquer UV serve; a ilha nova é encaixada na caixa da antiga."""
    import bmesh
    import numpy as np
    me = obj.data
    bm = bmesh.new()
    bm.from_mesh(me)
    uvl = bm.loops.layers.uv.active
    # a caixa do UV da cabeça também tem, na faixa da esquerda, ilhas do antebraço e das costas da mão: elas não
    # entram (refeitas junto com a cabeça, saíam espremidas num cantinho e a textura borrava no pulso). Só vale a face
    # que está mesmo na cabeça (acima da base do pescoço, perto do meio).
    pz = (obj.matrix_world @ arm.data.bones['neck_01'].head_local).z - 0.03
    sel, fora = [], []
    for f in bm.faces:
        u = np.mean([lp[uvl].uv[:] for lp in f.loops], axis=0)
        na_caixa = bool(0.62 < u[0] < 0.995 and 0.12 < u[1] < 0.86)
        c = obj.matrix_world @ f.calc_center_median()
        f.select = na_caixa and c.z > pz and abs(c.x) < 0.2
        if f.select:
            sel.append(f.index)
        elif na_caixa:
            fora.append(f)
    velho = np.array([lp[uvl].uv[:] for f in bm.faces if f.select for lp in f.loops])
    lo, hi = velho.min(0), velho.max(0)
    # a cabeça nova vai para a parte da caixa à direita das ilhas que ficaram (não sobrepõe nenhuma)
    if fora:
        vfora = np.array([lp[uvl].uv[:] for f in fora for lp in f.loops])
        no_meio = (vfora[:, 1] > lo[1]) & (vfora[:, 1] < hi[1])
        if no_meio.any():
            lo[0] = max(lo[0], vfora[no_meio, 0].max() + 0.006)
    bm.to_mesh(me)
    bm.free()
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_mode(type='FACE')
    bpy.ops.uv.seams_from_islands()
    bpy.ops.uv.unwrap(method='ANGLE_BASED', fill_holes=True, margin=0.0)
    bpy.ops.object.mode_set(mode='OBJECT')
    uvd = me.uv_layers.active.data
    idx = [li for fi in sel for li in me.polygons[fi].loop_indices]
    novo = np.array([uvd[li].uv[:] for li in idx])
    nlo, nhi = novo.min(0), novo.max(0)
    esc = min((hi - lo) / (nhi - nlo))
    centro = (lo + hi) / 2 - (nlo + nhi) / 2 * esc
    for li, u in zip(idx, novo):
        uvd[li].uv = tuple(u * esc + centro)
    print('cabeça: UV refeito em', len(sel), 'faces (%d fora da cabeça mantidas), escala %.3f, caixa u %.3f-%.3f'
          % (len(fora), esc, lo[0], hi[0]))


reabrir_cabeca(pele)

pecas = [dict(obj=pele, parte='pele', textura='pele', cor=FICHA['pele'], aspereza=0.55, rim=0.1),
         dict(obj=olhos, parte='olho', textura='olho', cor='#e8e2da', osso='cabeca', aspereza=0.2, rim=0.0)]

# barba com volume
import marcos  # noqa: E402
M = marcos.marcos(pele, olhos)
# boca (frente do lábio, na linha da boca): o microfone do jogo mira aqui no grito
_lab = [v.co for v in pele.data.vertices if abs(v.co.x) < 0.004 and abs(v.co.z - M['sto']) < 0.003 and v.co.y < M['nariz'].y + 0.04]
juntas['B'] = para_jogo(Vector((0.0, min(c.y for c in _lab) if _lab else M['nariz'].y + 0.02, M['sto'])))
import pelos  # noqa: E402
if FICHA.get('barba_cheia'):
    pecas.append(pelos.barba(FICHA, pele, M))
if FICHA.get('alargador'):
    pecas.append(pelos.alargadores(M, FICHA['alargador']))
import cabeca  # noqa: E402
if FICHA.get('bone'):
    pecas += cabeca.bone(pele, M, FICHA['bone'])
if FICHA.get('mascara'):
    pecas += cabeca.mascara_gas(pele, M, FICHA['mascara'])
if FICHA.get('oculos'):
    pecas.append(cabeca.oculos(pele, M, FICHA['oculos']))
if FICHA.get('cabelo_longo'):
    pecas.append(cabeca.cabelo_longo(pele, M, {**FICHA.get('bone', {}), **FICHA['cabelo_longo']},
                                     {'N0': cabeca_osso('neck_01')}))

# roupa e pintura (cada etapa acrescenta peças e texturas)
texturas = {}
try:
    import roupa
    pecas += roupa.vestir(FICHA, pele, calca_base, juntas)
except ImportError:
    pass
try:
    import pintura
    # a meia-calça auxiliar do MakeHuman (base da calça) veste o corpo do pescoço ao punho e ao tornozelo: se ficar
    # na cena, a sombra assada escurece o braço e a perna inteiros (e a roupa por cima), e a mão sai clara com corte no punho
    calca_base.hide_render = True
    texturas.update(pintura.pintar(QUEM, FICHA, pecas, SAIDA))
except ImportError:
    pass
bpy.data.objects.remove(calca_base, do_unlink=True)
# textura menor (policiais: muitos na tela, download menor); a pintura assa em 2048 e aqui reduz
PX = FICHA.get('textura_px')
if PX:
    for arq in sorted(set(texturas.values())):
        cam = os.path.join(SAIDA, arq)
        im = bpy.data.images.load(cam)
        if im.size[0] > PX:
            im.scale(PX, PX)
            im.filepath_raw = cam
            im.file_format = 'PNG' if arq.endswith('.png') else 'JPEG'
            im.save(quality=88)
        print('textura', arq, tuple(im.size))

os.makedirs(SAIDA, exist_ok=True)
exportar(pecas, juntas, MAPA, os.path.join(SAIDA, QUEM), extra={'texturas': texturas, 'origem': 'MakeHuman/MPFB (CC0)', 'peleBase': FICHA['pele']})
if '--blend' in args:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join('/tmp', f'boneco-{QUEM}.blend'))
