/**
 * Worker de escultura: recebe a ficha de um boneco e devolve os arrays da
 * malha (posição, normal, índices, pesos de osso, região, decalque, oclusão).
 */
import { modeloDe } from './corpo.js';
import { modeloCabeca } from './cabeca.js';
import { esculpir } from './escultura.js';

self.onmessage = (e) => {
  const { id, tipo, f, h } = e.data;
  try {
    const modelo = tipo === 'cabeca' ? modeloCabeca(f).modelo : modeloDe(f).modelo;
    const d = esculpir(modelo, h);
    const transf = [d.P.buffer, d.N.buffer, d.ind.buffer, d.skinIndex.buffer, d.skinWeight.buffer, d.reg.buffer, d.reg2.buffer, d.marg.buffer, d.flag.buffer, d.uv.buffer, d.dec.buffer, d.cil.buffer];
    if (d.ao) transf.push(d.ao.buffer);
    self.postMessage({ id, d }, transf);
  } catch (err) {
    self.postMessage({ id, erro: String(err) });
  }
};
