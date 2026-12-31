/**
 * Bonecos de malha de verdade (base humana MakeHuman, CC0, ajustada no Blender).
 * Cada integrante vem de modelos/<quem>.json + .bin, gerados por ferramentas/blender/exportar.py:
 *  - posição, normal, uv, 4 ossos e 4 pesos por vértice (os mesmos 17 ossos de escultura.js)
 *  - partes (pele, roupa, olho...) com a textura de cada uma
 *  - juntas de repouso (ombro, cotovelo, punho, quadril, joelho, tornozelo, pescoço, cabeça)
 * O jogo anima pelos ossos, então a malha nova usa as mesmas animações e golpes do boneco esculpido.
 */
import * as THREE from 'three';
import { OSSOS } from './escultura.js';

// endereço final de cada arquivo (o Vite copia e põe hash no build)
const ARQ = import.meta.glob('./modelos/*.{json,bin,webp,jpg,png}', { query: '?url', import: 'default', eager: true });
const url = (nome) => { const u = ARQ['./modelos/' + nome]; if (!u) throw new Error('modelo sem arquivo: ' + nome); return u; };
const _cache = {};
const TIPOS = { f32: Float32Array, u32: Uint32Array, u16: Uint16Array, i16: Int16Array, u8: Uint8Array };
export const temMalha = (id) => !!ARQ['./modelos/' + id + '.json'];

/** A malha é o padrão desde 30/12/2026; o boneco esculpido antigo continua em ?corpo=antigo (e nos testes, sem navegador). */
export const USAR_MALHA = typeof location !== 'undefined' && new URLSearchParams(location.search).get('corpo') !== 'antigo';

export function carregarMalha(id) {
  if (!_cache[id]) _cache[id] = (async () => {
    const info = await (await fetch(url(id + '.json'))).json();
    const bin = await (await fetch(url(id + '.bin'))).arrayBuffer();
    const vista = (padrao, a) => {
      const q = new TIPOS[a.tipo ?? padrao](bin, a.ini, a.n);
      if (padrao !== 'f32' || q instanceof Float32Array) return q;
      // versão 2 (ferramentas/blender/compactar.py): posição, normal e UV vêm em 16 bits; aqui voltam a float
      const f = new Float32Array(a.n);
      if (a.escala) for (let i = 0; i < a.n; i++) f[i] = (q[i] / 32767) * a.escala;
      else for (let i = 0, k = a.min.length; i < a.n; i++) { const c = i % k; f[i] = a.min[c] + (q[i] / 65535) * (a.max[c] - a.min[c]); }
      return f;
    };
    const geo = new THREE.BufferGeometry();
    const A = info.atributos;
    geo.setAttribute('position', new THREE.BufferAttribute(vista('f32', A.position), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(vista('f32', A.normal), 3));
    if (A.normal.tipo) geo.normalizeNormals();
    geo.setAttribute('uv', new THREE.BufferAttribute(vista('f32', A.uv), 2));
    geo.setAttribute('skinIndex', new THREE.BufferAttribute(vista('u8', A.skinIndex), 4));
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(vista('u8', A.skinWeight), 4, true));
    geo.setIndex(new THREE.BufferAttribute(vista('u32', A.index), 1));
    // os índices de osso do arquivo seguem info.ossos; o jogo usa a ordem de OSSOS
    const mapa = info.ossos.map((n) => OSSOS.indexOf(n));
    if (mapa.some((m, i) => m !== i)) { const si = geo.getAttribute('skinIndex').array; for (let i = 0; i < si.length; i++) si[i] = Math.max(0, mapa[si[i]]); }
    for (const p of info.partes) geo.addGroup(p.ini, p.n, info.partes.indexOf(p));
    geo.computeBoundingSphere();
    // fundo das costas (z mínimo) na altura das escápulas e no quadril: onde o instrumento encosta nas costas
    {
      const pos = geo.getAttribute('position').array, S = info.juntas.S, H0 = info.juntas.H0;
      const yS = (S[0][1] + S[1][1]) / 2;
      let zc = 0, zq = 0;
      for (let i = 0; i < pos.length; i += 3) {
        const x = pos[i], y = pos[i + 1], z = pos[i + 2];
        if (Math.abs(x - 0.05) < 0.2 && y > yS - 0.45 && y < yS + 0.02) zc = Math.min(zc, z);
        if (x < -0.02 && x > -0.3 && y > H0[1] - 0.2 && y < H0[1] + 0.05) zq = Math.min(zq, z);
      }
      info.costasZ = zc; info.quadrilZ = zq;
    }
    const carregador = new THREE.TextureLoader();
    const tex = {};
    await Promise.all(Object.entries(info.texturas ?? {}).map(async ([k, arq]) => {
      const t = await carregador.loadAsync(url(arq));
      t.flipY = false; t.anisotropy = 4;
      if (!/normal|relevo|rugos/.test(k)) t.colorSpace = THREE.SRGBColorSpace;
      tex[k] = t;
    }));
    return { info, geo, tex };
  })();
  return _cache[id];
}

/** rep (juntas de repouso) no formato de corpo.js, a partir das juntas medidas no Blender. */
export function repDaMalha(info) {
  const j = info.juntas;
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const nrm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const dir = [0, 1].map((i) => nrm(sub(j.W[i], j.S[i])));
  const braco = Math.hypot(...sub(j.E[0], j.S[0])), ante = Math.hypot(...sub(j.W[0], j.E[0]));
  return { H0: j.H0, S: j.S, E: j.E, W: j.W, Q: j.Q, K: j.K, A: j.A, N0: j.N0, Hd0: j.Hd0, dir, larg: 1, cintura: 1, PY: 0, KB: 1, manga: 0, braco, ante, malha: true, costasZ: info.costasZ, quadrilZ: info.quadrilZ, G: j.G, g: j.g, B: j.B };
}
