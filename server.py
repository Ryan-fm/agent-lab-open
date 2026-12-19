"""Local-only Agent Lab HTTP service."""
import os
from urllib.parse import urlsplit
STUDY=os.getenv('AGENTLAB_STUDY')=='1'
if not STUDY:
    from learning_graph import execute, palace
    from memory import identifier
import traceback
from progress import sync
import json, secrets, threading, webbrowser, sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from tutor import ROOT, prepare, assess, prepare_chat, explain

PORT=int(os.getenv("AGENTLAB_PORT","41821"))
URL=os.getenv('AGENTLAB_ORIGIN') or f"http://127.0.0.1:{PORT}"
HOST='0.0.0.0' if URL.startswith("https://") else "127.0.0.1"
INCOMING=ROOT/'.data'/'incoming.json'
def host_allowed(req):
    return req.headers.get('Host') in (urlsplit(URL).netloc,f'127.0.0.1:{PORT}',f'localhost:{PORT}')
TOKEN=secrets.token_urlsafe(32)
busy=threading.Lock()
chat_busy=threading.Lock()

class Handler(BaseHTTPRequestHandler):
    def send(self,code,payload,mime="application/json"):
        body=payload if isinstance(payload,bytes) else json.dumps(payload,ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type",mime+"; charset=utf-8")
        self.send_header("Content-Length",str(len(body)))
        self.send_header("Cache-Control","no-store")
        self.send_header("X-Content-Type-Options","nosniff")
        self.send_header("Referrer-Policy","no-referrer")
        self.send_header("Content-Security-Policy","default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; frame-src https://player.bilibili.com; frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
        self.end_headers()
        try: self.wfile.write(body)
        except (BrokenPipeError,ConnectionResetError): pass

    def do_GET(self):
        if not host_allowed(self): return self.send(403,{})
        if self.path in ('/','/index.html'):
            html=(ROOT/'index.html').read_text().replace('AGENTLAB_SESSION_TOKEN',TOKEN)
            html=html.replace("SEED_PROGRESS",json.dumps(sync(),allow_nan=False).replace("<",r"\u003c"))
            if STUDY:
                html=html.replace('<main>', '<main><div class="thought">云端课程模式 · 可以学习、答题和复习。AI 和记忆数据库尚未启用。</div>').replace('<script src="/assistant.js"></script>', '')
            if INCOMING.is_file():
                html=html.replace('</html>','<script src="/migration.js"></script></html>')
            return self.send(200,html.encode(),'text/html')
        if self.path in ('/coach.js','/coach.css','/assistant.css','/assistant.js','/palace.js','/palace.css','/migration.js','/progress.js'):
            return self.send(200,(ROOT/self.path[1:]).read_bytes(),'text/javascript' if self.path.endswith('.js') else 'text/css')
        if self.path=='/health': return self.send(200,{'app':'agentlab-codex','workflow':'study' if STUDY else 'langgraph'})
        self.send(404,{})

    def stream_graph(self,user,raw):
        self.send_response(200)
        self.send_header("Content-Type","application/x-ndjson; charset=utf-8")
        self.send_header("Cache-Control","no-store")
        self.end_headers()
        def emit(event):
            try:
                self.wfile.write((json.dumps(event,ensure_ascii=False)+"\n").encode())
                self.wfile.flush()
            except OSError:
                pass  # Finish and persist even if the page has closed.
        try:
            emit({"result":execute(user,raw,emit)})
        except RuntimeError as exc:
            emit({"error":str(exc)})
        except Exception:
            traceback.print_exc()
            emit({"error":"工作流执行失败，请查看运行记录并重试。"})
    def do_POST(self):
        if self.path not in ('/grade','/ask','/run','/palace','/incoming','/imported','/progress') or not host_allowed(self) or self.headers.get('Origin')!=URL or self.headers.get('X-AgentLab')!=TOKEN:
            return self.send(403,{'error':'会话已更新，请刷新页面。'})
        try:
            self.connection.settimeout(8)
            size=int(self.headers.get("Content-Length","0"))
            if self.headers.get_content_type()!='application/json' or not 0<size<=(320000 if self.path in ("/ask","/run") else 128000): raise ValueError()
            chat=self.path=="/ask"
            parse=prepare_chat if chat else prepare
            raw=json.loads(self.rfile.read(size))
            if self.path=='/progress':
                return self.send(200,sync(raw))
            if self.path in ('/incoming','/imported'):
                if not INCOMING.is_file():return self.send(404,{})
                payload=json.loads(INCOMING.read_text())
                if self.path=='/incoming':return self.send(200,payload)
                if payload.get('al-owner-v1')!=raw.get('owner'):return self.send(403,{})
                INCOMING.unlink()
                return self.send(200,{'ok':True})
            if STUDY:return self.send(503,{'error':'当前为课程模式，请启用完整环境。'})
            if self.path in ('/run','/palace'):
                user=identifier(self.headers.get("X-Learner"))
                if self.path=='/palace':
                    write=raw.get('op') in ('save','delete','forget')
                    if write and not chat_busy.acquire(False):
                        return self.send(409,{'error':'问答执行中，完成后再修改记忆。'})
                    try:
                        return self.send(200,palace(user,raw))
                    except ValueError as exc:
                        return self.send(400,{'error':str(exc)})
                    except Exception:
                        traceback.print_exc()
                        return self.send(500,{'error':'本地记忆服务无法完成操作'})
                    finally:
                        if write:chat_busy.release()
                identifier(raw['thread'])
                prepare_chat(raw)
                if not chat_busy.acquire(False):
                    return self.send(429,{'error':'有问答正在进行，稍后可从历史会话打开。'})
                try:return self.stream_graph(user,raw)
                finally:chat_busy.release()
            data=parse(raw)
        except (AttributeError,KeyError,ValueError,TypeError,OSError):
            return self.send(400,{'error':'输入格式不正确或超出字数限制。'})
        lock=chat_busy if chat else busy
        if not lock.acquire(False):return self.send(429,{'error':'已有同类任务运行中，请稍候。'})
        try:
            self.send(200,explain(data) if chat else assess(data))
        except RuntimeError as error:
            self.send(502,{'error':str(error)})
        except OSError:
            self.send(503,{'error':'未能运行 Codex，请检查安装和本机权限。'})
        finally:
            lock.release()

if __name__=='__main__':
    with ThreadingHTTPServer((HOST,PORT),Handler) as server:
        print("Agent Lab  "+URL+"   按 Ctrl+C 停止",flush=True)
        if '--open' in sys.argv:webbrowser.open(URL)
        server.serve_forever()
