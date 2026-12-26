"""Team Management may narrow, but cannot extend, a Fusion user grant."""

import os
import unittest
from email.message import Message
from typing import ClassVar
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlsplit

from control import identity as iam


class TeamIdentity(unittest.TestCase):
    request: ClassVar[dict] = {"command": "lookup", "number": "1001"}

    def test_dev_manager_scope_rotation_expiry_and_logout(self):
        with patch.dict(os.environ, {}, clear=True), patch.object(iam, "_sessions", {}):
            with self.assertRaises(PermissionError):
                iam.resolve({}, self.request)
            _, south = iam.resolve({}, {"command": "signin", "profile": "south"})
            cookie = {"Cookie": "studio_team=" + south}
            data, _ = iam.resolve(cookie, self.request)
            self.assertEqual(
                data["worker"], {"number": "1001", "name": "Nguyễn Minh Anh"}
            )
            self.assertNotIn(south, str(data))
            for n in ("2001", "3000"):
                with self.assertRaises(PermissionError):
                    iam.resolve(cookie, dict(self.request, number=n))
            _, north = iam.resolve(cookie, {"command": "signin", "profile": "north"})
            with self.assertRaises(PermissionError):
                iam.resolve(cookie, self.request)
            cookie = {"Cookie": "studio_team=" + north}
            with self.assertRaises(PermissionError):
                iam.resolve(cookie, self.request)
            data, _ = iam.resolve(cookie, dict(self.request, number="2001"))
            self.assertEqual(data["worker"]["name"], "Đỗ Thu Trang")
            iam.resolve(cookie, {"command": "signout"})
            self.assertIsNone(iam.resolve(cookie, {"command": "session"})[0]["session"])
            _, key = iam.resolve({}, {"command": "signin", "profile": "north"})
            with (
                patch.object(
                    iam.time, "monotonic", return_value=iam.time.monotonic() + 901
                ),
                self.assertRaises(PermissionError),
            ):
                iam.resolve(
                    {"Cookie": "studio_team=" + key},
                    dict(self.request, number="2001"),
                )

    def test_configuration_never_falls_back_to_demo(self):
        for key in (
            "STUDIO_PROXY_SECRET",
            "HCM_MANAGER_ROLE",
            "HCM_WORKER_PRIVILEGE",
            "HCM_FUSION_ORIGIN",
            "HCM_MODE",
        ):
            with (
                patch.dict(os.environ, {key: "incomplete"}, clear=True),
                self.assertRaises(PermissionError),
            ):
                iam.resolve({}, {"command": "signin", "profile": "north"})

    live: ClassVar[dict] = {
        "HCM_MODE": "fusion",
        "STUDIO_PROXY_SECRET": "dev-test",
        "HCM_MANAGER_ROLE": "MANAGER",
        "HCM_WORKER_PRIVILEGE": "WORKERS_VIEW",
        "HCM_FUSION_ORIGIN": "https://fusion.example.com",
    }
    headers: ClassVar[dict] = {
        "X-Studio-Secret": "dev-test",
        "X-Studio-Subject": "m1",
        "X-Fusion-Token-Subject": "m1",
        "X-Studio-Teams": "Team Management",
        "X-Studio-Roles": "MANAGER,OTHER",
        "X-Fusion-Privileges": "WORKERS_VIEW",
        "X-Fusion-Data-Scope": "South",
        "X-Fusion-User-Token": "user-only",
    }
    person: ClassVar[dict] = {
        "PersonNumber": "1001",
        "names": {"items": [{"DisplayName": "Mai", "Other": "redact"}]},
        "Salary": "redact",
    }

    def test_live_delegated_request_and_projection(self):
        with (
            patch.dict(os.environ, self.live),
            patch.object(iam, "upstream", return_value={"items": [self.person]}) as get,
        ):
            data, cookie = iam.resolve(self.headers, self.request)
            self.assertIsNone(cookie)
            self.assertEqual(data["worker"], {"name": "Mai", "number": "1001"})
            for field in ["redact", "user-only", "dev-test"]:
                self.assertNotIn(field, str(data))
            get.assert_called_once()
            url, token = get.call_args.args
            self.assertEqual(token, "user-only")
            self.assertEqual(
                url.split("?")[0], self.live["HCM_FUSION_ORIGIN"] + iam.RESOURCE
            )
            self.assertEqual(
                parse_qs(urlsplit(url).query),
                {
                    "q": ["PersonNumber='1001'"],
                    "limit": ["2"],
                    "onlyData": ["true"],
                    "fields": ["PersonNumber;names:DisplayName"],
                },
            )

    def test_gateway_binding_and_input_before_upstream(self):
        with patch.dict(os.environ, self.live), patch.object(iam, "upstream") as get:
            for key in self.headers:
                incomplete = self.headers.copy()
                del incomplete[key]
                with self.assertRaises(PermissionError, msg=key):
                    iam.resolve(incomplete, self.request)
            for key in (
                "X-Studio-Secret",
                "X-Fusion-Token-Subject",
                "X-Fusion-Privileges",
                "X-Studio-Teams",
                "X-Studio-Roles",
            ):
                with self.assertRaises(PermissionError):
                    iam.resolve({**self.headers, key: "OTHER"}, self.request)
            for change in [
                {"X-Studio-Actor": "Service"},
                {"X-Studio-Trigger": "Schedule"},
                {"X-Studio-Roles": self.headers["X-Studio-Roles"] + ", Payables Automation"},
            ]:
                with self.assertRaises(PermissionError):
                    iam.resolve(self.headers | change, self.request)
            duplicate = Message()
            for key, v in self.headers.items():
                duplicate[key] = v
            duplicate["X-Studio-Subject"] = "m2"
            with self.assertRaises(PermissionError):
                iam.resolve(duplicate, self.request)
            for body in [
                {"command": "signin"},
                dict(self.request, scope="All"),
                dict(self.request, token="privileged"),
                dict(self.request, number="1001,2001"),
                dict(self.request, number=1001),
                {"command": "update"},
            ]:
                with self.assertRaises((PermissionError, ValueError)):
                    iam.resolve(self.headers, body)
            for origin in (
                "http://example.com",
                "https://example.com/path",
                "https://u:p@example.com",
            ):
                with (
                    patch.dict(os.environ, HCM_FUSION_ORIGIN=origin),
                    self.assertRaises(PermissionError),
                ):
                    iam.resolve(self.headers, self.request)
            get.assert_not_called()

    def test_fusion_is_authoritative_no_retry_or_ambiguous_results(self):
        with patch.dict(os.environ, self.live), patch.object(iam, "upstream") as get:
            for payload in [
                {"items": []},
                {"items": [self.person, self.person]},
                {"items": [dict(self.person, PersonNumber="2001")]},
                {"items": [self.person], "hasMore": True},
                {"items": [dict(self.person, names=[])]},
            ]:
                get.return_value = payload
                with self.assertRaises(PermissionError):
                    iam.resolve(self.headers, self.request)
            for code in (401, 403, 404):
                get.reset_mock()
                get.side_effect = HTTPError(
                    "https://example.com", code, "internal", {}, None
                )
                with self.assertRaises(PermissionError):
                    iam.resolve(self.headers, self.request)
                get.assert_called_once()
