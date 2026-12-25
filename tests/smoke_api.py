"""Run against the two trained local services. Never calls a cloud model."""

import json
import math
import unittest
from urllib.error import HTTPError
from urllib.request import Request, urlopen


def request(url, payload=None):
    data = None if payload is None else json.dumps(payload).encode()
    req = Request(url, data=data, headers={"Content-Type": "application/json"})
    with urlopen(req, timeout=60) as response:
        return json.load(response)


class LocalServices(unittest.TestCase):
    def test_local_models(self):
        base = "http://127.0.0.1:8180"
        configs = request(base + "/backends.json")
        local = [b for b in configs if b["id"] in {"autogluon-lgbm", "autogluon-mileage-ratio"}]
        self.assertEqual(len(local), 2)
        for config in local:
            with self.subTest(backend=config["id"]):
                url = config["url"]
                self.assertIn(url, {"http://127.0.0.1:8101", "http://127.0.0.1:8102"})
                info = request(url + "/info")
                self.assertEqual(info["status"], "ready", info["error"])
                self.assertIn("Ford", info["catalog"])
                self.assertEqual(request(url + "/diagrams")["backend_id"], config["id"])
                car = dict(brand="Ford", model="Mustang GT Premium", model_year=2015, milage=57300)
                result = request(url + "/predict", car)
                self.assertEqual(result["backend_id"], config["id"])
                self.assertEqual(result["currency"], "USD")
                self.assertTrue(math.isfinite(result["predicted_price"]))
                self.assertGreater(result["predicted_price"], 0)
                self.assertEqual("mileage_ratio" in result["details"], config["id"] == "autogluon-mileage-ratio")
                with self.assertRaises(HTTPError) as error:
                    request(url + "/predict", car | {"milage": -1})
                self.assertEqual(error.exception.code, 422)


if __name__ == "__main__":
    unittest.main(verbosity=2)
