// Jogo falso: outro processo, tela cheia, cálculo pesado na placa. CARGA = voltas do cálculo por ponto.
const { app, BrowserWindow, screen } = require('electron');
app.setPath('userData', require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'tela-jogo-')));
app.commandLine.appendSwitch('disable-frame-rate-limit'); app.commandLine.appendSwitch('disable-gpu-vsync');
app.whenReady().then(async () => {
  // Só no segundo monitor e sem tirar o foco. Sem segundo monitor, não abre.
  const m = screen.getAllDisplays().find(d => d.id !== screen.getPrimaryDisplay().id);
  if (!m) return app.exit(1);
  const j = new BrowserWindow({ ...m.bounds, show: false, frame: false, skipTaskbar: true, enableLargerThanScreen: true, title: 'JOGO', webPreferences: { backgroundThrottling: false } });
  await j.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(`<title>JOGO</title><style>body{margin:0;background:#000}canvas{width:100vw;height:100vh;display:block}</style><canvas id=c width=1920 height=1080></canvas><script>
  const g=c.getContext('webgl2',{powerPreference:'high-performance',antialias:false});const S=(t,s)=>{const x=g.createShader(t);g.shaderSource(x,s);g.compileShader(x);if(!g.getShaderParameter(x,g.COMPILE_STATUS))throw g.getShaderInfoLog(x);return x};
  const p=g.createProgram();g.attachShader(p,S(g.VERTEX_SHADER,'#version 300 es\\nvoid main(){vec2 v=vec2(gl_VertexID%2*4-1,gl_VertexID/2*4-1);gl_Position=vec4(v,0,1);}'));
  g.attachShader(p,S(g.FRAGMENT_SHADER,\`#version 300 es
  precision highp float;uniform float t;out vec4 o;
  float f(vec3 p){return dot(sin(p),cos(p.yzx));}
  void main(){vec2 u=(gl_FragCoord.xy-vec2(960,540))/540.;vec3 d=normalize(vec3(u,1.2)),p=vec3(t*2.,t,t*3.);float k=0.;
  for(int i=0;i<${+process.env.CARGA || 60};i++){float s=f(p)+.5*f(p*2.1+t)+.25*f(p*4.3);p+=d*max(.02,abs(s)*.25);k+=.012*exp(-abs(s)*3.);}
  vec3 q=.5+.5*cos(p*.7+vec3(0,2,4)+t);o=vec4(q*(.35+k)+.12*fract(sin(dot(floor(p.xy*30.),vec2(12.98,78.2)))*43758.5),1);}\`));
  g.linkProgram(p);g.useProgram(p);const T=g.getUniformLocation(p,'t');window.n=0;
  const canal=new MessageChannel();canal.port1.onmessage=q;function q(){g.uniform1f(T,performance.now()/1000);g.drawArrays(g.TRIANGLES,0,3);n++;requestAnimationFrame(()=>canal.port2.postMessage(0))}q()</script>`));
  j.showInactive();
  let antes = 0; setInterval(async () => { const n = await j.webContents.executeJavaScript('n'); console.log('JOGO ' + (n - antes)); antes = n; }, 1000);
  setTimeout(() => app.exit(), 110000);
});
