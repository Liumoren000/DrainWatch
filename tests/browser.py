"""Exercise both pages with the USB sketch, mocked peripherals and an isolated local Worker.
No physical camera, board, production data, real secret or live deployment is used.
Run from the repository root after npm ci. Requires Python Playwright and Chromium.
"""
from pathlib import Path
import csv, io, json, os, secrets, shutil, signal, socket, subprocess, tempfile, time
from urllib.request import urlopen
from playwright.sync_api import sync_playwright

SERIAL = r"""
window.sent=[];
Object.defineProperty(navigator,'serial',{value:{requestPort:async()=>({
 open:async({baudRate})=>{if(baudRate!==115200)throw Error('baud')},
 close:async()=>{},
 readable:new ReadableStream({start(c){window.controller=c}}),
 writable:new WritableStream({write(b){sent.push(new TextDecoder().decode(b))}})
})}});
window.send=s=>controller.enqueue(new TextEncoder().encode(s+'\n'));
"""
def test(root, tmp, token):
    exe=tmp/'usb'
    subprocess.run(['g++','-std=c++17','-Itests/host','tests/usb.cpp','-o',exe],check=True)
    lines=subprocess.check_output([exe],text=True).splitlines()
    with sync_playwright() as p:
        chromium=os.environ.get('CHROMIUM') or shutil.which('chromium')
        b=p.chromium.launch(executable_path=chromium,args=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
        ctx=b.new_context(viewport={'width':1280,'height':1000})
        errors=[]
        def page():
            w=ctx.new_page()
            w.set_default_timeout(9000)
            w.on('pageerror',lambda e:errors.append(e))
            return w
        def width_check(w):
            for width in [320,375,768,1280]:
                w.set_viewport_size({'width':width,'height':900})
                w.wait_for_timeout(50)
                assert w.evaluate("document.documentElement.scrollWidth<=innerWidth"),width
        cloud=page();cloud.goto(root)
        cloud.wait_for_selector('#empty:visible')
        assert cloud.locator('#save').is_disabled()
        width_check(cloud)
        demo=page();demo.goto(root+'/?demo')
        for name,state in [('Dry','NORMAL'),('Rain','WATCH'),('Blocked','WATCH'),('Rain + blockage','WARNING'),('Critical','FLOOD_CRITICAL'),('Echo loss','SENSOR_FAULT'),('Recovery','NORMAL')]:
            demo.get_by_text(name,exact=True).click()
            assert demo.locator('#log tr:first-child td:last-child').inner_text()==state
        assert not json.load(urlopen(root+'/api/readings'))['rows']
        demo.close()
        print('Empty feed, 7 isolated scenarios and no synthetic cloud writes passed')
        t=page();t.add_init_script(SERIAL);t.goto(root+'/DrainWatch.html')
        t.locator('#refresh').click()
        t.wait_for_selector('#sync:enabled')
        t.evaluate("send('row1024')")
        t.wait_for_selector('#msg:text("Single raw value")')
        t.locator('#token').fill('x'*64)
        t.locator('#sync').click()
        t.evaluate('s=>send(s)',lines[0])
        t.wait_for_selector('#syncInfo:text("POST 401")')
        t.locator('#token').fill(token)
        t.locator('#sync').click()
        assert t.locator('#token').input_value()==''
        for i,line in enumerate(lines):
            # Advance the upload cooldown only in this local test.
            t.evaluate("lastUpload=-Infinity")
            t.evaluate('s=>send(s)',line)
            t.wait_for_selector(f'#syncInfo:text("#{i+1} verified")')
            if i==2:
                assert 'Inspect inlet' in t.locator('#state').inner_text()
            if i==5:
                t.locator('#silence').click()
                assert t.evaluate('sent.at(-1)')=='DW:MUTE\n'
                t.evaluate("send('DW:MUTED')")
            if i==6:
                assert 'MUTED' in t.locator('#alarm').inner_text()
                assert 'Critical' in t.locator('#state').inner_text()
            if i==8:
                assert t.locator('#gap').inner_text()=='—'
            if i==10:assert t.locator('#silence').is_enabled()
        with t.expect_download() as ev:t.locator('#proof').click()
        raw=ev.value.path().read_text()
        evidence=json.loads(raw)['records']
        assert token not in raw and len(evidence)==13
        data=json.load(urlopen(root+'/api/readings'))
        assert [{k:v for k,v in r.items() if k!='roundtrip_ms'} for r in evidence]==data['rows']
        assert (data['peak_cm'],data['early_samples'],data['faults'],data['muted_samples'],data['critical_samples'])==(35,1,3,3,3)
        cloud.locator('#refresh').click()
        cloud.wait_for_selector('#time:text("#13")')
        assert 'Early cues 1' in cloud.locator('#facts').inner_text()
        cloud.locator('#inspect').evaluate("x=>{x.value=2;x.dispatchEvent(new Event('input'))}")
        assert '#3 ' in cloud.locator('#sample').inner_text()
        cloud.locator('#latest').click()
        assert '#13 ' in cloud.locator('#sample').inner_text()
        for w,source in [(t,'usb'),(cloud,'api')]:
            width_check(w)
            with w.expect_download() as ev:w.locator('#save').click()
            rows=list(csv.DictReader(io.StringIO(ev.value.path().read_text())))
            assert len(rows)==(14 if source=='usb' else 13)  # unauthorised attempt stays local
            assert rows[-11]['early_cue']=='true' and rows[-5]['water_level_cm']==''
            assert rows[0]['source']==source and rows[-1]['seq']=='13'
        print('13 USB rows, 401 recovery, POST and GET equality, mute, null gap, CSV and 4 widths passed')
        t.locator('#studio summary').click()
        t.locator('#preview').click()
        t.wait_for_selector('#record:enabled')
        t.locator('#record').click()
        t.wait_for_selector('#end:enabled')
        t.wait_for_timeout(500)
        t.locator('#diagram').uncheck()
        t.wait_for_timeout(1100)
        with t.expect_download() as ev:t.locator('#end').click()
        video=ev.value.path()
        assert video.stat().st_size>1000
        if shutil.which('ffprobe'):
            tracks=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(video)]))['streams']
            assert {x['codec_type'] for x in tracks}=={'video','audio'}
            print('Local recording with virtual inputs:',[(x['codec_name'],x.get('width'),x.get('height')) for x in tracks])
        t.locator('#off').click()
        assert t.evaluate("document.getElementById('camera').srcObject===null")
        t.evaluate('rows.at(-1).ts-=13000;show()')
        assert 'stale' in t.locator('#mode').inner_text()
        t.locator('#refresh').click()
        t.wait_for_selector('#mode:text("disconnected")')
        assert t.evaluate("key===''")
        data['server_ms']=data['rows'][-1]['ts']+45001
        cloud.route('**/api/readings*',lambda r:r.fulfill(json=data))
        cloud.locator('#refresh').click();cloud.wait_for_selector('#mode:text("stale")')
        cloud.route('**/api/readings*',lambda r:r.fulfill(status=503))
        cloud.locator('#refresh').click();cloud.wait_for_selector('#mode:text("offline")')
        assert not errors,errors
        print('Recording, USB disconnect, stale and offline safeguards passed')
        b.close()

if __name__=='__main__':
    with tempfile.TemporaryDirectory() as d:
        tmp=Path(d)
        with socket.socket() as s:
            s.bind(('127.0.0.1',0));port=s.getsockname()[1]
        root='http://127.0.0.1:'+str(port)
        token=secrets.token_hex(32)
        with (tmp/'dev.log').open('w') as log:
            worker=subprocess.Popen(['node_modules/.bin/wrangler','dev','--local','--ip','127.0.0.1',
                '--port',str(port),'--inspector-port','0','--persist-to',str(tmp/'data'),'--var','WRITE_TOKEN:'+token],
                stdout=log,stderr=subprocess.STDOUT,start_new_session=True)
            try:
                for _ in range(100):
                    if worker.poll() is not None:raise RuntimeError('Wrangler exited during startup')
                    try:
                        with urlopen(root+'/api/readings',timeout=2) as r:assert not json.load(r)['rows']
                        break
                    except OSError:time.sleep(.2)
                else:raise RuntimeError('Local Worker timed out')
                test(root,tmp,token)
            finally:
                if worker.poll() is None:
                    os.killpg(worker.pid,signal.SIGTERM)
                    worker.wait(timeout=10)
