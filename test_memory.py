import unittest,tempfile
from pathlib import Path
from unittest.mock import patch
from learning_graph import execute,palace
from memory import uid,Library

class GraphTest(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        p=patch('memory.DATA',Path(self.temp.name))
        p.start()
        self.addCleanup(p.stop)
        self.user,self.tid=uid(),uid()
        self.lib=Library(self.user)
        self.prompts=[]
    def ask(self,question='LangGraph 怎么恢复会话',enabled=True,history=None):
        def fixture(payload):
            self.prompts.append(payload)
            return {'reply':'示例','category':'个人档案','suggestion':'希望用前端实例解释'}
        self.events=[]
        return execute(self.user,dict(thread=self.tid,question=question,topic='测试',enabled=enabled,
            history=history or []),self.events.append,fixture)
    def test_checkpoint(self):
        self.ask(history=[dict(question='迁移',reply='旧回答')])
        self.assertEqual(self.prompts[-1]['history'][0]['question'],'迁移')
        for i in range(6):self.ask('问题'+str(i))
        self.assertEqual([t['question'] for t in self.prompts[-1]['history']],['问题1','问题2','问题3','问题4'])
        self.tid=uid()
        self.ask()
        self.assertEqual(self.prompts[-1]['history'],[])
        self.assertEqual(len(self.lib.threads()),2)
        self.assertEqual(len(self.lib.cards()),1)
        self.assertFalse(self.prompts[-1]['memories'])
    def test_consent_and_isolation(self):
        result=self.ask()
        key=result['candidate']
        self.assertTrue(key)
        self.assertFalse(self.lib.recall("前端"))
        palace(self.user,dict(op="save",id=key,body='讲解时请用 React 举例',room='个人档案'))
        self.tid=uid()
        self.ask()
        self.assertIn('React',self.prompts[-1]['memories'][0]['body'])
        self.assertFalse(Library(uid()).cards())
        self.ask(enabled=False)
        self.assertFalse(self.prompts[-1]['memories'])
        self.assertFalse(any(x['node'] in ('retrieve','extract') for x in self.events))
        palace(self.user,dict(op='delete',id=key))
        self.assertFalse(self.lib.recall('React'))
        palace(self.user,dict(op='forget',thread=self.tid))
        self.assertFalse(self.lib.history(self.tid))
        self.ask()
        self.assertFalse(self.prompts[-1]['history'])
    def test_similarity(self):
        self.lib.put('知识库','视频制作时需要保持角色形象一致','手动')
        key=self.lib.put('知识库','LangGraph 使用检查点记录任务，便于中断后继续执行','手动')
        self.assertEqual(self.lib.recall('LangGraph 怎么恢复上次工作流的状态？')[0]['id'],key)
    def test_failed_turn(self):
        self.ask("先前问题")
        def fail(_): raise RuntimeError('失败')
        with self.assertRaises(RuntimeError):
            execute(self.user,dict(thread=self.tid,topic='错误',question='失败请求'),lambda x:None,fail)
        self.assertEqual(self.lib.logs()[0]['trace'][-1]['status'],'failed')
        self.ask("重试")
        self.assertEqual([p['question'] for p in self.prompts[-1]['history']],['先前问题'])
