// Compara o relógio do AudioContext sem saída com o relógio do PC, com a janela à mostra, minimizada e coberta.
// CARGA=n abre n tarefas que ocupam o processador durante a medida. Janela só no segundo monitor.
const { app, BrowserWindow, screen } = require('electron');
const { Worker } = require('node:worker_threads');
app.setPath('userData', require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'relogio-')));
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion,WebRtcHideLocalIpsWithMdns');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
const espera = ms => new Promise(r => setTimeout(r, ms));
app.whenReady().then(async () => {
  const m = screen.getAllDisplays().find(d => d.id !== screen.getPrimaryDisplay().id); if (!m) app.exit(1);
  const b = { x: m.bounds.x + 100, y: m.bounds.y + 100, width: 500, height: 300 };
  const j = new BrowserWindow({ ...b, show: false, webPreferences: { backgroundThrottling: false } });
  await j.loadURL('data:text/html,<p>Teste de som');
  const js = c => j.webContents.executeJavaScript(c, true);
  await js(`(async()=>{window.c=new AudioContext({sampleRate:48000,latencyHint:'interactive',sinkId:{type:'none'}});const o=c.createOscillator(),d=c.createMediaStreamDestination();o.connect(d);o.start();window.d=d;await c.resume()})()`);
  const medir = nome => js(`(async()=>{const a=c.currentTime,t=performance.now();await new Promise(r=>setTimeout(r,10000));return ((c.currentTime-a)/((performance.now()-t)/1000)*100).toFixed(2)+'%'})()`).then(r => console.log(nome.padEnd(12), r));
  const carga = Array.from({ length: +(process.env.CARGA || 0) }, () => new Worker('while(1){}', { eval: true }));
  j.showInactive(); await espera(1500); await medir('à mostra');
  j.minimize(); await espera(1500); await medir('minimizada');
  j.showInactive(); const cobre = new BrowserWindow({ x: b.x - 50, y: b.y - 50, width: 700, height: 500, show: false }); cobre.showInactive(); cobre.moveTop(); await espera(1500); await medir('coberta');
  for (const w of carga) w.terminate();
  app.exit(0);
});
