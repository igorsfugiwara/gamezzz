"""Compacta o .bin de um boneco (modelos/<id>.json + .bin) para baixar menos no jogo.

posição, normal e UV saem de float32 para inteiro de 16 bits (com o mínimo e o máximo de cada eixo no .json);
o índice vira 16 bits quando o boneco tem menos de 65536 vértices. O jogo (malha.js) volta para float ao carregar,
então a memória e o desenho são os mesmos; só o download diminui (cerca de um terço).
Precisão: 2 m / 65534 ≈ 0,03 mm na posição, 1/65535 no UV (0,03 texel numa textura de 2048) e ~0,002° na normal.

Python puro (sem numpy): roda no Python do Blender e no do sistema.
    python3 compactar.py ../../jogos/escombro2/modelos/igor   (sem extensão; reescreve o .json e o .bin)
"""
import json
import sys
from array import array

_TIPO = {'f32': 'f', 'u32': 'I', 'u16': 'H', 'i16': 'h', 'u8': 'B'}
_PADRAO = {'position': 'f32', 'normal': 'f32', 'uv': 'f32', 'index': 'u32', 'skinIndex': 'u8', 'skinWeight': 'u8'}
_COMPS = {'position': 3, 'normal': 3, 'uv': 2}


def _ler(bin_, a, tipo):
    arr = array(_TIPO[tipo])
    ini = a['ini']
    arr.frombytes(bytes(bin_[ini:ini + a['n'] * arr.itemsize]))
    return arr


def compactar(base):
    info = json.load(open(base + '.json'))
    bin_ = open(base + '.bin', 'rb').read()
    A = info['atributos']
    if any(a.get('tipo') for a in A.values()):
        print('compactar:', base, 'já está compactado')
        return info
    antes = len(bin_)
    blob = bytearray()
    novo = {}

    def junta(nome, arr, tipo, extra=None):
        nonlocal blob
        while len(blob) % 4:
            blob += b'\0'
        novo[nome] = {'ini': len(blob), 'n': len(arr), 'tipo': tipo, **(extra or {})}
        blob += arr.tobytes()

    for nome in ('position', 'normal', 'uv', 'index', 'skinIndex', 'skinWeight'):
        if nome not in A:
            continue
        v = _ler(bin_, A[nome], _PADRAO[nome])
        if nome in _COMPS:
            k = _COMPS[nome]
            lo = [min(v[i::k]) for i in range(k)]
            hi = [max(v[i::k]) for i in range(k)]
            if nome == 'normal':
                # normal: inteiro com sinal, escala fixa (-1..1), sem mínimo e máximo
                q = array('h', (max(-32767, min(32767, round(x * 32767))) for x in v))
                junta(nome, q, 'i16', {'escala': 1})
            else:
                esc = [(h - l) or 1.0 for l, h in zip(lo, hi)]
                q = array('H', (max(0, min(65535, round((v[j] - lo[j % k]) / esc[j % k] * 65535))) for j in range(len(v))))
                junta(nome, q, 'u16', {'min': lo, 'max': hi})
        elif nome == 'index' and info['vertices'] < 65536:
            junta(nome, array('H', v), 'u16')
        else:
            junta(nome, v, _PADRAO[nome])
    info['atributos'] = novo
    info['versao'] = 2
    with open(base + '.bin', 'wb') as f:
        f.write(blob)
    with open(base + '.json', 'w') as f:
        json.dump(info, f, ensure_ascii=False)
    print('compactar: %s %.2f MB -> %.2f MB' % (base, antes / 1e6, len(blob) / 1e6))
    return info


if __name__ == '__main__':
    for b in sys.argv[1:]:
        compactar(b)
