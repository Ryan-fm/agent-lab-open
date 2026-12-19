import tempfile, unittest
from pathlib import Path
from progress import sync

class ProgressTest(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path=Path(tmp.name)/'test.sqlite'
    def write(self,patch,before=None):
        return sync(dict(patch=patch,before=before or {}),self.path)
    def test_private(self):
        for data in [{'notes':{'1':'SECRET'}},{'tutoring':{}},{'jobs':['x']},{'master':{'1-0':'other'}},{'box':{'0':{'due':0,'gap':1,'text':'secret'}}}]:
            with self.assertRaises(ValueError):self.write(data)
        self.assertEqual(sync(path=self.path)['rev'],0)
    def test_concurrent(self):
        self.write({'q':{'1':True},'d':4})
        self.write({'q':{'2':False}})
        self.assertEqual(self.write({'q':{'1':False}})['conflicts'],1)
        result=sync(path=self.path)
        self.assertEqual(result['state'],{'q':{'1':True,'2':False},'d':4})
        self.assertEqual(result['rev'],2)
        self.assertEqual(self.write({'q':{'1':False}},{'q':{'1':True}})['rev'],3)
    def test_newest_grade(self):
        for x in [20,40,30]:
            self.write({'box':{'1':{'due':500,'last':x,'gap':1}}})
        self.assertEqual(sync(path=self.path)['state']['box']['1']['last'],40)
