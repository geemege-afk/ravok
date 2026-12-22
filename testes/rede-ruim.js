// Faz a conversa entre os dois passar por um caminho que perde pacotes ou tem limite de upload, e mede o som que chega.
// PERDA=% de pacotes perdidos; LIMITE=Mbps de upload; SEG=duração; ANTIGO=ana ou bia imita a 0.1.1 nesse lado. Tudo dentro deste PC.
const { rodar, entrar, compartilhar, assistir, fonte, js, espera } = require('./comum');
const dgram = require('node:dgram');
const PERDA = +(process.env.PERDA || 0) / 100, LIMITE = +(process.env.LIMITE || 0), SEG = +(process.env.SEG || 25);
const pontes = new Map(); let ipUsado, livreEm = 0, foram = 0, sumiram = 0;
async function desviar(cand, daAna) {
  const c = cand.candidate.split(' ');
  if (c[2]?.toLowerCase() !== 'udp' || c[7] !== 'host' || !/^(192\.168|10)\./.test(c[4])) return null;
  ipUsado ??= c[4]; if (c[4] !== ipUsado) return null;
  const alvo = { ip: c[4], porta: +c[5], daAna, s: dgram.createSocket('udp4') };
  await new Promise(r => alvo.s.bind(0, ipUsado, r)); alvo.s.setRecvBufferSize(4e6);
  pontes.set(alvo.porta, alvo);
  alvo.s.on('message', (m, de) => {
    const origem = pontes.get(de.port); if (!origem) return;
    const passar = () => origem.s.send(m, alvo.porta, alvo.ip);
    if (!origem.daAna) return passar();
    foram++;
    if (Math.random() < PERDA) return sumiram++;
    if (!LIMITE) return passar();
    const agora = performance.now(); livreEm = Math.max(livreEm, agora);
    if (livreEm - agora > 120) return sumiram++; // fila do roteador cheia
    livreEm += m.length * 8 / LIMITE / 1000; setTimeout(passar, livreEm - agora);
  });
  c[5] = alvo.s.address().port; return { ...cand, candidate: c.join(' ') };
}
const PRENDER = `window.presas=[];{const P=RTCPeerConnection.prototype,a=P.addIceCandidate,s=P.setRemoteDescription;P.addIceCandidate=function(c){return new Promise(r=>presas.push([JSON.parse(JSON.stringify(c)),n=>r(n&&a.call(this,n))]))};P.setRemoteDescription=function(d){return s.call(this,{type:d.type,sdp:d.sdp.replace(/^a=candidate.*\\r\\n/gm,'')})}};0`;
rodar(async p => {
  await fonte('FONTE-A', 1280, 720);
  const ana = await entrar('Ana', p), bia = await entrar('Bia');
  await js(bia, `$('volume').value=0;$('volume').oninput()`);
  for (const j of [ana, bia]) await js(j, PRENDER);
  if (process.env.ANTIGO) await js(process.env.ANTIGO === 'ana' ? ana : bia, `protegerSom=s=>s;{const P=RTCRtpTransceiver.prototype,a=P.setCodecPreferences;P.setCodecPreferences=function(c){return a.call(this,c.filter(f=>!/red/i.test(f.mimeType)))}};0`);
  const vigia = setInterval(async () => { for (const [j, daAna] of [[ana, false], [bia, true]]) {
    const n = await js(j, `(()=>{window.soltas??=0;const v=presas.slice(soltas).map(x=>x[0]);soltas=presas.length;return[soltas-v.length,v]})()`);
    for (const [i, c] of n[1].entries()) await js(j, `presas[${n[0] + i}][1](${JSON.stringify(await desviar(c, daAna))});0`);
  } }, 60);
  await compartilhar(ana, 'FONTE-A'); await assistir(bia, 'Ana');
  // O som de teste nasce na página: aqui interessa só a rede.
  await js(ana, `(async()=>{const c=new AudioContext({sampleRate:48000,sinkId:{type:'none'}}),o=c.createOscillator(),d=c.createMediaStreamDestination();o.connect(d);o.start();window.tom=[c,o,d];for(const x of rede.enviando.values())await x.pc.getSenders().find(s=>s.track?.kind==='audio').replaceTrack(d.stream.getAudioTracks()[0])})()`);
  const ler = () => js(bia, `(async()=>{let a,v,k;const t=await rede.recebendo.pc.getStats();t.forEach(r=>{if(r.type==='inbound-rtp'){if(r.kind==='audio')a=r;else v=r}});return{t:a.timestamp,todas:a.totalSamplesReceived,ocultas:a.concealedSamples,vezes:a.concealmentEvents,quadros:v.framesDecoded,travou:v.totalFreezesDuration,bytes:v.bytesReceived,abytes:a.bytesReceived,som:t.get(a.codecId)?.mimeType,atraso:a.jitterBufferDelay,emit:a.jitterBufferEmittedCount,nacks:a.nackCount}})()`);
  // RELOGIO=lento imita o que o Windows 11 faz com programas cobertos (testes/relogio-windows.py). ALVO=tipo limita a um tipo de processo.
  if (process.env.RELOGIO) { const ps = require('electron').app.getAppMetrics().filter(m => !process.env.ALVO || (m.serviceName || m.type).includes(process.env.ALVO)); console.log('relógio', process.env.RELOGIO, ps.map(m => m.serviceName || m.type).join()); require('node:child_process').execFileSync('python', [require('node:path').join(__dirname, 'relogio-windows.py'), process.env.RELOGIO, ...ps.map(m => String(m.pid))]); }
  await espera(4000); let x = await ler();
  for (let i = 0; i < SEG; i += 5) { await espera(5000); const y = await ler(), s = (y.t - x.t) / 1000;
    console.log(`som falho ${((y.ocultas - x.ocultas) / (y.todas - x.todas) * 100).toFixed(2)}% em ${y.vezes - x.vezes} cortes | atraso ${Math.round((y.atraso - x.atraso) / (y.emit - x.emit) * 1000)} ms | ${y.som} ${Math.round((y.abytes - x.abytes) * 8 / s / 1000)} kbps, pedidos ${y.nacks} | vídeo ${Math.round((y.quadros - x.quadros) / s)} fps ${((y.bytes - x.bytes) * 8 / s / 1e6).toFixed(1)} Mbps, travou ${(y.travou - x.travou).toFixed(1)} s | rede perdeu ${(sumiram / foram * 100).toFixed(1)}%`); x = y; }
  clearInterval(vigia); for (const q of pontes.values()) q.s.close();
});
