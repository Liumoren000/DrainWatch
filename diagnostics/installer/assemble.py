"""Assemble a self-contained installer using an esbuild bundle and local NodeMCU image."""
from pathlib import Path
import html,base64,hashlib,sys
root=Path(__file__).resolve().parents[2]
work=Path(sys.argv[1])
data=Path(sys.argv[2]).read_bytes()
assert data[:4]==bytes.fromhex("e9020240")
licenses=[]
for name in ('esptool-js/LICENSE','atob-lite/LICENSE.md','pako/LICENSE','esp-flasher-stub/LICENSE-MIT','esp-flasher-stub/LICENSE-APACHE'):
 licenses.append(name+'\n'+(work/'node_modules'/name).read_text())
source=(root/'public/usb.html').read_text()
source=source.replace('NodeMCU 实机测试','NodeMCU 烧录与实机测试')
source=source[:source.index('<div id="install"')]+source[source.index('<div class="panel row"><button id="mute"'):]
panel="""<section class="panel">
<h2>全参数 USB v3.1 · 手动关闭警报 · ESP8266 / 4 MB</h2>
<p class="hint">写入后每秒上报测距、水位、雨板、红外、报警状态。仅 USB 测试，未包含 Wi-Fi 云端上报。<b>烧录会覆盖原程序，请先保存原代码。</b> 确认 HC-SR04 的 ECHO 已经分压后再接 D6。</p>
<p class="hint">请关闭 Arduino 串口监视器及其他已连接的网页。点下方按钮并选择 NodeMCU 对应的 CH340 或 CP210x 端口。成功后本页会自动读取数据。</p>
<div class="row" style="margin-top:14px"><button id="flash" style="background:#07695d;color:white;font-weight:bold">烧录 v3.1 固件</button><progress id="progress" max="100" value="0"></progress><span id="result" role="status" style="overflow-wrap:anywhere">尚未写入</span></div>
<details style="margin-top:12px"><summary>烧录日志与默认参数</summary><p>安装高度 50 cm，干湿 ADC 端点 1023 / 300，D1 低电平表示堵塞，D2 默认 2 kHz 脉冲，已经保存的模式会保留。安装高度和湿度仅为示例标定，实际水深请按真实安装高度核对。修改参数需编辑 DrainWatchUSB.ino 并重新上传。</p><pre id="details" style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:145px;overflow:auto"></pre></details>
</section>"""
source=source.replace('</h1>','</h1>'+panel,1).replace('这个页面不会烧录程序或向板子发送控制指令。','只有点击烧录按钮并确认后才会写入。').replace('或打开全参数烧录页','或使用上方烧录按钮')
source=source.replace('</main>', '<details><summary>第三方软件许可</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere">'+html.escape('\n'.join(licenses))+'</pre></details></main>')
bundle=(work/'bundle.js').read_text()
assert '</script' not in bundle.lower()
source=source.replace('</html>','<script type="application/octet-stream" id="image" data-digest="'+hashlib.sha256(data).hexdigest()+'">'+base64.b64encode(data).decode()+'</script><script>'+bundle+'</script></html>')
(root/'public/Flash.html').write_text(source)
