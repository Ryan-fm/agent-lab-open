"""Single-user launcher for an authenticated Codex Cloud preview."""
import argparse,os
from urllib.parse import urlsplit
from pathlib import Path

def main():
    root=Path(__file__).resolve().parent
    os.chdir(root)
    p=argparse.ArgumentParser()
    p.add_argument('--origin',default=os.getenv('AGENTLAB_ORIGIN',''))
    p.add_argument('--port',default=3000,type=int)
    p.add_argument('--study-only',action='store_true')
    p.add_argument('--setup',action='store_true')
    args=p.parse_args()
    if args.setup:
        import hashlib,urllib.request
        folder=root/'models'
        folder.mkdir(exist_ok=True)
        for name,url,digest in [
            ('bge.onnx','https://huggingface.co/Xenova/bge-small-zh-v1.5/resolve/main/onnx/model_quantized.onnx','15b717c382bcb518ba457b93ea6850ede7f4f1cd8937454aa06972366cd19bcc'),
            ('tokenizer.json','https://huggingface.co/Xenova/bge-small-zh-v1.5/resolve/main/tokenizer.json','48cea5d44424912a6fd1ea647bf4fe50b55ab8b1e5879c3275f80e339e8fae26'),
            ('fb374d419588a4632f3f557e76b4b70aebbca790','https://openaipublic.blob.core.windows.net/encodings/o200k_base.tiktoken','446a9538cb6c348e3516120d7c08b09f57c36495e2acfffe59a5bf8b0cfb1a2d')]:
            file=folder/name
            if file.exists() and hashlib.sha256(file.read_bytes()).hexdigest()==digest:continue
            tmp=file.with_suffix('.partial')
            urllib.request.urlretrieve(url,tmp)
            if hashlib.sha256(tmp.read_bytes()).hexdigest()!=digest:raise SystemExit('模型文件校验失败 '+name)
            tmp.replace(file)
        return
    if args.origin:
        u=urlsplit(args.origin)
        if u.scheme!='https' or not u.hostname or u.username or u.password or u.query or u.fragment or u.path not in ('','/'):
            p.error('请指定已启用访问控制的个人 HTTPS 预览根地址')
        os.environ['AGENTLAB_ORIGIN']=args.origin.rstrip('/')
    os.environ['AGENTLAB_PORT']=str(args.port)
    if args.study_only:os.environ['AGENTLAB_STUDY']='1'
    import server
    print('Agent Lab',server.URL,'study only' if server.STUDY else 'full',flush=True)
    with server.ThreadingHTTPServer((server.HOST,server.PORT),server.Handler) as service:
        service.serve_forever()
if __name__=='__main__':main()
