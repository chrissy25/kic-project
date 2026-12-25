# Gebrauchtwagenpreise mit Machine Learning

Wie verändert sich die Preisschätzung für einen Ford Mustang, wenn seine Laufleistung für das Baujahr ungewöhnlich hoch ist? In diesem Projekt trainierst du zwei lokale Modelle, gibst im Browser dasselbe Fahrzeug ein und vergleichst die Ergebnisse. Ein drittes Modell über die Prior-Labs-API ist optional.

![Der Preisrechner zeigt eine lokale Schätzung für einen Ford Mustang GT Premium](docs/screenshots/calculator.png)

Die Anwendung verwendet US-Marktdaten, Meilen und US-Dollar. Sie ist eine Lernumgebung für Regression, Feature Engineering und Modellvergleich. Einzelne Schätzungen können erheblich vom tatsächlichen Verkaufspreis abweichen.

## Schnellstart mit Docker

Du brauchst Git oder den entpackten GitHub-Download, Docker mit Compose und die beiden CSV-Dateien. Öffne ein Terminal im Projektordner mit `docker-compose.yml`. Für die lokalen Modelle genügen CPU und Docker. Der erste Build lädt die Python-Pakete. Trainiere auf einem Laptop die Modelle nacheinander.

**1. Daten ablegen.** Lade `train.csv` aus dem [Kaggle-Wettbewerb](https://www.kaggle.com/competitions/playground-series-s4e9/data) und `used_cars.csv` aus dem [Originaldatensatz](https://www.kaggle.com/datasets/taeefnajib/used-car-price-prediction-dataset) herunter. Entpacke beide direkt nach [data/](data/README.md). Alternativ gibt es einen [Download per Kaggle CLI](data/README.md#automatisch-herunterladen).

**2. Daten prüfen und beide Modelle trainieren.** Die Modelle entstehen auf deinem Rechner. Rohdaten, Zugangsdaten und vortrainierte Modelle gehören nicht zum Repository.

```bash
docker compose build
docker compose run --rm --build evaluate python prepare_data.py
docker compose run --rm backend-autogluon python train.py --time-limit 150
docker compose run --rm backend-mileage-ratio python train.py --time-limit 150
```

Jeder Lauf sollte mit zwei Zeilen `[Self-Test]` und der Meldung `Done. Deployment artifacts saved` enden. Die 150 Sekunden gelten für AutoGluon. Die zehn vorgeschalteten LightGBM-Modelle benötigen weitere Zeit. Bei knappen Ressourcen oder fehlgeschlagenem Training erhöhe das Budget auf 600 Sekunden.

**3. Website öffnen.**

```bash
docker compose up -d
```

Öffne [den Preisrechner](http://127.0.0.1:8180). Warte auf die grüne Statusanzeige oder klicke nach dem Laden auf **Prüfen**. Wähle **Ford Mustang GT** und **Preis berechnen**. Wechsle oben zu **AutoGluon · Mileage Ratio** und berechne den Preis mit unveränderten Angaben erneut. Der zweite Wert enthält die Differenz zur ersten Schätzung.

![Vergleich beider Modelle bei unveränderter Konfiguration](docs/screenshots/comparison.png)

Zum Stoppen reicht `docker compose down`. Beim nächsten Start lädt `docker compose up -d` deine gespeicherten Modelle. Nach erneutem Training eines bereits laufenden Backends ist ein Neustart erforderlich.

## Modelle und Schnittstellen

| Modell | Wie es die Laufleistung einordnet | API |
|---|---|---|
| AutoGluon · Basis | Mittelwerte nach Fahrzeugalter | [Port 8101](http://127.0.0.1:8101/docs) |
| AutoGluon · Mileage Ratio | Verhältnis zum Mittelwert vergleichbarer Fahrzeuge | [Port 8102](http://127.0.0.1:8102/docs) |
| TabPFN v3.5 · optionale Cloud | Meilen pro Jahr und weitere Motormerkmale | [Port 8103](http://127.0.0.1:8103/docs) |

Das Menü kennzeichnet TabPFN als optional. Der Standardstart lässt diesen Dienst ausgeschaltet. Erst die [Cloud-Anleitung](docs/TRAINING.md#tabpfn-optional) beschreibt Zugangsdaten und Datenübertragung.

## Weiterarbeiten

- [Training und Fehlerbehebung](docs/TRAINING.md) erklärt Zeitbudget, Modellablage, Notebook und Tests.
- [Architektur und eigene Modelle](docs/ARCHITECTURE.md) beschreibt den Weg vom Formular bis zur Vorhersage.
- [Evaluation](docs/EVALUATION.md) erklärt die Messwerte und die Grenzen des Vergleichs.
- [Datenquellen und Vorarbeiten](docs/REFERENCES.md) ordnet die Kaggle-Beiträge ein.

Für den eigenen Projektcode gilt die [MIT-Lizenz](LICENSE). Datensätze, externe Dienste und Drittsoftware unterliegen ihren jeweiligen Bedingungen.
