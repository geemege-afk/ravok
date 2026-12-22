// Dirige o app de verdade: clica nos botões e captura uma janela animada de teste, nunca a área de trabalho.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'tela-teste-'));
app.setPath('userData', pasta);
process.env.TDG_OCULTO = '1'; // as janelas do app nunca aparecem durante os testes
if (process.env.INTERNET) delete process.env.TDG_SALA; 
const porta = 20000 + process.pid % 30000; // testes em paralelo não brigam pela porta
if (!process.env.INTERNET) process.env.TDG_SALA = 'ws://127.0.0.1:' + porta;
if (process.env.RECURSOS) app.commandLine.appendSwitch('enable-features', process.env.RECURSOS);
const { criarJanela } = require(process.env.TDG_APP ? path.join(process.env.TDG_APP, 'src/principal') : '../src/principal');
const iniciar = () => require('../sinal/servidor').iniciar({ porta });

// Janelas de teste só no segundo monitor, sem tirar o foco de ninguém. Sem segundo monitor, o teste para.
function segundoMonitor() {
  const { screen } = require('electron');
  const m = screen.getAllDisplays().find(d => d.id !== screen.getPrimaryDisplay().id);
  if (!m) throw new Error('Sem segundo monitor: teste cancelado para não ocupar a tela principal.');
  return m;
}
const espera = ms => new Promise(r => setTimeout(r, ms));
const js = (j, codigo) => j.webContents.executeJavaScript(codigo, true);
async function ate(j, condicao, nome, limite = 12000) {
  const fim = Date.now() + limite;
  while (Date.now() < fim) { if (await js(j, `!!(${condicao})`)) return; await espera(100); }
  throw new Error(`Esperando "${nome}". Tela: ${await js(j, `document.body.innerText.slice(0,400)`)}`);
}
async function fonte(titulo, largura, altura) {
  const { x, y } = segundoMonitor().bounds;
  const j = new BrowserWindow({ x, y, width: largura, height: altura, useContentSize: true, frame: false, show: false, title: titulo, enableLargerThanScreen: true, webPreferences: { backgroundThrottling: false } });
  await j.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(`<title>${titulo}</title><style>body{margin:0;overflow:hidden}</style><canvas id=c width=${largura} height=${altura}></canvas><script>
    const t=new OffscreenCanvas(512,512),q=t.getContext('2d');for(let i=0;i<3000;i++){q.fillStyle='hsl('+Math.random()*360+' 70% '+(20+Math.random()*60)+'%)';q.fillRect(Math.random()*512,Math.random()*512,14,14)}
    const g=c.getContext('2d');window.n=0;(function d(){n++;const x=n*9%512,y=n*5%512;for(let i=-x;i<c.width;i+=512)for(let k=-y;k<c.height;k+=512)g.drawImage(t,i,k);g.fillStyle='#fff';g.font='70px sans-serif';g.fillText(n,60,110);requestAnimationFrame(d)})()</script>`));
  j.showInactive();
  j.setBounds({ x, y, width: largura, height: altura });
  await espera(200);
  const real = await js(j, '[innerWidth,innerHeight].join()');
  if (real !== [largura, altura].join()) throw new Error('Janela de teste ficou com ' + real);
  return j;
}
async function entrar(nome, j = criarJanela()) {
  if (j.webContents.isLoading()) await new Promise(r => j.webContents.once('did-finish-load', r));
  j.webContents.on('console-message', e => { if (['error', 'warning'].includes(e.level)) console.log(`[${nome}] ${e.message}`); });
  await js(j, `$('nome').value='${nome}';$('codigo').value='${process.env.CODIGO || 'grupo-de-teste'}';$('form-entrada').requestSubmit();delete localStorage.entrar;`);
  await ate(j, `(rede?.id || rede?.internet) && !$('situacao').textContent`, `${nome} entrar`);
  return j;
}
async function compartilhar(j, titulo) {
  await js(j, `$('compartilhar').click()`);
  await ate(j, `document.querySelector('#fontes [data-nome="${titulo}"]')`, 'seletor abrir', 20000);
  await js(j, `document.querySelector('#fontes [data-nome="${titulo}"]').click()`);
  await ate(j, `rede.midia && !$('parar').hidden`, 'compartilhamento começar');
}
async function assistir(j, quem) {
  const botao = `[...document.querySelectorAll('#pessoas button')].find(b=>b.querySelector('strong').textContent==='${quem}')`;
  await ate(j, botao, `${quem} ao vivo`);
  await js(j, `${botao}.click()`);
  await ate(j, `$('video').videoWidth>0 && $('video').currentTime>0.5`, 'vídeo chegar', 20000);
}
function rodar(fn) {
  app.whenReady().then(async () => {
    let codigo = 0, sala;
    try { sala = await iniciar(); await espera(300); await fn(BrowserWindow.getAllWindows()[0], sala); }
    catch (e) { console.log('FALHOU:', e.stack); codigo = 1; }
    try { await sala?.fechar(); } catch {}
    app.exit(codigo);
  });
}
module.exports = { segundoMonitor, rodar, entrar, compartilhar, assistir, fonte, js, ate, espera, criarJanela, iniciar };
