"""Render the two dependency-free pages. Run from any directory with Python 3.10+."""
from pathlib import Path
import re, sys
root = Path(__file__).resolve().parents[1]
def read(path):
    return (root/path).read_text(encoding='utf-8')
for mode, name in [('cloud','index.html'), ('usb','DrainWatch.html')]:
    html = read('web/page.html')
    for scope in ('cloud','usb'):
        html = re.sub(r'<!-- '+scope+r' -->(.*?)<!-- /'+scope+r' -->',
                      lambda m: m[1] if scope==mode else '', html, flags=re.S)
    js = [f"const usb = {str(mode=='usb').lower()};",
          read('src/telemetry.js').replace('export ', ''), read('web/view.js'),read('web/'+mode+'.js')]
    if mode=='usb':
        js.append(read('web/record.js'))
    html = html.replace('/* styles */', read('web/style.css')).replace('/* app */','\n'.join(js))
    path = root/'public'/name
    if '--check' in sys.argv:
        if path.read_text(encoding='utf-8')!=html:
            sys.exit(f'{name} is stale. Run python tools/build_web.py')
    else:
        path.write_text(html, encoding='utf-8')
    print(f'{name}: {len(html.encode())} bytes')
