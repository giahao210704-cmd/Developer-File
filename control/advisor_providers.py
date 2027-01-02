"""Read-only NLU transports. Destinations and secret references are operator-controlled."""

import base64
import json
import os
import re
from urllib.request import Request, build_opener

import studio_api


def client(service):
    """Use a VM instance principal. Never use a user-supplied host or credential."""
    import oci

    region = os.environ["OCI_REGION"]
    if region not in oci.regions.REGIONS:
        raise ValueError("Unknown region")
    return service(
        config={"region": region},
        signer=oci.auth.signers.InstancePrincipalsSecurityTokenSigner(),
        retry_strategy=oci.retry.NoneRetryStrategy(),
        timeout=(5, 30),
    )


def credential(provider):
    ref = os.getenv(provider.upper() + "_SECRET_OCID")
    if ref:
        import oci

        if not re.fullmatch(r"ocid1\.vaultsecret\.[A-Za-z0-9.-]{8,240}", ref):
            raise ValueError("Invalid vault reference")
        data = client(oci.secrets.SecretsClient).get_secret_bundle(secret_id=ref, stage="CURRENT").data
        key = base64.b64decode(data.secret_bundle_content.content, validate=True).decode("ascii")
    elif provider in ("openai", "glm") and os.getenv("WORKFLOW_STORE", "sqlite") != "adb":
        # Existing local deployments can still load a development key server-side.
        key = os.environ[provider.upper() + "_API_KEY"]
    else:
        raise ValueError("Missing vault reference")
    if not re.fullmatch(r"[!-~]{1,1024}", key):
        raise ValueError("Invalid credential")
    return key


def gemini(guide, question):
    model = os.environ["GEMINI_MODEL"]
    if not re.fullmatch("gemini-[A-Za-z0-9.-]{1,80}", model):
        raise ValueError("Invalid model")
    payload = {
        "system_instruction": {"parts": [{"text": guide}]},
        "contents": [{"role": "user", "parts": [{"text": question}]}],
        "generationConfig": {"responseMimeType": "application/json", "maxOutputTokens": 600},
    }
    req = Request(
        "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent",
        data=json.dumps(payload, ensure_ascii=False).encode(),
        headers={"Content-Type": "application/json", "x-goog-api-key": credential("gemini")},
    )
    with build_opener(studio_api.NoRedirect()).open(req, timeout=30) as response:
        obj = json.loads(response.read(1048576))
    candidate = obj["candidates"][0]
    if candidate["finishReason"] != "STOP":
        raise ValueError("Incomplete reply")
    return candidate["content"]["parts"][0]["text"]


def oracle(guide, question):
    import oci
    from oci.generative_ai_inference import models as m

    model = os.environ["STUDIO_ADVISOR_OCI_MODEL_ID"]
    compartment = os.environ["OCI_COMPARTMENT_ID"]
    if not re.fullmatch(r"[A-Za-z0-9._:-]{1,200}", model) or not re.fullmatch(
        r"ocid1\.(?:compartment|tenancy)\.[A-Za-z0-9.-]{8,240}", compartment
    ):
        raise ValueError("Invalid OCI selection")
    messages = [
        m.SystemMessage(content=[m.TextContent(text=guide)]),
        m.UserMessage(content=[m.TextContent(text=question)]),
    ]
    details = m.ChatDetails(
        compartment_id=compartment,
        serving_mode=m.OnDemandServingMode(model_id=model),
        chat_request=m.GenericChatRequest(messages=messages, max_tokens=450, temperature=0.0),
    )
    result = client(oci.generative_ai_inference.GenerativeAiInferenceClient).chat(details)
    return result.data.chat_response.choices[0].message.content[0].text


def complete(provider, guide, question):
    try:
        if provider == "oci":
            return oracle(guide, question)
        if provider == "gemini":
            return gemini(guide, question)
        if provider == "openai":
            body = {
                "model": os.getenv("OPENAI_MODEL", "gpt-4.1-mini"),
                "store": False,
                "instructions": guide,
                "input": question,
                "max_output_tokens": 350,
                "text": {"format": {"type": "json_object"}},
            }
            response = studio_api.upstream(
                "https://api.openai.com/v1/responses", credential(provider), body
            )
            return next(
                c["text"]
                for msg in response["output"]
                if msg.get("type") == "message"
                for c in msg["content"]
                if c.get("type") == "output_text"
            )
        if provider == "glm":
            body = {
                "model": os.getenv("GLM_MODEL", "glm-4.5-flash"),
                "max_tokens": 450,
                "messages": [
                    {"role": "system", "content": guide},
                    {"role": "user", "content": question},
                ],
                "response_format": {"type": "json_object"},
            }
            response = studio_api.upstream(
                "https://api.z.ai/api/paas/v4/chat/completions", credential(provider), body
            )
            return response["choices"][0]["message"]["content"]
    except Exception:
        # Never include credentials, upstream exception text or a partial response in a client error.
        raise RuntimeError("Advisor unavailable") from None
    raise ValueError("Unknown provider")
