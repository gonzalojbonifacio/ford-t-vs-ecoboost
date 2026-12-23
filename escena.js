// Dibuja los dos motores lado a lado, cada uno con su cámara, y conecta los controles.
import * as THREE from 'three';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { crearFordT, crearEcoboost } from './motores.js';
import { D, POR_ID, enlace, nodoHtml, txt } from './textos.js';

const $ = (s) => document.querySelector(s);
const escena = $('#escena'), lienzo = $('#lienzo'), aviso = $('#aviso'), ficha = $('#ficha');
const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Todo lo que el usuario puede cambiar.
const S = {
  separar: 0, sel: null, sobre: null, armando: false, paso: 0,
  rpm: 38, marcha: !quieto, vista: 'ambos', az: 0.68, el: 0.2,
};

for (const p of D.piezas) {
  const b = nodoHtml('button', p.nombre);
  b.id = `pieza-${p.id}`;
  b.setAttribute('aria-pressed', 'false');
  b.onclick = () => elegir(S.sel === p.id ? null : p.id);
  $('#piezas').append(b);
}

// ---------- Dibujo ----------

let gl;
try {
  gl = new THREE.WebGLRenderer({ canvas: lienzo, antialias: true, alpha: true });
} catch (e) {
  aviso.textContent = txt('sin3d');
  throw e;
}
let densidad = Math.min(devicePixelRatio, 1.5);
gl.setPixelRatio(densidad);
gl.setClearColor(0, 0);
gl.setScissorTest(true);
gl.toneMapping = THREE.ACESFilmicToneMapping;
gl.toneMappingExposure = 1.12;
gl.shadowMap.enabled = true;
gl.shadowMap.type = THREE.PCFSoftShadowMap;

// Estudio de fotos: paneles de luz sobre un ambiente del color del fondo, para
// que el metal refleje el campo sobre el que está.
function estudio(color) {
  const s = new THREE.Scene();
  s.background = new THREE.Color(color).lerp(new THREE.Color(0x9a9a9a), 0.45).multiplyScalar(0.6);
  const panel = (ancho, alto, x, y, z, brillo) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(ancho, alto),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(brillo, brillo, brillo), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  panel(9, 5, 1, 9, 3, 7);
  panel(2.2, 10, 9, 1, 5, 9);
  panel(3.5, 9, -9, 2, 3, 3.6);
  panel(1.2, 9, -3, 1, -9, 8);
  panel(12, 3, 0, -8, 2, 0.35);
  const gen = new THREE.PMREMGenerator(gl);
  const t = gen.fromScene(s, 0.02).texture;
  gen.dispose();
  return t;
}

function crearVista(motor, color) {
  const s = new THREE.Scene();
  s.environment = estudio(color);
  s.environmentIntensity = 1.15;
  const luz = new THREE.DirectionalLight(0xfff4e2, 2.6);
  luz.position.set(260, 620, 480);
  luz.castShadow = true;
  luz.shadow.mapSize.set(1024, 1024);
  Object.assign(luz.shadow.camera, { left: -520, right: 520, top: 620, bottom: -520, near: 50, far: 1700 });
  luz.shadow.normalBias = 1.1;
  luz.shadow.bias = -0.0006;
  luz.shadow.radius = 5;
  const piso = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.34 }));
  piso.receiveShadow = true;
  piso.raycast = () => {};
  s.add(luz, luz.target, piso, motor.raiz);
  return { motor, s, piso, camara: new THREE.PerspectiveCamera(24, 1, 40, 9000), rect: { x: 0, w: 0 }, mira: new THREE.Vector3(0, 90, 0), dist: 1500, parte: 0.5 };
}

const vistas = [crearVista(crearFordT(), '#f0b51c'), crearVista(crearEcoboost(), '#1546c4')];
const nodos = vistas.flatMap((v) => v.motor.nodos);

// Piezas de CAD: datos.json indica qué STL (en mm) reemplaza a cada malla. Si un
// archivo falta, queda la forma dibujada por código y se avisa.
let fallo = false;
async function cargarCad() {
  const cargador = new STLLoader(), tareas = [];
  for (const v of vistas) {
    for (const [id, partes] of Object.entries(D.modelos[v.motor.id])) {
      const suyos = v.motor.nodos.filter((n) => n.id === id);
      partes.forEach((archivos, i) => archivos.forEach((archivo, k) => {
        const malla = suyos[i]?.mallas[k];
        if (!archivo || !malla) return;
        tareas.push(cargador.loadAsync(archivo).then((geo) => {
          malla.geometry.dispose();
          malla.geometry = toCreasedNormals(geo, 0.6);
        }).catch((e) => {
          fallo = true;
          console.error(`No se pudo cargar ${archivo}`, e);
          aviso.textContent = txt('falla', archivo);
        }));
      }));
    }
  }
  await Promise.all(tareas);
}

// ---------- Rótulos de las piezas ----------

const rotulos = [];
for (const v of vistas) {
  for (const p of D.piezas) {
    const b = nodoHtml('button', p.nombre, v.motor.id), l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    b.onclick = () => elegir(p.id);
    b.onpointerenter = () => { S.sobre = p.id; };
    b.onpointerleave = () => { S.sobre = null; };
    l.setAttribute('class', v.motor.id);
    $('#rotulos').append(b);
    $('#lineas').append(l);
    rotulos.push({ v, id: p.id, b, l, y: null, nodos: v.motor.nodos.filter((n) => n.id === p.id) });
  }
}
const tmp = new THREE.Vector3();

function ubicarRotulos(alto) {
  for (const v of vistas) {
    const lista = rotulos.filter((r) => r.v === v);
    const abierto = Math.min(1, Math.max(0, ((v.abierto ?? 0) - 0.55) * 4));
    const ver = v.rect.w > 430 && !S.sel && !S.armando ? abierto : 0;
    if (ver <= 0) {
      lista.forEach((r) => { r.b.style.display = r.l.style.display = 'none'; r.y = r.orden = null; });
      v.ordenado = false;
      continue;
    }
    // Cuando las piezas terminan de separarse se decide el orden definitivo.
    if (!v.ordenado && v.abierto > 0.985) {
      v.ordenado = true;
      lista.forEach((r) => { r.lado = r.orden = null; });
    }
    const izq = [], der = [];
    for (const r of lista) {
      const n = r.nodos[0];
      n.g.localToWorld(tmp.copy(n.centro)).project(v.camara);
      r.ax = v.rect.x + ((tmp.x + 1) / 2) * v.rect.w;
      r.ay = ((1 - tmp.y) / 2) * alto;
      // El lado y el orden se fijan una vez: así los rótulos no saltan al girar
      // ni se cruzan cuando el pistón sube y baja.
      r.lado ??= r.ax < v.rect.x + v.rect.w * 0.47 ? 'izq' : 'der';
      r.orden ??= r.ay;
      (r.lado === 'izq' ? izq : der).push(r);
    }
    const conNombre = v.motor.id === 't' ? izq : der;
    for (const lado of [izq, der]) {
      const paso = 34, tope = lado === conNombre ? 138 : 22;
      lado.sort((a, b) => a.orden - b.orden);
      let y = tope;
      lado.forEach((r) => { r.meta = Math.max(r.ay, y); y = r.meta + paso; });
      let max = alto - 24;
      [...lado].reverse().forEach((r) => { r.meta = Math.min(r.meta, max); max = r.meta - paso; });
      for (const r of lado) {
        r.y = r.y == null ? r.meta : r.y + (r.meta - r.y) * 0.14;
        r.ancho ||= r.b.offsetWidth;
        const x = lado === izq ? v.rect.x + 22 : v.rect.x + v.rect.w - 22 - r.ancho;
        const borde = lado === izq ? x + r.ancho + 6 : x - 6;
        r.b.style.display = r.l.style.display = '';
        r.b.style.opacity = r.l.style.opacity = ver;
        r.b.style.transform = `translate(${x}px, ${r.y - 12}px)`;
        r.b.classList.toggle('sobre', S.sobre === r.id);
        r.l.setAttribute('x1', borde); r.l.setAttribute('y1', r.y);
        r.l.setAttribute('x2', r.ax); r.l.setAttribute('y2', r.ay);
        if (!r.b.offsetWidth) r.ancho = 0; else r.ancho = r.b.offsetWidth;
      }
    }
  }
}

// ---------- Bucle ----------

let ancho = 0, alto = 0;
const medir = new ResizeObserver(() => {
  ancho = escena.clientWidth;
  alto = escena.clientHeight;
  gl.setSize(ancho, alto, false);
  rotulos.forEach((r) => { r.lado = r.orden = r.y = null; });
});
medir.observe(escena);

let visible = true;
const mirar = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
mirar.observe(escena);

const hacia = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const centro = new THREE.Vector3(), punto = new THREE.Vector3(), lado = new THREE.Vector3(), caja = new THREE.Box3();
let margen = 0; // alto tapado por la ficha
let corte = 0.5, antes = performance.now(), tiempo = 0, azV = S.az, elV = S.el;

function metas(n) {
  if (S.armando) {
    const pasos = D.armado[n.motor], k = pasos.findIndex((p) => p.piezas.includes(n.id));
    return k < S.paso ? [0, 1] : [1, 0];
  }
  const e = S.separar / 100;
  return [e, S.sel && S.sel !== n.id ? 0.06 : 1];
}
vistas.forEach((v) => v.motor.nodos.forEach((n) => { n.motor = v.motor.id; }));

function pintar(n) {
  const marcada = !S.sel && S.sobre === n.id;
  for (const m of n.mallas) {
    const t = m.material;
    t.opacity = n.op;
    t.transparent = n.op < 0.99;
    t.depthWrite = n.op > 0.5;
    t.emissive.setHex(marcada ? 0xd8231b : 0);
    t.emissiveIntensity = marcada ? 0.55 : 0;
    m.visible = n.op > 0.01;
    m.castShadow = n.op > 0.6;
  }
}

// Calcula a dónde mirar y desde qué distancia; mover la cámara va aparte porque
// las dos vistas usan la misma distancia. Así se conserva la escala común.
function encuadre(v) {
  const { motor, camara } = v, e = v.abierto;
  let media, semi;
  if (S.sel && !S.armando) {
    const suyos = motor.nodos.filter((n) => n.id === S.sel);
    caja.makeEmpty();
    for (const n of suyos) {
      n.g.localToWorld(punto.copy(n.centro));
      caja.expandByPoint(lado.copy(punto).addScalar(n.tamano * 0.85));
      caja.expandByPoint(lado.copy(punto).addScalar(-n.tamano * 0.85));
    }
    caja.getCenter(centro);
    caja.getSize(punto);
    media = Math.max(60, (punto.y / 2) * 1.35);
    semi = Math.max(60, (Math.hypot(punto.x, punto.z) / 2) * 1.05);
  } else {
    centro.set(-6 * e, 114 + 56 * e, -20);
    media = 318 + 116 * e;
    semi = 200 + 205 * e;
  }
  const tan = Math.tan((camara.fov * Math.PI) / 360);
  v.meta = centro.clone();
  return Math.max(media / tan, semi / (tan * camara.aspect));
}

function moverCamara(v, dist, dt) {
  const { camara } = v;
  v.mira.lerp(v.meta, 1 - Math.exp(-4 * dt));
  v.dist = hacia(v.dist, dist, 4, dt);
  camara.position.set(
    v.mira.x + v.dist * Math.sin(azV) * Math.cos(elV),
    v.mira.y + v.dist * Math.sin(elV),
    v.mira.z + v.dist * Math.cos(azV) * Math.cos(elV),
  );
  camara.lookAt(v.mira);
}

function cuadro(ahora) {
  const dt = Math.min((ahora - antes) / 1000, 0.05);
  antes = ahora;
  if (!visible || !ancho) { cuenta = 0; return; }
  tiempo += dt;

  const vaiven = quieto || arrastre ? 0 : Math.sin(tiempo * 0.35) * 0.09;
  azV = hacia(azV, S.az + vaiven, 7, dt);
  elV = hacia(elV, S.el, 7, dt);
  corte = hacia(corte, { ambos: 0.5, t: 1, eco: 0 }[S.vista], 6, dt);
  if (Math.abs(corte - Math.round(corte * 2) / 2) < 0.0008) corte = Math.round(corte * 2) / 2;
  escena.style.setProperty('--corte', `${corte * 100}%`);

  const giro = S.marcha && !S.armando ? (S.rpm * Math.PI * dt) / 30 : 0;
  const lim = Math.round(ancho * corte);
  const tapa = ficha.hidden || matchMedia('(max-width: 900px)').matches ? 0 : ficha.offsetHeight;
  margen = hacia(margen, tapa, 7, dt);
  const base = Math.round(margen), libre = alto - base;

  vistas.forEach((v, i) => {
    v.rect = i ? { x: lim, w: ancho - lim } : { x: 0, w: lim };
    let suma = 0;
    for (const n of v.motor.nodos) {
      const [e, op] = metas(n);
      if (n.espera > 0) n.espera -= dt;
      else n.e = Math.abs(n.e - e) < 0.0005 ? e : hacia(n.e, e, S.armando ? 4.5 : 5.5, dt);
      n.op = Math.abs(n.op - op) < 0.004 ? op : hacia(n.op, op, S.armando && op ? 12 : 8, dt);
      suma += n.e;
      pintar(n);
    }
    v.abierto = S.armando ? hacia(v.abierto ?? 0, 0.12, 4, dt) : suma / v.motor.nodos.length;
    v.motor.giro += giro;
    const estado = v.motor.actualizar();
    v.motor.gas(estado, S.sel || S.armando ? 0 : Math.max(0, 1 - v.abierto * 5));
    v.piso.position.y = -185 - 200 * v.abierto;
    v.piso.visible = !S.sel;
    v.motor.raiz.updateMatrixWorld();
    if (v.rect.w < 4) return;
    v.camara.aspect = v.rect.w / libre;
    v.camara.updateProjectionMatrix();
  });

  const enPantalla = vistas.filter((v) => v.rect.w >= 4);
  const dist = Math.max(...enPantalla.map(encuadre));
  for (const v of enPantalla) {
    moverCamara(v, dist, dt);
    gl.setViewport(v.rect.x, base, v.rect.w, libre);
    gl.setScissor(v.rect.x, 0, v.rect.w, alto);
    gl.render(v.s, v.camara);
  }
  ubicarRotulos(libre);
  if (escena.classList.contains('cargando')) {
    escena.classList.remove('cargando');
    if (!fallo) aviso.textContent = '';
  }
  cuidarFluidez(ahora);
}

// Si la placa de video no llega, baja la resolución de a poco.
let cuenta = 0, desde = 0;
function cuidarFluidez(ahora) {
  if (!cuenta++) desde = ahora;
  if (cuenta <= 60) return;
  const ms = (ahora - desde) / 60;
  cuenta = 0;
  if (ms > 36 && ms < 200 && densidad > 0.8) {
    densidad = Math.max(0.8, densidad * 0.85);
    gl.setPixelRatio(densidad);
    gl.setSize(ancho, alto, false);
  }
}

// ---------- Puntero ----------

const rayo = new THREE.Raycaster(), raton = new THREE.Vector2();
let arrastre = null, pendiente = null;

function piezaEn(x, y) {
  const v = vistas.find((w) => x >= w.rect.x && x < w.rect.x + w.rect.w);
  if (!v) return null;
  raton.set(((x - v.rect.x) / v.rect.w) * 2 - 1, 1 - (y / (alto - Math.round(margen))) * 2);
  rayo.setFromCamera(raton, v.camara);
  const t = rayo.intersectObject(v.motor.raiz, true).find((c) => c.object.userData.nodo?.op > 0.5);
  return t?.object.userData.nodo.id ?? null;
}
lienzo.addEventListener('pointerdown', (e) => {
  arrastre = { x: e.clientX, y: e.clientY, az: S.az, el: S.el, movio: false };
  lienzo.setPointerCapture(e.pointerId);
});
lienzo.addEventListener('pointermove', (e) => {
  if (arrastre) {
    const dx = e.clientX - arrastre.x, dy = e.clientY - arrastre.y;
    if (Math.hypot(dx, dy) > 5) arrastre.movio = true;
    S.az = arrastre.az - dx * 0.007;
    if (e.pointerType === 'mouse') S.el = Math.min(1.25, Math.max(-0.35, arrastre.el + dy * 0.006));
    return;
  }
  if (e.pointerType !== 'mouse' || pendiente) return;
  pendiente = requestAnimationFrame(() => {
    pendiente = null;
    S.sobre = S.armando ? null : piezaEn(e.offsetX, e.offsetY);
    lienzo.classList.toggle('sobre', !!S.sobre);
  });
});
lienzo.addEventListener('pointerup', (e) => {
  const fueToque = arrastre && !arrastre.movio;
  arrastre = null;
  // Al soltar después de girar, los rótulos se reacomodan al nuevo ángulo.
  if (!fueToque) rotulos.forEach((r) => { r.lado = r.orden = null; });
  if (!fueToque || S.armando) return;
  const id = piezaEn(e.offsetX, e.offsetY);
  elegir(id === S.sel ? null : id);
});
lienzo.addEventListener('pointercancel', () => { arrastre = null; });
lienzo.addEventListener('pointerleave', () => { if (!arrastre) S.sobre = null; });

// ---------- Ficha y controles ----------

function boton(texto, id, accion, apagado = false) {
  const b = nodoHtml('button', texto);
  b.id = id;
  b.disabled = apagado;
  b.onclick = accion;
  return b;
}

function enumerar([primero, ...resto]) {
  const r = resto.map((x) => x.toLowerCase()), fin = r.pop();
  return fin ? `${[primero, ...r].join(', ')} ${txt('y')} ${fin}` : primero;
}

function mostrarFicha() {
  ficha.replaceChildren();
  ficha.hidden = !S.sel && !S.armando;
  document.querySelectorAll('#piezas button').forEach((b) => b.setAttribute('aria-pressed', b.id === `pieza-${S.sel}`));
  if (ficha.hidden) return;
  const cab = nodoHtml('div', null, 'cab'), cols = nodoHtml('div', null, 'cols');
  if (S.armando) {
    const max = Math.max(D.armado.t.length, D.armado.eco.length);
    cab.append(nodoHtml('h2', txt('paso', S.paso, max)),
      boton(txt('anterior'), 'paso-menos', () => irAPaso(S.paso - 1), S.paso <= 1),
      boton(txt('siguiente'), 'paso-mas', () => irAPaso(S.paso + 1), S.paso >= max),
      boton(txt('terminar'), 'paso-fin', terminarArmado));
    cols.classList.add('paso');
    for (const m of ['t', 'eco']) {
      const p = D.armado[m][S.paso - 1], c = nodoHtml('div', null, `col ${m}`);
      c.append(nodoHtml('p', txt(m), 'marca'),
        nodoHtml('h3', p ? enumerar(p.piezas.map((x) => POR_ID[x].nombre)) : txt('armado')),
        nodoHtml('p', p ? p.texto : txt('listo', D.armado[m].length)));
      cols.append(c);
    }
  } else {
    const p = POR_ID[S.sel], i = D.piezas.indexOf(p), n = D.piezas.length;
    cab.append(nodoHtml('h2', p.nombre),
      boton(txt('piezaAnterior'), 'pieza-menos', () => elegir(D.piezas[(i + n - 1) % n].id)),
      boton(txt('piezaSiguiente'), 'pieza-mas', () => elegir(D.piezas[(i + 1) % n].id)),
      boton(txt('verTodo'), 'pieza-cerrar', () => elegir(null)));
    for (const m of ['t', 'eco']) {
      const d = p[m], c = nodoHtml('div', null, `col ${m}`), pie = nodoHtml('p', null, 'pie');
      c.append(nodoHtml('p', txt(m), 'marca'), nodoHtml('h3', d.material), nodoHtml('p', d.texto), pie);
      d.fuentes.forEach((k) => pie.append(enlace(k), ' '));
      if (d.confirmar) pie.append(nodoHtml('span', txt('confirmar', d.confirmar)));
      cols.append(c);
    }
    const q = nodoHtml('div', null, 'col que');
    q.append(nodoHtml('p', txt('lectura'), 'marca'), nodoHtml('p', p.cambio));
    cols.append(q);
  }
  ficha.append(cab, cols);
}

function conFoco(accion) {
  const id = document.activeElement?.id;
  accion();
  if (id && !document.activeElement?.id) document.getElementById(id)?.focus({ preventScroll: true });
}
function elegir(id) {
  S.sel = id;
  S.sobre = null;
  conFoco(mostrarFicha);
}
function irAPaso(k) {
  S.paso = k;
  conFoco(mostrarFicha);
}
function terminarArmado() {
  S.armando = false;
  S.separar = 0;
  $('#separar').value = 0;
  mostrarFicha();
}

$('#armar').onclick = () => {
  S.sel = S.sobre = null;
  S.armando = true;
  nodos.forEach((n) => { n.e = 1; n.op = 0; n.espera = 0; });
  irAPaso(1);
};
$('#separar').oninput = (e) => {
  const valor = +e.target.value;
  if (S.armando) terminarArmado(); // pone el control en cero, por eso se lee antes
  S.separar = e.target.value = valor;
};
$('#velocidad').oninput = (e) => { S.rpm = +e.target.value; };
function rotularMarcha() { $('#marcha').textContent = txt(S.marcha ? 'pausar' : 'marchar'); }
$('#marcha').onclick = () => { S.marcha = !S.marcha; rotularMarcha(); };
rotularMarcha();
document.querySelectorAll('[data-vista]').forEach((b) => {
  b.onclick = () => {
    S.vista = b.dataset.vista;
    document.querySelectorAll('[data-vista]').forEach((o) => o.setAttribute('aria-pressed', o === b));
    $('.nombre.t').classList.toggle('oculto', S.vista === 'eco');
    $('.nombre.eco').classList.toggle('oculto', S.vista === 't');
    rotulos.forEach((r) => { r.lado = r.orden = r.y = null; });
  };
});
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (S.armando) terminarArmado(); else elegir(null);
});

// ---------- Entrada: arranca armado y se abre pieza por pieza ----------

await cargarCad();
// Prepara los materiales sin congelar la página. Si algo falla o demora, se
// preparan igual al dibujar el primer cuadro.
await Promise.race([
  Promise.all(vistas.map((v) => gl.compileAsync(v.s, v.camara))).catch(() => {}),
  new Promise((r) => { setTimeout(r, 10000); }),
]);
// En una pantalla angosta el motor abierto queda muy chico: ahí arranca armado.
S.separar = $('#separar').value = escena.clientWidth < 700 ? 0 : 100;
if (quieto) nodos.forEach((n) => { n.e = S.separar / 100; });
else vistas.forEach((v) => v.motor.nodos.forEach((n, i) => { n.espera = 0.9 + i * 0.022; }));
gl.setAnimationLoop(cuadro);

// Para mirar el estado desde la consola del navegador.
window.motor3d = { S, vistas, elegir, irAPaso, gl };
