# Vom Fahrzeug zum Preis

Die Website läuft in nginx. Der Browser liest [backends.json](../frontend/backends.json), fragt die Metadaten des ausgewählten Diensts ab und übermittelt bei der Berechnung die Fahrzeugangaben als JSON. Die lokalen Modelle laufen in getrennten FastAPI-Prozessen.

```mermaid
flowchart LR
  CSV["train.csv + used_cars.csv"] --> Fit["Lokales Training"]
  Fit --> A["Basis · 8101"]
  Fit --> B["Mileage Ratio · 8102"]
  UI["Browser · 8180"] -->|"info, predict"| A
  UI -->|"info, predict"| B
  UI -.-> C["TabPFN · 8103"]
  C -.-> P["Prior Labs API"]
```

Die Ports sind an die lokale Loopback-Adresse gebunden. Website und APIs sind für einen gemeinsamen Rechner konfiguriert. Das Projekt ist für den Unterricht und den lokalen Betrieb vorgesehen.

## Anfrage ausprobieren

Öffne nach dem Training die [interaktive API-Dokumentation](http://127.0.0.1:8101/docs). Wähle `POST /predict` und dann **Try it out**. Mit diesem Beispiel prüfst du eine Vorhersage mit den vier Pflichtfeldern.

```json
{
  "brand": "Ford",
  "model": "Mustang GT Premium",
  "model_year": 2015,
  "milage": 57300
}
```

Die Schreibweise `milage` stammt aus den Daten. Gültig sind Baujahre von 1950 bis 2030 und 0 bis 2.000.000 Meilen. Weitere Felder sind `fuel_type`, `engine`, `transmission`, `ext_col`, `int_col`, `accident` und `clean_title`. Fehlende optionale Werte können als `null` übertragen werden. Die voreingestellten Fahrzeuge im Frontend enthalten zusätzliche Merkmale, weshalb ihre Preise abweichen können.

| Route | Zweck |
|---|---|
| `GET /info` | Bereitschaft, Modellname, Währung, Vorschläge und Fahrzeugkatalog |
| `POST /predict` | Preis, Währung, Modellkennung, Rechenzeit und optionale Details |
| `GET /diagrams` | Statische Kennzahlen und Dateinamen eines Referenzlaufs |
| `GET /diagrams/{filename}` | Mermaid- oder draw.io-Datei, optional mit `?download=1` |

## Eigene Variante einbinden

1. Lege einen Backend-Ordner mit Dockerfile, Abhängigkeiten und eigenem Modell an. Nutze das Eingabeschema aus [app.py](../backend_autogluon/app.py). Erlaube die Browser-Ursprünge `http://127.0.0.1:8180` und `http://localhost:8180`.
2. Ergänze einen Dienst in [docker-compose.yml](../docker-compose.yml) mit einem freien lokalen Port und getrennten Artefakten.
3. Ergänze in [backends.json](../frontend/backends.json) eine eindeutige `id`, einen `name`, eine `url` und gegebenenfalls das `referenceYear`. Das Frontend liest diese Datei beim Neuladen.
4. Liefere für `/info` mindestens `status` und `name`. Nur bei `status = "ready"` lässt das Formular eine Berechnung zu. Die Preisantwort braucht `predicted_price`, `latency_ms` und `model_name` oder `backend_id`. Für die Diagrammansicht ergänze ein Manifest nach einem der vorhandenen Beispiele.
5. Baue den neuen Dienst, lade die Website neu und teste eine identische Konfiguration in beiden Modellen.

Die gleichnamigen Python-Module der Backends laufen in eigenen Containern. Der [Vergleich](../evaluate.py) lädt die beiden lokalen Feature-Pipelines getrennt und trainiert eigene Modelle für den Holdout.
