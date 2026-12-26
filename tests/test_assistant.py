"""The DEV adapter can only read sample records and prepare drafts for review."""

import json
import unittest

from assistant_api import BENEFITS, CATALOG, LEARNING, invoke


def config(template=BENEFITS):
    return dict(
        template=template,
        credential="Benefits sandbox · read only"
        if template == BENEFITS
        else "Learning sandbox · create draft",
        tools=CATALOG["categories"],
        topics=CATALOG["topics"],
        approval=True,
        workers=[template],
        trigger=True,
        variable=CATALOG["variable"],
        inputType="string",
        expression=CATALOG["expression"],
    )


class AssistantTests(unittest.TestCase):
    def test_grants_and_tools_fail_closed(self):
        for change in [
            dict(credential="Unassigned"),
            dict(credential="Learning sandbox · create draft"),
            dict(approval=False),
            dict(workers=[]),
            dict(tools=["Retrieve", "Unknown"]),
            dict(tools=["Process"]),
            dict(template="Unknown"),
        ]:
            with self.subTest(change=change), self.assertRaises(PermissionError):
                invoke(config() | change, "Health insurance")

    def test_policy_citations(self):
        for q, key in [
            ("Bảo hiểm", "BEN-101"),
            ("Tôi muốn nghỉ phép", "BEN-205"),
            ("Dependent coverage", "BEN-318"),
        ]:
            result = invoke(config(), q)
            self.assertIn(key, result["source"])
            self.assertFalse(result["review"])
            self.assertEqual(
                result["text"],
                next(p["answer"] for p in CATALOG["policies"] if key in p["id"]),
            )

    def test_escalation_and_topic_guard(self):
        for q in [
            "Hỏi chuyên viên về bảo hiểm",
            "Legal advice on medical care",
            "laptop replacement",
            "crypto",
        ]:
            result = invoke(config(), q)
            self.assertEqual("Conversation escalation", result["topic"])
            self.assertTrue(result["review"])
        self.assertEqual("Greetings", invoke(config(), "Xin chào!")["topic"])
        with self.assertRaises(ValueError):
            invoke(config() | {"topics": ["Benefits & legal"]}, "Hi")
        with self.assertRaises(ValueError):
            invoke(config() | {"topics": ["Benefits & legal"]}, "Unknown benefit")

    def test_learning_rest_mapping(self):
        request = json.dumps({"learningCreationInput": " Training for store managers "})
        result = invoke(config(LEARNING), request)
        self.assertEqual("Training for store managers", result["text"])
        self.assertTrue(result["review"])
        self.assertEqual("Set Input from message", result["trace"][1])
        for change in [
            dict(trigger=False),
            dict(inputType="number"),
            dict(variable="course"),
            dict(
                expression="{{$context.$triggers.REST.$unput..learningCreationInput}}"
            ),
        ]:
            with self.subTest(change=change), self.assertRaises(ValueError):
                invoke(config(LEARNING) | change, request)

    def test_learning_rest_payload(self):
        for value in [None, " ", {}, [], False, 1, "x" * 2001]:
            with self.assertRaises(ValueError):
                invoke(config(LEARNING), json.dumps({"learningCreationInput": value}))
        for invalid in ["{", "null", "[]", "42", "{}"]:
            with self.assertRaises(ValueError):
                invoke(config(LEARNING), invalid)
