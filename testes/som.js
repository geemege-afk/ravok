// Dois programas tocam ao mesmo tempo: um comum (440 Hz na esquerda, 880 Hz na direita) e um chamado discord.exe (1500 Hz).
// Quem assiste precisa ouvir o primeiro, em estéreo, e nada do segundo.
const { rodar, entrar, compartilhar, assistir, fonte, js, espera } = require('./comum');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), assert = require('node:assert/strict');
const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'tela-som-'));
const real = execFileSync('ffplay', ['-version']) && fs.realpathSync(execFileSync('where', ['ffplay']).toString().split(/\r?\n/)[0]);
const discord = path.join(pasta, 'discord.exe');
fs.copyFileSync(real, discord);
// Passa pelo "start" para o programa não nascer como filho do app, que fica fora da captura.
const tocar = (exe, nome, expr) => {
  const wav = path.join(pasta, nome + '.wav');
  execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', `aevalsrc=${expr}:s=48000:d=25`, wav]);
  spawn('cmd', [`/c start "" /b "${exe}" -nodisp -autoexit -loglevel quiet "${wav}"`], { stdio: 'ignore', windowsVerbatimArguments: true });
};
rodar(async p => {
  await fonte('FONTE-A', 1920, 1080);
  const ana = await entrar('Ana', p), bia = await entrar('Bia');
  await js(bia, `$('volume').value=0;$('volume').oninput()`);
  tocar(real, 'jogo', '0.02*sin(2*PI*440*t)|0.02*sin(2*PI*880*t)'); tocar(discord, 'voz', '0.02*sin(2*PI*1500*t)|0.02*sin(2*PI*1500*t)');
  await espera(1500);
  // A captura por janela pegaria só o som da janela; aqui interessa a tela inteira.
  await js(ana, `(async()=>{const f=(await ponte.fontes()).find(x=>x.tela);await ponte.escolher(f.id);await rede.compartilhar(true)})()`);
  await assistir(bia, 'Ana'); await espera(3500);
  const r = await js(bia, `(async()=>{const c=new AudioContext({sampleRate:48000,sinkId:{type:'none'}});await c.resume();const s=c.createMediaStreamSource($('video').srcObject),d=c.createChannelSplitter(2);s.connect(d);
    const a=[0,1].map(i=>{const n=c.createAnalyser();n.fftSize=8192;n.smoothingTimeConstant=0;d.connect(n,i);return n});await new Promise(r=>setTimeout(r,900));
    let vazio=0,total=0;const t=new Float32Array(480),fim=Date.now()+4000;while(Date.now()<fim){a[0].getFloatTimeDomainData(t);total++;if(t.every(v=>Math.abs(v)<1e-4))vazio++;await new Promise(r=>setTimeout(r,10))}
    const f=new Float32Array(4096),v=(n,hz)=>{n.getFloatFrequencyData(f);const k=Math.round(hz/(48000/8192));return Math.round(Math.max(...f.slice(k-2,k+3)))};
    return {esq440:v(a[0],440),esq880:v(a[0],880),dir440:v(a[1],440),dir880:v(a[1],880),discord:v(a[0],1500),falhas:vazio+'/'+total}})()`);
  console.log(JSON.stringify(r));
  assert.ok(r.esq440 > -65 && r.dir880 > -65, 'o som não chegou');
  assert.ok(r.esq440 - r.dir440 > 20 && r.dir880 - r.esq880 > 20, 'chegou sem estéreo');
  assert.ok(r.esq440 - r.discord > 30, 'a voz do Discord vazou');
  console.log('ok  som chega em estéreo e sem o Discord');
});
