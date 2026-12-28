/**
 * Texturas pintadas por código (nada para baixar): asfalto molhado, pedra
 * portuguesa da calçada de SP, concreto, tijolo, espuma de estúdio,
 * carpete, fachadas com janela, porta de aço com pixo, cartazes.
 */
import * as THREE from 'three';

function tela(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
export function tex(c, rep = [1, 1], cor = true) {
  const t = new THREE.CanvasTexture(c);
  if (cor) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rep[0], rep[1]);
  t.anisotropy = 8;
  return t;
}
let s0 = 1;
export const rnd = () => ((s0 = (s0 * 16807) % 2147483647) / 2147483647);
export const semear = (s) => { s0 = s * 7919 + 1; };

function ruido(g, w, h, a, n = 4000, cores = ['#000', '#fff']) {
  for (let i = 0; i < n; i++) {
    g.globalAlpha = a * rnd();
    g.fillStyle = cores[Math.floor(rnd() * cores.length)];
    g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  g.globalAlpha = 1;
}

/** Asfalto: cor + mapa de rugosidade (poças = liso). Com o acabamento ligado, a poça vem do shader. */
export function asfalto(pocas = true) {
  semear(3);
  const W = 512, c = tela(W, W), g = c.getContext('2d');
  g.fillStyle = '#2a2733'; g.fillRect(0, 0, W, W);
  ruido(g, W, W, 0.35, 30000, ['#15131c', '#3d3947', '#4a4655', '#1d1b24']);
  // remendos
  for (let i = 0; i < 6; i++) { g.fillStyle = `rgba(${18 + rnd() * 20},${16 + rnd() * 18},${24 + rnd() * 20},.5)`; g.fillRect(rnd() * W, rnd() * W, 40 + rnd() * 120, 30 + rnd() * 90); }
  // rachaduras
  g.strokeStyle = 'rgba(10,8,14,.8)'; g.lineWidth = 1.2;
  for (let i = 0; i < 14; i++) { let x = rnd() * W, y = rnd() * W; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 8; k++) { x += (rnd() - 0.5) * 40; y += (rnd() - 0.5) * 40; g.lineTo(x, y); } g.stroke(); }
  const r = tela(W, W), q = r.getContext('2d');
  q.fillStyle = '#c8c8c8'; q.fillRect(0, 0, W, W);
  ruido(q, W, W, 0.4, 9000, ['#8a8a8a', '#ffffff']);
  // poças: manchas lisas e escuras
  for (let i = 0; i < (pocas ? 9 : 0); i++) {
    const x = rnd() * W, y = rnd() * W, rx = 30 + rnd() * 80, ry = 16 + rnd() * 40;
    const gr = q.createRadialGradient(x, y, 0, x, y, rx);
    gr.addColorStop(0, '#101010'); gr.addColorStop(0.7, '#202020'); gr.addColorStop(1, 'rgba(200,200,200,0)');
    q.fillStyle = gr; q.beginPath(); q.ellipse(x, y, rx, ry, rnd() * 3, 0, 7); q.fill();
    const gc = g.createRadialGradient(x, y, 0, x, y, rx);
    gc.addColorStop(0, 'rgba(8,6,14,.55)'); gc.addColorStop(1, 'rgba(8,6,14,0)');
    g.fillStyle = gc; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill();
  }
  return { map: tex(c), rough: tex(r, [1, 1], false) };
}

/** Pedra portuguesa preta e branca, com o desenho de ondas das calçadas do centro. */
/**
 * Calçada de pedra portuguesa no desenho do piso paulista (Mirthes Bernardes,
 * 1966): cada ladrilho é cortado na diagonal pelo contorno do mapa do estado
 * de SP, metade preta e metade clara, e quatro ladrilhos girados de 90° em
 * cata-vento formam o módulo. As ondas de Copacabana são do Rio, não daqui.
 */
// contorno "mapa de SP" de (0,0) a (1,1), em deslocamentos perpendiculares à diagonal
const CONTORNO_SP = [[0, 0], [0.1, 0.05], [0.18, -0.02], [0.27, 0.07], [0.36, 0.03], [0.45, 0.1], [0.52, 0.04], [0.6, 0.09], [0.68, 0.01], [0.76, 0.06], [0.84, -0.03], [0.92, 0.03], [1, 0]];
export function pedraPortuguesa() {
  semear(9);
  const W = 512, c = tela(W, W), g = c.getContext('2d');
  const CLARA = '#d8d3c8', ESCURA = '#26232e';
  g.fillStyle = CLARA; g.fillRect(0, 0, W, W);
  // 2×2 módulos de 2×2 ladrilhos: o quadro repete sem emenda
  const L = W / 4;
  for (let ly = 0; ly < 4; ly++) for (let lx = 0; lx < 4; lx++) {
    const giro = [0, 1, 3, 2][(ly % 2) * 2 + (lx % 2)];
    g.save();
    g.translate(lx * L + L / 2, ly * L + L / 2);
    g.rotate((giro * Math.PI) / 2);
    g.translate(-L / 2, -L / 2);
    g.beginPath();
    g.moveTo(0, 0);
    for (const [t, o] of CONTORNO_SP) g.lineTo((t + o) * L, (t - o) * L);
    g.lineTo(0, L);
    g.closePath();
    g.fillStyle = ESCURA; g.fill();
    g.restore();
  }
  // pedrinhas: cada pedra é um quadradinho irregular, com rejunte escuro e brilho de uso
  g.strokeStyle = 'rgba(40,36,48,.5)'; g.lineWidth = 1;
  for (let y = 0; y < W; y += 8) for (let x = (y / 8) % 2 ? 4 : 0; x < W; x += 8) {
    g.beginPath(); g.moveTo(x + rnd() * 2, y + rnd()); g.lineTo(x + 7 + rnd() * 2, y + rnd() * 1.5); g.lineTo(x + 8, y + 7 + rnd()); g.lineTo(x + rnd(), y + 8); g.closePath(); g.stroke();
  }
  ruido(g, W, W, 0.2, 9000, ['#000', '#fff']);
  // falhas: pedra que soltou, remendo de cimento
  for (let i = 0; i < 6; i++) { g.fillStyle = `rgba(90,86,98,${0.5 + rnd() * 0.3})`; const x = rnd() * W, y = rnd() * W; g.beginPath(); g.ellipse(x, y, 6 + rnd() * 10, 4 + rnd() * 7, rnd() * 3, 0, Math.PI * 2); g.fill(); }
  // sujeira
  for (let i = 0; i < 18; i++) { const gr = g.createRadialGradient(0, 0, 0, 0, 0, 50); gr.addColorStop(0, 'rgba(30,24,30,.35)'); gr.addColorStop(1, 'rgba(30,24,30,0)'); g.save(); g.translate(rnd() * W, rnd() * W); g.fillStyle = gr; g.fillRect(-50, -50, 100, 100); g.restore(); }
  return tex(c);
}

export function concreto(base = '#6f6b7d', s = 2) {
  semear(s);
  const W = 256, c = tela(W, W), g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, W, W);
  ruido(g, W, W, 0.25, 9000, ['#000', '#fff', '#3a3648']);
  for (let i = 0; i < 10; i++) { g.fillStyle = `rgba(20,16,28,${0.05 + rnd() * 0.12})`; g.fillRect(rnd() * W, rnd() * W * 0.6, 3 + rnd() * 6, 40 + rnd() * 120); }
  return tex(c);
}

export function tijolo() {
  semear(4);
  const W = 256, c = tela(W, W), g = c.getContext('2d');
  g.fillStyle = '#3b2a2e'; g.fillRect(0, 0, W, W);
  for (let y = 0; y < W; y += 16) for (let x = ((y / 16) % 2) * 16; x < W + 32; x += 32) {
    const t = 90 + rnd() * 50;
    g.fillStyle = `rgb(${t + 40},${t * 0.45},${t * 0.4})`; g.fillRect(x - 30, y + 1, 29, 14);
  }
  ruido(g, W, W, 0.25, 4000);
  return tex(c);
}

/** Espuma acústica (pirâmides) do estúdio. */
export function espuma() {
  const W = 128, c = tela(W, W), g = c.getContext('2d');
  const k = 32;
  for (let y = 0; y < W; y += k) for (let x = 0; x < W; x += k) {
    const tris = [[[x, y], [x + k, y], [x + k / 2, y + k / 2], '#3a3550'], [[x + k, y], [x + k, y + k], [x + k / 2, y + k / 2], '#2a263b'], [[x + k, y + k], [x, y + k], [x + k / 2, y + k / 2], '#1e1b2b'], [[x, y + k], [x, y], [x + k / 2, y + k / 2], '#2f2a42']];
    for (const [a, b, cc, cor] of tris) { g.fillStyle = cor; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.lineTo(...cc); g.fill(); }
  }
  return tex(c);
}

export function carpete() {
  semear(6);
  const W = 256, c = tela(W, W), g = c.getContext('2d');
  g.fillStyle = '#5a2430'; g.fillRect(0, 0, W, W);
  ruido(g, W, W, 0.35, 20000, ['#3a1420', '#7a3442', '#4a1a28']);
  g.strokeStyle = 'rgba(246,196,67,.18)'; g.lineWidth = 3;
  for (let i = 0; i < W; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 16, 16); g.lineTo(i, 32); g.stroke(); }
  return tex(c);
}

export function madeira(base = '#6b3f24') {
  semear(8);
  const c = tela(128, 256), g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 60; i++) { g.strokeStyle = `rgba(30,14,8,${0.1 + rnd() * 0.25})`; g.lineWidth = 1 + rnd() * 2; g.beginPath(); const x = rnd() * 128; g.moveTo(x, 0); g.bezierCurveTo(x + 10, 80, x - 10, 160, x + 4, 256); g.stroke(); }
  return tex(c);
}

/** Pixo: letras compridas e retas, como nos prédios de SP. */
export function pintarPixo(g, x, y, larg, alt, cor = '#0d0b14') {
  g.save(); g.strokeStyle = cor; g.lineWidth = Math.max(2, alt * 0.09); g.lineCap = 'square';
  const n = 4 + Math.floor(rnd() * 5), w = larg / n;
  for (let i = 0; i < n; i++) {
    const x0 = x + i * w, t = Math.floor(rnd() * 6);
    g.beginPath();
    if (t === 0) { g.moveTo(x0, y + alt); g.lineTo(x0, y); g.lineTo(x0 + w * 0.7, y); g.moveTo(x0, y + alt * 0.5); g.lineTo(x0 + w * 0.5, y + alt * 0.5); }
    else if (t === 1) { g.moveTo(x0, y + alt); g.lineTo(x0 + w * 0.35, y); g.lineTo(x0 + w * 0.7, y + alt); }
    else if (t === 2) { g.moveTo(x0 + w * 0.7, y); g.lineTo(x0, y); g.lineTo(x0, y + alt); g.lineTo(x0 + w * 0.7, y + alt); }
    else if (t === 3) { g.moveTo(x0, y + alt); g.lineTo(x0, y); g.lineTo(x0 + w * 0.6, y + alt); g.lineTo(x0 + w * 0.6, y); }
    else if (t === 4) { g.moveTo(x0, y); g.lineTo(x0 + w * 0.7, y + alt); g.moveTo(x0 + w * 0.7, y); g.lineTo(x0, y + alt); }
    else { g.moveTo(x0, y); g.lineTo(x0, y + alt); g.moveTo(x0 + w * 0.6, y); g.lineTo(x0 + w * 0.6, y + alt); g.moveTo(x0, y + alt * 0.1); g.lineTo(x0 + w * 0.6, y + alt * 0.1); }
    g.stroke();
  }
  g.restore();
}

/**
 * Fachada de prédio: janelas (algumas acesas), térreo com porta de aço
 * pichada ou vitrine. Retorna { map, emis } (emis = janelas acesas e neon).
 */
export function fachada(o = {}) {
  semear(o.s ?? 1);
  const W = 256, H = 512, c = tela(W, H), g = c.getContext('2d');
  const e = tela(W, H), ge = e.getContext('2d');
  ge.fillStyle = '#000'; ge.fillRect(0, 0, W, H);
  g.fillStyle = o.cor ?? '#5c5868'; g.fillRect(0, 0, W, H);
  ruido(g, W, H, 0.25, 8000, ['#000', '#fff', '#2a2638']);
  // escorrido de chuva
  for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(16,12,22,${0.08 + rnd() * 0.12})`; g.fillRect(rnd() * W, rnd() * H * 0.8, 2 + rnd() * 4, 40 + rnd() * 160); }
  const andares = o.andares ?? 7, tipo = o.tipo ?? 0;
  const terreo = 96;
  for (let a = 0; a < andares; a++) {
    const y = H - terreo - (a + 1) * ((H - terreo - 20) / andares);
    const h = (H - terreo - 20) / andares;
    const nj = tipo === 1 ? 1 : 4;
    for (let j = 0; j < nj; j++) {
      const x = tipo === 1 ? 14 : 14 + j * 60, w = tipo === 1 ? W - 28 : 44;
      const acesa = rnd() < 0.22;
      g.fillStyle = acesa ? '#e8b96a' : rnd() < 0.5 ? '#1b1726' : '#26213a';
      g.fillRect(x, y + h * 0.2, w, h * 0.55);
      if (acesa) { ge.fillStyle = rnd() < 0.7 ? '#a8762e' : '#6a8aa8'; ge.fillRect(x, y + h * 0.2, w, h * 0.55); }
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x, y + h * 0.2 + h * 0.55, w, 3);
      if (tipo !== 1) { g.fillStyle = '#9c98a8'; g.fillRect(x - 2, y + h * 0.75, w + 4, 4); }
      if (!acesa && rnd() < 0.4) { g.fillStyle = 'rgba(80,70,90,.6)'; g.fillRect(x + 4, y + h * 0.24, w - 8, h * 0.18); }
    }
    if (rnd() < 0.5) pintarPixo(g, 10 + rnd() * 60, y + 4, 120 + rnd() * 80, h * 0.16, rnd() < 0.8 ? '#0d0b14' : '#d6353f');
  }
  // térreo
  g.fillStyle = '#26232f'; g.fillRect(0, H - terreo, W, terreo);
  if (o.porta === 'aco' || !o.porta) {
    // porta de aço ondulada
    g.fillStyle = '#7d7a8a'; g.fillRect(10, H - terreo + 10, W - 20, terreo - 10);
    for (let y = H - terreo + 10; y < H; y += 5) { g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(10, y, W - 20, 2); }
    for (let i = 0; i < 3; i++) pintarPixo(g, 18 + rnd() * 40, H - terreo + 18 + i * 24, 150 + rnd() * 50, 18, ['#0d0b14', '#d6353f', '#2f5fbf', '#0d0b14'][Math.floor(rnd() * 4)]);
  } else if (o.porta === 'vitrine') {
    g.fillStyle = '#e8c27a'; g.fillRect(12, H - terreo + 12, W - 24, terreo - 18);
    ge.fillStyle = '#9a6a2a'; ge.fillRect(12, H - terreo + 12, W - 24, terreo - 18);
    g.fillStyle = '#1b1726';
    for (let i = 0; i < 9; i++) g.fillRect(20 + i * 25, H - terreo + 30 + (i % 3) * 10, 14, 40 + (i % 2) * 10);
  }
  if (o.letreiro) {
    g.fillStyle = '#0d0b14'; g.fillRect(0, H - terreo - 26, W, 26);
    g.font = 'bold 19px sans-serif'; g.textAlign = 'center'; g.fillStyle = o.corLetreiro ?? '#ff4fa3';
    g.fillText(o.letreiro, W / 2, H - terreo - 6);
    ge.font = 'bold 19px sans-serif'; ge.textAlign = 'center'; ge.fillStyle = o.corLetreiro ?? '#ff4fa3';
    ge.fillText(o.letreiro, W / 2, H - terreo - 6);
  }
  return { map: tex(c), emis: tex(e) };
}

/** Cartaz colado (lambe-lambe) de show. */
export function cartaz(texto, sub, cor = '#f6c443', s = 1) {
  semear(s);
  const c = tela(128, 180), g = c.getContext('2d');
  g.fillStyle = cor; g.fillRect(0, 0, 128, 180);
  ruido(g, 128, 180, 0.3, 2000);
  g.fillStyle = '#0d0b14';
  g.font = 'bold 26px sans-serif'; g.textAlign = 'center';
  const palavras = texto.split(' ');
  palavras.forEach((p, i) => g.fillText(p, 64, 46 + i * 28));
  g.font = 'bold 12px monospace'; g.fillText(sub, 64, 160);
  g.fillRect(14, 120, 100, 4);
  return tex(c, [1, 1]);
}

/** Água da chuva escorrendo/poça: mapa normal leve não; usamos só rugosidade. */
export function relogio(hora = '4:00') {
  const c = tela(128, 128), g = c.getContext('2d');
  g.fillStyle = '#f4f1ea'; g.beginPath(); g.arc(64, 64, 60, 0, 7); g.fill();
  g.strokeStyle = '#0d0b14'; g.lineWidth = 6; g.stroke();
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; g.fillStyle = '#0d0b14'; g.fillRect(64 + Math.sin(a) * 48 - 2, 64 - Math.cos(a) * 48 - 2, 4, 4); }
  const [h, m] = hora.split(':').map(Number);
  const ah = ((h % 12) / 12 + m / 720) * Math.PI * 2, am = (m / 60) * Math.PI * 2;
  g.lineWidth = 6; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.sin(ah) * 28, 64 - Math.cos(ah) * 28); g.stroke();
  g.lineWidth = 4; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.sin(am) * 42, 64 - Math.cos(am) * 42); g.stroke();
  return tex(c);
}

export function grelha() {
  const c = tela(64, 64), g = c.getContext('2d');
  g.fillStyle = '#1b1726'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#2b2838';
  for (let y = 0; y < 64; y += 4) for (let x = (y / 4) % 2 ? 2 : 0; x < 64; x += 4) g.fillRect(x, y, 2, 2);
  return tex(c, [3, 3]);
}

export function textoTex(txt, cor = '#ff4fa3', fundo = null, w = 512, h = 128, fonte = 'bold 80px sans-serif') {
  const c = tela(w, h), g = c.getContext('2d');
  if (fundo) { g.fillStyle = fundo; g.fillRect(0, 0, w, h); }
  g.font = fonte; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = cor;
  g.fillText(txt, w / 2, h / 2 + 4);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
