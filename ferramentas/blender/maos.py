"""Mão fechada (punho de lutador) feita com os ossos dos dedos do próprio esqueleto do MakeHuman.

Dobra as três falanges de cada dedo para dentro da palma e deita o polegar por cima dos dedos do meio, deixando
um furo no meio do punho (baqueta, microfone, cassetete). A pose é aplicada na malha, que passa a ter o punho
fechado como repouso; o jogo continua com um osso só por mão.

Devolve, para cada mão (0 = direita, 1 = esquerda), o centro do furo e o eixo dele (do lado do dedinho para o
lado do indicador), em coordenadas do Blender, para o jogo encaixar o objeto no punho.
"""
import math

import bpy
from mathutils import Quaternion, Vector

# graus de dobra de cada falange (01 = junta do nó do dedo, 02 = do meio, 03 = da ponta)
DOBRA = {'index': (66, 86, 48), 'middle': (74, 90, 50), 'ring': (80, 90, 50), 'pinky': (86, 88, 48)}
DEDOS = ('index', 'middle', 'ring', 'pinky')


def _q(arm, nome, eixo_arm, graus):
    """Gira o osso (na pose atual) em volta de um eixo dado no espaço da armadura."""
    pb = arm.pose.bones[nome]
    pb.rotation_mode = 'QUATERNION'
    # referencial do osso sem a própria rotação: B = (matriz da pose) . R_local^-1
    B = pb.matrix.to_3x3().normalized() @ pb.rotation_quaternion.to_matrix().inverted()
    loc = (B.inverted() @ eixo_arm).normalized()
    pb.rotation_quaternion = Quaternion(loc, math.radians(graus)) @ pb.rotation_quaternion
    bpy.context.view_layer.update()


def _pos(arm, nome, cauda=False):
    pb = arm.pose.bones[nome]
    return arm.matrix_world @ (pb.tail if cauda else pb.head)


def fechar(corpo, arm, cfg=None):
    cfg = cfg or {}
    # cfg['dobra'] vale para as duas mãos; 'dobra_r' / 'dobra_l' mudam só uma (mão vazia aperta mais que a que segura)
    dobra_lado = {L: {**DOBRA, **cfg.get('dobra', {}), **cfg.get('dobra_' + L, {})} for L in ('l', 'r')}
    bones = arm.data.bones
    for pb in arm.pose.bones:
        pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = Quaternion()
    palmas = {}
    for L in ('l', 'r'):
        m1 = bones[f'middle_01_{L}']
        d = (m1.tail_local - m1.head_local).normalized()
        a = (bones[f'index_01_{L}'].head_local - bones[f'pinky_01_{L}'].head_local).normalized()
        p = d.cross(a).normalized()
        # o dedo já curva um pouco para a palma no repouso: a ponta sai do lado da palma em relação ao primeiro osso
        ponta = bones[f'middle_03_{L}'].tail_local - m1.head_local
        desvio = (ponta - d * ponta.dot(d)).dot(p)
        # conferência: o polegar fica do lado da palma em relação ao plano dos nós dos dedos
        pol = (bones[f'thumb_03_{L}'].tail_local - m1.head_local).dot(p)
        if desvio < 0:
            p = -p
        print('mão', L, 'curva dos dedos %.4f, polegar %.4f (sinal %s)' % (desvio, pol, '+' if desvio >= 0 else '-'))
        palmas[L] = (d, p)
        for dedo in DEDOS:
            b1 = bones[f'{dedo}_01_{L}']
            df = (b1.tail_local - b1.head_local).normalized()
            # no punho os dedos ficam juntos: fecha o leque (gira no plano da palma em direção ao médio)
            if dedo != 'middle':
                plano = (df - p * df.dot(p)).normalized()
                ang = math.degrees(plano.angle(d))
                sinal = 1 if plano.cross(d).dot(p) > 0 else -1
                _q(arm, f'{dedo}_01_{L}', p * sinal, ang * cfg.get('juntar', 0.8))
            pb1 = arm.pose.bones[f'{dedo}_01_{L}']
            df = (pb1.tail - pb1.head).normalized()
            eixo = df.cross(p).normalized()
            for k, g in enumerate(dobra_lado[L][dedo]):
                _q(arm, f'{dedo}_0{k + 1}_{L}', eixo, g)

    # polegar: dobra em direção a um alvo em cima das falanges do meio do indicador e do médio (CCD, poucos passos)
    for L in ('l', 'r'):
        d, p = palmas[L]
        alvo = ((_pos(arm, f'index_02_{L}') + _pos(arm, f'index_02_{L}', True)) * 0.5 * 0.6
                + (_pos(arm, f'middle_02_{L}') + _pos(arm, f'middle_02_{L}', True)) * 0.5 * 0.4)
        fora = cfg.get('polegar_fora_' + L, cfg.get('polegar_fora', 0.011))
        alvo = alvo + (arm.matrix_world.to_3x3() @ p).normalized() * fora
        cadeia = [f'thumb_0{k}_{L}' for k in (3, 2, 1)]
        limite = {f'thumb_01_{L}': 40, f'thumb_02_{L}': 55, f'thumb_03_{L}': 60}
        gasto = {n: 0.0 for n in cadeia}
        for _ in range(12):
            for nome in cadeia:
                ponta = _pos(arm, f'thumb_03_{L}', True)
                j = _pos(arm, nome)
                u, v = (ponta - j), (alvo - j)
                if u.length < 1e-6 or v.length < 1e-6:
                    continue
                ang = u.angle(v)
                passo = min(math.degrees(ang) * 0.5, limite[nome] - gasto[nome])
                if passo <= 0.2:
                    continue
                eixo = arm.matrix_world.to_3x3().inverted() @ u.cross(v).normalized()
                _q(arm, nome, eixo, passo)
                gasto[nome] += passo
        print('polegar', L, 'erro %.4f m' % (_pos(arm, f'thumb_03_{L}', True) - alvo).length,
              {k: round(v, 1) for k, v in gasto.items()})

    # furo do punho: centro do laço que cada dedo faz (nó, juntas e ponta), e o eixo do dedinho para o indicador
    punho = {}
    for i, L in ((0, 'r'), (1, 'l')):
        centros = []
        for dedo in DEDOS:
            pts = [_pos(arm, f'{dedo}_01_{L}'), _pos(arm, f'{dedo}_02_{L}'), _pos(arm, f'{dedo}_03_{L}'),
                   _pos(arm, f'{dedo}_03_{L}', True)]
            centros.append(sum(pts, Vector()) / 4)
        G = sum(centros, Vector()) / 4
        g = (centros[0] - centros[3]).normalized()
        punho[i] = (G, g)

    # aplica a pose na malha (vira o repouso) e devolve o esqueleto ao repouso
    bpy.context.view_layer.objects.active = corpo
    bpy.ops.object.select_all(action='DESELECT')
    corpo.select_set(True)
    for mod in list(corpo.modifiers):
        if mod.type == 'ARMATURE':
            # quatérnio duplo: a junta dobrada a 90 graus não murcha numa quina (o peso linear fazia aletas nos nós)
            mod.use_deform_preserve_volume = cfg.get('volume', True)
            bpy.ops.object.modifier_apply(modifier=mod.name)
    for pb in arm.pose.bones:
        pb.rotation_quaternion = Quaternion()
    bpy.context.view_layer.update()
    return punho
