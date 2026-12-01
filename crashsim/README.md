# Knautschzone

Eigenständige Soft-Body-Fahrsimulation im Browser (Three.js), inspiriert vom Genre der Crash-Simulatoren. Alle Fahrzeuge, die Testkarte, die Texturen und die Sounds sind selbst erstellt bzw. werden prozedural erzeugt.

## Wie die Physik funktioniert

- Jedes Auto ist ein **Knoten-Balken-Gitter** (63 Massepunkte, rund 500 Federbalken) plus 4 Radknoten mit weicher Aufhängung.
- Balken verformen sich **plastisch** (bleibende Dellen) und **reißen** bei zu starker Dehnung. Räder können abreißen.
- Die Physik läuft mit **1000 Hz** in Teilschritten. Reifenmodell mit Reibungskreis, Hinterradantrieb, Handbremse zum Driften.
- Die sichtbare Karosserie ist per trilinearer Interpolation an das Gitter „gehäutet“ und verformt sich deshalb mit.
- Kollisionen gibt es mit Boden, Wänden, Rampen, Pfählen und zwischen den Fahrzeugen.

## Steuerung

| Taste | Aktion |
| --- | --- |
| W A S D / Pfeiltasten | Gas, Bremse/Rückwärts, Lenken |
| Leertaste | Handbremse |
| 1–5 | Szenario: Freie Fahrt, Wand 80 km/h, Rampe, Auffahrunfall, Pfahl seitlich |
| R | Szenario neu laden |
| C | Kamera (Verfolger, Cockpit, Orbit) |
| T / P | Zeitlupe / Pause |
| Maus ziehen, Mausrad | Kamera drehen, Zoom |

## Starten

```bash
npx http-server -c-1 -p 8080 .
```

Dann `http://localhost:8080/crashsim/` öffnen. Three.js kommt per CDN.

## Tests

```bash
node crashsim/softbody.test.mjs
```

```bash
CHROME_PATH=/pfad/zu/chromium node crashsim/e2e.mjs
```
