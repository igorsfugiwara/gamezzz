/**
 * Estúdio de retrato (ferramenta de teste, não entra no jogo): fundo laranja e luz de ficha de lutador,
 * para comparar os bonecos no mesmo enquadramento sempre.
 *   no console:  const E = await import('/escombro2/estudio.js'); await E.folha('corpo'); await E.folha('busto');
 */
import * as THREE from 'three';
import { bonecoDaBanda, bonecoPolicial, fichaPolicia, FICHAS, prepararMalhas, instrumento, baqueta, microfone } from './boneco3d.js';
import { instrumentoNovo, baquetaNova, microfoneNovo } from './instrumentos.js';
import { Animador } from './anim.js';
import { M } from './motor.js';
import { OSSOS } from './escultura.js';

const QUEM = ['igor', 'pucci', 'renato', 'vocal'];
let est = null;

function fundo() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 512;
  const g = cv.getContext('2d');
  const gr = g.createRadialGradient(256, 200, 20, 256, 256, 380);
  gr.addColorStop(0, '#f7a24a'); gr.addColorStop(0.6, '#e27a26'); gr.addColorStop(1, '#a3470f');
  g.fillStyle = gr; g.fillRect(0, 0, 512, 512);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// policial: 'pm:0', 'gcm:3', 'gas:1' (tipo e semente, como no jogo; semente par = corpo magro, ímpar = pesado)
const POL = /^(pm|gcm|gas):(\d+)$/;
const fichaDeQ = (q) => { const m = POL.exec(q); return m ? fichaPolicia(m[1], +m[2]) : FICHAS[q]; };
const bonecoDeQ = (q) => { const m = POL.exec(q); return m ? bonecoPolicial(m[1], +m[2]) : bonecoDaBanda(q); };

export async function montar(quem = QUEM) {
  await prepararMalhas(quem.map(fichaDeQ));
  const sc = new THREE.Scene();
  sc.background = fundo();
  sc.environment = M.scene.environment; sc.environmentIntensity = 0.5;
  const key = new THREE.DirectionalLight('#fff1e0', 2.6); key.position.set(-1.2, 2.6, 2.2); sc.add(key);
  const rimR = new THREE.DirectionalLight('#ffd2a0', 2.2); rimR.position.set(2.2, 2.0, -1.6); sc.add(rimR);
  const rimL = new THREE.DirectionalLight('#ffb070', 1.4); rimL.position.set(-2.4, 1.8, -1.4); sc.add(rimL);
  sc.add(new THREE.HemisphereLight('#ffe2c4', '#3a2418', 0.5));
  const bonecos = {};
  for (const q of quem) {
    const b = bonecoDeQ(q); const a = new Animador(b); a.guarda = false;
    for (let i = 0; i < 30; i++) a.passo(1 / 60, 0);
    b.grupo.visible = false; sc.add(b.grupo); bonecos[q] = { b, a };
  }
  est = { sc, cam: new THREE.PerspectiveCamera(16, 1, 0.05, 50), bonecos };
  return est;
}

/** Renderiza um integrante: modo 'corpo' (inteiro, 1:2) ou 'busto' (peito para cima, 1:1). */
export function foto(q, modo = 'busto', { yaw = modo === 'busto' ? 0.42 : 0.35, lado = 'R', seguir = false } = {}) {
  const r = M.renderer, { sc, cam, bonecos } = est;
  for (const k in bonecos) bonecos[k].b.grupo.visible = k === q;
  const { b } = bonecos[q]; b.grupo.updateMatrixWorld(true);
  // caixa só do corpo (a guitarra nas costas não conta)
  const box = new THREE.Box3();
  b.grupo.traverseVisible((o) => { if (o.isSkinnedMesh) box.expandByObject(o, true); });
  // rosto e busto miram no osso da cabeça (boné e cabelo não mudam o enquadramento)
  const osso = b.esqueleto?.bones[OSSOS.indexOf('cabeca')];
  const yCab = osso ? osso.getWorldPosition(new THREE.Vector3()).y : box.max.y - 0.155;
  const w = modo === 'corpo' ? 400 : modo === 'mao' ? 600 : 720, h = modo === 'corpo' ? 800 : modo === 'mao' ? 600 : 720;
  cam.aspect = w / h; cam.fov = 16; cam.updateProjectionMatrix();
  if (modo === 'mao') {
    // close da mão (punho, baqueta, microfone): mira no osso da mão
    // (punho fechado: mira no furo do punho, que fica uns 13 cm abaixo do pulso)
    const osso = b.ossos['mao' + lado], pg = b.pega?.[lado === 'L' ? 1 : 0];
    const p = pg ? osso.localToWorld(pg.p.clone()) : osso.getWorldPosition(new THREE.Vector3()), d = 1.6;
    cam.position.set(p.x + Math.sin(yaw) * d, p.y + 0.12, p.z + Math.cos(yaw) * d); cam.lookAt(p.x, p.y - 0.03, p.z);
  } else if (modo === 'rosto') {
    // close do rosto: a cabeça enche o quadro (para julgar barba, olho e pele)
    // seguir: mira onde a cabeça está (grito, golpe); sem ele o enquadramento é fixo (comparação de antes e depois)
    const yH = yCab + 0.04, d = 1.25, c = seguir && osso ? osso.getWorldPosition(new THREE.Vector3()) : { x: 0, z: 0 };
    cam.position.set(c.x + Math.sin(yaw) * d, yH + 0.01, c.z + Math.cos(yaw) * d); cam.lookAt(c.x, yH, c.z);
  } else if (modo === 'busto') {
    const yH = yCab - 0.015, d = 2.3;
    cam.position.set(Math.sin(yaw) * d, yH - 0.02, Math.cos(yaw) * d); cam.lookAt(0, yH - 0.1, 0);
  } else {
    const yc = (box.min.y + box.max.y) / 2, d = 7.2;
    cam.position.set(Math.sin(yaw) * d, yc + 0.1, Math.cos(yaw) * d); cam.lookAt(0, yc, 0);
  }
  const tm = r.toneMapping, cs = r.outputColorSpace, sz = r.getSize(new THREE.Vector2());
  r.toneMapping = THREE.ACESFilmicToneMapping; r.outputColorSpace = THREE.SRGBColorSpace;
  r.setRenderTarget(null); r.setSize(w, h, false); r.render(sc, cam);
  const url = r.domElement.toDataURL('image/jpeg', 0.92);
  r.toneMapping = tm; r.outputColorSpace = cs; r.setSize(sz.x, sz.y, false);
  return url;
}

/** Folha de contato em tela cheia (para tirar print). */
export async function folha(modo = 'corpo', quem = QUEM, opts = {}) {
  if (!est) await montar();
  let el = document.getElementById('folha');
  if (!el) { el = document.createElement('div'); el.id = 'folha'; document.body.appendChild(el); }
  el.style.cssText = `position:fixed;inset:0;z-index:9999;background:#1a1410;display:grid;grid-template-columns:repeat(${quem.length},1fr);gap:6px;padding:6px;align-content:start`;
  el.innerHTML = '';
  for (const q of quem) {
    const im = new Image(); im.src = foto(q, modo, opts); im.style.cssText = 'width:100%;display:block';
    el.appendChild(im); await new Promise((ok) => (im.onload = ok));
  }
  return est;
}
export const estado = () => est;

/** Fila: todos lado a lado na mesma câmera (para comparar altura), com uma linha na altura de cada um. */
export function fotoFila(quem = ['renato', 'igor', 'pucci', 'vocal'], { alturas = {}, nomes = {}, yaw = 0, w = 1200, h = 860, passo = 0.78 } = {}) {
  const r = M.renderer, { sc, cam, bonecos } = est;
  const antes = {};
  for (const k in bonecos) { antes[k] = bonecos[k].b.grupo.position.clone(); bonecos[k].b.grupo.visible = quem.includes(k); }
  quem.forEach((q, i) => {
    const b = bonecos[q].b;
    b.grupo.position.set((i - (quem.length - 1) / 2) * passo, 0, 0);
    // em pé reto (pose de repouso da malha): a pose parada dobra o joelho e a cabeça não chega na altura dele
    b.grupo.traverse((o) => { if (o.isSkinnedMesh) o.skeleton.pose(); });
    for (const om of b.objetoMao ?? []) if (om) om.obj.visible = false;
    b.grupo.updateMatrixWorld(true);
  });
  cam.aspect = w / h; cam.fov = 16; cam.updateProjectionMatrix();
  const d = 12.5, yc = 1.02;
  cam.position.set(Math.sin(yaw) * d, yc, Math.cos(yaw) * d); cam.lookAt(0, yc, 0); cam.updateMatrixWorld(true);
  const tm = r.toneMapping, cs = r.outputColorSpace, sz = r.getSize(new THREE.Vector2());
  r.toneMapping = THREE.ACESFilmicToneMapping; r.outputColorSpace = THREE.SRGBColorSpace;
  r.setRenderTarget(null); r.setSize(w, h, false); r.render(sc, cam);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d'); g.drawImage(r.domElement, 0, 0, w, h);
  r.toneMapping = tm; r.outputColorSpace = cs; r.setSize(sz.x, sz.y, false);
  // linha tracejada na altura de cada um (em metros), passando por cima da cabeça dele
  g.font = 'bold 17px sans-serif'; g.lineWidth = 2;
  quem.forEach((q, i) => {
    const alt = alturas[q]; if (!alt) return;
    const x = (i - (quem.length - 1) / 2) * passo;
    const a = new THREE.Vector3(x - passo * 0.45, alt, 0).project(cam), b = new THREE.Vector3(x + passo * 0.45, alt, 0).project(cam);
    const ax = (a.x + 1) / 2 * w, bx = (b.x + 1) / 2 * w, y = (1 - a.y) / 2 * h;
    g.strokeStyle = '#ffffff'; g.setLineDash([8, 6]); g.beginPath(); g.moveTo(ax, y); g.lineTo(bx, y); g.stroke(); g.setLineDash([]);
    const t = `${nomes[q] ?? q} ${alt.toFixed(2).replace('.', ',')} m`;
    g.fillStyle = 'rgba(0,0,0,0.7)'; g.fillRect(ax, y - 24, g.measureText(t).width + 12, 21);
    g.fillStyle = '#fff'; g.fillText(t, ax + 6, y - 8);
  });
  for (const k in bonecos) {
    const { b, a } = bonecos[k];
    b.grupo.position.copy(antes[k]); b.grupo.visible = false;
    for (const om of b.objetoMao ?? []) if (om) om.obj.visible = true;
    a.passo(1 / 60, 0); // volta à pose do estúdio
  }
  return cv.toDataURL('image/jpeg', 0.9);
}

/** Instrumentos (antigo em cima, novo embaixo) de frente e de lado; devolve um jpeg (dataURL). */
export function fotoInstrumentos({ w = 1500, linha = 380, qual = 'ambos' } = {}) {
  const r = M.renderer;
  const sc = new THREE.Scene();
  sc.background = fundo();
  sc.environment = M.scene.environment; sc.environmentIntensity = 0.7;
  const key = new THREE.DirectionalLight('#fff1e0', 2.8); key.position.set(-1.0, 2.4, 3.0); sc.add(key);
  const rim = new THREE.DirectionalLight('#ffd2a0', 1.6); rim.position.set(2.2, 1.0, -1.6); sc.add(rim);
  sc.add(new THREE.HemisphereLight('#ffe2c4', '#3a2418', 0.6));
  const cam = new THREE.PerspectiveCamera(14, 1, 0.02, 50);
  const cv = document.createElement('canvas');
  const linhas = qual === 'ambos' ? [['antigo', instrumento, baqueta, microfone], ['novo', instrumentoNovo, baquetaNova, microfoneNovo]]
    : [['novo', instrumentoNovo, baquetaNova, microfoneNovo]];
  cv.width = w; cv.height = linha * linhas.length * 2;
  const g = cv.getContext('2d');
  const tm = r.toneMapping, cs = r.outputColorSpace, sz = r.getSize(new THREE.Vector2());
  r.toneMapping = THREE.ACESFilmicToneMapping; r.outputColorSpace = THREE.SRGBColorSpace;
  const tiro = (objs, alvo, d, yaw, pitch, ww, hh) => {
    for (const o of objs) sc.add(o);
    cam.aspect = ww / hh; cam.updateProjectionMatrix();
    cam.position.set(alvo.x + Math.sin(yaw) * Math.cos(pitch) * d, alvo.y + Math.sin(pitch) * d, alvo.z + Math.cos(yaw) * Math.cos(pitch) * d);
    cam.lookAt(alvo);
    r.setRenderTarget(null); r.setSize(ww, hh, false); r.render(sc, cam);
    for (const o of objs) sc.remove(o);
    const im = document.createElement('canvas'); im.width = ww; im.height = hh; im.getContext('2d').drawImage(r.domElement, 0, 0, ww, hh);
    return im;
  };
  let y = 0;
  for (const [nome, ins, bq, mic] of linhas) {
    for (const [yaw, pitch] of [[0, 0.05], [0.9, 0.35]]) {
      const bx = ins('baixo'); bx.position.set(0, 0.2, 0);
      const gt = ins('guitarra'); gt.position.set(0, -0.22, 0);
      const box = new THREE.Box3().expandByObject(bx).expandByObject(gt);
      const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
      const wI = Math.round(w * 0.72);
      const d = Math.max(s.x / (2 * Math.tan(THREE.MathUtils.degToRad(7)) * (wI / linha)), s.y / (2 * Math.tan(THREE.MathUtils.degToRad(7)))) * 1.08;
      g.drawImage(tiro([bx, gt], c, d, yaw, pitch, wI, linha), 0, y);
      const b1 = bq(); b1.position.set(-0.03, 0, 0); b1.rotation.z = 0.08;
      const b2 = bq(); b2.position.set(0.03, 0, 0); b2.rotation.z = -0.08;
      const m = mic(); m.position.set(0.12, 0.05, 0);
      const box2 = new THREE.Box3().expandByObject(b1).expandByObject(b2).expandByObject(m);
      const c2 = box2.getCenter(new THREE.Vector3()), s2 = box2.getSize(new THREE.Vector3());
      const wM = w - wI;
      const d2 = Math.max(s2.x / (2 * Math.tan(THREE.MathUtils.degToRad(7)) * (wM / linha)), s2.y / (2 * Math.tan(THREE.MathUtils.degToRad(7)))) * 1.1;
      g.drawImage(tiro([b1, b2, m], c2, d2, yaw * 0.6, pitch, wM, linha), wI, y);
      g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(0, y, 120, 30);
      g.fillStyle = '#fff'; g.font = 'bold 20px sans-serif'; g.fillText(nome.toUpperCase(), 10, y + 22);
      y += linha;
    }
  }
  r.toneMapping = tm; r.outputColorSpace = cs; r.setSize(sz.x, sz.y, false);
  return cv.toDataURL('image/jpeg', 0.9);
}
