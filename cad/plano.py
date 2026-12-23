"""Plano de fabricación de la biela del EcoBoost, en A3 y escala 1:1.

Uso:  python plano.py
Las vistas se proyectan del mismo sólido que sale de bielas.py, así que plano y
modelo no pueden contradecirse. Genera el plano en español y en inglés (SVG).

Tolerancias, material y acabados son una propuesta: Ford no los publica.
"""
from pathlib import Path
import math
import re

import cadquery as cq
from OCP.BRepLib import BRepLib
from OCP.gp import gp_Ax2, gp_Dir, gp_Pnt
from OCP.HLRAlgo import HLRAlgo_Projector
from OCP.HLRBRep import HLRBRep_Algo, HLRBRep_HLRToShape

from bielas import ECOBOOST as B, bulones, modelar

AQUI = Path(__file__).resolve().parent
salida = []

INGLES = {
    "CORTE A-A": "SECTION A-A", "SECCIÓN B-B (2:1)": "SECTION B-B (2:1)", "7,3 ±0,1 pasante": "7,3 ±0,1 THRU", "NOTAS": "NOTES",
    "1. Cuerpo y tapa se mecanizan juntos y no son intercambiables entre bielas.": "1. Rod and cap are machined as a matched pair. Do not interchange between rods.",
    "2. Verificar el agujero grande con la tapa montada y los bulones apretados.": "2. Inspect big-end bore with cap assembled and bolts at final torque.",
    "3. Superficies sin mecanizar: de forja, salida de 7°, sin pliegues ni fisuras.": "3. Unmachined surfaces: as forged, 7° draft, free of laps and cracks.",
    "4. Sin tolerancia indicada: mecanizado ±0,2 mm, forja ±0,5 mm. Aristas 0,2 a 0,5 mm.": "4. Unless otherwise specified: machined ±0.2 mm, forged ±0.5 mm. Break edges 0.2 to 0.5 mm.",
    "5. Características críticas: agujero grande, agujero chico, posición y paralelismo.": "5. Critical characteristics: big-end bore, small-end bore, position and parallelism.",
    "6. Geometría no acotada: según el modelo biela-ecoboost.step.": "6. Undimensioned geometry: per CAD model biela-ecoboost.step.",
    "Pieza": "Part", "Biela, motor de 3 cilindros y 1,0 L": "Connecting rod, 1.0 L 3-cylinder", "Estado": "Status",
    "PROPUESTA: no es un plano de Ford": "PROPOSAL: not a Ford drawing", "Material (propuesto)": "Material (proposed)",
    "Acero forjado 42CrMo4, templado y revenido": "Forged steel 42CrMo4, quenched and tempered", "Escala": "Scale", "Formato": "Size",
    "Norma de tolerancias geométricas": "Geometric tolerancing standard", "Masa sin bulones": "Mass without bolts", "Unidades": "Units",
    "Medidas con fuente: distancia entre centros y perno. El resto son supuestos.": "Sourced: center distance and pin diameter. All other dimensions are assumed.",
    "Proyecto Ford T y EcoBoost": "Model T and EcoBoost project", "Revisión": "Revision", "Proyección": "Projection", "3.er diedro": "Third angle",
    "Plano de la biela del EcoBoost": "EcoBoost connecting rod drawing",
}


def al_ingles(svg):
    def cambia(m):
        t = INGLES.get(m[2], m[2])
        return m[1] + re.sub(r"(\d),(\d)", r"\1.\2", t) + m[3]
    return re.sub(r"(<(?:text|title)[^>]*>)([^<]*)(</)", cambia, svg)


# ---------- Proyección del sólido ----------

def aristas(compuesto):
    if compuesto is None or compuesto.IsNull():
        return []
    BRepLib.BuildCurves3d_s(compuesto)
    lineas = []
    for e in cq.Shape(compuesto).Edges():
        n = 2 if e.geomType() == "LINE" else max(12, int(e.Length() / 0.8))
        lineas.append([(p.x, p.y) for p in e.positions([i / (n - 1) for i in range(n)])])
    return lineas


def proyectar(forma, mirar, derecha):
    """Devuelve (contornos, tangencias) visibles, en mm sobre el plano de la vista."""
    algo = HLRBRep_Algo()
    algo.Add(forma.wrapped)
    algo.Projector(HLRAlgo_Projector(gp_Ax2(gp_Pnt(), gp_Dir(*mirar), gp_Dir(*derecha))))
    algo.Update()
    algo.Hide()
    s = HLRBRep_HLRToShape(algo)
    return aristas(s.VCompound()) + aristas(s.OutLineVCompound()), aristas(s.Rg1LineVCompound())


# ---------- Trazos (el SVG está en mm, con Y hacia abajo) ----------

FINO, MEDIO, GRUESO = 0.18, 0.3, 0.55


def linea(x1, y1, x2, y2, w=FINO, extra=""):
    salida.append(f'<line x1="{x1:.3f}" y1="{y1:.3f}" x2="{x2:.3f}" y2="{y2:.3f}" stroke-width="{w}" {extra}/>')


def texto(x, y, t, tam=3.2, ancla="start", peso=400, giro=None):
    r = f' transform="rotate({giro} {x:.2f} {y:.2f})"' if giro is not None else ""
    salida.append(f'<text x="{x:.2f}" y="{y:.2f}" font-size="{tam}" text-anchor="{ancla}" font-weight="{peso}"{r}>{t}</text>')


def caja(x, y, w, h, grosor=FINO, relleno="none"):
    salida.append(f'<rect x="{x:.2f}" y="{y:.2f}" width="{w:.2f}" height="{h:.2f}" stroke-width="{grosor}" fill="{relleno}"/>')


def trazar(lineas, ox, oy, esc=1.0, w=GRUESO):
    for l in lineas:
        d = "M" + "L".join(f"{ox + x * esc:.3f} {oy - y * esc:.3f}" for x, y in l)
        salida.append(f'<path d="{d}" stroke-width="{w}"/>')


def flecha(x, y, ang, largo=3.0):
    """Punta de flecha en (x, y) que apunta en la dirección `ang` (radianes, Y abajo)."""
    a, b = ang + math.pi - 0.16, ang + math.pi + 0.16
    p = [(x, y), (x + largo * math.cos(a), y + largo * math.sin(a)), (x + largo * math.cos(b), y + largo * math.sin(b))]
    salida.append('<path d="M' + "L".join(f"{u:.3f} {v:.3f}" for u, v in p) + 'Z" fill="#111" stroke="none"/>')


def eje(x1, y1, x2, y2):
    linea(x1, y1, x2, y2, FINO, 'stroke-dasharray="9 1.5 1.5 1.5"')


def cota_h(x1, x2, y, t, desde1, desde2, afuera=False, corrido=0, basica=False):
    for x, d in ((x1, desde1), (x2, desde2)):
        s = 1 if y > d else -1
        linea(x, d + s * 1, x, y + s * 1.6)
    if afuera:  # solo la flecha izquierda: a la derecha va el símbolo de referencia
        linea(x1 - 8, y, x2, y)
        flecha(x1, y, 0)
        texto(x1 - 9, y + 1.1, t, ancla="end")
    else:
        linea(x1, y, x2, y)
        flecha(x1, y, math.pi); flecha(x2, y, 0)
        xm = (x1 + x2) / 2 + corrido
        texto(xm, y - 1.8 if basica else y - 1.2, t, ancla="middle")
        if basica:
            caja(xm - 5, y - 5.9, 10, 5.4)


def cota_v(y1, y2, x, t, desde1, desde2, basica=False):
    for y, d in ((y1, desde1), (y2, desde2)):
        s = 1 if x > d else -1
        linea(d + s * 1, y, x + s * 1.6, y)
    linea(x, y1, x, y2)
    flecha(x, y1, -math.pi / 2); flecha(x, y2, math.pi / 2)
    ym = (y1 + y2) / 2
    if basica:
        caja(x - 7.2, ym - 6, 5.4, 12)
        texto(x - 3.4, ym, t, ancla="middle", giro=-90)
    else:
        texto(x - 1.2, ym, t, ancla="middle", giro=-90)


def llamada(px, py, qx, qy, rx):
    """Línea de referencia: flecha en p, quiebre en q y rellano hasta rx."""
    linea(px, py, qx, qy); linea(qx, qy, rx, qy)
    flecha(px, py, math.atan2(py - qy, px - qx))


def diametro(x, y, tam=3.2):
    r = tam * 0.33
    cy = y - tam * 0.36
    salida.append(f'<circle cx="{x + r:.2f}" cy="{cy:.2f}" r="{r:.2f}" stroke-width="0.25"/>')
    linea(x + r - tam * 0.36, cy + tam * 0.44, x + r + tam * 0.36, cy - tam * 0.44, 0.25)
    return x + 2 * r + 0.7


def simbolo(cual, cx, cy):
    w = 0.3
    if cual == "posicion":
        salida.append(f'<circle cx="{cx}" cy="{cy}" r="1.5" stroke-width="{w}"/>')
        linea(cx - 2.4, cy, cx + 2.4, cy, w); linea(cx, cy - 2.4, cx, cy + 2.4, w)
    elif cual == "paralelismo":
        linea(cx - 1.9, cy + 1.9, cx - 0.1, cy - 1.9, w); linea(cx + 0.1, cy + 1.9, cx + 1.9, cy - 1.9, w)
    elif cual == "perpendicularidad":
        linea(cx - 2.1, cy + 1.8, cx + 2.1, cy + 1.8, w); linea(cx, cy + 1.8, cx, cy - 2, w)
    elif cual == "cilindricidad":
        salida.append(f'<circle cx="{cx}" cy="{cy}" r="1.25" stroke-width="{w}"/>')
        linea(cx - 2.6, cy + 1.9, cx - 1, cy - 1.9, w); linea(cx + 1, cy + 1.9, cx + 2.6, cy - 1.9, w)


def marco(x, y, cual, tolerancia, referencias="", con_diametro=False):
    """Cuadro de control geométrico."""
    h, xs = 6, x
    caja(xs, y, 7, h); simbolo(cual, xs + 3.5, y + h / 2); xs += 7
    w = 15 if con_diametro else 11
    caja(xs, y, w, h)
    tx = diametro(xs + 1.4, y + 4.2) if con_diametro else xs + 1.6
    texto(tx, y + 4.2, tolerancia); xs += w
    for r in referencias:
        caja(xs, y, 6, h); texto(xs + 3, y + 4.2, r, ancla="middle"); xs += 6
    return xs


def referencia(x, y, letra, hacia):
    """Triángulo de referencia apoyado en (x, y); la caja queda en `hacia`."""
    dx, dy = hacia
    L = math.hypot(dx, dy); ux, uy = dx / L, dy / L; nx, ny = -uy, ux
    p = [(x + nx * 1.6, y + ny * 1.6), (x - nx * 1.6, y - ny * 1.6), (x + ux * 2.6, y + uy * 2.6)]
    salida.append('<path d="M' + "L".join(f"{u:.2f} {v:.2f}" for u, v in p) + 'Z" fill="#111" stroke="none"/>')
    linea(x + ux * 2.6, y + uy * 2.6, x + dx, y + dy)
    cx, cy = x + dx + ux * 3, y + dy + uy * 3
    caja(cx - 3, cy - 3, 6, 6, relleno="#fff"); texto(cx, cy + 1.2, letra, ancla="middle", peso=700)


def rugosidad(x, y, valor):
    salida.append(f'<path d="M{x - 1.5} {y - 2.6}L{x} {y}L{x + 3} {y - 5.2}H{x + 10}M{x - 1.5} {y - 2.6}H{x + 1.5}" stroke-width="0.25"/>')
    texto(x + 3.2, y - 1.6, valor, 2.6)


# ---------- Vistas ----------

cuerpo, tapa = modelar(B)
conjunto = cq.Compound.makeCompound([cuerpo.val(), tapa.val(), *bulones(B).vals()])
solidos = cq.Compound.makeCompound([cuerpo.val(), tapa.val()])

C, rg, rc = B.centros, B.radio_grande, B.perno / 2 + B.pared_chica
ra, rp = B.alojamiento / 2, B.perno / 2
FX, FY = 100, 214                     # centro del agujero grande en la vista frontal
SX = 196                              # eje de la vista en corte

# Vista frontal, mirando hacia -Z.
nitidas, tangentes = proyectar(conjunto, (0, 0, 1), (1, 0, 0))
trazar(tangentes, FX, FY, w=FINO)
trazar(nitidas, FX, FY)
eje(FX, FY + rg + 18, FX, FY - C - rc - 8)
eje(FX - 41, FY, FX + 41, FY)
eje(FX - rc - 6, FY - C, FX + rc + 6, FY - C)
for s in (1, -1):
    eje(FX + s * B.x_bulon, FY - 17, FX + s * B.x_bulon, FY + 23)

# Corte A-A por el plano de simetría.
mitad = cq.Workplane("XY").box(200, 600, 200).translate((-100, 0, 0))
cortada = cq.Compound.makeCompound([cuerpo.intersect(mitad).val(), tapa.intersect(mitad).val()])
nitidas, tangentes = proyectar(cortada, (1, 0, 0), (0, 0, -1))
trazar(tangentes, SX, FY, w=FINO)
trazar(nitidas, SX, FY)
for solido in (cuerpo, tapa):
    delgada = solido.intersect(cq.Workplane("XY").box(0.02, 600, 200))
    for cara in delgada.faces("<X").vals():
        d = ""
        for w in [cara.outerWire(), *cara.innerWires()]:
            pts = [w.positionAt(k / 400) for k in range(400)]
            d += "M" + "L".join(f"{SX - p.z:.3f} {FY - p.y:.3f}" for p in pts) + "Z"
        salida.append(f'<path d="{d}" fill="url(#rayado)" fill-rule="evenodd" stroke="none"/>')
eje(SX, FY + rg + 9, SX, FY - C - rc - 8)
eje(SX - 17, FY, SX + 17, FY)
eje(SX - 15, FY - C, SX + 15, FY - C)
texto(SX, FY - C - rc - 13, "CORTE A-A", 3.6, "middle", 700)
for y in (FY - C - rc - 11, FY + rg + 21):  # indicación del plano de corte
    linea(FX, y - 2.5, FX, y + 2.5, GRUESO)
    linea(FX, y, FX - 7, y, MEDIO); flecha(FX - 7, y, math.pi)
    texto(FX - 10.5, y + 1.3, "A", 4, "middle", 700)

# Sección B-B del cuerpo, a escala 2:1.
yb = C * 0.55
feta = cuerpo.intersect(cq.Workplane("XY").box(200, 0.02, 200).translate((0, yb, 0)))
cara = feta.faces(">Y").val()
BX, BY, E = 262, 58, 2
d = ""
for w in [cara.outerWire(), *cara.innerWires()]:
    d += "M" + "L".join(f"{BX + p.x * E:.3f} {BY - p.z * E:.3f}" for p in (w.positionAt(k / 600) for k in range(600))) + "Z"
salida.append(f'<path d="{d}" fill="url(#rayado)" stroke-width="{GRUESO}"/>')
bb = cara.BoundingBox()
texto(BX, BY - 26, "SECCIÓN B-B (2:1)", 3.6, "middle", 700)
eje(BX, BY - 18, BX, BY + 18)
cota_h(BX + bb.xmin * E, BX + bb.xmax * E, BY + 24, f"{bb.xmax - bb.xmin:.1f}".replace(".", ","), BY + 13, BY + 13)
cota_v(BY - B.ala, BY + B.ala, BX - 31, f"{B.ala:.0f}", BX + bb.xmin * E, BX + bb.xmin * E)
xw = BX + 5
linea(xw, BY - 11, xw, BY - B.alma); linea(xw, BY + B.alma, xw, BY + 11)
flecha(xw, BY - B.alma, math.pi / 2); flecha(xw, BY + B.alma, -math.pi / 2)
linea(xw, BY - 11, BX + 33, BY - 11); texto(BX + 26.5, BY - 12.2, "3,6")
for s in (-1, 1):  # dónde corta, sobre la vista frontal
    x = FX + s * 17
    linea(x - 2.5, FY - yb, x + 2.5, FY - yb, GRUESO)
    linea(x, FY - yb, x, FY - yb - 6, MEDIO); flecha(x, FY - yb - 6, -math.pi / 2)
    texto(x + s * 4.2, FY - yb + 1.2, "B", 4, "middle", 700)

# Vista isométrica de ayuda.
nitidas, tangentes = proyectar(conjunto, (0.62, 0.34, 0.71), (0.75, 0, -0.655))
trazar(tangentes, 352, 138, 0.78, FINO)
trazar(nitidas, 352, 138, 0.78, 0.4)

# ---------- Cotas y control geométrico ----------

cota_v(FY - C, FY, FX - 52, f"{C:.0f}", FX - rc - 1, FX - 36, basica=True)

# Agujero grande: tamaño, forma y referencia A.
a = math.radians(-38)
llamada(FX + ra * math.cos(a), FY + ra * math.sin(a), FX + 41, FY - 47, FX + 43)
x = diametro(FX + 44, FY - 46)
texto(x, FY - 46, "44 H6 (+0,016 / 0)")
fin = marco(FX + 44, FY - 43.5, "cilindricidad", "0,005")
rugosidad(FX + 66, FY - 37.5, "Ra 0,4")
referencia(FX + 51, FY - 37.5, "A", (0, 4))

# Agujero chico: tamaño, posición y paralelismo.
a = math.radians(-32)
llamada(FX + rp * math.cos(a), FY - C + rp * math.sin(a), FX + 26, FY - C - 18, FX + 28)
x = diametro(FX + 29, FY - C - 17)
texto(x, FY - C - 17, "20,015 ±0,005")
marco(FX + 29, FY - C - 14.5, "posicion", "0,05", "A", True)
marco(FX + 29, FY - C - 8.5, "paralelismo", "0,02", "A", True)
rugosidad(FX + 31, FY - C + 5, "Ra 0,4")

# Contornos y bulones.
a = math.radians(212)
llamada(FX + rc * math.cos(a), FY - C + rc * -math.sin(a) * -1, FX - 30, FY - C - 22, FX - 32)
texto(FX - 33, FY - C - 21, f"R{rc:.1f}".replace(".", ","), ancla="end")
a = math.radians(118)
llamada(FX + rg * math.cos(a), FY + rg * math.sin(a), FX - 34, FY + 44, FX - 36)
texto(FX - 37, FY + 45, f"R{rg:.0f}", ancla="end")
cota_h(FX - B.x_bulon, FX + B.x_bulon, FY + 37, f"{2 * B.x_bulon:.1f}".replace(".", ","), FY + 23, FY + 23, corrido=-14, basica=True)
llamada(FX + B.x_bulon + B.bulon / 2, FY - 10.5, FX + 43, FY - 20, FX + 45)
texto(FX + 46, FY - 19, "2×")
x = diametro(FX + 51, FY - 19)
texto(x, FY - 19, "7,3 ±0,1 pasante")
marco(FX + 46, FY - 16.5, "posicion", "0,1", "AB", True)

# Anchos, cara de referencia B y perpendicularidad.
za, zc = B.ancho / 2, B.ancho_chico / 2
cota_h(SX - za, SX + za, FY + 41, "21 (−0,05 / −0,10)", FY + rg, FY + rg, afuera=True)
linea(SX - zc, FY - C - 5, SX - zc - 8, FY - C - 5); linea(SX + zc, FY - C - 5, SX + zc + 12, FY - C - 5)
flecha(SX - zc, FY - C - 5, 0); flecha(SX + zc, FY - C - 5, math.pi)
texto(SX + zc + 3, FY - C - 6.2, "19 ±0,1")
# B es el plano medio del ancho: el símbolo va en línea con su cota.
referencia(SX + za, FY + 41, "B", (7, 0))
marco(SX + za + 5, FY + 8, "perpendicularidad", "0,03", "A")
linea(SX + za + 5, FY + 11, SX + za, FY + 11); flecha(SX + za, FY + 11, math.pi)

# ---------- Notas y rótulo ----------

notas = [
    "1. Cuerpo y tapa se mecanizan juntos y no son intercambiables entre bielas.",
    "2. Verificar el agujero grande con la tapa montada y los bulones apretados.",
    "3. Superficies sin mecanizar: de forja, salida de 7°, sin pliegues ni fisuras.",
    "4. Sin tolerancia indicada: mecanizado ±0,2 mm, forja ±0,5 mm. Aristas 0,2 a 0,5 mm.",
    "5. Características críticas: agujero grande, agujero chico, posición y paralelismo.",
    "6. Geometría no acotada: según el modelo biela-ecoboost.step.",
]
texto(234, 176, "NOTAS", 3.6, peso=700)
for i, n in enumerate(notas):
    texto(234, 182.5 + i * 5.6, n, 2.95)

masa = (cuerpo.val().Volume() + tapa.val().Volume()) * 7.85e-6
X0, Y0, W, H = 230, 229, 180, 58  # esquina inferior derecha del marco
caja(X0, Y0, W, H, GRUESO)
for y in (14, 28, 42):
    linea(X0, Y0 + y, X0 + W, Y0 + y, MEDIO)
linea(X0 + 104, Y0, X0 + 104, Y0 + H, MEDIO)
linea(X0 + 142, Y0 + 14, X0 + 142, Y0 + H, MEDIO)


def campo(x, y, rotulo, valor, tam=3.8, peso=600):
    texto(X0 + x + 2, Y0 + y + 4, rotulo, 2.3)
    texto(X0 + x + 2, Y0 + y + 10.8, valor, tam, peso=peso)


campo(0, 0, "Pieza", "Biela, motor de 3 cilindros y 1,0 L", 4.4, 700)
campo(104, 0, "Estado", "PROPUESTA: no es un plano de Ford", 3.5, 700)
campo(0, 14, "Material (propuesto)", "Acero forjado 42CrMo4, templado y revenido")
campo(104, 14, "Escala", "1:1")
campo(142, 14, "Formato", "A3")
campo(0, 28, "Norma de tolerancias geométricas", "ASME Y14.5-2018")
campo(104, 28, "Masa sin bulones", f"{masa * 1000:.0f} g")
campo(142, 28, "Unidades", "mm")
campo(0, 42, "Medidas con fuente: distancia entre centros y perno. El resto son supuestos.", "Proyecto Ford T y EcoBoost", 3.8)
campo(104, 42, "Revisión", "A")
campo(142, 42, "Proyección", "3.er diedro", 3.4)

svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 297" width="420mm" height="297mm" font-family="Archivo, Arial, sans-serif">
<title>Plano de la biela del EcoBoost</title>
<defs><pattern id="rayado" width="2.2" height="2.2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="2.2" stroke="#111" stroke-width="0.22"/></pattern></defs>
<rect width="420" height="297" fill="#fff"/>
<g fill="none" stroke="#111" stroke-linecap="round" stroke-linejoin="round"><rect x="10" y="10" width="400" height="277" stroke-width="0.7"/>
{chr(10).join(s for s in salida if not s.startswith("<text"))}
</g>
<g fill="#111">
{chr(10).join(s for s in salida if s.startswith("<text"))}
</g>
</svg>'''
(AQUI / "plano-biela-ecoboost.svg").write_text(svg, encoding="utf-8")
(AQUI / "drawing-ecoboost-rod.svg").write_text(al_ingles(svg), encoding="utf-8")
print("Plano listo.", f"Masa {masa * 1000:.0f} g")
