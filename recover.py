"""Restore a trusted personal snapshot into a fresh isolated user directory."""
import io,json,os,getpass,secrets,hashlib,sqlite3,zipfile,sys
from pathlib import Path
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.exceptions import InvalidTag

def unpack(blob,key,root):
    from contextlib import closing
    clear=AESGCM(bytes.fromhex(key.strip())).decrypt(blob[:12],blob[12:],b'agentlab-v1')
    data=root/'.data'
    data.mkdir(mode=0o700,exist_ok=True)
    owner=secrets.token_hex(16)
    folder=data/hashlib.sha256(owner.encode()).hexdigest()
    folder.mkdir(mode=0o700)
    with zipfile.ZipFile(io.BytesIO(clear)) as z:
        storage=json.loads(z.read('browser.json'))
        state=json.loads(storage['agent-lab-sh-21-v1'])
        assert isinstance(state['q'],dict)
        for name in ('library.sqlite','sessions.sqlite'):
            f=folder/name
            f.write_bytes(z.read(name))
            with closing(sqlite3.connect(f)) as db:
                if db.execute('pragma integrity_check').fetchone()[0]!='ok':raise ValueError('数据库校验失败')
    storage['al-owner-v1']=owner
    stage=data/'incoming.tmp'
    stage.write_text(json.dumps(storage,ensure_ascii=False))
    stage.replace(data/'incoming.json')
    print('快照已验证。打开应用，点击「恢复迁移数据」，原有数据库保留。')
if __name__=='__main__':
    os.umask(0o077)
    blob=Path(sys.argv[1]).read_bytes()
    try:unpack(blob,os.environ.get('AGENTLAB_RECOVERY_KEY') or getpass.getpass('恢复密钥：'),Path(__file__).resolve().parent)
    except (ValueError,InvalidTag):raise SystemExit('密钥不匹配或备份受损，未导入。')
