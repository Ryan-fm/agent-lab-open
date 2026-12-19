import unittest
from tutor import prepare,validate,TEXT

class TutorTests(unittest.TestCase):
    def test_private_fields(self):
        payload=prepare(dict(topic='topic',question='Q',answer='A',reference='R',notes='secret',
                             history=[dict(question='Q0',answer='A0',jobs='secret')]))
        self.assertNotIn('secret',str(payload))

    def test_limits(self):
        answer=dict.fromkeys(TEXT,'反馈')
        answer.update(accuracy=50,reasoning=20,application=15,score=100)
        self.assertEqual(validate(answer)['score'],85)
        for value in [True,-1,51,3.9]:
            with self.assertRaises(ValueError):validate(dict(answer,accuracy=value))

    def test_bad_input(self):
        data=dict(topic='topic',question='Q',answer='A',reference='R')
        for bad in [dict(answer='  '),dict(answer='a'*4001),dict(history=[{}]*5)]:
            with self.assertRaises(ValueError):prepare({**data,**bad})

class LongAnswers(unittest.TestCase):
    def test_long(self):
        from tutor import explain,prepare_chat
        from unittest.mock import patch
        for n in [3500,3501,6000,26000]:
            reply="开头"+"代码"*n+"结尾"
            with patch("tutor.run_codex",return_value={"reply":reply}):
                self.assertEqual(explain({})["reply"],reply)
            out=prepare_chat(dict(topic="t",question="q",history=[dict(question="Q",reply=reply)]*4))
            text=out["history"][0]["reply"]
            self.assertTrue(text.startswith("开头") and text.endswith("结尾"))
            self.assertLessEqual(len(text),12000)
    def test_malformed(self):
        from tutor import explain
        from unittest.mock import patch
        for bad in [[],None,{},{"reply":3},{"reply":"  "}]:
            with patch("tutor.run_codex",return_value=bad),self.assertRaisesRegex(RuntimeError,"正文"):
                explain({})
