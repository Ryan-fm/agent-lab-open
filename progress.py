"""Single-learner progress on a private instance. Never store arbitrary text."""
import json, math, re, sqlite3, time
from contextlib import closing
from pathlib import Path

DB=Path(__file__).resolve().parent/".data"/"progress.sqlite"
FIELDS=("c","q","wrong","master","enrolled","box")

def valid_num(v):
    return type(v) in (int,float) and math.isfinite(v) and 0<=v<=9e15

def clean(data):
    if not isinstance(data,dict) or set(data)-set(FIELDS)-{"d","notes","jobs"}:
        raise ValueError("Unknown fields")
    if data.get("notes") or data.get("jobs"): raise ValueError("Private fields")
    result={}
    if "d" in data:
        if type(data['d'])!=int or not 0<=data['d']<24: raise ValueError("Chapter")
        result["d"]=data["d"]
    for k in FIELDS:
        if k not in data: continue
        if not isinstance(data[k],dict): raise ValueError("Expected progress object")
        result[k]={}
        for i,val in data[k].items():
            pat=r'(?:[0-9]|1[0-9]|2[0-3])'
            if k=='box':pat=r'(?:[0-9]|[1-6][0-9]|7[01])'
            if k=='c':pat+='-[012]'
            if k=='master':pat+='-[0123]'
            if not re.fullmatch(pat,i):raise ValueError("Invalid index")
            if k=='box':
                if not isinstance(val,dict) or not {'due','gap'}<=val.keys() or set(val)-{'due','gap','last','times','grade','weak'}: raise ValueError("Review state")
                if any(not (type(v)==bool if f=='weak' else valid_num(v)) for f,v in val.items()): raise ValueError('Invalid value')
            elif type(val) not in (int,bool) or val not in (0,1):
                raise ValueError("Invalid progress")
            result[k][i]=val
    return result

def sync(payload=None,path=DB):
    path.parent.mkdir(exist_ok=True,parents=True,mode=0o700)
    with closing(sqlite3.connect(path,timeout=5)) as db,db:
        db.execute('CREATE TABLE IF NOT EXISTS progress(rev INTEGER PRIMARY KEY,ts INTEGER,data TEXT)')
        db.execute('BEGIN IMMEDIATE' if payload else 'BEGIN')
        row=db.execute('SELECT rev,ts,data FROM progress ORDER BY rev DESC LIMIT 1').fetchone()
        rev,ts,raw=row or (0,0,'{}')
        state=json.loads(raw)
        conflicts=0
        if payload:
            before=clean(payload.get('before',{}))
            patch=clean(payload.get('patch',{}))
            if 'd' in patch:state['d']=patch['d']
            for field in FIELDS:
                for i,new in patch.get(field,{}).items():
                    dest=state.setdefault(field,{})
                    old=dest.get(i)
                    if old==new:continue
                    if old is not None and old!=before.get(field,{}).get(i):
                        if not (field=='box' and new.get('last',0)>old.get('last',0)):
                            conflicts+=1
                            continue
                    dest[i]=new
            updated=json.dumps(state,sort_keys=True,separators=(',',':'))
            if raw!=updated:
                rev+=1
                ts=int(time.time()*1000)
                db.execute('INSERT INTO progress VALUES(?,?,?)',(rev,ts,updated))
                db.execute('DELETE FROM progress WHERE rev<=?',(rev-100,))
        return dict(rev=rev,ts=ts,state=state,conflicts=conflicts)

if __name__=='__main__':
    import argparse
    cli=argparse.ArgumentParser()
    cli.add_argument('file',type=Path,help='share-only progress JSON')
    cli.add_argument('--export',action='store_true')
    args=cli.parse_args()
    if args.export:
        data=sync()['state']
        with args.file.open('x',encoding='utf-8') as out:
            json.dump({'d':0,**{k:{} for k in FIELDS},**data,'notes':{},'jobs':[]},out,indent=2)
    else:
        if sync()['rev']:raise SystemExit('已有进度，请在网页导入，避免直接覆盖。')
        print('进度版本',sync({'patch':clean(json.loads(args.file.read_text()))})['rev'])
