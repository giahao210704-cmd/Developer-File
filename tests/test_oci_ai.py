"""Exercise the private OCI boundary without sending data to a cloud service."""

import base64
from importlib.util import find_spec
from io import BytesIO
import json
import os
import unittest
from unittest.mock import Mock, patch

from control import oci_ai as ai


class OciAiTests(unittest.TestCase):
    def test_reject_untrusted_requests_before_sdk(self):
        for change in (
            {"operation": "shell"},
            {"operation": "language_detection", "text": ""},
            {"operation": "language_detection", "text": "a" * 5001},
            {"operation": "translation", "text": "a", "target": "zz"},
            {"operation": "image_analysis", "file": "SGVsbG8="},
            {"operation": "image_analysis", "file": "JVBERi0="},
            {"operation": "text_extraction", "file": "bad!"},
            {"operation": "live_transcribe", "endpoint": "another"},
            {"operation": "profanity_filter", "object": "input.mp4"},
            {"operation": "video_analysis", "object": "../clip.mp4"},
            {"operation": "video_analysis", "object": "file.mp4", "bucket": "wrong"},
        ):
            with self.subTest(change["operation"]), self.assertRaises(ValueError):
                ai.validated(change)
        self.assertEqual(
            ai.validated(dict(operation="text_extraction", file="JVBERi0=")),
            "text_extraction",
        )

    def test_sensitive_entities_are_returned_without_text(self):
        finding = dict(text="sensitive", type="NAME", score=0.96, offset=0, length=9)
        out = ai.present(
            "pii_phi_detection", {"documents": [{"entities": [finding]}]}, "test"
        )
        self.assertNotIn("sensitive", json.dumps(out))
        self.assertEqual(out["entities"][0]["length"], 9)
        with self.assertRaises(RuntimeError):
            ai.present("translation", {"errors": ["service"]}, "test")

    def test_private_endpoint_and_operation_allowlist(self):
        body = b'{"operation":"language_detection","text":"Hello"}'
        h = Mock(headers={"Content-Length": str(len(body))}, rfile=BytesIO(body))
        secret = "x" * 40
        with patch.dict(
            os.environ,
            {
                "STUDIO_OCI_SECRET": secret,
                "STUDIO_OCI_OPERATIONS": "translation",
                "OCI_REGION": "us-ashburn-1",
            },
        ):
            ai.handle(h)
            h.reply.assert_called_once_with(403, {})
            self.assertEqual(h.rfile.tell(), 0)
            h.headers["X-OCI-Bridge"] = secret
            ai.handle(h)
            h.reply.assert_called_with(503, {})

    def test_job_summary_has_no_keys_or_credentials(self):
        result = ai.present(
            "video_analysis",
            dict(
                id="job",
                lifecycle_state="ACCEPTED",
                output_location={"prefix": "test", "bucket": "private"},
            ),
            "test",
        )
        self.assertEqual(result, dict(job="job", state="ACCEPTED", prefix="test"))

    @unittest.skipUnless(find_spec("oci"), "Optional OCI SDK")
    def test_all_oci_request_models_without_network(self):
        import oci

        env = dict.fromkeys(
            [
                "OCI_AI_COMPARTMENT_ID",
                "OCI_CLASSIFIER_ENDPOINT",
                "OCI_RESULT_BUCKET",
                "OCI_MEDIA_BUCKET",
                "OCI_STORAGE_NAMESPACE",
            ],
            "dev",
        )
        self.assertEqual(len(ai.OPERATIONS), 17)
        for op in sorted(ai.OPERATIONS):
            with self.subTest(op):
                payload = dict(
                    operation=op,
                    text="test",
                    target="en",
                    file=base64.b64encode(b"\xff\xd8\xff").decode(),
                    object="file.mp4" if op == "video_analysis" else "clip.wav",
                )
                client, method, model = ai.request_plan(oci, payload, env)
                self.assertTrue(callable(getattr(client, method)))
                data = oci.util.to_dict(model)
                if op == "profanity_filter":
                    self.assertEqual(
                        data["normalization"]["filters"][0]["mode"], "MASK"
                    )
                if op == "custom_model":
                    self.assertEqual(data["endpoint_id"], "dev")
                if op == "video_analysis":
                    self.assertEqual(
                        data["input_location"]["object_locations"][0]["object_name"],
                        "studio-input/file.mp4",
                    )
