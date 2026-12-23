// Formas básicas con las que se arman los dos motores. Todo está en milímetros.
// Ejes: Y = eje del cilindro, Z = eje del cigüeñal, X = costado del motor.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;

// ---------- Superficies ----------

// Superficie que une varias filas de puntos [x, y, z]. Las filas comparten
// vértices, así que el sombreado es suave dentro de una misma malla.
function malla(filas) {
  const pos = [], uv = [], idx = [];
  const n = filas[0].length;
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const v = new Array(n).fill(0);
  filas.forEach((fila, j) => {
    let u = 0;
    fila.forEach((p, i) => {
      if (i) u += dist(p, fila[i - 1]);
      if (j) v[i] += dist(p, filas[j - 1][i]);
      pos.push(...p);
      uv.push(u, v[i]);
      if (i && j) {
        const d = j * n + i, c = d - 1, b = d - n, a = b - 1;
        idx.push(a, c, b, b, c, d);
      }
    });
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const unir = (lista) => mergeGeometries(lista.map((g) => (g.index ? g : indexar(g))));
function indexar(g) {
  g.setIndex([...Array(g.attributes.position.count).keys()]);
  return g;
}
export { unir };

// Pieza torneada alrededor de Y. Cada tramo es una lista de [radio, y];
// los tramos separados dejan una arista viva entre ellos.
export function torno(tramos, { pasos = 60, desde = 0, largo = TAU } = {}) {
  return unir(tramos.map((tramo) => malla(tramo.map(([r, y]) => {
    const fila = [];
    for (let i = 0; i <= pasos; i++) {
      const t = desde + (largo * i) / pasos;
      fila.push([r * Math.cos(t), y, r * Math.sin(t)]);
    }
    return fila;
  }))));
}

// Convierte una lista simple de puntos en tramos con aristas vivas.
export const aristas = (puntos) => puntos.slice(1).map((p, i) => [puntos[i], p]);

// Cilindro macizo entre y0 e y1, con los bordes biselados.
export function eje(r, y0, y1, bisel = 0.8, opciones) {
  return torno(aristas([
    [0, y0], [r - bisel, y0], [r, y0 + bisel], [r, y1 - bisel], [r - bisel, y1], [0, y1],
  ]), opciones);
}

// Tubo: cilindro con agujero.
export function tubo(ri, re, y0, y1, bisel = 0.4, opciones) {
  return torno(aristas([
    [ri, y0], [re - bisel, y0], [re, y0 + bisel], [re, y1 - bisel], [re - bisel, y1], [ri, y1], [ri, y0],
  ]), opciones);
}

// Pasa una pieza torneada en Y al eje Z (el del cigüeñal).
export const aZ = (g) => g.rotateX(Math.PI / 2);

// ---------- Paredes del bloque y la culata, con un cuarto cortado ----------

export const circulo = (r) => () => r;

// Rectángulo redondeado en coordenadas polares. `der` e `izq` pueden diferir.
export function contorno({ der, izq = der, z, n = 7 }) {
  return (t) => {
    const c = Math.cos(t), s = Math.sin(t);
    const a = c > 0 ? der : izq;
    return (Math.abs(c / a) ** n + Math.abs(s / z) ** n) ** (-1 / n);
  };
}

// Pared entre dos contornos, de y0 a y1. Falta el cuarto X>0, Z>0 para ver
// adentro. Devuelve las caras separadas para darles distinto acabado.
export function pared(ri, re, y0, y1, { bisel = 1, pasos = 132 } = {}) {
  const lazo = [
    ['i', 0, y0 + bisel], ['i', 0, y1 - bisel], ['i', bisel, y1], ['e', bisel, y1],
    ['e', 0, y1 - bisel], ['e', 0, y0 + bisel], ['e', bisel, y0], ['i', bisel, y0],
  ];
  const punto = ([lado, off, y], t) => {
    const r = lado === 'i' ? ri(t) + off : re(t) - off;
    return [r * Math.cos(t), y, r * Math.sin(t)];
  };
  const t0 = Math.PI / 2, t1 = TAU;
  const filas = lazo.map((p) => {
    const f = [];
    for (let i = 0; i <= pasos; i++) f.push(punto(p, t0 + ((t1 - t0) * i) / pasos));
    return f;
  });
  const cara = (k) => malla([filas[k], filas[(k + 1) % 8]]);
  const tapa = (t) => {
    const p = lazo.map((q) => punto(q, t));
    return malla([[p[0], p[1], p[2], p[3]], [p[7], p[6], p[5], p[4]]]);
  };
  return {
    interior: cara(0),
    superior: unir([cara(1), cara(2), cara(3)]),
    exterior: unir([cara(4), cara(5), cara(6), cara(7)]),
    corte: unir([tapa(t0), tapa(t1)]),
  };
}

// ---------- Chapas y perfiles extruidos en Z ----------

export function placa(forma, espesor, bisel = 1) {
  const g = new THREE.ExtrudeGeometry(forma, {
    depth: espesor - 2 * bisel, bevelEnabled: bisel > 0, bevelThickness: bisel,
    bevelSize: bisel, bevelOffset: -bisel, bevelSegments: 1, curveSegments: 26,
  });
  return g.translate(0, 0, -espesor / 2 + bisel);
}

export function poligono(puntos) {
  return new THREE.Shape(puntos.map(([x, y]) => new THREE.Vector2(x, y)));
}

export function aro(ri, re) {
  const f = new THREE.Shape().absarc(0, 0, re, 0, TAU);
  f.holes.push(new THREE.Path().absarc(0, 0, ri, 0, TAU, true));
  return f;
}

// Medio aro: arriba (signo 1) o abajo (signo -1).
export function medioAro(ri, re, signo = 1) {
  const f = new THREE.Shape();
  if (signo > 0) {
    f.absarc(0, 0, re, 0, Math.PI, false);
    f.absarc(0, 0, ri, Math.PI, 0, true);
  } else {
    f.absarc(0, 0, re, Math.PI, TAU, false);
    f.absarc(0, 0, ri, TAU, Math.PI, true);
  }
  f.closePath();
  return f;
}

// Contorno que envuelve dos círculos: uno en el origen y otro a distancia d en Y.
export function gota(r1, r2, d) {
  const a = Math.asin((r1 - r2) / d);
  const f = new THREE.Shape();
  f.absarc(0, 0, r1, Math.PI - a, TAU + a, false);
  f.absarc(0, d, r2, a, Math.PI - a, false);
  f.closePath();
  return f;
}

export function sector(r, desde, hasta) {
  const f = new THREE.Shape();
  f.moveTo(0, 0);
  f.absarc(0, 0, r, desde, hasta, false);
  f.closePath();
  return f;
}

// ---------- Elementos de máquina ----------

// Leva: a cada ángulo le suma la alzada al círculo base. El ángulo se mide
// desde +Y en sentido horario.
export function leva(base, alzada, espesor) {
  const pts = [];
  for (let i = 0; i < 100; i++) {
    const g = (TAU * i) / 100, r = base + alzada(g);
    pts.push([r * Math.sin(g), r * Math.cos(g)]);
  }
  return placa(poligono(pts), espesor, 0.8);
}

export function engranaje(radio, dientes, espesor, { agujero = 10, alivios = 0, fase = 0, alto = 3.4 } = {}) {
  const pts = [], p = TAU / dientes;
  for (let i = 0; i < dientes; i++) {
    const c = fase + i * p;
    for (const [f, r] of [[-0.29, -alto * 0.55], [-0.13, alto * 0.45], [0.13, alto * 0.45], [0.29, -alto * 0.55]]) {
      pts.push([(radio + r) * Math.cos(c + f * p), (radio + r) * Math.sin(c + f * p)]);
    }
  }
  const f = poligono(pts);
  f.holes.push(new THREE.Path().absarc(0, 0, agujero, 0, TAU, true));
  for (let i = 0; i < alivios; i++) {
    const a = (TAU * i) / alivios, rm = (radio + agujero) / 2;
    f.holes.push(new THREE.Path().absarc(rm * Math.cos(a), rm * Math.sin(a), (radio - agujero) * 0.36, 0, TAU, true));
  }
  return placa(f, espesor, 0.5);
}

// Resorte que nace en y=0 y sube hasta `alto`. Se comprime escalando en Y.
export function resorte(radio, alambre, alto, vueltas) {
  class Helice extends THREE.Curve {
    getPoint(t, p = new THREE.Vector3()) {
      const a = t * vueltas * TAU;
      return p.set(radio * Math.cos(a), alambre + t * (alto - 2 * alambre), radio * Math.sin(a));
    }
  }
  return new THREE.TubeGeometry(new Helice(), vueltas * 20, alambre, 7);
}

// Caracol del turbo: un tubo que da la vuelta en Z y se va ensanchando.
export function caracol(radio, r0, r1) {
  const filas = [], m = 18, n = 64;
  for (let j = 0; j <= m; j++) {
    const fila = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, a = t * TAU * 0.96, r = r0 + (r1 - r0) * t, R = radio + r;
      const b = (TAU * j) / m;
      const d = R + r * Math.cos(b);
      fila.push([d * Math.cos(a), d * Math.sin(a), r * Math.sin(b)]);
    }
    filas.push(fila);
  }
  return malla(filas);
}

// Recorrido de una correa que envuelve varias poleas [x, y, r], en orden
// antihorario. Devuelve puntos a paso constante con su normal hacia afuera.
export function recorridoCorrea(poleas, paso = 2) {
  const n = poleas.length, normales = [];
  for (let i = 0; i < n; i++) {
    const [x0, y0, r0] = poleas[i], [x1, y1, r1] = poleas[(i + 1) % n];
    const D = Math.hypot(x1 - x0, y1 - y0), dx = (x1 - x0) / D, dy = (y1 - y0) / D;
    const a = (r0 - r1) / D, b = Math.sqrt(1 - a * a);
    normales.push([a * dx + b * dy, a * dy - b * dx]);
  }
  const crudo = [];
  for (let i = 0; i < n; i++) {
    const [x, y, r] = poleas[i];
    const e = normales[(i + n - 1) % n], s = normales[i];
    const a0 = Math.atan2(e[1], e[0]);
    let a1 = Math.atan2(s[1], s[0]);
    while (a1 < a0) a1 += TAU;
    for (let k = 0; k <= 24; k++) {
      const a = a0 + ((a1 - a0) * k) / 24;
      crudo.push([x + r * Math.cos(a), y + r * Math.sin(a)]);
    }
  }
  crudo.push(crudo[0]);
  const curva = [];
  let total = 0;
  const acum = [0];
  for (let i = 1; i < crudo.length; i++) {
    total += Math.hypot(crudo[i][0] - crudo[i - 1][0], crudo[i][1] - crudo[i - 1][1]);
    acum.push(total);
  }
  const cant = Math.round(total / paso);
  let k = 1;
  for (let i = 0; i < cant; i++) {
    const s = (total * i) / cant;
    while (acum[k] < s) k++;
    const f = (s - acum[k - 1]) / (acum[k] - acum[k - 1] || 1);
    const p = crudo[k - 1], q = crudo[k];
    const tx = q[0] - p[0], ty = q[1] - p[1], L = Math.hypot(tx, ty) || 1;
    curva.push({ x: p[0] + tx * f, y: p[1] + ty * f, nx: ty / L, ny: -tx / L });
  }
  return { curva, total };
}
