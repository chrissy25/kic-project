# Modelle trainieren und testen

Alle Docker-Befehle laufen im Projektstamm. Die Python-3.12-Container enthalten die ML-Bibliotheken. Ein GPU-Treiber oder eine lokale Python-Installation ist für den Docker-Weg entbehrlich. Prüfe mit `docker compose version`, ob Compose verfügbar ist.

## Vorbereitung

1. Folge der [Datenanleitung](../data/README.md).
2. Starte Docker und führe `docker compose build` aus.
3. Prüfe beide CSV-Dateien mit `docker compose run --rm --build evaluate python prepare_data.py`.

Der erste Build benötigt Internetzugang und Platz für die Images. In einem Test unter Linux/ARM64 mit 10 CPU-Kernen und etwa 8 GB Docker-Arbeitsspeicher dauerte das Training mit dem unten angegebenen Budget je Modell rund vier Minuten, ohne den ersten Image-Build. Das beschreibt die Testumgebung. Die Mindestanforderungen wurden nicht ermittelt. Plane zusätzlichen Speicher für die temporären Trainingsdateien ein.

## Zwei lokale Modelle

Das Basismodell verwendet Durchschnittswerte je Altersgruppe. Die Variante Mileage Ratio berechnet für jedes Fahrzeug die jährliche Laufleistung im Verhältnis zur jeweiligen Altersgruppe. Bei 15.000 Meilen pro Jahr und einem Durchschnitt von 10.000 ergibt sich ein Faktor von 1,5.

```bash
docker compose run --rm backend-autogluon python train.py --time-limit 150
docker compose run --rm backend-mileage-ratio python train.py --time-limit 150
docker compose up -d
```

Jedes Skript verarbeitet 192.542 Zeilen. Zuerst werden die Kategorien und altersabhängigen Mittelwerte ermittelt. Anschließend trainiert LightGBM je fünf Modelle mit absolutem und quadratischem Fehler. Für jede Trainingszeile stammt die Vorhersage aus dem Modell, das diese Zeile im betreffenden Fold ausgelassen hat. AutoGluon erhält die Basismerkmale, die MAE-Prognose und die Differenz zwischen MSE- und MAE-Prognose.

**Zeitbudget.** `--time-limit` steuert den AutoGluon-Schritt in Sekunden. Das Standardbudget ohne Parameter beträgt 600 Sekunden. Datenaufbereitung, zehn LightGBM-Modelle, Export und Selbsttests kommen hinzu. Längere Budgets können zu anderen Ensembles führen.

**Modellablage.** Beide Backends schreiben in ihren eigenen Ordner `artifacts/`. Darin liegen `lookup_stats.json`, zehn Dateien in `stage2_lgbm/` und das kompakte AutoGluon-Modell in `deploy_model/`. Der Selbsttest lädt die gespeicherten Dateien erneut und prüft zwei positive, endliche Vorhersagen. Die Ordner bleiben bei `docker compose down` erhalten und werden von Git ignoriert.

Ein erneutes Training ersetzt die betreffenden Artefakte. Sichere einen Lauf vorab, wenn du ihn behalten willst. Starte nach erfolgreichem Training nur das neu trainierte, bereits laufende Backend neu, beispielsweise mit `docker compose restart backend-mileage-ratio`. Beim ersten Start ist `docker compose up -d` nötig.

## TabPFN optional

Für die lokale Vorbereitung genügen die CSV-Dateien. Der folgende Befehl erzeugt die 20 Merkmale und den Split mit 144.000 Trainings- und 36.000 Testzeilen. Er ruft weder `fit` noch `predict` auf.

```bash
docker compose run --rm --build backend-tabpfn python train.py
```

### Bewusstes Cloud-Training

**Datenübertragung und Kosten.** Beim Training werden Merkmale und Zielpreise der Trainingszeilen an Prior Labs gesendet. Die anschließende Evaluation sendet die Testmerkmale. Bei einer Berechnung im Browser gehen die Merkmale des ausgewählten Fahrzeugs an den Dienst. Prüfe vorab die Datenbedingungen, deinen Zugang und das verfügbare Kontingent. Anfragen können Kosten verursachen.

1. Richte deinen eigenen Zugang bei [Prior Labs](https://platform.priorlabs.ai/account/api-keys) ein.
2. Kopiere [`.env.example`](../.env.example) als `.env` in den Projektstamm und trage deinen eigenen Wert für `TABPFN_TOKEN` ein.
3. Starte das Training mit ausdrücklicher Freigabe und aktiviere danach das Profil.

```bash
docker compose run --rm --build backend-tabpfn python train.py --upload
docker compose --profile tabpfn up -d --build
```

Das Skript schreibt die lokale Modellreferenz `tabpfn_model/artifacts/tabpfn_model.pkl` und die Testvorhersagen `predictions.csv`. Die Referenz enthält JSON-Metadaten für das Cloud-Modell. Der Server prüft beim nächsten Aufruf die Änderungszeit und Größe der Datei. Bei einem Tokenwechsel erstelle den Dienst mit `docker compose --profile tabpfn up -d --force-recreate backend-tabpfn` neu.

Der Status `ready` bestätigt die lokale Prüfung der Referenz. Die Erreichbarkeit des Anbieters zeigt sich erst bei einer echten Anfrage. Mit `docker compose --profile tabpfn down` beendest du die Anwendung einschließlich der Cloud-Anbindung.

### Alternative im Notebook

Verwende für das [Notebook](../tabpfn_model/cars.ipynb) eine eigene Python-3.12-Umgebung. Die lokalen Ensembles und der TabPFN-Client verwenden unterschiedliche scikit-learn-Versionen.

```bash
python -m venv .venv
```

Aktiviere die Umgebung unter macOS oder Linux mit `source .venv/bin/activate`, unter Windows PowerShell mit `.\.venv\Scripts\Activate.ps1`. Führe dann im Projektstamm diese Befehle aus.

```bash
python -m pip install -r tabpfn_model/requirements.txt
python -m jupyterlab tabpfn_model/cars.ipynb
```

Die Zellen verwenden dieselben Funktionen wie das Docker-Skript. `UPLOAD = False` ist voreingestellt. Entscheide dich für genau einen Weg zum Cloud-Training, damit du keine doppelten Anfragen auslöst. Setze vor dem Teilen den Schalter zurück und leere alle Zellenausgaben.

## Tests

Die kleinen Tests verwenden synthetische Beispiele. Sie prüfen CSV- und ZIP-Verarbeitung, fehlende Spalten, Kategorien, Fahrzeugalter und die Übereinstimmung von Einzel- und Stapelverarbeitung.

```bash
docker compose run --rm --build evaluate python -B -m unittest discover -s tests -v
```

Sobald beide lokalen Backends und die Website laufen, kannst du mit Python 3 auf dem Host die Anfragen aus Sicht des Browsers prüfen. Der Test benötigt nur die Standardbibliothek und ruft ausschließlich die lokalen Dienste auf.

```bash
python tests/smoke_api.py
```

Der optionale Browsertest prüft den Modellvergleich und stellt sicher, dass nach einem Fahrzeugwechsel auch verspätete Antworten keinen alten Preis einblenden. Starte dafür beide trainierten lokalen Backends und das Frontend. Installiere Playwright in deiner Python-Umgebung auf dem Host.

```bash
python -m pip install playwright
python -m playwright install chromium
python tests/smoke_frontend.py
```

Die [Evaluation](EVALUATION.md) misst zusätzlich die Vorhersagefehler auf zurückgehaltenen Daten.

## Häufige Probleme

| Beobachtung | Lösung |
|---|---|
| CSV-Datei fehlt | Prüfe Dateinamen und Ordner. Ein zusätzlicher Unterordner nach dem Entpacken ist eine häufige Ursache. |
| Kaggle verlangt eine Anmeldung | Melde dich über die CLI an oder lade die Dateien direkt über die verlinkten Kaggle-Seiten. |
| Kein Modell bereit | Warte auf beide Selbsttests. Prüfe `docker compose logs backend-autogluon` und starte nach dem Training das Backend erneut. |
| Zeitbudget reicht nicht aus | Trainiere nacheinander mit `--time-limit 600`. Prüfe den freien Arbeitsspeicher in Docker. |
| Warnung zu PyTorch, CUDA oder Ray | Das Projekt verwendet CPU, LightGBM und CatBoost. Die Folds können sequenziell laufen. Prüfe, ob Export und Selbsttests erfolgreich enden. |
| Port bereits belegt | Im Standardbetrieb müssen 8180, 8101 und 8102 frei sein. TabPFN verwendet zusätzlich 8103. |
| Cloud-Profil inaktiv | Wähle eines der lokalen Modelle oder folge der Anleitung für TabPFN. |
| Diagramme fehlen | Die interaktiven Ansichten nutzen externe Skripte. Die Dateien stehen auch unter `backend_*/diagrams/`. |
