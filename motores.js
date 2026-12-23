// Los dos motores: un cilindro de cada uno, con su mecanismo en movimiento.
//
// Las medidas publicadas llevan una F. El resto son supuestos elegidos para que
// el mecanismo funcione sin chocar (ver documentacion.md).
import * as THREE from 'three';
import {
  aZ, aristas, aro, caracol, circulo, contorno, eje, engranaje, gota, leva, medioAro, pared,
  placa, poligono, recorridoCorrea, resorte, sector, torno, tubo, unir,
} from './geometria.js';

const { sin, cos, sqrt, asin, PI, hypot, atan2 } = Math;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const mod = (a, b) => ((a % b) + b) % b;

// ---------- Materiales ----------

let grano;
function texturaGrano() {
  if (grano) return grano;
  const n = 256, c = document.createElement('canvas');
  c.width = c.height = n;
  const ctx = c.getContext('2d'), img = ctx.createImageData(n, n);
  let semilla = 7;
  const azar = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < n * n; i++) {
    const v = 105 + azar() * 110;
    img.data.set([v, v, v, 255], i * 4);
  }
  ctx.putImageData(img, 0, 0);
  // Un segundo pase borroso da los grumos de la arena del molde.
  ctx.globalAlpha = 0.5;
  ctx.filter = 'blur(2px)';
  ctx.drawImage(c, 0, 0);
  grano = new THREE.CanvasTexture(c);
  grano.wrapS = grano.wrapT = THREE.RepeatWrapping;
  grano.repeat.set(1 / 70, 1 / 70);
  return grano;
}

const ACABADOS = {
  hierro: { color: 0x8b8f92, metalness: 0.6, roughness: 0.55, grano: 1.1 },
  hierroOscuro: { color: 0x5b6066, metalness: 0.6, roughness: 0.5, grano: 1 },
  aluminio: { color: 0xc9ced2, metalness: 0.92, roughness: 0.42, grano: 0.55 },
  mecanizado: { color: 0xd4d7d9, metalness: 1, roughness: 0.24 },
  acero: { color: 0xc0c5c9, metalness: 1, roughness: 0.3 },
  forjado: { color: 0x9da2a6, metalness: 0.88, roughness: 0.46, grano: 0.5 },
  laton: { color: 0xd39b32, metalness: 1, roughness: 0.26 },
  cobre: { color: 0xc8693a, metalness: 1, roughness: 0.3 },
  babbitt: { color: 0xe6e3da, metalness: 0.9, roughness: 0.38 },
  iman: { color: 0x5d7fae, metalness: 0.8, roughness: 0.3 },
  recubrimiento: { color: 0x23262a, metalness: 0.2, roughness: 0.55 },
  goma: { color: 0x17181a, metalness: 0, roughness: 0.72 },
  porcelana: { color: 0xf4f1ea, metalness: 0, roughness: 0.18, clearcoat: 1 },
  plastico: { color: 0x1b1d20, metalness: 0, roughness: 0.4 },
  corte: { color: 0xd8231b, metalness: 0, roughness: 0.42 },
  caliente: { color: 0x7a5442, metalness: 0.8, roughness: 0.55, grano: 1 },
};

function mat(nombre) {
  const { grano: g, ...p } = ACABADOS[nombre];
  // El material físico completo cuesta más; solo hace falta donde hay barniz.
  const Tipo = p.clearcoat ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
  const m = new Tipo({ ...p, side: THREE.DoubleSide });
  if (g) {
    m.bumpMap = texturaGrano();
    m.bumpScale = g;
  }
  return m;
}

const pieza = (geo, acabado, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(geo, mat(acabado));
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  m.userData.acabado = acabado;
  return m;
};

// Junta en una sola malla todo lo que comparte acabado: menos trabajo para la
// placa de video y el mismo dibujo.
function compactar(mallas) {
  const grupos = new Map(), resto = [];
  for (const m of mallas) {
    if (m.isInstancedMesh) { resto.push(m); continue; }
    m.updateMatrix();
    const k = m.userData.acabado;
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(m.geometry.clone().applyMatrix4(m.matrix));
  }
  return [...[...grupos].map(([k, g]) => pieza(unir(g), k)), ...resto];
}

function paredes(ri, re, y0, y1, piel, { interior = piel, superior = piel, ...opc } = {}) {
  const c = pared(ri, re, y0, y1, opc);
  return [
    pieza(c.exterior, piel), pieza(c.interior, interior),
    pieza(c.superior, superior), pieza(c.corte, 'corte'),
  ];
}

const tornillo = (r, h) => unir([
  new THREE.CylinderGeometry(r, r, h, 6).translate(0, h / 2, 0),
  new THREE.CylinderGeometry(r * 1.35, r * 1.35, h * 0.22, 24).translate(0, h * 0.11, 0),
]);

// ---------- Motor: junta las piezas y las mueve ----------

export class Motor {
  constructor(id, { radio, r, L, valvulas }) {
    Object.assign(this, { id, radio, r, L, valvulas, giro: 0.6, nodos: [], raiz: new THREE.Group() });
  }

  // Cada nodo es un grupo que se separa en línea recta (`explota`) y, adentro,
  // otro que hace el movimiento propio de la pieza (`mover`).
  nodo(id, explota, mallas, mover) {
    const desp = new THREE.Group(), g = new THREE.Group();
    g.add(...compactar(mallas.flat()));
    desp.add(g);
    this.raiz.add(desp);
    const caja = new THREE.Box3().setFromObject(g);
    const esfera = caja.getBoundingSphere(new THREE.Sphere());
    const n = {
      id, explota, desp, g, mover, centro: esfera.center, tamano: esfera.radius,
      e: 0, op: 1, mallas: g.children.filter((o) => o.isMesh),
    };
    n.mallas.forEach((m) => { m.userData.nodo = n; });
    this.nodos.push(n);
    return n;
  }

  // Recorrido del pistón, en mm, desde el punto muerto superior.
  recorrido(grados) {
    const { r, L } = this, a = (grados * PI) / 180;
    return r * (1 - cos(a)) + L - sqrt(L * L - (r * sin(a)) ** 2);
  }

  // Grados de cigüeñal entre un punto muerto y el punto en que el pistón está a `mm` de él.
  anguloDesde(punto, mm) {
    let a = 0, b = 90;
    for (let i = 0; i < 40; i++) {
      const c = (a + b) / 2;
      const d = punto === 'arriba' ? this.recorrido(c) : 2 * this.r - this.recorrido(180 - c);
      if (d < mm) a = c; else b = c;
    }
    return a;
  }

  // Altura del techo de la cámara que da la relación de compresión pedida.
  techoPara(relacion, areaCamara, huelgo, cubierta, tazon = 0) {
    const cilindro = PI * this.radio ** 2;
    const muerto = (cilindro * 2 * this.r) / (relacion - 1);
    return cubierta + (muerto - cilindro * huelgo - tazon) / areaCamara;
  }

  // La cuenta inversa: qué compresión da lo que está dibujado.
  relacion(areaCamara, huelgo, cubierta, techo, tazon = 0) {
    const cilindro = PI * this.radio ** 2;
    const muerto = cilindro * huelgo + areaCamara * (techo - cubierta) + tazon;
    return (cilindro * 2 * this.r + muerto) / muerto;
  }

  // Cinemática biela-manivela. giro = 0 es el punto muerto superior de la explosión.
  estado(giro = this.giro) {
    const { r, L } = this;
    const s = sin(giro), c = cos(giro);
    return {
      giro,
      ciclo: mod((giro * 180) / PI, 720),
      munon: V(r * s, r * c),
      perno: r * c + sqrt(L * L - r * r * s * s),
      alfa: asin((r * s) / L),
    };
  }

  actualizar() {
    const s = this.estado();
    for (const n of this.nodos) {
      n.mover?.(n.g, s);
      n.desp.position.copy(n.explota).multiplyScalar(n.e);
    }
    return s;
  }
}

// Perfil suave que sube `h` y despega de la válvula al vencer el `juego`, justo en
// los ángulos en que tiene que abrir y cerrar. Todo en grados de cigüeñal.
export function perfilLeva({ abre, cierra }, h, juego = 0) {
  const centro = (abre + cierra) / 2, media = (cierra - abre) / 2;
  const duracion = (PI * media) / Math.acos(sqrt(juego / h));
  const leva = (ciclo) => {
    const d = mod(ciclo - centro + 360, 720) - 360;
    return Math.abs(d) < duracion / 2 ? h * cos((PI * d) / duracion) ** 2 : 0;
  };
  return { leva, valvula: (ciclo) => Math.max(0, leva(ciclo) - juego) };
}

// Área encerrada por un contorno polar.
export function area(contornoPolar, n = 720) {
  let a = 0;
  for (let i = 0; i < n; i++) a += contornoPolar((i * 2 * PI) / n) ** 2;
  return (a * PI) / n;
}

// ---------- Piezas que comparten ambos motores ----------

function mallasBiela({ L, rMunon, forro, rPerno, ancho, alma, cuello, espesor }, acabado) {
  const ri = rMunon + forro, re = ri + espesor;
  const y0 = re - 3, y1 = L - rPerno - 4;
  const [w0, w1] = cuello;
  const ala = (s) => poligono(s > 0
    ? [[w0 - 5, y0], [w0, y0], [w1, y1], [w1 - 4, y1]]
    : [[-w0 + 5, y0], [-w1 + 4, y1], [-w1, y1], [-w0, y0]]);
  const hombro = (s, dy) => {
    const a = s * (re - 5), b = s * (re + 8);
    return poligono([[Math.min(a, b), dy > 0 ? 0.3 : dy], [Math.max(a, b), dy > 0 ? 0.3 : dy],
      [Math.max(a, b), dy > 0 ? dy : -0.3], [Math.min(a, b), dy > 0 ? dy : -0.3]]);
  };
  const bulon = (s) => unir([
    new THREE.CylinderGeometry(3.6, 3.6, 34, 20).translate(s * (re + 2), -2, 0),
    tornillo(6, 7).rotateX(PI).translate(s * (re + 2), -14, 0),
  ]);
  return {
    cuerpo: [
      pieza(placa(poligono([[-w0, y0], [w0, y0], [w1, y1], [-w1, y1]]), alma, 0.6), acabado),
      pieza(placa(ala(1), ancho * 0.52, 1.2), acabado),
      pieza(placa(ala(-1), ancho * 0.52, 1.2), acabado),
      pieza(placa(aro(rPerno, rPerno + 6.5), ancho * 0.86, 1), acabado, 0, L),
      pieza(placa(medioAro(ri, re, 1), ancho, 0.8), acabado),
      pieza(placa(hombro(1, 13), ancho * 0.72, 1), acabado),
      pieza(placa(hombro(-1, 13), ancho * 0.72, 1), acabado),
    ],
    tapa: [
      pieza(placa(medioAro(ri, re, -1), ancho, 0.8), acabado),
      pieza(placa(hombro(1, -13), ancho * 0.72, 1), acabado),
      pieza(placa(hombro(-1, -13), ancho * 0.72, 1), acabado),
      pieza(bulon(1), 'acero'), pieza(bulon(-1), 'acero'),
    ],
    casquillo: (s) => [pieza(placa(medioAro(rMunon + 0.2, ri - 0.1, s), ancho * 0.9, 0.3), 'babbitt')],
  };
}

const conBiela = (g, s) => {
  g.position.copy(s.munon);
  g.rotation.z = s.alfa;
};
const conPiston = (g, s) => { g.position.y = s.perno; };
const conCiguenal = (g, s) => { g.rotation.z = -s.giro; };

function agregarBiela(m, medidas, acabado, { cuerpo, tapa, arriba, abajo }) {
  const b = mallasBiela({ L: m.L, ...medidas }, acabado);
  m.nodo('biela', cuerpo, b.cuerpo, conBiela);
  m.nodo('biela', tapa, b.tapa, conBiela);
  m.nodo('cojinetes', arriba, b.casquillo(1), conBiela);
  m.nodo('cojinetes', abajo, b.casquillo(-1), conBiela);
}

// Volumen de gas entre el pistón y la culata. No es una pieza: ayuda a ver los tiempos.
function agregarGas(m, corona, techo) {
  const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
  const malla = new THREE.Mesh(new THREE.CylinderGeometry(m.radio - 0.5, m.radio - 0.5, 1, 48).translate(0, 0.5, 0), mat);
  malla.renderOrder = 5;
  malla.raycast = () => {};
  const luz = new THREE.PointLight(0xff7a1a, 0, 260, 0);
  luz.position.set(m.radio * 0.4, techo - 14, m.radio * 0.4);
  m.raiz.add(malla, luz);
  const color = new THREE.Color();
  m.gas = (s, visible) => {
    const y0 = s.perno + corona + 0.3, alto = Math.max(techo - y0, 0.5);
    malla.position.y = y0;
    malla.scale.y = alto;
    const c = s.ciclo;
    let op, llama = 0;
    if (c < 180) {
      llama = Math.exp(-c / 55);
      color.set(0xffb02e).lerp(new THREE.Color(0x8d5a3a), 1 - llama);
      op = 0.2 + 0.7 * llama;
    } else if (c < 360) {
      color.set(0x6f5a50);
      op = 0.22;
    } else if (c < 540) {
      color.set(0x58c6ff);
      op = 0.24;
    } else {
      color.set(0x58c6ff).lerp(new THREE.Color(0x2f6bff), (c - 540) / 180);
      op = 0.24 + (0.3 * (c - 540)) / 180;
    }
    mat.color.copy(color);
    mat.opacity = op * visible;
    malla.visible = visible > 0.02;
    luz.intensity = 5 * llama * visible;
  };
}

// ====================================================================
// Ford T (1908): 95,25 x 101,6 mm, válvulas laterales, un árbol de levas
//
// F = medida publicada (curso de servicio y manual de Ford, en pulgadas).
// S = supuesto. Las que no llevan marca son formas de fantasía.
// ====================================================================

const PULG = 25.4;

export function crearFordT() {
  const R = (3.75 / 2) * PULG, r = 2 * PULG, L = 7 * PULG; // F, F, F
  const m = new Motor('t', { radio: R, r, L, valvulas: 2 });

  // Puesta a punto del manual de 1919, dada como recorrido del pistón: el escape
  // abre 5/16" antes del punto muerto inferior y cierra arriba; la admisión abre
  // 1/16" después de arriba y cierra 9/16" después de abajo.
  const escape = { abre: 180 - m.anguloDesde('abajo', (5 / 16) * PULG), cierra: 360 };
  const admision = { abre: 360 + m.anguloDesde('arriba', PULG / 16), cierra: 540 + m.anguloDesde('abajo', (9 / 16) * PULG) };

  // La leva sube 1/4" y el juego de 1/32" deja la alzada publicada de 7/32".
  const base = (13 / 32) * PULG, subeLeva = PULG / 4, juego = PULG / 32; // F, F, F
  const lado = [[24, perfilLeva(admision, subeLeva, juego)], [-24, perfilLeva(escape, subeLeva, juego)]];

  // Alturas encadenadas desde la cubierta del bloque hacia abajo.
  const cub = 282, asiento = cub + 1.4;
  const largoV = 4.974 * PULG, largoT = (2 + 11 / 32) * PULG; // F, F
  const xV = 78, yL = asiento - largoV - juego - largoT - base; // S, resultado
  const yBore = cub - 6.752 * PULG; // F

  const cil = circulo(R);
  const ext = contorno({ der: 112, izq: 74, z: 70 });
  const guia = (z) => pieza(tubo(4.1, 9, 212, 263), 'hierro', xV, 0, z);
  const carter = contorno({ der: 102, izq: 92, z: 56 }); // S: deja pasar la biela con holgura
  m.nodo('bloque', V(), [
    paredes(carter, contorno({ der: 116, izq: 106, z: 70 }), 9, yBore, 'hierro'),
    paredes(carter, contorno({ der: 128, izq: 118, z: 74 }), 0, 9, 'hierro'),
    paredes(cil, ext, yBore, 132, 'hierro', { interior: 'mecanizado' }),
    paredes(cil, circulo(55), 132, 262, 'hierro', { interior: 'mecanizado' }),
    paredes(contorno({ der: 104, izq: 66, z: 62 }), ext, 132, 262, 'hierro'),
    paredes(cil, ext, 262, cub, 'hierro', { interior: 'mecanizado', superior: 'mecanizado' }),
    guia(24), guia(-24),
  ]);

  // El techo de la cámara queda a la altura que da la compresión publicada.
  const camara = contorno({ der: 102, izq: 50, z: 50, n: 4 });
  const corona = 52.5, junta = 2.4; // S, S
  const techo = m.techoPara(4.5, area(camara), cub - (L + r + corona), cub); // F
  m.nodo('junta', V(0, 62, 0), paredes(camara, ext, cub, cub + junta, 'cobre', { bisel: 0.3 }));

  const alto = techo + 26;
  const bulones = [[-62, 55], [-62, -56], [16, -58], [60, -59], [100, -52]];
  m.nodo('culata', V(0, 130, 0), [
    paredes(camara, ext, cub + junta, techo, 'hierroOscuro'),
    paredes(circulo(0.01), ext, techo, alto, 'hierroOscuro'),
    paredes(circulo(0.01), contorno({ der: 87, izq: 50, z: 46, n: 4 }), alto, alto + 14, 'hierroOscuro', { bisel: 4 }),
    bulones.map(([x, z]) => pieza(tornillo(8, 10), 'acero', x, alto, z)),
  ]);

  const yB = alto + 14;
  m.nodo('bujia', V(0, 178, 0), [
    pieza(eje(7, techo + 2, yB), 'acero', 37),
    pieza(new THREE.CylinderGeometry(13, 13, 13, 6).translate(0, yB + 6.5, 0), 'laton', 37),
    pieza(torno([[[9, yB + 13], [9.5, yB + 20], [7, yB + 36], [5, yB + 54]], [[5, yB + 54], [0, yB + 54]]]), 'porcelana', 37),
    pieza(unir([eje(2.4, yB + 54, yB + 68), eje(5, yB + 58, yB + 63)]), 'laton', 37),
  ]);

  // Pistón de fundición: dos aros arriba del perno y uno abajo.
  const ran = [44, 30.5, -25], anchoRan = PULG / 4, prof = (13 / 64) * PULG; // S, F, F
  const ro = (3.7485 / 2) * PULG, rPerno = (0.74 / 2) * PULG; // F, F
  const perfil = [[0, corona], [ro - 1.5, corona], [ro, corona - 1.5]];
  ran.forEach((y) => perfil.push([ro, y], [ro - prof, y], [ro - prof, y - anchoRan], [ro, y - anchoRan]));
  perfil.push([ro, -44], [ro - 1, -45], [ro - 8, -45], [ro - 8, 43], [0, 43]);
  m.nodo('piston', V(-232, 122, 0), [
    pieza(torno(aristas(perfil)), 'hierro'),
    pieza(aZ(tubo(6, rPerno, -1.75 * PULG, 1.75 * PULG)), 'acero'), // F
    pieza(aZ(tubo(rPerno, 16, 18, 41)), 'hierro'), pieza(aZ(tubo(rPerno, 16, -41, -18)), 'hierro'),
  ], conPiston);
  ran.forEach((y, i) => m.nodo('aros', V(-232, [190, 176, 60][i], 0),
    [pieza(tubo(ro - prof + 0.2, R - 0.03, y - anchoRan + 0.1, y - 0.1, 0.3, { largo: PI * 1.975, desde: i * 2.1 }), 'mecanizado')], conPiston));

  const rMunon = (1.248 / 2) * PULG; // F
  agregarBiela(m, { rMunon, forro: PULG / 8, rPerno, ancho: 38, alma: 5, cuello: [13, 9.5], espesor: 7 }, 'forjado', {
    cuerpo: V(-232, -8, 0), tapa: V(-232, -92, 0), arriba: V(-232, -36, 0), abajo: V(-232, -62, 0),
  });

  // Cigüeñal delgado, sin contrapesos.
  const brazo = () => placa(gota(21, 21.5, r), 11, 1.5);
  m.nodo('ciguenal', V(0, -165, 0), [
    pieza(brazo(), 'forjado', 0, 0, 25), pieza(brazo(), 'forjado', 0, 0, -25),
    pieza(aZ(eje(rMunon, -20, 20)), 'mecanizado', 0, r),
    pieza(aZ(eje(rMunon, 30, 82)), 'mecanizado'), pieza(aZ(eje(rMunon, -96, -30)), 'mecanizado'),
    pieza(aZ(eje(30, -104, -95)), 'acero'),
  ], conCiguenal);

  // Volante con los 16 imanes en V del magneto, de media pulgada (F).
  const enV = poligono([[-29, 158], [-16, 158], [0, 113], [16, 158], [29, 158], [8, 97], [-8, 97]]);
  const imanes = [], bobinas = [];
  for (let i = 0; i < 16; i++) {
    const a = (i * PI) / 8;
    imanes.push(placa(enV, 0.5 * PULG, 1.2).rotateZ(a));
    bobinas.push(aZ(eje(5, 0, 6, 0.8, { pasos: 14 })).translate(0, 104, 9).rotateZ(a));
    for (const x of [-22, 22]) bobinas.push(aZ(eje(4, 0, 6, 0.8, { pasos: 14 })).translate(x, 152, 9).rotateZ(a));
  }
  m.nodo('volante', V(30, 0, -210), [
    pieza(aZ(torno(aristas([[0, -11], [170, -11], [172, -9], [172, 9], [170, 11], [80, 11], [74, 5], [40, 5], [36, 14], [0, 14]]))), 'hierro', 0, 0, -121),
    pieza(unir(imanes), 'iman', 0, 0, -103.6),
    pieza(unir(bobinas), 'laton', 0, 0, -105.8),
  ], conCiguenal);

  // Mando por engranajes: el piñón tiene la mitad del tamaño (F); los dientes son S.
  const D = hypot(xV, yL), dir = atan2(yL, xV), z = 90;
  m.nodo('distribucion', V(-62, -128, 105), [
    pieza(engranaje(D / 3, 24, 13, { agujero: 15.9, fase: dir }), 'acero', 0, 0, z),
  ], conCiguenal);
  m.nodo('distribucion', V(-62, -128, 105), [
    pieza(engranaje((2 * D) / 3, 48, 13, { agujero: 10, alivios: 5, fase: dir + PI + PI / 48 }), 'acero', 0, 0, 0),
  ], (g, s) => { g.position.set(xV, yL, z); g.rotation.z = s.giro / 2; });

  // Un árbol de levas forjado con sus levas (F), dentro del bloque.
  m.nodo('arbol', V(150, -175, -20), [
    pieza(aZ(eje((0.748 / 2) * PULG, -84, 98)), 'acero'),
    ...lado.map(([zz, p]) => pieza(leva(base, (g) => p.leva((2 * g * 180) / PI), (7 / 8) * PULG), 'mecanizado', 0, 0, zz)),
  ], (g, s) => { g.position.set(xV, yL, 0); g.rotation.z = s.giro / 2; });

  // Tren de válvulas: taqué, juego, válvula hacia arriba y resorte.
  const rv = ((1 + 15 / 32) / 2) * PULG, vas = (0.311 / 2) * PULG; // F, F
  for (const [zz, p] of lado) {
    m.nodo('valvulas', V(134, -88, 0), [pieza(unir([eje(0.5 * PULG, 0, 5), eje((0.436 / 2) * PULG, 5, largoT)]), 'acero')],
      (g, s) => g.position.set(xV, yL + base + p.leva(s.ciclo), zz));
    m.nodo('valvulas', V(134, 100, 0), [
      pieza(torno([
        [[0, 0], [rv, 0]], [[rv, 0], [rv, -1.4]], [[rv, -1.4], [rv - 2.4, -3.8]],
        [[rv - 2.4, -3.8], [8.5, -7], [5.2, -13], [vas, -24]], [[vas, -24], [vas, -largoV]], [[vas, -largoV], [0, -largoV]],
      ]), 'acero'),
      pieza(eje(12.5, 10 - largoV, 14 - largoV, 0.6), 'mecanizado'),
    ], (g, s) => g.position.set(xV, asiento + p.valvula(s.ciclo), zz));
    const reposo = 212 - (asiento + 14 - largoV);
    m.nodo('valvulas', V(134, 6, 0), [pieza(resorte(10.5, 1.6, reposo, 5).rotateX(PI), 'acero')], (g, s) => {
      g.position.set(xV, 212, zz);
      g.scale.y = (reposo - p.valvula(s.ciclo)) / reposo;
    });
  }

  // Carburador de tiro ascendente, simplificado.
  const codo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(106, 236, -34), V(138, 236, -34), V(158, 226, -34), V(164, 200, -34), V(164, 178, -34)]), 40, 12, 24);
  m.nodo('aire', V(20, 222, -110), [
    pieza(codo, 'hierro'),
    pieza(eje(19, 176, 183), 'hierro', 164, 0, -34),
    pieza(torno([[[13, 176], [13, 160], [10, 150], [13, 140], [16, 128]], [[16, 128], [12, 128]]]), 'laton', 164, 0, -34),
    pieza(eje(23, 118, 150, 4), 'laton', 196, 0, -34),
    pieza(aZ(eje(2.4, -30, 30)), 'acero', 164, 166, -34),
    pieza(eje(4, 100, 118), 'laton', 196, 0, -34),
  ]);

  agregarGas(m, corona, techo);
  m.ficha = {
    corona: () => corona, radioPiston: ro, faldaBaja: -45, faldaInterior: ro - 8, techo, carter, yBore, arbol: [xV, yL, base + subeLeva],
    valvulas: { admision: lado[0][1], escape: lado[1][1] }, compresion: () => m.relacion(area(camara), cub - (L + r + corona), cub, techo),
    viga: [13, 9.5, 8.5],
  };
  return m;
}

// ====================================================================
// EcoBoost 1.0 (2012): 71,9 x 82,0 mm, cuatro válvulas, turbo
// ====================================================================

export function crearEcoboost() {
  const R = 35.95, r = 41, L = 137;
  const m = new Motor('eco', { radio: R, r, L, valvulas: 4 });
  const cil = circulo(R);
  const ext = contorno({ der: 64, izq: 64, z: 58 });
  // Techo de la cámara para la compresión publicada de 10:1, con el tazón del pistón.
  const corona = 30, tazon = { radio: 21.5, hondo: 3.2 }; // S, F, F
  const techo = m.techoPara(10, PI * R * R, 208.6 - (L + r + corona), 208.6, PI * tazon.radio ** 2 * tazon.hondo);

  // Bloque de fundición con cubierta abierta: la camisa de agua llega hasta arriba.
  const carter = contorno({ der: 83, izq: 83, z: 46 }); // S: deja pasar la biela con holgura
  const nervio = (y) => paredes(contorno({ der: 63, izq: 63, z: 57 }), contorno({ der: 67.5, izq: 67.5, z: 61 }), y, y + 4, 'hierroOscuro');
  m.nodo('bloque', V(), [
    paredes(carter, contorno({ der: 92, izq: 92, z: 58 }), 8, 72, 'hierroOscuro'),
    paredes(carter, contorno({ der: 102, izq: 102, z: 62 }), 0, 8, 'hierroOscuro'),
    paredes(cil, contorno({ der: 92, izq: 92, z: 58 }), 72, 79, 'hierroOscuro', { interior: 'mecanizado' }),
    paredes(cil, ext, 79, 88, 'hierroOscuro', { interior: 'mecanizado' }),
    paredes(cil, circulo(R + 6), 88, 208.6, 'hierroOscuro', { interior: 'mecanizado', superior: 'mecanizado' }),
    paredes(contorno({ der: 56, izq: 56, z: 50 }), ext, 88, 208.6, 'hierroOscuro', { superior: 'mecanizado' }),
    nervio(108), nervio(138), nervio(168),
  ]);

  m.nodo('junta', V(0, 50, 0), paredes(circulo(R + 0.6), ext, 208.6, 209.8, 'acero', { bisel: 0.2 }));

  // Culata de aluminio, con cámara en techo a dos aguas simplificada.
  const cab = contorno({ der: 82, izq: 82, z: 60 });
  m.nodo('culata', V(0, 112, 0), [
    paredes(circulo(R), cab, 209.8, techo, 'aluminio', { interior: 'mecanizado', bisel: 0.6 }),
    paredes(circulo(0.01), cab, techo, 262, 'aluminio'),
    paredes(contorno({ der: 74, izq: 74, z: 51 }), cab, 262, 300, 'aluminio', { superior: 'mecanizado' }),
    paredes(contorno({ der: 74, izq: 74, z: 51 }), contorno({ der: 87, izq: 87, z: 63 }), 296, 303, 'aluminio', { superior: 'mecanizado' }),
    [[-78, 50], [-78, -52], [78, -52]].map(([x, z]) => pieza(tornillo(4.6, 6), 'acero', x, 303, z)),
  ]);

  m.nodo('bujia', V(0, 172, 0), [
    pieza(eje(5, 212, 232, 0.5), 'acero', 0, 0, -6),
    pieza(new THREE.CylinderGeometry(8, 8, 10, 6).translate(0, 237, 0), 'acero', 0, 0, -6),
    pieza(torno([[[6, 242], [5.6, 256], [4, 270]], [[4, 270], [0, 270]]]), 'porcelana', 0, 0, -6),
    pieza(eje(8, 268, 330, 1.5), 'plastico', 0, 0, -6),
    pieza(eje(13, 330, 352, 3), 'plastico', 0, 0, -6),
  ]);

  // Pistón corto de aluminio con falda recubierta.
  const ran = [[24.5, 1.0], [19.2, 1.2], [13.6, 2.0]], ro = R - 0.05; // anchos: F
  const perfil = [[0, corona - tazon.hondo], [tazon.radio - 2, corona - tazon.hondo], [tazon.radio, corona], [ro - 1, corona], [ro, corona - 1]];
  ran.forEach(([y, a]) => perfil.push([ro, y], [ro - 3.6, y], [ro - 3.6, y - a], [ro, y - a]));
  perfil.push([ro, 9]);
  m.nodo('piston', V(-196, 108, 0), [
    pieza(torno(aristas(perfil)), 'aluminio'),
    pieza(torno(aristas([[ro, 9], [ro, -20.9], [ro - 3, -20.9]])), 'recubrimiento'),
    pieza(torno(aristas([[ro - 3, -20.9], [ro - 3, 21], [0, 21]])), 'aluminio'),
    pieza(aZ(tubo(6, 10, -23.5, 23.5)), 'mecanizado'),
    pieza(aZ(tubo(10, 15, 11, 31)), 'aluminio'), pieza(aZ(tubo(10, 15, -31, -11)), 'aluminio'),
  ], conPiston);
  ran.forEach(([y, a], i) => m.nodo('aros', V(-196, 164 - i * 13, 0),
    [pieza(tubo(32.6, R - 0.05, y - a + 0.1, y - 0.1, 0.1, { largo: PI * 1.975, desde: i * 2.1 }), 'mecanizado')], conPiston));

  agregarBiela(m, { rMunon: 20, forro: 2, rPerno: 10, ancho: 21, alma: 3.6, cuello: [12.5, 9.5], espesor: 6 }, 'forjado', {
    cuerpo: V(-196, -6, 0), tapa: V(-196, -78, 0), arriba: V(-196, -30, 0), abajo: V(-196, -52, 0),
  });

  // Cigüeñal de fundición con contrapesos.
  const web = () => unir([
    placa(gota(29, 25, r), 12, 1.2), placa(sector(62, PI * 1.13, PI * 1.87), 12, 1.2),
  ]);
  m.nodo('ciguenal', V(0, -165, 0), [
    pieza(web(), 'hierroOscuro', 0, 0, 18.5), pieza(web(), 'hierroOscuro', 0, 0, -18.5),
    pieza(aZ(eje(20, -13, 13)), 'mecanizado', 0, r),
    pieza(aZ(eje(22, 24, 70)), 'mecanizado'), pieza(aZ(eje(14, 70, 88)), 'mecanizado'),
    pieza(aZ(eje(22, -82, -24)), 'mecanizado'), pieza(aZ(eje(34, -90, -81)), 'acero'),
  ], conCiguenal);

  // Volante desbalanceado a propósito: agujeros de un solo lado.
  const disco = aro(20, 112);
  for (let i = 0; i < 7; i++) {
    const a = PI / 2 + (i - 3) * 0.3;
    disco.holes.push(new THREE.Path().absarc(90 * cos(a), 90 * sin(a), 10, 0, PI * 2, true));
  }
  m.nodo('volante', V(24, 0, -190), [
    pieza(placa(disco, 18, 1.5), 'forjado', 0, 0, -101),
    pieza(engranaje(119, 118, 9, { agujero: 111, alto: 5 }), 'acero', 0, 0, -101),
    pieza(aZ(eje(32, -95, -88)), 'mecanizado'),
    ...[0, 1, 2, 3, 4, 5].map((i) => pieza(aZ(tornillo(5, 6)), 'acero', 25 * cos(i * PI / 3), 25 * sin(i * PI / 3), -90)),
  ], conCiguenal);

  // Tren de válvulas: 17° de inclinación, leva directa sobre el taqué.
  const tau = (17 * PI) / 180, yA = 215, base = 15, largo = 86, taque = 100, h = 8;
  const arbolX = 16 + (taque + base) * sin(tau), arbolY = yA + (taque + base) * cos(tau);
  const inclinado = (lado, zz) => (g, y) => {
    g.rotation.z = -lado * tau;
    g.position.set(lado * (16 + y * sin(tau)), yA + y * cos(tau), zz);
  };
  const abierta = (centro) => perfilLeva({ abre: centro - 116, cierra: centro + 116 }, h); // S
  for (const [lado, p, rv] of [[1, abierta(468), 13.6], [-1, abierta(252), 12]]) {
    const baja = (s) => p.valvula(s.ciclo);
    for (const zz of [14.5, -14.5]) {
      const poner = inclinado(lado, zz);
      m.nodo('valvulas', V(182, -78, 0), [
        pieza(torno([[[0, -2.4], [rv - 0.6, -2.4]], [[rv - 0.6, -2.4], [rv, -1]], [[rv, -1], [rv - 2, 1], [6, 4], [3.4, 10], [2.8, 18]], [[2.8, 18], [2.8, largo]], [[2.8, largo], [0, largo]]]), 'acero'),
      ], (g, s) => poner(g, -baja(s)));
      const alto = 38;
      m.nodo('valvulas', V(182, 4, 0), [pieza(resorte(9, 1.5, alto, 5.5), 'acero')], (g, s) => {
        poner(g, 47);
        g.scale.y = (alto - baja(s)) / alto;
      });
      m.nodo('valvulas', V(182, 44, 0), [
        pieza(torno(aristas([[0, taque], [13.4, taque], [14.2, taque - 0.8], [14.2, taque - 17], [12.6, taque - 17], [12.6, taque - 4], [0, taque - 4]])), 'mecanizado'),
      ], (g, s) => poner(g, -baja(s)));
    }
    // La leva empuja en la dirección del vástago, por eso se desfasa con la inclinación.
    const lobulo = leva(base, (g) => p.leva(((2 * PI - 2 * g) * 180) / PI), 12);
    const polea = engranaje(29, 38, 17, { agujero: 9, alivios: 5, alto: 2.4 });
    m.nodo('arbol', V(182, 92, 0), [
      pieza(aZ(eje(10, -62, 70)), 'acero'),
      pieza(lobulo, 'mecanizado', 0, 0, 14.5), pieza(lobulo.clone(), 'mecanizado', 0, 0, -14.5),
    ], (g, s) => { g.position.set(lado * arbolX, arbolY, 0); g.rotation.z = -s.giro / 2 - lado * tau; });
    m.nodo('distribucion', V(-138, 0, 130), [pieza(polea, 'acero')],
      (g, s) => { g.position.set(lado * arbolX, arbolY, 80); g.rotation.z = -s.giro / 2; });
  }

  // Correa bañada en aceite. Los dientes viajan a la velocidad de la polea.
  const { curva, total } = recorridoCorrea([[0, 0, 15.6], [arbolX, arbolY, 30], [-arbolX, arbolY, 30]], 2.4);
  const fuera = curva.map((p) => [p.x + p.nx * 3.2, p.y + p.ny * 3.2]);
  const banda = poligono(fuera);
  banda.holes.push(new THREE.Path(curva.map((p) => new THREE.Vector2(p.x + p.nx * 0.8, p.y + p.ny * 0.8)).reverse()));
  const dientes = 84;
  const tren = new THREE.InstancedMesh(new THREE.BoxGeometry(3.4, 2.6, 15), mat('goma'), dientes);
  tren.frustumCulled = false;
  tren.raycast = () => {};
  const aux = new THREE.Object3D();
  m.nodo('distribucion', V(-138, 0, 130), [
    pieza(placa(banda, 16, 0.3), 'goma', 0, 0, 80), tren,
  ], (g, s) => {
    // El cigüeñal gira en sentido horario, así que la correa recorre la curva al revés.
    const avance = -s.giro * 15.6;
    for (let i = 0; i < dientes; i++) {
      const u = mod((i * total) / dientes + avance, total);
      const p = curva[Math.floor((u / total) * curva.length) % curva.length];
      aux.position.set(p.x, p.y, 80);
      aux.rotation.z = atan2(p.ny, p.nx) - PI / 2;
      aux.updateMatrix();
      tren.setMatrixAt(i, aux.matrix);
    }
    tren.instanceMatrix.needsUpdate = true;
  });
  m.nodo('distribucion', V(-138, 0, 130), [
    pieza(engranaje(14.4, 19, 17, { agujero: 8, alto: 2.4 }), 'acero', 0, 0, 80),
  ], conCiguenal);

  // Aire: turbo al lado del escape e inyector directo en la cámara.
  const cx = -158, cy = 236;
  const cano = (pts, rad) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, rad, 24);
  m.nodo('aire', V(-36, 176, -30), [
    pieza(cano([V(-80, 240, -6), V(-104, 240, -6), V(-124, 252, -14), V(-150, 268, -22)], 13), 'caliente'),
    pieza(caracol(15, 8, 17).rotateZ(PI * 0.4).translate(cx, cy, -22), 'caliente'),
    pieza(aZ(torno([[[22, -14], [22, 14]], [[22, 14], [13, 16], [13, 30]], [[13, 30], [0, 30]], [[22, -14], [0, -14]]])).translate(cx, cy, -40), 'caliente'),
    pieza(aZ(eje(13, -14, 14)), 'hierroOscuro', cx, cy, 4),
    pieza(caracol(16, 8, 18).rotateZ(PI * 0.9).translate(cx, cy, 30), 'aluminio'),
    pieza(aZ(torno([[[20, 0], [20, 14]], [[20, 14], [17, 16]], [[17, 16], [15, 4]]])).translate(cx, cy, 38), 'aluminio'),
    pieza(aZ(eje(5, 0, 14, 2)), 'laton', cx, cy, 34),
    pieza(unir([0, 1, 2, 3, 4, 5, 6, 7].map((i) => new THREE.BoxGeometry(11, 1.2, 9).rotateX(0.6).translate(9, 0, 0).rotateZ((i * PI) / 4))), 'mecanizado', cx, cy, 44),
  ]);
  m.nodo('aire', V(30, 205, 60), [
    pieza(unir([eje(3.2, 0, 26, 0.6), eje(6.5, 26, 52), eje(9, 52, 74, 2)]), 'acero'),
    pieza(new THREE.BoxGeometry(12, 16, 20).translate(0, 62, 12), 'plastico'),
  ], (g) => { g.position.set(3, 215, 12); g.rotation.x = 0.3; });

  agregarGas(m, corona, techo);
  m.ficha = {
    corona: (d) => (d < tazon.radio ? corona - tazon.hondo : corona), radioPiston: ro, faldaBaja: -20.9, faldaInterior: ro - 3, techo, carter, yBore: 72,
    compresion: () => m.relacion(PI * R * R, 208.6 - (L + r + corona), 208.6, techo, PI * tazon.radio ** 2 * tazon.hondo),
    viga: [12.5, 9.5, 6.5],
  };
  return m;
}
