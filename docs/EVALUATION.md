# Wie gut sind die Preisprognosen?

Für einen Vergleich der beiden lokalen Ansätze trainiert [evaluate.py](../evaluate.py) eigene Modelle und bewertet die Vorhersagen für zurückgehaltene Fahrzeuge. Die von der Website verwendeten Modelle wurden auf allen Daten trainiert und bleiben dabei unverändert.

## Vergleich wiederholen

Lege beide [CSV-Dateien](../data/README.md) ab und führe im Projektstamm folgenden Befehl aus.

```bash
docker compose run --rm --build evaluate
```

Der Dienst verwendet standardmäßig 180 Sekunden AutoGluon-Zeitbudget je Variante. Für eigene Parameter funktioniert beispielsweise `docker compose run --rm evaluate python evaluate.py --time-limit 150 --seed 42`. Die neue Auswertung steht in `results/local.json` und bleibt lokal. Die [gespeicherten Referenzwerte](../results/evaluation_results.json) bleiben erhalten.

1. Führe Wettbewerbsdaten und Originaldaten zusammen.
2. Teile die 192.542 Zeilen anhand von zehn Preisgruppen in 154.033 Trainings- und 38.509 Testzeilen auf. Der Standard-Seed ist 42.
3. Bestimme Kategoriemengen und Altersstatistiken ausschließlich aus den Trainingszeilen. Trainiere für jede Variante zehn LightGBM-Modelle und ein AutoGluon-Ensemble.
4. Verwende für die abschließende Bewertung dieselben Testzeilen für beide Varianten.

## Frühere Messung

| Metrik | Basis | Mileage Ratio |
|---|---:|---:|
| Mittlerer absoluter Fehler (MAE) | 18.823,12 USD | 18.807,76 USD |
| Median des absoluten Fehlers | 8.377,31 USD | 8.327,39 USD |
| Wurzel des mittleren quadratischen Fehlers (RMSE) | 69.504,68 USD | 69.541,00 USD |
| Anteil innerhalb von ±20 % | 35,10 % | 35,15 % |
| R² | 0,16877 | 0,16790 |

Beim Basismodell liegt für die Hälfte der Fahrzeuge der absolute Fehler bei höchstens rund 8.377 USD. Der RMSE reagiert besonders stark auf einzelne sehr teure Fahrzeuge. Der MAE-Unterschied von rund 15 USD zwischen den Varianten ist klein. Wiederhole die Messung mit mehreren Seeds, bevor du daraus einen allgemeinen Vorteil ableitest.

Die Diagramme im Frontend beschreiben frühere Trainingsläufe. Die dortigen Ensemble-Gewichte und die obigen Holdout-Werte stammen aus separaten Trainingsvorgängen. Zeitbudget, Rechner und Softwareumgebung beeinflussen die tatsächlich trainierten Modelle.

## Grenzen

- Der [TabPFN-Versuch](../tabpfn_model/cars.ipynb) verwendet nur die ersten 180.000 Wettbewerbszeilen und einen eigenen zufälligen Split mit 36.000 Testzeilen. Seine Kennzahlen sind für eine direkte Rangfolge ungeeignet.
- Die lokalen Varianten gruppieren seltene Modell- und Motorbezeichnungen mit weniger als 100 Trainingsvorkommen als `noise`. Dadurch können verschiedene Fahrzeuge identische Merkmale erhalten.
- Die lokalen Modelle verwenden das Bezugsjahr 2024, TabPFN verwendet 2026. Das Formular zeigt die jeweilige Basis. Bei TabPFN wird eine fehlende Unfallangabe genauso codiert wie ein gemeldeter Schaden.
- Die zugrunde liegenden Fahrzeuge stammen aus den Modelljahren 1974 bis 2024 und weisen 100 bis 405.000 Meilen auf. Für Angaben außerhalb dieses Bereichs ist die Zuverlässigkeit unbekannt. Die Anwendung schätzt Preise anhand historischer Daten.
