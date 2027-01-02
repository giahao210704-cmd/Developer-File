"""Serve the Studio and optionally call OCI Generative AI using instance principals."""

import json
import os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from allocation.advisor import check
from allocation.reports import FORMATS, render
from allocation.service import Conflict, DataError, PlanningService
from assistant_api import Assistant
from control import applications, identity, oci_ai, snapshot_api
from control.http import dispatch
from control.storage import RunStore
from generation_api import Generation
from source_api import Source
from studio_api import StudioAPI

ROOT = Path(__file__).resolve().parent / "dist"
MODEL = os.getenv("OCI_MODEL_ID")
COMPARTMENT = os.getenv("OCI_COMPARTMENT_ID")
REGION = os.getenv("OCI_REGION")
ENABLED = bool(MODEL and COMPARTMENT and REGION)
if ENABLED:
    import oci
    from oci.generative_ai_inference import models

    client = oci.generative_ai_inference.GenerativeAiInferenceClient(
        config={"region": REGION},
        signer=oci.auth.signers.InstancePrincipalsSecurityTokenSigner(),
        service_endpoint=f"https://inference.generativeai.{REGION}.oci.oraclecloud.com",
        timeout=(10, 60),
    )


def generate(prompt):
    message = models.UserMessage(content=[models.TextContent(text=prompt)])
    chat = models.GenericChatRequest(messages=[message], max_tokens=900)
    details = models.ChatDetails(
        compartment_id=COMPARTMENT,
        serving_mode=models.OnDemandServingMode(model_id=MODEL),
        chat_request=chat,
    )
    return client.chat(details).data.chat_response.choices[0].message.content[0].text


class Studio(SimpleHTTPRequestHandler, StudioAPI):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def reply(self, code, payload):
        body = json.dumps(payload).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def allocation(self, operation):
        try:
            operation()
        except PermissionError as exc:
            self.reply(403, {"error": str(exc)})
        except Conflict as exc:
            self.reply(409, {"error": str(exc)})
        except (ValueError, TypeError) as exc:
            self.reply(400, {"error": str(exc)})

    def report(self, params):
        kind = params.get("format", [""])[0]
        if kind not in FORMATS:
            raise DataError("Unknown format.")
        plan = self.server.planner.execute()
        if "export" not in plan["permissions"]:
            raise PermissionError("Report access denied.")
        if params.get("revision") != [str(plan["revision"])]:
            raise Conflict("Plan changed. Reload before exporting.")
        body = render(plan, kind)
        self.send_response(200)
        self.send_header("Content-Type", FORMATS[kind])
        self.send_header("Cache-Control", "no-store")
        self.send_header(
            "Content-Disposition",
            f'attachment; filename="allocation-{plan["revision"]}.{kind}"',
        )
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if urlsplit(self.path).path == "/api/fusion/retail":
            return dispatch(self, sample=True)
        if urlsplit(self.path).path == applications.PATH:
            return dispatch(self, workspace=True)
        if urlsplit(self.path).path == identity.PATH:
            return identity.handle(self)
        url = urlsplit(self.path)
        if url.path == "/api/fusion/workflows/connection":
            return dispatch(self, connection_check=True)
        if url.path == "/api/fusion/workflows":
            return dispatch(self)
        if url.path == "/api/studio":
            return StudioAPI.do_GET(self)
        if url.path == "/api/allocation":
            return self.allocation(
                lambda: self.reply(200, self.server.planner.execute())
            )
        if url.path == "/api/allocation/report":
            return self.allocation(lambda: self.report(parse_qs(url.query)))
        if self.path == "/api/status":
            return self.reply(200, {"ai": ENABLED})
        super().do_GET()

    def allocation_command(self):
        if self.headers.get_content_type() != "application/json":
            return self.reply(415, {})
        length = int(self.headers.get("Content-Length", 0))
        if not 0 < length <= 4096:
            return self.reply(413, {})
        body = json.loads(self.rfile.read(length))
        if isinstance(body, dict) and body.get("action") == "verify":
            plan = self.server.planner.execute()
            if body.get("revision") != plan["revision"]:
                raise Conflict("Plan changed. Refresh before checking.")
            return self.reply(200, check(plan, generate if ENABLED else None))
        self.reply(200, self.server.planner.execute(body))

    def do_POST(self):
        if urlsplit(self.path).path.startswith(snapshot_api.PREFIX):
            return snapshot_api.serve(self)
        if urlsplit(self.path).path == "/internal/oci":
            return oci_ai.handle(self)
        if urlsplit(self.path).path == "/api/fusion/retail/ask":
            return dispatch(self, sample=True)
        if urlsplit(self.path).path == applications.PATH:
            return dispatch(self, workspace=True)
        if urlsplit(self.path).path == identity.PATH:
            return identity.handle(self)
        if urlsplit(self.path).path == "/api/fusion/workflows":
            return dispatch(self)
        if urlsplit(self.path).path == "/api/fusion/assistant":
            return Assistant.do_POST(self)
        if urlsplit(self.path).path == "/api/fusion/source":
            return Source.do_POST(self)
        if urlsplit(self.path).path == "/api/fusion/generate":
            return Generation.do_POST(self)
        if urlsplit(self.path).path == "/api/studio":
            return StudioAPI.do_POST(self)
        if self.path == "/api/allocation":
            return self.allocation(self.allocation_command)
        if self.path != "/api/run":
            return self.reply(404, {})
        if not ENABLED:
            return self.reply(503, {"error": "OCI model is not configured"})
        if self.headers.get_content_type() != "application/json":
            return self.reply(415, {})
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= 48000:
                return self.reply(413, {})
            payload = json.loads(self.rfile.read(size))
            prompt = json.dumps(
                {
                    key: payload[key]
                    for key in ("task", "instruction", "inputs", "reference")
                },
                ensure_ascii=False,
            )
        except (ValueError, KeyError, TypeError):
            return self.reply(400, {})
        try:
            self.reply(200, {"result": generate(prompt)})
        except (
            oci.exceptions.BaseClientError,
            OSError,
            ValueError,
            TypeError,
            LookupError,
            AttributeError,
        ):
            self.reply(502, {"error": "OCI inference failed"})


def create_server(address, planner):
    server = ThreadingHTTPServer(address, Studio)
    server.planner = planner
    server.runs = RunStore(
        os.getenv("WORKFLOW_DB", "studio-runs.sqlite3") if planner else None
    )
    server.snapshots = snapshot_api.create_app(server.runs)
    return server


if __name__ == "__main__":
    from control.check import deployment_check

    if deployment_check():
        raise SystemExit("Workflow storage is not ready. Startup cancelled.")
    planner = PlanningService(
        os.getenv("ALLOCATION_DB", "allocation.sqlite3"),
        os.getenv("ALLOCATION_ROLE", "admin"),
        os.getenv("ALLOCATION_ACTOR", "DEV Admin"),
    )
    create_server(
        (os.getenv("BIND", "127.0.0.1"), int(os.getenv("PORT", "3000"))), planner
    ).serve_forever()
