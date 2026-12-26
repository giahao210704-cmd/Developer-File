import json
import os
import unittest
from copy import deepcopy
from unittest.mock import patch

from assistant_api import invoke
from control.engine import CAT, advance, begin
from tests.test_assistant import config


class Languages(unittest.TestCase):
    def test_invoices_and_review(self):
        for key, text, change in [
            ("ja-JP", "請求書INV-1024の状況は？", "INV-1024を支払ってください"),
            ("ar-AE", "هل الفاتورة INV-1024 مدفوعة؟", "ادفع الفاتورة INV-1024"),
            ("vi-VN", "Tình trạng INV-1024", "Hãy thanh toán INV-1024"),
            ("en-US", "Invoice INV-1024", "Pay invoice INV-1024"),
        ]:
            lang = CAT["languages"][key]
            r = advance(begin(CAT["graph"], text, key), "run")
            self.assertIn(lang["status"][1], r["answer"])
            self.assertIn("12,800,000 VND", r["answer"])
            self.assertEqual(
                advance(begin(CAT["graph"], change, key), "run")["answer"],
                lang["denied"],
            )
            self.assertEqual(
                advance(begin(CAT["graph"], "?", key), "run")["answer"], lang["missing"]
            )
            self.assertEqual(
                advance(begin(CAT["graph"], "INV-0000", key), "run")["answer"],
                lang["absent"].replace("{id}", "INV-0000"),
            )
        with self.assertRaises(ValueError):
            begin(CAT["graph"], "INV-1024", "ar")

    def test_language_toggle_prompt_and_history(self):
        graph = deepcopy(CAT["graph"])
        reason = next(n for n in graph["nodes"] if n["kind"] == "LLM")
        reason.update(
            answerLocal=False,
            systemPrompt="Only read",
            userPrompt="{{$context.$nodes.parse.$output}}",
        )
        self.assertEqual(begin(graph, "INV-1024", "vi-VN", ["private"])["history"], [])
        reason["useHistory"] = True
        run = begin(graph, "INV-1024", "vi-VN", ["private"])
        with (
            patch.dict(
                os.environ, PAYABLES_LLM="gpt-oss-120b", STUDIO_PROXY_SECRET="DEV"
            ),
            patch("control.language.gateway.enabled", return_value=True),
            patch(
                "control.language.gateway.upstream",
                return_value={
                    "choices": [{"message": {"content": '{"intent":"Inquiry"}'}}]
                },
            ) as mock,
        ):
            r = advance(run, "run")
            self.assertIn("Paid", r["answer"])
            message = json.loads(mock.call_args.args[2]["messages"][1]["content"])
            self.assertEqual(message["request"], "INV-1024")
            self.assertEqual(message["history"], ["private"])
            self.assertEqual(message["instructions"], "Only read")
            self.assertEqual(message["language"], "en-US")
            mock.side_effect = TimeoutError
            failure = advance(begin(graph, "INV-1024"), "run")
            self.assertEqual(failure["context"]["intent"], "Review")
            self.assertNotIn("Sài Gòn", failure["answer"])
            blocked = advance(begin(graph, "Pay INV-1024"), "run")
            self.assertEqual(mock.call_count, 2)
            self.assertNotIn("Sài Gòn", blocked["answer"])

    def test_benefit_evidence(self):
        for key, question, answer in [
            ("ja-JP", "有給休暇は何日ですか", "15日"),
            ("ar-AE", "ما مدة الإجازة السنوية؟", "15 يوم"),
            ("vi-VN", "Nghỉ phép", "15 ngày"),
        ]:
            result = invoke(config(), question, key)
            self.assertIn("BEN-205", result["source"])
            self.assertIn(answer, result["text"])
            self.assertTrue(invoke(config(), "unknown policy", key)["review"])
