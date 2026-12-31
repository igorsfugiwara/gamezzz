"""Medidas de cada integrante para a base humana do MakeHuman (valores 0..1 nas macros; pesos dos alvos de -1 a 1).

Referência de estilo: lutadores de PS2 (realismo estilizado): corpo de gente, ombro largo, rosto com estrutura firme
mas sem esculpir exagerado. As descrições vêm das fotos da banda (ver FICHAS em jogos/escombro2/boneco3d.js).
"""

# punho de mão vazia: dedos mais dobrados que o padrão (que deixa o furo para baqueta ou microfone). O anelar e o
# dedinho dobram menos na ponta: mais que isso a unha atravessa a pele do dedo vizinho.
PUNHO_VAZIO = {'index': (86, 96, 40), 'middle': (90, 98, 42), 'ring': (89, 95, 38), 'pinky': (88, 90, 34)}

FICHAS = {
    # Lingão: careca, pele morena, barba preta cheia, sobrancelha grossa reta; largo e pesado (não é fisiculturista)
    'igor': {
        # fotos de referência: Downloads/Escombro 2025 - @jowhead-11 (sofá), -51 (grafite), ESCOMBRO 2 -23 (xadrez).
        # careca, nipo-brasileiro, rosto largo e redondo, olho estreito de pálpebra pesada, sobrancelha grossa com arco,
        # bigode ligado a uma barba cheia e comprida no queixo, bochecha limpa, alargador preto nas orelhas
        'macro': {'gender': 1.0, 'age': 0.6, 'muscle': 0.6, 'weight': 0.85, 'height': 0.612, 'proportions': 0.7,  # 1,77 m
                  'race': {'caucasian': 0.25, 'african': 0.0, 'asian': 0.75}},
        'foto': {'arq': 'igor-sofa.jpg', 'olhos': [[94, 111], [140, 107]], 'nariz': [115, 127],
                 'boca': [[100, 143], [137, 142]], 'queixo': [124, 178], 'rosto': [122, 118, 46, 80]},
        'alvos': {
            # rosto largo e redondo, bochecha cheia, lábio normal (o bigode cobre o de cima)
            'head-round': 0.45, 'head-fat-incr': 0.22, 'chin-prominent-decr': 0.35, 'chin-height-decr': 0.2, 'nose-scale-horiz-incr': 0.35,
            'nose-point-width-incr': 0.4, 'nose-flaring-incr': 0.3, 'nose-nostrils-width-incr': 0.3,
            # rosto largo pela maçã, não pela bochecha inchada
            'l-cheek-volume-incr': 0.08, 'r-cheek-volume-incr': 0.08, 'l-cheek-bones-incr': 0.25, 'r-cheek-bones-incr': 0.25,
            # lábio de baixo cheio, aparecendo embaixo do bigode (foto); o de cima fino
            'mouth-lowerlip-volume-incr': 0.25, 'mouth-lowerlip-height-incr': 0.3, 'mouth-upperlip-volume-decr': 0.5, 'mouth-upperlip-height-decr': 0.3, 'mouth-scale-horiz-decr': 0.25,
            # rosto compacto: nariz e boca um pouco mais perto do olho, cabeça mais baixa e larga (fotos)
            'nose-trans-up': 0.15, 'mouth-trans-up': 0.2, 'head-scale-vert-decr': 0.08, 'head-scale-horiz-incr': 0.08,
            # olho: estreito mas comprido (o canto de dentro aparece; o olho todo maior e a abertura mais baixa),
            # dobra pesada caindo sobre a pálpebra, bolsa embaixo
            'l-eye-scale-incr': 0.3, 'r-eye-scale-incr': 0.3,
            'l-eye-height2-decr': 0.72, 'r-eye-height2-decr': 0.72, 'l-eye-height1-decr': 0.45, 'r-eye-height1-decr': 0.45,
            'l-eye-eyefold-down': 0.6, 'r-eye-eyefold-down': 0.6, 'l-eye-epicanthus-in': 0.12, 'r-eye-epicanthus-in': 0.12,
            'l-eye-bag-incr': 0.3, 'r-eye-bag-incr': 0.3,
            'neck-scale-horiz-incr': 0.4, 'measure-neck-circ-incr': 0.8, 'torso-scale-horiz-incr': 0.15,
            'stomach-pregnant-incr': 0.25, 'neck-scale-vert-decr': 0.3,
            'l-upperarm-fat-incr': 0.3, 'r-upperarm-fat-incr': 0.3, 'l-upperarm-shoulder-muscle-incr': 0.35, 'r-upperarm-shoulder-muscle-incr': 0.35,
        },
        # mãos vazias (o baixo fica nas costas): punho bem fechado, sem o furo de segurar
        'maos': {'dobra': PUNHO_VAZIO, 'polegar_fora': 0.008},
        # barba preta com fios castanhos e o fundo marrom aparecendo (foto do grafite)
        'barba_claro': '#74563f', 'barba_fundo': '#3a2920',
        'pele': '#c49a7e', 'barba': '#1d1716', 'labio': '#9a5e52', 'olhos': '#24160f', 'barba_cheia': True, 'careca': True,
        'alargador': {'raio': 0.0062},
        # sobrancelha grossa e alta, sobe reta até o arco a uns 2/3 e a cauda cai (fotos do sofá e do grafite)
        'sobrancelha': {'espessura': 0.0084, 'arco': 0.0075, 'queda': 0.0062, 'altura': 0.0118, 'pico': 0.62},
        'roupa': {'camisa': 'larga', 'cor_camisa': '#151317', 'manga': 1.0, 'calca': 'bermuda', 'cor_calca': '#141216',
                  'meia': 'listrada', 'meia_topo': 0.36, 'cor_meia': '#18161c', 'cor_listra': '#8e8b97', 'tenis': 'preto_branco', 'cor_tenis': '#16151a',
                  'estampa': {'itens': [{'arq': 'escombro', 'larg': 0.23}, {'arq': 'raio', 'larg': 0.07, 'dz': -0.075}]}},
    },
    # Lucas Jota (vocal): o maior, pesado e largo; rosto grande e redondo, olhar pesado; barba escura cheia aparada
    # (cobre a bochecha), bigode cheio; boné preto aba reta de copa alta usado baixo, com emblema de escudo genérico.
    # Foto: Downloads/Escombro 2025 - @jowhead-11 (sofá, o terceiro).
    'vocal': {
        'macro': {'gender': 1.0, 'age': 0.55, 'muscle': 0.55, 'weight': 1.0, 'height': 0.655, 'proportions': 0.6,  # 1,92 m
                  'race': {'caucasian': 0.78, 'african': 0.1, 'asian': 0.12}},
        'alvos': {
            'head-round': 0.8, 'head-fat-incr': 0.8, 'chin-width-incr': 0.3, 'l-cheek-volume-incr': 0.7, 'r-cheek-volume-incr': 0.7,
            # bochecha caída: o volume desce para o canto da boca e a mandíbula (foto do sofá)
            'l-cheek-trans-down': 1.0, 'r-cheek-trans-down': 1.0, 'mouth-angles-down': 0.15,
            'chin-jaw-drop-incr': 0.3, 'head-scale-horiz-incr': 0.25, 'head-scale-vert-decr': 0.12, 'neck-double-incr': 0.6,
            'l-eye-scale-decr': 0.15, 'r-eye-scale-decr': 0.15,
            'nose-scale-horiz-incr': 0.3, 'nose-point-width-incr': 0.35, 'nose-flaring-incr': 0.2,
            'mouth-upperlip-volume-decr': 0.2, 'eyebrows-trans-down': 0.3,
            'l-eye-height2-decr': 0.35, 'r-eye-height2-decr': 0.35, 'l-eye-eyefold-down': 0.45, 'r-eye-eyefold-down': 0.45,
            'l-eye-bag-incr': 0.35, 'r-eye-bag-incr': 0.35,
            'neck-scale-horiz-incr': 0.5, 'measure-neck-circ-incr': 1.0, 'torso-scale-horiz-incr': 0.25,
            'stomach-pregnant-incr': 0.45, 'neck-scale-vert-decr': 0.4,
            'l-upperarm-fat-incr': 0.45, 'r-upperarm-fat-incr': 0.45, 'l-upperarm-shoulder-muscle-incr': 0.3, 'r-upperarm-shoulder-muscle-incr': 0.3,
            'l-ear-scale-decr': 0.25, 'r-ear-scale-decr': 0.25, 'eyebrows-trans-down': 0.35,
        },
        # mão direita vazia aperta; a esquerda deixa o furo do microfone
        'maos': {'dobra_r': PUNHO_VAZIO, 'polegar_fora_r': 0.008},
        'pele': '#d4a585', 'barba': '#181312', 'barba_claro': '#4a382c', 'labio': '#8f5848', 'olhos': '#1f130d', 'barba_cheia': True,
        'barba_cfg': {'cards_m2': 140000, 'L_longo': 0.026, 'corte': 0.02, 'L_lado': 0.011, 'bochecha': -0.008, 'lado': 0.024, 'subida': 0.02,
                      'L_bigode': 0.012, 'costeleta': 0.006},
        # sobrancelha grossa, escura e quase reta (foto do grafite, sem boné)
        'sobrancelha': {'espessura': 0.0088, 'arco': 0.0028, 'queda': 0.0045, 'altura': 0.0112, 'pico': 0.6},
        'cabelo_curto': {'cor': '#17110f', 'forca': 0.92},
        'rugas': {'olheira': 0.45, 'nasolabial': 0.45, 'fundo_olho': 0.25},
        'bone': {'aba': 'reta', 'testa': 0.024, 'nuca': -0.004, 'alto': 0.014, 'quina': 3.0, 'aba_comp': 0.08, 'aba_incl': 7,
                 'estampa': 'escudo', 'cor': '#131215'},
        'tatuagem': {'bracos': True, 'pernas': True},
        'roupa': {'camisa': 'larga', 'cor_camisa': '#151317', 'manga': 1.0, 'calca': 'bermuda', 'cor_calca': '#141216',
                  'tenis': 'preto_branco', 'cor_tenis': '#6b6b70', 'detalhe_tenis': '#e8e6e0', 'estampa': {'itens': [{'arq': 'escombro', 'larg': 0.13}], 'dz': -0.11}},
    },
    # Renato Titcho (guitarra): o mais baixo e magro, mas o bonitão da banda (uns 40 e poucos): rosto oval de
    # mandíbula firme, bochecha cheia (não funda), nariz reto e comprido, olho azul de pálpebra um pouco caída;
    # sobrancelha clara e fina; barba grisalha mesclada, cheia na bochecha e no lado do rosto, aparada num bico
    # curto (uns 5 cm), bigode cheio; boné preto liso de aba curva. Foto: Downloads/Escombro 2025 - @jowhead-11 (sofá, o primeiro).
    'renato': {
        'macro': {'gender': 1.0, 'age': 0.63, 'muscle': 0.6, 'weight': 0.5, 'height': 0.375, 'proportions': 0.6,  # 1,66 m
                  'race': {'caucasian': 1.0, 'african': 0.0, 'asian': 0.0}},
        'alvos': {
            'l-cheek-volume-incr': 0.1, 'r-cheek-volume-incr': 0.1, 'head-fat-incr': 0.2, 'l-cheek-bones-incr': 0.12, 'r-cheek-bones-incr': 0.12,
            'head-oval': 0.3, 'head-scale-vert-incr': 0.04, 'head-age-decr': 0.1,
            'chin-height-incr': 0.08, 'chin-width-incr': 0.15, 'chin-bones-incr': 0.2, 'chin-prominent-incr': 0.1,
            'nose-scale-vert-incr': 0.12, 'nose-hump-incr': 0.05, 'nose-point-width-incr': 0.05, 'nose-greek-decr': 0.1,
            'mouth-upperlip-volume-decr': 0.2, 'mouth-lowerlip-volume-decr': 0.05,
            'l-eye-bag-incr': 0.1, 'r-eye-bag-incr': 0.1, 'l-eye-eyefold-down': 0.28, 'r-eye-eyefold-down': 0.28, 'eyebrows-trans-down': 0.15,
            'l-eye-height2-incr': 0.06, 'r-eye-height2-incr': 0.06, 'l-eye-eyefold-concave': 0.15, 'r-eye-eyefold-concave': 0.15,
            'l-ear-scale-decr': 0.15, 'r-ear-scale-decr': 0.15,
        },
        # mãos vazias (a guitarra fica nas costas)
        'maos': {'dobra': PUNHO_VAZIO, 'polegar_fora': 0.008},
        'pele': '#dcab95', 'barba': '#8c867e', 'barba_claro': '#d8d3ca', 'barba_mistura': '#3e3833', 'labio': '#c4857a',
        'olhos': '#5a95bd', 'sobrancelha_cor': '#6a5644', 'barba_cheia': True,
        'ao_sem_pelo': True,  # barba clara: a sombra dos fios não pode escurecer o lábio (virava um buraco escuro na boca)
        'barba_cfg': {'L_longo': 0.056, 'corte': 0.05, 'ponta': 0.6, 'L_lado': 0.019, 'bochecha': -0.008, 'lado': 0.03,
                      'subida': 0.022, 'L_bigode': 0.019,
                      # o bigode dele começa no nariz: a base do nariz real fica uns 6 mm acima do recuo medido
                      'sobe_nariz': 0.0062, 'bigode_dens': 2.2},
        'sobrancelha': {'espessura': 0.0058, 'arco': 0.004, 'queda': 0.005, 'altura': 0.012},
        'rugas': {'nasolabial': 0.25, 'pes_galinha': 0.35, 'testa': 0.25, 'olheira': 0.18, 'macas': 0.1, 'fundo_olho': 0.12},
        'cabelo_curto': {'cor': '#8d857b', 'forca': 0.45},
        'bone': {'aba': 'curva', 'testa': 0.047, 'nuca': -0.004, 'alto': 0.0, 'aba_comp': 0.078, 'aba_incl': 4,
                 'aba_abre': 70, 'cor': '#121114'},
        'tatuagem': {'bracos': True, 'pernas': True},
        'roupa': {'camisa': 'larga', 'cor_camisa': '#151317', 'manga': 1.0, 'calca': 'bermuda', 'cor_calca': '#141216',
                  'tenis': 'preto_branco', 'cor_tenis': '#141317', 'estampa': {'itens': [{'arq': 'escombro_gotico', 'larg': 0.25}]}},
    },
    # Henrique Pucci (bateria): magro, rosto fino de maçã alta e queixo estreito, boca em bico (cara fechada),
    # pálpebra caída; bigode fino e tufo embaixo do lábio; cabelo preto liso até o peito saindo do boné;
    # boné preto aba reta com estampa verde e avesso da aba verde; braço fechado colorido; calça preta e tênis de cano alto.
    # Foto: Downloads/Escombro 2025 - @jowhead-11 (sofá, o segundo).
    'pucci': {
        'macro': {'gender': 1.0, 'age': 0.58, 'muscle': 0.5, 'weight': 0.42, 'height': 0.606, 'proportions': 0.55,  # 1,88 m
                  'race': {'caucasian': 0.95, 'african': 0.05, 'asian': 0.0}},
        'alvos': {
            # rosto comprido e quadrado: maçã marcada, bochecha cheia (não funda), mandíbula larga de canto marcado e queixo reto
            'l-cheek-bones-incr': 0.35, 'r-cheek-bones-incr': 0.35, 'l-cheek-volume-decr': 0.14, 'r-cheek-volume-decr': 0.14,
            'l-cheek-trans-up': 0.3, 'r-cheek-trans-up': 0.3,
            'head-rectangular': 0.35, 'head-square': 0.12, 'head-oval': 0.1, 'head-scale-vert-incr': 0.1, 'head-age-incr': 0.15,
            'chin-width-incr': 0.18, 'chin-bones-incr': 0.45, 'chin-height-incr': 0.1, 'chin-prominent-incr': 0.15, 'neck-scale-horiz-decr': 0.1,
            # boca larga de lábio de baixo cheio, cantos caídos (a cara fechada da foto do sofá)
            'mouth-lowerlip-volume-incr': 0.3, 'mouth-angles-down': 0.5, 'mouth-scale-horiz-incr': 0.08,
            'mouth-laugh-lines-in': 0.25, 'mouth-lowerlip-ext-down': 0.3, 'mouth-upperlip-volume-decr': 0.2,
            # olho estreito de pálpebra caída, um pouco puxado
            'l-eye-eyefold-down': 0.3, 'r-eye-eyefold-down': 0.3, 'l-eye-height2-decr': 0.25, 'r-eye-height2-decr': 0.25,
            'l-eye-eyefold-concave': 0.3, 'r-eye-eyefold-concave': 0.3, 'l-eye-push1-in': 0.12, 'r-eye-push1-in': 0.12,
            'nose-scale-vert-incr': 0.3, 'nose-hump-incr': 0.4, 'nose-point-down': 0.25, 'nose-scale-depth-incr': 0.25,
            'nose-point-width-incr': 0.15, 'nose-greek-decr': 0.2, 'forehead-trans-forward': 0.2, 'eyebrows-trans-forward': 0.3,
        },
        'pele': '#cc9c7a', 'barba': '#1a1416', 'barba_claro': '#3a3030', 'labio': '#9a6452', 'olhos': '#22150e',
        'cabelo': '#09080a', 'cabelo_claro': '#1a171b',
        'rugas': {'nasolabial': 0.3, 'olheira': 0.18, 'pes_galinha': 0.25, 'bochecha_funda': 0.06, 'queixo': 0.2,
                  'macas': 0.25, 'fundo_olho': 0.15, 'testa': 0.15},
        # bigode fino e ralo só pintado, sem fios (os fios curtos viravam bolinhas pretas)
        # bigode fino e escuro do nariz ao lábio, descendo um pouco nos cantos (foto); fios curtos aparecem no pontilhado
        'barba_rala': {'forca': 0.92, 'cor': '#1b1517', 'borrar': 1, 'pontilhado': 0.4,
                       'cfg': {'estilo': 'contorno', 'bigode': 1.0, 'bigode_cheio': True, 'sobe_nariz': 0.0045,
                               'topo_dens': 0.55, 'cantos': 0.007, 'contorno': 0.45}},
        'cabelo_curto': {'cor': '#0b0a0c', 'forca': 0.95},
        'barba_cfg': {'estilo': 'contorno', 'bigode': 1.0, 'contorno': 0.0, 'L_ralo': 0.0062, 'cards_m2': 260000, 'largura': 0.0016},
        'sobrancelha': {'espessura': 0.0042, 'arco': 0.0068, 'queda': 0.0065, 'altura': 0.0132, 'pico': 0.58},
        'bone': {'aba': 'reta', 'testa': 0.036, 'nuca': 0.002, 'alto': 0.012, 'aba_comp': 0.078, 'aba_incl': 4,
                 'estampa': 'verde', 'aba_baixo': '#141416', 'aba_flores': {'cel': 0.024}, 'cor': '#131215'},
        'cabelo_longo': {'comp': 0.3, 'temporas': -0.012, 'tras': 0.4, 'frente': -0.45, 'frente_frac': 0.4, 'frente_ate': 0.035, 'raiz_alt': 0.028, 'cards_m2': 95000, 'largura': 0.013, 'seg': 7,
                         'ruido': 0.006, 'folga': 0.014, 'folga_cabeca': 0.004},
        'tatuagem': {'bracos': True, 'colorida': True},
        'roupa': {'camisa': 'larga', 'cor_camisa': '#151317', 'manga': 1.0, 'calca': 'calca', 'cor_calca': '#30323d', 'calca_fim': 0.035,
                  'larga_baixo': False, 'folga_justa': (0.004, 0.003), 'abrir': 0.004,  # jeans justo
                  'tenis': 'cano_alto', 'jeans': {'desbote': 0.7}, 'estampa': {'itens': [{'arq': 'hc', 'larg': 0.12}], 'cor': '#4a4752', 'dz': -0.12}},
    },
}


# ─── Policiais (inimigos): 3 fardas x 2 corpos. Rostos genéricos (ninguém de verdade); a cor da pele, a altura e os
# óculos variam no jogo (a pele é tingida a partir de 'pele'). Textura em 1024 (muitos na tela, download menor).
# Fardas genéricas, sem brasão de verdade: emblema é escudo com estrela, letreiro só com a palavra.
_FARDA = {
    # PM: farda cinza, quepe cinza de faixa vermelha, colete preto POLÍCIA, coturno
    'pm': {'cor_camisa': '#6f6b7d', 'cor_calca': '#4a4657', 'texto': 'policia', 'manga': 0.62, 'bracal': '#b8262f',
           'bone': {'forma': 'quepe', 'cor': '#6f6b7d', 'faixa': '#b8262f', 'emblema': '#c9a640', 'aba': 'reta', 'aba_comp': 0.058,
                    'aba_incl': 22, 'aba_abre': 62, 'aba_cor': '#0d0b14', 'testa': 0.03, 'nuca': 0.012, 'alto_quepe': 1.0}},
    # GCM: farda azul-marinho, boné marinho de aba curva, colete preto GCM
    'gcm': {'cor_camisa': '#22306b', 'cor_calca': '#1d2554', 'texto': 'gcm', 'manga': 0.62, 'bracal': '#2f5fbf',
            'bone': {'aba': 'curva', 'testa': 0.042, 'nuca': -0.002, 'alto': 0.004, 'aba_comp': 0.075, 'aba_incl': 8,
                     'aba_abre': 68, 'cor': '#1f2a5c', 'emblema': '#c9a640', 'emblema_z': 0.028}},
    # Choque: farda chumbo de manga comprida, capacete com viseira levantada, máscara de gás, luva, colete CHOQUE
    'choque': {'cor_camisa': '#2b2838', 'cor_calca': '#2b2838', 'texto': 'choque', 'manga': 1.95, 'luvas': '#141318',
               'bone': {'forma': 'capacete', 'cor': '#1b1726', 'testa': 0.024, 'nuca': -0.075, 'lado': 0.04, 'alto': 0.02,
                        'quina': 2.3, 'folga': 0.012, 'espessura': 0.004, 'viseira': True, 'aspereza': 0.45},
               'mascara': {'cor': '#25262a'}},
}


def _policial(tipo, v):
    fa = _FARDA[tipo]
    gordo = v == 1
    f = {
        'nome': f'{tipo}{v}', 'pele': '#c98a5a', 'barba': '#1a1513', 'labio': '#8f5a4a', 'olhos': '#2a1a10',
        'textura_px': 1024,
        'macro': {'gender': 1.0, 'age': 0.62 if gordo else 0.45, 'muscle': 0.5 if gordo else 0.7, 'weight': 1.0 if gordo else 0.55,
                  'height': 0.6 if gordo else 0.56, 'proportions': 0.6,
                  'race': {'caucasian': 0.55, 'african': 0.35, 'asian': 0.1} if v == 0 else {'caucasian': 0.75, 'african': 0.15, 'asian': 0.1}},
        'alvos': ({'head-square': 0.35, 'chin-width-incr': 0.3, 'chin-bones-incr': 0.3, 'chin-prominent-incr': 0.15,
                   'eyebrows-trans-down': 0.35, 'l-eye-eyefold-down': 0.35, 'r-eye-eyefold-down': 0.35, 'nose-scale-horiz-incr': 0.15,
                   'neck-scale-horiz-incr': 0.3, 'measure-neck-circ-incr': 0.5, 'mouth-upperlip-volume-decr': 0.3,
                   'torso-vshape-incr': 0.35}
                  if v == 0 else
                  {'head-round': 0.45, 'head-fat-incr': 0.5, 'neck-double-incr': 0.5, 'l-cheek-volume-incr': 0.4, 'r-cheek-volume-incr': 0.4,
                   'chin-jaw-drop-incr': 0.2, 'eyebrows-trans-down': 0.3, 'l-eye-bag-incr': 0.35, 'r-eye-bag-incr': 0.35,
                   'nose-scale-horiz-incr': 0.25, 'nose-point-width-incr': 0.3,
                   # barrigudo de verdade: a barriga empurra o colete para a frente (o colete sai da camisa)
                   'stomach-pregnant-incr': 0.95, 'measure-waist-circ-incr': 0.6, 'torso-scale-depth-incr': 0.25,
                   'torso-vshape-decr': 0.3,
                   'measure-neck-circ-incr': 0.8, 'neck-scale-vert-decr': 0.3}),
        # mão direita segura o cassetete (furo do punho); a esquerda aperta
        'maos': ({'dobra': PUNHO_VAZIO, 'polegar_fora': 0.008} if tipo == 'choque'
                 else {'dobra_l': PUNHO_VAZIO, 'polegar_fora_l': 0.008}),
        'sobrancelha': {'espessura': 0.0072, 'arco': 0.0035, 'queda': 0.005, 'altura': 0.0108, 'bravo': 0.0025},
        'rugas': {'nasolabial': 0.35 if gordo else 0.2, 'olheira': 0.25, 'testa': 0.2, 'fundo_olho': 0.12},
        'cabelo_curto': {'cor': '#141012', 'forca': 0.85},
        'bone': fa['bone'],
        'roupa': {'camisa': 'farda', 'cor_camisa': fa['cor_camisa'], 'manga': fa['manga'], 'calca': 'calca', 'cor_calca': fa['cor_calca'],
                  'larga_baixo': False, 'folga_justa': (0.014, 0.006), 'abrir': 0.006,
                  # camisa por dentro da calça (a barra fica embaixo do cinto); calça cai por cima do cano do coturno
                  'barra': -0.02, 'por_dentro': True, 'calca_topo': 0.12, 'colete_barra': 0.085,
                  # calça por dentro do coturno: a barra (que cai no anel da canela logo acima) fica dentro do cano
                  'calca_fim': 0.07, 'cano': 0.18, 'folga_cano': 0.003,
                  'colete': '#121116', 'cinto': True, 'cor_cinto': '#101012', 'tenis': 'coturno', 'cor_tenis': '#111013',
                  'estampa': {'cor': '#e8e4da', 'forca': 0.95, 'racha': False, 'itens': [
                      {'arq': fa['texto'], 'larg': 0.12, 'parte': 'colete', 'dz': -0.05},
                      {'arq': fa['texto'], 'larg': 0.24, 'parte': 'colete', 'costas': True, 'dz': -0.09},
                      {'arq': 'distintivo', 'larg': 0.042, 'parte': 'colete', 'dx': 0.075, 'dz': 0.02, 'cor': '#c9a640'}]}},
    }
    if fa.get('luvas'):
        f['roupa']['luvas'] = fa['luvas']
    if fa.get('bracal'):
        f['roupa']['bracal'] = fa['bracal']
    if fa.get('mascara'):
        f['mascara'] = fa['mascara']
    if gordo and tipo != 'choque':  # bigode grosso pintado
        f['barba_rala'] = {'forca': 0.97, 'ganho': 2.4, 'cor': '#17110f', 'borrar': 1, 'pontilhado': 0.15,
                           'cfg': {'estilo': 'contorno', 'bigode': 1.0, 'bigode_cheio': True, 'sobe_nariz': 0.003,
                                   'topo_dens': 0.8, 'cantos': 0.006, 'contorno': 0.0}}
    if v == 0 and tipo != 'choque':  # óculos escuros: o jogo mostra em uns 30% (esconde a peça nos outros)
        f['oculos'] = {'cor': '#0e1114'}
    return f


FICHAS.update({f'{t}{v}': _policial(t, v) for t in _FARDA for v in (0, 1)})
