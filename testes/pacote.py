# Abre o Ravok montado de verdade numa area de trabalho separada do Windows, sem mostrar nada na tela.
# Duas copias entram na mesma sala pela internet. Tambem confere se as travas do Electron valem.
import ctypes as C, ctypes.wintypes as W, json, os, shutil, subprocess, sys, time, urllib.request
EXE = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else 'instalador/conferencia/Ravok.exe')
u, k = C.WinDLL('user32', use_last_error=True), C.WinDLL('kernel32', use_last_error=True)
class SI(C.Structure):
    _fields_ = [('cb', W.DWORD), ('r', W.LPWSTR), ('desk', W.LPWSTR), ('title', W.LPWSTR)] + [(n, W.DWORD) for n in 'x y xs ys xc yc fill flags'.split()] + [('show', W.WORD), ('cb2', W.WORD), ('r2', C.c_void_p), ('i', W.HANDLE), ('o', W.HANDLE), ('e', W.HANDLE)]
class PI(C.Structure): _fields_ = [('p', W.HANDLE), ('t', W.HANDLE), ('pid', W.DWORD), ('tid', W.DWORD)]
u.CreateDesktopW.restype = W.HANDLE
u.CreateDesktopW.argtypes = [W.LPCWSTR, C.c_void_p, C.c_void_p, W.DWORD, W.DWORD, C.c_void_p]
NOME = 'ravok-teste-%d' % os.getpid()
desk = u.CreateDesktopW(NOME, None, None, 0, 0x10000000, None)
assert desk, C.get_last_error()
def abrir(args, exe=EXE):
    s, p = SI(), PI(); s.cb = C.sizeof(s); s.desk = NOME
    linha = C.create_unicode_buffer(subprocess.list2cmdline([exe] + args))
    assert k.CreateProcessW(None, linha, None, None, False, 0, None, None, C.byref(s), C.byref(p)), C.get_last_error()
    return p
def matar(p): subprocess.run(['taskkill', '/PID', str(p.pid), '/T', '/F'], capture_output=True)
NODE = r'''
const [,porta,expr]=process.argv;(async()=>{const l=await(await fetch(`http://127.0.0.1:${porta}/json`)).json();const w=new WebSocket(l.find(x=>x.type==='page').webSocketDebuggerUrl);
await new Promise((r,x)=>{w.onopen=r;w.onerror=x});w.send(JSON.stringify({id:1,method:'Runtime.evaluate',params:{expression:expr,awaitPromise:true,returnByValue:true,userGesture:true}}));
w.onmessage=e=>{const m=JSON.parse(e.data);if(m.id===1){console.log(JSON.stringify(m.result.result.value??m.result));w.close()}}})().catch(e=>{console.error(e.message);process.exit(1)})'''
def js(porta, expr):
    r = subprocess.run(['node', '-e', NODE, str(porta), expr], capture_output=True, text=True, encoding='utf-8', timeout=20)
    return json.loads(r.stdout) if r.stdout.strip() else None
def ate(porta, expr, nome, limite=40):
    fim = time.time() + limite
    while time.time() < fim:
        if js(porta, '(async()=>!!(await (%s)))()' % expr) is True: return print('ok ', nome)
        time.sleep(.5)
    raise SystemExit('FALHOU: %s. Tela: %s' % (nome, js(porta, 'document.body.innerText')))
perfis = ['pacote-a', 'pacote-b']; dados = [os.path.join(os.environ['APPDATA'], 'ravok-' + p) for p in perfis]
assert not any(map(os.path.exists, dados)), 'perfil de teste ja existe'
abertos = []
try:
    for i, p in enumerate(perfis): abertos.append(abrir(['--perfil=' + p, '--remote-debugging-port=%d' % (9341 + i)]))
    for i in (0, 1): ate(9341 + i, "document.readyState==='complete' && typeof sortearCodigo==='function'", 'copia %d abriu' % (i + 1), 25)
    ate(9341, "rede || (async()=>{const r=new Rede();const t=await r.prepararSom();return t.readyState==='live'})()", 'trilha de som monta dentro do pacote', 10)
    cod = js(9341, 'sortearCodigo()')
    for i, n in enumerate(('Ana', 'Bia')): js(9341 + i, "$('nome').value='%s';$('codigo').value='%s';$('form-entrada').requestSubmit();1" % (n, cod))
    ate(9341, "$('pessoas').innerText.includes('Bia')", 'Ana ve Bia'); ate(9342, "$('pessoas').innerText.includes('Ana')", 'Bia ve Ana')
    js(9341, "(async()=>{const f=(await ponte.fontes()).find(x=>x.tela);if(!f)return 0;await ponte.escolher(f.id);await rede.compartilhar(true);return 1})()")
    if js(9341, '!!rede.midia'):
        ate(9342, "document.querySelector('#pessoas button')", 'Bia ve que Ana esta ao vivo')
        js(9342, "$('volume').value=0;$('volume').oninput();document.querySelector('#pessoas button').click();1")
        ate(9342, "$('video').videoWidth>0 && $('video').currentTime>2", 'video chega')
        ate(9341, '!!rede.trilhaSom', 'som ligado'); print('    ', js(9342, "$('medidas').textContent"))
    else: print('??  captura nao testada: nesta area separada nao houve tela para escolher')
finally:
    for p in abertos: matar(p)
    time.sleep(1.5)
    for d in dados: shutil.rmtree(d, ignore_errors=True)
# Travas: o programa nao pode rodar codigo de fora nem aceitar um pacote alterado.
marca = os.path.join(os.environ['TEMP'], 'ravok-marca.txt')
if os.path.exists(marca): os.remove(marca)
os.environ['ELECTRON_RUN_AS_NODE'] = '1'
p = abrir(['-e', "require('fs').writeFileSync(%s,'x')" % json.dumps(marca).replace('"', "'"), '--perfil=pacote-a']); time.sleep(4); matar(p); del os.environ['ELECTRON_RUN_AS_NODE']
print('ok  nao roda codigo de fora' if not os.path.exists(marca) else 'FALHOU: rodou codigo de fora')
asar = os.path.join(os.path.dirname(EXE), 'resources', 'app.asar'); original = open(asar, 'rb').read()
try:
    a, b = b'"version": "0.1.2"', b'"version": "0.1.3"'
    if a not in original: a, b = b'require(\'electron\')', b'require("electron")'
    assert a in original
    open(asar, 'wb').write(original.replace(a, b, 1))
    p = abrir(['--perfil=pacote-a', '--remote-debugging-port=9343']); time.sleep(6)
    print('ok  pacote alterado nao abre' if js(9343, '1') is None else 'FALHOU: abriu com pacote alterado'); matar(p)
finally: open(asar, 'wb').write(original)
time.sleep(1); shutil.rmtree(dados[0], ignore_errors=True)
