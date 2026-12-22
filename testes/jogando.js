// Mede com o PC em uso de verdade: transmite o segundo monitor para uma pessoa por poucos segundos.
// Não toca som, sem carga artificial, sem tocar no monitor principal. Nada é gravado.
const { rodar, entrar, assistir, fonte, js, espera, segundoMonitor } = require('./comum');
const { desktopCapturer } = require('electron'), { execFile } = require('node:child_process');
const placa = () => new Promise(r => execFile('nvidia-smi', ['--query-gpu=utilization.gpu,utilization.encoder,temperature.gpu', '--format=csv,noheader,nounits'], (e, s) => r(e ? 'sem leitura' : s.trim())));
const ler = lista => `(async()=>{let s;(await ${lista}.pc.getStats()).forEach(r=>{if(/bound-rtp/.test(r.type)&&!/remote/.test(r.type)&&r.kind==='video')s=r});return{t:s.timestamp,q:s.framesEncoded??s.framesDecoded,b:s.bytesSent??0,f:s.freezeCount??0,h:s.frameHeight,l:s.qualityLimitationReason}})()`;
const sai = ler('[...rede.enviando.values()][0]'), chega = ler('rede.recebendo'), quadros = '0';
rodar(async p => {
  const m = segundoMonitor();
  console.log('placa antes (uso, codificador, temperatura):', await placa());
  const f = await fonte('FONTE-P', ...(process.env.JANELA ? [1280, 720] : [640, 360]));
  const ana = await entrar('Ana', p), bia = await entrar('Bia');
  await js(bia, `$('volume').value=0;$('volume').oninput()`);
  console.log('janela de teste em', JSON.stringify(f.getBounds()), '| segundo monitor em', JSON.stringify(m.bounds));
  const tela = process.env.JANELA ? { id: f.getMediaSourceId() } : (await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })).find(f => f.display_id === String(m.id));
  if (!tela) throw new Error('Não achei o segundo monitor na captura.');
  await js(ana, `ponte.escolher('${tela.id}').then(()=>rede.compartilhar(${!!process.env.SOM}))`);
  await assistir(bia, 'Ana'); await espera(3000);
  // Confere se o canto onde está a janela de teste muda na imagem recebida.
  const canto = `(()=>{const g=new OffscreenCanvas(64,36).getContext('2d');g.drawImage($('video'),0,0,600,340,0,0,64,36);return g.getImageData(0,0,64,36).data.join()})()`;
  const c1 = await js(bia, canto); await espera(200); console.log('janela de teste aparece na captura:', c1 !== await js(bia, canto));
  let a = await js(ana, sai), b = await js(bia, chega), c = await js(ana, quadros), n = await js(f, 'n');
  for (let i = 0; i < 6; i++) {
    await espera(1000);
    const x = await js(ana, sai), y = await js(bia, chega), z = await js(ana, quadros), s = (x.t - a.t) / 1000, w = await js(f, 'n');
    console.log(`fonte ${Math.round((w - n) / s)} | ${x.h}p envia ${Math.round((x.q - a.q) / s)} | recebe ${Math.round((y.q - b.q) / ((y.t - b.t) / 1000))} fps | ${((x.b - a.b) * 8 / s / 1e6).toFixed(1)} Mbps | travadas ${y.f - b.f} | limite ${x.l} | placa ${await placa()}`);
    a = x; b = y; c = z; n = w;
  }
  // Mede a trilha recebida, antes do controle de volume.
  if (process.env.SOM) console.log('som recebido:', JSON.stringify(await js(bia, `(async()=>{const c=new AudioContext({sinkId:{type:'none'}});await c.resume();const n=c.createAnalyser();c.createMediaStreamSource($('video').srcObject).connect(n);const t=new Float32Array(n.fftSize);let pico=0,soma=0,q=0;for(let i=0;i<150;i++){await new Promise(r=>setTimeout(r,40));n.getFloatTimeDomainData(t);for(const v of t){pico=Math.max(pico,Math.abs(v));soma+=v*v;q++}}return{pico:pico.toFixed(4),medio:Math.sqrt(soma/q).toFixed(5)}})()`)));
});
