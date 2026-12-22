// Compartilha a tela inteira para 3 pessoas com o PC livre e depois com um jogo falso pesado e o processador ocupado.
// A tela só vai de uma janela para outra neste PC e nada é gravado.
const { rodar, entrar, assistir, js, ate, espera } = require('./comum');
const { spawn, execFile } = require('node:child_process');
const { Worker } = require('node:worker_threads'), os = require('node:os'), path = require('node:path');
const PESSOAS = +process.env.PESSOAS || 3;
const placa = () => new Promise(r => execFile('nvidia-smi', ['--query-gpu=utilization.gpu,utilization.encoder,temperature.gpu', '--format=csv,noheader,nounits'], (e, s) => r(e ? [] : s.trim().split(', ').map(Number))));
const ler = lado => `(async()=>{let s;const cs=${lado ? '[rede.recebendo]' : '[...rede.enviando.values()]'};return Promise.all(cs.map(async c=>{(await c.pc.getStats()).forEach(r=>{if(r.type==='${lado ? 'inbound' : 'outbound'}-rtp'&&r.kind==='video')s=r});return{t:s.timestamp,q:s.framesEncoded??s.framesDecoded,b:s.bytesSent??0,f:s.freezeCount,d:s.totalFreezesDuration,l:s.qualityLimitationReason,w:s.frameHeight,e:s.totalEncodeTime,qp:s.qpSum}}))})()`;
const ETAPAS = (process.env.ETAPAS || 'leve,pesado,tudo').split(',');
let jogo, fps = [], operarios = [];
const media = v => v.length ? Math.round(v.reduce((a, b) => a + b) / v.length) : 0;
async function etapa(nome, ana, todos, s = 8) {
  const a = await js(ana, ler(0)), va = await Promise.all(todos.map(j => js(j, ler(1)))); fps = [];
  etapa.capturados = await js(ana, `rede.midia.getVideoTracks()[0].stats?.deliveredFrames`);
  const usos = [], pior = todos.map(() => 999); let ant = va;
  for (let i = 0; i < s; i++) { await espera(1000); usos.push(await placa()); const v = await Promise.all(todos.map(j => js(j, ler(1)))); v.forEach(([y], k) => pior[k] = Math.min(pior[k], (y.q - ant[k][0].q) / ((y.t - ant[k][0].t) / 1000))); ant = v; }
  const b = await js(ana, ler(0));
  const captura = await js(ana, `rede.midia.getVideoTracks()[0].stats?.deliveredFrames`) - (etapa.capturados ?? 0);
  console.log(`\n${nome} | captura ${Math.round(captura / s)} fps | placa ${media(usos.map(u => u[0]))}% codificador ${media(usos.map(u => u[1]))}% ${Math.max(...usos.map(u => u[2]))}°C | jogo ${media(fps)} fps`);
  b.forEach((y, i) => { const x = a[i], seg = (y.t - x.t) / 1000, q = y.q - x.q, z = ant[i][0], z0 = va[i][0];
    console.log(`  pessoa ${i + 1}: ${y.w}p envia ${Math.round(q / seg)} fps ${((y.b - x.b) * 8 / seg / 1e6).toFixed(1)} Mbps qp${Math.round((y.qp - x.qp) / q)} ${((y.e - x.e) * 1000 / q).toFixed(0)}ms | recebe ${Math.round((z.q - z0.q) / ((z.t - z0.t) / 1000))} fps, pior segundo ${Math.round(pior[i])}, travadas ${z.f - z0.f} (${(z.d - z0.d).toFixed(1)}s)`); });
}
rodar(async p => {
  const ana = await entrar('Ana', p), todos = [];
  await js(ana, `(async()=>{const f=(await ponte.fontes()).find(x=>x.tela);await ponte.escolher(f.id);await rede.compartilhar(true)})()`);
  const abrir = carga => new Promise(ok => { jogo = spawn(process.execPath, [path.join(__dirname, 'jogo.js')], { env: { ...process.env, CARGA: carga } }); jogo.stdout.on('data', d => { for (const m of String(d).matchAll(/JOGO (\d+)/g)) fps.push(+m[1]); ok(); }); jogo.stderr.on('data', d => /rror/.test(d) && console.log('[jogo]', String(d).slice(0, 300))); });
  try {
    await abrir(process.env.LEVE || 12);
    for (let i = 0; i < PESSOAS; i++) { const j = await entrar('P' + i); await js(j, `$('volume').value=0;$('volume').oninput()`); await assistir(j, 'Ana'); todos.push(j); }
    if (process.env.PRIO) { const { app } = require('electron'); const pids = app.getAppMetrics().filter(m => m.type === 'GPU' || m.type === 'Browser' || m.pid === ana.webContents.getOSProcessId()).map(m => m.pid);
      console.log('prioridade', require('node:child_process').execFileSync(path.join(__dirname, '../som/som.exe'), ['prioridade', ...pids]).toString().trim().replace(/\r?\n/g, ' | ')); }
    await espera(3000);
    if (ETAPAS.includes('leve')) await etapa('jogo leve', ana, todos);
    if (ETAPAS.includes('pesado') || ETAPAS.includes('tudo')) { jogo.kill(); await abrir(process.env.PESADO || 160); await espera(3000); }
    if (ETAPAS.includes('pesado')) await etapa('jogo pesado', ana, todos);
    if (!ETAPAS.includes('tudo')) return;
    for (let i = 0; i < Math.round(os.cpus().length * 0.75); i++) operarios.push(new Worker('for(;;)Math.sqrt(Math.random())', { eval: true }));
    await espera(2000); await etapa(`jogo pesado + ${operarios.length} de ${os.cpus().length} núcleos lógicos ocupados`, ana, todos);
  } finally { jogo?.kill(); await Promise.all(operarios.map(o => o.terminate())); }
});
