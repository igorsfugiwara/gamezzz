/**
 * Escultura dos bonecos: o corpo é um campo de distância (SDF) feito de
 * elipsoides, cones arredondados e caixas arredondadas, unidos com
 * "smooth min" (emenda macia, como argila). A malha sai por Surface Nets
 * numa grade fina só perto da superfície, e cada vértice ganha:
 *  - região (pele, camisa, calça, tênis, sola, cabelo, barba, meia, cinto, colete, lábio),
 *  - pesos de osso para deformar com o esqueleto (SkinnedMesh),
 *  - UV de decalque (rosto, estampa do peito, tatuagem do braço).
 *
 * Esculpido em pé, na pose "A" (braços um pouco abertos), escala 1.
 */

export const OSSOS = ['quadril', 'barriga', 'peito', 'pescoco', 'cabeca', 'bracoR', 'anteR', 'maoR', 'bracoL', 'anteL', 'maoL', 'coxaR', 'canelaR', 'peR', 'coxaL', 'canelaL', 'peL'];
const O = Object.fromEntries(OSSOS.map((n, i) => [n, i]));
export const REGIOES = ['pele', 'camisa', 'calca', 'sapato', 'sola', 'cabelo', 'barba', 'meia', 'cinto', 'colete', 'labio', 'luva', 'bone', 'sobr', 'barba2', 'tinta'];
const R = Object.fromEntries(REGIOES.map((n, i) => [n, i]));

// ─── SDF ──────────────────────────────────────────────────

function sdElips(px, py, pz, p) {
  const ax = (px - p.cx) / p.rx, ay = (py - p.cy) / p.ry, az = (pz - p.cz) / p.rz;
  const k0 = Math.sqrt(ax * ax + ay * ay + az * az);
  const bx = ax / p.rx, by = ay / p.ry, bz = az / p.rz;
  const k1 = Math.sqrt(bx * bx + by * by + bz * bz);
  return k1 < 1e-9 ? -Math.min(p.rx, p.ry, p.rz) : (k0 * (k0 - 1)) / k1;
}
function sdCone(px, py, pz, p) {
  // cone arredondado (iq): de a (raio r1) até b (raio r2)
  const bax = p.bx - p.ax, bay = p.by - p.ay, baz = p.bz - p.az;
  const l2 = bax * bax + bay * bay + baz * baz, rr = p.r1 - p.r2, a2 = l2 - rr * rr, il2 = 1 / l2;
  const pax = px - p.ax, pay = py - p.ay, paz = pz - p.az;
  const y = pax * bax + pay * bay + paz * baz, z = y - l2;
  const xx = pax * l2 - bax * y, xy = pay * l2 - bay * y, xz = paz * l2 - baz * y;
  const x2 = xx * xx + xy * xy + xz * xz, y2 = y * y * l2, z2 = z * z * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - p.r2;
  if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - p.r1;
  return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - p.r1;
}
function sdCaixa(px, py, pz, p) {
  // caixa arredondada orientada (m = linhas da rotação mundo→local)
  let x = px - p.cx, y = py - p.cy, z = pz - p.cz;
  const m = p.m;
  if (m) { const lx = m[0] * x + m[1] * y + m[2] * z, ly = m[3] * x + m[4] * y + m[5] * z, lz = m[6] * x + m[7] * y + m[8] * z; x = lx; y = ly; z = lz; }
  const qx = Math.abs(x) - p.hx, qy = Math.abs(y) - p.hy, qz = Math.abs(z) - p.hz;
  const ox = Math.max(qx, 0), oy = Math.max(qy, 0), oz = Math.max(qz, 0);
  return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, qy, qz), 0) - p.r;
}
function sdPrim(x, y, z, p, liso = false) {
  let d = p.t === 'e' ? sdElips(x, y, z, p) : p.t === 'c' ? sdCone(x, y, z, p) : sdCaixa(x, y, z, p);
  if (p.corte) for (let i = 0; i < p.corte.length; i++) { const c = p.corte[i]; d = Math.max(d, c[0] * x + c[1] * y + c[2] * z - c[3]); }
  // rampa: além do plano, a camada afina aos poucos (borda de barba sem degrau)
  if (p.rampa) for (let i = 0; i < p.rampa.length; i++) { const c = p.rampa[i]; const e = c[0] * (c[5] ? Math.abs(x) : x) + c[1] * y + c[2] * z - c[3]; if (e > 0) d += e * c[4]; }
  // sulcos verticais (mechas de cabelo)
  if (p.sulcos && !liso) d += p.sulcos[1] * Math.sin(p.sulcos[0] * x + 1.3) * Math.sin(p.sulcos[0] * z + 0.7);
  if (p.ruido && !liso) d += (Math.sin(x * 160 + y * 40) * Math.sin(y * 170 + z * 30) * Math.sin(z * 150 + x * 50)) * p.ruido;
  return d;
}
const smin = (a, b, k) => { if (k <= 0) return Math.min(a, b); const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const smax = (a, b, k) => -smin(-a, -b, k);

function caixaLimite(p, folga) {
  let x0, x1, y0, y1, z0, z1;
  if (p.t === 'e') { const r = Math.max(p.rx, p.ry, p.rz); x0 = p.cx - r; x1 = p.cx + r; y0 = p.cy - r; y1 = p.cy + r; z0 = p.cz - r; z1 = p.cz + r; }
  else if (p.t === 'c') { const r = Math.max(p.r1, p.r2); x0 = Math.min(p.ax, p.bx) - r; x1 = Math.max(p.ax, p.bx) + r; y0 = Math.min(p.ay, p.by) - r; y1 = Math.max(p.ay, p.by) + r; z0 = Math.min(p.az, p.bz) - r; z1 = Math.max(p.az, p.bz) + r; }
  else { const r = Math.hypot(p.hx, p.hy, p.hz) + p.r; x0 = p.cx - r; x1 = p.cx + r; y0 = p.cy - r; y1 = p.cy + r; z0 = p.cz - r; z1 = p.cz + r; }
  return [x0 - folga, x1 + folga, y0 - folga, y1 + folga, z0 - folga, z1 + folga];
}
const distCaixa = (b, x, y, z) => { const dx = Math.max(b[0] - x, 0, x - b[1]), dy = Math.max(b[2] - y, 0, y - b[3]), dz = Math.max(b[4] - z, 0, z - b[5]); return Math.sqrt(dx * dx + dy * dy + dz * dz); };

/**
 * Modelo: grupos de primitivas. Cada grupo: { k (emenda interna), junta (emenda com o resto), prims, tira (subtrações) }.
 * Primitiva: { t, ...forma, reg (região), osso (nome) | cadeia: [[osso, y0, y1], ...] | seg: { a: osso, b: osso, ini, fim } }
 */
export function campo(modelo) {
  for (const g of modelo.grupos) {
    for (const p of [...g.prims, ...(g.tira ?? [])]) p.bb = caixaLimite(p, 0.02);
    const bbs = g.prims.map((p) => p.bb);
    g.bb = [Math.min(...bbs.map((b) => b[0])), Math.max(...bbs.map((b) => b[1])), Math.min(...bbs.map((b) => b[2])), Math.max(...bbs.map((b) => b[3])), Math.min(...bbs.map((b) => b[4])), Math.max(...bbs.map((b) => b[5]))];
  }
  // baldes: para cada célula de 8 cm, só as primitivas que podem importar ali
  const [X0, X1, Y0, Y1, Z0, Z1] = modelo.limites;
  const T = modelo.balde?.[0] ?? 0.08, MARG = modelo.balde?.[1] ?? 0.1;
  const bx = Math.ceil((X1 - X0) / T), by = Math.ceil((Y1 - Y0) / T), bz = Math.ceil((Z1 - Z0) / T);
  const baldes = new Array(bx * by * bz);
  const toca = (b, x0, y0, z0) => b[0] - MARG < x0 + T && b[1] + MARG > x0 && b[2] - MARG < y0 + T && b[3] + MARG > y0 && b[4] - MARG < z0 + T && b[5] + MARG > z0;
  for (let k = 0; k < bz; k++) for (let j = 0; j < by; j++) for (let i = 0; i < bx; i++) {
    const x0 = X0 + i * T, y0 = Y0 + j * T, z0 = Z0 + k * T;
    const gs = [];
    for (const g of modelo.grupos) {
      if (!toca(g.bb, x0, y0, z0)) continue;
      const prims = g.prims.filter((p) => toca(p.bb, x0, y0, z0));
      if (!prims.length) continue;
      gs.push({ k: g.k, junta: g.junta, junto: g.junto, prims, tira: (g.tira ?? []).filter((p) => toca(p.bb, x0, y0, z0)) });
    }
    // as pernas (mesmo "junto") vão juntas no fim
    gs.sort((a, b) => (a.junto ? 1 : 0) - (b.junto ? 1 : 0));
    baldes[i + bx * (j + by * k)] = gs;
  }
  function sdGrupo(g, x, y, z) {
    let d = 1e9;
    const ps = g.prims;
    for (let i = 0; i < ps.length; i++) d = smin(d, sdPrim(x, y, z, ps[i]), g.k);
    const ts = g.tira;
    for (let i = 0; i < ts.length; i++) d = smax(d, -sdPrim(x, y, z, ts[i]), ts[i].k ?? 0.01);
    return d;
  }
  return function sdf(x, y, z) {
    const i = Math.min(bx - 1, Math.max(0, Math.floor((x - X0) / T))), j = Math.min(by - 1, Math.max(0, Math.floor((y - Y0) / T))), k = Math.min(bz - 1, Math.max(0, Math.floor((z - Z0) / T)));
    const gs = baldes[i + bx * (j + by * k)];
    if (!gs.length) return 0.1;
    let d = 1e9, dj = 1e9, junta = 0.06, temJ = false;
    for (let n = 0; n < gs.length; n++) {
      const g = gs[n];
      const dg = sdGrupo(g, x, y, z);
      if (g.junto) { dj = Math.min(dj, dg); junta = g.junta; temJ = true; }
      else d = g.junta < 0 ? Math.min(d, dg) : smin(d, dg, g.junta);
    }
    if (temJ) d = smin(d, dj, junta);
    return d;
  };
}

// ─── Surface Nets em faixa estreita ───────────────────────

export function malhar(modelo, h = 0.015) {
  const sdf = campo(modelo);
  const T0 = performance.now();
  const [X0, X1, Y0, Y1, Z0, Z1] = modelo.limites;
  const nx = Math.ceil((X1 - X0) / h) + 1, ny = Math.ceil((Y1 - Y0) / h) + 1, nz = Math.ceil((Z1 - Z0) / h) + 1;
  const N = nx * ny * nz;
  const val = new Float32Array(N);
  // grade grossa (4h): estimativa para pular o que está longe da superfície
  const C = 4, cx = Math.ceil(nx / C) + 1, cy = Math.ceil(ny / C) + 1, cz = Math.ceil(nz / C) + 1;
  const grossa = new Float32Array(cx * cy * cz);
  for (let k = 0; k < cz; k++) for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) grossa[i + cx * (j + cy * k)] = sdf(X0 + i * C * h, Y0 + j * C * h, Z0 + k * C * h);
  const lim = h * 5.4;
  for (let k = 0; k < nz; k++) {
    const fk = k / C, k0 = Math.floor(fk), tk = fk - k0;
    for (let j = 0; j < ny; j++) {
      const fj = j / C, j0 = Math.floor(fj), tj = fj - j0;
      for (let i = 0; i < nx; i++) {
        const fi = i / C, i0 = Math.floor(fi), ti = fi - i0;
        const g = (a, b, c) => grossa[a + cx * (b + cy * c)];
        const e = (1 - tk) * ((1 - tj) * ((1 - ti) * g(i0, j0, k0) + ti * g(i0 + 1, j0, k0)) + tj * ((1 - ti) * g(i0, j0 + 1, k0) + ti * g(i0 + 1, j0 + 1, k0)))
          + tk * ((1 - tj) * ((1 - ti) * g(i0, j0, k0 + 1) + ti * g(i0 + 1, j0, k0 + 1)) + tj * ((1 - ti) * g(i0, j0 + 1, k0 + 1) + ti * g(i0 + 1, j0 + 1, k0 + 1)));
        val[i + nx * (j + ny * k)] = Math.abs(e) > lim ? e : sdf(X0 + i * h, Y0 + j * h, Z0 + k * h);
      }
    }
  }
  const T1 = performance.now();
  // um vértice por célula cortada (média dos cruzamentos nas arestas)
  const idx = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
  const pos = [];
  const AR = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const cant = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const v = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let neg = 0;
    for (let c = 0; c < 8; c++) { const q = cant[c]; v[c] = val[(i + q[0]) + nx * ((j + q[1]) + ny * (k + q[2]))]; if (v[c] < 0) neg++; }
    if (neg === 0 || neg === 8) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of AR) {
      if ((v[a] < 0) === (v[b] < 0)) continue;
      const t = v[a] / (v[a] - v[b]);
      const A = cant[a], B = cant[b];
      sx += A[0] + (B[0] - A[0]) * t; sy += A[1] + (B[1] - A[1]) * t; sz += A[2] + (B[2] - A[2]) * t; n++;
    }
    idx[i + (nx - 1) * (j + (ny - 1) * k)] = pos.length / 3;
    pos.push(X0 + (i + sx / n) * h, Y0 + (j + sy / n) * h, Z0 + (k + sz / n) * h);
  }
  // quads nas arestas da grade com troca de sinal
  const ind = [];
  const cel = (i, j, k) => idx[i + (nx - 1) * (j + (ny - 1) * k)];
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = val[i + nx * (j + ny * k)];
    // aresta em x
    if (i < nx - 1) {
      const b = val[(i + 1) + nx * (j + ny * k)];
      if ((a < 0) !== (b < 0)) quad(cel(i, j - 1, k - 1), cel(i, j, k - 1), cel(i, j, k), cel(i, j - 1, k), a < 0);
    }
    if (j < ny - 1) {
      const b = val[i + nx * ((j + 1) + ny * k)];
      if ((a < 0) !== (b < 0)) quad(cel(i - 1, j, k - 1), cel(i - 1, j, k), cel(i, j, k), cel(i, j, k - 1), a < 0);
    }
    if (k < nz - 1) {
      const b = val[i + nx * (j + ny * (k + 1))];
      if ((a < 0) !== (b < 0)) quad(cel(i - 1, j - 1, k), cel(i, j - 1, k), cel(i, j, k), cel(i - 1, j, k), a < 0);
    }
  }
  function quad(a, b, c, d, inv) {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (inv) ind.push(a, b, c, a, c, d); else ind.push(a, c, b, a, d, c);
  }
  // projeta na superfície e calcula normal pelo gradiente
  const nv = pos.length / 3;
  const P = new Float32Array(pos), Nn = new Float32Array(nv * 3);
  const e = h * 0.5;
  const T2 = performance.now();
  // amostra trilinear da grade (barato; vale perto da superfície)
  const sv = (x, y, z) => {
    let fx = (x - X0) / h, fy = (y - Y0) / h, fz = (z - Z0) / h;
    fx = Math.max(0, Math.min(nx - 1.001, fx)); fy = Math.max(0, Math.min(ny - 1.001, fy)); fz = Math.max(0, Math.min(nz - 1.001, fz));
    const i = fx | 0, j = fy | 0, k = fz | 0, tx = fx - i, ty = fy - j, tz = fz - k;
    const o = i + nx * (j + ny * k), sy = nx, sz = nx * ny;
    const c00 = val[o] + (val[o + 1] - val[o]) * tx, c10 = val[o + sy] + (val[o + sy + 1] - val[o + sy]) * tx;
    const c01 = val[o + sz] + (val[o + sz + 1] - val[o + sz]) * tx, c11 = val[o + sy + sz] + (val[o + sy + sz + 1] - val[o + sy + sz]) * tx;
    const c0 = c00 + (c10 - c00) * ty, c1 = c01 + (c11 - c01) * ty;
    return c0 + (c1 - c0) * tz;
  };
  const amostra = modelo.normalGrade ? sv : sdf;
  // gradiente tetraédrico (4 avaliações) e um passo de Newton até a superfície
  for (let q = 0; q < nv; q++) {
    let x = P[q * 3], y = P[q * 3 + 1], z = P[q * 3 + 2];
    const a = amostra(x + e, y - e, z - e), b = amostra(x - e, y - e, z + e), c = amostra(x - e, y + e, z - e), dd = amostra(x + e, y + e, z + e);
    const gx = a - b - c + dd, gy = -a - b + c + dd, gz = -a + b - c + dd;
    const gl = Math.hypot(gx, gy, gz) || 1;
    const nxv = gx / gl, nyv = gy / gl, nzv = gz / gl;
    const d = (a + b + c + dd) * 0.25;
    const passo = Math.max(-h * 0.6, Math.min(h * 0.6, d));
    x -= nxv * passo; y -= nyv * passo; z -= nzv * passo;
    Nn[q * 3] = nxv; Nn[q * 3 + 1] = nyv; Nn[q * 3 + 2] = nzv;
    P[q * 3] = x; P[q * 3 + 1] = y; P[q * 3 + 2] = z;
  }
  // corrige a orientação dos triângulos pela normal do campo
  for (let t = 0; t < ind.length; t += 3) {
    const a = ind[t], b = ind[t + 1], c = ind[t + 2];
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    if (fx * Nn[a * 3] + fy * Nn[a * 3 + 1] + fz * Nn[a * 3 + 2] < 0) { ind[t + 1] = c; ind[t + 2] = b; }
  }
  let ao = null;
  if (modelo.ao) {
    ao = new Float32Array(nv);
    const D = modelo.ao;
    for (let q = 0; q < nv; q++) {
      const x = P[q * 3], y = P[q * 3 + 1], z = P[q * 3 + 2], a = Nn[q * 3], b = Nn[q * 3 + 1], c = Nn[q * 3 + 2];
      let oc = 0, w = 1, tw = 0;
      for (let i = 1; i <= 4; i++) {
        const d = D * i;
        oc += w * Math.max(0, d - amostra(x + a * d, y + b * d, z + c * d)) / d; tw += w; w *= 0.7;
      }
      ao[q] = Math.max(0, 1 - (oc / tw) * 1.6);
    }
  }
  malhar.tempos = [T1 - T0, T2 - T1, performance.now() - T2];
  return { P, N: Nn, ind, nv, ao };
}

// ─── Região, pesos e UV de decalque por vértice ───────────

function pesosDe(p, x, y, z, out) {
  if (p.osso) { out.push([O[p.osso], 1]); return; }
  if (p.mix) { for (const [o, w] of p.mix) out.push([O[o], w]); return; }
  if (p.cadeia) {
    // ossos empilhados na vertical (coluna): mistura macia nas fronteiras
    const c = p.cadeia;
    for (let i = 0; i < c.length; i++) {
      const [o, y0, y1] = c[i];
      const w0 = i === 0 ? 1 : smooth(y0 - 0.05, y0 + 0.05, y);
      const w1 = i === c.length - 1 ? 1 : 1 - smooth(y1 - 0.05, y1 + 0.05, y);
      const w = w0 * w1;
      if (w > 0.001) out.push([O[o], w]);
    }
    return;
  }
  if (p.seg) {
    // ao longo do eixo do cone: começo pode puxar o osso de cima, fim o de baixo
    const s = p.seg;
    const bx = p.bx - p.ax, by = p.by - p.ay, bz = p.bz - p.az;
    const t = Math.max(0, Math.min(1, ((x - p.ax) * bx + (y - p.ay) * by + (z - p.az) * bz) / (bx * bx + by * by + bz * bz)));
    let wa = 1;
    if (s.antes && t < s.ini) { const k = 1 - t / s.ini; out.push([O[s.antes], 0.5 * k]); wa -= 0.5 * k; }
    if (s.depois && t > s.fim) { const k = (t - s.fim) / (1 - s.fim); out.push([O[s.depois], 0.5 * k]); wa -= 0.5 * k; }
    out.push([O[s.osso], wa]);
  }
}
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Atributos finais: pesos de osso (4), região, UV de decalque. */
/**
 * Atributos por vértice. Além da região dona, guarda a região vizinha e a
 * margem (com sinal) até a fronteira entre as duas: o shader corta a cor
 * por pixel no zero da margem, e a borda (gola, manga, barra, meia, sola)
 * sai reta em vez de serrilhada pelos triângulos.
 * Uma região dada por função pode devolver [região, vizinha, distância até a troca].
 */
export function atributos(modelo, malha) {
  const prims = modelo.grupos.flatMap((g) => g.prims);
  const { P, nv } = malha;
  const skinIndex = new Uint16Array(nv * 4), skinWeight = new Float32Array(nv * 4);
  const reg = new Uint8Array(nv), reg2 = new Uint8Array(nv), marg = new Float32Array(nv), flag = new Uint8Array(nv * 2);
  const uv = new Float32Array(nv * 2), dec = new Float32Array(nv), cil = new Float32Array(nv * 3);
  const NR = REGIOES.length;
  const sc = new Float64Array(NR), dn = new Array(NR);
  const cand = (r, s, p) => { const i = R[r] ?? 0; if (s < sc[i]) { sc[i] = s; dn[i] = p; } };
  for (let q = 0; q < nv; q++) {
    const x = P[q * 3], y = P[q * 3 + 1], z = P[q * 3 + 2];
    const ds = [];
    let dmin = 1e9;
    sc.fill(1e9); dn.fill(null);
    for (const p of prims) {
      if (distCaixa(p.bb, x, y, z) > 0.06) continue;
      const d = sdPrim(x, y, z, p, true) - (p.prio ?? 0);
      ds.push([p, d]);
      if (d < dmin) dmin = d;
      if (typeof p.reg === 'function') {
        const r = p.reg(x, y, z);
        if (Array.isArray(r)) { cand(r[0], d, p); cand(r[1], d + r[2], p); } else cand(r, d, p);
      } else cand(p.reg, d, p);
    }
    // pesos: mistura das primitivas quase empatadas
    const acc = new Map();
    for (const [p, d] of ds) {
      if (d > dmin + 0.025) continue;
      const f = Math.exp(-(d - dmin) / 0.007);
      const ws = [];
      pesosDe(p, x, y, z, ws);
      for (const [o, w] of ws) acc.set(o, (acc.get(o) ?? 0) + w * f);
    }
    const ord = [...acc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const soma = ord.reduce((s, e) => s + e[1], 0) || 1;
    for (let i = 0; i < 4; i++) { skinIndex[q * 4 + i] = ord[i]?.[0] ?? 0; skinWeight[q * 4 + i] = (ord[i]?.[1] ?? 0) / soma; }
    // região dona (a) e a vizinha mais próxima (b)
    let a = 0;
    for (let i = 1; i < NR; i++) if (sc[i] < sc[a]) a = i;
    if (sc[a] >= 1e8) a = R.pele;
    let b = -1;
    for (let i = 0; i < NR; i++) if (i !== a && sc[i] < 1e8 && (b < 0 || sc[i] < sc[b])) b = i;
    const m = b >= 0 ? Math.min(0.05, sc[b] - sc[a]) : 0.05;
    const lo = b >= 0 ? Math.min(a, b) : a, hi = b >= 0 ? Math.max(a, b) : a;
    reg[q] = lo; reg2[q] = hi; marg[q] = a === lo ? m : -m;
    // decalque: UV da primitiva de quem tem pintura (dona ou vizinha), máscara por região
    const dA = dn[a]?.decal ? dn[a].decal(x, y, z, REGIOES[a]) : null;
    const dB = b >= 0 && dn[b]?.decal ? dn[b].decal(x, y, z, REGIOES[b]) : null;
    const fA = dA ? dA[2] : 0, fB = dB ? dB[2] : (b >= 0 ? 0 : fA);
    flag[q * 2] = (a === lo ? fA : fB) > 0 ? 1 : 0; flag[q * 2 + 1] = (a === lo ? fB : fA) > 0 ? 1 : 0; // Uint8: 0,96 (pelo) também vale
    const u = fA ? dA : fB ? dB : dA ?? dB;
    uv[q * 2] = u ? u[0] : 0; uv[q * 2 + 1] = u ? u[1] : 0; dec[q] = Math.max(fA, fB);
    // mapeamento cilíndrico (braço, perna): guarda o U deslocado de meia volta para tapar a costura
    if (u && u.length > 4) {
      const l0 = u[3], l1 = u[4], w = l1 - l0;
      const t = (u[0] - l0) / w;
      cil[q * 3] = l0 + (((t + 0.5) % 1) + 1) % 1 * w; cil[q * 3 + 1] = l0; cil[q * 3 + 2] = l1;
    }
  }
  return { skinIndex, skinWeight, reg, reg2, marg, flag, uv, dec, cil };
}

/** Esculpe e calcula os atributos: só arrays (roda igual na thread principal e no worker). */
export function esculpir(modelo, h) {
  const m = malhar(modelo, h);
  const a = atributos(modelo, m);
  return { P: m.P, N: m.N, ind: m.ind.length > 65535 ? Uint32Array.from(m.ind) : Uint16Array.from(m.ind), ao: m.ao, ...a, tempo: malhar.tempos };
}
export { O as IDX_OSSO, R as IDX_REG };
