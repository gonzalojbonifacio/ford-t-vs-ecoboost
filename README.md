# Two cylinders, a century of manufacturing

An interactive 3D page that compares one cylinder of the 1908 Ford Model T with one of the 2012 Ford EcoBoost 1.0, at the same scale, and asks an industrial engineering question: **what changed in the way an engine is made and assembled?**

![Both engines cut open, side by side at the same scale](captura.png)

## What it shows

- Both mechanisms running, with real bore, stroke and rod length. Pull them apart, pick any of 14 parts, or assemble them step by step.
- The 1913 moving line: engine assembly went from 594 to 226 minutes. A takt calculator turns that into people needed for a given demand, shift and line balance.
- Both connecting rods in parametric CAD, and a manufacturing drawing of the EcoBoost rod with geometric tolerances ([PDF](cad/drawing-ecoboost-rod.pdf)).
- A source for every published figure, and a list of what is still unconfirmed.

## Run it

```
python -m http.server 8000
```

Then open http://localhost:8000. Add `?idioma=en` or `?idioma=es` to choose the language. It needs an internet connection for Three.js and the typeface.

`pruebas.html` runs 28 checks on the finished geometry: stroke, compression ratio, valve timing against the 1919 Ford manual, clearances through the full 720° cycle, and the calculator.

To rebuild the CAD files and the drawing:

```
pip install cadquery
cd cad
python bielas.py
python plano.py
```

`plano.py` writes the SVG drawings. The PDFs are printed from them with a browser.

## Files

| File | Purpose |
|---|---|
| `datos.json`, `datos.en.json` | Text, sources, assembly sequence and figures |
| `motores.js`, `geometria.js` | Parts, dimensions and motion of each engine |
| `escena.js` | Cameras, lights, part selection and controls |
| `cuenta.js` | Takt and staffing calculator |
| `textos.js` | Language and page text |
| `cad/` | Parametric rods, STEP files and drawings |
| `documentacion.md` | Data, assumptions and checks (in Spanish) |

## Limits

This is a study model, not Ford data. Dimensions marked `F` in the code are published; those marked `S` are assumptions. The tolerances on the drawing and the assembly sequence are proposals.
