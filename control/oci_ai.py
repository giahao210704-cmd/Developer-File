"""Private Studio bridge to OCI AI services, using an instance principal."""

import base64
import hmac
import json
import os
import re
import uuid

LANGUAGE = {
    "language_detection": (
        "batch_detect_dominant_language",
        "BatchDetectDominantLanguageDetails",
    ),
    "sentiment_analysis": (
        "batch_detect_language_sentiments",
        "BatchDetectLanguageSentimentsDetails",
    ),
    "key_phrase_extraction": (
        "batch_detect_language_key_phrases",
        "BatchDetectLanguageKeyPhrasesDetails",
    ),
    "named_entity_recognition": (
        "batch_detect_language_entities",
        "BatchDetectLanguageEntitiesDetails",
    ),
    "text_classification": (
        "batch_detect_language_text_classification",
        "BatchDetectLanguageTextClassificationDetails",
    ),
    "translation": ("batch_language_translation", "BatchLanguageTranslationDetails"),
    "health_nlp": ("batch_detect_health_entity", "BatchDetectHealthEntityDetails"),
    "pii_phi_detection": (
        "batch_detect_language_pii_entities",
        "BatchDetectLanguagePiiEntitiesDetails",
    ),
}
LANGUAGE["custom_model"] = LANGUAGE["text_classification"]
DOCUMENT = {
    "text_extraction": "DocumentTextExtractionFeature",
    "table_extraction": "DocumentTableExtractionFeature",
    "key_value_extraction": "DocumentKeyValueExtractionFeature",
    "document_classification": "DocumentClassificationFeature",
}
OPERATIONS = (
    set(LANGUAGE)
    | set(DOCUMENT)
    | {"live_transcribe", "image_analysis", "video_analysis", "profanity_filter"}
)


def validated(body):
    if not isinstance(body, dict) or body.keys() - {
        "operation",
        "text",
        "target",
        "file",
        "object",
        "locale",
    }:
        raise ValueError()
    op = body.get("operation")
    if not isinstance(op, str) or op not in OPERATIONS:
        raise ValueError()
    if body.get("locale", "en-US") not in ("en-US", "vi-VN", "ar-AE", "ja-JP"):
        raise ValueError()
    if op in LANGUAGE:
        text = body.get("text")
        if not isinstance(text, str) or not 0 < len(text.strip()) <= 5000:
            raise ValueError()
        if op == "translation" and body.get("target") not in (
            "en",
            "vi",
            "ar",
            "ja",
            "fr",
            "de",
            "es",
            "zh",
        ):
            raise ValueError()
    elif op in DOCUMENT or op == "image_analysis":
        data = base64.b64decode(body["file"], validate=True)
        signatures = (b"\x89PNG\r\n\x1a\n", b"\xff\xd8\xff")
        if op in DOCUMENT:
            signatures += (b"%PDF-",)
        if not data.startswith(signatures) or len(data) > 3_000_000:
            raise ValueError()
    elif op in ("video_analysis", "profanity_filter"):
        extension = "mp4|mov" if op == "video_analysis" else "wav|mp3|m4a|flac"
        if not re.fullmatch(
            r"[\w-]{1,120}\.(" + extension + ")", body["object"], re.ASCII
        ):
            raise ValueError()
    return op


def request_plan(oci, body, env):
    """Build SDK models separately so field names can be checked without credentials."""
    op = validated(body)
    compartment = env["OCI_AI_COMPARTMENT_ID"]
    if op in LANGUAGE:
        m = oci.ai_language.models
        method, model = LANGUAGE[op]
        document = (
            m.DominantLanguageDocument if op == "language_detection" else m.TextDocument
        )
        params = {"documents": [document(key="input", text=body["text"])]}
        if op != "health_nlp":
            params["compartment_id"] = compartment
        if op == "translation":
            params["target_language_code"] = body["target"]
        if op == "custom_model":
            params["endpoint_id"] = env["OCI_CLASSIFIER_ENDPOINT"]
        if op == "pii_phi_detection":
            params["profile"] = m.Profile(domain="ALL")
        return (
            oci.ai_language.AIServiceLanguageClient,
            method,
            getattr(m, model)(**params),
        )
    if op in DOCUMENT:
        m = oci.ai_document.models
        return (
            oci.ai_document.AIServiceDocumentClient,
            "analyze_document",
            m.AnalyzeDocumentDetails(
                compartment_id=compartment,
                document=m.InlineDocumentDetails(data=body["file"]),
                features=[getattr(m, DOCUMENT[op])()],
            ),
        )
    if op == "image_analysis":
        m = oci.ai_vision.models
        return (
            oci.ai_vision.AIServiceVisionClient,
            "analyze_image",
            m.AnalyzeImageDetails(
                compartment_id=compartment,
                image=m.InlineImageDetails(data=body["file"]),
                features=[
                    m.ImageClassificationFeature(),
                    m.ImageObjectDetectionFeature(),
                    m.ImageTextDetectionFeature(),
                ],
            ),
        )
    if op == "live_transcribe":
        return (
            oci.ai_speech.AIServiceSpeechClient,
            "create_realtime_session_token",
            oci.ai_speech.models.CreateRealtimeSessionTokenDetails(
                compartment_id=compartment
            ),
        )

    namespace = env["OCI_STORAGE_NAMESPACE"]
    source = dict(namespace_name=namespace, bucket_name=env["OCI_MEDIA_BUCKET"])
    name = "studio-input/" + body["object"]
    target = dict(
        namespace_name=namespace,
        bucket_name=env["OCI_RESULT_BUCKET"],
        prefix="studio-results/" + uuid.uuid4().hex + "/",
    )
    if op == "video_analysis":
        m = oci.ai_vision.models
        return (
            oci.ai_vision.AIServiceVisionClient,
            "create_video_job",
            m.CreateVideoJobDetails(
                compartment_id=compartment,
                input_location=m.ObjectListInlineInputLocation(
                    object_locations=[m.ObjectLocation(**source, object_name=name)]
                ),
                output_location=m.ObjectStorageOutputLocation(**target),
                features=[
                    m.VideoLabelDetectionFeature(),
                    m.VideoObjectDetectionFeature(),
                ],
            ),
        )
    m = oci.ai_speech.models
    return (
        oci.ai_speech.AIServiceSpeechClient,
        "create_transcription_job",
        m.CreateTranscriptionJobDetails(
            compartment_id=compartment,
            input_location=m.ObjectListInlineInputLocation(
                object_locations=[m.ObjectLocation(**source, object_names=[name])]
            ),
            output_location=m.OutputLocation(**target),
            normalization=m.TranscriptionNormalization(
                filters=[m.ProfanityTranscriptionFilter(mode="MASK")]
            ),
            model_details=m.TranscriptionModelDetails(
                domain="GENERIC", language_code=body.get("locale", "en-US")
            ),
        ),
    )


def present(op, result, region):
    if result.get("errors"):
        raise RuntimeError("Incomplete result")
    if op == "live_transcribe":
        return {
            "region": region,
            "token": result["token"],
            "compartmentId": result["compartment_id"],
        }
    if op in ("video_analysis", "profanity_filter"):
        return {
            "job": result["id"],
            "state": result["lifecycle_state"],
            "prefix": result["output_location"]["prefix"],
        }
    if op in LANGUAGE:
        result = result["documents"][0]
        if op == "pii_phi_detection":
            return {
                "entities": [
                    {k: item[k] for k in ("type", "score", "offset", "length")}
                    for item in result["entities"]
                ]
            }
    return result


def handle(handler):
    secret = os.getenv("STUDIO_OCI_SECRET", "")
    if len(secret) < 32 or not hmac.compare_digest(
        handler.headers.get("X-OCI-Bridge", "").encode(), secret.encode()
    ):
        return handler.reply(403, {})
    try:
        size = int(handler.headers.get("Content-Length", 0))
        if not 0 < size <= 4_200_000:
            return handler.reply(413, {})
        body = json.loads(handler.rfile.read(size))
        op = validated(body)
    except (KeyError, TypeError, ValueError, RecursionError):
        return handler.reply(400, {})
    approved = os.getenv("STUDIO_OCI_OPERATIONS", "").split(",")
    region = os.getenv("OCI_REGION", "")
    if op not in [name.strip() for name in approved] or not re.fullmatch(
        "[a-z0-9-]{4,40}", region
    ):
        return handler.reply(503, {})
    try:
        import oci

        client_type, method, params = request_plan(oci, body, os.environ)
    except (ImportError, KeyError, ValueError, TypeError, AttributeError):
        return handler.reply(503, {})
    try:
        client = client_type(
            config={"region": region},
            signer=oci.auth.signers.InstancePrincipalsSecurityTokenSigner(),
            timeout=(5, 30),
            retry_strategy=oci.retry.NoneRetryStrategy(),
        )
        result = oci.util.to_dict(getattr(client, method)(params).data)
        output = present(op, result, region)
        if len(json.dumps(output)) > 1_000_000:
            return handler.reply(413, {})
        return handler.reply(200, {"operation": op, "result": output})
    except (
        oci.exceptions.BaseClientError,
        RuntimeError,
        TypeError,
        ValueError,
        OSError,
        LookupError,
        AttributeError,
    ):
        return handler.reply(502, {})
