// Comprobaciones de los dos motores. Abrir pruebas.html para verlas.
import * as THREE from 'three';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { crearFordT, crearEcoboost } from './motores.js';
import { personas, takt } from './cuenta.js';

const { hypot, atan2, PI, sin, cos, abs, min } = Math;
const resultados = [];

function anotar(motor, que, valor, esperado, bien) {
  resultados.push({ motor, que, valor, esperado, bien });
  const f = document.createElement('tr');
  for (const t of [motor, que, valor, esperado, bien ? 'Pasa' : 'FALLA']) f.append(Object.assign(document.createElement('td'), { textContent: t }));
  if (!bien) f.className = 'falla';
  document.querySelector('#filas').append(f);
}
const mm = (x) => `${x.toFixed(2)} mm`;
const igual = (motor, que, valor, esperado, tolerancia, unidad = 'mm') =>
  anotar(motor, que, `${valor.toFixed(unidad === 'personas' ? 0 : 2)} ${unidad}`, `${esperado} ${unidad}`, abs(valor - esperado) <= tolerancia);
const libre = (motor, que, holgura, minimo = 0.3) => anotar(motor, que, mm(holgura), `≥ ${mm(minimo)}`, holgura >= minimo);

// Vértices de una pieza en sus propios ejes, sin repetir.
function vertices(geometrias) {
  const vistos = new Map();
  for (const g of geometrias) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const v = [p.getX(i), p.getY(i), p.getZ(i)];
      vistos.set(v.map((x) => x.toFixed(2)).join(), v);
    }
  }
  return [...vistos.values()];
}

const cargador = new STLLoader();
async function verticesBiela(m) {
  const partes = await Promise.all(['biela', 'tapa', 'bulones'].map((p) => cargador.loadAsync(`modelos/${m.id}-${p}.stl`)));
  const puntos = vertices(partes);
  // Los lados rectos del cuerpo solo tienen vértices en las puntas: se agregan intermedios.
  const [w0, w1, z] = m.ficha.viga;
  for (let i = 0; i <= 40; i++) {
    const t = i / 40, y = 20 + (m.L - 30) * t, w = w0 + (w1 - w0) * t;
    for (const x of [-w, w]) puntos.push([x, y, z], [x, y, -z]);
  }
  return puntos;
}

async function probar(m, nombre, carrera, compresion) {
  const f = m.ficha, biela = await verticesBiela(m);
  const cigueñal = vertices(m.nodos.find((n) => n.id === 'ciguenal').mallas.map((x) => x.geometry)).filter((p) => abs(p[2]) < 35);
  const valvulas = m.nodos.filter((n) => n.id === 'valvulas').map((n) => ({ n, puntos: vertices(n.mallas.map((x) => x.geometry)) }));

  let arriba = 0, abajo = 1e9, largo = 0;
  let pared = 1e9, cilindro = 1e9, falda = 1e9, contrapeso = 1e9, valvula = 1e9, leva = 1e9;
  const punto = new THREE.Vector3();

  for (let g = 0; g < 720; g++) {
    m.giro = (g * PI) / 180;
    const s = m.actualizar();
    arriba = Math.max(arriba, s.perno);
    abajo = min(abajo, s.perno);
    largo = Math.max(largo, abs(hypot(s.munon.x, s.munon.y - s.perno) - m.L));

    if (g < 360) {
      const c = cos(s.alfa), q = sin(s.alfa), bordeFalda = s.perno + f.faldaBaja;
      for (const [px, py, z] of biela) {
        const x = s.munon.x + px * c - py * q, y = s.munon.y + px * q + py * c;
        const d = hypot(x, z), t = atan2(z, x);
        if (y > 0 && y < f.yBore) pared = min(pared, f.carter(t) - d);
        else if (y >= f.yBore) cilindro = min(cilindro, m.radio - d);
        if (y > bordeFalda) falda = min(falda, f.faldaInterior - d);
        if (f.arbol && abs(z) < 35) leva = min(leva, hypot(x - f.arbol[0], y - f.arbol[1]) - f.arbol[2]);
      }
      const cg = cos(m.giro), sg = sin(m.giro);
      for (const [px, py, z] of cigueñal) {
        const x = px * cg + py * sg, y = py * cg - px * sg;
        if (y > 0 && y < f.yBore) pared = min(pared, f.carter(atan2(z, x)) - hypot(x, z));
        if (abs(z) > 12 && hypot(x, z) < f.radioPiston) contrapeso = min(contrapeso, bordeFalda - y);
      }
    }
    for (const { n, puntos } of valvulas) {
      n.g.updateMatrix();
      for (const p of puntos) {
        punto.set(...p).applyMatrix4(n.g.matrix);
        const d = hypot(punto.x, punto.z);
        if (d < f.radioPiston) valvula = min(valvula, punto.y - s.perno - f.corona(d));
      }
    }
  }

  igual(nombre, 'Carrera del pistón', arriba - abajo, carrera, 0.01);
  anotar(nombre, 'Cambio del largo de la biela durante el giro', `${largo.toExponential(1)} mm`, '0 mm', largo < 1e-6);
  igual(nombre, 'Compresión que resulta de lo dibujado', f.compresion(), compresion, 0.01, ': 1');
  libre(nombre, 'Biela y cigüeñal contra la pared del cárter', pared, 2);
  if (cilindro < 1e8) libre(nombre, 'Biela contra el cilindro', cilindro, 0.5);
  libre(nombre, 'Biela contra el interior de la falda', falda, 0.5);
  libre(nombre, 'Cigüeñal contra la falda del pistón', contrapeso, 1);
  if (f.arbol) libre(nombre, 'Biela contra las levas', leva, 1);
  if (valvula < 1e8) libre(nombre, 'Válvulas contra el pistón', valvula);
  else anotar(nombre, 'Válvulas contra el pistón', 'No comparten espacio', 'Sin choque', true);
}

const t = crearFordT(), eco = crearEcoboost();
await probar(t, 'Ford T', 101.6, 4.5);
await probar(eco, 'EcoBoost', 82, 10);

// Puesta a punto del Ford T, medida como la da el manual: por recorrido del pistón.
const PULG = 25.4, { admision, escape } = t.ficha.valvulas;
const abierta = (v, paso) => {
  const g = [];
  for (let c = 0; c < 720; c += paso) if (v.valvula(c) > 1e-9) g.push(c);
  return [g[0], g[g.length - 1]];
};
const [aAbre, aCierra] = abierta(admision, 0.05), [eAbre, eCierra] = abierta(escape, 0.05);
const desdeAbajo = (g) => 2 * t.r - t.recorrido(g);
igual('Ford T', 'Admisión abre después del punto superior', t.recorrido(aAbre), (PULG / 16).toFixed(2), 0.05);
igual('Ford T', 'Admisión cierra después del punto inferior', desdeAbajo(aCierra), ((9 * PULG) / 16).toFixed(2), 0.05);
igual('Ford T', 'Escape abre antes del punto inferior', desdeAbajo(eAbre), ((5 * PULG) / 16).toFixed(2), 0.05);
igual('Ford T', 'Escape cierra en el punto superior', t.recorrido(eCierra), 0, 0.01);
let alzada = 0;
for (let c = 0; c < 720; c += 0.1) alzada = Math.max(alzada, admision.valvula(c));
igual('Ford T', 'Alzada de las válvulas', alzada, ((7 * PULG) / 32).toFixed(2), 0.01);

// Calculadora, contra cuentas hechas a mano: 600 motores en 8 h dan 48 s,
// 594 × 600 ÷ 480 = 742,5 y 226 × 600 ÷ 480 = 282,5 personas.
igual('Línea', 'Takt con 600 motores en 8 h', takt(600, 8), 48, 1e-9, 's');
igual('Línea', 'Personas en un puesto', personas(594, 600, 8, 1), 743, 0, 'personas');
igual('Línea', 'Personas en línea', personas(226, 600, 8, 1), 283, 0, 'personas');
igual('Línea', 'Personas en línea con balance del 80%', personas(226, 600, 8, 0.8), 354, 0, 'personas');

// El inglés tiene que traducir todo lo que el español muestra.
const [es, en] = await Promise.all(['datos.json', 'datos.en.json'].map(async (a) => (await fetch(a)).json()));
const faltan = [];
(function recorrer(a, b, ruta) {
  if (typeof a === 'string') {
    const neutro = /^[\d\s.:×µm]*(hp|mm|g)?$/.test(a) || /\.(id|fuentes|piezas)(\.|$)|^\.cifras\.\d+\.3/.test(ruta) || /^https?:/.test(a);
    if (b === undefined && !neutro) faltan.push(ruta);
  } else if (a && typeof a === 'object') {
    for (const k of Object.keys(a)) recorrer(a[k], b?.[k], `${ruta}.${k}`);
  }
})({ ...es, modelos: {}, fuentes: Object.fromEntries(Object.entries(es.fuentes).map(([k, v]) => [k, { nombre: v[0] }])) },
  { ...en, fuentes: Object.fromEntries(Object.entries(en.fuentes).map(([k, v]) => [k, { nombre: v[0] }])) }, '');
const html = new DOMParser().parseFromString(await (await fetch('index.html')).text(), 'text/html');
html.querySelectorAll('[data-t]').forEach((n) => { if (!en.pagina[n.dataset.t]) faltan.push(n.dataset.t); });
html.querySelectorAll('[data-t-aria]').forEach((n) => { if (!en.atributos[n.dataset.tAria]) faltan.push(n.dataset.tAria); });
anotar('Página', 'Textos sin traducir', faltan.length ? faltan.join(', ') : 'Ninguno', 'Ninguno', !faltan.length);

const citadas = new Set([...es.piezas.flatMap((p) => [...p.t.fuentes, ...p.eco.fuentes]), ...es.cifras.flatMap((f) => f[3])]);
const sueltas = [...citadas].filter((k) => !es.fuentes[k]).concat(Object.keys(es.fuentes).filter((k) => !citadas.has(k) && k !== 'autoT'));
anotar('Página', 'Fuentes citadas que no existen o que sobran', sueltas.length ? sueltas.join(', ') : 'Ninguna', 'Ninguna', !sueltas.length);

const malas = resultados.filter((r) => !r.bien).length;
document.querySelector('#resumen').textContent = malas ? `${malas} de ${resultados.length} pruebas fallan.` : `Las ${resultados.length} pruebas pasan.`;
window.pruebas = resultados;
