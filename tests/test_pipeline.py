"""Small synthetic fixtures for the two local feature pipelines."""

import unittest
import pandas as pd

from backend_autogluon import pipeline as original
from backend_mileage_ratio import pipeline as ratio


def car(year, miles, model="Example"):
    return dict.fromkeys(original.RAW_COLS) | {
        "brand": "Ford", "model": model, "model_year": year, "milage": miles,
    }


class PipelineTests(unittest.TestCase):
    def test_single_matches_batch(self):
        train = pd.DataFrame([car(2019, 10000), car(2019, 30000)])
        requests = pd.DataFrame([car(2024, 5000, "Unknown"), car(2019, 70000)])
        for pipeline in (original, ratio):
            with self.subTest(pipeline=pipeline.__name__):
                stats = pipeline.fit_lookup_stats(train)
                one = pipeline.transform_features(requests.iloc[:1], stats)
                batch = pipeline.transform_features(requests, stats)
                pd.testing.assert_frame_equal(one, batch.iloc[:1])
                self.assertEqual(one.loc[0, "Vehicle_Age"], 1)
                self.assertEqual(one.loc[0, "Mileage_per_Year"], 5000)
                self.assertEqual(one.loc[0, "model"], "noise")
                self.assertNotIn("price", one.columns)

    def test_mileage_ratio_uses_training_average(self):
        train = pd.DataFrame([car(2019, 10000), car(2019, 30000)])
        stats = ratio.fit_lookup_stats(train)
        result = ratio.transform_features(pd.DataFrame([car(2019, 30000), car(2024, 4000)]), stats)
        self.assertEqual(result["Mileage_ratio"].tolist(), [1.5, 1.0])
