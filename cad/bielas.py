"""Modelo paramétrico de las dos bielas (CadQuery).

Uso:  python bielas.py
Genera un STEP por biela en esta carpeta (para abrir en SolidWorks, Fusion o
AutoCAD) y los STL que carga la página en ../modelos.

Ejes: origen en el centro del agujero grande, +Y hacia el agujero chico y Z en
la dirección del cigüeñal. Todo en milímetros.

Cada medida indica si sale de una fuente (F) o si es un supuesto (S).
"""
from dataclasses import dataclass
from pathlib import Path
import math

import cadquery as cq
from OCP.BRepAdaptor import BRepAdaptor_Surface

AQUI = Path(__file__).resolve().parent
MODELOS = AQUI.parent / "modelos"
DENSIDAD = 7.85e-6  # kg/mm3, acero


@dataclass(frozen=True)
class Biela:
    nombre: str
    centros: float          # distancia entre centros
    munon: float            # diámetro del muñón del cigüeñal
    forro: float            # espesor del babbitt o del casquillo
    pared: float            # espesor de acero alrededor del alojamiento
    ancho: float            # ancho del extremo grande
    perno: float            # diámetro del agujero chico
    pared_chica: float
    ancho_chico: float
    viga: tuple             # semiancho del cuerpo abajo y arriba
    ala: float              # espesor total de la sección I
    alma: float
    pestana: float          # ancho de cada pestaña de la sección I
    bulon: float            # diámetro de los bulones de la tapa
    pinza: bool = False     # extremo chico partido, con tornillo de apriete

    @property
    def alojamiento(self):
        return self.munon + 2 * self.forro

    @property
    def radio_grande(self):
        return self.alojamiento / 2 + self.pared

    @property
    def x_bulon(self):
        return self.alojamiento / 2 + self.bulon / 2 + 2.2


FORD_T = Biela(
    nombre="t",
    centros=177.8,          # F: 7 pulgadas (curso de instrucción de Ford)
    munon=31.70,            # F: 1,248 pulgadas (curso de servicio de Ford)
    forro=3.175,            # F: 1/8 de pulgada de babbitt hasta 1915
    pared=7.0,              # S
    ancho=38.0,             # F: muñón de 1,505 pulgadas menos el juego lateral
    perno=18.8,             # F: 0,740 pulgadas
    pared_chica=6.6,        # S
    ancho_chico=26.0,       # S
    viga=(13.0, 9.5),       # S
    ala=17.0, alma=5.0, pestana=4.2,  # S
    bulon=8.0,              # S
    pinza=True,             # F: el perno gira en el pistón y la biela lo aprieta
)

ECOBOOST = Biela(
    nombre="eco",
    centros=137.0,          # F: catálogo de bielas de reemplazo PEC
    munon=40.0,             # S
    forro=2.0,              # S
    pared=6.0,              # S
    ancho=21.0,             # S
    perno=20.0,             # F: pistones Kolbenschmidt
    pared_chica=5.5,        # S
    ancho_chico=19.0,       # S
    viga=(12.5, 9.5),       # S
    ala=13.0, alma=3.6, pestana=3.4,  # S
    bulon=7.0,              # S
)


def redondear(wp, selector, radios):
    """Aplica el mayor redondeo que admita la geometría."""
    for r in radios:
        try:
            nuevo = wp.edges(selector).fillet(r)
            if nuevo.val().isValid():
                return nuevo
        except Exception:
            continue
    raise RuntimeError(f"No se pudo redondear {selector} con {radios}")


def modelar(b: Biela):
    rg, rc = b.radio_grande, b.perno / 2 + b.pared_chica
    y0, y1 = rg * 0.72, b.centros - rc * 0.72
    w0, w1 = b.viga

    # Cuerpo en I: un prisma cónico menos un bolsillo por lado, con ángulo de
    # salida para poder sacarlo de la matriz de forja.
    viga = (cq.Workplane("XY").polyline([(-w0, y0), (w0, y0), (w1, y1), (-w1, y1)]).close()
            .extrude(b.ala / 2, both=True))
    p = b.pestana
    a, c = rg + 5.5, b.centros - rc - 4.5
    ancho_en = lambda y: w0 + (w1 - w0) * (y - y0) / (y1 - y0)
    hondo = (b.ala - b.alma) / 2
    contorno = [(-ancho_en(a) + p, a), (ancho_en(a) - p, a), (ancho_en(c) - p, c), (-ancho_en(c) + p, c)]
    for lado in (1, -1):
        bolsillo = (cq.Workplane("XY", origin=(0, 0, lado * b.ala / 2)).polyline(contorno).close()
                    .extrude(-lado * hondo, taper=7))
        bolsillo = redondear(bolsillo, "|Z or (not #Z)", (2.2, 1.6, 1.0, 0.6))
        viga = viga.cut(bolsillo)

    # Extremos.
    grande = cq.Workplane("XY").circle(rg).extrude(b.ancho / 2, both=True)
    alto = b.bulon * 1.75
    x_ext = b.x_bulon + b.bulon / 2 + 3.4
    for s in (1, -1):
        oreja = (cq.Workplane("XY").center(s * x_ext / 2, 0).rect(x_ext, 2 * alto)
                 .extrude(b.ancho * 0.76 / 2, both=True).edges("|Z").fillet(2.4))
        grande = grande.union(oreja)
    chico = cq.Workplane("XY").center(0, b.centros).circle(rc).extrude(b.ancho_chico / 2, both=True)
    cuerpo = viga.union(grande).union(chico)

    if b.pinza:
        # Orejas de la pinza, el corte y su tornillo pasante.
        pinza = (cq.Workplane("XY").center(0, b.centros + rc + 3.2).rect(15, 13)
                 .extrude(b.ancho_chico * 0.62 / 2, both=True).edges("|Z").fillet(2))
        cuerpo = cuerpo.union(pinza)

    # Agujeros mecanizados.
    cuerpo = cuerpo.cut(cq.Workplane("XY").circle(b.alojamiento / 2).extrude(b.ancho, both=True))
    cuerpo = cuerpo.cut(cq.Workplane("XY").center(0, b.centros).circle(b.perno / 2).extrude(b.ancho, both=True))
    for s in (1, -1):
        cuerpo = cuerpo.cut(cq.Workplane("XZ", origin=(s * b.x_bulon, 60, 0)).circle(b.bulon / 2 + 0.15).extrude(120))
    if b.pinza:
        ranura = cq.Workplane("XY").center(0, b.centros + rc + 4).rect(2.4, 2 * b.pared_chica + 14).extrude(b.ancho, both=True)
        cuerpo = cuerpo.cut(ranura)
        cuerpo = cuerpo.cut(cq.Workplane("YZ", origin=(-20, b.centros + rc + 4, 0)).circle(3.1).extrude(40))

    # Bordes de los agujeros: chaflán de entrada.
    for y, r in ((0, b.alojamiento / 2), (b.centros, b.perno / 2)):
        for lado in (1, -1):
            z = lado * (b.ancho if y == 0 else b.ancho_chico) / 2
            cono = cq.Workplane("XY").add(cq.Solid.makeCone(r + 0.8, r, 0.8, cq.Vector(0, y, z), cq.Vector(0, 0, -lado)))
            cuerpo = cuerpo.cut(cono)

    # La tapa se separa en el plano de los centros.
    caja = lambda y: cq.Workplane("XY").box(200, 400, 200, centered=(True, False, True)).translate((0, y, 0))
    arriba = cuerpo.intersect(caja(0))
    abajo = cuerpo.intersect(caja(-400))
    return arriba, abajo


def bulones(b: Biela):
    """Los dos bulones de la tapa, con cabeza hexagonal, en su posición."""
    alto = b.bulon * 1.75
    sale = None
    for s in (1, -1):
        cabeza = (cq.Workplane("XZ", origin=(s * b.x_bulon, -alto, 0)).polygon(6, b.bulon * 1.75).extrude(b.bulon * 0.7))
        cana = cq.Workplane("XZ", origin=(s * b.x_bulon, alto - 1, 0)).circle(b.bulon / 2).extrude(2 * alto)
        una = cabeza.union(cana)
        sale = una if sale is None else sale.add(una)
    return sale


def revisar(b: Biela, cuerpo, tapa):
    """Mide el sólido terminado: no confía en los parámetros de entrada."""
    def eje_de_agujero(solido, diametro):
        for cara in solido.faces("%CYLINDER").vals():
            cil = BRepAdaptor_Surface(cara.wrapped).Cylinder()
            if abs(cil.Radius() * 2 - diametro) < 1e-6 and abs(cil.Axis().Direction().Z()) > 0.999:
                p = cil.Axis().Location()
                return p.X(), p.Y()
        raise AssertionError(f"No hay agujero de {diametro} mm")

    assert cuerpo.val().isValid() and tapa.val().isValid()
    assert cuerpo.solids().size() == 1 and tapa.solids().size() == 1
    grande = eje_de_agujero(cuerpo, b.alojamiento)
    chico = eje_de_agujero(cuerpo, b.perno)
    centros = math.dist(grande, chico)
    assert abs(centros - b.centros) < 1e-6
    # El plano de unión no superpone material entre cuerpo y tapa.
    comun = cuerpo.intersect(tapa)
    assert comun.solids().size() == 0 or comun.val().Volume() < 1e-3
    masa = (cuerpo.val().Volume() + tapa.val().Volume()) * DENSIDAD
    return {"centros": round(centros, 3), "alojamiento": b.alojamiento, "perno": b.perno, "masa_kg": round(masa, 3)}


def exportar(b: Biela):
    cuerpo, tapa = modelar(b)
    datos = revisar(b, cuerpo, tapa)
    conjunto = cq.Assembly(name=f"biela-{b.nombre}")
    gris = cq.Color(0.62, 0.64, 0.66)
    conjunto.add(cuerpo, name="cuerpo", color=gris).add(tapa, name="tapa", color=gris)
    conjunto.add(bulones(b), name="bulones", color=cq.Color(0.8, 0.8, 0.82))
    conjunto.export(str(AQUI / f"biela-{'ford-t' if b.nombre == 't' else 'ecoboost'}.step"))
    MODELOS.mkdir(exist_ok=True)
    for solido, parte in ((cuerpo, "biela"), (tapa, "tapa"), (bulones(b), "bulones")):
        cq.exporters.export(solido, str(MODELOS / f"{b.nombre}-{parte}.stl"), tolerance=0.06, angularTolerance=0.18)
    return datos


if __name__ == "__main__":
    for biela in (FORD_T, ECOBOOST):
        print(biela.nombre, exportar(biela))
