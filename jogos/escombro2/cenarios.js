/**
 * Cenários: o estúdio do Denão (Ipiranga, 4h da manhã) e o Centro de SP na
 * garoa (Galeria do Rock até o Largo do Paissandu). Tudo por código.
 *
 * Cada cenário devolve: grupo, áreas andáveis (retângulos), obstáculos
 * (círculos), arenas, quebráveis, luzes e um passo(dt, t) para o que mexe.
 */
import * as THREE from 'three';
import { M, registrarLuz, limparLuzes } from './motor.js';
import { acabar, tintaGasta, peDaParede, espelho, LIGADO } from './acabamento.js';
import { matToon, matContorno, capsula, caixa, instrumento as instrumentoVelho, microfone as microfoneVelho, papelao } from './boneco3d.js';
import { instrumentoNovo, microfoneNovo } from './instrumentos.js';
import { USAR_MALHA } from './malha.js';
const instrumento = USAR_MALHA ? instrumentoNovo : instrumentoVelho;
const microfone = USAR_MALHA ? microfoneNovo : microfoneVelho;
import * as TX from './texturas.js';
import { PALETA as P } from '../compartilhado/paleta';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const COR = (c) => new THREE.Color(c);

function mesh(geo, mat, o = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = o.sombra ?? true;
  m.receiveShadow = o.recebe ?? true;
  if (o.p) m.position.set(...o.p);
  if (o.r) m.rotation.set(...o.r);
  if (o.s) Array.isArray(o.s) ? m.scale.set(...o.s) : m.scale.setScalar(o.s);
  return m;
}
const CONT = () => matContorno(P.preto, 0.012);
function contorno(m) { m.add(new THREE.Mesh(m.geometry, CONT())); return m; }
const std = (o) => new THREE.MeshStandardMaterial(o);
const molhada = (m) => { m.userData.molhado = true; m.userData.relevo = { forca: 3 }; return m; };

// ─── Chuva fina (garoa) e respingos ───────────────────────

function garoa(n = 1800) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const off = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { off[i * 4] = Math.random(); off[i * 4 + 1] = Math.random(); off[i * 4 + 2] = Math.random(); off[i * 4 + 3] = 0.6 + Math.random() * 0.8; }
  g.setAttribute('aO', new THREE.InstancedBufferAttribute(off, 4));
  g.instanceCount = n;
  const u = { uT: { value: 0 }, uC: { value: V(0, 0, 0) }, uCaixa: { value: V(30, 12, 22) } };
  const mat = new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: /* glsl */`
      attribute vec4 aO; uniform float uT; uniform vec3 uC, uCaixa; varying float vA; varying float vY;
      void main(){
        float y = fract(aO.y - uT * .9 * aO.w);
        vec3 p = uC + vec3((aO.x - .5) * uCaixa.x, y * uCaixa.y, (aO.z - .5) * uCaixa.z);
        p.x += (1. - y) * .6;
        vec3 dir = normalize(vec3(.12, -1., 0.));
        vec3 vd = normalize(cameraPosition - p);
        vec3 lado = normalize(cross(dir, vd));
        p += lado * position.x * .012 - dir * position.y * .45;
        vA = smoothstep(0., .15, y) * smoothstep(1., .8, y); vY = position.y;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: /* glsl */`varying float vA; varying float vY; void main(){ gl_FragColor = vec4(vec3(.55,.6,.8) * vA * (1.-vY) * .55, 1.); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const obj = new THREE.Mesh(g, mat);
  obj.frustumCulled = false; obj.renderOrder = 9;
  return { obj, u };
}

/** Reflexo falso de uma luz no chão molhado: faixa vertical esticada em direção à câmera. */
function reflexo(x, z, cor, larg = 0.5, comp = 3.2, forca = 0.55) {
  // com o espelho da poça, a mancha pintada vira só um complemento
  const u = { uCor: { value: COR(cor) }, uF: { value: LIGADO && espelho.ligado ? forca * 0.35 : forca } };
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: /* glsl */`varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: /* glsl */`uniform vec3 uCor; uniform float uF; varying vec2 vU;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
      void main(){ float x = abs(vU.x - .5) * 2.; float a = max(0., 1. - x*x) * pow(clamp(vU.y, 0., 1.), 1.6) * uF; a *= .7 + .3 * h(floor(vU*vec2(6.,40.)));${LIGADO ? ' a *= smoothstep(1., .72, vU.y) * smoothstep(1., .35, x);' : ''} gl_FragColor = vec4(uCor * a, 1.); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  m.scale.set(larg, 1, comp);
  m.position.set(x, 0.02, z + comp / 2);
  m.renderOrder = 2;
  return m;
}

// ─── Peças de cenário ─────────────────────────────────────

function poste(cor = '#ffab5c') {
  const g = new THREE.Group();
  const mt = matToon(P.concreto, { rim: 0.3 });
  const haste = mesh(capsula(0.08, 0.06, 5.2, 10), mt);
  const braco = mesh(capsula(0.045, 0.04, 1.2, 8), mt, { p: [0, 5.1, 0], r: [Math.PI / 2 - 0.15, 0, 0] });
  const lum = mesh(caixa(0.32, 0.1, 0.5, 0.04), matToon(P.noite, { rim: 0.4 }), { p: [0, 5.25, 1.15] });
  const luz = mesh(new THREE.PlaneGeometry(0.26, 0.42).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: COR(cor).multiplyScalar(3.2) }), { p: [0, 5.19, 1.15], sombra: false });
  g.add(haste, braco, lum, luz);
  contorno(haste);
  g.userData.luz = V(0, 5.0, 1.15);
  return g;
}

function orelhao() {
  const g = new THREE.Group();
  const laranja = matToon('#f2762e', { rim: 0.4 });
  const conc = matToon(P.cimento, { rim: 0.2 });
  const ped = mesh(capsula(0.05, 0.05, 1.5, 8), conc);
  const casca = mesh(new THREE.SphereGeometry(0.55, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), laranja, { p: [0, 2.2, 0.1], s: [1, 1.15, 0.85] });
  casca.material.side = THREE.DoubleSide;
  const fone = mesh(caixa(0.25, 0.4, 0.12, 0.03), matToon(P.cimento, { rim: 0.3 }), { p: [0, 1.6, 0.05] });
  const azul = mesh(caixa(0.18, 0.08, 0.13, 0.02), matToon(P.azul, { rim: 0.3 }), { p: [0, 1.85, 0.05] });
  g.add(ped, casca, fone, azul);
  contorno(casca); contorno(fone);
  return g;
}

function lixeira() {
  const g = new THREE.Group();
  const corpo = mesh(capsula(0.2, 0.24, 0.55, 14), matToon('#f2762e', { rim: 0.4 }), { p: [0, 0.55, 0] });
  const haste = mesh(capsula(0.035, 0.035, 0.8, 6), matToon(P.cimento, { rim: 0.2 }));
  const boca = mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.04, 16), matToon(P.noite), { p: [0, 1.14, 0] });
  g.add(corpo, haste, boca);
  contorno(corpo);
  return g;
}

function banca() {
  const g = new THREE.Group();
  const verde = matToon('#2e6b3a', { rim: 0.35 });
  const corpo = mesh(caixa(2.6, 2.2, 1.6, 0.06), verde, { p: [0, 1.1, 0] });
  const teto = mesh(caixa(3.0, 0.14, 2.0, 0.04), matToon(P.musgo, { rim: 0.3 }), { p: [0, 2.28, 0] });
  // revistas penduradas
  const cores = [P.amarelo, P.vermelho, P.ceu, P.neon_rosa, P.branco, P.laranja];
  for (let i = 0; i < 12; i++) {
    const r = mesh(new THREE.PlaneGeometry(0.22, 0.3), matToon(cores[i % cores.length], { rim: 0.1 }), { p: [-1.1 + (i % 6) * 0.44, 1.75 - Math.floor(i / 6) * 0.42, 0.81], sombra: false });
    g.add(r);
  }
  const placa = mesh(new THREE.PlaneGeometry(2.2, 0.32), new THREE.MeshBasicMaterial({ map: TX.textoTex('BANCA DO CENTRO', '#f6c443', '#0d0b14', 512, 72, 'bold 44px sans-serif') }), { p: [0, 2.05, 0.82], sombra: false });
  g.add(corpo, teto, placa);
  contorno(corpo);
  return g;
}

function sacosLixo(n = 4) {
  const g = new THREE.Group();
  const m = matToon('#1b1726', { rim: 0.35, rimCor: '#8fa0ff' });
  for (let i = 0; i < n; i++) {
    const s = mesh(new THREE.SphereGeometry(0.3, 12, 8), m, { p: [(Math.random() - 0.5) * 0.9, 0.24, (Math.random() - 0.5) * 0.5], s: [1, 0.8 + Math.random() * 0.3, 0.9] });
    g.add(s);
  }
  return g;
}

function cone() {
  const g = new THREE.Group();
  const c = mesh(new THREE.ConeGeometry(0.2, 0.6, 14), matToon(P.laranja, { rim: 0.4 }), { p: [0, 0.32, 0] });
  const b = mesh(caixa(0.42, 0.04, 0.42, 0.01), matToon(P.laranja), { p: [0, 0.02, 0] });
  const f = mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.1, 14), matToon(P.branco), { p: [0, 0.32, 0] });
  g.add(c, b, f);
  return g;
}

/** Grade de contenção da polícia (sobe quando a arena fecha). */
function gradePolicia(larg) {
  const g = new THREE.Group();
  const mt = matToon('#c9c6d2', { rim: 0.6 });
  const n = Math.max(1, Math.round(larg / 2.1));
  for (let i = 0; i < n; i++) {
    const x = -larg / 2 + (i + 0.5) * (larg / n);
    const f = new THREE.Group();
    f.position.x = x;
    const topo = mesh(capsula(0.025, 0.025, 1.9, 6), mt, { p: [-0.95, 1.05, 0], r: [0, 0, -Math.PI / 2] });
    const base = mesh(capsula(0.025, 0.025, 1.9, 6), mt, { p: [-0.95, 0.2, 0], r: [0, 0, -Math.PI / 2] });
    f.add(topo, base);
    for (let k = 0; k <= 10; k++) f.add(mesh(capsula(0.012, 0.012, 0.85, 5), mt, { p: [-0.95 + k * 0.19, 0.2, 0] }));
    for (const sx of [-0.85, 0.85]) f.add(mesh(caixa(0.08, 0.05, 0.5, 0.01), mt, { p: [sx, 0.02, 0] }));
    const placa = mesh(new THREE.PlaneGeometry(0.7, 0.18), new THREE.MeshBasicMaterial({ map: TX.textoTex('POLÍCIA', '#f4f1ea', '#22306b', 256, 64, 'bold 40px sans-serif'), side: THREE.DoubleSide }), { p: [0, 0.75, 0.01], sombra: false });
    f.add(placa);
    g.add(f);
  }
  return g;
}

// ─── Estúdio do Denão ─────────────────────────────────────

function estudio() {
  const grupo = new THREE.Group();
  M.scene.background = COR('#0e0a16');
  M.scene.fog.color.set('#160f22'); M.scene.fog.density = 0.02;
  M.hemi.color.set('#8a76c8'); M.hemi.groundColor.set('#3a2420'); M.hemi.intensity = 1.25;
  M.sol.color.set('#9fb0ff'); M.sol.intensity = 0.55;

  const X0 = -5.6, X1 = 5.6, Z0 = -3.9, Z1 = 3.9, H = 3.3;
  const piso = mesh(new THREE.PlaneGeometry(X1 - X0, Z1 - Z0).rotateX(-Math.PI / 2), std({ map: TX.carpete(), roughness: 0.95 }), { sombra: false });
  piso.material.map.repeat.set(4, 3);
  grupo.add(piso);
  // tapete
  grupo.add(mesh(new THREE.CircleGeometry(1.7, 32).rotateX(-Math.PI / 2), std({ color: '#2b2440', roughness: 1 }), { p: [0, 0.01, 0.4], sombra: false }));
  // paredes com espuma
  const esp = TX.espuma();
  const mEsp = std({ map: esp, roughness: 1 });
  esp.repeat.set(10, 3);
  const fundo = mesh(new THREE.PlaneGeometry(X1 - X0, H), mEsp, { p: [0, H / 2, Z0], sombra: false });
  grupo.add(fundo);
  const espL = TX.espuma(); espL.repeat.set(7, 3);
  const lado = std({ map: espL, roughness: 1 });
  grupo.add(mesh(new THREE.PlaneGeometry(Z1 - Z0, H), lado, { p: [X0, H / 2, 0], r: [0, Math.PI / 2, 0], sombra: false }));
  grupo.add(mesh(new THREE.PlaneGeometry(Z1 - Z0, H), lado, { p: [X1, H / 2, 0], r: [0, -Math.PI / 2, 0], sombra: false }));
  // rodapé da frente (sem parede: a câmera fica deste lado)
  grupo.add(mesh(caixa(X1 - X0, 0.25, 0.2, 0.03), matToon('#2b2440'), { p: [0, 0.12, Z1] }));
  // janela com a cidade às 4h
  const jc = document.createElement('canvas'); jc.width = 256; jc.height = 160; const jg = jc.getContext('2d');
  const gr = jg.createLinearGradient(0, 0, 0, 160); gr.addColorStop(0, '#1a1448'); gr.addColorStop(1, '#4a2a5c'); jg.fillStyle = gr; jg.fillRect(0, 0, 256, 160);
  for (let i = 0; i < 18; i++) { const w = 12 + Math.random() * 20, h = 40 + Math.random() * 90, x = i * 15; jg.fillStyle = '#120c24'; jg.fillRect(x, 160 - h, w, h); for (let k = 0; k < 8; k++) if (Math.random() < 0.3) { jg.fillStyle = '#f6c443'; jg.fillRect(x + 2 + Math.random() * (w - 5), 160 - h + 4 + Math.random() * (h - 8), 3, 3); } }
  for (let y = 0; y < 160; y += 14) { jg.fillStyle = 'rgba(10,8,14,.5)'; jg.fillRect(0, y, 256, 5); }
  const jt = new THREE.CanvasTexture(jc); jt.colorSpace = THREE.SRGBColorSpace;
  grupo.add(mesh(new THREE.PlaneGeometry(1.9, 1.15), new THREE.MeshBasicMaterial({ map: jt, color: COR('#ffffff').multiplyScalar(1.2) }), { p: [1.2, 2.05, Z0 + 0.02], sombra: false }));
  grupo.add(contorno(mesh(caixa(2.05, 1.3, 0.08, 0.02), matToon(P.noite), { p: [1.2, 2.05, Z0 + 0.0], s: [1, 1, 0.5] })));
  // relógio marcando 4h
  grupo.add(mesh(new THREE.CircleGeometry(0.28, 32), new THREE.MeshBasicMaterial({ map: TX.relogio('4:00') }), { p: [-1.0, 2.45, Z0 + 0.03], sombra: false }));
  // cartazes
  const cart = [['ESCOMBRO HC', 'SÁB • IPIRANGA', P.amarelo], ['DIY OU MORRA', '2016', P.neon_rosa], ['GRITO HC', 'SEX • 22H', P.ceu], ['SEM LUCRO', 'SÓ SOM', P.branco]];
  cart.forEach(([t, s, c], i) => grupo.add(mesh(new THREE.PlaneGeometry(0.62, 0.86), new THREE.MeshLambertMaterial({ map: TX.cartaz(t, s, c, i + 2) }), { p: [-4.6 + i * 0.75 + (i > 1 ? 4.8 : 0), 1.75 + (i % 2) * 0.12, Z0 + 0.03], r: [0, 0, (i % 2 ? 0.05 : -0.04)], sombra: false })));

  const obst = [];
  // bateria no canto esquerdo
  const bat = new THREE.Group();
  const casco = matToon('#8a1f36', { rim: 0.6 });
  const pele = matToon(P.papel, { rim: 0.2 });
  const metal = matToon('#d9c070', { rim: 0.9, emis: '#2a2008' });
  const bumbo = mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.5, 24), casco, { p: [0, 0.44, 0], r: [Math.PI / 2, 0, 0] });
  const bumboFace = mesh(new THREE.CircleGeometry(0.4, 24), new THREE.MeshLambertMaterial({ map: TX.textoTex('ESCOMBRO', '#d6353f', '#f4f1ea', 256, 256, 'bold 44px sans-serif') }), { p: [0, 0.44, 0.26], sombra: false });
  bat.add(contorno(bumbo), bumboFace);
  const tambor = (x, y, z, r, h) => { const t = mesh(new THREE.CylinderGeometry(r, r, h, 20), casco, { p: [x, y, z] }); const p = mesh(new THREE.CylinderGeometry(r * 0.98, r * 0.98, 0.01, 20), pele, { p: [x, y + h / 2 + 0.005, z] }); bat.add(contorno(t), p); };
  tambor(0.55, 0.62, 0.35, 0.18, 0.16); tambor(0.2, 0.98, 0.1, 0.15, 0.14); tambor(-0.2, 0.98, 0.1, 0.15, 0.14); tambor(-0.6, 0.55, 0.3, 0.22, 0.4);
  const prato = (x, y, z, r) => { bat.add(mesh(new THREE.CylinderGeometry(0.012, 0.012, y, 6), matToon(P.cimento), { p: [x, y / 2, z] })); bat.add(contorno(mesh(new THREE.CylinderGeometry(r, r * 0.9, 0.02, 24), metal, { p: [x, y, z], r: [0.15, 0, 0.1] }))); };
  prato(0.8, 0.95, 0.55, 0.18); prato(-0.75, 1.45, -0.2, 0.26); prato(0.7, 1.5, -0.25, 0.28);
  bat.add(contorno(mesh(new THREE.CylinderGeometry(0.2, 0.18, 0.08, 16), matToon(P.noite), { p: [0, 0.55, 0.8] })));
  bat.position.set(-3.7, 0, -2.6); bat.rotation.y = 0.35;
  grupo.add(bat);
  obst.push({ x: -3.7, z: -2.5, r: 1.05 });
  // caixa de baixo + cabeçote
  const amp = new THREE.Group();
  const grelha = TX.grelha();
  const cx = mesh(caixa(0.8, 1.2, 0.5, 0.03), matToon(P.noite, { rim: 0.4 }), { p: [0, 0.6, 0] });
  const tela = mesh(new THREE.PlaneGeometry(0.7, 1.08), std({ map: grelha, roughness: 0.8 }), { p: [0, 0.6, 0.252], sombra: false });
  const cab = mesh(caixa(0.8, 0.28, 0.42, 0.03), matToon(P.asfalto, { rim: 0.5 }), { p: [0, 1.34, 0] });
  const painel = mesh(new THREE.PlaneGeometry(0.7, 0.12), new THREE.MeshBasicMaterial({ map: TX.textoTex('● ● ● ● ● BASS', '#f6c443', '#1b1726', 256, 48, 'bold 26px monospace') }), { p: [0, 1.34, 0.212], sombra: false });
  amp.add(contorno(cx), tela, contorno(cab), painel);
  amp.position.set(4.3, 0, -3.25);
  grupo.add(amp);
  obst.push({ x: 4.3, z: -3.2, r: 0.55 });
  // baixo encostado
  const bx = instrumento('baixo'); bx.position.set(3.4, 0.15, -3.55); bx.rotation.set(-0.2, 0.2, 1.35); grupo.add(bx);
  const gt = instrumento('guitarra'); gt.position.set(-1.9, 0.15, -3.6); gt.rotation.set(-0.2, -0.1, 1.4); grupo.add(gt);
  // pedestal de microfone
  const ped = new THREE.Group();
  ped.add(mesh(capsula(0.015, 0.015, 1.55, 6), matToon(P.cimento)));
  for (let i = 0; i < 3; i++) ped.add(mesh(capsula(0.012, 0.012, 0.35, 6), matToon(P.cimento), { r: [0, (i * 2 * Math.PI) / 3, 1.2] }));
  const mic = microfone(); mic.position.set(0, 1.58, 0.05); mic.rotation.x = 0.9; ped.add(mic);
  ped.position.set(0.3, 0, -2.5);
  grupo.add(ped);
  // sofá
  const sofa = new THREE.Group();
  const vin = matToon('#6a1a2a', { rim: 0.5 });
  sofa.add(contorno(mesh(caixa(1.8, 0.45, 0.8, 0.12), vin, { p: [0, 0.3, 0] })), contorno(mesh(caixa(1.8, 0.6, 0.22, 0.1), vin, { p: [0, 0.65, -0.32] })), contorno(mesh(caixa(0.22, 0.55, 0.8, 0.1), vin, { p: [-0.9, 0.45, 0] })), contorno(mesh(caixa(0.22, 0.55, 0.8, 0.1), vin, { p: [0.9, 0.45, 0] })));
  for (let i = 0; i < 4; i++) sofa.add(mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.12, 10), matToon(i % 2 ? P.vermelho : P.amarelo, { rim: 0.6 }), { p: [-0.5 + i * 0.35, 0.06, 0.6 + (i % 2) * 0.1], r: [i === 2 ? Math.PI / 2 : 0, 0, 0] }));
  sofa.position.set(-4.4, 0, 1.6); sofa.rotation.y = Math.PI / 2;
  grupo.add(sofa);
  obst.push({ x: -4.5, z: 1.6, r: 0.75 }, { x: -4.5, z: 0.9, r: 0.55 }, { x: -4.5, z: 2.3, r: 0.55 });
  // cabos no chão
  for (let i = 0; i < 4; i++) {
    const pts = []; const a = V(-3 + i * 2.2, 0.02, -3.2);
    for (let k = 0; k < 6; k++) pts.push(V(a.x + Math.sin(k * 1.3 + i) * 0.8, 0.02, a.z + k * 0.6));
    grupo.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.018, 5), matToon(P.preto, { rim: 0.5 }), { sombra: false }));
  }
  // lâmpadas penduradas (luz quente) + uma luz roxa de LED
  const lamp = [[-2.2, 0.2], [2.4, -0.6], [0, 2.4]];
  for (const [x, z] of lamp) {
    grupo.add(mesh(capsula(0.008, 0.008, 0.8, 4), matToon(P.preto), { p: [x, 2.6, z] }));
    grupo.add(mesh(new THREE.SphereGeometry(0.09, 12, 8), new THREE.MeshBasicMaterial({ color: COR('#ffd9a0').multiplyScalar(3) }), { p: [x, 2.55, z], sombra: false }));
    registrarLuz({ p: V(x, 2.4, z), cor: COR('#ffb070'), i: 9, r: 7.5, prio: 50 });
  }
  registrarLuz({ p: V(-4.8, 2.6, -3.0), cor: COR(P.neon_roxo), i: 7, r: 7, prio: 40 });
  registrarLuz({ p: V(4.6, 2.4, -2.8), cor: COR(P.neon_rosa), i: 5, r: 6, prio: 40 });
  // fita LED no rodapé do fundo
  grupo.add(mesh(new THREE.PlaneGeometry(X1 - X0, 0.04), new THREE.MeshBasicMaterial({ color: COR(P.neon_roxo).multiplyScalar(2.2) }), { p: [0, 3.1, Z0 + 0.03], sombra: false }));

  // amplificador que quebra (tem café dentro)
  const comboAmp = new THREE.Group();
  comboAmp.add(contorno(mesh(caixa(0.7, 0.62, 0.36, 0.03), matToon('#3a2a20', { rim: 0.5 }), { p: [0, 0.31, 0] })));
  comboAmp.add(mesh(new THREE.PlaneGeometry(0.6, 0.4), std({ map: TX.grelha(), roughness: 0.9 }), { p: [0, 0.27, 0.182], sombra: false }));
  comboAmp.add(mesh(new THREE.PlaneGeometry(0.6, 0.08), new THREE.MeshBasicMaterial({ map: TX.textoTex('ESCOMBRO', '#e8c27a', '#1b1726', 256, 40, 'bold 26px sans-serif') }), { p: [0, 0.54, 0.182], sombra: false }));
  comboAmp.position.set(3.6, 0, 1.6); comboAmp.rotation.y = -0.4;
  grupo.add(comboAmp);

  const andavel = [{ x0: X0 + 0.35, x1: X1 - 0.35, z0: Z0 + 0.4, z1: Z1 - 0.35 }];
  return {
    grupo, andavel, obst,
    inicio: { x: -1.5, z: 1.2 },
    arenas: [{ x0: X0, x1: X1, z0: Z0, z1: Z1 }],
    quebraveis: [{ x: 3.6, z: 1.6, r: 0.45, tipo: 'amp', item: 'cafe', obj: comboAmp, vida: 14 }],
    camLimite: { x0: -1.5, x1: 1.5, z0: -1.2, z1: 1.6 },
    passo() {},
  };
}

// ─── Centro de SP na garoa ────────────────────────────────

function centro() {
  const grupo = new THREE.Group();
  M.scene.background = COR('#120c22');
  M.scene.fog.color.set('#1c1432'); M.scene.fog.density = 0.026;
  M.hemi.color.set('#7a6cc8'); M.hemi.groundColor.set('#2a1d2c'); M.hemi.intensity = 1.1;
  M.sol.color.set('#a9b8ff'); M.sol.intensity = 1.15;

  const XI = -10, XF = 104;
  const ZN = -5.2; // fachadas do lado norte
  // Rua (asfalto molhado)
  const asf = TX.asfalto(!LIGADO);
  asf.map.repeat.set((XF - XI) / 6, 2); asf.rough.repeat.set((XF - XI) / 6, 2);
  const rua = mesh(new THREE.PlaneGeometry(XF - XI, 7.2).rotateX(-Math.PI / 2), molhada(std({ map: asf.map, roughnessMap: asf.rough, roughness: 1, metalness: 0.0, color: '#ffffff' })), { p: [(XI + XF) / 2, 0, 0.4], sombra: false });
  rua.receiveShadow = true;
  grupo.add(rua);
  // faixa central amarela e faixa de pedestre
  const faixa = tintaGasta('#c99a1c', 0.6);
  for (let x = XI; x < 64; x += 4) grupo.add(mesh(new THREE.PlaneGeometry(2.2, 0.12).rotateX(-Math.PI / 2), faixa, { p: [x, 0.012, 0.4], sombra: false }));
  const tintaPed = tintaGasta('#d9d4c7', 0.55);
  for (const fx of [16, 52]) for (let k = 0; k < 7; k++) grupo.add(mesh(new THREE.PlaneGeometry(0.45, 3.0).rotateX(-Math.PI / 2), tintaPed, { p: [fx - 1.6 + k * 0.55, 0.013, 0.4], sombra: false }));
  // Calçadas de pedra portuguesa
  const pp = TX.pedraPortuguesa();
  pp.repeat.set((XF - XI) / 4, 0.6);
  const mPP = std({ map: pp, roughness: 0.55, color: '#a8a2b4' });
  grupo.add(mesh(new THREE.PlaneGeometry(XF - XI, 2.5).rotateX(-Math.PI / 2), mPP, { p: [(XI + XF) / 2, 0.014, -4.05], sombra: false }));
  const pp2 = TX.pedraPortuguesa(); pp2.repeat.set((XF - XI) / 4, 0.4);
  grupo.add(mesh(new THREE.PlaneGeometry(68 - XI, 1.6).rotateX(-Math.PI / 2), std({ map: pp2, roughness: 0.55, color: '#a8a2b4' }), { p: [(XI + 68) / 2, 0.014, 4.8], sombra: false }));
  // guias
  const guia = matToon(P.cimento, { rim: 0.2 });
  grupo.add(mesh(caixa(XF - XI, 0.07, 0.18, 0.02), guia, { p: [(XI + XF) / 2, 0.02, -2.8] }));
  grupo.add(mesh(caixa(68 - XI, 0.07, 0.18, 0.02), guia, { p: [(XI + 68) / 2, 0.02, 4.0] }));
  // encontro da fachada com a calçada, e da guia com a rua
  grupo.add(peDaParede(-12, 66, ZN, 1.1, 0.7), peDaParede(XI, XF, -2.71, 0.45, 0.6, 0.016));
  // Largo do Paissandu: praça larga no fim
  const pp3 = TX.pedraPortuguesa(); pp3.repeat.set(6, 5);
  grupo.add(mesh(new THREE.PlaneGeometry(34, 22).rotateX(-Math.PI / 2), std({ map: pp3, roughness: 0.5, color: '#8e889c' }), { p: [83, 0.012, -6.6], sombra: false }));
  grupo.add(mesh(new THREE.PlaneGeometry(36, 10).rotateX(-Math.PI / 2), molhada(std({ map: asf.map, roughnessMap: asf.rough, roughness: 1 })), { p: [83, 0.004, 6.2], sombra: false }));

  // Fachadas do lado norte
  const obst = [];
  const oclusores = [];
  const predios = [
    // [x0, largura, altura, opções]
    [-12, 10, 16, { cor: '#4e4a5c', s: 2, porta: 'aco' }],
    [-2, 16, 22, { galeria: true }],
    [14, 7, 14, { cor: '#6a5250', s: 3, porta: 'vitrine', letreiro: 'BAR DO ZÉ', corLetreiro: '#ffb36b' }],
    [21, 9, 26, { cor: '#585868', s: 4, porta: 'aco' }],
    [30, 6, 12, { cor: '#6a6a54', s: 5, porta: 'vitrine', letreiro: 'DISCOS • VINIL', corLetreiro: '#3df0e6' }],
    [36, 10, 20, { cor: '#4a4a5e', s: 6, porta: 'aco' }],
    [46, 7, 15, { cor: '#5e4c5c', s: 7, porta: 'vitrine', letreiro: 'PASTEL & CALDO', corLetreiro: '#f6c443' }],
    [53, 13, 30, { cor: '#555064', s: 8, porta: 'aco', tipo: 1 }],
  ];
  for (const [x0, w, h, o] of predios) {
    if (o.galeria) { grupo.add(galeriaDoRock(x0, w, h, ZN)); continue; }
    const f = TX.fachada({ ...o, andares: Math.round(h / 3) });
    f.map.repeat.set(1, 1); f.emis.repeat.set(1, 1);
    const mt = std({ map: f.map, emissiveMap: f.emis, emissive: '#ffffff', emissiveIntensity: 1.3, roughness: 0.85 });
    const b = mesh(new THREE.BoxGeometry(w, h, 8), [std({ color: '#2a2636' }), std({ color: '#2a2636' }), std({ color: '#1d1a26' }), std({ color: '#1d1a26' }), mt, std({ color: '#2a2636' })], { p: [x0 + w / 2, h / 2, ZN - 4] });
    grupo.add(b);
    if (o.letreiro) {
      const cor = o.corLetreiro;
      registrarLuz({ p: V(x0 + w / 2, 3.2, ZN + 1.2), cor: COR(cor), i: 5, r: 7 });
      grupo.add(reflexo(x0 + w / 2, ZN + 1.5, cor, w * 0.5, 4.2, 0.4));
    }
  }
  // marquises e toldos
  for (const x of [17.5, 33, 49.5]) grupo.add(contorno(mesh(caixa(5, 0.12, 1.4, 0.02), matToon(['#8a1f36', '#22306b', '#2e6b3a'][Math.floor(x) % 3], { rim: 0.4 }), { p: [x, 3.1, ZN + 0.6], r: [0.12, 0, 0] })));

  // Igreja do Rosário (Largo do Paissandu)
  grupo.add(igreja(83, -17.6));
  // prédios do largo
  for (const [x, w, h, s] of [[66, 6, 24, 11], [98, 10, 28, 12], [70.5, 4, 18, 13]]) {
    const f = TX.fachada({ cor: '#504a5e', s, andares: Math.round(h / 3), porta: 'aco' });
    grupo.add(mesh(new THREE.BoxGeometry(w, h, 8), [std({ color: '#2a2636' }), std({ color: '#2a2636' }), std({ color: '#1d1a26' }), std({ color: '#1d1a26' }), std({ map: f.map, emissiveMap: f.emis, emissive: '#fff', emissiveIntensity: 1.3, roughness: 0.85 }), std({ color: '#2a2636' })], { p: [x + w / 2, h / 2, -15] }));
  }

  // Postes com luz de sódio, fiação embolada
  const postes = [];
  for (let x = -6; x < 66; x += 9) {
    const pN = poste(); pN.position.set(x, 0, -3.4); pN.rotation.y = 0; grupo.add(pN); postes.push(V(x, 6.2, -3.4)); oclusor(oclusores, pN, 0.6);
    registrarLuz({ p: V(x, 4.6, -2.3), cor: COR('#ffab5c'), i: 11, r: 9 });
    grupo.add(reflexo(x, -2.3, '#ffab5c', 0.9, 3.6, 0.5));
    obst.push({ x, z: -3.4, r: 0.18 });
  }
  // do lado da câmera só balizadores baixos (poste alto taparia a briga); a luz fica, sem o poste
  for (let x = -1.5; x < 66; x += 18) {
    registrarLuz({ p: V(x, 4.6, 3.3), cor: COR('#ffab5c'), i: 8, r: 8 });
    postes.push(V(x, 6.2, 6.5));
  }
  for (let x = 2; x < 66; x += 4.5) {
    const b = mesh(capsula(0.07, 0.06, 0.6, 8), matToon('#c99a1c', { rim: 0.4 }), { p: [x, 0.05, 4.55] });
    grupo.add(b); obst.push({ x, z: 4.55, r: 0.12 });
  }
  // fiação: catenárias entre postes, emaranhadas
  const fio = matToon(P.preto, { rim: 0.6 });
  const fios = new THREE.Group();
  const norte = postes.filter((p) => p.z < 0).sort((a, b) => a.x - b.x);
  for (let i = 0; i < norte.length - 1; i++) for (let k = 0; k < 4; k++) {
    const a = norte[i].clone().add(V(0, -k * 0.25, 0)), b = norte[i + 1].clone().add(V(0, -k * 0.22, 0));
    const meio = a.clone().lerp(b, 0.5).add(V(0, -0.6 - k * 0.18, 0.1 * k));
    fios.add(mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, meio, b), 16, 0.012, 4), fio, { sombra: false }));
  }
  // fios atravessando a rua
  for (let i = 0; i < norte.length; i += 2) {
    const a = norte[i], b = V(a.x + 4, 6.0, 4.4);
    fios.add(mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, a.clone().lerp(b, 0.5).add(V(0, -0.8, 0)), b), 16, 0.012, 4), fio, { sombra: false }));
  }
  // transformadores
  for (let i = 1; i < norte.length; i += 3) grupo.add(contorno(mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.7, 12), matToon(P.cimento, { rim: 0.4 }), { p: [norte[i].x + 0.3, 5.7, norte[i].z] })));
  grupo.add(fios);

  // Mobiliário: orelhão, lixeiras, banca, sacos de lixo, cones
  const quebraveis = [];
  const qb = (obj, x, z, r, tipo, item, vida = 16) => { obj.position.set(x, 0, z); grupo.add(obj); quebraveis.push({ x, z, r, tipo, item, obj, vida }); };
  qb(orelhao(), 6.5, -3.6, 0.45, 'orelhao', 'cafe');
  oclusor(oclusores, quebraveis[0].obj, 0.75);
  qb(lixeira(), 25, -3.7, 0.3, 'lixeira', 'caramelo', 10);
  qb(banca(), 42, -4.0, 1.3, 'banca', 'pastel', 22);
  qb(lixeira(), 60, 4.6, 0.3, 'lixeira', 'caldo', 10);
  for (const [x, z] of [[1, -4.4], [28, -4.5], [47.5, -4.5], [63, -4.4], [12, 4.7], [35, 4.7]]) { const s = sacosLixo(3 + (x % 3)); s.position.set(x, 0.1, z); grupo.add(s); obst.push({ x, z, r: 0.45 }); }
  for (const [x, z] of [[20, 2.5], [21, 3.1], [38, -2.3]]) { const c = cone(); c.position.set(x, 0, z); grupo.add(c); }

  // Largo: árvores grandes (ficus), banca de flores, pombos
  const arvores = [];
  for (const [x, z, s] of [[73, -9, 1.2], [92, -10.5, 1.35], [77, -15, 1], [89, -15.5, 1.1]]) {
    const a = arvore(s); a.position.set(x, 0, z); grupo.add(a); obst.push({ x, z, r: 0.5 * s }); arvores.push(a); oclusor(oclusores, a, 2.3 * s);
  }
  // canteiro com a estátua da Mãe Preta (silhueta de bronze em pedestal)
  const est = new THREE.Group();
  est.add(contorno(mesh(caixa(1.2, 1.1, 1.2, 0.05), matToon(P.neblina, { rim: 0.3 }), { p: [0, 0.55, 0] })));
  const bronze = matToon('#5a4a2a', { rim: 1.0, rimCor: '#ffd9a0' });
  est.add(contorno(mesh(capsula(0.28, 0.18, 1.0, 12), bronze, { p: [0, 1.1, 0] })));
  est.add(contorno(mesh(new THREE.SphereGeometry(0.17, 14, 10), bronze, { p: [0, 2.3, 0.05] })));
  est.add(contorno(mesh(new THREE.SphereGeometry(0.2, 12, 8), bronze, { p: [0, 1.85, 0.22], s: [1, 0.7, 0.9] })));
  est.position.set(83, 0, -11.5);
  grupo.add(est);
  oclusor(oclusores, est, 0.9);
  obst.push({ x: 83, z: -11.5, r: 0.9 });
  registrarLuz({ p: V(83, 1.0, -9.6), cor: COR('#ffd9a0'), i: 4, r: 5 });
  // postes do largo
  for (const [x, z] of [[72, -2.5], [94, -2.5], [76, -12], [90, -12]]) {
    const p = poste('#ffd9a0'); p.position.set(x, 0, z); grupo.add(p); oclusor(oclusores, p, 0.6);
    registrarLuz({ p: V(x, 4.6, z + 1.1), cor: COR('#ffcf8a'), i: 6, r: 8 });
    obst.push({ x, z, r: 0.18 });
  }
  // ponto de ônibus
  const pto = new THREE.Group();
  pto.add(contorno(mesh(caixa(3.2, 0.08, 1.3, 0.02), matToon(P.cimento, { rim: 0.4 }), { p: [0, 2.5, 0] })));
  for (const x of [-1.5, 1.5]) pto.add(mesh(capsula(0.04, 0.04, 2.5, 6), matToon(P.concreto), { p: [x, 0, 0.5] }), mesh(capsula(0.04, 0.04, 2.5, 6), matToon(P.concreto), { p: [x, 0, -0.5] }));
  pto.add(mesh(new THREE.PlaneGeometry(3.0, 1.8), new THREE.MeshStandardMaterial({ color: '#8fb0d0', transparent: true, opacity: 0.25, roughness: 0.1 }), { p: [0, 1.4, -0.6], sombra: false }));
  pto.add(contorno(mesh(caixa(2.4, 0.08, 0.35, 0.02), matToon(P.cimento), { p: [0, 0.5, -0.4] })));
  pto.position.set(97, 0, -3.6);
  grupo.add(pto);
  oclusor(oclusores, pto, 1.9);
  obst.push({ x: 97, z: -3.9, r: 0.8 }, { x: 95.5, z: -3.9, r: 0.6 }, { x: 98.5, z: -3.9, r: 0.6 });

  // Pombos do largo (voam quando alguém chega perto)
  const pombos = [];
  const mPombo = matToon('#7d7a8a', { rim: 0.5 });
  for (let i = 0; i < 16; i++) {
    const p = new THREE.Group();
    const corpo = mesh(new THREE.SphereGeometry(0.09, 10, 8), mPombo, { s: [0.8, 0.8, 1.2], p: [0, 0.1, 0] });
    const cab = mesh(new THREE.SphereGeometry(0.05, 8, 6), matToon('#4a6a5a', { rim: 0.6 }), { p: [0, 0.19, 0.08] });
    const asa1 = mesh(caixa(0.18, 0.01, 0.1, 0.004), mPombo, { p: [-0.1, 0.12, 0] });
    const asa2 = mesh(caixa(0.18, 0.01, 0.1, 0.004), mPombo, { p: [0.1, 0.12, 0] });
    p.add(corpo, cab, asa1, asa2);
    const x = 75 + Math.random() * 16, z = -8 + Math.random() * 10;
    p.position.set(x, 0.1, z);
    p.rotation.y = Math.random() * 6;
    grupo.add(p);
    pombos.push({ p, asa1, asa2, x0: x, z0: z, voo: 0, vy: 0, vx: 0, vz: 0, t: Math.random() * 10 });
  }

  // Chuva e névoa baixa
  const chuva = garoa(M.q >= 2 ? 2200 : 1100);
  grupo.add(chuva.obj); espelho.ignorar(chuva.obj);
  const nevoas = [];
  for (let i = 0; i < 10; i++) {
    const n = mesh(new THREE.PlaneGeometry(14, 3), new THREE.MeshBasicMaterial({ color: '#4a3a6a', transparent: true, opacity: 0.08, depthWrite: false }), { p: [-4 + i * 11, 1.2, -4.8 + (i % 3) * 0.6], sombra: false });
    n.renderOrder = 5;
    grupo.add(n); nevoas.push(n); espelho.ignorar(n);
  }
  // respingos de chuva no chão
  const resp = [];
  const gResp = new THREE.RingGeometry(0.7, 1, 16).rotateX(-Math.PI / 2);
  for (let i = 0; i < 26; i++) {
    const m = new THREE.Mesh(gResp, new THREE.MeshBasicMaterial({ color: '#5a6490', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.renderOrder = 3; grupo.add(m); resp.push({ m, t: Math.random() });
  }

  // Áreas andáveis: rua + calçadas e o largo
  const andavel = [
    { x0: -4, x1: 68, z0: -4.6, z1: 4.6 },
    { x0: 66, x1: 100, z0: -14.5, z1: 5.5 },
  ];
  const arenas = [
    { x0: -3, x1: 13, z0: -4.6, z1: 4.6 },
    { x0: 16, x1: 31, z0: -4.6, z1: 4.6 },
    { x0: 34, x1: 49, z0: -4.6, z1: 4.6 },
    { x0: 51, x1: 65, z0: -4.6, z1: 4.6 },
    { x0: 70, x1: 97, z0: -13.5, z1: 5.2, chefe: true },
  ];
  // grades da polícia nas pontas de cada arena
  const grades = arenas.map((a) => {
    const lados = [];
    for (const x of [a.x0, a.x1]) {
      const g = gradePolicia(a.z1 - a.z0);
      g.rotation.y = Math.PI / 2;
      g.position.set(x, -1.3, (a.z0 + a.z1) / 2);
      g.visible = false;
      grupo.add(g); lados.push(g);
    }
    return { lados, alvo: 0, k: 0 };
  });

  return {
    grupo, andavel, obst, arenas, quebraveis, pombos, oclusores,
    inicio: { x: -1, z: 0.6 },
    grades,
    camLimite: { x0: -1, x1: 95, z0: -9, z1: 2 },
    passo(dt, t, foco, ocupantes) {
      chuva.u.uT.value = t; chuva.u.uC.value.set(foco.x, 0, foco.z - 2);
      passoOclusores(oclusores, ocupantes[0], dt);
      for (const n of nevoas) n.position.x += dt * 0.25;
      for (const r of resp) {
        r.t += dt * 1.6;
        if (r.t >= 1) { r.t = 0; r.m.position.set(foco.x + (Math.random() - 0.5) * 18, 0.03, foco.z + (Math.random() - 0.5) * 10); }
        r.m.scale.setScalar(0.03 + r.t * 0.13); r.m.material.opacity = (1 - r.t) * 0.28;
      }
      for (const g of grades) {
        g.k += (g.alvo - g.k) * Math.min(1, dt * 7);
        for (const l of g.lados) { l.visible = g.k > 0.01; l.position.y = -1.3 + g.k * 1.3; }
      }
      // pombos
      for (const pb of pombos) {
        pb.t += dt;
        if (pb.voo > 0) {
          pb.voo -= dt; pb.vy -= dt * 1.2;
          pb.p.position.x += pb.vx * dt; pb.p.position.y = Math.max(0.1, pb.p.position.y + pb.vy * dt); pb.p.position.z += pb.vz * dt;
          const b = Math.sin(pb.t * 40) * 0.9; pb.asa1.rotation.z = b; pb.asa2.rotation.z = -b;
          if (pb.voo <= 0) { pb.p.position.set(pb.x0 + (Math.random() - 0.5) * 3, 0.1, pb.z0 + (Math.random() - 0.5) * 3); }
        } else {
          pb.p.position.y = 0.1 + Math.max(0, Math.sin(pb.t * 9)) * 0.02;
          pb.p.rotation.x = Math.sin(pb.t * 5) * 0.2;
          for (const o of ocupantes) {
            const dx = pb.p.position.x - o.x, dz = pb.p.position.z - o.z;
            if (dx * dx + dz * dz < 6) { pb.voo = 2.2; pb.vy = 3 + Math.random(); const d = Math.hypot(dx, dz) || 1; pb.vx = (dx / d) * 3; pb.vz = (dz / d) * 3 - 1; pb.p.rotation.y = Math.atan2(pb.vx, pb.vz); break; }
          }
        }
      }
    },
  };
}

function galeriaDoRock(x0, w, h, zn) {
  // fachada curva com faixas horizontais (o prédio de curvas da Galeria)
  const g = new THREE.Group();
  const cx = x0 + w / 2;
  const nf = 7;
  const fh = (h - 4) / nf;
  const branco = matToon('#d9d4c7', { rim: 0.35 });
  const vidro = std({ color: '#1b1830', roughness: 0.25, metalness: 0.3, emissive: '#2a2050', emissiveIntensity: 0.6 });
  for (let i = 0; i < nf; i++) {
    const y = 4 + i * fh;
    const curva = new THREE.CylinderGeometry(w * 0.62, w * 0.62, fh * 0.42, 40, 1, false, -0.8, 1.6);
    const faixa = mesh(curva, branco, { p: [cx, y + fh * 0.21, zn - w * 0.62 + 2.2] });
    const jan = mesh(new THREE.CylinderGeometry(w * 0.6, w * 0.6, fh * 0.58, 40, 1, true, -0.8, 1.6), vidro, { p: [cx, y + fh * 0.21 + fh * 0.5, zn - w * 0.62 + 2.2], sombra: false });
    g.add(faixa, jan);
  }
  // térreo: entrada com luz e o letreiro
  const base = mesh(new THREE.BoxGeometry(w, 4, 6), std({ color: '#2a2534', roughness: 0.8 }), { p: [cx, 2, zn - 3] });
  g.add(base);
  const entrada = mesh(new THREE.PlaneGeometry(w * 0.5, 2.8), new THREE.MeshBasicMaterial({ map: interiorGaleria(), color: COR('#ffffff').multiplyScalar(1.25) }), { p: [cx, 1.4, zn + 0.01], sombra: false });
  g.add(entrada);
  const letreiro = mesh(new THREE.PlaneGeometry(w * 0.82, 1.1), new THREE.MeshBasicMaterial({ map: TX.textoTex('GALERIA DO ROCK', '#ff3b4e', null, 1024, 128, 'bold 96px sans-serif'), transparent: true, color: COR('#ffffff').multiplyScalar(2.2) }), { p: [cx, 3.5, zn + 0.6], sombra: false });
  g.add(letreiro);
  registrarLuz({ p: V(cx, 3.2, zn + 1.6), cor: COR('#ff3b4e'), i: 10, r: 9, prio: 10 });
  registrarLuz({ p: V(cx, 1.5, zn + 1.0), cor: COR('#ffc27a'), i: 7, r: 6 });
  g.add(reflexo(cx, zn + 1.0, '#ff3b4e', w * 0.6, 5.5, 0.5));
  g.add(reflexo(cx, zn + 0.6, '#ffc27a', w * 0.4, 3.0, 0.4));
  return g;
}

/** Corredor da Galeria visto da porta: lojas de disco, camiseta, tatuagem, gente. */
function interiorGaleria() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#3a2a40'); gr.addColorStop(1, '#1a1420'); g.fillStyle = gr; g.fillRect(0, 0, 512, 256);
  // ponto de fuga no meio: corredor
  g.fillStyle = '#e8b96a'; g.fillRect(200, 70, 112, 110);
  g.fillStyle = '#c98a4a'; g.beginPath(); g.moveTo(0, 256); g.lineTo(200, 180); g.lineTo(312, 180); g.lineTo(512, 256); g.fill();
  // vitrines dos dois lados
  const cores = ['#ff4fa3', '#3df0e6', '#f6c443', '#b6ff3d', '#ff8a3d', '#9b5cff'];
  for (let i = 0; i < 6; i++) {
    const t = i / 6, x0 = t * 200, x1 = (t + 1 / 6) * 200, y0 = 30 + t * 40, y1 = 236 - t * 56;
    g.fillStyle = i % 2 ? '#2a2030' : '#352840'; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y0 + 6); g.lineTo(x1, y1 - 6); g.lineTo(x0, y1); g.fill();
    g.fillStyle = cores[i]; g.fillRect(x0 + 4, y0 + 4, (x1 - x0) - 8, 8);
    g.fillStyle = cores[(i + 3) % 6]; g.fillRect(512 - x1 + 4, y0 + 4, (x1 - x0) - 8, 8);
    g.fillStyle = i % 2 ? '#352840' : '#2a2030'; g.beginPath(); g.moveTo(512 - x0, y0); g.lineTo(512 - x1, y0 + 6); g.lineTo(512 - x1, y1 - 6); g.lineTo(512 - x0, y1); g.fill();
    for (let k = 0; k < 4; k++) { g.fillStyle = ['#0d0b14', '#f4f1ea', '#d6353f'][k % 3]; g.fillRect(x0 + 6 + k * 6, y0 + 22, 4, 10); g.fillRect(512 - x1 + 6 + k * 6, y0 + 22, 4, 10); }
  }
  // gente no corredor (silhuetas)
  for (let i = 0; i < 9; i++) { const x = 160 + Math.random() * 190, y = 150 + Math.random() * 60, s = 0.6 + (y - 150) / 80; g.fillStyle = '#120c18'; g.beginPath(); g.arc(x, y - 34 * s, 6 * s, 0, 7); g.fill(); g.fillRect(x - 7 * s, y - 28 * s, 14 * s, 30 * s); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function igreja(x, z) {
  const g = new THREE.Group();
  const ocre = matToon('#d9a04a', { rim: 0.35 });
  const branco = matToon('#f4f1ea', { rim: 0.3 });
  const corpo = mesh(caixa(12, 9, 6, 0.1), ocre, { p: [0, 4.5, 0] });
  const front = mesh(new THREE.CylinderGeometry(0.01, 6.6, 3, 3, 1).rotateY(Math.PI / 6).rotateX(0), ocre, { p: [0, 10.5, 2.4], s: [1, 1, 0.12] });
  g.add(contorno(corpo), front);
  // cornijas brancas e pilastras
  g.add(mesh(caixa(12.4, 0.35, 6.4, 0.05), branco, { p: [0, 9.1, 0] }));
  for (const px of [-5.8, -2, 2, 5.8]) g.add(mesh(caixa(0.5, 9, 0.3, 0.05), branco, { p: [px, 4.5, 3.05] }));
  // porta e janelas
  const porta = mesh(new THREE.PlaneGeometry(2, 3.6), new THREE.MeshBasicMaterial({ color: COR('#ffcf8a').multiplyScalar(0.9) }), { p: [0, 1.8, 3.02], sombra: false });
  g.add(porta);
  for (const px of [-3.8, 3.8]) g.add(mesh(new THREE.PlaneGeometry(1.1, 1.9), new THREE.MeshBasicMaterial({ color: COR('#ffcf8a').multiplyScalar(0.7) }), { p: [px, 6, 3.02], sombra: false }));
  // torre com cúpula
  const torre = mesh(caixa(3, 6, 3, 0.05), ocre, { p: [4.5, 12, -1] });
  const cup = mesh(new THREE.SphereGeometry(1.6, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), branco, { p: [4.5, 15, -1] });
  const cruz = mesh(caixa(0.12, 1.2, 0.12, 0.02), branco, { p: [4.5, 17.2, -1] });
  const cruz2 = mesh(caixa(0.6, 0.12, 0.12, 0.02), branco, { p: [4.5, 17.4, -1] });
  g.add(contorno(torre), cup, cruz, cruz2);
  g.position.set(x, 0, z);
  registrarLuz({ p: V(x, 2, z + 5), cor: COR('#ffcf8a'), i: 7, r: 9, prio: 5 });
  return g;
}

function arvore(s = 1) {
  const g = new THREE.Group();
  const tronco = matToon('#4a3628', { rim: 0.3 });
  g.add(contorno(mesh(capsula(0.28 * s, 0.18 * s, 3.2 * s, 10), tronco)));
  for (let i = 0; i < 3; i++) g.add(mesh(capsula(0.12 * s, 0.06 * s, 1.6 * s, 8), tronco, { p: [0, 2.2 * s, 0], r: [0.7, (i * Math.PI * 2) / 3, 0] }));
  const folha = matToon('#2e5a3a', { rim: 0.45, rimCor: '#8fd6a4' });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    g.add(mesh(new THREE.IcosahedronGeometry(1.4 * s, 1), folha, { p: [Math.cos(a) * 1.4 * s, 4 * s + Math.sin(i * 2.1) * 0.5, Math.sin(a) * 1.4 * s], s: [1, 0.75, 1] }));
  }
  g.add(mesh(new THREE.IcosahedronGeometry(1.8 * s, 1), folha, { p: [0, 4.6 * s, 0], s: [1, 0.7, 1] }));
  return g;
}

// ─── Oclusores ────────────────────────────────────────────
// Skill de jogo 3D: o que fica entre a câmera e o jogador (poste, árvore,
// orelhão, ponto de ônibus) fica translúcido, para a briga nunca sumir atrás
// de nada. Mede a distância horizontal do objeto à linha câmera–jogador.
function oclusor(lista, obj, r) {
  const mats = [], contornos = [];
  obj.traverse((o) => {
    if (!o.isMesh) return;
    if (o.material?.uniforms?.uOut) { contornos.push(o); return; }
    for (const m of [].concat(o.material)) {
      if (mats.includes(m)) continue;
      m.userData.opac0 = m.opacity; m.userData.transp0 = m.transparent; m.userData.depth0 = m.depthWrite;
      mats.push(m);
    }
  });
  lista.push({ obj, r, mats, contornos, a: 1 });
}
const OPAC_TAPANDO = 0.32;
export function passoOclusores(lista, alvo, dt) {
  if (!lista.length || !alvo) return;
  const c = M.cam.position;
  const vx = alvo.x - c.x, vz = alvo.z - c.z, L2 = vx * vx + vz * vz || 1;
  for (const o of lista) {
    const ox = o.obj.position.x - c.x, oz = o.obj.position.z - c.z;
    const t = (ox * vx + oz * vz) / L2;
    let quer = 1;
    if (t > 0 && t < 1 && o.obj.visible) {
      const px = ox - vx * t, pz = oz - vz * t;
      if (px * px + pz * pz < o.r * o.r) quer = OPAC_TAPANDO;
    }
    const antes = o.a;
    o.a += (quer - o.a) * Math.min(1, dt * 9);
    if (Math.abs(o.a - 1) < 0.004) o.a = 1;
    if (o.a === antes) continue;
    const opaco = o.a === 1;
    for (const m of o.mats) {
      const transp = m.userData.transp0 || !opaco;
      if (m.transparent !== transp) { m.transparent = transp; m.needsUpdate = true; }
      m.depthWrite = opaco ? m.userData.depth0 : false;
      m.opacity = m.userData.opac0 * o.a;
    }
    for (const k of o.contornos) k.visible = o.a > 0.75;
  }
}

// ─── API ──────────────────────────────────────────────────

let atual = null;
export function montarCenario(tipo) {
  if (atual) { M.scene.remove(atual.grupo); atual.grupo.traverse((o) => { o.geometry?.dispose?.(); }); }
  limparLuzes();
  espelho.limpar();
  espelho.ligar(tipo !== 'ensaio' && M.q >= 2 && !M.semEspelho); // o estúdio é seco
  atual = tipo === 'ensaio' ? estudio() : centro();
  acabar(atual.grupo);
  M.scene.add(atual.grupo);
  atual.tipo = tipo;
  return atual;
}

/** Mantém (x, z) dentro das áreas andáveis e fora dos obstáculos; trava na arena se houver. */
export function limitar(cen, p, r, arena) {
  // dentro da área andável mais próxima
  let melhor = null, md = Infinity;
  for (const a of cen.andavel) {
    const x = Math.max(a.x0 + r, Math.min(a.x1 - r, p.x)), z = Math.max(a.z0 + r, Math.min(a.z1 - r, p.z));
    const d = (x - p.x) ** 2 + (z - p.z) ** 2;
    if (d < md) { md = d; melhor = [x, z]; }
  }
  p.x = melhor[0]; p.z = melhor[1];
  if (arena) { p.x = Math.max(arena.x0 + r, Math.min(arena.x1 - r, p.x)); p.z = Math.max(arena.z0 + r, Math.min(arena.z1 - r, p.z)); }
  for (const o of cen.obst) {
    const dx = p.x - o.x, dz = p.z - o.z, rr = o.r + r;
    const d2 = dx * dx + dz * dz;
    if (d2 < rr * rr) { const d = Math.sqrt(d2) || 1e-3; p.x = o.x + (dx / d) * rr; p.z = o.z + (dz / d) * rr; }
  }
  for (const q of cen.quebraveis) {
    if (q.quebrado) continue;
    const dx = p.x - q.x, dz = p.z - q.z, rr = q.r + r;
    const d2 = dx * dx + dz * dz;
    if (d2 < rr * rr) { const d = Math.sqrt(d2) || 1e-3; p.x = q.x + (dx / d) * rr; p.z = q.z + (dz / d) * rr; }
  }
}

export { papelao };
