"""Sandbox-only, allowlisted assistant invocations. No expression execution."""

import json
import re
import unicodedata
from pathlib import Path
from http.server import BaseHTTPRequestHandler

CATALOG = json.loads((Path(__file__).parent / "data/approved-tools.json").read_text())
LEARNING = "Learning Creation Assistant"
BENEFITS = "Benefit Policy Advisor"


def invoke(config, question, locale="en-US"):
    if locale not in ("en-US", "vi-VN", "ar-AE", "ja-JP"):
        raise ValueError("Unsupported locale.")
    if (
        not isinstance(config, dict)
        or not isinstance(question, str)
        or not question.strip()
        or len(question) > 4000
    ):
        raise ValueError("Provide a test input of 1–4,000 characters.")
    template = config.get("template")
    learning = template == LEARNING
    credential = (
        "Learning sandbox · create draft"
        if learning
        else "Benefits sandbox · read only"
    )
    tools = config.get("tools")
    topics = config.get("topics")
    if (
        template not in (LEARNING, BENEFITS)
        or config.get("credential") != credential
        or config.get("approval") is not True
        or not isinstance(tools, list)
        or not all(tool in CATALOG["categories"] for tool in tools)
        or ("Process" if learning else "Retrieve") not in tools
        or not isinstance(topics, list)
        or not all(topic in CATALOG["topics"] for topic in topics)
        or not isinstance(config.get("workers"), list)
        or template not in config["workers"]
    ):
        raise PermissionError()
    if learning:
        var = CATALOG["variable"]
        if (
            config.get("trigger") is not True
            or config.get("variable") != var
            or config.get("inputType") != "string"
            or str(config.get("expression")).strip() != CATALOG["expression"]
        ):
            raise ValueError("Check the REST input and Set Input from message mapping.")
        try:
            payload = json.loads(question)
        except ValueError:
            raise ValueError(
                "Enter a JSON object with learningCreationInput."
            ) from None
        value = payload.get(var) if isinstance(payload, dict) else None
        if not isinstance(value, str) or not value.strip() or len(value) > 2000:
            raise ValueError(
                "learningCreationInput must be a non-empty string of at most 2,000 characters."
            )
        return dict(
            topic="Learning draft",
            text=value.strip(),
            source="REST · " + var,
            review=True,
            trace=["REST", "Set Input from message", LEARNING, "Human approval"],
        )
    q = unicodedata.normalize(
        "NFC",
        "".join(
            c
            for c in unicodedata.normalize(
                "NFD", question.lower().strip().replace("đ", "d")
            )
            if not "\u0300" <= c <= "\u036f"
        ),
    )
    escalation, benefits, greeting = CATALOG["topics"]
    topic = (
        greeting
        if re.fullmatch(r"(hi|hello|hey|xin chao|chao|こんにちは|مرحبا)[.!?。！ ]*", q)
        else escalation
        if re.search(
            "human|escalate|lawyer|legal advice|luat su|chuyen vien|担当者|弁護士|محام|مختص",
            q,
        )
        else benefits
    )
    if topic not in topics:
        raise ValueError("Topic disabled · " + topic)
    if topic == greeting:
        return dict(
            topic=topic,
            text=CATALOG["hello"].get(
                locale, "Hello. Ask about health coverage, annual leave or dependents."
            ),
            source=greeting,
            review=False,
            trace=[greeting],
        )
    if topic == benefits:
        words = " " + re.sub("[^a-z0-9]+", " ", q) + " "
        for policy in CATALOG["policies"]:
            if any(" " + key + " " in words for key in policy["keywords"]) or any(
                term in q for term in policy["terms"]
            ):
                return dict(
                    topic=benefits,
                    text=policy["translation"].get(locale, policy["answer"]),
                    source=policy["id"] + " · " + policy["name"],
                    review=False,
                    trace=["Retrieve", "Benefits policy lookup", "Cite policy"],
                )
    if escalation not in topics:
        raise ValueError("No matching policy. Enable Conversation escalation.")
    return dict(
        topic=escalation,
        text=CATALOG["review"].get(
            locale,
            "No approved policy answer. Refer this question to a benefits specialist.",
        ),
        source="Benefits policy lookup · no answer",
        review=True,
        trace=["Retrieve", "Human approval"],
    )


class Assistant(BaseHTTPRequestHandler):
    def do_POST(self):
        try:
            size = int(self.headers.get("Content-Length", 0))
            if (
                self.headers.get_content_type() != "application/json"
                or not 0 < size <= 32768
            ):
                raise TypeError()
            body = json.loads(self.rfile.read(size))
            if not isinstance(body, dict):
                raise TypeError()
            result = invoke(
                body.get("config"), body.get("input"), body.get("locale", "en-US")
            )
            status = 200
        except PermissionError:
            status, result = (
                403,
                {
                    "error": "Check the approved tools, worker, credential and human approval."
                },
            )
        except (TypeError, RecursionError, ValueError) as exc:
            status, result = (
                422,
                {
                    "error": str(exc)
                    if type(exc) is ValueError
                    else "Invalid assistant request."
                },
            )
        content = json.dumps(result).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "private, no-store")
        self.end_headers()
        self.wfile.write(content)
