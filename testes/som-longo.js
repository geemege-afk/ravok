// Transmite som por vários minutos e conta falhas em cada etapa: som.exe, fila da página e quem assiste.
// MIN=10 minutos; CARGA=n ocupa n núcleos entre 1/3 e 2/3 do tempo; JOGO=peso abre o jogo falso no mesmo intervalo, no segundo monitor; PASSO=segundos entre leituras; SOM=caminho testa outro som.exe na etapa isolada. O tom é quase inaudível.
const { rodar, entrar, compartilhar, assistir, fonte, js, espera } = require('./comum');
const { spawn, execFileSync } = require('node:child_process');
const path = require('node:path');
const MIN = +(process.env.MIN || 10), HZ = 440, AMP = 0.002;
rodar(async p => {
  await fonte('FONTE-A', 640, 360);
  const ana = await entrar('Ana', p), bia = await entrar('Bia'), leo = process.env.JOGO && await entrar('Leo');
  if (process.env.JOGO) { const m = require('./comum').segundoMonitor().bounds; p.setBounds({ x: m.x + 200, y: m.y + 100, width: 1180, height: 760 }); p.showInactive(); await js(leo, `$('volume').value=0;$('volume').oninput()`); }
  await js(bia, `$('volume').value=0;$('volume').oninput()`);
  await js(ana, `{const N=AudioWorkletNode;AudioWorkletNode=class extends N{constructor(...a){super(...a);window.noSom=this}};0}`);
  const antes = pids();
  spawn('cmd', [`/c start "" /b ffplay -nodisp -autoexit -loglevel quiet -f lavfi "aevalsrc=${AMP}*sin(2*PI*${HZ}*t)|${AMP}*sin(2*PI*${HZ}*t):s=48000:d=${MIN * 60 + 40}"`], { stdio: 'ignore', windowsVerbatimArguments: true });
  await espera(2500);
  const pid = pids().find(x => !antes.includes(x));
  // Etapa 1: saída direta do som.exe. Num tom puro, cada amostra é previsível pelas duas anteriores.
  const s = spawn(process.env.SOM || path.join(__dirname, '..', 'som', 'som.exe'), ['processo', pid, process.pid], { windowsHide: true });
  let resto = Buffer.alloc(0), a = 0, b = 0, total = 0, saltos = 0, ultimo = -1e9; const c = 2 * Math.cos(2 * Math.PI * HZ / 48000);
  s.stderr.on('data', x => console.log('[isolado]', String(x).trim()));
  s.stdout.on('data', x => {
    resto = Buffer.concat([resto, x]); const n = resto.length >> 3;
    for (let i = 0; i < n; i++) { const v = resto.readFloatLE(i * 8); if (Math.abs(v - (c * a - b)) > AMP * 0.2 && total - ultimo > 480) { saltos++; ultimo = total; } b = a; a = v; total++; }
    resto = resto.subarray(n * 8);
  });
  // Escolhe a janela de teste para o vídeo, mas o som de todos os programas.
  await compartilhar(ana, 'FONTE-A');
  await js(ana, `(async()=>{const f=(await ponte.fontes()).find(x=>x.tela);await ponte.escolher(f.id);await rede.compartilhar(true)})()`);
  await assistir(bia, 'Ana'); if (leo) await assistir(leo, 'Ana');
  await js(ana, `{let u=performance.now();window.pausa=0;setInterval(()=>{const n=performance.now();pausa=Math.max(pausa,n-u-5);u=n},5)};0`);
  const t0 = Date.now();
  let carga = null, jogo = null;
  while (Date.now() - t0 < MIN * 60000) {
    const parte = (Date.now() - t0) / (MIN * 60000);
    if (process.env.CARGA && !carga && parte > 1 / 3) { carga = Array.from({ length: +process.env.CARGA }, () => spawn('node', ['-e', 'while(1){}'], { windowsHide: true, stdio: 'ignore' })); console.log('carga ligada'); }
    if (process.env.JOGO && !jogo && parte > 1 / 3) { jogo = spawn(process.execPath, [path.join(__dirname, 'jogo.js')], { env: { ...process.env, CARGA: process.env.JOGO }, stdio: 'ignore' }); console.log('jogo ligado'); }
    if (jogo && parte > 2 / 3 && !jogo.killed) { jogo.kill(); console.log('jogo desligado'); }
    if (carga?.length && parte > 2 / 3) { carga.splice(0).forEach(w => w.kill()); console.log('carga desligada'); }
    await espera(+(process.env.PASSO || 15) * 1000);
    const f = await js(ana, `new Promise(r=>{noSom.port.onmessage=e=>r({...e.data,ctx:noSom.context.currentTime,agora:performance.now()/1000});noSom.port.start();noSom.port.postMessage('conta')})`);
    const pausa = await js(ana, 'const q=Math.round(pausa);pausa=0;q'.replace('const q', 'var q'));
    const r = await js(bia, `(async()=>{let x;(await rede.recebendo.pc.getStats()).forEach(r=>{if(r.type==='inbound-rtp'&&r.kind==='audio')x=r});return{ocultas:x.concealedSamples,eventos:x.concealmentEvents,esticadas:x.insertedSamplesForDeceleration,encurtadas:x.removedSamplesForAcceleration,perdidos:x.packetsLost,espera:Math.round(x.jitterBufferDelay/x.jitterBufferEmittedCount*1000)}})()`);
    console.log(JSON.stringify({ s: Math.round((Date.now() - t0) / 1000), saltos, exe: total, entrou: f.entrou, saiu: f.saiu, faltas: f.faltas, cortes: f.cortes, filaMs: Math.round(f.tem / 48), ctxMenosRelogio: +(f.ctx - f.agora).toFixed(3), pausa, ...r }));
  }
  jogo?.kill(); carga?.forEach(w => w.kill());
  s.stdin.destroy(); s.kill();
  if (pid) process.kill(pid);
});
function pids() { return execFileSync('tasklist', ['/fi', 'imagename eq ffplay.exe', '/fo', 'csv', '/nh']).toString().split(/\r?\n/).map(l => +l.split('","')[1]).filter(Boolean); }
