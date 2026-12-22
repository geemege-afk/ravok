const { app, BrowserWindow, desktopCapturer, ipcMain, net, screen, session, sharedTexture } = require('electron');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { criarAtualizador } = require('./atualizar');
const { version, atualizacoes } = require('../package.json');

// --perfil=2 abre uma segunda cópia com dados separados, útil para testar no mesmo PC.
const perfil = /^[\w-]{1,20}$/.exec(app.commandLine.getSwitchValue('perfil'))?.[0];
if (perfil) app.setPath('userData', path.join(app.getPath('appData'), 'ravok-' + perfil));
// Mostrar o IP local ajuda a conectar na mesma casa ou por VPN. Ele só vai para quem tem o código, cifrado.
// Sem a outra opção o Windows congela a transmissão quando um jogo cobre a janela do app.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion,WebRtcHideLocalIpsWithMdns');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
if (!app.requestSingleInstanceLock()) app.exit();
app.on('second-instance', () => { const [j] = BrowserWindow.getAllWindows(); if (j?.isMinimized()) j.restore(); j?.focus(); });

// Piso por espectador. Sem ele, uma partida em bitrate baixo prende a transmissão em 3 fps (testes/partidas.js).
// Com upload menor que 6 Mbps por pessoa assistindo, a imagem vai travar.
app.commandLine.appendSwitch('force-fieldtrials', 'WebRTC-Video-MinVideoBitrate/Enabled,br:6000kbps/');

const PAGINA = path.join(__dirname, 'tela', 'index.html');
const escolhas = new Map(); // id da janela do app -> fonte escolhida
const daJanela = e => e.senderFrame === e.sender.mainFrame && e.sender.getURL().startsWith('file:');

ipcMain.handle('fontes', async e => {
  if (!daJanela(e)) return [];
  const fontes = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 320, height: 180 } });
  const minha = BrowserWindow.fromWebContents(e.sender)?.getMediaSourceId();
  return fontes.filter(f => f.id !== minha && !f.thumbnail.isEmpty())
    .map(f => ({ id: f.id, nome: f.name, tela: f.id.startsWith('screen:'), imagem: f.thumbnail.toDataURL() }));
});
ipcMain.handle('escolher', (e, id) => { if (daJanela(e) && typeof id === 'string') escolhas.set(e.sender.id, id); });

// Som: um processo por janela, com a mesma fonte do vídeo.
const SOM = path.join(__dirname, '..', 'som', 'som.exe').replace('app.asar', 'app.asar.unpacked');
const noAr = new Map(), sons = new Map();
function desligarSom(id) { const p = sons.get(id); sons.delete(id); p?.stdin.destroy(); p?.kill(); }
ipcMain.on('desligar-som', e => daJanela(e) && desligarSom(e.sender.id));
ipcMain.on('ligar-som', e => {
  if (!daJanela(e)) return;
  const dona = e.sender, id = dona.id, [, tipo, hwnd] = /^(screen|window):(\d+):/.exec(noAr.get(id)) ?? [];
  desligarSom(id);
  if (!tipo) return;
  const p = spawn(SOM, tipo === 'screen' ? ['tela', process.pid] : ['janela', hwnd, process.pid], { windowsHide: true });
  sons.set(id, p);
  let resto = Buffer.alloc(0);
  p.stdout.on('data', b => {
    resto = Buffer.concat([resto, b]);
    const n = resto.length - resto.length % 8;
    if (n && !dona.isDestroyed()) dona.send('som', resto.subarray(0, n));
    resto = resto.subarray(n);
  });
  p.stderr.on('data', b => console.log('[som]', String(b).trim()));
  p.stdin.on('error', () => {});
  p.on('error', x => console.error('[som] não abriu:', x.message));
});

// Vídeo: o video.exe captura na placa e manda texturas; aqui elas só são repassadas para a página.
const VIDEO = SOM.replace(/som\.exe$/, 'video.exe'), videos = new Map();
function desligarVideo(id) { const p = videos.get(id); videos.delete(id); p?.stdin.destroy(); p?.kill(); }
ipcMain.on('desligar-video', e => daJanela(e) && desligarVideo(e.sender.id));
// Responde true quando chega o primeiro quadro. Com false, a página usa a captura do Chrome.
ipcMain.handle('ligar-video', async e => {
  if (!daJanela(e)) return false;
  const dona = e.sender, id = dona.id, fonte = escolhas.get(id), [, tipo, hwnd] = /^(screen|window):(\d+):/.exec(fonte) ?? [];
  if (!tipo || process.env.TDG_CAPTURA_ANTIGA) return false;
  let alvo = ['janela', hwnd];
  if (tipo === 'screen') {
    const f = (await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })).find(x => x.id === fonte);
    const m = screen.getAllDisplays().find(d => String(d.id) === f?.display_id);
    if (!m) return false;
    const r = screen.dipToScreenRect(null, m.bounds);
    alvo = ['tela', Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)];
  }
  const p = spawn(VIDEO, [...alvo, process.pid].map(String), { windowsHide: true });
  const anterior = videos.get(id), texturas = new Map();
  videos.set(id, p);
  const livre = n => { if (p.stdin.writable) p.stdin.write(`livre ${n}\n`); };
  p.stdin.on('error', () => {});
  p.stderr.on('data', b => app.isPackaged || console.log('[video]', String(b).trim()));
  return new Promise(responder => {
    let comecou = false, erros = 0, resto = '';
    const falhar = motivo => {
      p.kill();
      if (comecou) { if (videos.get(id) === p) { videos.delete(id); if (!dona.isDestroyed()) dona.send('video-fim'); } return; }
      console.error('[video] usando a captura antiga:', motivo);
      if (videos.get(id) === p) { videos.delete(id); if (anterior) desligarAntes(); }
      responder(false);
    };
    const desligarAntes = () => { anterior?.stdin.destroy(); anterior?.kill(); };
    const prazo = setTimeout(() => comecou || falhar('sem imagem em 4 s'), 4000);
    p.on('error', x => falhar(x.message));
    p.on('exit', () => { clearTimeout(prazo); falhar('o programa fechou'); });
    const mostrar = async (n, us) => {
      const t = texturas.get(n);
      if (!t || dona.isDestroyed() || videos.get(id) !== p) return livre(n);
      let img;
      try {
        img = sharedTexture.importSharedTexture({ textureInfo: { ...t, timestamp: us }, allReferencesReleased: () => livre(n) });
        await sharedTexture.sendSharedTexture({ frame: dona.mainFrame, importedSharedTexture: img });
        erros = 0;
        if (!comecou) { comecou = true; clearTimeout(prazo); desligarAntes(); noAr.set(id, fonte); escolhas.delete(id); responder(true); }
      } catch (x) { if (!img) livre(n); if (++erros > 30) falhar(x.message); }
      finally { img?.release(); }
    };
    p.stdout.on('data', b => {
      const linhas = (resto + b).split('\n');
      resto = linhas.pop();
      for (const l of linhas) {
        const [tipo, n, ...v] = l.trim().split(' ');
        if (tipo === 'textura') {
          const [width, height] = v.map(Number), ntHandle = Buffer.alloc(8);
          ntHandle.writeBigUInt64LE(BigInt(v[2]));
          texturas.set(n, { pixelFormat: 'bgra', codedSize: { width, height }, visibleRect: { x: 0, y: 0, width, height }, handle: { ntHandle } });
        }
        if (tipo === 'quadro') mostrar(n, +v[0]);
      }
    });
  });
});

// Versão nova: o endereço fica no package.json, dentro do pacote protegido. Fora do pacote só procura nos testes.
const base = app.isPackaged ? atualizacoes : process.env.TDG_ATUALIZACOES;
const atualizador = base && criarAtualizador({
  base, versao: version, pasta: path.join(app.getPath('userData'), 'atualizacao'), buscar: (u, o) => net.fetch(u, o),
  avisar: e => { for (const j of BrowserWindow.getAllWindows()) j.webContents.send('atualizacao', e); },
});
ipcMain.handle('versao-nova', e => daJanela(e) && atualizador ? atualizador.estado() : null);
ipcMain.on('atualizar', async e => { if (daJanela(e) && await atualizador?.atualizar()) app.quit(); });

function criarJanela() {
  const janela = new BrowserWindow({
    width: 1180, height: 760, minWidth: 860, minHeight: 560, backgroundColor: '#363841', icon: path.join(__dirname, 'ravok.ico'), autoHideMenuBar: true, show: app.isPackaged || !process.env.TDG_OCULTO,
    webPreferences: { preload: path.join(__dirname, 'ponte.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false },
  });
  janela.removeMenu();
  janela.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  janela.webContents.on('will-navigate', e => { if (e.url !== janela.webContents.getURL()) e.preventDefault(); });
  const id = janela.webContents.id;
  janela.on('closed', () => { desligarSom(id); desligarVideo(id); });
  // Só em teste: usa a sala deste PC no lugar da internet.
  const sala = !app.isPackaged && process.env.TDG_SALA;
  janela.loadFile(PAGINA, sala ? { query: { sala } } : {});
  return janela;
}

app.whenReady().then(() => {
  // Só a tela escolhida no clique é liberada, uma vez. Microfone e webcam ficam negados.
  session.defaultSession.setDisplayMediaRequestHandler(async (pedido, responder) => {
    const dona = BrowserWindow.getAllWindows().find(j => j.webContents.mainFrame === pedido.frame);
    const id = dona && escolhas.get(dona.webContents.id);
    if (dona) escolhas.delete(dona.webContents.id);
    if (!id) return responder(null);
    const fonte = (await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 0, height: 0 } })).find(f => f.id === id);
    if (fonte) noAr.set(dona.webContents.id, id);
    responder(fonte ? { video: fonte } : null);
  });
  const liberadas = new Set(['display-capture', 'fullscreen', 'clipboard-sanitized-write']);
  session.defaultSession.setPermissionRequestHandler((_, tipo, ok) => ok(liberadas.has(tipo)));
  session.defaultSession.setPermissionCheckHandler((_, tipo) => liberadas.has(tipo));
  criarJanela();
  atualizador?.limpar().then(atualizador.procurar);
  if (atualizador) setInterval(atualizador.procurar, 60 * 60 * 1000);
});
app.on('window-all-closed', () => app.quit());

module.exports = { criarJanela };
