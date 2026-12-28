/**
 * Animação por poses-chave no espaço do boneco (alvo de mão e pé + quadril,
 * tronco e cabeça), resolvidas por IK. Cada golpe tem pelo menos cinco
 * batidas: preparação → segura (mais funda, ~0,08 s) → solta (saída de
 * quarta potência) → passa do ponto → volta para a guarda.
 *
 * Os tempos de acerto (hits) ficam junto da pose: mudou a batida, muda o acerto.
 */
import { pose, POSE_GUARDA, POSE_PARADO, IX, NPOSE } from './boneco3d.js';

const EASE = {
  l: (t) => t,
  s: (t) => t * t * (3 - 2 * t),
  q: (t) => 1 - (1 - t) ** 4, // solta: rápido no começo, assenta no fim
  e: (t) => t * t, // entra devagar
  o: (t) => 1 - (1 - t) * (1 - t),
};

const G = POSE_GUARDA;
/** keys: [t (0..1), partes da pose, easing até esta chave] */
function clip(dur, keys, extra = {}) {
  return { dur, keys: keys.map(([t, o, e]) => ({ t, p: pose(o, extra.base ?? G), e: EASE[e ?? 's'] })), ...extra };
}

// ─── Golpes do jogador ────────────────────────────────────
// hit: t (fração), ef (membro que acerta), alc (m), arco (graus, meia-abertura), peso, knock: 0 leve, 1 médio, 2 derruba
// avanco: [[t0, t1, m/s]] passo para a frente durante o golpe

export const GOLPES = {
  jab: clip(0.3, [
    [0, {}],
    [0.2, { twist: -0.44, lean: 0.04, LH: [0.15, 1.16, 0.22] }],
    [0.3, { twist: -0.5, lean: 0.02, LH: [0.16, 1.14, 0.18] }, 'e'],
    [0.42, { twist: 0.08, lean: 0.22, hz: 0.06, LH: [0.02, 1.26, 0.82], RH: [-0.15, 1.14, 0.24] }, 'q'],
    [0.56, { twist: 0.12, lean: 0.24, hz: 0.07, LH: [0.0, 1.28, 0.86] }, 'o'],
    [1, {}],
  ], { hits: [{ t: 0.42, ef: 'LH', alc: 1.05, arco: 60, peso: 1, knock: 0 }], avanco: [[0.25, 0.48, 1.4]], cancel: 0.55 }),

  direto: clip(0.34, [
    [0, {}],
    [0.18, { twist: -0.56, lean: 0.05, hy: -0.09, RH: [-0.23, 1.1, 0.04] }],
    [0.3, { twist: -0.64, hy: -0.1, RH: [-0.25, 1.08, -0.01] }, 'e'],
    [0.44, { twist: 0.5, lean: 0.26, hz: 0.1, RH: [-0.02, 1.28, 0.88], LH: [0.15, 1.18, 0.2] }, 'q'],
    [0.58, { twist: 0.56, lean: 0.28, hz: 0.11, RH: [0.02, 1.28, 0.92] }, 'o'],
    [1, {}],
  ], { hits: [{ t: 0.44, ef: 'RH', alc: 1.15, arco: 60, peso: 1.1, knock: 0 }], avanco: [[0.3, 0.5, 1.8]], cancel: 0.58 }),

  chute: clip(0.4, [
    [0, {}],
    [0.2, { lean: -0.04, hy: -0.06, RF: [-0.14, 0.36, -0.02] }],
    [0.32, { lean: -0.1, hy: -0.06, RF: [-0.12, 0.52, 0.1] }, 'e'],
    [0.46, { lean: -0.28, hz: -0.04, RF: [-0.08, 0.86, 0.8], RH: [-0.26, 1.12, 0.0], LH: [0.24, 1.14, 0.12] }, 'q'],
    [0.6, { lean: -0.32, RF: [-0.07, 0.9, 0.84], RH: [-0.27, 1.1, -0.02] }, 'o'],
    [0.8, { RF: [-0.15, 0.3, 0.16] }],
    [1, {}],
  ], { hits: [{ t: 0.46, ef: 'RF', alc: 1.3, arco: 55, peso: 1.15, knock: 0 }], avanco: [[0.3, 0.5, 1.2]], cancel: 0.62 }),

  joelhada: clip(0.38, [
    [0, {}],
    [0.2, { lean: 0.02, RH: [-0.12, 1.34, 0.5], LH: [0.12, 1.34, 0.5] }],
    [0.32, { lean: -0.06, RH: [-0.12, 1.32, 0.56], LH: [0.12, 1.32, 0.56], RF: [-0.12, 0.22, -0.06] }, 'e'],
    [0.46, { lean: 0.26, hy: 0.02, RH: [-0.1, 1.04, 0.46], LH: [0.1, 1.04, 0.46], RF: [-0.1, 0.56, 0.34] }, 'q'],
    [0.6, { lean: 0.3, RF: [-0.1, 0.6, 0.36] }, 'o'],
    [1, {}],
  ], { hits: [{ t: 0.46, ef: 'RK', alc: 0.95, arco: 55, peso: 1.2, knock: 0 }], avanco: [[0.3, 0.5, 1.6]], cancel: 0.6 }),

  // Finalizadores, como na roda de verdade.
  moinho: clip(0.72, [[0, {}], [1, {}]], {
    fn: (u, p) => {
      // dobrado pra frente, os dois braços girando em roda (três voltas)
      const k = Math.min(1, u / 0.12) * Math.min(1, (1 - u) / 0.14);
      const a = u * Math.PI * 6;
      p[IX.lean] += 0.75 * k; p[IX.hy] += -0.12 * k; p[IX.hp] += -0.2 * k;
      p[IX.twist] += Math.sin(a) * 0.35 * k;
      const sy = 1.08, sz = 0.36, r = 0.52;
      const mix = (i, v) => { p[i] = p[i] + (v - p[i]) * k; };
      mix(IX.RH, -0.36); mix(IX.RH + 1, sy + Math.cos(a) * r); mix(IX.RH + 2, sz + Math.sin(a) * r);
      mix(IX.LH, 0.36); mix(IX.LH + 1, sy + Math.cos(a + Math.PI) * r); mix(IX.LH + 2, sz + Math.sin(a + Math.PI) * r);
    },
    hits: [{ t: 0.3, ef: 'RH', alc: 1.25, arco: 75, peso: 0.75, knock: 0 }, { t: 0.55, ef: 'LH', alc: 1.25, arco: 75, peso: 0.75, knock: 0 }, { t: 0.8, ef: 'RH', alc: 1.3, arco: 80, peso: 0.9, knock: 2 }],
    avanco: [[0.1, 0.85, 1.0]], cancel: 0.9,
  }),

  giratorio: clip(0.58, [
    [0, {}],
    [0.22, { hy: -0.14, lean: 0.1, twist: 0.3, RF: [-0.22, 0.08, -0.12] }],
    [0.34, { hy: -0.16, lean: 0.12, twist: 0.42, spin: 0.25 }, 'e'],
    [0.6, { spin: Math.PI * 1.35, lean: -0.22, roll: -0.25, hy: -0.02, RF: [-0.98, 0.86, 0.1], RH: [-0.1, 1.2, -0.25], LH: [0.35, 1.1, 0.1] }, 'q'],
    [0.76, { spin: Math.PI * 2, lean: -0.2, roll: -0.2, RF: [-0.9, 0.8, 0.22], RH: [-0.1, 1.2, -0.2], LH: [0.35, 1.1, 0.12] }, 'o'],
    [1, { spin: Math.PI * 2 }],
  ], { hits: [{ t: 0.62, ef: 'RF', alc: 1.45, arco: 180, peso: 1.9, knock: 2 }], avanco: [[0.3, 0.7, 0.8]], cancel: 0.9 }),

  crowdkill: clip(0.8, [
    [0, {}],
    [0.1, { lean: 0.36, hy: -0.12, RH: [-0.52, 1.28, -0.36], LH: [0.3, 1.0, 0.32] }],
    [0.22, { lean: 0.4, hy: -0.14, twist: -0.6, RH: [-0.56, 1.3, -0.42] }, 'e'],
    [0.42, { twist: 0.75, lean: 0.36, RH: [0.16, 1.24, 0.88], LH: [0.32, 0.92, -0.1] }, 'q'],
    [0.54, { twist: 0.3, lean: -0.18, RF: [-0.1, 0.58, 0.18], RH: [-0.1, 1.2, 0.4] }],
    [0.72, { lean: -0.36, twist: -0.2, RF: [-0.05, 1.28, 0.86], RH: [-0.32, 1.1, -0.12], LH: [0.32, 1.12, 0.0] }, 'q'],
    [0.84, { lean: -0.38, RF: [-0.04, 1.3, 0.88] }, 'o'],
    [1, {}],
  ], {
    hits: [{ t: 0.42, ef: 'RH', alc: 1.25, arco: 70, peso: 1.1, knock: 1 }, { t: 0.72, ef: 'RF', alc: 1.4, arco: 60, peso: 1.4, knock: 2 }],
    avanco: [[0.08, 0.4, 3.8], [0.5, 0.7, 1.2]], cancel: 0.9,
  }),

  sidetoside: clip(0.9, [[0, {}], [1, {}]], {
    fn: (u, p) => {
      const k = Math.min(1, u / 0.08) * Math.min(1, (1 - u) / 0.1);
      if (u < 0.68) {
        // base baixa, varrendo os braços de um lado para o outro
        const a = Math.sin((u / 0.68) * Math.PI * 3);
        p[IX.hy] += -0.2 * k; p[IX.lean] += 0.35 * k; p[IX.hx] += a * 0.22 * k; p[IX.twist] += a * 0.9 * k;
        p[IX.RH] = -0.3 + a * 0.5; p[IX.RH + 1] = 1.0; p[IX.RH + 2] = 0.55 - Math.abs(a) * 0.15;
        p[IX.LH] = 0.3 + a * 0.5; p[IX.LH + 1] = 1.0; p[IX.LH + 2] = 0.55 - Math.abs(a) * 0.15;
        p[IX.RF] = -0.3; p[IX.LF] = 0.3;
      } else {
        // fecha com voadora
        const v = (u - 0.68) / 0.32;
        const arco = Math.sin(v * Math.PI);
        p[IX.lift] += arco * 0.55; p[IX.lean] += -0.4 * arco; p[IX.hy] += -0.1 * arco;
        p[IX.RF] = -0.05; p[IX.RF + 1] = 0.6 + 0.6 * arco; p[IX.RF + 2] = 0.3 + 0.6 * arco;
        p[IX.LF] = 0.14; p[IX.LF + 1] = 0.42 * arco + 0.08; p[IX.LF + 2] = -0.1;
        p[IX.RH] = -0.4; p[IX.RH + 1] = 1.3; p[IX.RH + 2] = -0.1;
        p[IX.LH] = 0.4; p[IX.LH + 1] = 1.35; p[IX.LH + 2] = 0;
      }
    },
    hits: [{ t: 0.17, ef: 'RH', alc: 1.25, arco: 90, peso: 0.6, knock: 0 }, { t: 0.4, ef: 'LH', alc: 1.25, arco: 90, peso: 0.6, knock: 0 }, { t: 0.6, ef: 'RH', alc: 1.25, arco: 90, peso: 0.6, knock: 0 }, { t: 0.84, ef: 'RF', alc: 1.4, arco: 60, peso: 1.1, knock: 2 }],
    avanco: [[0.05, 0.66, 0.7], [0.68, 0.95, 4.0]], cancel: 0.95,
  }),

  twostep: clip(0.8, [[0, {}], [1, {}]], {
    fn: (u, p) => {
      // chutinhos alternados avançando, com saltinho
      const n = 5, x = Math.min(n - 0.001, u * n), i = Math.floor(x), f = x - i;
      const lado = i % 2 === 0 ? IX.RF : IX.LF;
      const e = Math.sin(f * Math.PI);
      p[IX.lift] += Math.abs(Math.sin(x * Math.PI)) * 0.08;
      p[IX.lean] += -0.15; p[IX.hy] += -0.04;
      p[lado + 1] = 0.08 + e * 0.5; p[lado + 2] = 0.05 + e * 0.62;
      p[IX.twist] = (i % 2 === 0 ? 0.25 : -0.25) * e;
      p[IX.RH] = -0.3; p[IX.RH + 1] = 1.25 + (i % 2) * 0.1; p[IX.RH + 2] = 0.05;
      p[IX.LH] = 0.3; p[IX.LH + 1] = 1.25 + ((i + 1) % 2) * 0.1; p[IX.LH + 2] = 0.05;
    },
    hits: [0, 1, 2, 3, 4].map((i) => ({ t: (i + 0.5) / 5, ef: i % 2 === 0 ? 'RF' : 'LF', alc: 1.15, arco: 60, peso: 0.5, knock: i === 4 ? 2 : 0 })),
    avanco: [[0.02, 0.95, 2.0]], cancel: 0.92,
  }),

  // Esquiva + ataque: voadora.
  voadora: clip(0.6, [
    [0, { hy: -0.15, lean: 0.2 }],
    [0.15, { hy: -0.2, lean: 0.25, RF: [-0.12, 0.2, 0.0], LF: [0.12, 0.2, 0.0] }, 'e'],
    [0.4, { lift: 0.65, lean: -0.42, RF: [-0.04, 1.05, 0.9], LF: [0.15, 0.55, -0.12], RH: [-0.42, 1.35, -0.12], LH: [0.42, 1.4, 0.0] }, 'q'],
    [0.62, { lift: 0.5, lean: -0.45, RF: [-0.03, 1.08, 0.92], LF: [0.15, 0.55, -0.12], RH: [-0.42, 1.35, -0.12], LH: [0.42, 1.4, 0.0] }],
    [0.84, { lift: 0, hy: -0.18, lean: 0.15 }, 'e'],
    [1, {}],
  ], { hits: [{ t: 0.42, ef: 'RF', alc: 1.4, arco: 55, peso: 1.6, knock: 2 }], avanco: [[0.1, 0.7, 5.2]], cancel: 0.88 }),

  // Contra-ataque depois da esquiva perfeita: gancho de baixo pra cima.
  contra: clip(0.62, [
    [0, { hy: -0.2, lean: 0.35, twist: -0.6, RH: [-0.3, 0.75, 0.15] }],
    [0.22, { hy: -0.26, lean: 0.42, twist: -0.75, RH: [-0.34, 0.68, 0.05] }, 'e'],
    [0.42, { hy: 0.05, lean: -0.25, twist: 0.4, RH: [-0.04, 1.75, 0.55], LH: [0.25, 1.0, 0.1], lift: 0.12 }, 'q'],
    [0.58, { hy: 0.06, lean: -0.3, twist: 0.45, RH: [-0.02, 1.85, 0.5], lift: 0.14 }, 'o'],
    [1, {}],
  ], { hits: [{ t: 0.42, ef: 'RH', alc: 1.5, arco: 70, peso: 3.2, knock: 2 }], avanco: [[0.05, 0.4, 2.0]], cancel: 0.9 }),
};

// ─── Especiais (barra de MOSH cheia) ──────────────────────

export const ESPECIAIS = {
  // Lingão: ergue o baixo e bate no chão. Onda de grave.
  grave: clip(1.0, [
    [0, {}],
    [0.25, { hy: 0.02, lean: -0.25, RH: [-0.15, 2.0, -0.1], LH: [0.2, 2.05, 0.0] }],
    [0.42, { hy: 0.04, lean: -0.32, RH: [-0.12, 2.1, -0.2], LH: [0.2, 2.15, -0.1] }, 'e'],
    [0.55, { hy: -0.3, lean: 0.75, RH: [-0.1, 0.55, 0.75], LH: [0.2, 0.75, 0.95] }, 'q'],
    [0.75, { hy: -0.32, lean: 0.8, RH: [-0.1, 0.5, 0.78], LH: [0.2, 0.7, 0.98] }],
    [1, {}],
  ], { instr: true, efeito: { t: 0.55 } }),
  // Pucci: rajada de baquetadas na frente.
  blast: clip(1.1, [[0, {}], [1, {}]], {
    fn: (u, p) => {
      const k = Math.min(1, u / 0.1) * Math.min(1, (1 - u) / 0.1);
      const a = u * Math.PI * 2 * 9;
      p[IX.lean] += 0.3 * k; p[IX.hy] += -0.1 * k;
      p[IX.RH] = -0.18; p[IX.RH + 1] = 1.0 + Math.max(0, Math.sin(a)) * 0.35 * k; p[IX.RH + 2] = 0.5 + Math.max(0, -Math.sin(a)) * 0.2;
      p[IX.LH] = 0.18; p[IX.LH + 1] = 1.0 + Math.max(0, -Math.sin(a)) * 0.35 * k; p[IX.LH + 2] = 0.5 + Math.max(0, Math.sin(a)) * 0.2;
    },
    efeito: { t: 0.1, ate: 0.9 },
  }),
  // Titcho: guitarra apontada pra frente; microfonia atravessa a fila.
  microfonia: clip(1.1, [
    [0, {}],
    [0.2, { lean: -0.1, twist: 0.3, RH: [-0.25, 1.02, 0.25], LH: [0.15, 1.2, 0.75] }],
    [0.32, { lean: -0.15, twist: 0.35, RH: [-0.26, 1.0, 0.22], LH: [0.14, 1.22, 0.8] }, 'e'],
    [0.85, { lean: 0.05, twist: 0.1, RH: [-0.22, 1.04, 0.3], LH: [0.12, 1.25, 0.85], hz: -0.08 }, 'q'],
    [1, {}],
  ], { instr: true, efeito: { t: 0.32, ate: 0.85 } }),
  // Jota: microfone na boca, grito que atordoa todo mundo.
  grito: clip(1.1, [
    [0, {}],
    [0.25, { lean: -0.35, hp: -0.4, hy: 0.02, LH: [0.05, 1.62, 0.22], RH: [-0.35, 1.1, -0.1] }],
    [0.38, { lean: -0.4, hp: -0.45, LH: [0.05, 1.64, 0.2] }, 'e'],
    [0.5, { lean: 0.35, hp: 0.15, hy: -0.12, LH: [0.04, 1.42, 0.38], RH: [-0.55, 1.45, 0.25] }, 'q'],
    [0.85, { lean: 0.4, hp: 0.2, hy: -0.14, LH: [0.04, 1.4, 0.4], RH: [-0.58, 1.48, 0.3] }],
    [1, {}],
  ], { efeito: { t: 0.5 } }),
};

// ─── Movimentos gerais ────────────────────────────────────

export const MOV = {
  // Rolamento de esquiva: a bola gira em volta do meio do corpo.
  esquiva: clip(0.5, [[0, {}], [1, {}]], {
    fn: (u, p) => {
      const k = Math.sin(Math.min(1, u * 1.15) * Math.PI);
      p[IX.pv] = 0.48;
      p[IX.tilt] = Math.min(1, u * 1.15) * Math.PI * 2;
      p[IX.hy] += -0.38 * k; p[IX.lean] += 0.85 * k; p[IX.hp] += 0.4 * k; p[IX.lift] += 0.05 * k;
      const mx = (i, v) => { p[i] += (v - p[i]) * k; };
      mx(IX.RH, -0.12); mx(IX.RH + 1, 0.7); mx(IX.RH + 2, 0.32);
      mx(IX.LH, 0.12); mx(IX.LH + 1, 0.72); mx(IX.LH + 2, 0.3);
      mx(IX.RF, -0.12); mx(IX.RF + 1, 0.3); mx(IX.RF + 2, 0.22);
      mx(IX.LF, 0.12); mx(IX.LF + 1, 0.3); mx(IX.LF + 2, 0.22);
    },
  }),
  // Pega item do chão.
  pega: clip(0.35, [[0, {}], [0.45, { hy: -0.35, lean: 0.7, RH: [-0.15, 0.35, 0.5] }, 'o'], [1, {}]]),
  // Derrubado: voa para trás e cai de costas (pivô nos pés).
  voa: clip(0.5, [
    [0, { lean: -0.3, hp: -0.4 }],
    [0.45, { tilt: -1.0, lift: 0.45, lean: -0.2, hp: -0.3, RH: [-0.55, 1.65, 0.2], LH: [0.55, 1.7, 0.3], RF: [-0.15, 0.25, 0.25], LF: [0.15, 0.3, 0.2] }, 'o'],
    [1, { tilt: -1.52, lift: 0.13, RH: [-0.6, 1.1, 0.15], LH: [0.62, 1.25, 0.1], RF: [-0.16, 0.08, 0.02], LF: [0.14, 0.08, -0.02], hp: 0.3 }, 'e'],
  ], { base: POSE_PARADO }),
  caido: clip(1, [
    [0, { tilt: -1.52, lift: 0.13, RH: [-0.6, 1.1, 0.15], LH: [0.62, 1.25, 0.1], RF: [-0.16, 0.08, 0.02], LF: [0.14, 0.08, -0.02], hp: 0.3 }],
    [1, { tilt: -1.52, lift: 0.13, RH: [-0.6, 1.1, 0.15], LH: [0.62, 1.25, 0.1], RF: [-0.16, 0.08, 0.02], LF: [0.14, 0.08, -0.02], hp: 0.3 }],
  ], { base: POSE_PARADO, loop: true }),
  // Levantar: cabeça primeiro, mãos de apoio, pernas empurram, tronco por último.
  levanta: clip(0.75, [
    [0, { tilt: -1.52, lift: 0.13, RH: [-0.6, 1.1, 0.15], LH: [0.62, 1.25, 0.1], RF: [-0.16, 0.08, 0.02], LF: [0.14, 0.08, -0.02], hp: 0.3 }],
    [0.22, { tilt: -1.4, lift: 0.12, hp: 0.7, lean: 0.25, RH: [-0.35, 0.4, -0.2], LH: [0.35, 0.42, -0.2], RF: [-0.16, 0.08, 0.05], LF: [0.14, 0.08, 0.0] }],
    [0.5, { tilt: -0.85, lift: 0.06, hy: -0.48, lean: 0.75, hp: 0.4, RH: [-0.3, 0.3, -0.28], LH: [0.3, 0.3, -0.28], RF: [-0.16, 0.08, 0.38], LF: [0.14, 0.08, 0.34] }],
    [0.78, { tilt: -0.15, hy: -0.32, lean: 0.55, RH: [-0.2, 0.62, 0.3], LH: [0.2, 0.62, 0.3], RF: [-0.16, 0.08, 0.05], LF: [0.14, 0.08, 0.12] }, 'o'],
    [1, {}],
  ]),
  // Tonto (grito, fim da investida do pato): balança.
  tonto: clip(1.2, [[0, {}], [1, {}]], {
    base: POSE_PARADO, loop: true,
    fn: (u, p) => { const a = u * Math.PI * 2; p[IX.roll] += Math.sin(a) * 0.18; p[IX.lean] += Math.cos(a) * 0.1; p[IX.hp] += Math.sin(a * 2) * 0.2; p[IX.hy] -= 0.05; p[IX.RH + 1] -= 0.08; p[IX.LH + 1] -= 0.08; },
  }),
  // Comemoração: headbang com punho pra cima.
  danca: clip(0.5, [[0, {}], [1, {}]], {
    base: POSE_PARADO, loop: true,
    fn: (u, p) => {
      const a = u * Math.PI * 2;
      p[IX.hp] += 0.35 + Math.sin(a) * 0.45; p[IX.lean] += 0.2 + Math.sin(a) * 0.15; p[IX.hy] += -0.06 + Math.sin(a) * 0.04;
      p[IX.RH] = -0.2; p[IX.RH + 1] = 1.95 + Math.sin(a) * 0.05; p[IX.RH + 2] = 0.15;
      p[IX.RF + 2] = -0.08; p[IX.LF + 2] = 0.12;
    },
  }),
};

// ─── Golpes da polícia ────────────────────────────────────

export const GOLPES_POLICIA = {
  // PM: cassetada de cima pra baixo (preparo longo = aviso).
  cassetada: clip(0.95, [
    [0, {}],
    [0.32, { lean: -0.2, twist: -0.3, hy: 0.02, RH: [-0.3, 1.95, -0.3], LH: [0.25, 1.2, 0.3] }],
    [0.48, { lean: -0.26, twist: -0.36, RH: [-0.32, 2.0, -0.38] }, 'e'],
    [0.6, { lean: 0.38, twist: 0.25, hy: -0.12, RH: [-0.1, 0.95, 0.78], LH: [0.25, 1.1, 0.1] }, 'q'],
    [0.72, { lean: 0.42, twist: 0.3, hy: -0.13, RH: [-0.08, 0.85, 0.8] }, 'o'],
    [1, {}],
  ], { hits: [{ t: 0.6, ef: 'RH', alc: 1.35, arco: 55, dano: 10, knock: 1 }], preparo: 0.48, avanco: [[0.5, 0.65, 2.2]] }),
  // segundo golpe, de lado
  varrida: clip(0.62, [
    [0, { lean: 0.38, twist: 0.25, hy: -0.12, RH: [-0.1, 0.95, 0.78] }],
    [0.28, { lean: 0.1, twist: 0.7, RH: [0.25, 1.3, 0.35] }, 'e'],
    [0.5, { lean: 0.2, twist: -0.7, RH: [-0.75, 1.15, 0.55] }, 'q'],
    [0.66, { lean: 0.22, twist: -0.8, RH: [-0.8, 1.1, 0.45] }, 'o'],
    [1, {}],
  ], { hits: [{ t: 0.5, ef: 'RH', alc: 1.4, arco: 80, dano: 7, knock: 0 }], preparo: 0.28, avanco: [[0.3, 0.55, 1.6]] }),
  // GCM: empurrão com as duas mãos, rápido.
  empurrao: clip(0.7, [
    [0, {}],
    [0.38, { lean: -0.1, hy: -0.1, RH: [-0.2, 1.2, 0.05], LH: [0.2, 1.2, 0.05] }],
    [0.5, { lean: -0.14, hy: -0.12, RH: [-0.21, 1.18, 0.0], LH: [0.21, 1.18, 0.0] }, 'e'],
    [0.62, { lean: 0.35, hz: 0.12, RH: [-0.2, 1.25, 0.85], LH: [0.2, 1.25, 0.85] }, 'q'],
    [0.74, { lean: 0.38, hz: 0.13, RH: [-0.2, 1.25, 0.88], LH: [0.2, 1.25, 0.88] }, 'o'],
    [1, {}],
  ], { hits: [{ t: 0.62, ef: 'RH', alc: 1.3, arco: 50, dano: 7, knock: 1 }], preparo: 0.5, avanco: [[0.5, 0.68, 3.0]] }),
  // PM do gás: arremesso por cima.
  arremesso: clip(1.0, [
    [0, {}],
    [0.45, { lean: -0.3, twist: -0.6, RH: [-0.45, 1.6, -0.45], LH: [0.35, 1.45, 0.45] }],
    [0.6, { lean: -0.32, twist: -0.66, RH: [-0.48, 1.65, -0.5] }, 'e'],
    [0.72, { lean: 0.3, twist: 0.45, RH: [-0.05, 1.7, 0.7], LH: [0.3, 1.0, -0.1] }, 'q'],
    [1, {}],
  ], { preparo: 0.6, solta: 0.7 }),
};

// ─── Animador ─────────────────────────────────────────────

const _a = new Float32Array(NPOSE), _b = new Float32Array(NPOSE);

/** Amostra um clipe em u (0..1) dentro de `out`. */
export function amostrar(c, u, out) {
  const ks = c.keys;
  let i = 0;
  while (i < ks.length - 2 && u > ks[i + 1].t) i++;
  const k0 = ks[i], k1 = ks[Math.min(ks.length - 1, i + 1)];
  const span = Math.max(1e-4, k1.t - k0.t);
  const f = k1.e(Math.max(0, Math.min(1, (u - k0.t) / span)));
  for (let j = 0; j < NPOSE; j++) out[j] = k0.p[j] + (k1.p[j] - k0.p[j]) * f;
  if (c.fn) c.fn(u, out);
  return out;
}

export class Animador {
  constructor(b) {
    this.b = b;
    this.out = Float32Array.from(G);
    this.clip = null;
    this.t = 0;
    this.vel = 1;
    this.fase = 0;
    this.kGuarda = 1;
    this.kAnda = 0;
    this.blend = 0;
    this.fromPose = new Float32Array(NPOSE);
    this.reac = 0; this.reacDur = 0.25; this.reacLado = 1; this.reacForte = 0;
    this.guarda = true;
    this.giroFinal = 0;
  }
  tocar(c, vel = 1) {
    this.fromPose.set(this.out);
    this.blend = c.semBlend ? 0 : 1;
    this.clip = c; this.t = 0; this.vel = vel;
  }
  parar() { if (this.clip) { this.fromPose.set(this.out); this.blend = 1; } this.clip = null; }
  get u() { return this.clip ? Math.min(1, this.t / (this.clip.dur / this.vel)) : 1; }
  get acabou() { return !this.clip || (!this.clip.loop && this.t >= this.clip.dur / this.vel); }
  reagir(forte, lado) { this.reac = 1; this.reacDur = forte ? 0.42 : 0.26; this.reacLado = lado; this.reacForte = forte ? 1 : 0; }

  /** velMov: m/s no chão (para o ciclo de passos). */
  passo(dt, velMov) {
    const o = this.out;
    this.kGuarda += ((this.guarda ? 1 : 0) - this.kGuarda) * Math.min(1, dt * 6);
    const base = _a;
    for (let i = 0; i < NPOSE; i++) base[i] = POSE_PARADO[i] + (G[i] - POSE_PARADO[i]) * this.kGuarda;
    // ciclo de passos
    const corre = Math.min(1.6, velMov / 2.6);
    this.kAnda += ((velMov > 0.15 ? 1 : 0) - this.kAnda) * Math.min(1, dt * 10);
    const passada = 0.2 + corre * 0.12;
    this.fase += dt * (Math.PI * 2 * velMov) / (4 * passada);
    if (this.kAnda > 0.01) {
      const k = this.kAnda, s = Math.sin(this.fase), c = Math.cos(this.fase);
      const ergue = (0.1 + corre * 0.06) * k;
      base[IX.RF + 2] += s * passada * k; base[IX.RF + 1] += Math.max(0, c) * ergue;
      base[IX.LF + 2] += -s * passada * k; base[IX.LF + 1] += Math.max(0, -c) * ergue;
      base[IX.RF] = base[IX.RF] * (1 - k) + -0.12 * k; base[IX.LF] = base[IX.LF] * (1 - k) + 0.12 * k;
      base[IX.hy] += (-0.025 * corre + 0.025 * Math.cos(this.fase * 2)) * k;
      base[IX.lean] += 0.1 * corre * k;
      base[IX.twist] += s * 0.12 * k;
      const braco = (0.12 + 0.1 * corre * (1 - this.kGuarda)) * k;
      base[IX.RH + 2] += -s * braco; base[IX.LH + 2] += s * braco;
    }
    if (this.clip) {
      this.t += dt;
      const c = this.clip;
      let u = this.t / (c.dur / this.vel);
      if (c.loop) u = u % 1; else u = Math.min(1, u);
      amostrar(c, u, _b);
      // golpe com pernas plantadas: só copia o clipe
      o.set(_b);
      if (!c.loop && u >= 1) {
        // fim: giro/rolamento de 360° volta a zero sem salto
        for (const i of [IX.spin, IX.tilt]) if (Math.abs(o[i]) > 6) o[i] = 0;
        this.clip = null;
        this.fromPose.set(o); this.blend = 1;
      }
    } else {
      o.set(base);
    }
    if (this.blend > 0) {
      this.blend = Math.max(0, this.blend - dt / 0.09);
      const k = this.blend * this.blend;
      for (let i = 0; i < NPOSE; i++) o[i] = o[i] + (this.fromPose[i] - o[i]) * k;
    }
    // reação ao golpe (soma por cima)
    if (this.reac > 0) {
      this.reac = Math.max(0, this.reac - dt / this.reacDur);
      const e = Math.sin(this.reac * Math.PI * 0.5) ** 0.7, F = 1 + this.reacForte * 0.8;
      o[IX.lean] -= 0.38 * e * F; o[IX.hp] -= 0.45 * e * F; o[IX.twist] += 0.3 * e * this.reacLado * F;
      o[IX.hz] -= 0.08 * e * F; o[IX.hy] -= 0.03 * e;
      o[IX.RH + 2] -= 0.15 * e; o[IX.LH + 2] -= 0.15 * e; o[IX.RH + 1] += 0.08 * e; o[IX.LH + 1] += 0.1 * e;
    }
    this.b.aplicar(o);
  }
}
