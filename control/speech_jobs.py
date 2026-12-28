"""IAM-gated, file-based OCI Speech. Never accept client bucket paths or job OCIDs."""
import json
import os
import re
import secrets
import threading
import time
from importlib.util import find_spec

LIMIT = 32 * 1024 * 1024
TYPES = {
    "audio/wav": "wav", "audio/x-wav": "wav", "audio/mpeg": "mp3", "audio/flac": "flac",
    "audio/mp4": "m4a", "video/mp4": "mp4", "video/quicktime": "mov",
}
JOBS = {}
LOCK = threading.Lock()


def enabled():
    return bool(
        len(os.getenv("STUDIO_PROXY_SECRET", "")) >= 32
        and "file_transcribe" in os.getenv("STUDIO_OCI_OPERATIONS", "").split(",")
        and all(os.getenv(k) for k in (
            "OCI_AI_COMPARTMENT_ID", "OCI_REGION", "OCI_STORAGE_NAMESPACE",
            "OCI_MEDIA_BUCKET", "OCI_RESULT_BUCKET",
        ))
        and find_spec("oci")
    )


def matched(data, ext):
    if ext == "wav":
        return data.startswith(b"RIFF") and data[8:12] == b"WAVE"
    if ext == "mp3":
        return data.startswith((b"ID3", b"\xff\xfb", b"\xff\xf3", b"\xff\xf2"))
    if ext == "flac":
        return data.startswith(b"fLaC")
    return ext in ("mp4", "m4a", "mov") and data[4:8] == b"ftyp"


def clients():
    import oci

    args = dict(config={"region": os.environ["OCI_REGION"]},
                signer=oci.auth.signers.InstancePrincipalsSecurityTokenSigner(),
                timeout=(5, 30))
    return oci.object_storage.ObjectStorageClient(**args), oci.ai_speech.AIServiceSpeechClient(**args)


def plan(source, prefix):
    from oci.ai_speech import models as m

    namespace = os.environ["OCI_STORAGE_NAMESPACE"]
    return m.CreateTranscriptionJobDetails(
        compartment_id=os.environ["OCI_AI_COMPARTMENT_ID"],
        input_location=m.ObjectListInlineInputLocation(object_locations=[
            m.ObjectLocation(namespace_name=namespace, bucket_name=os.environ["OCI_MEDIA_BUCKET"],
                             object_names=[source])]),
        output_location=m.OutputLocation(namespace_name=namespace,
                                         bucket_name=os.environ["OCI_RESULT_BUCKET"], prefix=prefix),
        model_details=m.TranscriptionModelDetails(model_type="WHISPER_MEDIUM", domain="GENERIC", language_code="auto"),
    )


def transcript(bucket, prefix):
    ns, target = os.environ["OCI_STORAGE_NAMESPACE"], os.environ["OCI_RESULT_BUCKET"]
    objects = bucket.list_objects(ns, target, prefix=prefix, limit=50).data.objects
    for item in objects:
        if not item.name.startswith(prefix) or not item.name.endswith(".json"):
            continue
        result = bucket.get_object(ns, target, item.name).data
        try:
            raw = result.raw.read(4_000_001)
        finally:
            result.close()
        if len(raw) > 4_000_000:
            raise RuntimeError()
        parts = json.loads(raw).get("transcriptions", [])
        text = " ".join(part.get("transcription", "") for part in parts).strip()
        if text:
            return text[:64000]
    raise RuntimeError()


def handle(handler, owner, query):
    key = query["speech"][0]
    if key == "capabilities" and handler.command == "GET":
        return {"enabled": enabled()}
    if not enabled():
        raise PermissionError()
    if key == "start" and handler.command == "POST":
        size = int(handler.headers.get("Content-Length", "0"))
        mime = handler.headers.get_content_type()
        if not 12 <= size <= LIMIT or mime not in TYPES:
            raise ValueError()
        raw = handler.rfile.read(size)
        if len(raw) != size or not matched(raw, TYPES[mime]):
            raise ValueError()
        key = secrets.token_hex(16)
        source = f"studio-input/{owner}/{key}.{TYPES[mime]}"
        entry = dict(owner=owner, until=time.monotonic()+3600,
                     source=source, prefix=f"studio-results/{owner}/{key}/")
        with LOCK:
            for item in list(JOBS):
                if JOBS[item]["until"] < time.monotonic():
                    del JOBS[item]
            if len(JOBS) >= 128 or sum(row["owner"] == owner for row in JOBS.values()) >= 12:
                raise RuntimeError("Speech limit")
            JOBS[key] = entry
        try:
            bucket, speech = clients()
            bucket.put_object(os.environ["OCI_STORAGE_NAMESPACE"], os.environ["OCI_MEDIA_BUCKET"],
                              source, raw, content_type=mime, if_none_match="*")
            entry["job"] = speech.create_transcription_job(
                plan(source, entry["prefix"]), opc_retry_token=key
            ).data.id
            return {"ticket": key}
        except Exception as exc:
            with LOCK:
                JOBS.pop(key, None)
            raise RuntimeError("Speech service unavailable") from exc
    if handler.command != "GET" or not re.fullmatch("[a-f0-9]{32}", key):
        raise ValueError()
    with LOCK:
        entry = JOBS.get(key)
        if (not entry or entry["owner"] != owner or entry["until"] < time.monotonic()
                or not entry.get("job")):
            raise PermissionError()
    try:
        bucket, speech = clients()
        state = speech.get_transcription_job(entry["job"]).data.lifecycle_state
        if state not in ("SUCCEEDED", "FAILED", "CANCELED", "CANCELLED"):
            return {"status": "processing"}
        if state != "SUCCEEDED":
            return {"status": "failed"}
        return {"status": "completed", "text": transcript(bucket, entry["prefix"])}
    except Exception as exc:
        raise RuntimeError("Unable to read speech job") from exc
