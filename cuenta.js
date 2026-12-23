// Calculadora de takt y personas para el armado del motor en 1913.
import { D, numero, txt } from './textos.js';

const $ = (s) => document.querySelector(s);
const [[, ANTES], [, DESPUES]] = D.linea[0].tiempos; // minutos por motor

// Takt: cada cuántos segundos tiene que salir un motor.
export const takt = (motores, horas) => (horas * 3600) / motores;

// Personas para cubrir el trabajo. Con balance del 100% nadie espera a nadie.
export const personas = (minutos, motores, horas, balance) =>
  Math.ceil((minutos * motores) / (horas * 60 * balance) - 1e-9);

// Una marca por persona, siempre del mismo tamaño: el área compara sola.
function dibujar(lienzo, cantidad, color) {
  const ancho = lienzo.clientWidth, paso = 9;
  const porFila = Math.max(1, Math.floor(ancho / paso)), filas = Math.ceil(cantidad / porFila);
  const escala = Math.min(devicePixelRatio, 2);
  lienzo.width = ancho * escala;
  lienzo.height = filas * paso * escala;
  lienzo.style.height = `${filas * paso}px`;
  const c = lienzo.getContext('2d');
  c.scale(escala, escala);
  c.fillStyle = color;
  for (let i = 0; i < cantidad; i++) {
    const x = (i % porFila) * paso, y = Math.floor(i / porFila) * paso;
    c.beginPath();
    c.arc(x + 3.2, y + 1.9, 1.6, 0, Math.PI * 2);
    c.fill();
    c.fillRect(x + 1.2, y + 4, 4, 3.6);
  }
}

function calcular() {
  const motores = +$('#motores').value, horas = +$('#horas').value, balance = +$('#balance').value / 100;
  const antes = personas(ANTES, motores, horas, balance), despues = personas(DESPUES, motores, horas, balance);
  $('#motores-valor').textContent = numero(motores);
  $('#horas-valor').textContent = numero(horas);
  $('#balance-valor').textContent = `${numero(balance * 100)}%`;
  $('#takt-valor').textContent = txt('segundos', numero(takt(motores, horas)));
  $('#antes-valor').textContent = txt('personas', numero(antes));
  $('#despues-valor').textContent = txt('personas', numero(despues));
  $('#menos').textContent = txt('menos', numero(antes - despues));
  dibujar($('#antes-gente'), antes, '#121212');
  dibujar($('#despues-gente'), despues, '#d8231b');
}

if ($('#cuenta')) {
  for (const id of ['motores', 'horas', 'balance']) $(`#${id}`).oninput = calcular;
  let ancho = 0;
  new ResizeObserver(([e]) => {
    if (e.contentRect.width === ancho) return; // el alto cambia con cada cálculo
    ancho = e.contentRect.width;
    calcular();
  }).observe($('#gente'));
}
