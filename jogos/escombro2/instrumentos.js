/**
 * Instrumentos detalhados (padrão junto com a malha; ?corpo=antigo volta aos antigos): baixo de cintura deslocada (o Jazz Bass do Lingão), guitarra de um
 * corte só (a Telecaster do Titcho), baquetas torneadas e microfone de globo. Sem marca nem logo.
 *
 * Mesma convenção dos antigos (boneco3d.js): corpo do instrumento na origem, braço ao longo de +X, tampo para +Z;
 * baqueta e microfone ao longo de +Y (a mão segura perto da origem).
 */
import * as THREE from 'three';

const cache = {};
const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const tex = (c, srgb = true) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };

function mats() {
  if (cache.mats) return cache.mats;
  const std = (cor, o = {}) => new THREE.MeshStandardMaterial({ color: cor, roughness: o.r ?? 0.5, metalness: o.m ?? 0, map: o.map ?? null });
  cache.mats = {
    cromo: std('#d9dce2', { r: 0.18, m: 1 }),
    preto: std('#111114', { r: 0.35 }),
    plastico: std('#1a1a1e', { r: 0.42 }),
    corda: std('#c8c6c0', { r: 0.25, m: 1 }),
    bronze: std('#b28a52', { r: 0.3, m: 1 }),
    madeira: std('#d6ad74', { r: 0.32 }),
    jacaranda: std('#3a2418', { r: 0.55 }),
    perola: std('#efe9dc', { r: 0.3 }),
  };
  return cache.mats;
}

/** Contorno fechado e liso (Catmull-Rom) a partir de pontos (x, y). */
function contorno(pts, n = 160) {
  const c = new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, 0)), true, 'centripetal');
  return new THREE.Shape(c.getPoints(n).map((p) => new THREE.Vector2(p.x, p.y)));
}

/** Corpo de madeira com borda arredondada; tampo em +Z, espessura centrada em z = 0. */
function placa(shape, esp, bisel, mat) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: esp - 2 * bisel, bevelEnabled: true, bevelThickness: bisel, bevelSize: bisel, bevelSegments: 4, curveSegments: 8 });
  g.translate(0, 0, -(esp - 2 * bisel) / 2);
  g.computeVertexNormals();
  return new THREE.Mesh(g, mat);
}

/** Verniz com degradê (sunburst) mapeado nas coordenadas do contorno. */
function verniz(cor, borda, caixa, veio = 0.05) {
  const [x0, y0, x1, y1] = caixa;
  const c = cv(512, 512), g = c.getContext('2d');
  const gr = g.createRadialGradient(256, 256, 40, 256, 256, 330);
  gr.addColorStop(0, cor); gr.addColorStop(0.62, cor); gr.addColorStop(1, borda);
  g.fillStyle = gr; g.fillRect(0, 0, 512, 512);
  // veio da madeira por baixo do verniz
  g.globalAlpha = veio;
  for (let i = 0; i < 90; i++) {
    g.strokeStyle = i % 2 ? '#000' : '#fff'; g.lineWidth = 1 + Math.random() * 3;
    g.beginPath(); const y = Math.random() * 512; g.moveTo(0, y);
    for (let x = 0; x <= 512; x += 32) g.lineTo(x, y + Math.sin(x * 0.02 + i) * 6);
    g.stroke();
  }
  const t = tex(c);
  t.repeat.set(1 / (x1 - x0), 1 / (y1 - y0));
  t.offset.set(-x0 / (x1 - x0), -y0 / (y1 - y0));
  return new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.08 });
}

/** Sólido ao longo de X com perfil (y, z) que muda com x: braço (perfil em D) e escala (perfil reto). */
function varrido(x0, x1, nx, perfil) {
  const pos = [], uv = [], idx = [];
  let np = 0;
  for (let i = 0; i <= nx; i++) {
    const t = i / nx, x = x0 + (x1 - x0) * t;
    const pp = perfil(t);
    np = pp.length;
    pp.forEach(([y, z], j) => { pos.push(x, y, z); uv.push(t, j / (pp.length - 1)); });
  }
  for (let i = 0; i < nx; i++) for (let j = 0; j < np - 1; j++) {
    const a = i * np + j, b = a + np;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Escala com trastes e marcações (textura): u ao longo do braço (0 = casa 21, 1 = pestana). */
function texEscala(escala, compr, madeiraCor, marcaCor, nTrastes) {
  const c = cv(2048, 64), g = c.getContext('2d');
  g.fillStyle = madeiraCor; g.fillRect(0, 0, 2048, 64);
  g.globalAlpha = 0.12;
  for (let i = 0; i < 40; i++) { g.fillStyle = i % 2 ? '#000' : '#fff'; g.fillRect(0, Math.random() * 64, 2048, 1 + Math.random() * 2); }
  g.globalAlpha = 1;
  const px = (d) => 2048 * (1 - d / compr); // d = distância da pestana
  const casa = (n) => escala * (1 - Math.pow(2, -n / 12));
  for (let n = 1; n <= nTrastes; n++) { g.fillStyle = '#d9d7d0'; g.fillRect(px(casa(n)) - 2, 0, 4, 64); }
  g.fillStyle = marcaCor;
  for (const n of [3, 5, 7, 9, 15, 17, 19, 21]) {
    if (n > nTrastes) continue;
    const x = (px(casa(n - 1)) + px(casa(n))) / 2;
    g.beginPath(); g.ellipse(x, 32, 7, 9, 0, 0, 7); g.fill();
  }
  const x12 = (px(casa(11)) + px(casa(12))) / 2;
  for (const y of [18, 46]) { g.beginPath(); g.ellipse(x12, y, 7, 8, 0, 0, 7); g.fill(); }
  g.fillStyle = '#efe9dc'; g.fillRect(2040, 0, 8, 64); // pestana
  return tex(c);
}

function cilindro(r, h, mat, seg = 16) { return new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat); }
function caixaR(w, h, d, mat) { return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); }

/** Corda reta de a até b. */
function corda(a, b, r, mat) {
  const d = new THREE.Vector3().subVectors(b, a);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 5), mat);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return m;
}

// contornos (metros): x ao longo do braço, y atravessado
const CORPO_BAIXO = [[-0.175, 0], [-0.165, -0.1], [-0.12, -0.165], [-0.04, -0.172], [0.04, -0.138], [0.12, -0.132], [0.2, -0.118], [0.238, -0.088],
  [0.205, -0.06], [0.17, -0.034], [0.17, 0.034], [0.2, 0.062], [0.27, 0.102], [0.308, 0.126], [0.282, 0.147], [0.2, 0.132], [0.1, 0.116],
  [0.0, 0.152], [-0.09, 0.176], [-0.156, 0.122]];
const ESCUDO_BAIXO = [[-0.11, 0.02], [-0.06, 0.118], [0.04, 0.122], [0.12, 0.108], [0.2, 0.118], [0.262, 0.106], [0.21, 0.07], [0.18, 0.034],
  [0.15, -0.034], [0.19, -0.07], [0.15, -0.11], [0.08, -0.112], [0.05, -0.05], [-0.02, -0.04]];
const CORPO_GUITARRA = [[-0.2, 0], [-0.19, -0.11], [-0.14, -0.162], [-0.03, -0.168], [0.07, -0.152], [0.16, -0.142], [0.2, -0.112], [0.206, -0.072],
  [0.18, -0.034], [0.17, 0.034], [0.11, 0.052], [0.075, 0.1], [0.05, 0.162], [-0.05, 0.168], [-0.15, 0.157], [-0.196, 0.1]];
const ESCUDO_GUITARRA = [[-0.03, 0.06], [0.0, 0.135], [0.045, 0.142], [0.07, 0.09], [0.1, 0.05], [0.17, 0.034], [0.17, -0.034], [0.15, -0.075],
  [0.1, -0.1], [0.03, -0.085], [-0.02, -0.03]];

/** Baixo (4 cordas, 34") ou guitarra (6 cordas, 25,5"), detalhado. */
export function instrumentoNovo(tipo) {
  const baixo = tipo === 'baixo';
  const M = mats();
  const g = new THREE.Group();
  const esp = baixo ? 0.044 : 0.044;
  // guitarra: a ponta (chifre) fica em cima, do lado das cordas graves, e o corte embaixo
  const vira = (l) => (baixo ? l : l.map(([x, y]) => [x, -y]));
  const pts = vira(baixo ? CORPO_BAIXO : CORPO_GUITARRA);
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const caixa = [Math.min(...xs) - 0.01, Math.min(...ys) - 0.01, Math.max(...xs) + 0.01, Math.max(...ys) + 0.01];
  const corpo = placa(contorno(pts), esp, 0.009, baixo ? verniz('#d4602a', '#3a120a', caixa, 0.06) : verniz('#e6bf74', '#b07a36', caixa, 0.1));
  corpo.castShadow = true;
  g.add(corpo);
  const topo = esp / 2;
  // escudo (pickguard)
  const encolhe = (l) => (baixo ? l : l.map(([x, y]) => [0.13 + (x - 0.13) * 0.8, y * 0.85])); // escudo menor na guitarra
  const esc = placa(contorno(vira(encolhe(baixo ? ESCUDO_BAIXO : ESCUDO_GUITARRA))), 0.0025, 0.0006, baixo ? new THREE.MeshPhysicalMaterial({ color: '#2a1a14', roughness: 0.3, clearcoat: 0.6 }) : M.preto);
  esc.position.z = topo + 0.0012;
  g.add(esc);

  const escala = baixo ? 0.864 : 0.648;
  const xPonte = baixo ? -0.098 : -0.118;
  const xPest = xPonte + escala;
  const nCordas = baixo ? 4 : 6;
  // braço: perfil em D, afina da junção até a pestana
  const xJ = baixo ? 0.13 : 0.135;
  const largJ = baixo ? 0.064 : 0.057, largP = baixo ? 0.039 : 0.043;
  const zBraco = topo + 0.003;
  const braco = new THREE.Mesh(varrido(xJ, xPest + 0.004, 24, (t) => {
    const w = (largJ + (largP - largJ) * t) / 2, pp = [];
    for (let j = 0; j <= 12; j++) { const a = Math.PI * j / 12; pp.push([Math.cos(a) * w, zBraco - Math.sin(a) * 0.021]); }
    return pp;
  }), M.madeira);
  braco.castShadow = true;
  g.add(braco);
  // escala (fretboard) com trastes
  const xF = xPest - escala * (1 - Math.pow(2, -(baixo ? 20 : 21) / 12)) - 0.012;
  const mEsc = new THREE.MeshStandardMaterial({ map: texEscala(escala, xPest - xF, baixo ? '#3a2418' : '#d9b27a', baixo ? '#efe9dc' : '#151515', baixo ? 20 : 21), roughness: 0.5 });
  const lw = (x) => (largJ + (largP - largJ) * (x - xJ) / (xPest - xJ)) / 2;
  const espF = 0.006;
  const fret = new THREE.Mesh(varrido(xF, xPest, 24, (t) => {
    const x = xF + (xPest - xF) * t, w = lw(x);
    return [[-w, zBraco], [-w, zBraco + espF], [w, zBraco + espF], [w, zBraco]];
  }), mEsc);
  g.add(fret);
  // pestana
  const pest = caixaR(0.005, largP + 0.002, 0.004, M.perola);
  pest.position.set(xPest + 0.0025, 0, zBraco + espF + 0.0015);
  g.add(pest);
  // mão (headstock) genérica: pá reta que alarga para o lado das tarraxas
  const xH = xPest + 0.004, lenH = baixo ? 0.2 : 0.17;
  const cab = placa(contorno([[xH, -0.02], [xH + lenH * 0.3, -0.026], [xH + lenH * 0.75, -0.024], [xH + lenH, -0.012], [xH + lenH + 0.008, 0.02],
    [xH + lenH * 0.9, 0.046], [xH + lenH * 0.55, 0.05], [xH + lenH * 0.2, 0.038], [xH + 0.012, 0.024]]), 0.014, 0.003, M.madeira);
  cab.position.z = zBraco - 0.004;
  g.add(cab);
  // tarraxas em linha (do lado de cima) e cordas
  const zC = zBraco + espF + 0.004; // altura da corda
  const yP = (k) => (k - (nCordas - 1) / 2) * (largP - 0.008) / (nCordas - 1);
  const yB = (k) => (k - (nCordas - 1) / 2) * (baixo ? 0.019 : 0.0105);
  for (let k = 0; k < nCordas; k++) {
    const xt = xH + 0.03 + k * (lenH - 0.045) / Math.max(1, nCordas - 1);
    const yt = 0.03 - (baixo ? 0.0 : 0.004);
    const pino = cilindro(baixo ? 0.0045 : 0.003, 0.014, M.cromo, 12);
    pino.rotation.x = Math.PI / 2; pino.position.set(xt, yt - 0.004, zBraco + 0.012);
    const chave = new THREE.Mesh(new THREE.CylinderGeometry(baixo ? 0.011 : 0.008, baixo ? 0.011 : 0.008, 0.003, 16), M.cromo);
    chave.position.set(xt, yt + 0.028, zBraco - 0.004);
    const eixo = cilindro(0.0018, 0.022, M.cromo, 8); eixo.position.set(xt, yt + 0.016, zBraco - 0.004);
    g.add(pino, chave, eixo);
    const r = baixo ? 0.0011 - k * 0.00012 : 0.0007 - k * 0.00006;
    g.add(corda(new THREE.Vector3(xPonte, yB(k), zC + 0.002), new THREE.Vector3(xPest + 0.004, yP(k), zC), Math.max(0.00035, r), M.corda));
    g.add(corda(new THREE.Vector3(xPest + 0.004, yP(k), zC), new THREE.Vector3(xt, yt - 0.004, zBraco + 0.016), Math.max(0.00035, r), M.corda));
  }
  // ponte, captadores, controles
  if (baixo) {
    const ponte = caixaR(0.05, 0.078, 0.004, M.cromo); ponte.position.set(xPonte - 0.012, 0, topo + 0.002);
    g.add(ponte);
    for (let k = 0; k < 4; k++) { const s = caixaR(0.016, 0.012, 0.007, M.cromo); s.position.set(xPonte, yB(k), topo + 0.006); g.add(s); }
    for (const [x, ang] of [[0.03, 0.0], [-0.05, 0.12]]) { // dois captadores de bobina simples (o de ponte inclinado)
      const pu = new THREE.Mesh(new THREE.CapsuleGeometry(0.0095, 0.08, 4, 12), M.plastico);
      pu.rotation.z = ang; pu.position.set(x, 0, topo + 0.003); pu.scale.set(1, 1, 0.55); g.add(pu);
    }
    const placaC = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.09, 4, 12), M.cromo);
    placaC.rotation.z = Math.PI / 2 - 0.3; placaC.position.set(-0.11, -0.095, topo + 0.001); placaC.scale.set(1, 1, 0.08); g.add(placaC);
    for (let k = 0; k < 3; k++) {
      const kn = cilindro(0.0085, 0.014, M.cromo, 18);
      kn.rotation.x = Math.PI / 2; kn.position.set(-0.078 - k * 0.032, -0.085 - k * 0.0095, topo + 0.008); g.add(kn);
      const tp = cilindro(0.008, 0.002, M.preto, 18); tp.rotation.x = Math.PI / 2; tp.position.set(kn.position.x, kn.position.y, topo + 0.0155); g.add(tp);
    }
  } else {
    const ponte = caixaR(0.09, 0.085, 0.003, M.cromo); ponte.position.set(xPonte - 0.01, 0, topo + 0.0015); g.add(ponte);
    for (let k = 0; k < 3; k++) { const s = cilindro(0.0045, 0.022, M.bronze, 10); s.position.set(xPonte, yB(2 * k) + 0.005, topo + 0.006); g.add(s); }
    const puP = caixaR(0.02, 0.07, 0.007, M.preto); puP.rotation.z = -0.15; puP.position.set(xPonte + 0.026, 0, topo + 0.005); g.add(puP);
    const puB = caixaR(0.03, 0.068, 0.009, M.cromo); puB.position.set(0.125, 0, topo + 0.006); g.add(puB);
    const placaC = caixaR(0.13, 0.024, 0.0025, M.cromo); placaC.position.set(-0.07, -0.105, topo + 0.001); placaC.rotation.z = 0.05; g.add(placaC);
    for (const x of [-0.04, -0.075]) {
      const kn = cilindro(0.009, 0.016, M.cromo, 18); kn.rotation.x = Math.PI / 2; kn.position.set(x, -0.105, topo + 0.009); g.add(kn);
    }
    const chave = cilindro(0.0022, 0.016, M.preto, 8); chave.rotation.x = Math.PI / 2; chave.position.set(-0.11, -0.104, topo + 0.008); g.add(chave);
  }
  // pinos da correia
  for (const p of [[Math.min(...xs) - 0.003, 0], [baixo ? 0.305 : 0.2, baixo ? 0.13 : 0.1]]) {
    const b = cilindro(0.004, 0.01, M.cromo, 10); b.rotation.z = Math.PI / 2; b.position.set(p[0], p[1], 0); g.add(b);
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
  g.userData.ponta = new THREE.Vector3(xH + lenH, 0, 0);
  return g;
}

/** Baqueta torneada (madeira, ponta oval), com fita na pega. Ao longo de +Y: o cabo em y < 0, a ponta em +Y. */
export function baquetaNova() {
  if (!cache.baqueta) {
    const L = 0.406, r = 0.0072, pts = [];
    const perfil = (s) => {
      if (s < 0.008) return r * Math.sqrt(Math.max(0, s / 0.008)) * 0.98 + 1e-4;
      if (s < 0.6 * L) return r;
      if (s < 0.955 * L) { const t = (s - 0.6 * L) / (0.355 * L); return r - (r - 0.0031) * t * t * (3 - 2 * t); }
      const t = (s - 0.955 * L) / (0.045 * L);
      return Math.max(1e-4, 0.0031 + 0.0018 * Math.sin(t * Math.PI) - 0.0031 * t * t * t);
    };
    for (let i = 0; i <= 48; i++) { const s = (i / 48) * L; pts.push(new THREE.Vector2(perfil(s), s - 0.07)); }
    const geo = new THREE.LatheGeometry(pts, 14);
    geo.computeVertexNormals();
    const c = cv(16, 256), gx = c.getContext('2d');
    gx.fillStyle = '#dcbf8a'; gx.fillRect(0, 0, 16, 256);
    for (let i = 0; i < 30; i++) { gx.fillStyle = `rgba(120,80,40,${0.08 + Math.random() * 0.1})`; gx.fillRect(Math.random() * 16, 0, 1, 256); }
    gx.fillStyle = '#121214'; gx.fillRect(0, 256 - Math.round(256 * (0.14 / 0.406)), 16, Math.round(256 * (0.08 / 0.406))); // fita
    const t = tex(c);
    cache.baqueta = { geo, mat: new THREE.MeshStandardMaterial({ map: t, roughness: 0.45 }) };
  }
  const g = new THREE.Group();
  const m = new THREE.Mesh(cache.baqueta.geo, cache.baqueta.mat);
  m.castShadow = true;
  m.scale.set(1.25, 1.05, 1.25); // mais grossa (mão caricata)
  g.add(m);
  return g;
}

/** Microfone de globo (dinâmico de palco): cabo afunilado fosco, anel cromado e globo de tela. Ao longo de +Y. */
export function microfoneNovo() {
  if (!cache.mic) {
    const pts = [[0.0001, -0.045], [0.0118, -0.045], [0.0122, -0.03], [0.0128, 0.0], [0.0148, 0.06], [0.0175, 0.115], [0.0195, 0.135], [0.0001, 0.136]];
    const cabo = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 24);
    cabo.computeVertexNormals();
    const c = cv(256, 256), g = c.getContext('2d');
    g.fillStyle = '#d4d7dc'; g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#5a5e66';
    for (let y = 0; y < 256; y += 8) for (let x = (y / 8) % 2 ? 4 : 0; x < 256; x += 8) { g.beginPath(); g.arc(x + 2, y + 2, 2.1, 0, 7); g.fill(); }
    const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(5, 2.5);
    cache.mic = {
      cabo, anel: new THREE.CylinderGeometry(0.0205, 0.0198, 0.012, 24), globo: new THREE.SphereGeometry(0.0262, 28, 20),
      mCabo: new THREE.MeshStandardMaterial({ color: '#232428', roughness: 0.62, metalness: 0.2 }),
      mGlobo: new THREE.MeshStandardMaterial({ map: t, roughness: 0.42, metalness: 0.55 }),
      mCromo: mats().cromo,
    };
  }
  const C = cache.mic, g = new THREE.Group();
  const cabo = new THREE.Mesh(C.cabo, C.mCabo);
  const anel = new THREE.Mesh(C.anel, C.mCromo); anel.position.y = 0.141;
  const globo = new THREE.Mesh(C.globo, C.mGlobo); globo.position.y = 0.163; globo.scale.set(1, 0.94, 1);
  const xlr = new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.0115, 0.014, 16), C.mCromo); xlr.position.y = -0.04;
  g.add(cabo, anel, globo, xlr);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.scale.setScalar(1.2);
  return g;
}
