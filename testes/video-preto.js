// Um vídeo comum, sem proteção, precisa aparecer para quem assiste. VIDEO=arquivo.mp4
const { rodar, entrar, compartilhar, assistir, fonte, js, espera, segundoMonitor } = require('./comum');
const { BrowserWindow, app } = require('electron'), { pathToFileURL } = require('node:url'), fs = require('node:fs'), path = require('node:path');
rodar(async primeira => {
  const b = segundoMonitor().bounds, pagina = path.join(app.getPath('userData'), 'v.html');
  fs.writeFileSync(pagina, `<title>FILME</title><style>body{margin:0;background:#000;overflow:hidden}video{width:100vw;height:100vh}</style><video id=v muted loop autoplay src="${pathToFileURL(process.env.VIDEO)}"></video>`);
  const f = new BrowserWindow({ ...b, frame: false, show: false, title: 'FILME' });
  await f.loadFile(pagina); f.showInactive(); f.setBounds(b); await espera(1000);
  const ana = await entrar('Ana', primeira), bia = await entrar('Bia');
  const ver = `(()=>{const k=new OffscreenCanvas(64,36),g=k.getContext('2d');g.drawImage($('video'),0,0,64,36);const d=g.getImageData(0,0,64,36).data;let s=0,p=0,h='';for(let i=0;i<d.length;i+=4){const m=(d[i]+d[i+1]+d[i+2])/3;s+=m;if(m<12)p++;h+=m|0}return{brilho:Math.round(s/2304),preto:Math.round(p/23.04),h}})()`;
  const medir = async nome => { await espera(1800); const a = await js(bia, ver); await espera(400); const c = await js(bia, ver); console.log(`${nome}: brilho ${c.brilho}, ${c.preto}% preto, ${a.h !== c.h ? 'em movimento' : 'PARADO'}`); };
  const { screen } = require('electron');
  const telas = await require('electron').desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } });
  const tela = telas.find(t => t.display_id === String(segundoMonitor().id)).name;
  await compartilhar(ana, tela); await assistir(bia, 'Ana'); await medir('tela inteira');
  await compartilhar(ana, 'FILME'); await medir('janela do vídeo');
  const capa = await fonte('CAPA', b.width, b.height); await medir('janela coberta por outra');
  capa.close(); await medir('descoberta de novo');
  f.minimize(); await medir('janela minimizada');
});
