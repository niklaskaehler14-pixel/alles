# Knautschzone

Eigenständige Soft-Body-Fahrsimulation im Browser (Three.js), inspiriert vom Genre der Crash-Simulatoren. Das Fahrzeugmodell, die Testkarte und die Sounds sind selbst erstellt.

## Grafik

- Echter HDRI-Himmel als Hintergrund und Beleuchtung
- Fotoscan-Texturen (PBR: Farbe, Normal-, Rauheits- und AO-Map) für Asphalt, Wiese und Beton
- Fotoscan-Modelle: Betonbarrieren, Straßenlaternen, Altreifen
- Mehrschichtiger Autolack mit Klarlack, getöntes Glas, Chrom, leuchtende Scheinwerfer und Bremslichter
- Detaillierte Räder: Reifen mit Profil, 5-Speichen-Felge, Bremsscheibe und Bremssattel
- Nachbearbeitung: Umgebungsverdeckung (GTAO), Bloom, SMAA-Kantenglättung, weiche 4K-Schatten
- Mit `G` auf schnelle Grafik umschalten, wenn der Rechner schwächer ist

## Quellen und Lizenzen

Alle Fotoscans stammen von [Poly Haven](https://polyhaven.com) und stehen unter **CC0** (gemeinfrei):
HDRI „Kloofendal 48d Partly Cloudy (Pure Sky)“, Texturen „Asphalt 02“ und „Aerial Grass Rock“, Modelle „Concrete Road Barrier“, „Street Lamp 01“ und „Old Tyre“.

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
| G | Grafikqualität hoch/schnell |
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
