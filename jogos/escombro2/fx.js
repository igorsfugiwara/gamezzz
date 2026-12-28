/**
 * Efeitos: partículas (aditivas e normais), riscos de faísca esticados na
 * direção do golpe, rastro de golpe em malha que segue o membro, anéis de
 * choque no chão, avisos no chão (círculo, leque, linha) e feixes.
 *
 * Regra da skill: pico de cor entre 2 e 3 por causa do bloom.
 */
import * as THREE from 'three';
import { M } from './motor.js';

const ESCALA_PONTO = () => M.renderer.getPixelRatio() * M.h * 0.5 / Math.tan((M.cam.fov * Math.PI) / 360);

// ─── Partículas ───────────────────────────────────────────

class Particulas {
  constructor(n, aditivo) {
    this.n = n; this.i = 0;
    this.pos = new Float32Array(n * 3); this.vel = new Float32Array(n * 3);
    this.cor = new Float32Array(n * 3); this.tam = new Float32Array(n); this.alfa = new Float32Array(n);
    this.vida = new Float32Array(n); this.max = new Float32Array(n); this.grav = new Float32Array(n); this.atr = new Float32Array(n); this.cresce = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('cor', new THREE.BufferAttribute(this.cor, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('tam', new THREE.BufferAttribute(this.tam, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alfa', new THREE.BufferAttribute(this.alfa, 1).setUsage(THREE.DynamicDrawUsage));
    this.u = { uEsc: { value: 400 } };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.u,
      vertexShader: /* glsl */`
        attribute vec3 cor; attribute float tam; attribute float alfa; uniform float uEsc;
        varying vec3 vC; varying float vA;
        void main(){ vC = cor; vA = alfa; vec4 mv = modelViewMatrix*vec4(position,1.); gl_Position = projectionMatrix*mv; gl_PointSize = tam * uEsc / -mv.z; }`,
      fragmentShader: aditivo ? /* glsl */`
        varying vec3 vC; varying float vA;
        void main(){ vec2 d = gl_PointCoord-.5; float r = length(d)*2.; float a = smoothstep(1.,0.,r); a = a*a; gl_FragColor = vec4(vC*a*vA, 1.); }`
        : /* glsl */`
        varying vec3 vC; varying float vA;
        void main(){ vec2 d = gl_PointCoord-.5; float r = length(d)*2.; float a = smoothstep(1.,.2,r) * vA * .6; if (a < .01) discard; gl_FragColor = vec4(vC, a); }`,
      transparent: true, depthWrite: false,
      blending: aditivo ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.obj = new THREE.Points(g, mat);
    this.obj.frustumCulled = false;
    this.obj.renderOrder = aditivo ? 6 : 4;
    this.g = g;
  }
  emitir(x, y, z, vx, vy, vz, cor, tam, vida, grav = 0, atr = 1.5, cresce = 0) {
    const i = this.i; this.i = (i + 1) % this.n;
    const j = i * 3;
    this.pos[j] = x; this.pos[j + 1] = y; this.pos[j + 2] = z;
    this.vel[j] = vx; this.vel[j + 1] = vy; this.vel[j + 2] = vz;
    this.cor[j] = cor.r; this.cor[j + 1] = cor.g; this.cor[j + 2] = cor.b;
    this.tam[i] = tam; this.vida[i] = vida; this.max[i] = vida; this.grav[i] = grav; this.atr[i] = atr; this.cresce[i] = cresce;
  }
  passo(dt) {
    const p = this.pos, v = this.vel;
    for (let i = 0; i < this.n; i++) {
      if (this.vida[i] <= 0) { this.alfa[i] = 0; continue; }
      this.vida[i] -= dt;
      const j = i * 3;
      const a = Math.exp(-this.atr[i] * dt);
      v[j] *= a; v[j + 1] = v[j + 1] * a - this.grav[i] * dt; v[j + 2] *= a;
      p[j] += v[j] * dt; p[j + 1] += v[j + 1] * dt; p[j + 2] += v[j + 2] * dt;
      if (p[j + 1] < 0.02 && this.grav[i] > 0) { p[j + 1] = 0.02; v[j + 1] *= -0.3; v[j] *= 0.6; v[j + 2] *= 0.6; }
      const f = this.vida[i] / this.max[i];
      this.alfa[i] = Math.min(1, f * 2.2);
      this.tam[i] += this.cresce[i] * dt;
    }
    this.u.uEsc.value = ESCALA_PONTO();
    for (const k of ['position', 'cor', 'tam', 'alfa']) this.g.attributes[k].needsUpdate = true;
  }
}

// ─── Riscos (faíscas esticadas na direção da velocidade) ───

class Riscos {
  constructor(n) {
    this.n = n; this.i = 0;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.p0 = new Float32Array(n * 3); this.vv = new Float32Array(n * 3); this.c = new Float32Array(n * 3); this.lw = new Float32Array(n * 3);
    this.vida = new Float32Array(n); this.max = new Float32Array(n); this.grav = new Float32Array(n);
    g.setAttribute('aP', new THREE.InstancedBufferAttribute(this.p0, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aV', new THREE.InstancedBufferAttribute(this.vv, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aC', new THREE.InstancedBufferAttribute(this.c, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aL', new THREE.InstancedBufferAttribute(this.lw, 3).setUsage(THREE.DynamicDrawUsage));
    g.instanceCount = n;
    const mat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */`
        attribute vec3 aP, aV, aC, aL; varying vec3 vC; varying vec2 vU; varying float vA;
        void main(){
          vec3 dir = length(aV) > 1e-4 ? normalize(aV) : vec3(1.,0.,0.);
          vec3 vd = normalize(cameraPosition - aP);
          vec3 lado = normalize(cross(dir, vd));
          float len = aL.x, w = aL.y;
          vec3 p = aP - dir * len * position.x + lado * w * position.y;
          vC = aC; vU = position.xy; vA = aL.z;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
        }`,
      fragmentShader: /* glsl */`
        varying vec3 vC; varying vec2 vU; varying float vA;
        void main(){ float a = max(0., 1. - vU.x) * max(0., 1. - abs(vU.y)); a = pow(a, 1.4) * vA; gl_FragColor = vec4(vC * a, 1.); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.obj = new THREE.Mesh(g, mat);
    this.obj.frustumCulled = false; this.obj.renderOrder = 7;
    this.g = g;
  }
  emitir(x, y, z, vx, vy, vz, cor, len, w, vida, grav = 4) {
    const i = this.i; this.i = (i + 1) % this.n; const j = i * 3;
    this.p0[j] = x; this.p0[j + 1] = y; this.p0[j + 2] = z;
    this.vv[j] = vx; this.vv[j + 1] = vy; this.vv[j + 2] = vz;
    this.c[j] = cor.r; this.c[j + 1] = cor.g; this.c[j + 2] = cor.b;
    this.lw[j] = len; this.lw[j + 1] = w; this.lw[j + 2] = 1;
    this.vida[i] = vida; this.max[i] = vida; this.grav[i] = grav;
  }
  passo(dt) {
    for (let i = 0; i < this.n; i++) {
      const j = i * 3;
      if (this.vida[i] <= 0) { this.lw[j + 2] = 0; continue; }
      this.vida[i] -= dt;
      const a = Math.exp(-5 * dt);
      this.vv[j] *= a; this.vv[j + 1] = this.vv[j + 1] * a - this.grav[i] * dt; this.vv[j + 2] *= a;
      this.p0[j] += this.vv[j] * dt; this.p0[j + 1] += this.vv[j + 1] * dt; this.p0[j + 2] += this.vv[j + 2] * dt;
      const f = Math.max(0, this.vida[i] / this.max[i]);
      this.lw[j + 2] = f;
      this.lw[j] *= Math.exp(-3 * dt);
    }
    for (const k of ['aP', 'aV', 'aC', 'aL']) this.g.attributes[k].needsUpdate = true;
  }
}

// ─── Rastro de golpe: fita que segue o membro ─────────────

const N_RASTRO = 18;
class Rastro {
  constructor() {
    this.pts = []; // [ponta, base, idade]
    const g = new THREE.BufferGeometry();
    this.posA = new Float32Array(N_RASTRO * 2 * 3);
    this.uvA = new Float32Array(N_RASTRO * 2 * 2);
    const idx = [];
    for (let i = 0; i < N_RASTRO - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(idx);
    g.setAttribute('position', new THREE.BufferAttribute(this.posA, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uvA, 2).setUsage(THREE.DynamicDrawUsage));
    this.u = { uCor: { value: new THREE.Color() }, uT: { value: 0 }, uA: { value: 0 } };
    this.mat = new THREE.ShaderMaterial({
      uniforms: this.u,
      vertexShader: /* glsl */`varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: /* glsl */`
        uniform vec3 uCor; uniform float uT, uA; varying vec2 vU;
        float h(float x){ return fract(sin(x*91.7)*43758.5); }
        void main(){
          float idade = vU.x;          // 0 = cabeça (agora) .. 1 = cauda
          float lado = vU.y;           // 1 = ponta do membro, 0 = lado de dentro
          float perfil = smoothstep(0., .9, lado) * (1. - smoothstep(.92, 1., lado) * .4);
          float fio = smoothstep(.75, 1., lado);
          float cauda = pow(clamp(1. - idade, 0., 1.), 1.6);
          float listra = .65 + .35 * sin(idade * 34. - uT * 30. + lado * 6.);
          float corroi = step(idade * .9 + h(floor(idade*24.)+floor(lado*5.))*.25, 1.05 - (1.-uA)*1.1);
          float a = perfil * cauda * listra * corroi * uA;
          vec3 c = mix(uCor, vec3(1.5,1.4,1.3), fio * .6);
          gl_FragColor = vec4(c * a * 1.6, 1.);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    this.obj = new THREE.Mesh(g, this.mat);
    this.obj.frustumCulled = false; this.obj.renderOrder = 8; this.obj.visible = false;
    this.g = g; this.alvo = null; this.vida = 0; this.seguindo = false;
  }
  iniciar(fn, cor, dur) { this.fn = fn; this.pts.length = 0; this.u.uCor.value.set(cor); this.vida = dur; this.dur = dur; this.seguindo = true; this.obj.visible = true; this.solto = 0.22; }
  soltar() { this.seguindo = false; }
  passo(dt, t) {
    if (!this.obj.visible) return;
    this.u.uT.value = t;
    if (this.seguindo) {
      const r = this.fn();
      if (r) { this.pts.unshift([r[0].clone(), r[1].clone()]); if (this.pts.length > N_RASTRO) this.pts.pop(); }
      this.vida -= dt;
      if (this.vida <= 0) this.seguindo = false;
      this.u.uA.value = 1;
    } else {
      this.solto -= dt;
      this.u.uA.value = Math.max(0, this.solto / 0.22);
      if (this.solto <= 0) { this.obj.visible = false; return; }
    }
    const n = this.pts.length;
    if (n < 2) { this.g.setDrawRange(0, 0); return; }
    for (let i = 0; i < N_RASTRO; i++) {
      const p = this.pts[Math.min(i, n - 1)];
      const a = i * 6;
      this.posA[a] = p[0].x; this.posA[a + 1] = p[0].y; this.posA[a + 2] = p[0].z;
      this.posA[a + 3] = p[1].x; this.posA[a + 4] = p[1].y; this.posA[a + 5] = p[1].z;
      const id = Math.min(1, i / Math.max(1, n - 1));
      this.uvA[i * 4] = id; this.uvA[i * 4 + 1] = 1; this.uvA[i * 4 + 2] = id; this.uvA[i * 4 + 3] = 0;
    }
    this.g.setDrawRange(0, (Math.min(n, N_RASTRO) - 1) * 6);
    this.g.attributes.position.needsUpdate = true; this.g.attributes.uv.needsUpdate = true;
    this.g.computeBoundingSphere();
  }
}

// ─── Decalques no chão: anel de choque e avisos ───────────

const GEO_CHAO = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);

const AVISO_F = /* glsl */`
  uniform vec3 uCor; uniform float uProg, uT, uA, uTipo, uAng, uRaio0; varying vec2 vP;
  float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
  void main(){
    float a = 0.;
    if (uTipo < .5) {
      // círculo: borda + enchimento que cresce até a borda
      float r = length(vP);
      if (r > 1.) discard;
      float borda = smoothstep(.9, .97, r) * (1. - smoothstep(.97, 1., r));
      float enche = step(r, uProg) * .32;
      float frente = smoothstep(.06, 0., abs(r - uProg)) * 1.2;
      float listras = .5 + .5 * sin(r * 26. - uT * 8.);
      a = borda * 1.4 + enche * (.6 + .4 * listras) + frente;
    } else if (uTipo < 1.5) {
      // leque: ângulo ±uAng, listras correndo para fora
      float r = length(vP);
      float ang = abs(atan(vP.x, vP.y));
      if (r > 1. || ang > uAng) discard;
      float lado = smoothstep(uAng - .06, uAng, ang);
      float borda = smoothstep(.93, 1., r);
      float listras = smoothstep(.35, .5, fract(r * 5. - uT * 2.2)) * .35;
      float frente = smoothstep(.05, 0., abs(r - uProg)) * 1.3;
      a = (lado + borda) * 1.1 + (listras + .22) * step(r, uProg) + frente;
    } else {
      // linha: lâmina que afina na ponta; vP.y de -1 (início) a 1 (ponta)
      float y = vP.y * .5 + .5;
      float meia = mix(1., .25, y);
      if (abs(vP.x) > meia) discard;
      float borda = smoothstep(meia - .12, meia, abs(vP.x));
      float listras = smoothstep(.4, .5, fract(y * 9. - uT * 3.)) * .3;
      float prog = step(y, uProg);
      float frente = smoothstep(.04, 0., abs(y - uProg)) * 1.4;
      a = borda * 1.2 + (listras + .2) * prog + frente;
    }
    gl_FragColor = vec4(uCor * a * uA, 1.);
  }`;
const AVISO_V = /* glsl */`varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`;

const ANEL_F = /* glsl */`
  uniform vec3 uCor; uniform float uR, uA, uLarg, uT; varying vec2 vP;
  float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
  float ruido(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
  void main(){
    float r = length(vP);
    float d = abs(r - uR) / uLarg;
    float anel = exp(-d * d * 3.);
    float dentro = smoothstep(uR, 0., r) * .25 * step(r, uR);
    float ang = atan(vP.y, vP.x);
    float n = ruido(vec2(ang * 4., r * 3. - uT * 2.));
    float corroi = smoothstep(1. - uA, 1. - uA + .25, n);
    float a = (anel * 1.6 + dentro * n) * corroi * uA;
    gl_FragColor = vec4(uCor * a, 1.);
  }`;

class Chao {
  constructor(frag, n) {
    this.pool = [];
    for (let i = 0; i < n; i++) {
      const u = { uCor: { value: new THREE.Color() }, uProg: { value: 0 }, uT: { value: 0 }, uA: { value: 1 }, uTipo: { value: 0 }, uAng: { value: 0.7 }, uR: { value: 0.5 }, uLarg: { value: 0.1 }, uRaio0: { value: 0 } };
      const m = new THREE.Mesh(GEO_CHAO, new THREE.ShaderMaterial({ uniforms: u, vertexShader: AVISO_V, fragmentShader: frag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2 }));
      m.visible = false; m.renderOrder = 3; m.frustumCulled = false;
      this.pool.push({ m, u, vivo: false });
    }
    this.i = 0;
  }
  pegar() { const o = this.pool[this.i]; this.i = (this.i + 1) % this.pool.length; o.vivo = true; o.m.visible = true; return o; }
}

// ─── API ──────────────────────────────────────────────────

export const FX = {
  add: null, norm: null, riscos: null, rastros: [], aneis: null, avisos: null, feixes: [], t: 0,
  vivosAneis: [], vivosAvisos: [],
};
const C = new THREE.Color();

export function iniciarFX(cena) {
  FX.add = new Particulas(2600, true);
  FX.norm = new Particulas(1400, false);
  FX.riscos = new Riscos(320);
  for (let i = 0; i < 8; i++) { const r = new Rastro(); FX.rastros.push(r); cena.add(r.obj); }
  FX.aneis = new Chao(ANEL_F, 14);
  FX.avisos = new Chao(AVISO_F, 16);
  for (const o of [...FX.aneis.pool, ...FX.avisos.pool]) cena.add(o.m);
  cena.add(FX.add.obj, FX.norm.obj, FX.riscos.obj);
  for (let i = 0; i < 4; i++) { const f = feixe(); FX.feixes.push(f); cena.add(f.obj); }
}

export function rastro(fn, cor, dur) {
  const r = FX.rastros.find((x) => !x.obj.visible) ?? FX.rastros[0];
  r.iniciar(fn, cor, dur);
  return r;
}

/** Faíscas no ponto de contato, voando na direção do golpe. */
export function faiscas(p, dir, cor, forca = 1) {
  C.set(cor);
  const n = Math.round(10 + forca * 10);
  for (let i = 0; i < n; i++) {
    const sp = (4 + Math.random() * 7) * (0.7 + forca * 0.35);
    const ax = dir.x + (Math.random() - 0.5) * 1.1, ay = 0.25 + Math.random() * 0.9, az = dir.z + (Math.random() - 0.5) * 1.1;
    const k = i < n * 0.35 ? 1 : 0.6;
    FX.riscos.emitir(p.x, p.y, p.z, ax * sp, ay * sp * 0.6, az * sp, { r: C.r * 2.2 * k + 0.4, g: C.g * 2.2 * k + 0.35, b: C.b * 2.2 * k + 0.3 }, 0.18 + Math.random() * 0.22 * forca, 0.018 + forca * 0.01, 0.18 + Math.random() * 0.2, 9);
  }
  // clarão
  FX.add.emitir(p.x, p.y, p.z, 0, 0, 0, { r: 2.4, g: 2.1, b: 1.8 }, 0.28 + forca * 0.16, 0.07, 0, 1, 3);
  FX.add.emitir(p.x, p.y, p.z, 0, 0, 0, { r: C.r * 1.2, g: C.g * 1.2, b: C.b * 1.2 }, 0.5 + forca * 0.25, 0.12, 0, 1, 4);
}

export function poeira(x, z, n = 8, cor = '#8a8296', forca = 1) {
  C.set(cor);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = (0.6 + Math.random() * 1.6) * forca;
    FX.norm.emitir(x + Math.cos(a) * 0.2, 0.06, z + Math.sin(a) * 0.2, Math.cos(a) * v, 0.2 + Math.random() * 0.4, Math.sin(a) * v, C, 0.18 + Math.random() * 0.16, 0.4 + Math.random() * 0.3, -0.1, 3.2, 0.5);
  }
}

export function brilho(p, cor, tam = 1, vida = 0.2) {
  C.set(cor);
  FX.add.emitir(p.x, p.y, p.z, 0, 0, 0, { r: C.r * 1.6, g: C.g * 1.6, b: C.b * 1.6 }, tam, vida, 0, 1, tam * 3);
}

export function fumaca(x, y, z, cor, tam, vida, vx = 0, vy = 0.3, vz = 0) {
  C.set(cor);
  FX.norm.emitir(x, y, z, vx, vy, vz, C, tam, vida, -0.05, 0.8, tam * 0.6);
}

export function estrelas(p, cor = '#f6c443') {
  C.set(cor);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    FX.add.emitir(p.x + Math.cos(a) * 0.25, p.y, p.z + Math.sin(a) * 0.25, -Math.sin(a) * 1.2, 0.2, Math.cos(a) * 1.2, { r: C.r * 2, g: C.g * 2, b: C.b * 1.6 }, 0.2, 0.5, 0, 0.5, 0);
  }
}

export function anel(x, z, cor, raioMax = 3, dur = 0.5, larg = 0.35) {
  const o = FX.aneis.pegar();
  o.m.position.set(x, 0.04, z);
  o.m.scale.setScalar(raioMax * 1.1);
  o.u.uCor.value.set(cor);
  o.t = 0; o.dur = dur; o.larg = larg / (raioMax * 1.1);
  FX.vivosAneis.push(o);
  return o;
}

/**
 * Aviso no chão. tipo: 'circulo' (raio), 'leque' (raio, ang), 'linha' (comprimento, largura, dir).
 * dur: tempo até o golpe; o enchimento chega na borda nesse instante.
 */
export function aviso(tipo, x, z, o) {
  const a = FX.avisos.pegar();
  const m = a.m;
  m.position.set(x, 0.035, z);
  m.rotation.set(0, 0, 0);
  a.u.uCor.value.set(o.cor ?? '#ff3b4e');
  a.u.uTipo.value = tipo === 'circulo' ? 0 : tipo === 'leque' ? 1 : 2;
  if (tipo === 'circulo') m.scale.set(o.raio, 1, o.raio);
  else if (tipo === 'leque') { m.scale.set(o.raio, 1, o.raio); a.u.uAng.value = o.ang ?? 0.7; m.rotation.y = o.yaw ?? 0; }
  else {
    m.scale.set(o.larg / 2, 1, o.comp / 2);
    m.rotation.y = o.yaw ?? 0;
    // a linha começa em (x,z) e vai até o comprimento
    m.position.x += Math.sin(o.yaw ?? 0) * o.comp / 2; m.position.z += Math.cos(o.yaw ?? 0) * o.comp / 2;
  }
  a.t = 0; a.dur = o.dur ?? 0.6; a.fica = o.fica ?? 0.12; a.segue = o.segue ?? null;
  a.u.uProg.value = 0; a.u.uA.value = 1;
  FX.vivosAvisos.push(a);
  return a;
}
export function cancelarAviso(a) { if (a) { a.t = a.dur + a.fica; } }

// ─── Feixe (microfonia, laser do pato) ────────────────────

function feixe() {
  const g = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true).translate(0, 0.5, 0).rotateX(Math.PI / 2);
  const u = { uCor: { value: new THREE.Color() }, uT: { value: 0 }, uA: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: /* glsl */`varying vec2 vU; varying vec3 vN; varying vec3 vV; void main(){ vU = uv; vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: /* glsl */`
      uniform vec3 uCor; uniform float uT, uA; varying vec2 vU; varying vec3 vN; varying vec3 vV;
      void main(){
        float fr = abs(dot(vN, vV));
        float nucleo = pow(fr, 3.);
        float listra = .55 + .45 * sin(vU.y * 60. - uT * 40. + vU.x * 6.28);
        float ponta = smoothstep(0., .04, vU.y) * smoothstep(1., .9, vU.y);
        vec3 c = mix(uCor * 1.4, vec3(2.2,2.1,2.), nucleo * .7);
        gl_FragColor = vec4(c * (nucleo * .9 + .25) * listra * ponta * uA, 1.);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const obj = new THREE.Mesh(g, mat);
  obj.visible = false; obj.frustumCulled = false; obj.renderOrder = 8;
  return { obj, u, vida: 0 };
}

/** Feixe de `de` até `para` (Vector3), grossura r. */
export function ligarFeixe(i, de, para, cor, r, a = 1) {
  const f = FX.feixes[i];
  f.obj.visible = a > 0.01;
  f.obj.position.copy(de);
  f.obj.lookAt(para);
  f.obj.scale.set(r, r, de.distanceTo(para));
  f.u.uCor.value.set(cor); f.u.uA.value = a;
}
export function desligarFeixe(i) { FX.feixes[i].obj.visible = false; }

export function passoFX(dt, t) {
  FX.t = t;
  FX.add.passo(dt); FX.norm.passo(dt); FX.riscos.passo(dt);
  for (const r of FX.rastros) r.passo(dt, t);
  for (const f of FX.feixes) f.u.uT.value = t;
  for (let i = FX.vivosAneis.length - 1; i >= 0; i--) {
    const o = FX.vivosAneis[i];
    o.t += dt;
    const f = o.t / o.dur;
    if (f >= 1) { o.m.visible = false; o.vivo = false; FX.vivosAneis.splice(i, 1); continue; }
    const e = 1 - (1 - f) ** 3;
    o.u.uR.value = 0.05 + e * 0.88; o.u.uLarg.value = o.larg * (1 - f * 0.5); o.u.uA.value = 1 - f; o.u.uT.value = t;
  }
  for (let i = FX.vivosAvisos.length - 1; i >= 0; i--) {
    const a = FX.vivosAvisos[i];
    a.t += dt;
    if (a.segue) a.segue(a);
    a.u.uT.value = t;
    a.u.uProg.value = Math.min(1, a.t / a.dur);
    a.u.uA.value = a.t > a.dur ? Math.max(0, 1 - (a.t - a.dur) / a.fica) : 0.55 + 0.45 * Math.min(1, a.t / 0.12);
    if (a.t > a.dur + a.fica) { a.m.visible = false; a.vivo = false; FX.vivosAvisos.splice(i, 1); }
  }
}

export function limparFX() {
  for (const o of [...FX.aneis.pool, ...FX.avisos.pool]) { o.m.visible = false; o.vivo = false; }
  FX.vivosAneis.length = 0; FX.vivosAvisos.length = 0;
  for (const r of FX.rastros) r.obj.visible = false;
  for (const f of FX.feixes) f.obj.visible = false;
  for (const p of [FX.add, FX.norm]) p.vida.fill(0);
  FX.riscos.vida.fill(0);
}
