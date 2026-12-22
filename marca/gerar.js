// Gera os arquivos da marca a partir de um desenho só, em grade de 16 pontos.   electron marca/gerar.js
const { app, BrowserWindow } = require('electron'), fs = require('node:fs'), path = require('node:path');
const aqui = n => path.join(__dirname, n);
const partes = (a, b, c) => `<path fill="${a}" d="M2 2h5v12H2z"/><path fill="${b}" d="M8 2h3a3 3 0 0 1 0 6H8z"/><path fill="${c}" d="M8 9h1a5 5 0 0 1 5 5H8z"/>`;
const cores = partes('#ff5a5f', '#ffc83d', '#56a8ff');
const svg = (dentro, caixa = '0 0 16 16') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${caixa}">${dentro}</svg>\n`;
const icone = svg('<rect width="16" height="16" rx="3" fill="#24262d"/>' + cores);
fs.writeFileSync(aqui('simbolo.svg'), svg(cores, '2 2 12 12'));
fs.writeFileSync(aqui('simbolo-uma-cor.svg'), svg(partes('#f3f2ee', '#f3f2ee', '#f3f2ee'), '2 2 12 12'));
fs.writeFileSync(aqui('icone.svg'), icone);
app.whenReady().then(async () => {
  const j = new BrowserWindow({ width: 1200, height: 820, useContentSize: true, frame: false, show: false, webPreferences: { offscreen: true } });
  await j.loadFile(aqui('guia.html'));
  const png = async t => Buffer.from(await j.webContents.executeJavaScript(`(async()=>{const i=new Image();i.src='data:image/svg+xml,'+encodeURIComponent(${JSON.stringify(icone.replace('<svg ', '<svg width="1024" height="1024" '))});await i.decode();const c=document.createElement('canvas');c.width=c.height=${t};c.getContext('2d').drawImage(i,0,0,${t},${t});return c.toDataURL().split(',')[1]})()`), 'base64');
  const tamanhos = [16, 20, 24, 32, 40, 48, 64, 128, 256], imagens = [];
  for (const t of tamanhos) imagens.push(await png(t));
  const cab = Buffer.alloc(6 + 16 * tamanhos.length);
  cab.writeUInt16LE(1, 2); cab.writeUInt16LE(tamanhos.length, 4);
  let onde = cab.length;
  tamanhos.forEach((t, i) => { const p = 6 + 16 * i; cab[p] = cab[p + 1] = t % 256; cab.writeUInt16LE(1, p + 4); cab.writeUInt16LE(32, p + 6); cab.writeUInt32LE(imagens[i].length, p + 8); cab.writeUInt32LE(onde, p + 12); onde += imagens[i].length; });
  fs.writeFileSync(path.join(__dirname, '../src/ravok.ico'), Buffer.concat([cab, ...imagens]));
  fs.writeFileSync(aqui('icone.png'), await png(512));
  await j.webContents.executeJavaScript('document.fonts.ready.then(()=>new Promise(r=>setTimeout(r,500)))');
  const guia = await j.webContents.capturePage();
  fs.writeFileSync(aqui('guia.png'), guia.toPNG());
  const e = guia.getSize().width / 1200;
  fs.writeFileSync(aqui('assinatura.png'), guia.crop({ x: 0, y: 0, width: Math.round(1200 * e), height: Math.round(322 * e) }).toPNG());
  app.exit();
});
