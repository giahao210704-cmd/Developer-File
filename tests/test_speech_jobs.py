"""Speech media stays private and is only sent after explicit confirmation."""
import os
import unittest
from io import BytesIO
from email.message import Message
from importlib.util import find_spec
from types import SimpleNamespace
from unittest.mock import patch

from control import speech_jobs as speech


def media(data=b"RIFF1234WAVE1234", content="audio/wav"):
    headers = Message()
    headers["Content-Type"] = content
    headers["Content-Length"] = str(len(data))
    return SimpleNamespace(headers=headers, command="POST", rfile=BytesIO(data))


class FileSpeech(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(speech.JOBS, {}, clear=True))
        self.enterContext(patch.dict(os.environ, {
            "OCI_STORAGE_NAMESPACE": "test",
            "OCI_MEDIA_BUCKET": "input",
            "OCI_RESULT_BUCKET": "output",
            "OCI_AI_COMPARTMENT_ID": "fixture",
        }, clear=True))

    def test_disabled_without_iam_or_missing_signatures(self):
        call = {"speech": ["start"]}
        with self.assertRaises(PermissionError):
            speech.handle(media(), "A", call)
        with patch.object(speech, "enabled", return_value=True), patch.object(speech, "clients") as sdk:
            for body in (media(b"not an audio clip"), media(content="video/mp4"), media(content="text/plain")):
                with self.assertRaises(ValueError):
                    speech.handle(body, "A", call)
            sdk.assert_not_called()

    @unittest.skipUnless(find_spec("oci"), "Optional OCI SDK")
    def test_media_ticket_and_transcription(self):
        from unittest.mock import MagicMock
        bucket, client = MagicMock(), MagicMock()
        with patch.object(speech, "enabled", return_value=True), patch.object(
            speech, "clients", return_value=(bucket, client)
        ):
            for body in (media(), media(b"1234ftypisom1234", "video/mp4")):
                key = speech.handle(body, "A", {"speech":["start"]})["ticket"]
                job = client.create_transcription_job.call_args.args[0]
                self.assertEqual(job.model_details.language_code, "auto")
                self.assertEqual(job.model_details.model_type, "WHISPER_MEDIUM")
                query = {"speech":[key]}
                body.command = "GET"
                with self.assertRaises(PermissionError):
                    speech.handle(body, "B", query)
                status = client.get_transcription_job.return_value.data
                status.lifecycle_state = "IN_PROGRESS"
                self.assertEqual(speech.handle(body, "A", query)["status"], "processing")
                status.lifecycle_state = "SUCCEEDED"
                bucket.list_objects.return_value.data.objects = [
                    SimpleNamespace(name=job.output_location.prefix+"out.json")]
                bucket.get_object.return_value.data.raw.read.return_value = (
                    b'{"transcriptions":[{"transcription":"Check inventory"}]}'
                )
                self.assertEqual(speech.handle(body, "A", query)["text"], "Check inventory")
            self.assertEqual(bucket.put_object.call_count, 2)
            self.assertEqual(client.create_transcription_job.call_count, 2)
