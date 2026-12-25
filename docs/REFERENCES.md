# Datenquellen und Vorarbeiten

## Daten

- [Kaggle Playground Series S4E9 · Regression of Used Car Prices](https://www.kaggle.com/competitions/playground-series-s4e9/data) liefert die Wettbewerbsdatei `train.csv`. Beachte die [Wettbewerbsregeln](https://www.kaggle.com/competitions/playground-series-s4e9/rules).
- [Used Car Price Prediction Dataset von Taeef Najib](https://www.kaggle.com/datasets/taeefnajib/used-car-price-prediction-dataset) liefert `used_cars.csv`. Die Webanwendung verwendet diese Datei zusätzlich für die auswählbaren Fahrzeugkombinationen.

Lade die Daten an der Quelle herunter. Prüfe vor einer Weitergabe oder dem Upload zu einem externen Anbieter, welche Nutzungsbedingungen für deine Daten gelten.

## Methodische Vorarbeiten

Die Kombination aus MAE- und MSE-Vorhersagen von LightGBM mit einem AutoGluon-Ensemble orientiert sich an zwei öffentlichen Kaggle-Notebooks.

- Boris Huljak, [MSE/MAE + Autogluon (Current best shared NB score)](https://www.kaggle.com/code/borishuljak/mse-mae-autogluon-current-best-shared-nb-score)
- hoon0303, [MSE/MAE + Autogluon](https://www.kaggle.com/code/hoon0303/mse-mae-autogluon)

Dieses Projekt trennt Training und Einzelvorhersage, speichert Kategoriemengen und Altersstatistiken für spätere Anfragen und vergleicht eine alternative Laufleistungskennzahl. Die Modelle werden über eine gemeinsame Weboberfläche bedient. Die fremden Notebooks und Kaggle-Einreichungen werden nicht mitgeliefert. Im Training der Anwendung findet keine Mischung mit einer fertigen Wettbewerbsabgabe statt.

## Werkzeuge und Lizenzgrenzen

[AutoGluon](https://auto.gluon.ai/), [LightGBM](https://lightgbm.readthedocs.io/), [CatBoost](https://catboost.ai/), [scikit-learn](https://scikit-learn.org/), [pandas](https://pandas.pydata.org/) und [FastAPI](https://fastapi.tiangolo.com/) werden in den Backend-Images installiert. Für die optionale Cloud-Anbindung wird der [TabPFN-Client](https://github.com/PriorLabs/tabpfn-client) verwendet.

Das Frontend verwendet Google Fonts und lädt die Diagrammwerkzeuge Mermaid und diagrams.net über externe Anbieter. Bei fehlender Verbindung stehen die Diagrammdateien in den jeweiligen Backend-Verzeichnissen bereit.

Die [Projektlizenz](../LICENSE) bezieht sich auf den eigenen Code und die eigene Dokumentation. Sie erteilt keine zusätzlichen Rechte an Daten, fremden Notebooks oder externen Modellen.
