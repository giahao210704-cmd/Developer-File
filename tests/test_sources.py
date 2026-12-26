import json
import unittest
from io import BytesIO
from tempfile import NamedTemporaryFile
from unittest.mock import Mock

from allocation.connectors import load_gateway
from allocation.engine import DataError, calculate, demo


class BindingTests(unittest.TestCase):
    def fetch(self, missing="", wrong_unit=False):
        data = demo()

        def get(req, timeout):
            self.assertEqual(req.get_method(), "GET")
            key = req.full_url.split("/")[-1]
            self.assertEqual(req.full_url, "https://fusion.example/snapshots/r1/" + key)
            if key == missing:
                raise TimeoutError()
            return BytesIO(
                json.dumps(
                    {
                        "snapshotId": "r1",
                        "businessUnit": "Other" if wrong_unit else "Global Operations",
                        "data": data[key],
                    }
                ).encode()
            )

        client = Mock()
        client.open.side_effect = get
        with NamedTemporaryFile() as file:
            file.write(b"fixture")
            file.flush()
            return load_gateway("https://fusion.example", "r1", file.name, client)[0]

    def test_five_bindings(self):
        self.assertEqual(self.fetch(), demo())

    def test_optional_binding_degraded(self):
        self.assertTrue(calculate(self.fetch("sales"))["warnings"])

    def test_required_binding_stops(self):
        with self.assertRaises(DataError):
            self.fetch("contracts")

    def test_business_unit_enforced(self):
        with self.assertRaises(PermissionError):
            self.fetch(wrong_unit=True)
