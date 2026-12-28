/**
 * Cabeça esculpida em alta resolução (malha própria, presa ao osso da
 * cabeça), feita a partir da foto da banda: crânio, testa, arco da
 * sobrancelha, órbitas, maçãs, bochechas, mandíbula, queixo, nariz com
 * asas, lábios, orelhas e nuca. Barba, bigode, sobrancelhas e cabelo são
 * camadas por cima do rosto (cópias infladas das formas do rosto, que
 * afinam até sumir na borda). Os olhos (globo, íris, pálpebras) são peças à parte.
 *
 * Mesmo espaço do corpo: metros, +Y para cima, +Z para a frente,
 * lado direito do boneco em -X.
 */
import { v, E, C, B } from './corpo.js';

/** Plano [nx, ny, nz, o]: o lado "dentro" é n·p < o. */
const plano = (n, p, k) => {
  const l = Math.hypot(n[0], n[1], n[2]);
  const q = [n[0] / l, n[1] / l, n[2] / l];
  const r = [q[0], q[1], q[2], q[0] * p[0] + q[1] * p[1] + q[2] * p[2]];
  if (k !== undefined) r.push(k);
  return r;
};
/** Cópia da primitiva inflada em t (barba e cabelo colados no rosto). */
function inflar(p, t, extra, manterDecal = false) {
  const q = { ...p, ...extra };
  if (p.t === 'e') { q.rx += t; q.ry += t; q.rz += t; }
  else if (p.t === 'c') { q.r1 += t; q.r2 += t; }
  else q.r += t;
  if (!manterDecal) delete q.decal;
  delete q.parte;
  return q;
}
/** Escala uniforme em volta de um pivô. */
function escalar(p, pv, k) {
  const P = (a, b, c) => { p[a] = pv[0] + (p[a] - pv[0]) * k; p[b] = pv[1] + (p[b] - pv[1]) * k; p[c] = pv[2] + (p[c] - pv[2]) * k; };
  if (p.t === 'e') { P('cx', 'cy', 'cz'); p.rx *= k; p.ry *= k; p.rz *= k; }
  else if (p.t === 'c') { P('ax', 'ay', 'az'); P('bx', 'by', 'bz'); p.r1 *= k; p.r2 *= k; }
  else { P('cx', 'cy', 'cz'); p.hx *= k; p.hy *= k; p.hz *= k; p.r *= k; }
  const pl = (c) => { const np = c[0] * pv[0] + c[1] * pv[1] + c[2] * pv[2]; const r = [c[0], c[1], c[2], np + k * (c[3] - np)]; if (c.length > 4) r.push(c[4]); if (c.length > 5) r.push(c[5]); return r; };
  if (p.corte) p.corte = p.corte.map(pl);
  if (p.rampa) p.rampa = p.rampa.map(pl);
  if (p.ruido) p.ruido *= k;
  if (p.sulcos) p.sulcos = [p.sulcos[0] / k, p.sulcos[1] * k];
}
const ptEsc = (a, pv, k) => [pv[0] + (a[0] - pv[0]) * k, pv[1] + (a[1] - pv[1]) * k, pv[2] + (a[2] - pv[2]) * k];

/** Decalque frontal do rosto (marcas pintadas que multiplicam a cor). */
export const ROSTO = { x0: -0.115, x1: 0.115, y0: 1.52, y1: 1.82, tam: 256 };

export function modeloCabeca(f) {
  const r = f.rosto ?? {};
  const FT = !!f.foto; // rosto de foto: frente mais lisa, o detalhe vem da foto
  // rosto pintado (estilo luta de PS2): planos marcados, arco saliente, maçã alta e órbita funda; sobrancelha vem da pintura
  const DJ = !FT && !!f.pintado;
  const W = r.larg ?? 1, MX = r.mandibula ?? 1, QX = r.queixo ?? 1, QZ = r.queixoFrente ?? 0;
  const NZ = r.nariz ?? 1, NL = r.narizLarg ?? 1, NY = r.narizCai ?? 0;
  const MC = (r.macas ?? 1) * (FT ? 0.7 : 1), BO = r.bochecha ?? 0, LB = r.labios ?? 1, FO = r.focinho ?? (f.barba ? 1 : 0.8);
  const CR = r.cranio ?? 1, CY = r.alturaCranio ?? 1, CF = r.rostoComprido ?? 0;
  const HS = r.escala ?? 1;
  const LW = 1 + 0.16 * Math.min(0, BO); // rosto seco: metade de baixo mais estreita
  const PV = v(0, 1.56, 0);
  const cab = { osso: 'cabeca' };
  const decal = (x, y, z, reg) => {
    const a = ROSTO;
    const u = (Math.max(a.x0, Math.min(a.x1, x)) - a.x0) / (a.x1 - a.x0), w = (a.y1 - Math.max(a.y0, Math.min(a.y1, y))) / (a.y1 - a.y0);
    // com rosto de foto, barba, bigode e sobrancelha também recebem a foto (0,96 = pelo, sem oclusão da pele)
    const pelo = f.foto && (reg === 'barba' || reg === 'barba2' || reg === 'sobr');
    return [u, w, z > 0.04 && (reg === 'pele' || reg === 'labio') ? 1 : z > 0.03 && pelo ? 0.96 : 0];
  };
  const dc = (parte, extra = {}) => ({ ...cab, decal, parte, ...extra });
  const OX = 0.032 * (r.olhosLarg ?? 1), OY = 1.704, OZ = 0.091, OR = 0.013;
  const SB = f.barba ? 0 : 1; // sem barba: terço de baixo do rosto mais curto
  const yQ = 1.566 - CF * 0.012 + SB * 0.009;

  // tatuagem na cabeça (anéis em volta do cocuruto, de lado e atrás): região com distância até a borda do traço
  const tatu = f.tatuagemCabeca ? (x, y, z) => {
    if (y < 1.71 || z > 0.05) return ['pele', 'tinta', Math.max(1.71 - y, z - 0.05) + 0.004];
    let d = 1e9;
    for (const [cx, cy, cz, R] of [[0, 1.87, -0.07, 0.055], [0, 1.87, -0.07, 0.08], [0, 1.87, -0.07, 0.105], [0, 1.84, -0.1, 0.035]]) {
      const e = Math.abs(Math.hypot(x - cx, y - cy, z - cz) - R) - 0.0045;
      if (e < d) d = e;
    }
    return d < 0 ? ['tinta', 'pele', -d] : ['pele', 'tinta', d];
  } : 'pele';
  // ── rosto ──
  const face = { k: 0.016, junta: -1, prims: [], tira: [] };
  const P = face.prims;
  P.push(E(v(0, 1.742, -0.02), v(0.096 * W * CR, 0.114 * CY, 0.122), tatu, dc('cranio')));
  P.push(E(v(0, 1.705, -0.072), v(0.084 * W * CR, 0.088, 0.074), tatu, dc('occ')));
  P.push(E(v(0, 1.75, 0.032), v(0.079 * W, 0.08, 0.072), 'pele', dc('testa')));
  if (DJ) {
    // arco da sobrancelha em dois gomos (mais alto no meio de cada olho) e a glabela entre eles
    const ra = 0.0152 * (r.arco ?? 1);
    for (const s of [-1, 1]) P.push(C(v(s * 0.012, 1.722, 0.099), v(s * 0.047, 1.727, 0.089), ra * 0.95, ra * 0.6, 'pele', dc('arco')));
    P.push(E(v(0, 1.719, 0.104), v(0.013, 0.011, 0.009), 'pele', dc('arco')));
  } else P.push(C(v(-0.047, 1.727, 0.096), v(0.047, 1.727, 0.096), 0.0145 * (r.arco ?? 1) * (FT ? 0.75 : 1), 0.0145 * (r.arco ?? 1) * (FT ? 0.75 : 1), 'pele', dc('arco')));
  P.push(E(v(0, 1.668 - CF * 0.004, 0.04), v(0.073 * W * LW, 0.06 + CF * 0.006, 0.07), 'pele', dc('meio')));
  for (const s of [-1, 1]) {
    if (DJ) {
      // maçã alta e para fora, com o arco zigomático indo até a orelha (rosto anguloso)
      // maçã discreta: quase rente ao rosto, só marca o plano
      const mc = Math.min(MC, 1.05) * 0.9;
      P.push(E(v(s * 0.056 * W, 1.692, 0.052), v(0.025 * mc, 0.013, 0.023), 'pele', dc('maca')));
    } else P.push(E(v(s * 0.06 * W, 1.69, 0.058), v(0.026 * MC, 0.017, 0.03), 'pele', dc('maca')));
    // bochecha: BO < 0 deixa o rosto seco (cavado embaixo da maçã)
    if (DJ) P.push(E(v(s * 0.045 * W, 1.638 - CF * 0.008, 0.053 + 0.004 * BO), v(0.021 + 0.01 * BO, 0.028 + CF * 0.006, 0.032 + 0.006 * BO), 'pele', dc('bochecha'))); // seca: a mandíbula aparece
    else P.push(E(v(s * 0.047 * W, 1.636 - CF * 0.008, 0.058 + 0.004 * BO), v(0.026 + 0.012 * BO, 0.032 + CF * 0.006, 0.036 + 0.006 * BO), 'pele', dc('bochecha')));
    const g = v(s * 0.06 * MX, 1.6 - CF * 0.01, -0.014);
    P.push(C(v(s * 0.079 * W, 1.668, -0.034), g, 0.018, 0.017, 'pele', dc('ramo')));
    P.push(C(g, v(s * 0.02 * QX, yQ, 0.088 + QZ), 0.017, 0.015, 'pele', dc('corpo')));
  }
  P.push(B(v(0, 1.6 - CF * 0.008 + SB * 0.006, 0.036), v(0.038 * MX * LW * (1 - SB * 0.06), 0.022 + CF * 0.006 - SB * 0.003, 0.042), 0.025, null, 'pele', dc('massa')));
  P.push(E(v(0, yQ + 0.002, 0.094 + QZ), v(0.025 * QX, 0.02, 0.02), 'pele', dc('queixo')));
  P.push(E(v(0, 1.623 - CF * 0.004, 0.09 - (1 - FO) * 0.012 - (DJ ? 0.004 : 0)), v((DJ ? 0.026 : 0.029) * FO, 0.025, 0.025), 'pele', dc('boca'))); // pintado: boca sem focinho
  // nariz: dorso, ponta e asas
  const nz = 0.021 * NZ * (1 - SB * 0.1), yN = 1.649 - NY + SB * 0.004;
  P.push(C(v(0, 1.716, 0.104), v(0, yN + 0.006, 0.108 + nz * 0.85), 0.0075 * NL, 0.0092 * NL, 'pele', dc('nariz')));
  P.push(E(v(0, yN, 0.107 + nz), v(0.0112 * NL, 0.011, 0.011), 'pele', dc('nariz')));
  for (const s of [-1, 1]) P.push(E(v(s * (DJ ? 0.0135 : 0.0148) * NL, yN - 0.003, 0.108 + nz * 0.4), v((DJ ? 0.0086 : 0.0098) * NL, DJ ? 0.0082 : 0.0088, DJ ? 0.0092 : 0.01), 'pele', dc('nariz')));
  // lábios
  const yB = 1.614 - CF * 0.006 + SB * 0.004;
  P.push(E(v(0, yB + 0.0048, 0.111 - (1 - FO) * 0.008 - SB * 0.002), v(0.0168, 0.004 * LB, 0.0075), 'labio', dc('labio', { prio: 0.0015 })));
  P.push(E(v(0, yB - 0.0052, 0.109 - (1 - FO) * 0.008 - SB * 0.002), v(0.015, 0.0048 * LB, 0.0075), 'labio', dc('labio', { prio: 0.0015 })));
  // orelhas
  for (const s of [-1, 1]) {
    if (DJ) {
      // orelha fina e deitada para trás, com a concha cavada (de frente não vira calombo)
      P.push(E(v(s * 0.095 * W * CR, 1.684, -0.024), v(0.0075, 0.031 * (r.orelha ?? 1), 0.02), 'pele', dc('orelha')));
      P.push(C(v(s * 0.099 * W * CR, 1.708, -0.036), v(s * 0.102 * W * CR, 1.666, -0.02), 0.0058, 0.005, 'pele', dc('orelha')));
      face.tira.push(E(v(s * 0.106 * W * CR, 1.686, -0.022), v(0.0045, 0.016, 0.01), null, { k: 0.004 }));
    } else {
      P.push(E(v(s * 0.097 * W * CR, 1.683, -0.018), v(0.012, 0.034 * (r.orelha ?? 1), 0.022), 'pele', dc('orelha')));
      P.push(C(v(s * 0.1 * W * CR, 1.71, -0.03), v(s * 0.104 * W * CR, 1.664, -0.012), 0.008, 0.007, 'pele', dc('orelha')));
    }
  }
  // nuca descendo até o pescoço
  P.push(C(v(0, 1.668, -0.068), v(0, 1.57, -0.042), 0.05, 0.048, 'pele', dc('nuca')));
  // órbitas e a fenda da boca
  // com rosto de foto a frente fica lisa: olho, boca e sobrancelha vêm da foto (órbita rasa, sem fenda na boca)
  for (const s of [-1, 1]) face.tira.push(FT ? E(v(s * OX, OY + 0.002, 0.106), v(0.017, 0.0105, 0.007), null, { k: 0.009 })
    : DJ ? E(v(s * OX, OY + 0.0015, 0.102), v(0.0198, 0.0138, 0.0152), null, { k: 0.006 })
    : E(v(s * OX, OY + 0.001, 0.103), v(0.0192, 0.0134, 0.0148), null, { k: 0.007 }));
  if (!FT) face.tira.push(C(v(-0.017, yB, 0.12 - (1 - FO) * 0.008), v(0.017, yB, 0.12 - (1 - FO) * 0.008), DJ ? 0.0014 : 0.0018, DJ ? 0.0014 : 0.0018, null, { k: 0.002 }));

  const grupos = [face];

  // ── sobrancelhas: cadeia de elipsoides achatados sobre o arco ──
  const sb = r.sobr ?? {};
  const se = sb.esp ?? 1, si = sb.cai ?? 0, sa = sb.arco ?? 0, so = sb.sobe ?? 0;
  const sob = { k: 0.006, junta: 0.003, prims: [] };
  for (const s of [-1, 1]) {
    const pts = [[0.017, 1.721 - si * 0.004, 0.111], [0.028, 1.725 + sa * 0.002, 0.112], [0.04, 1.728 + sa * 0.003, 0.11], [0.052, 1.727 + sa * 0.001 + so * 0.003, 0.105], [0.061, 1.723 - sa * 0.002 + so * 0.004, 0.098]];
    const esp = [1.1, 1.05, 1, 0.82, 0.58];
    pts.forEach((q, i) => sob.prims.push(E(v(s * q[0], q[1], q[2] - 0.0035), v(0.0075, 0.0027 * se * esp[i], 0.0042), 'sobr', { ...cab, prio: 0.003, ...(f.foto ? { decal } : {}) })));
  }
  if (!FT && !DJ) grupos.push(sob);

  // ── barba e bigode ──
  if (f.barba) {
    const b = r.barba ?? {};
    const t = b.esp ?? 0.01, len = b.comp ?? 0.03;
    // a barba afina até sumir acima da linha da bochecha (orelha → canto do bigode) e atrás da orelha
    // linha da bochecha vista de frente: sobe do canto da boca (x0, y0) até a costeleta (x1, y1)
    const [x0, y0] = b.canto ?? [0.03, 1.624], [x1, y1] = b.costeleta ?? [0.092, 1.69];
    const kx = (y1 - y0) / (x1 - x0);
    const ln = Math.hypot(kx, 1);
    const linha = [-kx / ln, 1 / ln, 0, (y0 - kx * x0) / ln, 2.4, 1];
    const atras = plano([0, 0, -1], [0, 0, b.atras ?? -0.04], 1.6);
    const fz = { ruido: b.ruido ?? 0.0009, sulcos: [430, 0.0007] };
    const reg = b.mescla ? (x, y, z) => (Math.sin(x * 1500 + Math.sin(y * 160) * 3 + z * 1100) * Math.sin(y * 230 + x * 700) > 0.22 ? 'barba2' : 'barba') : 'barba';
    const PB = DJ ? 0.012 : 0.004; // pintado: barba ganha a cor com folga (sem empate serrilhado na beira da boca)
    const bd = { ...cab, ...fz, prio: PB, rampa: [linha, atras] };
    const g = { k: 0.012, junta: DJ ? 0.011 : 0.005, prims: [], tira: [] }; // junta maior: a quina viva barba-rosto virava degrau da grade
    // no rosto pintado a barba não passa por cima da boca: o lábio pintado aparece inteiro
    const esp = DJ ? { bochecha: 0.62, ramo: 0.7, corpo: 0.95, massa: 0.75, queixo: 1.15 } : { bochecha: 0.62, ramo: 0.7, corpo: 0.95, massa: 1, queixo: 1.15, boca: 0.85 };
    for (const p of P) if (esp[p.parte]) g.prims.push(inflar(p, t * esp[p.parte], { reg, ...bd }, !!f.foto));
    // barba descendo do queixo (comprimento)
    if (len > 0) {
      const ponta = b.ponta ?? 0.5;
      const dF = f.foto ? { decal } : {};
      g.prims.push(E(v(0, yQ - len * 0.42, 0.082 + QZ - len * 0.22), v(0.034 + t * 0.6 + (b.largo ?? 0), 0.018 + len * 0.5, 0.024 + t * 0.4), reg, { ...cab, ...fz, prio: PB, ...dF }));
      g.prims.push(C(v(0, yQ - len * 0.2, 0.088 + QZ), v(0, yQ - len * 1.02, 0.076 + QZ - len * 0.35), 0.028, 0.028 * (1 - ponta) + 0.006, reg, { ...cab, ...fz, prio: PB, ...dF }));
    }
    // abre a boca (o lábio de baixo aparece)
    if (!FT && !DJ) g.tira.push(E(v(0, yB - 0.002, 0.12), v(0.0185, 0.0118, 0.02), null, { k: 0.005 }));
    grupos.push(g);
    // bigode: cheio no lábio de cima, descendo nos cantos até a barba (ferradura)
    const bg = { k: 0.008, junta: DJ ? 0.008 : 0.004, prims: [] };
    const bgE = b.bigode ?? 1;
    for (const s of [-1, 1]) {
      const dF = f.foto ? { decal } : {};
      bg.prims.push(C(v(s * 0.004, yB + 0.0168, 0.12), v(s * 0.024, yB + 0.006, 0.112), 0.0068 * bgE, 0.0056 * bgE, reg, { ...cab, ...fz, prio: PB + 0.001, ...dF }));
      bg.prims.push(C(v(s * 0.024, yB + 0.006, 0.112), v(s * 0.028, yB - 0.014, 0.103), 0.0056 * bgE, 0.0062 * bgE, reg, { ...cab, ...fz, prio: PB + 0.001, ...dF }));
    }
    grupos.push(bg);
  }

  // ── cabelo ──
  const capa = (folga, frente, extra = {}) => {
    const corte = [plano([0, 0, 1], [0, 0, frente]), plano([0, -1, 0.78], [0, r.nucaCabelo ?? 1.703, 0])];
    return [E(v(0, 1.742, -0.02), v(0.096 * W * CR + folga, 0.114 * CY + folga, 0.122 + folga), 'cabelo', { ...cab, prio: 0.004, corte, ...extra }),
      E(v(0, 1.705, -0.072), v(0.084 * W * CR + folga, 0.088 + folga, 0.074 + folga), 'cabelo', { ...cab, prio: 0.004, corte, ...extra })];
  };
  if (f.cabelao) {
    // cabelo liso comprido: massa atrás das orelhas caindo até as costas, mechas na frente do ombro
    const ch = { k: 0.024, junta: 0.006, prims: [] };
    const solto = { cadeia: [['peito', -9, 1.5], ['cabeca', 1.57, 9]] };
    const mecha = { sulcos: [420, 0.0007] };
    ch.prims.push(...capa(0.007, 0.06));
    ch.prims.push(B(v(0, 1.58, -0.09), v(0.082, 0.13, 0.024), 0.03, null, 'cabelo', { ...solto, prio: 0.004, ...mecha }));
    for (const s of [-1, 1]) {
      // cortina do lado (achatada, atrás da orelha)
      ch.prims.push(B(v(s * 0.09, 1.575, -0.048), v(0.012, 0.125, 0.03), 0.014, null, 'cabelo', { ...solto, prio: 0.004, ...mecha }));
      // mecha da frente: passa na frente da orelha e cai no peito
      ch.prims.push(C(v(s * 0.092, 1.72, 0.03), v(s * 0.097, 1.6, 0.022), 0.013, 0.014, 'cabelo', { ...solto, prio: 0.004, ...mecha }));
      ch.prims.push(C(v(s * 0.097, 1.6, 0.022), v(s * 0.115, 1.45, 0.012), 0.014, 0.008, 'cabelo', { ...solto, prio: 0.004, ...mecha }));
    }
    grupos.push(ch);
  } else if (f.estilo !== 'careca' && !r.semCabelo) {
    grupos.push({ k: 0.01, junta: 0.004, prims: capa(0.0045, 0.05, { ruido: 0.0008 }) });
  }

  for (const g of grupos) for (const p of [...g.prims, ...(g.tira ?? [])]) escalar(p, PV, HS);
  const K = (a) => ptEsc(a, PV, HS);
  const info = {
    olhos: [K(v(-OX, OY, OZ)), K(v(OX, OY, OZ))], OR: OR * HS,
    orelha: DJ ? [K(v(-0.101 * W * CR, 1.657, -0.022)), K(v(0.101 * W * CR, 1.657, -0.022))] : [K(v(-0.104 * W * CR, 1.656, -0.012)), K(v(0.104 * W * CR, 1.656, -0.012))],
    bone: K(v(0, 1.734, -0.02)), boneR: v(0.104 * W * CR * HS, 0.125 * CY * HS, 0.133 * HS),
    boca: K(v(0, yB, 0.11)), queixo: K(v(0, yQ, 0.09)), testa: K(v(0, 1.79, 0.08)),
    // medidas sem escala para a pintura do rosto (quem pinta aplica HS em volta de PV)
    med: { OX, OY, yB, yN, yQ, W, MX, NL, CF, SB, FO },
    HS, PV,
  };
  const top = PV[1] + (1.9 - PV[1]) * HS;
  const modelo = { grupos, limites: [-0.165 * HS, 0.165 * HS, f.cabelao ? 1.4 : 1.47, top, -0.18 * HS, 0.155 * HS], ao: 0.006, balde: [0.03, 0.03], normalGrade: true };
  return { modelo, info };
}
