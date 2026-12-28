/**
 * Receita de corpo para a escultura (SDF): a partir da ficha de um boneco
 * (gordo, magro, largo, musculoso, barba, cabelão, bermuda, coturno...)
 * monta as primitivas, o esqueleto em repouso e os decalques.
 * Medidas em metros, escala 1, pose "A".
 */

export const v = (x, y, z) => [x, y, z];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export const E = (c, r, reg, extra = {}) => ({ t: 'e', cx: c[0], cy: c[1], cz: c[2], rx: r[0], ry: r[1], rz: r[2], reg, ...extra });
export const C = (a, b, r1, r2, reg, extra = {}) => ({ t: 'c', ax: a[0], ay: a[1], az: a[2], bx: b[0], by: b[1], bz: b[2], r1, r2, reg, ...extra });
/** Caixa arredondada com eixos locais (X, Y, Z em linhas). */
export const B = (c, h, r, eixos, reg, extra = {}) => ({ t: 'b', cx: c[0], cy: c[1], cz: c[2], hx: h[0], hy: h[1], hz: h[2], r, m: eixos ? [...eixos[0], ...eixos[1], ...eixos[2]] : null, reg, ...extra });

/** Atlas de decalque (512×512, sem inverter Y): rosto, peito, braço direito, braço esquerdo. */
export const ATLAS = {
  rosto: { x0: -0.18, x1: 0.18, y0: 1.5, y1: 1.86, u0: 0, u1: 256, v0: 0, v1: 256 },
  peito: { x0: -0.24, x1: 0.24, y0: 0.98, y1: 1.46, u0: 256, u1: 512, v0: 0, v1: 256 },
  bracoR: { v0: 256, v1: 382 },
  bracoL: { v0: 384, v1: 504 },
};
const W = 512;

export function modeloDe(f) {
  const G = f.gordura ?? (f.gordo ? 1 : 0), MG = f.magro ? 1 : 0, MU = f.musculo ?? (f.musculoso ? 1 : 0);
  /** Peitoral de super-herói: ombro largo, peito enorme, cintura menor que o peito. */
  const PE = f.peitao ? 1 : 0;
  const larg = (f.largo ? 1.14 : 1) * (1 + G * 0.07 + MU * 0.08 - MG * 0.07 + PE * 0.1);
  const H0 = v(0, 0.92, 0);
  const cintura = 1.0 - G * 0.025;

  // ─── esqueleto em repouso ───
  const S = [v(-0.205 * larg, 1.43, -0.015), v(0.205 * larg, 1.43, -0.015)];
  const ang = 0.3 + G * 0.17 + MU * 0.07 + PE * 0.1;
  const dir = [norm(v(-Math.sin(ang), -Math.cos(ang), 0)), norm(v(Math.sin(ang), -Math.cos(ang), 0))];
  const KB = f.braco ?? 1;
  const Ecot = [add(S[0], mul(dir[0], 0.29 * KB)), add(S[1], mul(dir[1], 0.29 * KB))];
  const Wpun = [add(Ecot[0], mul(dir[0], 0.27 * KB)), add(Ecot[1], mul(dir[1], 0.27 * KB))];
  const hipW = 0.098 + G * 0.03;
  const Q = [v(-hipW, 0.92, 0), v(hipW, 0.92, 0)];
  // pernas mais compridas (proporção de anime): o pé desce PY abaixo do chão do modelo
  const PY = f.pernas ?? 0.08;
  const K = [v(-hipW - 0.012, 0.5 - PY * 0.5, 0.012), v(hipW + 0.012, 0.5 - PY * 0.5, 0.012)];
  const A = [v(-hipW - 0.02, 0.09 - PY, 0), v(hipW + 0.02, 0.09 - PY, 0)];
  const N0 = v(0, 1.45, -0.015), Hd0 = v(0, 1.54, -0.005);
  const rep = { H0, S, E: Ecot, W: Wpun, Q, K, A, N0, Hd0, dir, larg, cintura, PY, KB };

  const torsoOssos = [['quadril', -9, cintura + 0.02], ['barriga', cintura + 0.02, 1.2], ['peito', 1.2, 9]];
  // camiseta larga (de show): cai reta do peito até abaixo da cintura, por cima do cós; sem cinto aparecendo
  const LARGA = !!f.camisaLarga;
  const barra = cintura - 0.11;
  const regTorso = (x, y) => {
    const c0 = LARGA ? barra : cintura, c1 = c0 + 0.042, cinto = f.cinto !== false && !LARGA;
    if (y < c0) return ['calca', cinto ? 'cinto' : 'camisa', c0 - y];
    if (cinto && y < c1) return y - c0 < c1 - y ? ['cinto', 'calca', y - c0] : ['cinto', 'camisa', c1 - y];
    const dBaixo = y - (cinto ? c1 : c0), altB = cinto ? 'cinto' : 'calca';
    if (f.regata) {
      // cava: elipse em volta do ombro descendo até o meio do peito
      const ex = (Math.abs(x) - 0.235 * larg) / (0.115 * larg), ey = (y - 1.42) / 0.2;
      const e = (Math.hypot(ex, ey) - 1) * 0.11 * larg;
      if (e < 0) return ['pele', 'camisa', -e];
      return e < dBaixo ? ['camisa', 'pele', e] : ['camisa', altB, dBaixo];
    }
    return ['camisa', altB, dBaixo];
  };
  const decPeito = (x, y, z, r) => {
    const a = ATLAS.peito;
    const cx = Math.max(a.x0, Math.min(a.x1, x)), cy = Math.max(a.y0, Math.min(a.y1, y));
    const m = z > 0.02 && r === (f.colete ? 'colete' : 'camisa') && Math.abs(x) < 0.165 && y > a.y0 && y < a.y1 ? 1 : 0;
    return [(a.u0 + ((cx - a.x0) / (a.x1 - a.x0)) * (a.u1 - a.u0)) / W, (a.v0 + ((a.y1 - cy) / (a.y1 - a.y0)) * (a.v1 - a.v0)) / W, m];
  };
  const decRosto = (x, y, z, r) => {
    const a = ATLAS.rosto;
    const cx = Math.max(a.x0, Math.min(a.x1, x)), cy = Math.max(a.y0, Math.min(a.y1, y));
    const m = z > 0.0 && r === 'pele' && y > a.y0 + 0.01 ? 1 : 0;
    return [(a.u0 + ((cx - a.x0) / (a.x1 - a.x0)) * (a.u1 - a.u0)) / W, (a.v0 + ((a.y1 - cy) / (a.y1 - a.y0)) * (a.v1 - a.v0)) / W, m];
  };
  const decBraco = (i) => (x, y, z, r) => {
    // cilíndrico: ângulo em volta do braço e posição ao longo dele (ombro → punho)
    const a = S[i], d = dir[i], len = 0.56 * KB;
    const p = v(x - a[0], y - a[1], z - a[2]);
    const t0 = dot(p, d) / len, t = Math.max(0, Math.min(1, t0));
    const perp = add(p, mul(d, -dot(p, d)));
    const frente = v(0, 0, 1), lado = cross(d, frente);
    const an = Math.atan2(dot(perp, lado), dot(perp, frente));
    const reg = i ? ATLAS.bracoL : ATLAS.bracoR;
    // pintura só na pele (tatuagem) e na manga com brasão; perto do ombro/axila (t0 < 0,04) fica a cor lisa
    const m = t0 > 0.04 && (r === 'pele' || (r === 'camisa' && f.bracao) || r === 'luva') ? 1 : 0;
    return [((an / Math.PI + 1) / 2) * 0.99 + 0.005, (reg.v0 + 3 + t * (reg.v1 - reg.v0 - 6)) / W, m, 0.005, 0.995];
  };
  rep.manga = f.regata ? 0 : f.mangaLonga ? 1 : f.manga ?? 0.46;
  rep.meiaTopo = f.meiaTopo ?? 0.48;
  // canelas (só quem tem rosto próprio: o atlas do rosto antigo fica livre): u = ângulo (0..256 px), v = joelho → tornozelo
  const decPerna = (i) => (x, y, z, r) => {
    const k = K[i], a = A[i];
    const d = norm(v(a[0] - k[0], a[1] - k[1], a[2] - k[2])), len = Math.hypot(a[0] - k[0], a[1] - k[1], a[2] - k[2]);
    const p = v(x - k[0], y - k[1], z - k[2]);
    const t = Math.max(0, Math.min(1, dot(p, d) / len));
    const perp = add(p, mul(d, -dot(p, d)));
    const lado = cross(d, v(0, 0, 1));
    const an = Math.atan2(dot(perp, lado), perp[2]);
    const v0 = i ? 128 : 0;
    return [(((an / Math.PI + 1) / 2) * 0.98 + 0.01) * 0.5, (v0 + 3 + t * 118) / W, r === 'pele' || r === 'meia' ? 1 : 0, 0.005, 0.495];
  };
  rep.decPerna = !!f.rosto;

  // ─── tronco ───
  const tronco = { k: 0.06, junta: -1, prims: [] };
  const tp = tronco.prims;
  const cad = { cadeia: torsoOssos };
  tp.push(E(v(0, 0.975, -0.005), v(0.158 + 0.045 * G, 0.12, 0.124 + 0.035 * G), regTorso, cad));
  for (const s of [-1, 1]) tp.push(E(v(s * 0.07, 0.935, -0.065 - 0.01 * G), v(0.085 + 0.022 * G, 0.095, 0.075 + 0.012 * G), 'calca', { osso: 'quadril' }));
  tp.push(E(v(0, 1.11, 0.02 + 0.055 * G), v(0.156 + 0.078 * G, 0.165 + 0.035 * G, 0.132 + 0.115 * G), regTorso, { ...cad, decal: decPeito }));
  tp.push(E(v(0, 1.29 + 0.02 * PE, -0.01 + 0.01 * PE), v(0.188 * larg + 0.03 * MU + 0.02 * PE, 0.165 + 0.03 * PE, 0.122 + 0.03 * G + 0.02 * MU + 0.025 * PE), regTorso, { ...cad, decal: decPeito }));
  // peitoral reto (placa larga), nada de peito redondo
  if (MU || PE) tp.push(B(v(0, 1.325 + 0.015 * PE, 0.05 + 0.03 * PE + 0.02 * G), v(0.11 * larg + 0.02 * PE, 0.045 + 0.012 * PE, 0.035 + 0.01 * PE), 0.05, null, regTorso, { osso: 'peito', decal: decPeito }));
  tp.push(C(v(-0.16 * larg, 1.405, -0.03), v(0.16 * larg, 1.405, -0.03), 0.07 + 0.012 * MU + 0.008 * G, 0.07 + 0.012 * MU + 0.008 * G, regTorso, { osso: 'peito' }));
  if (f.cinto !== false && !LARGA) tp.push(E(v(0, cintura + 0.018, 0.01 + 0.035 * G), v(0.162 + 0.05 * G, 0.026, 0.13 + 0.06 * G), 'cinto', { cadeia: torsoOssos, prio: 0.003 }));
  if (f.colete) tp.push(B(v(0, 1.235, 0.004 + 0.035 * G), v(0.15 * larg + 0.03 * G, 0.15, 0.094 + 0.07 * G), 0.07, null, 'colete', { cadeia: torsoOssos, prio: 0.004, decal: decPeito }));
  if (f.camisaPraFora && !LARGA) tp.push(E(v(0, cintura - 0.005, 0.02 + 0.04 * G), v(0.168 + 0.06 * G, 0.05, 0.14 + 0.09 * G), 'camisa', { cadeia: torsoOssos, prio: 0.004 }));
  if (LARGA) {
    // corpo da camiseta: caixa arredondada do peito até a barra, mais larga que quadril e barriga
    const pX = 0.188 * larg + 0.03 * MU + 0.02 * PE, pZ = 0.122 + 0.03 * G + 0.02 * MU + 0.025 * PE;
    const wx = Math.max(0.9 * pX, 0.158 + 0.045 * G + 0.012, 0.156 + 0.078 * G + 0.014);
    const wz = Math.max(0.86 * pZ, 0.124 + 0.035 * G + 0.01, 0.132 + 0.115 * G - 0.004);
    const top = 1.27, R = Math.min(wx, wz) * 0.85;
    const zc = 0.008 + 0.045 * G;
    tp.push(B(v(0, (top + barra) / 2, zc), v(wx - R, (top - barra) / 2 - R * 0.55, wz - R), R, null, regTorso, { ...cad, prio: 0.004, decal: decPeito }));
    // a barra solta um pouco do corpo
    tp.push(E(v(0, barra + 0.03, zc), v(wx + 0.004, 0.032, wz + 0.004), regTorso, { cadeia: torsoOssos, prio: 0.005 }));
  }
  // pescoço
  for (const sx of [-1, 1]) tp.push(C(v(sx * 0.04, 1.5, -0.035), v(sx * 0.17 * larg, 1.42, -0.03), 0.055 + 0.012 * MU + 0.01 * PE, 0.06 + 0.012 * MU, regTorso, { osso: 'peito', prio: -0.002 }));
  tp.push(C(v(0, 1.41, -0.015), v(0, 1.58, 0.0), 0.07 + 0.016 * G + 0.016 * MU, 0.062 + 0.012 * G + 0.008 * MU, 'pele', { cadeia: [['peito', -9, 1.46], ['pescoco', 1.46, 1.545], ['cabeca', 1.545, 9]] }));

  // ─── cabeça ───  (quem tem "rosto" ganha cabeça própria em alta resolução: cabeca.js)
  const cab = { k: 0.032, junta: 0.035, prims: [], tira: [] };
  if (f.rosto) {
    const modelo = { grupos: [tronco, ...bracosDe(), ...pernasDe()], limites: [-0.72, 0.72, -0.03 - PY, 1.95, -0.36, 0.36] };
    return { modelo, rep };
  }
  const hp = cab.prims;
  const ossoCab = { osso: 'cabeca' };
  hp.push(E(v(0, 1.705, -0.014), v(0.128, 0.16, 0.15), 'pele', { ...ossoCab, decal: decRosto }));
  // maxilar quadrado e pesado (cara de lutador)
  hp.push(B(v(0, 1.606, 0.035), v(0.068 + 0.006 * MU, 0.046, 0.07), 0.046, null, 'pele', { ...ossoCab, decal: decRosto }));
  for (const s of [-1, 1]) {
    hp.push(E(v(s * 0.068, 1.662, 0.086), v(0.03, 0.024, 0.03), 'pele', { ...ossoCab, decal: decRosto }));
    hp.push(E(v(s * 0.134, 1.665, -0.008), v(0.019, 0.04, 0.03), 'pele', { ...ossoCab, decal: decRosto }));
  }
  hp.push(B(v(0, 1.564, 0.082), v(0.034, 0.018, 0.02), 0.024, null, 'pele', { ...ossoCab, decal: decRosto }));
  hp.push(C(v(0, 1.68, 0.142), v(0, 1.642, 0.168), 0.011, 0.017, 'pele', { ...ossoCab, decal: decRosto }));
  hp.push(C(v(-0.07, 1.713, 0.12), v(0.07, 1.713, 0.12), 0.022, 0.022, 'pele', { ...ossoCab, decal: decRosto }));
  hp.push(E(v(0, 1.706, 0.134), v(0.022, 0.013, 0.014), 'pele', { ...ossoCab, decal: decRosto }));
  // barba, bigode, cabelo
  const fuzz = { ruido: 0.0012 };
  if (f.barba) {
    hp.push(E(v(0, 1.575, 0.05), v(0.118 + 0.006 * MU, 0.084, 0.118), 'barba', { ...ossoCab, ...fuzz, prio: 0.003 }));
    for (const s of [-1, 1]) hp.push(C(v(s * 0.13, 1.675, -0.004), v(s * 0.108, 1.6, 0.04), 0.02, 0.026, 'barba', { ...ossoCab, ...fuzz, prio: 0.002 }));
    if (f.barbaLonga) hp.push(E(v(0, 1.522, 0.07), v(0.098, 0.078, 0.076), 'barba', { ...ossoCab, ...fuzz, prio: 0.002 }));
    hp.push(C(v(0, 1.54, 0.085), v(0, f.barbaLonga ? 1.42 : 1.47, 0.1), 0.05, 0.014, 'barba', { ...ossoCab, ...fuzz, prio: 0.003 }));
  }
  if (f.barba || f.bigode) hp.push(C(v(-0.048, 1.614, 0.152), v(0.048, 1.614, 0.152), f.barba ? 0.014 : 0.009, f.barba ? 0.014 : 0.009, 'barba', { ...ossoCab, ...fuzz, prio: 0.003 }));
  const e = f.estilo;
  if (e === 'cabelao' || f.cabelao) {
    const ossoCabelo = { cadeia: [['peito', -9, 1.47], ['cabeca', 1.52, 9]] };
    hp.push(E(v(0, 1.66, -0.085), v(0.14, 0.1, 0.1), 'cabelo', { ...ossoCabelo, prio: 0.002 }));
    // mechas pontudas caindo atrás e dos lados
    const mechas = [[-0.12, 0.02, -0.16, 1.42, -0.06], [-0.07, -0.06, -0.1, 1.36, -0.15], [0, -0.09, 0, 1.33, -0.17], [0.07, -0.06, 0.1, 1.36, -0.15], [0.12, 0.02, 0.16, 1.42, -0.06], [-0.13, 0.08, -0.15, 1.5, 0.04], [0.13, 0.08, 0.15, 1.5, 0.04]];
    for (const [x0, z0, x1, y1, z1] of mechas) hp.push(C(v(x0, 1.64, z0), v(x1, y1, z1), 0.05, 0.008, 'cabelo', { ...ossoCabelo, prio: 0.002 }));
    // franja pontuda saindo por baixo da aba
    for (const x of [-0.09, -0.045, 0.04, 0.085]) hp.push(C(v(x, 1.75, 0.105), v(x * 1.2, 1.722, 0.15), 0.022, 0.005, 'cabelo', { ...ossoCab, prio: 0.002 }));
  } else if (e !== 'careca') {
    hp.push(E(v(0, 1.668, -0.036), v(0.151, 0.062, 0.148), 'cabelo', { ...ossoCab, ...fuzz, prio: 0.0015 }));
  }

  // ─── braços ───
  const bracos = bracosDe();
  const pernas = pernasDe();
  const modelo = { grupos: [tronco, cab, ...bracos, ...pernas], limites: [-0.72, 0.72, -0.03 - PY, 1.95, -0.36, 0.36] };
  return { modelo, rep };

  function bracosDe() { return [0, 1].map((i) => {
    const L = i ? 'L' : 'R';
    const g = { k: 0.03, junta: 0.05, prims: [] };
    const d = dir[i], s = S[i], el = Ecot[i], pu = Wpun[i];
    const rB = 0.055 + 0.014 * G + 0.018 * MU - 0.009 * MG, rA = 0.047 + 0.01 * G + 0.012 * MU - 0.006 * MG;
    const decB = decBraco(i);
    const mangaReg = (x, y, z) => { const t = dot(v(x - s[0], y - s[1], z - s[2]), d) / (0.29 * KB); const e = (t - rep.manga) * 0.29 * KB; return e < 0 ? ['camisa', 'pele', -e] : ['pele', 'camisa', e]; };
    g.prims.push(E(add(s, v(i ? 0.022 : -0.022, -0.025, 0)), v(0.07 + 0.016 * MU + 0.012 * G, 0.078, 0.072 + 0.01 * G), rep.manga > 0 ? 'camisa' : 'pele', { mix: [['peito', 0.4], ['braco' + L, 0.6]], decal: decB }));
    g.prims.push(C(s, el, rB, rB * 0.82, mangaReg, { seg: { osso: 'braco' + L, antes: 'peito', ini: 0.12, depois: 'ante' + L, fim: 0.86 }, decal: decB }));
    if (MU) g.prims.push(E(add(lerp(s, el, 0.5), v(0, 0, 0.025)), v(0.055, 0.075, 0.055), mangaReg, { osso: 'braco' + L, decal: decB }));
    if (rep.manga > 0 && rep.manga < 1) {
      const a0 = lerp(s, el, rep.manga - 0.08), a1 = lerp(s, el, rep.manga + 0.005);
      const folga = LARGA ? 0.012 : 0;
      if (LARGA) g.prims.push(C(lerp(s, el, 0.05), a0, rB + 0.02, rB * 0.94 + 0.026, 'camisa', { osso: 'braco' + L, prio: 0.004, decal: decB }));
      g.prims.push(C(a0, a1, rB * 0.96 + 0.016 + folga, rB * 0.94 + 0.016 + folga, 'camisa', { osso: 'braco' + L, prio: 0.004, decal: decB }));
    }
    g.prims.push(C(el, pu, rA, rA * 0.76, f.mangaLonga ? 'camisa' : 'pele', { seg: { osso: 'ante' + L, antes: 'braco' + L, ini: 0.1, depois: 'mao' + L, fim: 0.9 }, decal: decB }));
    g.prims.push(E(add(lerp(el, pu, 0.28), v(0, 0, 0.012)), v(rA * 1.28, 0.085, rA * 1.18), f.mangaLonga ? 'camisa' : 'pele', { osso: 'ante' + L, decal: decB }));
    // punho fechado: palma, dedos dobrados e dedão
    const Y = d, Zr = norm(add(v(0, 0, 1), mul(Y, -Y[2]))), X = cross(Y, Zr);
    const mao = add(pu, mul(d, 0.056));
    const luva = f.luva ? 'luva' : 'pele';
    // mão de gente (mesma orientação do punho antigo): dorso arredondado, quatro nós dos dedos na frente,
    // os dedos dobrados logo abaixo e o dedão por cima
    const P_ = (x, y, z) => add(mao, add(mul(X, x), add(mul(Y, y), mul(Zr, z))));
    g.prims.push(B(mao, v(0.018, 0.024, 0.02), 0.024, [X, Y, Zr], luva, { osso: 'mao' + L }));
    for (let k = 0; k < 4; k++) {
      const x = (k - 1.5) * 0.0175, menor = k === (i ? 0 : 3) ? 0.0015 : 0;
      g.prims.push(E(P_(x, 0.016, 0.04 - menor), v(0.0112 - menor, 0.0112 - menor, 0.0112 - menor), luva, { osso: 'mao' + L }));
      g.prims.push(E(P_(x, 0.038 - menor, 0.022), v(0.0102 - menor, 0.0102 - menor, 0.0102 - menor), luva, { osso: 'mao' + L }));
    }
    g.prims.push(C(P_(i ? -0.03 : 0.03, -0.02, 0.026), P_(i ? -0.023 : 0.023, 0.01, 0.05), 0.0115, 0.0105, luva, { osso: 'mao' + L }));
    return g;
  }); }

  // ─── pernas ───
  function pernasDe() { return [0, 1].map((i) => {
    const L = i ? 'L' : 'R';
    const g = { k: 0.03, junta: 0.06, prims: [], junto: 'pernas' };
    const q = Q[i], k = K[i], a = A[i];
    const rT = 0.086 + 0.024 * G + 0.012 * MU - 0.013 * MG, rC = 0.058 + 0.012 * G + 0.006 * MU - 0.008 * MG;
    const tCanela = (y) => (k[1] - y) / (k[1] - a[1]);
    const regCanela = (x, y) => {
      const t = tCanela(y), L = k[1] - a[1];
      const base = f.bermuda ? 'pele' : 'calca';
      if (f.bota) return t > 0.5 ? ['sapato', base, (t - 0.5) * L] : [base, 'sapato', (0.5 - t) * L];
      if (f.bermuda && f.meia) return t > rep.meiaTopo ? ['meia', 'pele', (t - rep.meiaTopo) * L] : ['pele', 'meia', (rep.meiaTopo - t) * L];
      return base;
    };
    if (f.bermuda) {
      // bermuda larga e reta, terminando um palmo abaixo do joelho
      const rb = Math.min(rT * 1.12 + 0.006, hipW - 0.01);
      g.prims.push(C(q, k, rb, rb * 0.97, 'calca', { seg: { osso: 'coxa' + L, antes: 'quadril', ini: 0.16, depois: 'canela' + L, fim: 0.9 } }));
      const fim = lerp(k, a, 0.22);
      g.prims.push(C(k, fim, rb * 0.97, rb * 0.95, 'calca', { seg: { osso: 'canela' + L, antes: 'coxa' + L, ini: 0.45, fim: 1 }, ax: k[0], ay: k[1], az: k[2] }));
      g.prims.push(C(lerp(k, a, 0.17), fim, rb * 0.95 + 0.012, rb * 0.95 + 0.012, 'calca', { osso: 'canela' + L, prio: 0.004 }));
      if (LARGA) {
        const sx = i ? 1 : -1;
        g.prims.push(E(add(lerp(q, k, 0.55), v(sx * 0.024, 0, 0.004)), v(rb * 1.02, Math.hypot(q[1] - k[1], q[0] - k[0]) * 0.52, rb * 1.06), 'calca', { seg: { osso: 'coxa' + L, antes: 'quadril', ini: 0.16, depois: 'canela' + L, fim: 0.9 }, prio: 0.002 }));
        g.prims.push(C(add(k, v(sx * 0.016, 0.02, 0)), add(fim, v(sx * 0.012, 0, 0)), rb * 1.02 + 0.006, rb * 1.0 + 0.012, 'calca', { osso: 'canela' + L, prio: 0.003 }));
      }
    } else g.prims.push(C(q, k, rT * 1.02, rT * 0.8, 'calca', { seg: { osso: 'coxa' + L, antes: 'quadril', ini: 0.16, depois: 'canela' + L, fim: 0.88 } }));
    g.prims.push(E(add(k, v(0, 0.005, f.bermuda ? 0.01 : 0.03)), v(rC * 1.05, 0.055, rC * 0.92), 'calca', { seg: null, mix: [['coxa' + L, 0.5], ['canela' + L, 0.5]] }));
    const dP = rep.decPerna && f.bermuda ? { decal: decPerna(i) } : {};
    g.prims.push(C(k, a, rC, rC * 0.66, regCanela, { seg: { osso: 'canela' + L, antes: 'coxa' + L, ini: 0.1, depois: 'pe' + L, fim: 0.92 }, ...dP }));
    g.prims.push(E(add(k, v(0, -0.14, -0.035)), v(rC * 1.12, 0.1, rC * 0.95), regCanela, { osso: 'canela' + L, ...dP }));
    if (f.bermuda && f.meia) g.prims.push(C(lerp(k, a, rep.meiaTopo - 0.02), lerp(k, a, rep.meiaTopo + 0.02), rC * (1.02 - rep.meiaTopo * 0.4) + 0.012, rC * (1.02 - rep.meiaTopo * 0.4) + 0.011, 'meia', { osso: 'canela' + L, prio: 0.004, ...dP }));
    if (f.bota) g.prims.push(C(lerp(k, a, 0.55), a, rC * 0.88 + 0.022, rC * 0.82 + 0.024, 'sapato', { osso: 'canela' + L, prio: 0.003 }));
    // tênis / coturno
    const regPe = (x, y) => { const e = y - (0.032 - PY); return e < 0 ? ['sola', 'sapato', -e] : ['sapato', 'sola', e]; };
    const pe = add(a, v(0, -0.03, 0.045));
    g.prims.push(B(add(a, v(0, -0.073, 0.05)), v(0.05, 0.012, 0.12), 0.016, null, 'sola', { osso: 'pe' + L, prio: 0.002 }));
    g.prims.push(B(pe, v(0.04, 0.026, 0.09), 0.034, null, regPe, { osso: 'pe' + L }));
    g.prims.push(E(add(a, v(0, -0.045, 0.14)), v(0.05, 0.036, 0.06), regPe, { osso: 'pe' + L }));
    g.prims.push(E(add(a, v(0, -0.028, -0.04)), v(0.048, 0.048, 0.048), regPe, { osso: 'pe' + L }));
    g.prims.push(E(add(a, v(0, 0.0, 0.06)), v(0.03, 0.03, 0.05), regPe, { osso: 'pe' + L }));
    return g;
  }); }
}
