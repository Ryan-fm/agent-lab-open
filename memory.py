"""Private per-browser storage. Exact local vector search for a personal-sized library."""
import json, sqlite3, time, uuid, re, hashlib, threading
from pathlib import Path
from contextlib import closing
from functools import lru_cache
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer
import tiktoken
from tutor import clean

ROOT=Path(__file__).resolve().parent
import os
os.environ["TIKTOKEN_CACHE_DIR"]=str(ROOT/"models")
ROOMS=('个人档案','知识库','易错点','项目经验','面试训练')
DATA=ROOT/'.data'
def uid():
    return uuid.uuid4().hex

def identifier(s):
    if not isinstance(s,str) or not re.fullmatch('[a-f0-9]{32}',s):
        raise ValueError('标识无效')
    return s

def folder(user):
    path=DATA/hashlib.sha256(identifier(user).encode()).hexdigest()
    path.mkdir(parents=True,exist_ok=True,mode=0o700)
    return path

@lru_cache(maxsize=1)
def encoder():
    opts=ort.SessionOptions()
    opts.intra_op_num_threads=2
    opts.inter_op_num_threads=1
    model=ort.InferenceSession(str(ROOT/'models/bge.onnx'),opts,providers=['CPUExecutionProvider'])
    tok=Tokenizer.from_file(str(ROOT/'models/tokenizer.json'))
    tok.enable_truncation(max_length=510)
    return model,tok

def embed(text):
    net,tok=encoder()
    row=tok.encode(text)
    x={'input_ids':[row.ids],'attention_mask':[row.attention_mask],'token_type_ids':[row.type_ids]}
    out=net.run(None,{k.name:np.asarray(x[k.name],np.int64) for k in net.get_inputs()})[0]
    vec=np.array(out[0,0] if out.ndim==3 else out[0],dtype=np.float32)
    return vec/max(np.linalg.norm(vec),1e-9)

@lru_cache(maxsize=1)
def encoding():
    return tiktoken.get_encoding('o200k_base')

def count(text):
    return len(encoding().encode_ordinary(text))

def words(text):
    bits=re.findall(r'[a-z0-9_]+|[\u4e00-\u9fff]+',text.lower())
    return {s for b in bits for s in ([b] if b.isascii() else [b[i:i+2] for i in range(len(b)-1)]) if len(s)>1}

def now():
    return time.time_ns()//1000000

class Library:
    def __init__(self,user):
        self.home=folder(user)
        self.path=self.home/'library.sqlite'
        with closing(self.db()) as db:
            db.executescript("""
            CREATE TABLE IF NOT EXISTS cards(id TEXT PRIMARY KEY,room TEXT,body TEXT UNIQUE,
                source TEXT,active INTEGER,updated INTEGER,vector BLOB);
            CREATE TABLE IF NOT EXISTS logs(id TEXT PRIMARY KEY,thread TEXT,ts INTEGER,question TEXT,trace TEXT);
            CREATE TABLE IF NOT EXISTS turns(id TEXT PRIMARY KEY,thread TEXT,ts INTEGER,content TEXT);
            """)
    def db(self):
        db=sqlite3.connect(self.path,timeout=10,isolation_level=None)
        db.row_factory=sqlite3.Row
        db.execute('pragma secure_delete=ON')
        return db
    def put(self,room,body,source,active=True,key=None):
        if room not in ROOMS: raise ValueError("未知分区")
        text=clean(body,500)
        vec=embed(text).tobytes() if active else None
        with closing(self.db()) as db:
            if key:
                identifier(key)
                orig=db.execute("select source from cards where id=?",(key,)).fetchone()
                if not orig:raise ValueError('该记忆已删除')
                source=orig[0]
            ident=key or uid()
            values=(ident,room,text,source,int(active),now(),vec)
            try:
                db.execute('''INSERT INTO cards VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
                  room=excluded.room,body=excluded.body,active=excluded.active,updated=excluded.updated,vector=excluded.vector''',values)
            except sqlite3.IntegrityError:
                if key:raise ValueError('这条记忆已经存在')
                return None
            return ident
    def cards(self):
        with closing(self.db()) as db:
            return [dict(r) for r in db.execute('select id,room,body,source,active,updated from cards order by updated desc,rowid desc')]
    def recall(self,query,topic='',limit=4):
        with closing(self.db()) as db:
            rows=db.execute('select * from cards where active=1').fetchall()
        if not rows:return []
        vec=embed(query)
        tags=words(query+' '+topic)
        pool=[]
        for row in rows:
            sim=float(np.dot(vec,np.frombuffer(row['vector'],np.float32)))
            labels=words(row['body'])
            common=tags & labels
            overlap=len(common)/max(1,min(len(labels),len(tags)))
            profile=row['room']=='个人档案'
            same=bool(topic) and row['source'].startswith(topic)
            if not (profile or sim>=.65 or (common and sim>=.44) or same):continue
            score=sim+.23*overlap+.08*same+.12*profile
            pool.append(dict(id=row['id'],score=round(score,3),similarity=round(sim,3),
                             reason='个人偏好' if profile else '同课记录' if same else '词语重合与向量' if common else '向量相近',updated=row['updated']))
        return sorted(pool,key=lambda x:(x['score'],x['updated']),reverse=True)[:limit]
    def threads(self):
        with closing(self.db()) as db:
            rows=db.execute('select thread, content,ts from turns order by ts,rowid')
            data={}
            for r in rows:
                item=data.setdefault(r['thread'],dict(id=r['thread'],title=json.loads(r['content'])['question'][:45],n=0))
                item.update(n=item['n']+1,ts=r['ts'])
            return sorted(data.values(),key=lambda x:-x['ts'])
    def history(self,tid):
        with closing(self.db()) as db:
            rows=db.execute('select content from turns where thread=? order by ts desc,rowid desc limit 30',(identifier(tid),))
            return [json.loads(r[0]) for r in rows][::-1]
    def save_turn(self,tid,run,item):
        with closing(self.db()) as db:
            db.execute("insert or ignore into turns values(?,?,?,?)",(run,tid,now(),json.dumps(item,ensure_ascii=False)))
    def record(self,run,tid,q,trace):
        with closing(self.db()) as db:
            db.execute('insert or replace into logs values(?,?,?,?,?)',(run,tid,now(),q[:120],json.dumps(trace,ensure_ascii=False)))
            db.execute('delete from logs where id not in (select id from logs order by ts desc limit 50)')
    def logs(self):
        with closing(self.db()) as db:
            return [dict(id=r[0],thread=r[1],ts=r[2],question=r[3],trace=json.loads(r[4])) for r in db.execute('select * from logs order by ts desc')]
    def delete(self,key,chat=False):
        identifier(key)
        with closing(self.db()) as db:
            if chat:
                db.execute("delete from logs where thread=?",(key,))
                db.execute("delete from turns where thread=?",(key,))
            else:
                db.execute("delete from cards where id=?",(key,))
