"""Verify the local WebGL fixture in throwaway Chrome profiles on Windows."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Event, Thread
from tempfile import TemporaryDirectory
from pathlib import Path
import html, os, re, subprocess, sys
from urllib.parse import urlsplit

chrome=Path(os.environ['ProgramFiles'])/'Google/Chrome/Application/chrome.exe'
assert chrome.is_file()
out=Path(__file__).resolve().parent/'out'
files={'/'+p.relative_to(out).as_posix():p.read_bytes()
       for p in out.rglob('*') if p.is_file() and not p.is_symlink()}
files['/index.html']+=b"""
<img hidden src="/wait">
<pre id="gpu"></pre>
<script>
const log=document.querySelector('#log');
new MutationObserver(()=>{
 if(log.textContent.includes('PASS 9 WebGL exports')||log.textContent.includes('FAIL')){
   fetch('/done')
 }
}).observe(log,{childList:true,subtree:true,characterData:true})
const original=HTMLCanvasElement.prototype.getContext;
HTMLCanvasElement.prototype.getContext=function(name,...args){
 const result=original.call(this,name,...args);
 if(result && name.startsWith('webgl') && this.closest('#map')){
  let ext=result.getExtension('WEBGL_debug_renderer_info');
  document.querySelector('#gpu').textContent=ext?result.getParameter(ext.UNMASKED_RENDERER_WEBGL):result.getParameter(result.RENDERER)
 }
 return result
}
</script>
"""
done=Event()
class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def do_GET(self):
        path=urlsplit(self.path).path
        if path=='/':path='/index.html'
        if path=='/wait':done.wait(25)
        if path=='/done': done.set()
        if path in ('/wait','/done'):
            self.send_response(204); self.end_headers(); return
        if path not in files: self.send_error(404); return
        mime={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html; charset=utf-8','.css':'text/css'}
        data=files[path]
        self.send_response(200)
        self.send_header('Content-Type',mime.get(Path(path).suffix,'application/octet-stream'))
        self.send_header('Content-Length',str(len(data)))
        self.end_headers()
        self.wfile.write(data)

with ThreadingHTTPServer(('127.0.0.1',0),Handler) as server:
    Thread(target=server.serve_forever,daemon=True).start()
    ok=True
    for dpr in [1,2]:
        done.clear()
        with TemporaryDirectory(prefix='osm-test-',ignore_cleanup_errors=True) as profile:
            run=subprocess.run([str(chrome),'--headless','--no-first-run','--no-default-browser-check','--disable-background-networking','--user-data-dir='+profile,'--force-device-scale-factor='+str(dpr),'--window-size=1000,950','--dump-dom','http://127.0.0.1:%d/'%server.server_port],stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=60)
            dom=run.stdout.decode('utf-8','replace')
            def field(name):
                result=re.search('<pre id="'+name+'">(.*?)</pre>',dom,flags=re.S)
                return html.unescape(result.group(1)).strip() if result else ''
            print('Renderer:',field('gpu'))
            log=field('log')
            print(log[:1250])
            if not log: print('Chrome exit',run.returncode,'DOM bytes',len(dom))
            ok &= run.returncode==0 and 'PASS 9 WebGL exports' in log and 'DPR '+str(dpr) in log and 'FAIL' not in log
    server.shutdown()
    sys.exit(0 if ok else 1)
