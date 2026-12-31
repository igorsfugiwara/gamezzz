/**
 * Bonecos 3D do ESCOMBRO 2.0, montados por código com o mesmo corpo e as
 * mesmas cores dos sprites da Fita: elipsoides, cápsulas e caixas
 * arredondadas num esqueleto próprio, com sombreado em faixas (toon), luz
 * de borda e contorno escuro, como action figure.
 *
 * Espaço do boneco: +Y para cima, +Z para a frente, mão direita em -X,
 * em metros. Braços e pernas são resolvidos por IK de dois ossos a partir
 * do alvo da mão e do pé (nada de chutar ângulo de junta).
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PALETA as P } from '../compartilhado/paleta';
import { modeloDe } from './corpo.js';
import { modeloCabeca, ROSTO } from './cabeca.js';
import { OSSOS, REGIOES } from './escultura.js';
import { geometriaDe } from './geometria.js';
import { USAR_MALHA, carregarMalha, repDaMalha, temMalha } from './malha.js';
import { instrumentoNovo, baquetaNova, microfoneNovo } from './instrumentos.js';

// ─── Material toon com luz de borda e flash de acerto ─────

let GRAD = null;
function gradiente() {
  if (GRAD) return GRAD;
  const d = new Uint8Array([70, 150, 255]);
  GRAD = new THREE.DataTexture(d, d.length, 1, THREE.RedFormat);
  GRAD.minFilter = GRAD.magFilter = THREE.NearestFilter;
  GRAD.needsUpdate = true;
  return GRAD;
}

let GRAD_ROSTO = null;
/** Rampa do rosto: mais faixas e mais próximas (o rosto lê melhor sem degrau duro). */
function gradienteRosto() {
  if (GRAD_ROSTO) return GRAD_ROSTO;
  const d = new Uint8Array([96, 140, 182, 222, 255]);
  GRAD_ROSTO = new THREE.DataTexture(d, d.length, 1, THREE.RedFormat);
  GRAD_ROSTO.minFilter = GRAD_ROSTO.magFilter = THREE.NearestFilter;
  GRAD_ROSTO.needsUpdate = true;
  return GRAD_ROSTO;
}

/** 0 pele/sola/lábio, 1 tecido (camisa, calça, meia, colete, boné, luva), 2 pelo (cabelo, barba, sobrancelha). */
const TIPO_TECIDO = (() => {
  const t = { camisa: 1, calca: 1, meia: 1, colete: 1, bone: 1, luva: 1, cinto: 1, cabelo: 2, barba: 2, barba2: 2, sobr: 2 };
  return REGIOES.map((r) => t[r] ?? 0);
})();
function atributoTecido(base) {
  if (base.userData.tecido) return base.userData.tecido;
  const reg = base.userData.reg, a = new Float32Array(reg.length);
  for (let i = 0; i < reg.length; i++) a[i] = TIPO_TECIDO[reg[i]];
  return (base.userData.tecido = new THREE.BufferAttribute(a, 1));
}

/** Cores por vértice das duas regiões (dona/vizinha, na ordem do índice) + se a pintura vale em cada uma. */
function coresDuplas(base, f, fator) {
  const reg = base.userData.reg, reg2 = base.userData.reg2, fl = base.userData.flag;
  const pal = PALETA_REG(f);
  const cores = REGIOES.map((r) => new THREE.Color(pal[r] ?? '#ff00ff'));
  const n = reg.length, c1 = new Float32Array(n * 4), c2 = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const a = cores[reg[i]], b = cores[reg2[i]];
    const ka = fator ? fator(i, reg[i]) : 1, kb = fator ? fator(i, reg2[i]) : 1;
    c1[i * 4] = a.r * ka; c1[i * 4 + 1] = a.g * ka; c1[i * 4 + 2] = a.b * ka; c1[i * 4 + 3] = fl[i * 2];
    c2[i * 4] = b.r * kb; c2[i * 4 + 1] = b.g * kb; c2[i * 4 + 2] = b.b * kb; c2[i * 4 + 3] = fl[i * 2 + 1];
  }
  return [new THREE.BufferAttribute(c1, 4), new THREE.BufferAttribute(c2, 4)];
}

/** flash: objeto-uniform compartilhado pelo boneco inteiro ({ value }). */
export function matToon(cor, o = {}) {
  const comum = {
    color: cor, map: o.map ?? null,
    emissive: o.emis ?? '#000000', emissiveIntensity: o.emisI ?? 1,
    transparent: !!o.transp, opacity: o.opac ?? 1, vertexColors: !!o.vertexColors,
  };
  // liso: luz contínua (sem degrau de desenho), como os bonecos realistas da era do PS2
  const m = o.liso
    ? new THREE.MeshStandardMaterial({ ...comum, roughness: o.aspereza ?? 0.82, metalness: 0 })
    : new THREE.MeshToonMaterial({ ...comum, gradientMap: o.rosto ? gradienteRosto() : gradiente() });
  const rim = { value: o.rim ?? 0.32 };
  const rimCol = { value: new THREE.Color(o.rimCor ?? '#ffb98a') };
  const flash = o.flash ?? { value: 0 };
  const some = o.some ?? { value: 0 };
  m.userData.u = { rim, rimCol, flash, some };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uRim = rim; sh.uniforms.uRimCol = rimCol; sh.uniforms.uFlash = flash; sh.uniforms.uSome = some;
    if (o.decal) {
      // cor de duas regiões + margem com sinal: a fronteira é cortada por pixel (borda reta, sem serrilhado)
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float decal;\nattribute vec4 cor2;\nattribute float marg;\nattribute vec3 cil;\nvarying float vDecal;\nvarying vec4 vCor2;\nvarying float vMarg;\nvarying vec3 vCil;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDecal = decal; vCor2 = cor2; vMarg = marg; vCil = cil;');
      if (o.decal === 'foto') { sh.uniforms.uPele = { value: new THREE.Color(o.pele ?? '#c98a5a') }; sh.uniforms.uFotoPelo = { value: o.fotoPelo ?? 1 }; }
      if (o.relevo) sh.uniforms.uRelevo = { value: o.relevo };
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + (o.decal === 'foto' ? 'uniform vec3 uPele;\nuniform float uFotoPelo;\n' : '') + (o.relevo ? 'uniform sampler2D uRelevo;\n' : '') + 'varying float vDecal;\nvarying vec4 vCor2;\nvarying float vMarg;\nvarying vec3 vCil;')
        .replace('#include <map_fragment>', '')
        .replace('#include <color_fragment>', `vec4 cR = vMarg >= 0.0 ? vColor : vCor2;
          vec3 corV = cR.rgb;
          float hRosto = 0.0, brilhoRosto = 0.0;
          #ifdef USE_MAP
            vec2 uvD = vMapUv;
            // mapeamento cilíndrico: no triângulo que cruza a costura, usa o U deslocado de meia volta
            if (vCil.z > vCil.y + 0.01) { float w = vCil.z - vCil.y; if (fwidth(uvD.x) > 0.3 * w) uvD.x = vCil.y + fract((vCil.x - vCil.y) / w + 0.5) * w; }
            vec4 tx = texture2D(map, uvD);
            ${o.decal === 'foto'
              ? `float kAO = clamp(dot(corV, vec3(1.0)) / max(dot(uPele, vec3(1.0)), 1e-3), 0.45, 1.05);
                 float ehPele = step(${o.relevo ? '0.02' : '0.98'}, vDecal); // pintado: vale até a borda (a base é a própria pele)
                 kAO = mix(1.0, kAO, 0.7 * ehPele); // pelo (0,96) não tem a oclusão da pele
                 // no pelo a foto só entra onde ela é escura (fio de barba), senão a pele da foto vaza para a barba esculpida
                 float lumF = dot(tx.rgb, vec3(0.299, 0.587, 0.114));
                 float kPelo = mix(uFotoPelo * smoothstep(0.34, 0.2, lumF), 1.0, ehPele);
                 corV = mix(corV, tx.rgb * kAO, tx.a * kPelo * ${o.relevo ? 'ehPele' : 'smoothstep(0.3, 0.9, vDecal)'} * step(0.5, cR.a));
                 ${o.relevo ? `// rosto pintado: R = altura (vinco, poro, ruga), G = brilho da pele (testa, nariz, maçã, lábio)
                 vec4 rl = texture2D(uRelevo, uvD);
                 float mR = ehPele * step(0.5, cR.a);
                 hRosto = (rl.r - 0.5) * 0.0016 * mR;
                 brilhoRosto = rl.g * mR;` : ''}`
              : o.decal === 'mult' ? 'corV *= mix(vec3(1.0), tx.rgb, smoothstep(0.3, 0.9, vDecal) * step(0.5, cR.a));' : 'if (cR.a > 0.5 && vDecal > 0.985) corV = tx.rgb;'}
          #endif
          diffuseColor.rgb *= corV;`);
    }
    if (o.liso && o.tecido) {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float tecido;\nvarying float vTec;\nvarying vec3 vRest;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTec = tecido; vRest = position;');
      sh.fragmentShader = 'varying float vTec;\nvarying vec3 vRest;\n' + sh.fragmentShader
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          float kRim = 1.0;
          // altura do relevo (em metros), na posição de repouso: não escorrega quando o boneco anda
          float hRel = 0.0, mTec = step(0.5, vTec) * (1.0 - step(1.5, vTec)), mPelo = step(1.5, vTec);
          {
            vec3 q = vRest;
            // tecido: dobras largas e tortas (caimento) + trama fina do algodão
            float d1 = sin(q.y * 46.0 + sin(q.x * 9.0 + q.z * 7.0) * 2.6);
            float d2 = sin(q.y * 23.0 - q.x * 13.0 + sin(q.z * 11.0 + q.y * 5.0) * 2.0);
            float dobra = d1 * 0.55 + d2 * 0.45;
            float trama = sin(q.x * 900.0 + q.y * 600.0) * sin(q.y * 850.0 - q.z * 700.0);
            // pelo: fios na direção de cima para baixo, quebrados
            float fio = sin(q.x * 1300.0 + sin(q.y * 90.0) * 3.0 + q.z * 900.0) * 0.6 + sin(q.z * 1700.0 - q.x * 500.0) * 0.4;
            hRel = mTec * (dobra * 0.0035 + trama * 0.00018) + mPelo * fio * 0.0009;
            ${o.relevo ? 'hRel += hRosto; roughnessFactor = mix(roughnessFactor, 0.3, brilhoRosto);' : ''}
            // fundo da dobra escurece (o vinco recebe menos luz)
            diffuseColor.rgb *= 1.0 - mTec * 0.34 * smoothstep(0.1, 1.0, -dobra);
            diffuseColor.rgb *= 1.0 + mTec * 0.1 * smoothstep(0.4, 1.0, dobra); // topo da dobra pega luz
            diffuseColor.rgb *= 1.0 - mPelo * 0.3 * (0.5 + 0.5 * fio);
            roughnessFactor = mix(roughnessFactor, 0.5, mPelo * 0.6); // pelo tem brilho de fio
            kRim *= 1.0 - 0.75 * mPelo;
            roughnessFactor = mix(roughnessFactor, 0.95, mTec);
          }`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          {
            vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
            vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx);
            float det = dot(dpx, r1);
            vec3 grad = sign(det) * (dFdx(hRel) * r1 + dFdy(hRel) * r2);
            normal = normalize(abs(det) * normal - grad);
          }`);
    }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed,1.0)).xyz;');
    sh.fragmentShader = 'uniform float uRim; uniform vec3 uRimCol; uniform float uFlash; uniform float uSome;\nvarying vec3 vWPos;\n' + sh.fragmentShader
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (uSome > 0.0) { float hh = fract(sin(dot(floor(vWPos.xz*40.0), vec2(12.9898,78.233)))*43758.5453); if (hh < uSome) discard; }`)
      .replace('#include <opaque_fragment>', `
        float fr = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
        ${o.liso && o.tecido ? '' : 'float kRim = 1.0;'}
        outgoingLight += diffuseColor.rgb * ${o.liso ? '0.05' : '0.07'};
        outgoingLight += uRimCol * smoothstep(0.66, 0.96, fr) * uRim * kRim * 0.75 * (0.45 + 0.55 * max(max(diffuseColor.r, diffuseColor.g), diffuseColor.b));
        outgoingLight = mix(outgoingLight, vec3(1.6, 1.45, 1.3), uFlash);
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => (o.relevo ? 'P' : '') + (o.decal === 'foto' ? 'toonSFDecalF' : o.decal === 'mult' ? 'toonSFDecalM' : o.decal ? 'toonSFDecal' : 'toonSF') + (o.rosto ? 'R' : '') + (o.liso ? 'L' : '') + (o.liso && o.tecido ? 'T' : '');
  return m;
}

const OUT_V = /* glsl */`
#include <common>
#include <skinning_pars_vertex>
#include <fog_pars_vertex>
uniform float uOut;
void main(){
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
  vec3 n = normalize(normalMatrix * objectNormal);
  mvPosition.xyz += n * uOut * (1.0 + (-mvPosition.z) * 0.035);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const OUT_F = /* glsl */`
#include <common>
#include <fog_pars_fragment>
uniform vec3 uCor; uniform float uSome;
void main(){
  if (uSome > 0.98) discard;
  gl_FragColor = vec4(uCor, 1.0);
  #include <fog_fragment>
}`;
export function matContorno(cor = P.preto, larg = 0.014, some = { value: 0 }) {
  const m = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uOut: { value: larg }, uCor: { value: new THREE.Color(cor) } }]),
    vertexShader: OUT_V, fragmentShader: OUT_F, side: THREE.BackSide, fog: true,
  });
  m.uniforms.uSome = some;
  return m;
}

// ─── Geometrias ───────────────────────────────────────────

const ESF = new THREE.SphereGeometry(1, 28, 18);
const ESF_B = new THREE.SphereGeometry(1, 16, 10);
const MEIA_ESF = new THREE.SphereGeometry(1, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2);
const cacheCap = new Map();
/** Cápsula afinando de ra (base, y = 0) a rb (topo, y = len), ao longo de +Y. */
export function capsula(ra, rb, len, lados = 14) {
  const k = `${ra.toFixed(3)}|${rb.toFixed(3)}|${len.toFixed(3)}|${lados}`;
  let g = cacheCap.get(k);
  if (g) return g;
  const pts = [];
  const N = 6;
  for (let i = 0; i <= N; i++) { const a = -Math.PI / 2 + (i / N) * (Math.PI / 2); pts.push(new THREE.Vector2(Math.cos(a) * ra, Math.sin(a) * ra)); }
  for (let i = 0; i <= N; i++) { const a = (i / N) * (Math.PI / 2); pts.push(new THREE.Vector2(Math.max(1e-4, Math.cos(a) * rb), len + Math.sin(a) * rb)); }
  pts[0].x = 1e-4;
  g = new THREE.LatheGeometry(pts, lados);
  g.computeVertexNormals();
  cacheCap.set(k, g);
  return g;
}
const cacheCaixa = new Map();
export function caixa(w, h, d, r = 0.02) {
  const k = `${w}|${h}|${d}|${r}`;
  let g = cacheCaixa.get(k);
  if (!g) { g = new RoundedBoxGeometry(w, h, d, 3, r); cacheCaixa.set(k, g); }
  return g;
}

// ─── Texturas pintadas (rosto, estampa, tatuagem) ─────────

function tela(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function texturaDe(c, rep = false) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ─── Atlas de decalque: rosto, peito, braços ──────────────

function semeado(s) { let x = s * 9301 + 49297; return () => ((x = (x * 9301 + 49297) % 233280) / 233280); }

/** Pinta o atlas 512×512 (sem inverter Y) com as coordenadas de ATLAS (corpo.js). */
/**
 * Tatuagem de braço/perna fechados: desenhos encostados (caveira, rosa, adaga,
 * estrela, andorinha, teia, letreiro) com sombreado de preto e cinza no meio.
 * A textura é cilíndrica e estica ao longo do membro: cada desenho é feito
 * achatado na vertical (1/esticar) para sair redondo no corpo.
 */
function tatuar(g, x0, y0, w, h, esticar, rnd, pele, comCor, S0 = 40) {
  const tinta = (a) => `rgba(26,22,32,${a})`;
  const cores = ['rgba(176,40,46,0.85)', 'rgba(48,112,72,0.85)', 'rgba(214,168,58,0.8)', 'rgba(52,86,150,0.8)'];
  g.save();
  g.beginPath(); g.rect(x0, y0, w, h); g.clip();
  // fundo: sombreado em manchas (o "preenchimento" que liga um desenho no outro)
  for (let k = 0; k < 26; k++) {
    const x = x0 + rnd() * w, y = y0 + rnd() * h, r = S0 * (0.8 + rnd() * 1.6);
    for (const dx of [-w, 0, w]) {
      g.save(); g.translate(x + dx, y); g.scale(1, 1 / esticar);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, r); gr.addColorStop(0, tinta(0.32 + rnd() * 0.2)); gr.addColorStop(1, tinta(0));
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.restore();
    }
  }
  const motivos = ['caveira', 'rosa', 'adaga', 'estrela', 'andorinha', 'teia', 'letreiro', 'rosa', 'caveira'];
  const n = Math.round(((w * h * esticar) / (S0 * S0)) * 0.55);
  for (let k = 0; k < n; k++) {
    const x = x0 + rnd() * w, y = y0 + rnd() * h, S = S0 * (0.6 + rnd() * 0.6), m = motivos[Math.floor(rnd() * motivos.length)];
    const cor = comCor && rnd() < 0.55 ? cores[Math.floor(rnd() * cores.length)] : null;
    for (const dx of [-w, 0, w]) {
      g.save(); g.translate(x + dx, y); g.scale(1, 1 / esticar); g.rotate((rnd() - 0.5) * 0.6);
      g.lineWidth = S0 * 0.06; g.strokeStyle = tinta(0.95); g.fillStyle = tinta(0.9); g.lineCap = g.lineJoin = 'round';
      if (m === 'caveira') {
        g.beginPath(); g.ellipse(0, -S * 0.15, S * 0.62, S * 0.6, 0, 0, 7); g.fill();
        g.fillRect(-S * 0.36, S * 0.25, S * 0.72, S * 0.4);
        g.fillStyle = pele;
        for (const sx of [-1, 1]) { g.beginPath(); g.ellipse(sx * S * 0.25, -S * 0.08, S * 0.17, S * 0.2, 0, 0, 7); g.fill(); }
        g.beginPath(); g.moveTo(0, S * 0.08); g.lineTo(-S * 0.07, S * 0.24); g.lineTo(S * 0.07, S * 0.24); g.fill();
        for (let d = -2; d <= 2; d++) g.fillRect(d * S * 0.13 - 1, S * 0.36, 2, S * 0.26);
      } else if (m === 'rosa') {
        g.fillStyle = cor ?? tinta(0.85);
        g.beginPath(); g.arc(0, 0, S * 0.5, 0, 7); g.fill();
        g.strokeStyle = cor ? tinta(0.9) : pele; g.lineWidth = S0 * 0.045;
        for (let r = S * 0.12; r < S * 0.5; r += S * 0.12) { g.beginPath(); g.arc(rnd() * 2, rnd() * 2, r, rnd() * 6, rnd() * 6 + 4); g.stroke(); }
        g.fillStyle = comCor ? 'rgba(48,112,72,0.85)' : tinta(0.85);
        for (const a of [0.6, 2.6, 4.4]) { g.save(); g.rotate(a); g.beginPath(); g.ellipse(S * 0.72, 0, S * 0.3, S * 0.13, 0, 0, 7); g.fill(); g.restore(); }
      } else if (m === 'adaga') {
        g.beginPath(); g.moveTo(0, -S); g.lineTo(S * 0.14, S * 0.3); g.lineTo(-S * 0.14, S * 0.3); g.closePath(); g.stroke();
        g.fillRect(-S * 0.34, S * 0.3, S * 0.68, S * 0.1); g.fillRect(-S * 0.06, S * 0.4, S * 0.12, S * 0.36);
        g.beginPath(); g.moveTo(0, -S * 0.85); g.lineTo(0, S * 0.2); g.stroke();
      } else if (m === 'estrela') {
        g.fillStyle = cor ?? tinta(0.9); g.beginPath();
        for (let a = 0; a < 10; a++) { const r = a % 2 ? S * 0.22 : S * 0.55, an = (a / 10) * Math.PI * 2 - Math.PI / 2; g.lineTo(Math.cos(an) * r, Math.sin(an) * r); }
        g.closePath(); g.fill(); g.stroke();
      } else if (m === 'andorinha') {
        g.fillStyle = cor ?? tinta(0.9); g.beginPath();
        g.moveTo(-S * 0.8, -S * 0.2); g.quadraticCurveTo(-S * 0.2, -S * 0.15, 0, S * 0.05); g.quadraticCurveTo(S * 0.2, -S * 0.5, S * 0.8, -S * 0.45);
        g.quadraticCurveTo(S * 0.3, 0, S * 0.15, S * 0.25); g.lineTo(S * 0.35, S * 0.7); g.lineTo(0, S * 0.35); g.lineTo(-S * 0.3, S * 0.6);
        g.quadraticCurveTo(-S * 0.2, S * 0.1, -S * 0.8, -S * 0.2); g.fill();
      } else if (m === 'teia') {
        g.lineWidth = S0 * 0.04;
        for (let a = 0; a < 7; a++) { const an = (a / 7) * Math.PI * 2; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(an) * S, Math.sin(an) * S); g.stroke(); }
        for (let r = S * 0.3; r <= S; r += S * 0.3) { g.beginPath(); for (let a = 0; a <= 7; a++) { const an = (a / 7) * Math.PI * 2; g.lineTo(Math.cos(an) * r, Math.sin(an) * r); } g.stroke(); }
      } else {
        // letreiro: faixa com escrita
        g.fillStyle = tinta(0.85); g.fillRect(-S, -S * 0.22, S * 2, S * 0.44);
        g.strokeStyle = pele; g.lineWidth = S0 * 0.045;
        g.beginPath(); for (let t = -S * 0.85; t < S * 0.85; t += S0 * 0.1) g.lineTo(t, (rnd() - 0.5) * S * 0.25); g.stroke();
      }
      g.restore();
    }
  }
  g.restore();
}

function pintarAtlas(f, rep) {
  const c = tela(512, 512), g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 512, 512);
  const pele = f.pele ?? '#c98a5a';
  const pelo = f.cabelo ?? P.noite;
  const barba = f.cabeloBarba ?? pelo;
  const rnd = semeado((f.semente ?? 3) + 7);
  if (f.rosto) {
    // ── canelas: u = volta da perna (0..256), v = joelho → tornozelo (0..124 e 128..252)
    for (const i of [0, 1]) {
      const v0 = i ? 128 : 0;
      const T = (t) => v0 + 3 + t * 118;
      g.fillStyle = pele; g.fillRect(0, v0, 256, 128);
      if (f.tatuagemPerna) {
        const r2 = semeado((f.semente ?? 3) * 5 + i);
        const yA = T(0.02), yB = T(f.meia ? rep.meiaTopo : 0.92);
        tatuar(g, 0, yA, 256, yB - yA, 2.4, r2, pele, !!f.tatuagemCor, 34);
      }
      if (f.meia) {
        const y0 = T(rep.meiaTopo);
        g.fillStyle = f.corMeia ?? P.branco; g.fillRect(0, y0, 256, v0 + 128 - y0);
        if (f.meiaListrada) { g.fillStyle = f.corListra ?? P.branco; for (const tt of [0.06, 0.13, 0.2]) g.fillRect(0, T(rep.meiaTopo + tt), 256, 5); }
        g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, y0, 256, 3);
      }
    }
  } else {
  // ── rosto: x (-0,18..0,18) → 0..256, y (1,86..1,5) → 0..256
  const RX = (x) => ((x + 0.18) / 0.36) * 256, RY = (y) => ((1.86 - y) / 0.36) * 256;
  g.fillStyle = pele; g.fillRect(0, 0, 256, 256);
  // sombra suave nas órbitas e abaixo do nariz
  const sombra = (x, y, r, a) => { const gr = g.createRadialGradient(RX(x), RY(y), 0, RX(x), RY(y), r); gr.addColorStop(0, `rgba(60,24,40,${a})`); gr.addColorStop(1, 'rgba(60,24,40,0)'); g.fillStyle = gr; g.beginPath(); g.arc(RX(x), RY(y), r, 0, 7); g.fill(); };
  sombra(0, 1.62, 12, 0.12);
  // bochecha
  g.fillStyle = 'rgba(214,53,63,0.08)';
  for (const s of [-1, 1]) { g.beginPath(); g.ellipse(RX(s * 0.075), RY(1.64), 14, 7, 0, 0, 7); g.fill(); }
  // barba rala no rosto liso (ou sombra da barba)
  if (!f.barba && f.estilo === 'careca') {
    g.fillStyle = 'rgba(40,30,40,0.16)';
    g.globalAlpha = 1;
    g.beginPath(); g.moveTo(RX(-0.115), RY(1.63)); g.quadraticCurveTo(RX(-0.115), RY(1.52), RX(0), RY(1.5)); g.quadraticCurveTo(RX(0.115), RY(1.52), RX(0.115), RY(1.63)); g.quadraticCurveTo(RX(0.06), RY(1.6), RX(0), RY(1.61)); g.quadraticCurveTo(RX(-0.06), RY(1.6), RX(-0.115), RY(1.63)); g.fill();
    g.globalAlpha = 1;
    for (let i = 0; i < 260; i++) { g.fillStyle = 'rgba(30,20,30,.25)'; g.fillRect(RX(-0.12 + rnd() * 0.24), RY(1.64 - rnd() * 0.12), 1.4, 1.4); }
  }
  // olhos de lutador: fenda estreita, íris pequena, pálpebra pesada e testa franzida
  const corIris = f.olhos ?? '#3a2214';
  const tinta = '#160c10';
  // sombra funda debaixo da sobrancelha
  for (const s of [-1, 1]) sombra(s * 0.048, 1.69, 26, 0.45);
  for (const s of [-1, 1]) {
    const cx = RX(s * 0.048), cy = RY(1.683);
    const w = 17;
    const olho = () => { g.beginPath(); g.moveTo(cx - s * w, cy + 1); g.quadraticCurveTo(cx - s * 4, cy - 7, cx + s * (w + 2), cy - 4); g.quadraticCurveTo(cx + s * 4, cy + 7, cx - s * w, cy + 1); g.closePath(); };
    g.fillStyle = '#e8ddd0'; olho(); g.fill();
    g.save(); olho(); g.clip();
    g.fillStyle = corIris; g.beginPath(); g.arc(cx + s * 2, cy - 0.5, 5.2, 0, 7); g.fill();
    g.fillStyle = '#080406'; g.beginPath(); g.arc(cx + s * 2, cy - 0.5, 2.4, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.arc(cx + s * 0.5, cy - 2.5, 1.2, 0, 7); g.fill();
    g.fillStyle = 'rgba(20,8,14,.55)'; g.fillRect(cx - 22, cy - 9, 44, 6);
    g.restore();
    // pálpebra de cima grossa, inclinada pra dentro (cara de mau)
    g.strokeStyle = tinta; g.lineCap = 'round'; g.lineWidth = 4.5;
    g.beginPath(); g.moveTo(cx - s * (w + 1), cy + 3); g.quadraticCurveTo(cx - s * 4, cy - 7, cx + s * (w + 3), cy - 5); g.stroke();
    g.lineWidth = 1.8; g.beginPath(); g.moveTo(cx - s * 8, cy + 6); g.quadraticCurveTo(cx + s * 6, cy + 8, cx + s * (w + 1), cy - 1); g.stroke();
    // sobrancelha: grossa, baixa no meio, subindo pra fora
    g.fillStyle = pelo === '#d8d2c6' ? '#a8a296' : tinta;
    g.beginPath();
    g.moveTo(cx - s * 17, cy - 7); g.lineTo(cx - s * 4, cy - 16); g.lineTo(cx + s * 22, cy - 22); g.lineTo(cx + s * 21, cy - 15); g.lineTo(cx - s * 3, cy - 10); g.lineTo(cx - s * 16, cy - 2);
    g.closePath(); g.fill();
  }
  // rugas de bravo entre as sobrancelhas, vinco do nariz e maçã do rosto marcada
  g.strokeStyle = 'rgba(60,20,30,.6)'; g.lineWidth = 2.2; g.lineCap = 'round';
  for (const s of [-1, 1]) { g.beginPath(); g.moveTo(RX(s * 0.006), RY(1.722)); g.lineTo(RX(s * 0.012), RY(1.7)); g.stroke(); }
  for (const s of [-1, 1]) { g.beginPath(); g.moveTo(RX(s * 0.026), RY(1.642)); g.quadraticCurveTo(RX(s * 0.046), RY(1.62), RX(s * 0.04), RY(1.595)); g.stroke(); }
  g.strokeStyle = 'rgba(60,20,30,.3)'; g.lineWidth = 3;
  for (const s of [-1, 1]) { g.beginPath(); g.moveTo(RX(s * 0.1), RY(1.665)); g.quadraticCurveTo(RX(s * 0.085), RY(1.63), RX(s * 0.07), RY(1.61)); g.stroke(); }
  if (f.rugas) { g.strokeStyle = 'rgba(80,40,40,.35)'; g.lineWidth = 2; for (let k = 0; k < 2; k++) { g.beginPath(); g.moveTo(RX(-0.05), RY(1.765 + k * 0.016)); g.quadraticCurveTo(RX(0), RY(1.77 + k * 0.016), RX(0.05), RY(1.765 + k * 0.016)); g.stroke(); } }
  // nariz: só a sombra de um lado; boca: um traço
  g.strokeStyle = 'rgba(90,30,40,.55)'; g.lineWidth = 2.2;
  g.beginPath(); g.moveTo(RX(0.004), RY(1.668)); g.lineTo(RX(0.012), RY(1.645)); g.lineTo(RX(0.002), RY(1.64)); g.stroke();
  g.strokeStyle = '#3a1420'; g.lineWidth = 3;
  g.beginPath();
  g.moveTo(RX(-0.027), RY(1.596)); g.quadraticCurveTo(RX(0), RY(1.602), RX(0.027), RY(1.596));
  g.stroke();
  if (f.tatuagemCabeca) { g.strokeStyle = 'rgba(27,23,38,.7)'; g.lineWidth = 3; for (let k = 0; k < 4; k++) { g.beginPath(); g.arc(RX(-0.06 + k * 0.04), RY(1.82), 9, 0, Math.PI * 1.3); g.stroke(); } }
  }

  // ── peito: x (-0,24..0,24) → 256..512, y (1,46..0,98) → 0..256
  const PX = (x) => 256 + ((x + 0.24) / 0.48) * 256, PY = (y) => ((1.46 - y) / 0.48) * 256;
  const fundo = f.colete ?? f.camisa ?? P.asfalto;
  g.fillStyle = fundo; g.fillRect(256, 0, 256, 256);
  g.fillStyle = 'rgba(255,255,255,0.03)'; for (let y = 0; y < 256; y += 3) g.fillRect(256, y, 256, 1);
  if (f.colete) {
    // colete: costura, bolsos e a palavra nas costas e no peito
    g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 2; g.setLineDash([4, 4]);
    g.strokeRect(PX(-0.15), PY(1.37), PX(0.15) - PX(-0.15), PY(1.1) - PY(1.37)); g.setLineDash([]);
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(PX(-0.13), PY(1.2), 40, 26); g.fillRect(PX(0.04), PY(1.2), 40, 26);
    g.fillStyle = '#e9e4d8'; g.font = 'bold 20px sans-serif'; g.textAlign = 'center';
    g.fillText(f.textoColete ?? 'POLÍCIA', PX(0), PY(1.3));
    if (f.distintivo) { g.fillStyle = '#d9c070'; g.beginPath(); g.moveTo(PX(0.09), PY(1.38)); g.lineTo(PX(0.12), PY(1.36)); g.lineTo(PX(0.11), PY(1.33)); g.lineTo(PX(0.07), PY(1.33)); g.lineTo(PX(0.06), PY(1.36)); g.closePath(); g.fill(); }
  } else if (f.estampa) {
    const BR = '#e9e4d8', CINZA = 'rgba(200,196,188,0.55)';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const tipo = f.estampaTipo ?? 'caveira';
    if (tipo === 'raio') {
      // logo serrilhado vermelho com contorno branco e raios descendo (estampa de banda de hardcore)
      for (let k = 0; k < 9; k++) {
        g.strokeStyle = k % 3 ? CINZA : BR; g.lineWidth = k % 3 ? 1.2 : 2;
        let x = PX(-0.14 + k * 0.035), y = PY(1.31);
        g.beginPath(); g.moveTo(x, y);
        while (y < PY(1.02)) { x += (rnd() - 0.5) * 14; y += 6 + rnd() * 8; g.lineTo(x, y); }
        g.stroke();
      }
      g.font = 'italic 900 40px Impact, "Arial Black", sans-serif';
      const kx = Math.min(1, 160 / g.measureText(f.estampa).width);
      g.save(); g.translate(PX(0), PY(1.36)); g.rotate(-0.06); g.scale(kx, 1.25);
      g.lineWidth = 7; g.strokeStyle = BR; g.strokeText(f.estampa, 0, 0);
      g.fillStyle = '#c3262e'; g.fillText(f.estampa, 0, 0);
      g.restore();
      g.font = 'italic 700 13px Georgia, serif'; g.fillStyle = BR; g.fillText(f.estampaSub ?? 'hardcore paulista', PX(0), PY(1.275));
      // máscara de demônio no meio dos raios
      g.save(); g.translate(PX(0), PY(1.15)); g.fillStyle = BR;
      g.beginPath(); g.ellipse(0, 0, 26, 30, 0, 0, 7); g.fill();
      g.fillStyle = fundo; for (const sx of [-1, 1]) { g.beginPath(); g.ellipse(sx * 10, -4, 7, 5, sx * 0.4, 0, 7); g.fill(); }
      g.fillRect(-12, 12, 24, 5);
      g.fillStyle = BR; for (const sx of [-1, 1]) { g.beginPath(); g.moveTo(sx * 18, -20); g.lineTo(sx * 34, -42); g.lineTo(sx * 24, -14); g.fill(); }
      g.restore();
    } else if (tipo === 'gotico') {
      // nome em letra gótica, um quadro de paisagem noturna embaixo
      g.font = '900 34px "UnifrakturMaguntia", "Old English Text MT", Georgia, serif';
      const kg = Math.min(1, 160 / g.measureText(f.estampa).width);
      g.save(); g.translate(PX(0), PY(1.37)); g.scale(kg, 1.3);
      g.fillStyle = BR; g.fillText(f.estampa, 0, 0);
      g.strokeStyle = fundo; g.lineWidth = 1.2; for (let i = -70; i < 70; i += 9) { g.beginPath(); g.moveTo(i, -14); g.lineTo(i + 5, 14); g.stroke(); }
      g.restore();
      const x0 = PX(-0.12), y0 = PY(1.29), w = PX(0.12) - x0, h = PY(1.06) - y0;
      const gr = g.createLinearGradient(0, y0, 0, y0 + h); gr.addColorStop(0, '#8c8a90'); gr.addColorStop(1, '#2a2830');
      g.fillStyle = gr; g.fillRect(x0, y0, w, h);
      g.fillStyle = '#e9e4d8'; g.beginPath(); g.arc(x0 + w * 0.7, y0 + h * 0.3, 12, 0, 7); g.fill();
      g.fillStyle = '#141218'; g.beginPath(); g.moveTo(x0, y0 + h);
      for (let x = 0; x <= w; x += 6) g.lineTo(x0 + x, y0 + h * (0.55 + Math.sin(x * 0.09) * 0.08 + rnd() * 0.12));
      g.lineTo(x0 + w, y0 + h); g.fill();
      g.strokeStyle = BR; g.lineWidth = 2; g.strokeRect(x0, y0, w, h);
    } else if (tipo === 'pequena') {
      // logo pequeno de pichação no lado esquerdo do peito
      g.save(); g.translate(PX(0.08), PY(1.33)); g.rotate(-0.1);
      g.font = '900 15px "Arial Black", Impact, sans-serif'; g.lineWidth = 3; g.strokeStyle = BR; g.strokeText(f.estampa, 0, 0);
      g.fillStyle = fundo; g.fillText(f.estampa, 0, 0);
      g.strokeStyle = BR; g.lineWidth = 1.4; g.beginPath(); g.moveTo(-36, 11); g.quadraticCurveTo(0, 18, 38, 8); g.stroke();
      g.restore();
    } else if (tipo === 'tonal') {
      // estampa escura sobre o preto: caveira grande cinza-chumbo, quase some
      g.save(); g.translate(PX(0), PY(1.2)); g.fillStyle = 'rgba(120,124,132,0.32)';
      g.beginPath(); g.ellipse(0, -12, 46, 50, 0, 0, 7); g.fill(); g.fillRect(-28, 26, 56, 26);
      g.fillStyle = fundo; for (const sx of [-1, 1]) { g.beginPath(); g.ellipse(sx * 18, -6, 13, 15, 0, 0, 7); g.fill(); }
      g.beginPath(); g.moveTo(0, 10); g.lineTo(-6, 24); g.lineTo(6, 24); g.fill();
      g.restore();
    } else {
      const CAV = ['..WWWWW..', '.WWWWWWW.', 'WWWWWWWWW', 'WKKWWWKKW', 'WKKWKWKKW', '.WWWKWWW.', '..WWWWW..', '..W.W.W..'];
      const k = 7, x0 = PX(0) - 4.5 * k, y0 = PY(1.33);
      CAV.forEach((l, y) => [...l].forEach((ch, x) => { if (ch === 'W') { g.fillStyle = BR; g.fillRect(x0 + x * k, y0 + y * k, k, k); } }));
      g.fillStyle = BR; g.font = 'bold 22px sans-serif';
      g.fillText(f.estampa, PX(0), PY(1.13));
    }
    // desgaste da estampa (lavou muito)
    for (let i = 0; i < 260; i++) { g.fillStyle = fundo; g.globalAlpha = 0.6; g.fillRect(PX(-0.15) + rnd() * 150, PY(1.42) + rnd() * 200, 1.5, 1.5); }
    g.globalAlpha = 1;
  }

  // ── braços: u = ângulo em volta, v = ombro → punho (0,56 m)
  for (const i of [0, 1]) {
    const v0 = i ? 384 : 256, v1 = i ? 504 : 382;
    const ombroPunho = (t) => v0 + t * (v1 - v0);
    const manga = rep.manga * (0.29 / 0.56);
    g.fillStyle = pele; g.fillRect(0, v0, 512, v1 - v0);
    if (f.tatuagem && !(f.tatuagemSoUm && i === 1)) {
      // braço fechado (a textura em volta do braço estica ~7× ao longo dele)
      const r2 = semeado((f.semente ?? 3) * 3 + i);
      const yA = ombroPunho(manga), yB = ombroPunho(0.97);
      tatuar(g, 0, yA, 512, yB - yA, 7, r2, pele, !!f.tatuagemCor, 70);
    }
    if (manga > 0) {
      g.fillStyle = f.camisa ?? P.asfalto; g.fillRect(0, v0, 512, ombroPunho(manga) - v0);
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, ombroPunho(manga) - 3, 512, 3);
      if (f.bracao) {
        // brasão no ombro (farda)
        const bx = i ? 128 : 384; g.fillStyle = f.bracao; g.beginPath(); g.moveTo(bx - 14, v0 + 6); g.lineTo(bx + 14, v0 + 6); g.lineTo(bx + 14, v0 + 24); g.lineTo(bx, v0 + 32); g.lineTo(bx - 14, v0 + 24); g.closePath(); g.fill();
        g.fillStyle = "#f6c443"; g.fillRect(bx - 8, v0 + 12, 16, 3);
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4;
  return t;
}

/**
 * Rosto de foto (o jeito dos jogos de luta do PS2): a foto do integrante é
 * projetada de frente na cabeça esculpida, alinhada pelos olhos e pela boca.
 * Na largura a escala é uma só (pela distância entre os olhos); na altura
 * a parte de baixo estica até a boca da foto bater na boca da malha (as
 * fotos foram tiradas com a cabeça inclinada para a frente). A borda some
 * num degradê até a cor da pele.
 */
const FOTOS_ROSTO = {
  igor: new URL('./rostos/igor.jpg', import.meta.url).href,
  pucci: new URL('./rostos/pucci.jpg', import.meta.url).href,
  renato: new URL('./rostos/renato.jpg', import.meta.url).href,
  vocal: new URL('./rostos/vocal.jpg', import.meta.url).href,
};
const _imgRosto = {};
function imagemRosto(id) {
  if (!_imgRosto[id]) _imgRosto[id] = new Promise((ok, erro) => { const im = new Image(); im.onload = () => ok(im); im.onerror = erro; im.src = FOTOS_ROSTO[id]; });
  return _imgRosto[id];
}
function pintarRostoFoto(f, info) {
  const T = 512, c = tela(T, T), g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false; tex.anisotropy = 4;
  const fo = f.foto;
  const U = (x) => ((x - ROSTO.x0) / (ROSTO.x1 - ROSTO.x0)) * T, V = (y) => ((ROSTO.y1 - y) / (ROSTO.y1 - ROSTO.y0)) * T;
  const pxM = T / (ROSTO.x1 - ROSTO.x0), k = info.HS;
  imagemRosto(fo.id).then((im) => {
    const [eL, eR] = fo.olhos, bo = fo.boca;
    const pm = [(eL[0] + eR[0]) / 2, (eL[1] + eR[1]) / 2];
    const a = Math.atan2(eR[1] - eL[1], eR[0] - eL[0]);
    // boca da foto medida perpendicular à linha dos olhos
    const dB = (bo[0] - pm[0]) * -Math.sin(a) + (bo[1] - pm[1]) * Math.cos(a);
    const mE = [(U(info.olhos[0][0]) + U(info.olhos[1][0])) / 2, V(info.olhos[0][1])];
    const sx = (U(info.olhos[1][0]) - U(info.olhos[0][0])) / Math.hypot(eR[0] - eL[0], eR[1] - eL[1]);
    const syB = (V(info.boca[1]) - mE[1]) / dB;
    const syC = sx * (fo.testaEstica ?? 1.12);
    g.filter = fo.filtro ?? 'saturate(1.18) contrast(1.06)';
    for (const [y0, y1, sy] of [[0, mE[1], syC], [mE[1], T, syB]]) {
      g.save();
      g.beginPath(); g.rect(0, y0, T, y1 - y0 + (y0 ? 0 : 1)); g.clip();
      g.translate(mE[0], mE[1]); g.scale(sx, sy); g.rotate(-a); g.translate(-pm[0], -pm[1]);
      g.drawImage(im, 0, 0);
      g.restore();
    }
    g.filter = 'none';
    // cor: puxa a média da pele da foto (entre os olhos e a boca) para a pele da ficha, senão a borda aparece
    {
      const x0 = Math.round(mE[0] - 0.05 * k * pxM), x1 = Math.round(mE[0] + 0.05 * k * pxM);
      const y0 = Math.round(mE[1] + 0.008 * k * pxM), y1 = Math.round(V(info.boca[1]) - 0.008 * k * pxM);
      const id = g.getImageData(0, 0, T, T), d = id.data;
      let r = 0, gg = 0, b = 0, n = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const i = (y * T + x) * 4, l = d[i] + d[i + 1] + d[i + 2];
        if (d[i + 3] > 200 && l > 120) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++; }
      }
      if (n > 50) {
        const hx = parseInt((f.pele ?? '#c98a5a').slice(1), 16), q = fo.corPele ?? 0.6; // em sRGB, igual ao canvas
        const kr = 1 + ((hx >> 16) / (r / n) - 1) * q, kg = 1 + (((hx >> 8) & 255) / (gg / n) - 1) * q, kb = 1 + ((hx & 255) / (b / n) - 1) * q;
        const lim = (v) => Math.max(0.7, Math.min(1.5, v));
        const [ar, ag, ab] = [lim(kr), lim(kg), lim(kb)];
        for (let i = 0; i < d.length; i += 4) { d[i] = Math.min(255, d[i] * ar); d[i + 1] = Math.min(255, d[i + 1] * ag); d[i + 2] = Math.min(255, d[i + 2] * ab); }
        g.putImageData(id, 0, 0);
      }
    }
    // máscara: elipse do rosto com borda em degradê
    const topo = V(info.olhos[0][1] + (fo.testa ?? 0.05) * k), baixo = V(info.queixo[1] - (fo.baixo ?? 0.012) * k);
    const cy = (topo + baixo) / 2, ry = (baixo - topo) / 2, rx = (fo.largura ?? 0.068) * k * pxM;
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(fo.duro ?? 0.6, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalCompositeOperation = 'destination-in';
    g.save(); g.translate(mE[0], cy); g.scale(rx, ry); g.fillStyle = gr; g.fillRect(-1, -1, 2, 2); g.restore();
    g.globalCompositeOperation = 'source-over';
    tex.needsUpdate = true;
  }).catch(() => {});
  return tex;
}

/** Marcas do rosto novo, em branco = sem efeito (o shader multiplica pela cor da pele). */
function pintarRosto(f, info) {
  const T = ROSTO.tam, c = tela(T, T), g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, T, T);
  const ro = f.rosto ?? {};
  const k = info.HS, pv = info.PV;
  const X = (x) => ((pv[0] + (x - pv[0]) * k - ROSTO.x0) / (ROSTO.x1 - ROSTO.x0)) * T;
  const Y = (y) => ((ROSTO.y1 - (pv[1] + (y - pv[1]) * k)) / (ROSTO.y1 - ROSTO.y0)) * T;
  const mancha = (x, y, rx, ry, cor) => { const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1); gr.addColorStop(0, cor); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.save(); g.translate(X(x), Y(y)); g.scale(rx, ry); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill(); g.restore(); };
  const CF = ro.rostoComprido ?? 0, NY = ro.narizCai ?? 0;
  const SB = f.barba ? 0 : 1;
  const yB = 1.614 - CF * 0.006 + SB * 0.004, yN = 1.649 - NY + SB * 0.004;
  // rubor nas bochechas e no nariz
  if (ro.rubor) { for (const s of [-1, 1]) mancha(s * 0.05, 1.665, 16, 10, `rgba(225,120,120,${ro.rubor})`); mancha(0, yN, 8, 6, `rgba(225,120,120,${ro.rubor})`); }
  // olheira
  for (const s of [-1, 1]) mancha(s * 0.033, 1.69, 11, 5, `rgba(120,70,80,${0.25 + (ro.olheira ?? 0) * 0.3})`);
  // narinas
  for (const s of [-1, 1]) mancha(s * 0.0082, yN - 0.0095, 2.4, 1.5, 'rgba(50,18,20,.8)');
  // boca: linha entre os lábios e cantos
  g.strokeStyle = 'rgba(70,20,26,.9)'; g.lineWidth = 2; g.lineCap = 'round';
  g.beginPath(); g.moveTo(X(-0.022), Y(yB + 0.001)); g.quadraticCurveTo(X(0), Y(yB - 0.001), X(0.022), Y(yB + (ro.sorriso ?? 0) * 0.004)); g.stroke();
  // vinco nariz-boca
  g.strokeStyle = `rgba(110,50,50,${0.22 + (ro.vincos ?? 0) * 0.3})`; g.lineWidth = 2.4;
  for (const s of [-1, 1]) { g.beginPath(); g.moveTo(X(s * 0.024), Y(yN - 0.002)); g.quadraticCurveTo(X(s * 0.036), Y(1.625), X(s * 0.03), Y(1.6)); g.stroke(); }
  // rugas (pés de galinha e testa)
  if (ro.rugas) {
    g.strokeStyle = `rgba(110,50,50,${0.3 * ro.rugas})`; g.lineWidth = 1.5;
    for (const s of [-1, 1]) for (let i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(X(s * 0.055), Y(1.705 + i * 0.006)); g.lineTo(X(s * 0.068), Y(1.707 + i * 0.011)); g.stroke(); }
    for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(X(-0.045), Y(1.758 + i * 0.012)); g.quadraticCurveTo(X(0), Y(1.762 + i * 0.012), X(0.045), Y(1.758 + i * 0.012)); g.stroke(); }
  }
  // barba rala (sombra) onde não tem barba esculpida
  if (ro.sombraBarba) {
    const rnd = semeado(f.semente ?? 3);
    for (let i = 0; i < 500; i++) { const x = -0.075 + rnd() * 0.15, y = 1.56 + rnd() * 0.075; if (Math.abs(x) < 0.03 && y > 1.6) continue; g.fillStyle = `rgba(60,40,40,${0.18 * ro.sombraBarba})`; g.fillRect(X(x), Y(y), 1.4, 1.4); }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4;
  return t;
}

/**
 * Rosto pintado em alta (1024), no jeito dos lutadores de PS2: a cor já vem
 * com a luz "assada" (órbita funda, sombra embaixo do arco e da maçã, vinco
 * nariz-boca, brilho na testa, no nariz e na maçã), sobrancelha fio a fio,
 * lábio com arco de cupido, barba rala nas bordas. Junto vai um mapa de relevo
 * (R = altura dos vincos, rugas e poros; G = brilho da pele).
 * Coordenadas em metros no espaço da cabeça sem escala (a escala HS entra aqui).
 */
function pintarRostoLuta(f, info) {
  const T = 1024;
  const c = tela(T, T), g = c.getContext('2d');
  const ch = tela(T, T), h = ch.getContext('2d'); // altura
  const cb = tela(T, T), b = cb.getContext('2d'); // brilho
  const k = info.HS, pv = info.PV, m = info.med, ro = f.rosto ?? {};
  const X = (x) => ((pv[0] + (x - pv[0]) * k - ROSTO.x0) / (ROSTO.x1 - ROSTO.x0)) * T;
  const Y = (y) => ((ROSTO.y1 - (pv[1] + (y - pv[1]) * k)) / (ROSTO.y1 - ROSTO.y0)) * T;
  const SX = (d) => (d * k * T) / (ROSTO.x1 - ROSTO.x0), SY = (d) => (d * k * T) / (ROSTO.y1 - ROSTO.y0);
  const hex = (s) => { const n = parseInt(s.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  const rgba = (q, a) => `rgba(${q[0] | 0},${q[1] | 0},${q[2] | 0},${a})`;
  const pele = hex(f.pele ?? '#c98a5a');
  const lumP = (pele[0] * 0.3 + pele[1] * 0.59 + pele[2] * 0.11) / 255;
  // sombra quente (multiplica): mais funda em pele clara, para o contraste do PS2 aparecer
  const SOMBRA = [168, 118, 112], VINCO = [120, 70, 66], LUZ = [255, 236, 220];
  const pelo = hex(f.corSobr ?? f.cabelo ?? '#1d1512');
  const barbaC = hex(f.cabeloBarba ?? f.cabelo ?? '#1d1512');
  const labio = hex(f.labio ?? '#b07060');
  const rnd = semeado((f.semente ?? 7) * 13 + 5);
  const { OX, OY, yB, yN, yQ, W, NL, SB } = m;
  const LB = ro.labios ?? 1, BO = ro.bochecha ?? 0, VC = ro.vincos ?? 0;

  const mancha = (ctx, x, y, rx, ry, cor, a, modo = 'source-over', rot = 0, nucleo = 0) => {
    ctx.save();
    ctx.globalCompositeOperation = modo;
    ctx.translate(X(x), Y(y)); ctx.rotate(rot); ctx.scale(SX(rx), SY(ry));
    const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    gr.addColorStop(0, rgba(cor, a)); gr.addColorStop(nucleo, rgba(cor, a)); gr.addColorStop(1, rgba(cor, 0));
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, 0, 1, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  };
  // traço por pontos (x, y) com controle quadrático; larg em metros
  const traco = (ctx, pts, cor, a, larg, modo = 'source-over', borra = 0) => {
    ctx.save();
    ctx.globalCompositeOperation = modo;
    if (borra) ctx.filter = `blur(${borra}px)`;
    ctx.strokeStyle = rgba(cor, a); ctx.lineWidth = SX(larg); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(X(pts[0][0]), Y(pts[0][1]));
    for (let i = 1; i + 1 < pts.length; i += 2) ctx.quadraticCurveTo(X(pts[i][0]), Y(pts[i][1]), X(pts[i + 1][0]), Y(pts[i + 1][1]));
    ctx.stroke();
    ctx.restore();
  };
  const dosLados = (fn) => { fn(-1); fn(1); };

  // ── base: pele lisa (a borda do decalque some porque a base é a pele da ficha) ──
  g.fillStyle = rgba(pele, 1); g.fillRect(0, 0, T, T);
  h.fillStyle = 'rgb(128,128,128)'; h.fillRect(0, 0, T, T);
  b.fillStyle = '#000'; b.fillRect(0, 0, T, T);
  // variação leve de tom: testa mais clara, bochecha mais vermelha, mandíbula mais escura
  mancha(g, 0, 1.76, 0.07, 0.04, LUZ, 0.14, 'soft-light');
  dosLados((s) => mancha(g, s * 0.052, 1.662, 0.03, 0.025, [210, 110, 100], 0.12 + (ro.rubor ?? 0) * 0.35, 'multiply'));
  mancha(g, 0, yQ - 0.005, 0.09, 0.03, SOMBRA, 0.4, 'multiply');
  dosLados((s) => mancha(g, s * 0.08, 1.73, 0.022, 0.04, SOMBRA, 0.45, 'multiply'));
  // plano lateral do rosto: da maçã para trás escurece (o rosto "vira" ali)
  dosLados((s) => mancha(g, s * 0.1, 1.66, 0.035, 0.07, SOMBRA, 0.4, 'multiply', 0, 0.2));
  dosLados((s) => mancha(g, s * 0.064, 1.61, 0.02, 0.03, SOMBRA, 0.35, 'multiply', s * 0.5));

  // ── olhos: órbita funda, canto interno, dobra da pálpebra, olheira ──
  dosLados((s) => {
    mancha(g, s * OX, OY + 0.004, 0.026, 0.018, SOMBRA, 0.7, 'multiply', 0, 0.25);
    mancha(g, s * OX, OY + 0.012, 0.024, 0.008, VINCO, 0.35, 'multiply'); // sombra do arco caindo no olho
    mancha(g, s * 0.017, OY + 0.002, 0.007, 0.011, VINCO, 0.45, 'multiply');
    const ex = s * OX;
    traco(g, [[ex - s * 0.016, OY + 0.006], [ex, OY + 0.0115], [ex + s * 0.017, OY + 0.0065]], VINCO, 0.55, 0.0011, 'multiply', 1.5);
    traco(h, [[ex - s * 0.016, OY + 0.006], [ex, OY + 0.0115], [ex + s * 0.017, OY + 0.0065]], [40, 40, 40], 0.9, 0.0012, 'source-over', 1.5);
    traco(g, [[ex - s * 0.012, OY - 0.0105], [ex + s * 0.002, OY - 0.0135], [ex + s * 0.015, OY - 0.0095]], VINCO, 0.22 + (ro.olheira ?? 0) * 0.25, 0.0012, 'multiply', 2);
    traco(h, [[ex - s * 0.012, OY - 0.0105], [ex + s * 0.002, OY - 0.0135], [ex + s * 0.015, OY - 0.0095]], [70, 70, 70], 0.7, 0.0012, 'source-over', 2);
    // pálpebra de baixo pega um pouco de luz
    mancha(g, ex + s * 0.002, OY - 0.016, 0.014, 0.004, LUZ, 0.1, 'screen');
  });

  // ── sobrancelha fio a fio sobre o arco ──
  const sb = ro.sobr ?? {};
  const se = sb.esp ?? 1, si = sb.cai ?? 0, sa = sb.arco ?? 0, so = sb.sobe ?? 0;
  dosLados((s) => {
    const p0 = [0.0145, 1.7215 - si * 0.004], p1 = [0.04, 1.7305 + sa * 0.003], p2 = [0.064, 1.7235 - sa * 0.002 + so * 0.004];
    const em = (t) => [(1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p2[0], (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p2[1]];
    // sombra do volume da sobrancelha (o pelo escurece a pele embaixo)
    for (let i = 0; i <= 14; i++) { const t = i / 14, [x, y] = em(t); mancha(g, s * x, y + 0.0005, 0.0062, 0.0048 * se * (1.15 - t * 0.6), pelo, 0.4, 'multiply', 0, 0.3); }
    const n = Math.round(520 * se);
    g.save(); g.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const t = Math.pow(rnd(), 0.85), [x, y] = em(t);
      const larg = (0.0075 - t * 0.0042) * se;
      const off = (rnd() - 0.42) * larg;
      const ang = (t < 0.22 ? 1.15 - t * 2.2 : 0.42 - t * 0.38) + (rnd() - 0.5) * 0.35; // começo em pé, ponta deitada
      const L = 0.0032 + rnd() * 0.0028;
      const x0 = s * x, y0 = y + off;
      const x1 = x0 + s * Math.cos(ang) * L, y1 = y0 + Math.sin(ang) * L * 0.75;
      g.strokeStyle = rgba(pelo.map((v) => v * (0.6 + rnd() * 0.5)), 0.6 + rnd() * 0.4);
      g.lineWidth = SX(0.00045 + rnd() * 0.00025);
      g.beginPath(); g.moveTo(X(x0), Y(y0)); g.lineTo(X(x1), Y(y1)); g.stroke();
      h.strokeStyle = 'rgba(200,200,200,.5)'; h.lineWidth = SX(0.0004);
      h.beginPath(); h.moveTo(X(x0), Y(y0)); h.lineTo(X(x1), Y(y1)); h.stroke();
    }
    g.restore();
    // luz em cima do arco (o osso salta)
    mancha(g, s * 0.036, 1.741, 0.02, 0.006, LUZ, 0.16, 'screen');
  });

  // ── nariz: laterais na sombra, dorso e ponta na luz, asa marcada, narinas ──
  const yDor = (1.716 + yN) / 2;
  dosLados((s) => {
    mancha(g, s * 0.0118 * NL, yDor + 0.004, 0.0058, 0.028, SOMBRA, 0.5, 'multiply');
    traco(g, [[s * 0.02 * NL, yN + 0.002], [s * 0.0215 * NL, yN - 0.006], [s * 0.014 * NL, yN - 0.0095]], VINCO, 0.35, 0.001, 'multiply', 2);
    traco(h, [[s * 0.0215 * NL, yN + 0.004], [s * 0.0225 * NL, yN - 0.006], [s * 0.012 * NL, yN - 0.0098]], [30, 30, 30], 0.9, 0.0012, 'source-over', 1.5);
    g.save(); g.fillStyle = rgba([45, 18, 18], 0.88);
    g.translate(X(s * 0.0083 * NL), Y(yN - 0.0098)); g.rotate(-s * 0.35); g.scale(SX(0.0036 * NL), SY(0.0019));
    g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.fill(); g.restore();
  });
  mancha(g, 0, yDor + 0.006, 0.003, 0.024, LUZ, 0.26, 'screen');
  mancha(g, 0, yN + 0.002, 0.0055, 0.0045, LUZ, 0.34, 'screen');
  mancha(g, 0, yN - 0.0135, 0.014, 0.0038, VINCO, 0.45, 'multiply');

  // ── maçã e bochecha: luz no osso, cava embaixo ──
  dosLados((s) => {
    mancha(g, s * 0.058 * W, 1.694, 0.022, 0.01, LUZ, 0.08, 'screen', -s * 0.25);
    mancha(g, s * 0.056 * W, 1.652, 0.026, 0.016, SOMBRA, 0.1 + Math.max(0, 0.35 - BO) * 0.2, 'multiply', s * 0.3);
  });

  // ── vinco nariz-boca ──
  dosLados((s) => {
    const p = [[s * 0.021 * NL, yN - 0.002], [s * 0.031, yB + 0.004], [s * 0.029, yB - 0.006]];
    traco(g, p, VINCO, 0.22 + VC * 0.25, 0.0014, 'multiply', 3);
    traco(g, p.map(([x, y]) => [x + s * 0.003, y]), LUZ, 0.12, 0.0024, 'screen', 3);
    traco(h, p, [40, 40, 40], 0.6 + VC * 0.3, 0.0016, 'source-over', 2.5);
  });

  // ── boca: arco de cupido, lábio de baixo cheio, linha e cantos ──
  const sorr = (ro.sorriso ?? 0) * 0.003 - 0.0012; // padrão: canto levemente para baixo (cara fechada)
  const cl = 0.019, cr = 0.019;
  g.save();
  g.fillStyle = rgba(labio, 0.82);
  g.beginPath();
  g.moveTo(X(-cl), Y(yB + sorr));
  g.quadraticCurveTo(X(-0.012), Y(yB + 0.0064 * LB), X(-0.0052), Y(yB + 0.0084 * LB));
  g.quadraticCurveTo(X(0), Y(yB + 0.0066 * LB), X(0.0052), Y(yB + 0.0084 * LB));
  g.quadraticCurveTo(X(0.012), Y(yB + 0.0064 * LB), X(cr), Y(yB + sorr));
  g.quadraticCurveTo(X(0.01), Y(yB - 0.0108 * LB), X(0), Y(yB - 0.0108 * LB));
  g.quadraticCurveTo(X(-0.01), Y(yB - 0.0108 * LB), X(-cl), Y(yB + sorr));
  g.fill();
  g.restore();
  mancha(g, 0, yB + 0.004, 0.017, 0.0045, VINCO, 0.3, 'multiply');   // lábio de cima mais escuro (vira para baixo)
  mancha(g, 0, yB - 0.0055, 0.011, 0.0035, LUZ, 0.26, 'screen');      // brilho do lábio de baixo
  traco(g, [[-cl - 0.001, yB + sorr - 0.0004], [0, yB - 0.0006], [cr + 0.001, yB + sorr - 0.0004]], [50, 18, 20], 0.85, 0.0009, 'source-over', 0.8);
  traco(h, [[-cl, yB + sorr], [0, yB - 0.0006], [cr, yB + sorr]], [20, 20, 20], 1, 0.0012, 'source-over', 1);
  dosLados((s) => mancha(g, s * (cl + 0.0015), yB + sorr - 0.001, 0.003, 0.003, VINCO, 0.5, 'multiply'));
  // filtro (sulco do lábio de cima) e sombra embaixo do lábio de baixo
  dosLados((s) => traco(g, [[s * 0.0038, yN - 0.012], [s * 0.0044, (yN + yB) / 2], [s * 0.0054, yB + 0.0078 * LB]], VINCO, 0.18, 0.0009, 'multiply', 1.5));
  mancha(g, 0, (yN + yB) / 2 - 0.002, 0.003, 0.006, LUZ, 0.1, 'screen');
  mancha(g, 0, yB - 0.0148 * LB, 0.013, 0.0036, VINCO, 0.4, 'multiply');
  // fiozinhos verticais no lábio (relevo)
  for (let i = 0; i < 40; i++) { const x = (rnd() - 0.5) * 0.032, y = yB + (rnd() < 0.5 ? 1 : -1) * (0.002 + rnd() * 0.005); traco(h, [[x, y + 0.0015], [x, y], [x + 0.0003, y - 0.0015]], [100, 100, 100], 0.5, 0.0003); }

  // ── queixo e testa ──
  mancha(g, 0, yQ + 0.006, 0.012, 0.008, LUZ, 0.16, 'screen');
  mancha(g, 0, 1.762, 0.032, 0.02, LUZ, 0.18, 'screen');
  if (ro.rugas) {
    // testa: vincos curtos, tortos e quebrados (nada de risco de régua)
    for (let i = 0; i < 3; i++) {
      const y = 1.757 + i * 0.0105;
      for (let n = 0; n < 4; n++) {
        const x0 = -0.04 + n * 0.02 + (rnd() - 0.5) * 0.006, x1 = x0 + 0.012 + rnd() * 0.008;
        const ym = y + 0.0025 - Math.abs((x0 + x1) / 2) * 0.05 + (rnd() - 0.5) * 0.0015;
        const p = [[x0, y + (rnd() - 0.5) * 0.001 - Math.abs(x0) * 0.05], [(x0 + x1) / 2, ym], [x1, y + (rnd() - 0.5) * 0.001 - Math.abs(x1) * 0.05]];
        const a = (0.08 + rnd() * 0.1) * ro.rugas;
        traco(g, p, VINCO, a, 0.0008, 'multiply', 2);
        traco(h, p, [95, 95, 95], 0.5 * ro.rugas, 0.0008, 'source-over', 2);
      }
    }
    dosLados((s) => { for (let i = -1; i <= 1; i++) { const p = [[s * 0.053, OY + i * 0.003], [s * 0.056, OY + i * 0.0042], [s * 0.059, OY + i * 0.0058]]; traco(g, p, VINCO, 0.14 * ro.rugas, 0.0006, 'multiply', 1.2); traco(h, p, [70, 70, 70], 0.7, 0.0007, 'source-over', 1.2); } });
  }

  // ── barba rala: sombra azulada + pontos de pelo; com barba esculpida, só a borda (some a quina dura) ──
  const pontoPelo = (x, y, a) => {
    g.fillStyle = rgba(barbaC, a);
    const ang = rnd() * 0.6 - 0.3 - Math.PI / 2;
    const L = 0.0006 + rnd() * 0.0006;
    g.beginPath(); g.moveTo(X(x), Y(y)); g.lineTo(X(x + Math.cos(ang) * L), Y(y + Math.sin(ang) * L));
    g.strokeStyle = rgba(barbaC, a); g.lineWidth = SX(0.00035); g.stroke();
  };
  const naBoca = (x, y) => Math.abs(x) < 0.021 && y < yB + 0.009 && y > yB - 0.012;
  if (ro.sombraBarba) {
    const sbA = ro.sombraBarba;
    mancha(g, 0, (yB + yQ) / 2, 0.075, 0.045, [150, 150, 165], 0.32 * sbA, 'multiply', 0, 0.4);
    mancha(g, 0, yB + 0.012, 0.022, 0.006, [150, 150, 165], 0.3 * sbA, 'multiply');
    g.save(); g.lineCap = 'round';
    for (let i = 0; i < 9000 * sbA; i++) {
      const x = (rnd() - 0.5) * 0.17, y = yQ - 0.03 + rnd() * (yN - 0.012 - yQ + 0.03);
      if (naBoca(x, y)) continue;
      const linha = 1.615 + Math.abs(x) * 0.62; // não sobe na maçã
      if (y > linha && Math.abs(x) > 0.024) continue;
      pontoPelo(x, y, 0.12 + rnd() * 0.2 * sbA);
    }
    g.restore();
  }
  if (f.barba) {
    const bd = ro.barba ?? {};
    const [x0, y0] = bd.canto ?? [0.03, 1.624], [x1, y1] = bd.costeleta ?? [0.092, 1.69];
    g.save(); g.lineCap = 'round';
    for (let i = 0; i < 7000; i++) {
      const ax = x0 + rnd() * (x1 - x0 + 0.006), yl = y0 + ((ax - x0) / (x1 - x0)) * (y1 - y0);
      const d = Math.pow(rnd(), 1.6) * 0.012;
      const s = rnd() < 0.5 ? -1 : 1;
      pontoPelo(s * ax, yl + d, 0.35 * (1 - d / 0.012) + 0.05);
    }
    // bigode: sombra no lábio de cima, entre o nariz e o pelo esculpido
    mancha(g, 0, yB + 0.012, 0.024, 0.006, barbaC, 0.35, 'multiply');
    g.restore();
  }

  // ── poros e manchinhas ──
  for (let i = 0; i < 14000; i++) {
    const x = (rnd() - 0.5) * 0.2, y = 1.55 + rnd() * 0.25;
    const v = 100 + rnd() * 56;
    h.fillStyle = `rgba(${v | 0},${v | 0},${v | 0},.5)`;
    h.fillRect(X(x), Y(y), 1.6, 1.6);
    if (i % 3 === 0) { g.fillStyle = rnd() < 0.5 ? rgba(VINCO, 0.05) : rgba(LUZ, 0.05); g.fillRect(X(x), Y(y), 2, 2); }
  }
  if (lumP > 0.62) for (let i = 0; i < 70; i++) { const x = (rnd() - 0.5) * 0.12, y = 1.64 + rnd() * 0.1; mancha(g, x, y, 0.0012, 0.0012, [150, 90, 70], 0.25, 'multiply'); } // sardinha em pele clara

  // ── brilho (oleosidade do PS2): testa, dorso e ponta do nariz, maçã, lábio de baixo, queixo ──
  const B = [255, 255, 255];
  mancha(b, 0, 1.765, 0.03, 0.018, B, 0.55);
  mancha(b, 0, yDor + 0.004, 0.0045, 0.026, B, 0.75);
  mancha(b, 0, yN + 0.002, 0.007, 0.006, B, 0.9);
  dosLados((s) => mancha(b, s * 0.058 * W, 1.692, 0.018, 0.009, B, 0.2));
  mancha(b, 0, yB - 0.005, 0.013, 0.004, B, 0.75);
  mancha(b, 0, yB + 0.005, 0.013, 0.003, B, 0.35);
  mancha(b, 0, yQ + 0.006, 0.011, 0.007, B, 0.35);

  // junta altura (R) e brilho (G)
  const dh = h.getImageData(0, 0, T, T), db = b.getImageData(0, 0, T, T);
  for (let i = 0; i < dh.data.length; i += 4) { dh.data[i + 1] = db.data[i]; dh.data[i + 2] = 0; dh.data[i + 3] = 255; }
  h.putImageData(dh, 0, 0);

  const cor = new THREE.CanvasTexture(c);
  cor.colorSpace = THREE.SRGBColorSpace; cor.flipY = false; cor.anisotropy = 8;
  const relevo = new THREE.CanvasTexture(ch);
  relevo.flipY = false; relevo.anisotropy = 8;
  return { cor, relevo };
}

function pintarBone(semente) {
  const c = tela(128, 64), g = c.getContext('2d');
  const cores = [P.neon_rosa, P.amarelo, P.ceu, P.neon_verde, P.laranja, P.neon_roxo];
  g.fillStyle = '#1b1726'; g.fillRect(0, 0, 128, 64);
  let s = semente;
  for (let i = 0; i < 70; i++) {
    s = (s * 16807) % 2147483647;
    g.fillStyle = cores[s % cores.length];
    const x = (s % 1280) / 10, y = ((s >> 4) % 640) / 10;
    g.beginPath(); g.arc(x, y, 2 + (s % 4), 0, 7); g.fill();
  }
  return texturaDe(c, true);
}

// ─── Esqueleto e pose ─────────────────────────────────────


/** Índices do vetor de pose. */
export const IX = { hx: 0, hy: 1, hz: 2, lean: 3, twist: 4, roll: 5, hp: 6, hyaw: 7, spin: 8, tilt: 9, lift: 10, RH: 11, LH: 14, RF: 17, LF: 20, pv: 23 };
export const NPOSE = 24;

export function pose(o, base) {
  const p = base ? Float32Array.from(base) : new Float32Array(NPOSE);
  for (const k in o) {
    const i = IX[k];
    if (i === undefined) continue;
    const v = o[k];
    if (Array.isArray(v)) { p[i] = v[0]; p[i + 1] = v[1]; p[i + 2] = v[2]; } else p[i] = v;
  }
  return p;
}
export function misturarPose(a, b, t, out) {
  for (let i = 0; i < NPOSE; i++) out[i] = a[i] + (b[i] - a[i]) * t;
  return out;
}

export const POSE_PARADO = pose({ RH: [-0.25, 0.86, 0.04], LH: [0.25, 0.86, 0.04], RF: [-0.11, 0.08, 0], LF: [0.11, 0.08, 0] });
// guarda de lutador: base larga, joelho dobrado, punho da frente na altura do queixo
export const POSE_GUARDA = pose({
  hy: -0.12, lean: 0.16, twist: -0.42, hp: 0.05,
  RH: [-0.15, 1.1, 0.27], LH: [0.07, 1.15, 0.44], RF: [-0.21, 0.08, -0.22], LF: [0.18, 0.08, 0.22],
});

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _p = new THREE.Vector3(), _q = new THREE.Quaternion();
const CIMA = new THREE.Vector3(0, 1, 0), FRENTE = new THREE.Vector3(0, 0, 1);

/** IK de dois ossos: a partir do ombro/quadril S, alvo T, comprimentos a e b, dica de cotovelo/joelho. */
function ik2(S, T, a, b, dica, outJ, outT) {
  _v.subVectors(T, S);
  let d = _v.length();
  const dir = _v.multiplyScalar(1 / (d || 1));
  d = Math.min(Math.max(d, Math.abs(a - b) + 1e-3), a + b - 1e-3);
  const cosA = (a * a + d * d - b * b) / (2 * a * d);
  const ang = Math.acos(Math.max(-1, Math.min(1, cosA)));
  _w.copy(dica).addScaledVector(dir, -dica.dot(dir));
  if (_w.lengthSq() < 1e-6) _w.set(0, -1, 0).addScaledVector(dir, -dir.y);
  _w.normalize();
  outJ.copy(S).addScaledVector(dir, Math.cos(ang) * a).addScaledVector(_w, Math.sin(ang) * a);
  outT.copy(S).addScaledVector(dir, d);
}

function orientar(mesh, de, para) {
  _p.subVectors(para, de);
  const len = _p.length() || 1e-4;
  mesh.position.copy(de);
  mesh.quaternion.setFromUnitVectors(CIMA, _p.multiplyScalar(1 / len));
}

// ─── Montagem ─────────────────────────────────────────────

/**
 * Ficha de um boneco: cores e corpo. Todos os campos são opcionais.
 * pele, cabelo, camisa, calca, sapato; estilo: careca|bone|boneCurto|cabelao|quepe|capacete|papelao;
 * barba, bigode, alargador, gordo, magro, largo, musculoso, bermuda, meia, tatuagem, regata, escala.
 */// ─── Boné: copa em gomos (torneada) e aba curva ───────────

const COPA_BONE = (() => {
  const pts = [[1.0, 0], [1.0, 0.18], [0.97, 0.42], [0.9, 0.62], [0.77, 0.8], [0.58, 0.93], [0.33, 0.99], [0.001, 1.0]].map(([x, y]) => new THREE.Vector2(x, y));
  const g = new THREE.LatheGeometry(pts, 36);
  g.computeVertexNormals();
  return g;
})();
const ABA_BONE = (() => {
  const sh = new THREE.Shape();
  const R = 0.125, L = 0.11;
  sh.moveTo(-0.1, 0);
  for (let i = 0; i <= 16; i++) { const a = Math.PI + (i / 16) * Math.PI; sh.lineTo(Math.cos(a) * 0.1, -Math.sin(a) * L * (0.6 + 0.4 * Math.sin((i / 16) * Math.PI))); }
  sh.lineTo(0.1, 0);
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2, curveSegments: 8 });
  g.rotateX(Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setY(i, p.getY(i) - 1.6 * x * x); }
  g.computeVertexNormals();
  void R;
  return g;
})();
const COPA_ALTA = (() => {
  const pts = [[1.0, 0], [1.0, 0.25], [0.985, 0.5], [0.95, 0.7], [0.86, 0.87], [0.66, 0.97], [0.36, 1.0], [0.001, 1.01]].map(([x, y]) => new THREE.Vector2(x, y));
  const g = new THREE.LatheGeometry(pts, 40);
  // painel da frente alto e reto (boné estruturado), atrás mais baixo
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const z = p.getZ(i), y = p.getY(i); p.setY(i, y * (1 + 0.16 * z)); if (z > 0) p.setZ(i, z * (1 - 0.1 * y * y)); }
  g.computeVertexNormals();
  return g;
})();
const ABA_CURVA = (() => {
  const sh = new THREE.Shape();
  const L = 0.125;
  sh.moveTo(-0.104, 0);
  for (let i = 0; i <= 18; i++) { const a = Math.PI + (i / 18) * Math.PI; sh.lineTo(Math.cos(a) * 0.104, -Math.sin(a) * L * (0.66 + 0.34 * Math.sin((i / 18) * Math.PI))); }
  sh.lineTo(0.104, 0);
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.01, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2, curveSegments: 8 });
  g.rotateX(Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, p.getY(i) - 1.5 * x * x - 0.12 * z * z); }
  g.computeVertexNormals();
  return g;
})();
const ABA_RETA = (() => {
  const sh = new THREE.Shape();
  const L = 0.125;
  sh.moveTo(-0.105, 0);
  for (let i = 0; i <= 18; i++) { const a = Math.PI + (i / 18) * Math.PI; sh.lineTo(Math.cos(a) * 0.105, -Math.sin(a) * L * (0.72 + 0.28 * Math.sin((i / 18) * Math.PI))); }
  sh.lineTo(0.105, 0);
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.01, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2, curveSegments: 8 });
  g.rotateX(Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setY(i, p.getY(i) - 0.25 * x * x); }
  // UV de cima a baixo para a cor por baixo da aba
  const uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5, p.getY(i) > -0.006 ? 1 : 0);
  g.computeVertexNormals();
  return g;
})();
function texturaAbaReta(baixo) {
  const c = tela(4, 32), g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 4, 16);
  g.fillStyle = baixo ?? '#ffffff'; g.fillRect(0, 16, 4, 16);
  return texturaDe(c);
}
const ESF_OLHO = new THREE.SphereGeometry(1, 28, 18);
const cacheOlho = new Map();
/** Globo ocular: esclera, íris com borda escura e pupila (u = 0,25 olha para +Z). */
function texturaOlho(iris) {
  if (cacheOlho.has(iris)) return cacheOlho.get(iris);
  const c = tela(256, 128), g = c.getContext('2d');
  g.fillStyle = REALISTA ? '#d2c6b9' : '#d6cdc1'; g.fillRect(0, 0, 256, 128);
  const cx = 64, cy = 64, R = REALISTA ? 18.5 : 21;
  if (REALISTA) {
    // esclera: cantos rosados e escuros, sombra da pálpebra de cima (olho de verdade não é branco chapado)
    const gc = g.createRadialGradient(cx, cy, 10, cx, cy, 64);
    gc.addColorStop(0, 'rgba(0,0,0,0)'); gc.addColorStop(0.55, 'rgba(150,80,75,.18)'); gc.addColorStop(1, 'rgba(90,40,40,.5)');
    g.fillStyle = gc; g.fillRect(0, 0, 256, 128);
    const gs = g.createLinearGradient(0, 30, 0, 62);
    gs.addColorStop(0, 'rgba(40,20,20,.55)'); gs.addColorStop(1, 'rgba(40,20,20,0)');
    g.fillStyle = gs; g.fillRect(0, 0, 256, 64);
  }
  const ci = new THREE.Color(iris);
  const esc = '#' + ci.clone().multiplyScalar(0.45).getHexString();
  const gr = g.createRadialGradient(cx, cy, 3, cx, cy, R);
  gr.addColorStop(0, '#' + ci.clone().multiplyScalar(1.15).getHexString()); gr.addColorStop(0.75, iris); gr.addColorStop(1, esc);
  g.fillStyle = gr; g.beginPath(); g.ellipse(cx, cy, R, R, 0, 0, 7); g.fill();
  g.strokeStyle = 'rgba(10,6,8,.8)'; g.lineWidth = 2.5; g.stroke();
  g.fillStyle = '#0a0707'; g.beginPath(); g.ellipse(cx, cy, 8.5, 8.5, 0, 0, 7); g.fill();
  if (REALISTA) {
    // fibras da íris e sombra da pálpebra por cima
    for (let i = 0; i < 48; i++) { const t = (i / 48) * Math.PI * 2; g.strokeStyle = `rgba(${i % 2 ? '255,240,220' : '0,0,0'},.12)`; g.lineWidth = 1; g.beginPath(); g.moveTo(cx + Math.cos(t) * 9, cy + Math.sin(t) * 9); g.lineTo(cx + Math.cos(t) * (R - 2), cy + Math.sin(t) * (R - 2)); g.stroke(); }
    const gi = g.createLinearGradient(0, cy - R, 0, cy);
    gi.addColorStop(0, 'rgba(0,0,0,.5)'); gi.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gi; g.beginPath(); g.ellipse(cx, cy, R, R, 0, 0, 7); g.fill();
  }
  g.fillStyle = REALISTA ? 'rgba(255,255,255,.6)' : 'rgba(255,255,255,.75)'; g.beginPath(); g.ellipse(cx - 6, cy - 7, REALISTA ? 2.2 : 3, REALISTA ? 2.2 : 3, 0, 0, 7); g.fill();
  const t = texturaDe(c);
  cacheOlho.set(iris, t);
  return t;
}
/** Pálpebra: pele com a linha dos cílios na borda (de cima: grossa; de baixo: fina). */
function texturaPalpebra(pele, cima, tom = 0.92) {
  const c = tela(4, 64), g = c.getContext('2d');
  const p = new THREE.Color(pele).multiplyScalar(tom);
  g.fillStyle = '#' + p.getHexString(); g.fillRect(0, 0, 4, 64);
  if (cima) {
    g.fillStyle = 'rgba(70,30,30,.35)'; g.fillRect(0, 26, 4, 3); // dobra
    g.fillStyle = '#140c0e'; g.fillRect(0, 54, 4, 10);
  } else {
    g.fillStyle = 'rgba(40,20,22,.65)'; g.fillRect(0, 0, 4, 5);
  }
  return texturaDe(c);
}
/** Estampa da copa do boné (u = 0 é a frente). */
function pintarEstampaBone(tipo) {
  const c = tela(512, 128), g = c.getContext('2d');
  g.fillStyle = '#17141c'; g.fillRect(0, 0, 512, 128);
  g.strokeStyle = 'rgba(255,255,255,.06)'; g.lineWidth = 2;
  for (let i = 0; i < 6; i++) { const x = (i / 6) * 512 + 43; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 128); g.stroke(); }
  const frente = (fn) => { for (const x0 of [0, 512]) { g.save(); g.translate(x0, 0); fn(); g.restore(); } };
  if (tipo === 'emblema') {
    // emblema prateado redondo com um "E" (Escombro)
    frente(() => {
      g.fillStyle = '#b9b6b0'; g.beginPath(); g.arc(0, 62, 22, 0, 7); g.fill();
      g.fillStyle = '#17141c'; g.beginPath(); g.arc(0, 62, 17, 0, 7); g.fill();
      g.fillStyle = '#e8e4dc'; g.fillRect(-8, 50, 16, 5); g.fillRect(-8, 59, 13, 5); g.fillRect(-8, 68, 16, 5); g.fillRect(-8, 50, 5, 23);
    });
  } else if (tipo === 'verde') {
    // bicho verde abstrato na frente e rabiscos brancos nos lados
    frente(() => {
      g.fillStyle = '#3fae4a'; g.beginPath(); g.ellipse(0, 64, 30, 24, 0.2, 0, 7); g.fill();
      g.beginPath(); g.ellipse(-22, 44, 10, 16, -0.6, 0, 7); g.fill(); g.beginPath(); g.ellipse(24, 48, 9, 14, 0.7, 0, 7); g.fill();
      g.fillStyle = '#1f6b2a'; g.beginPath(); g.ellipse(-8, 62, 6, 4, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(9, 62, 6, 4, 0, 0, 7); g.fill();
      g.fillStyle = '#d6353f'; g.fillRect(-26, 94, 52, 4);
    });
    g.strokeStyle = '#e8e4dc'; g.lineWidth = 3;
    for (const x of [70, 100, 410, 440]) { g.beginPath(); g.moveTo(x, 54); g.lineTo(x + 8, 74); g.lineTo(x + 14, 56); g.stroke(); }
  }
  const t = texturaDe(c);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

let GOMOS = null;
function texturaGomos() {
  if (GOMOS) return GOMOS;
  const c = tela(256, 64), g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 256, 64);
  g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 2;
  for (let i = 0; i < 6; i++) { const x = (i / 6) * 256; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 64); g.stroke(); }
  g.fillStyle = 'rgba(0,0,0,.18)'; for (let i = 0; i < 6; i++) g.fillRect((i / 6) * 256 + 6, 0, 2, 64);
  GOMOS = new THREE.CanvasTexture(c); GOMOS.colorSpace = THREE.SRGBColorSpace;
  return GOMOS;
}

const CHAVES = ['rosto', 'camisaLarga', 'meiaTopo', 'braco', 'pernas', 'gordo', 'gordura', 'musculo', 'peitao', 'manga', 'magro', 'largo', 'musculoso', 'barba', 'barbaLonga', 'bigode', 'cabelao', 'estilo', 'bermuda', 'meia', 'bota', 'colete', 'regata', 'mangaLonga', 'camisaPraFora', 'luva', 'cinto', 'resolucao'];
export const chaveDe = (f) => CHAVES.map((k) => String(f[k] ?? '')).join('|');
/** Esculpe a malha antes da hora (tela de carregamento), sem montar o boneco. */
export function aquecer(f) {
  if (malhaDe(f)) return; // malha de verdade: não há o que esculpir
  geometriaDe(modeloDe(f).modelo, chaveDe(f), f.resolucao ?? 0.0155);
  if (f.rosto) geometriaDe(modeloCabeca(f).modelo, chaveCabeca(f), RES_CABECA);
}
const RES_CABECA = 0.0036; // mais fina: a superfície do rosto fica lisa (sem calombo de grade)
/** O que esculpir para um boneco (para o worker): corpo e, se tiver, cabeça. */
/** Carrega as malhas de verdade das fichas que têm uma (com ?corpo=antigo, não faz nada). */
export async function prepararMalhas(fichas) {
  if (!USAR_MALHA) return;
  await Promise.all(fichas.filter((f) => f.malha && temMalha(f.malha)).map(async (f) => {
    try { f.malhaPronta = PRONTAS[f.malha] = await carregarMalha(f.malha); } catch (e) { console.warn('malha', f.malha, e); }
  }));
}
// malhas já carregadas, por id: o policial ganha uma ficha nova a cada um que nasce (fichaPolicia), então a malha
// carregada na tela de preparo fica aqui e não só na ficha usada para carregar
const PRONTAS = {};
const malhaDe = (f) => f.malhaPronta ?? (USAR_MALHA && f.malha ? PRONTAS[f.malha] : null) ?? null;
export function tarefasDe(f) {
  // quem tem malha de verdade não precisa do corpo esculpido (se a malha falhar ao carregar, o boneco esculpe na hora)
  if (USAR_MALHA && f.malha && temMalha(f.malha)) return [];
  const t = [{ chave: chaveDe(f), tipo: 'corpo', f, h: f.resolucao ?? 0.0155 }];
  if (f.rosto) t.push({ chave: chaveCabeca(f), tipo: 'cabeca', f, h: RES_CABECA });
  return t;
}
const chaveCabeca = (f) => 'cab|' + JSON.stringify([f.rosto, !!f.barba, !!f.cabelao, f.estilo, !!f.tatuagemCabeca, !!(REALISTA && f.foto), !!f.pintado]);

// ─── Boneco esculpido + esqueleto ─────────────────────────

const _hc = new THREE.Vector3(), _a3 = new THREE.Vector3(), _b3 = new THREE.Vector3(), _c3 = new THREE.Vector3();
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _qc = new THREE.Quaternion(), _qd = new THREE.Quaternion(), _qe = new THREE.Quaternion(), _qf = new THREE.Quaternion();
const TORCE_MAX = 1.9; // giro máximo do punho em volta do antebraço (rad): mais que isso o pulso torce feio
const _m4 = new THREE.Matrix4(), _um = new THREE.Vector3(1, 1, 1);
const _X = new THREE.Vector3(), _Y = new THREE.Vector3(), _Z = new THREE.Vector3();
const DICA_BRACO = new THREE.Vector3(0, 0, 1), DICA_PERNA = new THREE.Vector3(0, 0, -1);
const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);

/** Quaternion do referencial de um osso de membro: Y ao longo do osso, X normal ao plano da dobra. */
function referencial(cima, baixo, dica, out, ladoOut) {
  _X.crossVectors(cima, baixo);
  if (_X.lengthSq() < 0.0025) _X.crossVectors(cima, dica);
  _X.normalize();
  if (ladoOut) ladoOut.copy(_X);
  _Z.crossVectors(_X, cima).normalize();
  _m4.makeBasis(_X, cima, _Z);
  return out.setFromRotationMatrix(_m4);
}
function referencialLado(eixo, lado, out) {
  _X.copy(lado).addScaledVector(eixo, -lado.dot(eixo)).normalize();
  _Z.crossVectors(_X, eixo).normalize();
  _m4.makeBasis(_X, eixo, _Z);
  return out.setFromRotationMatrix(_m4);
}

const PALETA_REG = (f) => ({
  pele: f.pele ?? '#c98a5a', camisa: f.camisa ?? P.asfalto, calca: f.calca ?? P.asfalto, sapato: f.sapato ?? P.noite,
  sola: f.sola ?? P.papel, cabelo: f.cabelo ?? P.noite, barba: f.cabeloBarba ?? f.cabelo ?? P.noite, meia: f.corMeia ?? P.branco,
  cinto: f.corCinto ?? P.noite, colete: f.colete ?? P.noite, luva: f.luva ?? P.noite, bone: f.cobertura ?? P.noite,
  labio: '#' + new THREE.Color(f.pele ?? '#e9a77c').lerp(new THREE.Color(f.labio ?? '#b0605a'), 0.55).getHexString(),
  sobr: f.corSobr ?? f.cabeloBarba ?? f.cabelo ?? P.noite, barba2: f.cabeloBarba2 ?? f.cabeloBarba ?? f.cabelo ?? P.noite, tinta: '#272238',
});

/**
 * Bonecos realistas (referência: os jogos de briga e de rua do PS2): luz lisa
 * no lugar do degrau de desenho, sem contorno preto, cabeça e mão em proporção
 * de gente (cabeça ~1/7 da altura). Custa o mesmo que antes: só material e
 * escala de osso, nada de malha nova.
 */
export const REALISTA = true;
const ESC_CABECA = REALISTA ? 0.84 : 1;
const ESC_MAO = REALISTA ? 0.8 : 1;

export class Boneco {
  constructor(f) {
    this.f = f;
    // a malha já sai do Blender na altura de cada um (Renato 1,66, Lingão 1,77, Henrique 1,88, Jota 1,92): escalaMalha
    const MM = malhaDe(f);
    const s = this.s = (MM && f.escalaMalha != null) ? f.escalaMalha : f.escala ?? 1;
    this.grupo = new THREE.Group();
    this.tilt = new THREE.Group();
    this.grupo.add(this.tilt);
    // base: o modelo tem os pés abaixo do chão (pernas de anime); sobe PY
    this.base = new THREE.Group();
    this.tilt.add(this.base);
    this.flash = { value: 0 };
    this.some = { value: 0 };
    this.mats = [];
    // malha de verdade (padrão; ?corpo=antigo volta ao esculpido): geometria, texturas e juntas vêm do Blender; o resto (ossos, poses) é o mesmo
    this.malha = MM;
    const { modelo, rep } = MM ? { modelo: null, rep: repDaMalha(MM.info) } : modeloDe(f);
    this.rep = rep;
    this.base.position.y = rep.PY;
    let geo, mat;
    if (MM) {
      geo = MM.geo;
      mat = MM.info.partes.map((pt) => {
        const m = matToon('#ffffff', { map: MM.tex[pt.textura] ?? null, liso: true, rim: pt.rim ?? 0.12, rimCor: pt.rimCor, flash: this.flash, some: this.some, aspereza: pt.aspereza ?? 0.7, transp: !!pt.transp });
        if (pt.cor) m.color.set(pt.cor);
        // policiais: a mesma malha em várias peles (tinge a textura da pele da cor da ficha) e óculos só em alguns
        if (pt.parte === 'pele' && f.tintaPele && MM.info.peleBase) {
          const a = _cA.set(f.tintaPele), b = _cB.set(MM.info.peleBase);
          m.color.setRGB(a.r / b.r, a.g / b.g, a.b / b.b);
        }
        if (pt.parte === 'oculos' && f.oculos === false) m.visible = false;
        if (MM.tex[pt.normal]) { m.normalMap = MM.tex[pt.normal]; m.normalScale.setScalar(pt.normalForca ?? 1); }
        if (pt.metal) m.metalness = pt.metal;
        if (pt.duplo) m.side = THREE.DoubleSide; // pano sem espessura: o avesso aparece na barra
        if (pt.transp) { m.alphaTest = 0.4; m.transparent = false; m.side = THREE.DoubleSide; }
        this.mats.push(m);
        return m;
      });
    } else {
    const base = geometriaDe(modelo, chaveDe(f), f.resolucao ?? 0.0155);
    // geometria da instância: compartilha tudo menos a cor por vértice
    geo = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'uv', 'decal', 'marg', 'cil', 'skinIndex', 'skinWeight']) geo.setAttribute(k, base.getAttribute(k));
    geo.setIndex(base.index);
    geo.boundingSphere = base.boundingSphere;
    const [c1, c2] = coresDuplas(base, f);
    geo.setAttribute('color', c1); geo.setAttribute('cor2', c2);
    if (REALISTA) geo.setAttribute('tecido', atributoTecido(base));
    const atlas = pintarAtlas(f, rep);
    mat = matToon('#ffffff', { map: atlas, vertexColors: true, decal: true, rim: REALISTA ? 0.16 : 0.3, flash: this.flash, some: this.some, liso: REALISTA, tecido: REALISTA, aspereza: 0.86 });
    this.mats.push(mat);
    }
    this.contorno = matContorno('#160c18', 0.016, this.some);
    this.escCabeca = new THREE.Vector3().setScalar(MM ? 1 : f.escCabeca ?? ESC_CABECA);
    this.escMao = new THREE.Vector3().setScalar(MM ? 1 : f.escMao ?? ESC_MAO);

    // ossos (filhos do tilt, matriz calculada à mão a cada quadro)
    const R0 = this.R0 = {};
    const qI = new THREE.Quaternion();
    const qBR = [0, 1].map((i) => referencial(V(rep.dir[i]), V(rep.dir[i]), DICA_BRACO, new THREE.Quaternion()));
    const dirCoxa = [0, 1].map((i) => V(rep.K[i]).sub(V(rep.Q[i])).normalize());
    const dirCanela = [0, 1].map((i) => V(rep.A[i]).sub(V(rep.K[i])).normalize());
    const qCoxa = [0, 1].map((i) => referencial(dirCoxa[i], dirCanela[i], DICA_PERNA, new THREE.Quaternion()));
    const lados = [0, 1].map((i) => { const l = new THREE.Vector3(); referencial(dirCoxa[i], dirCanela[i], DICA_PERNA, new THREE.Quaternion(), l); return l; });
    const qCanela = [0, 1].map((i) => referencialLado(dirCanela[i], lados[i], new THREE.Quaternion()));
    R0.quadril = [V(rep.H0), qI]; R0.barriga = [V(rep.H0), qI]; R0.peito = [V(rep.H0), qI];
    R0.pescoco = [V(rep.N0), qI]; R0.cabeca = [V(rep.Hd0), qI];
    for (const i of [0, 1]) {
      const L = i ? 'L' : 'R';
      if (MM) {
        // braço da malha não é reto: o repouso de cada osso segue o próprio segmento, igual ao aplicar()
        const cima = V(rep.E[i]).sub(V(rep.S[i])).normalize(), baixo = V(rep.W[i]).sub(V(rep.E[i])).normalize(), lado = new THREE.Vector3();
        const qb = referencial(cima, baixo, DICA_BRACO, new THREE.Quaternion(), lado), qa = referencialLado(baixo, lado, new THREE.Quaternion());
        R0['braco' + L] = [V(rep.S[i]), qb]; R0['ante' + L] = [V(rep.E[i]), qa]; R0['mao' + L] = [V(rep.W[i]), qa];
      } else { R0['braco' + L] = [V(rep.S[i]), qBR[i]]; R0['ante' + L] = [V(rep.E[i]), qBR[i]]; R0['mao' + L] = [V(rep.W[i]), qBR[i]]; }
      R0['coxa' + L] = [V(rep.Q[i]), qCoxa[i]]; R0['canela' + L] = [V(rep.K[i]), qCanela[i]]; R0['pe' + L] = [V(rep.A[i]), qI];
    }
    // malha de punho fechado: o Blender mede o furo do punho (G) e o eixo dele (g, do dedinho para o indicador);
    // o objeto da mão fica preso ao osso como se fosse parte da malha (+Y saindo pelo lado do polegar, +Z para os dedos)
    this.pega = MM && rep.G ? [0, 1].map((i) => {
      const qa = R0[i ? 'maoL' : 'maoR'][1];
      const Y = V(rep.g[i]).normalize(), fr = V(rep.W[i]).sub(V(rep.E[i])).normalize();
      const Z = fr.addScaledVector(Y, -fr.dot(Y)).normalize(), X = new THREE.Vector3().crossVectors(Y, Z);
      const qObj = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
      const qi = qa.clone().invert();
      const q = qi.multiply(qObj);
      return { p: V(rep.G[i]).sub(V(rep.W[i])).applyQuaternion(qa.clone().invert()), q, y: new THREE.Vector3(0, 1, 0).applyQuaternion(q) };
    }) : null;
    this.ossos = {};
    const bones = [], inversas = [];
    for (const nome of OSSOS) {
      const b = new THREE.Bone();
      b.matrixAutoUpdate = false;
      const [o, q] = R0[nome];
      b.matrix.compose(o, q, _um);
      this.base.add(b);
      bones.push(b); inversas.push(b.matrix.clone().invert());
      this.ossos[nome] = b;
    }
    this.esqueleto = new THREE.Skeleton(bones, inversas);
    const corpo = new THREE.SkinnedMesh(geo, mat);
    corpo.castShadow = true; corpo.frustumCulled = false;
    corpo.bind(this.esqueleto, new THREE.Matrix4());
    this.base.add(corpo);
    if (!REALISTA) {
      const linha = new THREE.SkinnedMesh(geo, this.contorno);
      linha.frustumCulled = false;
      linha.bind(this.esqueleto, new THREE.Matrix4());
      this.base.add(linha);
    }
    this.corpo = corpo;

    // peças rígidas presas aos ossos
    if (MM) this.cab = MM.info.cabeca ?? null; // rosto, olhos e cabelo já estão na malha
    else if (f.rosto) this.montarRosto(f);
    else this.montarCabeca(f);
    this.J = { omb: [new THREE.Vector3(), new THREE.Vector3()], cot: [new THREE.Vector3(), new THREE.Vector3()], pun: [new THREE.Vector3(), new THREE.Vector3()], qua: [new THREE.Vector3(), new THREE.Vector3()], joe: [new THREE.Vector3(), new THREE.Vector3()], tor: [new THREE.Vector3(), new THREE.Vector3()] };
    this.dim = { braco: rep.braco ?? 0.29 * rep.KB, ante: rep.ante ?? 0.27 * rep.KB, coxa: Math.hypot(rep.K[0][0] - rep.Q[0][0], rep.K[0][1] - rep.Q[0][1], rep.K[0][2] - rep.Q[0][2]), canela: Math.hypot(rep.A[0][0] - rep.K[0][0], rep.A[0][1] - rep.K[0][1], rep.A[0][2] - rep.K[0][2]) };
    this.pose = Float32Array.from(POSE_PARADO);
    this.grupo.scale.setScalar(s);
    this.objetoMao = [null, null];
    this.instr = null;
    this.instrModo = 'costas';
    this.aplicar(POSE_PARADO);
  }

  /** Peça rígida no osso, posicionada em coordenadas de repouso. */
  prender(osso, obj, pRep) {
    const [o, q] = this.R0[osso];
    const inv = _qa.copy(q).invert();
    obj.position.set(pRep[0], pRep[1], pRep[2]).sub(o).applyQuaternion(inv);
    obj.quaternion.premultiply(inv);
    this.ossos[osso].add(obj);
    return obj;
  }

  /** Cabeça esculpida à parte (alta resolução), olhos com pálpebras, boné e alargador. */
  montarRosto(f) {
    const { modelo, info } = modeloCabeca(f);
    this.cab = info;
    const base = geometriaDe(modelo, chaveCabeca(f), RES_CABECA);
    const geo = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'uv', 'decal', 'marg', 'cil', 'skinIndex', 'skinWeight']) geo.setAttribute(k, base.getAttribute(k));
    geo.setIndex(base.index);
    geo.boundingSphere = base.boundingSphere;
    const ao = base.userData.ao;
    const PELO = new Set(['cabelo', 'barba', 'barba2', 'sobr'].map((r) => REGIOES.indexOf(r)));
    const LABIO = REGIOES.indexOf('labio');
    const ruido = (i) => { const x = Math.sin(i * 12.9898) * 43758.5453; return x - Math.floor(x); };
    const [c1, c2] = coresDuplas(base, f, (i, r) => {
      const o = ao ? ao[i] : 1;
      return PELO.has(r) ? (0.42 + 0.58 * o) * (0.85 + 0.3 * ruido(i)) : r === LABIO ? 0.72 + 0.28 * o : 0.55 + 0.45 * o;
    });
    geo.setAttribute('color', c1); geo.setAttribute('cor2', c2);
    if (REALISTA) geo.setAttribute('tecido', atributoTecido(base));
    const foto = REALISTA && f.foto && FOTOS_ROSTO[f.foto.id];
    const pint = !foto && f.pintado ? pintarRostoLuta(f, info) : null;
    const mat = matToon('#ffffff', { map: foto ? pintarRostoFoto(f, info) : pint ? pint.cor : pintarRosto(f, info), relevo: pint?.relevo, vertexColors: true, decal: foto || pint ? 'foto' : 'mult', pele: f.pele, fotoPelo: pint ? 0 : f.foto?.pelo ?? 1, rosto: true, rim: pint ? 0.05 : REALISTA ? 0.12 : 0.22, flash: this.flash, some: this.some, liso: REALISTA, tecido: REALISTA, aspereza: pint ? 0.58 : 0.62 });
    this.mats.push(mat);
    const cabeca = new THREE.SkinnedMesh(geo, mat);
    cabeca.castShadow = true; cabeca.frustumCulled = false;
    cabeca.bind(this.esqueleto, new THREE.Matrix4());
    this.base.add(cabeca);
    if (!REALISTA) {
      const linha = new THREE.SkinnedMesh(geo, matContorno('#160c18', 0.0055, this.some));
      linha.frustumCulled = false;
      linha.bind(this.esqueleto, new THREE.Matrix4());
      this.base.add(linha);
    }
    this.malhaCabeca = cabeca;

    const mt = (cor, o = {}) => { const m = matToon(cor, { flash: this.flash, some: this.some, liso: REALISTA, ...o }); this.mats.push(m); return m; };
    const add = (geo, mat, p, s, r, contorno = true, larg) => {
      const m = new THREE.Mesh(geo, mat); m.castShadow = true;
      if (s) m.scale.set(...s); if (r) m.rotation.set(...r);
      if (contorno && !REALISTA) m.add(new THREE.Mesh(geo, larg ? matContorno('#160c18', larg, this.some) : this.contorno));
      return this.prender('cabeca', m, p);
    };
    // ── olhos: globo com íris pintada, pálpebra de cima e de baixo (cor da pele)
    const ro = f.rosto;
    const matOlho = mt('#ffffff', { map: texturaOlho(f.olhos ?? '#2b1a12'), rim: 0.04, rosto: true, aspereza: 0.22 });
    const matSup = mt('#ffffff', { map: texturaPalpebra(f.pele ?? '#c98a5a', true, f.pintado ? 0.54 : 0.92), rim: 0.12, rosto: true, aspereza: 0.62 });
    const matInf = mt('#ffffff', { map: texturaPalpebra(f.pele ?? '#c98a5a', false, f.pintado ? 0.64 : 0.92), rim: 0.12, rosto: true, aspereza: 0.62 });
    const ab = (ro.olhoAberto ?? 0.5) * (f.pintado ? 0.62 : 1), inc = ro.olhoInc ?? 0; // pintado: olho mais fechado, olhar duro
    const alfa = 0.42, eU = -0.1 + ab * 0.62;
    const supGeo = new THREE.SphereGeometry(1, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2 + alfa - eU);
    const alfaL = 0.3, eL = -0.42 - (ro.olhoBaixo ?? 0) * 0.15;
    const infGeo = new THREE.SphereGeometry(1, 28, 6, 0, Math.PI * 2, Math.PI - (Math.PI / 2 + alfaL + eL), Math.PI / 2 + alfaL + eL);
    const olhoDaFoto = REALISTA && f.foto && FOTOS_ROSTO[f.foto.id] && f.foto.olho3d !== true;
    if (!olhoDaFoto) info.olhos.forEach((c, i) => {
      const s = i ? 1 : -1;
      const R = info.OR;
      const g = new THREE.Group();
      const globo = new THREE.Mesh(ESF_OLHO, matOlho);
      globo.scale.setScalar(R); globo.rotation.y = -s * 0.06;
      const lado = new THREE.Group(); lado.rotation.z = s * inc;
      const sup = new THREE.Mesh(supGeo, matSup); sup.scale.setScalar(R * 1.1); sup.rotation.x = -alfa;
      const inf = new THREE.Mesh(infGeo, matInf); inf.scale.setScalar(R * 1.07); inf.rotation.x = alfaL;
      lado.add(sup, inf);
      g.add(globo, lado);
      this.prender('cabeca', g, c);
    });
    // ── alargador (túnel preto no lóbulo)
    if (f.alargador) for (const p of info.orelha) add(new THREE.CylinderGeometry(0.0105, 0.0105, 0.007, 16), mt(P.preto, { rim: 0.6 }), p, null, [0, 0, Math.PI / 2], false);
    // ── boné
    const e = f.estilo;
    if (e === 'bone' || e === 'boneCurto') {
      const bR = info.boneR, b0 = [info.bone[0], info.bone[1] + 0.006, info.bone[2]];
      const tex = f.estampaBone ? pintarEstampaBone(f.estampaBone) : texturaGomos();
      const corCopa = mt(f.estampaBone ? '#ffffff' : f.cobertura ?? P.noite, { map: tex, rim: 0.4 });
      const reta = !!f.abaReta;
      const alta = reta ? 1.12 : 1;
      add(reta ? COPA_ALTA : COPA_BONE, corCopa, [b0[0], b0[1], b0[2]], [bR[0] * 1.06, bR[1] * alta, bR[2] * 1.03], [-0.2, 0, 0], true, 0.008);
      const frente = [0, b0[1] + bR[2] * 1.03 * Math.sin(0.2) + 0.004, b0[2] + bR[2] * 1.03 * Math.cos(0.2) - 0.012];
      add(reta ? ABA_RETA : ABA_CURVA, mt(f.cobertura ?? P.noite, { map: reta ? texturaAbaReta(f.abaBaixo) : null, rim: 0.5 }), frente, [1.02, 1, reta ? 1.05 : 1], [reta ? 0.04 : 0.16, 0, 0], true, 0.008);
      add(new THREE.SphereGeometry(0.011, 10, 6), corCopa, [0, b0[1] + bR[1] * alta * 0.99 - 0.006, b0[2] + 0.02], null, null, false);
    }
  }

  montarCabeca(f) {
    const mt = (cor, o = {}) => { const m = matToon(cor, { flash: this.flash, some: this.some, liso: REALISTA, ...o }); this.mats.push(m); return m; };
    const add = (geo, mat, p, s, r, contorno = true) => {
      const m = new THREE.Mesh(geo, mat); m.castShadow = true;
      if (s) m.scale.set(...s); if (r) m.rotation.set(...r);
      if (contorno && !REALISTA) m.add(new THREE.Mesh(geo, this.contorno));
      return this.prender('cabeca', m, p);
    };
    // olhos pintados no rosto (estilo anime); óculos escuros por cima quando houver
    for (const sx of [-1, 1]) if (f.oculos) add(caixa(0.052, 0.028, 0.01, 0.008), mt(P.preto, { rim: 1.2, rimCor: '#9fb0ff' }), [sx * 0.048, 1.686, 0.15], null, null, false);
    if (f.oculos) add(caixa(0.14, 0.008, 0.008, 0.003), mt(P.preto), [0, 1.69, 0.152], null, null, false);
    if (f.alargador) for (const sx of [-1, 1]) add(new THREE.TorusGeometry(0.022, 0.008, 8, 16), mt(P.noite, { rim: 0.8 }), [sx * 0.16, 1.645, -0.005], null, [0, Math.PI / 2, 0], false);
    const e = f.estilo;
    if (e === 'bone' || e === 'boneCurto' || e === 'boneGcm') {
      const tex = e === 'bone' && f.boneEstampado ? pintarBone(f.semente ?? 7) : null;
      const cor = mt(tex ? '#ffffff' : f.cobertura ?? P.noite, { map: tex ?? texturaGomos(), rim: 0.45 });
      // copa: base logo acima da sobrancelha na frente, mais baixa na nuca; cobre o crânio todo
      add(COPA_BONE, cor, [0, 1.712, -0.018], [0.145, 0.19, 0.163], [-0.22, 0, 0]);
      add(ABA_BONE, mt(f.cobertura ?? P.noite, { rim: 0.5 }), [0, 1.752, 0.138], [1, 1, 1], [0.12, 0, 0]);
      add(new THREE.SphereGeometry(0.014, 10, 6), cor, [0, 1.9, 0.02], null, null, false);
      if (e === 'boneGcm') add(new THREE.PlaneGeometry(0.06, 0.04), mt('#f6c443'), [0, 1.83, 0.14], null, [-0.55, 0, 0], false);
    } else if (e === 'quepe') {
      const cor = mt(f.cobertura ?? P.cimento, { rim: 0.45 });
      add(new THREE.CylinderGeometry(0.19, 0.165, 0.11, 24), cor, [0, 1.815, -0.012], null, [-0.12, 0, 0]);
      add(new THREE.CylinderGeometry(0.168, 0.168, 0.036, 24), mt(f.faixaQuepe ?? P.vermelho, { rim: 0.3 }), [0, 1.77, 0.0], null, [-0.12, 0, 0], false);
      add(caixa(0.22, 0.016, 0.12, 0.008), mt(P.preto, { rim: 0.9 }), [0, 1.752, 0.17], null, [0.3, 0, 0]);
      add(new THREE.PlaneGeometry(0.05, 0.05), mt('#d9c070', { rim: 0.6 }), [0, 1.83, 0.183], null, [-0.3, 0, 0], false);
    } else if (e === 'capacete') {
      add(MEIA_ESF, mt(f.cobertura ?? P.noite, { rim: 0.9 }), [0, 1.69, -0.012], [0.19, 0.2, 0.2]);
      const visor = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 8, Math.PI * 0.12, Math.PI * 0.76, Math.PI * 0.28, Math.PI * 0.32), new THREE.MeshStandardMaterial({ color: '#2a3850', roughness: 0.1, metalness: 0.4, transparent: true, opacity: 0.6 }));
      visor.scale.setScalar(0.2); visor.rotation.y = Math.PI;
      this.prender('cabeca', visor, [0, 1.69, -0.005]);
      if (f.mascara) {
        add(capsula(0.05, 0.044, 0.06, 12), mt(P.concreto, { rim: 0.5 }), [0, 1.6, 0.13], null, [Math.PI / 2, 0, 0]);
        for (const sx of [-1, 1]) add(new THREE.CylinderGeometry(0.034, 0.034, 0.045, 12), mt(P.cimento, { rim: 0.4 }), [sx * 0.07, 1.585, 0.135], null, [0, 0, Math.PI / 2]);
      }
    }
  }

  /** Instrumento ou objeto: nas costas (preso ao peito) ou na mão. */
  porInstrumento(obj, costas) {
    this.instr = obj;
    this.instrCostas = costas;
    obj.rotation.copy(costas.r);
    obj.quaternion.setFromEuler(costas.r);
    this.prender('peito', obj, costas.p);
    this.instrLocal = { p: obj.position.clone(), q: obj.quaternion.clone() };
  }
  instrumentoNaMao(sim) {
    if (!this.instr) return;
    const quero = sim ? 'mao' : 'costas';
    if (this.instrModo === quero) return;
    this.instrModo = quero;
    if (sim) this.base.add(this.instr);
    else { this.ossos.peito.add(this.instr); this.instr.position.copy(this.instrLocal.p); this.instr.quaternion.copy(this.instrLocal.q); }
  }
  /** Objeto preso ao punho (baqueta, cassetete, microfone). */
  segurar(i, obj, ajuste, { boca = 0 } = {}) {
    if (this.objetoMao[i]) this.base.remove(this.objetoMao[i].obj);
    // boca: distância do punho ao globo do microfone (malha de punho fechado: o globo procura a boca no grito)
    this.objetoMao[i] = obj ? { obj, ajuste, boca } : null;
    if (obj) this.base.add(obj);
  }

  _osso(nome, pos, q, esc = _um) {
    const b = this.ossos[nome];
    b.matrix.compose(pos, q, esc);
    b.matrixWorldNeedsUpdate = true;
  }

  /** Aplica uma pose (vetor IX) ao esqueleto. */
  aplicar(p) {
    const r = this.rep, d = this.dim, J = this.J;
    this.tilt.rotation.set(p[IX.tilt], p[IX.spin], 0, 'YXZ');
    const pv = p[IX.pv];
    _pv.set(0, pv, 0).applyEuler(this.tilt.rotation);
    this.tilt.position.set(-_pv.x, pv - _pv.y + p[IX.lift], -_pv.z);
    const H = _hc.set(p[IX.hx], r.H0[1] + p[IX.hy], p[IX.hz]);
    const qQ = _qa.setFromEuler(_eu.set(p[IX.lean] * 0.3, p[IX.twist] * 0.35, p[IX.roll] * 0.5, 'YXZ'));
    const qB = _qb.setFromEuler(_eu.set(p[IX.lean] * 0.62, p[IX.twist] * 0.68, p[IX.roll] * 0.75, 'YXZ'));
    const qP = _qc.setFromEuler(_eu.set(p[IX.lean], p[IX.twist], p[IX.roll], 'YXZ'));
    this._osso('quadril', H, qQ); this._osso('barriga', H, qB); this._osso('peito', H, qP);
    const qH = _qd.setFromEuler(_eu.set(p[IX.hp] - p[IX.lean] * 0.45, p[IX.hyaw] - p[IX.twist] * 0.5, 0, 'YXZ')).premultiply(qP);
    const qN = _qe.copy(qP).slerp(qH, 0.4);
    this._osso('pescoco', _a3.set(r.N0[0] - r.H0[0], r.N0[1] - r.H0[1], r.N0[2] - r.H0[2]).applyQuaternion(qP).add(H), qN);
    this._osso('cabeca', _a3.set(r.Hd0[0] - r.H0[0], r.Hd0[1] - r.H0[1], r.Hd0[2] - r.H0[2]).applyQuaternion(qP).add(H), qH, this.escCabeca);
    for (let i = 0; i < 2; i++) {
      const L = i ? 'L' : 'R';
      // braço
      const S = J.omb[i].set(r.S[i][0] - r.H0[0], r.S[i][1] - r.H0[1], r.S[i][2] - r.H0[2]).applyQuaternion(qP).add(H);
      const ix = i ? IX.LH : IX.RH;
      const T = _p.set(p[ix], p[ix + 1], p[ix + 2]);
      ik2(S, T, d.braco, d.ante, this._dicaCot(i, p), J.cot[i], J.pun[i]);
      const cima = _b3.subVectors(J.cot[i], S).normalize(), baixo = _c3.subVectors(J.pun[i], J.cot[i]).normalize();
      const lado = _dir;
      this._osso('braco' + L, S, referencial(cima, baixo, DICA_BRACO, _qd, lado));
      const qA = referencialLado(baixo, lado, _qe);
      this._osso('ante' + L, J.cot[i], qA);
      // punho fechado: gira a mão no eixo do antebraço até o polegar apontar para onde o objeto tem que sair
      // (braço dobrado: para o lado em que o cotovelo dobra; quase reto: para a frente do corpo). Sem isso o punho
      // herdava a torção do repouso e o microfone do grito saía para trás da cabeça.
      let qMao = qA;
      if (this.pega) {
        const fr = _tB.set(0, 0, 1).applyQuaternion(qP);
        fr.addScaledVector(baixo, -fr.dot(baixo)).normalize();
        const w = Math.min(1, Math.max(0, (_tC.crossVectors(cima, baixo).length() - 0.15) / 0.3));
        const zM = _tA.set(0, 0, 1).applyQuaternion(qA);
        fr.lerp(zM, w * w * (3 - 2 * w)).addScaledVector(baixo, -fr.dot(baixo)).normalize();
        const t = _tA.copy(this.pega[i].y).applyQuaternion(qA);
        t.addScaledVector(baixo, -t.dot(baixo)).normalize();
        const ang = Math.atan2(_tC.crossVectors(t, fr).dot(baixo), t.dot(fr));
        qMao = _qf.setFromAxisAngle(baixo, Math.max(-TORCE_MAX, Math.min(TORCE_MAX, ang))).multiply(qA);
      }
      this._osso('mao' + L, J.pun[i], qMao, this.escMao);
      // objeto na mão
      const om = this.objetoMao[i];
      if (om && this.pega) { // punho fechado: preso ao osso da mão, no furo do punho
        om.obj.position.copy(this.pega[i].p).applyQuaternion(qMao).add(J.pun[i]);
        om.obj.quaternion.copy(qMao).multiply(this.pega[i].q);
        if (om.ajuste) om.obj.quaternion.multiply(om.ajuste);
        if (om.boca) { // microfone perto do rosto: mira na boca e escorrega no punho até o globo chegar nela
          const B = r.B ?? [0, r.Hd0[1] + 0.005, r.Hd0[2] + 0.105];
          // (o centro do globo fica 3,5 cm na frente do lábio: o globo encosta na boca sem entrar nela)
          const boca = _tA.set(B[0] - r.Hd0[0], B[1] - r.Hd0[1], B[2] - r.Hd0[2] + 0.035).applyMatrix4(this.ossos.cabeca.matrix);
          const d = _tC.subVectors(boca, om.obj.position), dist = d.length() || 1;
          d.divideScalar(dist);
          // a mira começa a 54 cm da boca e já está inteira a 34 cm: no grito a cabeça vai para trás antes de o punho
          // chegar, e com a mira pela metade o microfone ficava em pé na frente do olho (a guarda fica a ~68 cm: não muda)
          const k = Math.min(1, Math.max(0, (dist - 0.34) / 0.2)), w = 1 - k * k * (3 - 2 * k);
          if (w > 0) {
            const Y0 = _tB.set(0, 1, 0).applyQuaternion(om.obj.quaternion);
            const alvo = _tD.copy(Y0).lerp(d, w).normalize();
            om.obj.quaternion.premultiply(_qg.setFromUnitVectors(Y0, alvo));
            om.obj.position.addScaledVector(alvo, Math.max(-0.14, Math.min(0, dist - om.boca)) * w);
          }
        }
      } else if (om) {
        om.obj.position.copy(J.pun[i]).addScaledVector(baixo, 0.06 * this.escMao.x);
        // malha: no referencial da mão (Z do lado do polegar), então a ponta sai por cima do punho fechado;
        // o antigo girava do "para cima" até o antebraço e a ponta saía pelo lado do dedinho
        if (this.malha) {
          // polegar = lado para onde o cotovelo dobra (Z da mão); com o braço quase reto essa direção fica instável
          // (e cai para dentro), então aí ele aponta para a frente do corpo
          const dobra = _tC.crossVectors(cima, baixo).length();
          const zM = _tA.set(0, 0, 1).applyQuaternion(qA);
          const fr = _tB.set(0, 0, 1).applyQuaternion(qP);
          fr.addScaledVector(baixo, -fr.dot(baixo)).normalize();
          const w = Math.min(1, Math.max(0, (dobra - 0.15) / 0.3));
          fr.lerp(zM, w * w * (3 - 2 * w)).addScaledVector(baixo, -fr.dot(baixo)).normalize();
          _mM.makeBasis(_tC.crossVectors(baixo, fr), baixo, fr);
          om.obj.quaternion.setFromRotationMatrix(_mM);
        } else om.obj.quaternion.setFromUnitVectors(CIMA, baixo);
        if (om.ajuste) om.obj.quaternion.multiply(om.ajuste);
      }
      // perna
      const Q = J.qua[i].set(r.Q[i][0] - r.H0[0], r.Q[i][1] - r.H0[1], r.Q[i][2] - r.H0[2]).applyQuaternion(qQ).add(H);
      const fi = i ? IX.LF : IX.RF;
      const F = _w.set(p[fi], p[fi + 1] - r.PY, p[fi + 2]);
      _dk.set(i ? 0.12 : -0.12, 0.05, 1);
      ik2(Q, F.clone(), d.coxa, d.canela, _dk, J.joe[i], J.tor[i]);
      const cx = _b3.subVectors(J.joe[i], Q).normalize(), cn = _c3.subVectors(J.tor[i], J.joe[i]).normalize();
      this._osso('coxa' + L, Q, referencial(cx, cn, DICA_PERNA, _qd, lado));
      this._osso('canela' + L, J.joe[i], referencialLado(cn, lado, _qe));
      const alto = Math.min(1, Math.max(0, (J.tor[i].y + r.PY - 0.2) * 3));
      _v.copy(cn);
      _dir2.set(i ? 0.14 : -0.14, 0, 1).normalize().lerp(_v, alto * 0.85).normalize();
      this._osso('pe' + L, J.tor[i], _qd.setFromUnitVectors(FRENTE, _dir2));
    }
    if (this.instr && this.instrModo === 'mao') {
      const a = J.pun[0], b = J.pun[1];
      _v.subVectors(b, a);
      if (_v.lengthSq() < 0.01) _v.set(1, 0.3, 0.4);
      _v.normalize();
      this.instr.position.copy(a).addScaledVector(_v, -0.05);
      this.instr.quaternion.setFromUnitVectors(_eixoInstr, _v);
    }
  }
  _dicaCot(i, p) { return _dc.set(i ? 0.75 : -0.75, -0.7, -0.45 + p[IX.lean] * 0.3); }

  setFlash(v) { this.flash.value = v; }
  setSome(v) { this.some.value = v; }
  descartar() { for (const m of this.mats) { if (!this.malha) m.map?.dispose?.(); m.dispose(); } }
}
const _eu = new THREE.Euler();
const _pv = new THREE.Vector3();
const _dk = new THREE.Vector3();
const _dc = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _dir2 = new THREE.Vector3();
const _eixoInstr = new THREE.Vector3(1, 0, 0);
const _tA = new THREE.Vector3(), _tB = new THREE.Vector3(), _tC = new THREE.Vector3(), _tD = new THREE.Vector3(), _mM = new THREE.Matrix4();
const _qg = new THREE.Quaternion();
const _cA = new THREE.Color(), _cB = new THREE.Color();

// ─── Objetos de mão e instrumentos ────────────────────────

function malha(geo, mat, sombra = true) { const m = new THREE.Mesh(geo, mat); m.castShadow = sombra; return m; }
const contornoPadrao = () => matContorno(P.preto, 0.011);
function comContorno(m, c) { m.add(new THREE.Mesh(m.geometry, c)); return m; }

export function baqueta() {
  const g = new THREE.Group();
  const m = malha(capsula(0.011, 0.007, 0.4, 8), matToon('#e9d2a0', { rim: 0.3 }));
  m.position.y = -0.06;
  comContorno(m, contornoPadrao());
  g.add(m);
  return g;
}
export function cassetete() {
  const g = new THREE.Group();
  // mais fino que o antigo: com o contorno preto em volta, o de 2 cm parecia uma lâmina de espada na mão da malha
  const m = malha(capsula(0.016, 0.014, 0.55, 10), matToon(P.preto, { rim: 0.8 }));
  m.position.y = -0.08;
  comContorno(m, contornoPadrao());
  const cabo = malha(new THREE.CylinderGeometry(0.011, 0.011, 0.1, 8), matToon(P.noite, { rim: 0.5 }));
  cabo.rotation.z = Math.PI / 2; cabo.position.set(0.02, 0.06, 0);
  g.add(m, cabo);
  return g;
}
export function microfone() {
  const g = new THREE.Group();
  const corpo = malha(capsula(0.022, 0.03, 0.14, 10), matToon(P.noite, { rim: 0.6 }));
  corpo.position.y = -0.02;
  const glob = malha(ESF_B, matToon(P.neblina, { rim: 1.0 }));
  glob.scale.setScalar(0.042); glob.position.y = 0.14;
  g.add(corpo, glob);
  comContorno(corpo, contornoPadrao());
  return g;
}
/** Contrabaixo (Jazz Bass) ou guitarra (Telecaster): corpo + braço + cabeça, ao longo de +X. */
export function instrumento(tipo) {
  const g = new THREE.Group();
  const baixo = tipo === 'baixo';
  const corCorpo = baixo ? '#c2541e' : '#e8c27a';
  const corpo = new THREE.Group();
  const mC = matToon(corCorpo, { rim: 0.6 });
  const a = malha(new THREE.CylinderGeometry(0.16, 0.16, 0.05, 24), mC);
  a.rotation.x = Math.PI / 2; a.scale.set(1, 1, 1);
  const b = malha(new THREE.CylinderGeometry(0.12, 0.12, 0.05, 24), mC);
  b.rotation.x = Math.PI / 2; b.position.set(0.17, 0, 0);
  const esc = malha(caixa(0.2, 0.14, 0.055, 0.02), matToon(baixo ? P.noite : P.branco, { rim: 0.4 }));
  esc.position.set(0.06, -0.01, 0.006);
  corpo.add(a, b, esc);
  for (const m of [a, b]) comContorno(m, contornoPadrao());
  const braco = malha(caixa(baixo ? 0.7 : 0.56, 0.05, 0.03, 0.01), matToon('#7a4a26', { rim: 0.4 }));
  braco.position.set(0.24 + (baixo ? 0.35 : 0.28), 0, 0.01);
  comContorno(braco, contornoPadrao());
  const cab = malha(caixa(0.16, 0.07, 0.03, 0.01), matToon('#3a2414', { rim: 0.4 }));
  cab.position.set(0.24 + (baixo ? 0.78 : 0.62), 0.02, 0.01);
  g.add(corpo, braco, cab);
  corpo.position.x = 0;
  g.userData.ponta = new THREE.Vector3(0.24 + (baixo ? 0.92 : 0.76), 0, 0);
  return g;
}

// ─── Fichas: a banda e a polícia ──────────────────────────

const PRETO = P.asfalto;
export const FICHAS = {
  // Lingão (da foto): careca, pele morena, barba preta cheia com bigode, sobrancelha grossa reta, alargador preto;
  // camiseta preta larga, bermuda preta abaixo do joelho, meião listrado, tênis preto e branco; Jazz Bass.
  igor: {
    // rosto da foto da banda (banda1: sofá, 2026), pontos em pixels do recorte em rostos/
    foto: { id: 'igor', olhos: [[97, 111], [144, 109]], boca: [120, 145], testa: 0.1, largura: 0.088, baixo: 0.05 },
    malha: 'igor', escalaMalha: 1, // malha: base humana do MakeHuman (ferramentas/blender)
    camisaLarga: true, pele: '#c08d68', cabelo: P.noite, cabeloBarba: '#2a2220', camisa: PRETO, calca: PRETO, estilo: 'careca', barba: true, alargador: true, gordura: 0.5, bermuda: true, meia: true, meiaListrada: true, meiaTopo: 0.34, corMeia: '#18161c', corListra: '#8e8b97', manga: 0.8, estampa: 'ESCOMBRO', estampaTipo: 'raio', sapato: P.noite, sola: P.papel, instrumento: 'baixo', cor: P.neon_roxo, escala: 1.0, olhos: '#24160f', labio: '#a2684f',
    rosto: { larg: 1.03, cranio: 1.04, alturaCranio: 1.02, mandibula: 1.02, queixo: 1.0, nariz: 0.95, narizLarg: 1.18, macas: 1.08, bochecha: 0.25, labios: 1.15, olhoAberto: 0.36, olhoInc: 0.1, olheira: 0.4, sobr: { esp: 1.15, cai: 0.35, arco: -0.15 }, barba: { esp: 0.011, comp: 0.036, ponta: 0.4, canto: [0.031, 1.62], costeleta: [0.09, 1.672], atras: -0.035 } },
  },
  // Henrique Pucci (da foto): cabelo preto comprido até o peito, boné preto aba reta com estampa verde, rosto fino de maçã alta, sem bigode;
  // camiseta preta com caveira, braços fechados de tatuagem, calça jeans preta e tênis preto de cano alto; baquetas.
  pucci: {
    // rosto da foto da banda (banda1: sofá, 2026), pontos em pixels do recorte em rostos/
    foto: { id: 'pucci', olhos: [[96, 111], [145, 109]], boca: [116, 152], testa: 0.045, largura: 0.08, baixo: 0.02 },
    malha: 'pucci', escalaMalha: 1, // malha: base humana do MakeHuman (ferramentas/blender)
    camisaLarga: true, pele: '#c99a74', cabelo: '#1b161a', camisa: PRETO, calca: '#1c1a22', estilo: 'bone', abaReta: true, abaBaixo: '#3a2f2a', estampaBone: 'verde', cabelao: true, tatuagem: true, tatuagemCor: true, magro: true, braco: 1.1, escala: 1.03, estampa: 'HC', estampaTipo: 'tonal', sapato: P.noite, sola: '#2a2730', instrumento: 'baquetas', cor: P.laranja, semente: 11, olhos: '#24160f', labio: '#ad7a63',
    rosto: { larg: 0.93, mandibula: 0.88, queixo: 0.9, rostoComprido: 0.15, queixoFrente: 0.006, nariz: 0.9, narizLarg: 0.95, macas: 1.2, bochecha: -0.5, labios: 0.72, focinho: 0.65, olhoAberto: 0.3, olhoInc: 0.06, olheira: 0.6, vincos: 0.4, sorriso: 0.8, sobr: { esp: 0.8, cai: -0.2, arco: 0.4, sobe: 1 }, sombraBarba: 0.5 },
  },
  // Renato Titcho (da foto): o mais baixo; pele clara rosada, olho azul, barba cheia grisalha comprida, boné preto liso de aba curva;
  // braços e pernas tatuados, bermuda; o mais rápido; Telecaster.
  renato: {
    // rosto da foto da banda (banda1: sofá, 2026), pontos em pixels do recorte em rostos/
    foto: { id: 'renato', olhos: [[99, 110], [141, 111]], boca: [118, 165], testa: 0.045, largura: 0.082, baixo: 0.06, pelo: 0 },
    malha: 'renato', escalaMalha: 1, // malha: base humana do MakeHuman (ferramentas/blender)
    camisaLarga: true, pele: '#e2b39a', cabelo: '#9c958a', cabeloBarba: '#c4bdb1', cabeloBarba2: '#9d958a', corSobr: '#9a8a70', rugas: true, camisa: PRETO, calca: PRETO, estilo: 'boneCurto', cobertura: P.noite, barba: true, tatuagem: true, tatuagemPerna: true, bermuda: true, escala: 0.93, estampa: 'Escombro', estampaTipo: 'gotico', sapato: P.noite, sola: P.papel, instrumento: 'guitarra', cor: P.neon_ciano, semente: 5, olhos: '#5b9cc4', labio: '#bf8576',
    rosto: { larg: 0.95, rostoComprido: 1, mandibula: 0.94, queixo: 0.94, nariz: 1.08, narizLarg: 0.96, macas: 0.95, labios: 0.9, olhoAberto: 0.72, olhoInc: -0.06, olheira: 0.5, rugas: 1, rubor: 0.3, vincos: 0.6, sobr: { esp: 0.8, cai: -0.4, arco: 0.6 }, barba: { esp: 0.013, comp: 0.055, ponta: 0.55, mescla: true, canto: [0.03, 1.63], costeleta: [0.09, 1.7], bigode: 1.15 } },
  },
  // Lucas Jota (das fotos de 2026): o maior, pesado e largo (não é peitoral de super-herói), barba escura cheia aparada, boné preto aba reta com emblema;
  // boné preto aba reta com emblema; braços e pernas tatuados, bermuda; microfone.
  vocal: {
    // rosto da foto da banda (banda1: sofá, 2026), pontos em pixels do recorte em rostos/
    foto: { id: 'vocal', olhos: [[98, 111], [142, 110]], boca: [130, 147], testa: 0.04, largura: 0.088, baixo: 0.04 },
    malha: 'vocal', escalaMalha: 1, // malha: base humana do MakeHuman (ferramentas/blender)
    camisaLarga: true, pele: '#dcab8c', cabelo: '#1d1512', cabeloBarba: '#2b211d', camisa: PRETO, calca: PRETO, estilo: 'bone', abaReta: true, abaBaixo: '#4a3b33', estampaBone: 'emblema', cobertura: P.noite, barba: true, gordura: 0.6, musculo: 0.45, largo: true, tatuagem: true, tatuagemPerna: true, bermuda: true, escala: 1.08, estampa: 'ESCOMBRO', estampaTipo: 'pequena', sapato: P.noite, sola: P.branco, instrumento: 'microfone', cor: P.vermelho, semente: 21, olhos: '#24160f', labio: '#b88070',
    rosto: { larg: 1.07, cranio: 1.03, mandibula: 1.06, queixo: 1.08, nariz: 0.98, narizLarg: 1.12, macas: 1.0, bochecha: 0.35, labios: 1.05, olhoAberto: 0.28, olhoInc: 0.02, olheira: 0.5, rubor: 0.2, sobr: { esp: 1.3, cai: 0.5, arco: 0.1 }, barba: { esp: 0.008, comp: 0.032, ponta: 0.2, largo: 0.006, canto: [0.031, 1.618], costeleta: [0.09, 1.66] } },
  },
  // Duxxo (secreto): parecido com o Titcho, só que sem barba; careca, pele clara, da altura do Lingão; Telecaster.
  duxxo: {
    pele: '#e3b498', cabelo: '#8a7a68', corSobr: '#8f7c66', camisa: PRETO, calca: PRETO, estilo: 'careca', tatuagem: true, escala: 1.0, estampa: 'Escombro', estampaTipo: 'gotico', sapato: P.noite, sola: P.papel, instrumento: 'guitarra', cor: P.neon_verde, semente: 31, olhos: '#6c97b4', labio: '#c99482', camisaLarga: true,
    rosto: { cranio: 1.03, alturaCranio: 0.94, larg: 0.96, rostoComprido: 0.5, mandibula: 0.95, queixo: 0.96, nariz: 1.06, narizLarg: 0.97, macas: 0.95, labios: 0.88, olhoAberto: 0.62, olhoInc: -0.05, olheira: 0.2, rugas: 0.4, rubor: 0.25, vincos: 0.25, sobr: { esp: 0.85, cai: 0.1, arco: 0.4 }, sombraBarba: 0.35 },
  },
  // Felipeles (secreto), antigo baterista: parecido com o Titcho, sem barba; careca com tatuagem na cabeça, olho azul, magro e bombado, braço fechado; regata e bermuda.
  felipeles: {
    pele: '#e6b79b', cabelo: '#8a7a68', corSobr: '#8f7c66', camisa: PRETO, calca: PRETO, estilo: 'careca', tatuagem: true, tatuagemCabeca: true, musculoso: true, regata: true, bermuda: true, meia: true, corMeia: '#1d1a22', estampa: 'XXX', instrumento: 'baquetas', cor: P.amarelo, semente: 41, olhos: '#5b9cc4', labio: '#c99482', camisaLarga: true,
    rosto: { cranio: 1.03, alturaCranio: 0.93, larg: 0.95, rostoComprido: 0.4, mandibula: 1.0, queixo: 1.0, nariz: 1.02, narizLarg: 0.98, macas: 1.1, bochecha: -0.4, labios: 0.88, olhoAberto: 0.55, olhoInc: 0.02, olheira: 0.2, rugas: 0.3, rubor: 0.2, vincos: 0.25, sobr: { esp: 0.9, cai: 0.35, arco: 0.2 }, sombraBarba: 0.4 },
  },
};

// O rosto de foto (recorte pequeno da foto do sofá) borra de perto: fica atrás de ?rosto=foto.
// O padrão é o rosto pintado em alta (planos marcados e textura pintada, como os lutadores do PS2).
const ROSTO_FOTO = typeof location !== 'undefined' && new URLSearchParams(location.search).get('rosto') === 'foto';
for (const f of Object.values(FICHAS)) {
  if (!ROSTO_FOTO) delete f.foto;
  if (REALISTA && f.rosto && !f.foto) f.pintado = true;
}

let sem = 1;
const sorte = () => ((sem = (sem * 16807) % 2147483647) / 2147483647);
const PELES = ['#e9a77c', '#c98a5a', '#9c6239', '#f0bf96'];

export function fichaPolicia(tipo, semente = 1) {
  // o corpo tem 2 variações por tipo (cache de malha); cor de pele, óculos e altura variam à vontade
  const v = semente % 2;
  sem = semente * 7919 + 13;
  const pele = PELES[Math.floor(sorte() * PELES.length)];
  const oculos = sorte() < 0.3;
  const alt = 0.98 + sorte() * 0.08;
  const gordo = v === 1, bigode = v === 1;
  const res = 0.019;
  // malha (Blender): a mesma farda e corpo por tipo e variação; pele tingida, altura e óculos por policial
  const malhaP = { malha: (tipo === 'gas' ? 'choque' : tipo) + v, escalaMalha: 0.97 + (alt - 0.98) * 0.75, tintaPele: pele, oculos };
  if (tipo === 'gcm') return { ...malhaP, pele, cabelo: P.noite, camisa: P.marinho, calca: P.marinho, estilo: 'boneGcm', cobertura: P.marinho, bigode, oculos, colete: P.noite, textoColete: 'GCM', bracao: P.azul, distintivo: true, semente, sapato: P.preto, sola: P.noite, bota: true, bravo: true, escala: alt, cor: P.azul, corCinto: P.preto, gordura: gordo ? 0.6 : 0, resolucao: res };
  if (tipo === 'gas') return { ...malhaP, oculos: false, pele, cabelo: P.noite, camisa: P.asfalto, calca: P.asfalto, estilo: 'capacete', cobertura: P.noite, mascara: true, mangaLonga: true, colete: '#2a2a30', textoColete: 'CHOQUE', semente, sapato: P.preto, sola: P.noite, bota: true, luva: P.noite, bravo: true, escala: 1.04, gordura: gordo ? 0.5 : 0, resolucao: res };
  // PM: farda cinza, quepe com faixa vermelha, colete preto, coturno.
  return { ...malhaP, pele, cabelo: P.noite, camisa: P.cimento, calca: P.concreto, estilo: 'quepe', cobertura: P.cimento, faixaQuepe: P.vermelho, bigode, oculos, colete: P.noite, textoColete: 'POLÍCIA', bracao: P.vermelho, distintivo: true, semente, sapato: P.preto, sola: P.noite, bota: true, bravo: true, gordura: gordo ? 0.8 : 0, escala: alt + 0.02, corCinto: P.preto, resolucao: res };
}

/** Baixo e guitarra nas costas como espada: corpo no alto das costas, braço descendo na diagonal até a cabeça do
 * instrumento perto do quadril direito, cordas viradas para fora. A distância das costas sai da malha (camiseta larga). */
function costasEspada(b, k) {
  const X = new THREE.Vector3(-0.5, -0.866, 0); // braço do instrumento: desce 30° para a direita do boneco (x < 0)
  const Z = new THREE.Vector3(0, 0, -1); // tampo e cordas para fora das costas
  const Y = new THREE.Vector3().crossVectors(Z, X);
  const r = new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
  const rep = b.rep;
  const yOmbro = (rep.S[0][1] + rep.S[1][1]) / 2;
  const meia = k === 'baixo' ? 0.024 : 0.026; // meia espessura do corpo do instrumento
  return { p: [0.08, yOmbro - 0.16, (rep.costasZ ?? -0.14) - meia - 0.012], r };
}

/** Monta o boneco de um integrante, com instrumento e objetos de mão. */
export function bonecoDaBanda(quem) {
  const f = FICHAS[quem];
  const b = new Boneco(f);
  const k = f.instrumento;
  if (k === 'baixo' || k === 'guitarra') {
    const ins = (USAR_MALHA ? instrumentoNovo : instrumento)(k === 'baixo' ? 'baixo' : 'guitarra');
    if (USAR_MALHA) b.porInstrumento(ins, costasEspada(b, k));
    else b.porInstrumento(ins, { p: [-0.16, 1.02, -0.2 - (f.gordo ? 0.06 : 0) - (f.gordura ?? 0) * 0.04], r: new THREE.Euler(0, 0, 0.78) });
  }
  // punho fechado (malha nova): o eixo do furo sai pelo polegar e o objeto inclina para o lado dos dedos
  // (baqueta: pegada de bateria; microfone: no grito o globo sobe do punho até a boca)
  const punho = !!b.pega, X1 = new THREE.Vector3(1, 0, 0);
  if (k === 'baquetas') {
    const aj = new THREE.Quaternion().setFromAxisAngle(X1, punho ? 0.6 : 0.9);
    const bq = USAR_MALHA ? baquetaNova : baqueta;
    b.segurar(0, bq(), aj); b.segurar(1, bq(), aj);
  }
  if (k === 'microfone') b.segurar(1, (USAR_MALHA ? microfoneNovo : microfone)(), new THREE.Quaternion().setFromAxisAngle(X1, punho ? 0.85 : 1.2), { boca: punho ? 0.196 : 0 });
  b.quem = quem;
  b.cor = f.cor;
  return b;
}

export function bonecoPolicial(tipo, semente) {
  const f = fichaPolicia(tipo, semente);
  const b = new Boneco(f);
  // punho fechado (malha): o furo já sai inclinado, então o cassetete gira menos para ficar na mão
  if (tipo !== 'gas') b.segurar(0, cassetete(), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), b.pega ? 1.0 : 1.35));
  return b;
}

// ─── Papelão do treino (policial de papelão num cavalete) ─

export function papelao(semente = 1) {
  const g = new THREE.Group();
  const c = tela(128, 256), x = c.getContext('2d');
  x.fillStyle = '#b98a52'; x.fillRect(0, 0, 128, 256);
  x.strokeStyle = 'rgba(80,50,20,.35)'; x.lineWidth = 1;
  for (let i = 0; i < 256; i += 6) { x.beginPath(); x.moveTo(0, i); x.lineTo(128, i + 3); x.stroke(); }
  // desenho a pincel de um PM (bem tosco, como papelão de ensaio)
  x.fillStyle = '#6f6b7d'; x.fillRect(34, 92, 60, 90);
  x.fillStyle = '#4a4657'; x.fillRect(38, 182, 22, 60); x.fillRect(68, 182, 22, 60);
  x.fillStyle = '#d99a5b'; x.beginPath(); x.arc(64, 64, 26, 0, 7); x.fill();
  x.fillStyle = '#6f6b7d'; x.fillRect(36, 30, 56, 16); x.fillStyle = '#d6353f'; x.fillRect(36, 42, 56, 5);
  x.fillStyle = '#0d0b14'; x.fillRect(30, 46, 68, 5);
  x.fillStyle = '#0d0b14'; x.fillRect(50, 60, 8, 6); x.fillRect(70, 60, 8, 6); x.fillRect(52, 78, 24, 4);
  x.strokeStyle = '#0d0b14'; x.lineWidth = 4; x.strokeRect(34, 92, 60, 90);
  x.fillStyle = '#0d0b14'; x.font = 'bold 18px sans-serif'; x.textAlign = 'center'; x.fillText('PM', 64, 140);
  x.save(); x.translate(100, 130); x.rotate(0.5); x.fillStyle = '#0d0b14'; x.fillRect(-4, -40, 8, 80); x.restore();
  const tex = texturaDe(c);
  const flash = { value: 0 };
  const placa = malha(caixa(0.62, 1.55, 0.03, 0.01), matToon('#ffffff', { map: tex, rim: 0.2, flash }));
  placa.position.y = 0.95;
  comContorno(placa, contornoPadrao());
  const ped = new THREE.Group();
  const madeira = matToon('#6b3f24', { rim: 0.2 });
  const base = malha(caixa(0.5, 0.06, 0.4, 0.01), madeira); base.position.y = 0.03;
  const haste = malha(caixa(0.06, 0.45, 0.06, 0.01), madeira); haste.position.set(0, 0.25, -0.05);
  ped.add(base, haste);
  const pivo = new THREE.Group(); pivo.position.y = 0.2; placa.position.y = 0.95 - 0.2;
  pivo.add(placa);
  g.add(ped, pivo);
  g.userData = { pivo, flash, semente };
  return g;
}
