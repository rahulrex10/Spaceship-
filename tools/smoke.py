"""Drive the built game by touch on an isolated Chromium profile."""
import json
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(root/'build/web')))
Thread(target=server.serve_forever,daemon=True).start()
out=root/'build/screens'
out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--enable-unsafe-swiftshader'])
    page=browser.new_page(viewport={'width':960,'height':480},has_touch=True)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
    page.add_init_script('''let renderer;
      Object.defineProperty(window,"renderFlight",{
        set(fn){renderer=(s)=>{window.state=JSON.parse(s);fn(s)}},
        get(){return renderer;}
      });''')
    page.goto(f'http://127.0.0.1:{server.server_port}/')
    def until(js):
        page.wait_for_function("window.state && ("+js+")", polling=250,timeout=60000)
        print('ok',js,flush=True)
    def snap(name):
        page.wait_for_timeout(400)
        page.screenshot(path=str(out/(name+'.png')))
    tap=page.touchscreen.tap
    until("state.view==='home'")
    snap('home')
    tap(154,371)
    until("state.view==='brief'")
    tap(805,351)
    until('state.actor===1')
    snap('jora')
    tap(810,343)
    until('state.actor===-1')
    tap(808,411)
    until("state.view==='play'")
    snap('dock')
    for x,y,key,n in [(297,137,'step',1),(574,104,'step',2),(805,232,'cleared',1)]:
        tap(x,y)
        until(f"JSON.parse(JSON.parse(localStorage.getItem('flutter.pilot')))?.{key}==={n}")
    until("state.view==='result'")
    page.reload()
    until("state.view==='home' && state.mission===1")
    tap(266,431)
    until("state.view==='hangar'")
    tap(807,46)
    until("state.view==='play' && state.f.x>300")
    initial=page.evaluate('state.f.y')
    until(f'state.f.y<{initial}-10')
    snap('practice')
    tap(895,378)
    until('state.f.boost>0')
    tap(912,29)
    until("state.view==='pause'")
    pos=page.evaluate('[state.f.x,state.f.y]')
    page.wait_for_timeout(400)
    assert page.evaluate('[state.f.x,state.f.y]')==pos
    assert not errors, errors
    print("Flight, persistence, interface and WebGL passed")
    browser.close()
server.shutdown()
