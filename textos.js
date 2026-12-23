// Carga los datos, elige el idioma y completa los textos de la página.
//
// El español vive en index.html y datos.json. datos.en.json tiene la misma forma
// y solo pisa lo que se traduce, así los números y las fuentes no se duplican.

const $ = (s) => document.querySelector(s);

const pedido = new URLSearchParams(location.search).get('idioma');
export const idioma = ['es', 'en'].includes(pedido) ? pedido : navigator.language.startsWith('es') ? 'es' : 'en';

function combinar(base, encima) {
  if (encima === undefined) return base;
  if (typeof base !== 'object' || typeof encima !== 'object') return encima;
  const r = Array.isArray(base) ? [...base] : { ...base };
  for (const k of Object.keys(encima)) r[k] = combinar(base[k], encima[k]);
  return r;
}
const leer = async (archivo) => (await fetch(archivo)).json();

const [base, ingles] = await Promise.all([leer('datos.json'), idioma === 'en' ? leer('datos.en.json') : {}]);
export const D = combinar(base, ingles);
export const POR_ID = Object.fromEntries(D.piezas.map((p) => [p.id, p]));

// Texto de la interfaz, con {a} y {b} como huecos.
export const txt = (clave, a, b) => D.ui[clave].replace('{a}', a).replace('{b}', b);
const formato = new Intl.NumberFormat(idioma === 'es' ? 'es-AR' : 'en-US', { maximumFractionDigits: 1 });
export const numero = (n) => formato.format(n);

export function nodoHtml(etiqueta, texto, clase) {
  const n = document.createElement(etiqueta);
  if (texto != null) n.textContent = texto;
  if (clase) n.className = clase;
  return n;
}
export function enlace(clave) {
  const [texto, url] = D.fuentes[clave];
  const a = nodoHtml('a', texto);
  a.href = url;
  return a;
}

function fila(celdas) {
  const [que, ...resto] = celdas, f = nodoHtml('tr'), th = nodoHtml('th', que);
  th.scope = 'row';
  f.append(th, ...resto.map((c) => nodoHtml('td', c)));
  return f;
}

function traducirPagina() {
  document.documentElement.lang = idioma;
  if (idioma === 'es') return;
  document.title = D.pagina.titulo;
  document.querySelectorAll('[data-t]').forEach((n) => { n.innerHTML = D.pagina[n.dataset.t]; });
  document.querySelectorAll('[data-t-aria]').forEach((n) => { n.setAttribute('aria-label', D.atributos[n.dataset.tAria]); });
  $('#idioma').href = '?idioma=es';
  $('#idioma').lang = 'es';
  $('#plano-img').src = $('#plano-img').dataset.en;
  $('#plano-img').alt = D.atributos.plano;
  $('#plano-enlace').href = $('#plano-pdf').href = $('#plano-pdf').dataset.en;
}

function rellenar() {
  for (const { que, tiempos } of D.linea) {
    const s = nodoHtml('div', null, 'serie');
    s.append(nodoHtml('h3', que));
    const max = Math.max(...tiempos.map((t) => t[1]));
    for (const [cuando, min] of tiempos) {
      const b = nodoHtml('div', null, 'barra'), i = nodoHtml('i', txt('minutos', min));
      i.style.setProperty('--v', min / max);
      b.append(nodoHtml('span', cuando), i);
      s.append(b);
    }
    $('#tiempos').append(s);
  }
  $('#tabla').append(...D.cifras.map((f) => fila(f.slice(0, 3))));
  $('#tabla-bielas').append(...D.bielas.map(fila));
  $('#tabla-control').append(...D.control.map(fila));
  $('#conclusion-texto').append(...D.conclusion.map((p) => nodoHtml('p', p)));
  for (const k of Object.keys(D.fuentes)) {
    const li = nodoHtml('li');
    li.append(enlace(k));
    $('#fuentes').append(li);
  }
  for (const p of D.piezas) {
    for (const m of ['t', 'eco']) {
      if (p[m].confirmar) $('#pendientes').append(nodoHtml('li', `${p.nombre}, ${txt(m)}: ${p[m].confirmar}.`));
    }
  }
}

// pruebas.html usa este módulo sin tener la página alrededor.
if ($('#taller')) {
  traducirPagina();
  rellenar();
}
