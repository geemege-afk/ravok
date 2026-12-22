// Mede o envio de 1080p60 para 1, 3 e 5 pessoas, tudo neste PC (os espectadores também pesam na placa).
const { app } = require('electron');
const { execFile } = require('node:child_process');
const { rodar, entrar, compartilhar, assistir, fonte, js, espera } = require('./comum');
const ler = `(async()=>{const o=[];for(const c of rede.enviando.values()){let s;(await c.pc.getStats()).forEach(r=>{if(r.type==='outbound-rtp'&&r.kind==='video')s=r});if(s)o.push({q:s.framesEncoded,b:s.bytesSent,t:s.timestamp,e:s.totalEncodeTime,l:s.qualityLimitationReason,w:s.frameWidth+'x'+s.frameHeight,i:s.encoderImplementation,p:s.powerEfficientEncoder})}return o})()`;
const lerFora = `(async()=>{let s;(await rede.recebendo.pc.getStats()).forEach(r=>{if(r.type==='inbound-rtp'&&r.kind==='video')s=r});return {q:s.framesDecoded,t:s.timestamp,f:s.freezeCount}})()`;
const placa = () => new Promise(r => execFile('nvidia-smi', ['--query-gpu=utilization.encoder,utilization.decoder,utilization.gpu', '--format=csv,noheader'], (e, s) => r(e ? 'sem nvidia-smi' : s.trim())));
const f1 = n => n.toFixed(1);
rodar(async primeira => {
  await fonte('FONTE-A', 1920, 1080);
  const ana = await entrar('Ana', primeira), todos = [];
  await compartilhar(ana, 'FONTE-A');
  for (const total of [1, 3, 5]) {
    while (todos.length < total) { const j = await entrar('P' + (todos.length + 1)); await assistir(j, 'Ana'); todos.push(j); }
    await espera(6000);
    app.getAppMetrics();
    const a = await js(ana, ler), va = await Promise.all(todos.map(j => js(j, lerFora)));
    await espera(3000); const uso = await placa(); await espera(3000);
    const b = await js(ana, ler), vb = await Promise.all(todos.map(j => js(j, lerFora)));
    const cpu = app.getAppMetrics().find(m => m.pid === ana.webContents.getOSProcessId())?.cpu.percentCPUUsage;
    console.log(`\n${total} assistindo | placa (codificar, decodificar, geral): ${uso} | CPU do processo que envia: ${cpu?.toFixed(1)}%`);
    b.forEach((y, i) => { const x = a[i], s = (y.t - x.t) / 1000, q = y.q - x.q;
      console.log(`  envio ${i + 1}: ${y.w} ${f1(q / s)} fps ${f1((y.b - x.b) * 8 / s / 1e6)} Mbps ${f1((y.e - x.e) * 1000 / q)} ms/quadro limite=${y.l} ${y.i} placa=${y.p}`); });
    console.log('  chegada: ' + vb.map((y, i) => `${f1((y.q - va[i].q) / ((y.t - va[i].t) / 1000))} fps, ${y.f - va[i].f} travadas`).join(' | '));
  }
});
