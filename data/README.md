# Trainingsdaten

| Datei im Projekt | Quelle | Zeilen ohne Kopfzeile |
|---|---|---:|
| `data/train.csv` | [Kaggle Playground Series S4E9](https://www.kaggle.com/competitions/playground-series-s4e9/data) | 188.533 |
| `data/used_cars.csv` | [Used Car Price Prediction Dataset von Taeef Najib](https://www.kaggle.com/datasets/taeefnajib/used-car-price-prediction-dataset) | 4.009 |

Melde dich bei Kaggle an und prüfe die jeweiligen Nutzungsbedingungen. Lade beide Dateien herunter, entpacke gegebenenfalls das ZIP und lege die CSV-Dateien direkt in diesem Ordner ab. Lass die Originalspalten einschließlich `milage` unverändert. Für die Anwendung brauchst du keine Wettbewerbsabgabe und keine `test.csv`.

## Automatisch herunterladen

Optional kannst du mit Python 3.12 und der [offiziellen Kaggle CLI](https://github.com/Kaggle/kaggle-cli) nur die fehlenden Dateien laden. Führe die Befehle im Projektstamm in einer eigenen Python-Umgebung aus. Die CLI muss bei Kaggle angemeldet sein. Akzeptiere die Wettbewerbsbedingungen selbst auf Kaggle, soweit erforderlich.

```bash
python -m pip install kaggle
kaggle auth login
python prepare_data.py --download
```

Der lokale Check funktioniert ohne Kaggle CLI und ohne Netzwerk mit `python prepare_data.py`. Er prüft die erforderlichen Spalten und die Zeilenzahlen der Referenzversion. Bei abweichenden Versionen prüfe die Änderungen vor dem Training. Bestehende CSV-Dateien werden übersprungen und geprüft. Eigene Schlüssel und CSV-Dateien bleiben außerhalb der Versionsverwaltung.
