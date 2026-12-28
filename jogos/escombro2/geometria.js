/**
 * Geometria pronta dos bonecos, com cache pela chave do corpo/cabeça.
 * A escultura pode vir de um worker (escultores.js) ou ser feita aqui na hora.
 */
import * as THREE from 'three';
import { esculpir } from './escultura.js';

const cache = new Map();
export const temGeometria = (chave) => cache.has(chave);

/** Monta a BufferGeometry a partir dos arrays da escultura e guarda no cache. */
export function guardarGeometria(chave, d) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(d.P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(d.N, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(d.uv, 2));
  g.setAttribute('decal', new THREE.BufferAttribute(d.dec, 1));
  g.setAttribute('marg', new THREE.BufferAttribute(d.marg, 1));
  g.setAttribute('cil', new THREE.BufferAttribute(d.cil, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(d.skinIndex, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(d.skinWeight, 4));
  g.setIndex(new THREE.BufferAttribute(d.ind, 1));
  g.userData.reg = d.reg;
  g.userData.reg2 = d.reg2;
  g.userData.flag = d.flag;
  g.userData.ao = d.ao;
  g.userData.tempo = d.tempo;
  g.computeBoundingSphere();
  cache.set(chave, g);
  return g;
}

/** Geometria pronta (do cache, ou esculpida agora). */
export function geometriaDe(modelo, chave, h) {
  return cache.get(chave) ?? guardarGeometria(chave, esculpir(modelo, h));
}
