# Datos, supuestos y comprobaciones

## Medidas publicadas

| Medida | Ford T | EcoBoost 1.0 |
|---|---|---|
| Diámetro × carrera | 95,25 × 101,6 mm | 71,9 × 82,0 mm (hoja oficial de Ford) |
| Compresión | 4,5 : 1 al principio; 3,98 : 1 desde 1917 | 10 : 1 (hoja oficial) |
| Largo de biela | 177,8 mm (7 pulgadas) | 137 mm (bielas de repuesto PEC) |
| Muñón del cigüeñal | 31,7 mm (1,248 pulgadas) | sin fuente, se dibuja de 40 mm |
| Perno del pistón | 18,8 mm (0,740 pulgadas) | 20 mm (pistones de repuesto Kolbenschmidt) |
| Aros | 3, en ranuras de 6,35 mm; uno bajo el perno | 3, de 1,0, 1,2 y 2,0 mm |
| Espesor del babbitt | 3,2 mm (1/8 de pulgada, hasta 1915) | no corresponde |
| Alzada de válvulas | 5,56 mm (7/32 de pulgada) | sin fuente, se dibuja de 8 mm |
| Puesta a punto | Por recorrido del pistón, manual de 1919 | sin fuente |

Las direcciones de todas las fuentes están en `datos.json` y al pie de la página.

### Cuánto confiar en cada fuente

- **Leídas completas o en parte:** hoja oficial de Ford de 2012, manual de 1919, libro de Pagé de 1917, catálogo de 1908, Enciclopedia del Ford T y Construction Physics.
- **Vistas solo en el resumen del buscador, porque la página no se dejó leer:** el largo de la biela del Ford T (MTFCA) y el de la del EcoBoost (PEC). Faltan confirmar en la página original.
- **De repuesto, no de fábrica:** pistones, bielas y junta del EcoBoost. El repuesto respeta el encastre, pero el material o la construcción pueden ser distintos.

### Dónde no coinciden

| Dato | Diferencia | Qué se usó |
|---|---|---|
| Autos de 1913 | Construction Physics: 248.000 vendidos. Wikipedia: 170.211 fabricados | 170.211, la cifra más baja |
| Potencia del Ford T | 20 hp o 22 hp | 20 hp, la del catálogo de 1908 |
| Holgura del pistón del Ford T | 0,03 a 0,05 mm según las medidas; 0,08 a 0,10 mm según el curso de Ford | Queda como pendiente en la página |
| Juego de válvulas | 0,4 a 0,8 mm según el manual; 0,56 a 0,81 mm según la enciclopedia | El manual |

## Supuestos

- Bielas: ancho, espesores, sección en I y bulones. También el muñón del EcoBoost.
- EcoBoost: tamaño, inclinación, alzada y puesta a punto de las válvulas.
- Engranajes del Ford T de 24 y 48 dientes. Está publicado que uno tiene el doble de tamaño que el otro, no los dientes.
- Cámaras de combustión simplificadas. Su altura se calcula para que den la compresión publicada.
- Formas exteriores del bloque, la culata, el turbo y el carburador.

## Las cuentas

**Personas para el armado.** Personas = minutos por motor × motores por día ÷ (minutos del turno × balance). Con 600 motores, 8 horas y 100% de balance: 594 × 600 ÷ 480 = 742,5, que se redondea a 743; y 226 × 600 ÷ 480 = 282,5, que se redondea a 283. El takt es 8 × 3.600 ÷ 600 = 48 segundos.

La fuente no aclara si los 594 y 226 minutos son de trabajo por persona o de reloj. La cuenta los toma como trabajo por persona.

**Horas de 1913.** 170.211 × (594 − 226) ÷ 60 = 1,04 millones de horas. Supone aplicar la mejora a todo el año, aunque la línea de motores empezó en noviembre.

**Piezas móviles principales.** Ford T: 4 pistones, 4 bielas, 1 cigüeñal, 1 árbol, 8 válvulas y 8 taqués, 26 en total. EcoBoost: 3, 3, 1, 2, 12 y 12, 33 en total. No cuenta aros, resortes, engranajes ni correa.

**Desvío estándar máximo.** Con el proceso centrado, Cpk = tolerancia total ÷ (6 × desvío). Para 1,33, el desvío es la tolerancia ÷ 8: 16 µm dan 2,0 µm y 10 µm dan 1,25 µm.

**Masa de las bielas.** 745 g y 374 g, con el volumen del CAD y acero de 7,85 g/cm³, sin bulones. Depende de las formas supuestas.

## El plano de la biela

- **Referencia A:** el eje del agujero grande, porque es el que apoya en el cigüeñal.
- **Referencia B:** el plano medio del ancho. Ubica los bulones a lo largo del cigüeñal.
- **Posición Ø0,05 y paralelismo Ø0,02 del agujero chico respecto de A:** si los agujeros no son paralelos, el pistón trabaja torcido y gasta el cilindro de un lado.
- **Cilindricidad 0,005 del agujero grande:** el casquillo copia la forma de su alojamiento.
- **Perpendicularidad 0,03 de la cara lateral respecto de A:** la biela apoya de costado contra el cigüeñal.

Los valores son una propuesta de estudio. No los revisó un fabricante.

## Comprobaciones

`pruebas.html` corre 28 pruebas y todas pasan. Las principales:

| Qué | Ford T | EcoBoost |
|---|---|---|
| Carrera | 101,60 mm | 82,00 mm |
| Compresión que resulta del dibujo | 4,50 : 1 | 10,00 : 1 |
| Biela contra la pared del cárter | 5,89 mm libres | 5,12 mm libres |
| Biela contra el cilindro | 12,64 mm libres | 1,71 mm libres |
| Válvulas contra el pistón | no comparten espacio | 0,80 mm libres |

Las mediciones encontraron tres choques reales al incorporar las bielas de CAD: las dos tocaban la pared del cárter y la del EcoBoost, además, el borde inferior del cilindro. Están corregidos en `motores.js`.

Los STEP se volvieron a abrir con CadQuery: los sólidos son válidos y conservan las medidas. La página se vio en Edge.

**Lo que no está probado:** Firefox, Safari, un celular real y el STEP abierto en SolidWorks o Fusion.
