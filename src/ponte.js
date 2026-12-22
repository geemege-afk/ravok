const { contextBridge, ipcRenderer, sharedTexture } = require('electron');
let aoVer = null;
sharedTexture.setSharedTextureReceiver(async ({ importedSharedTexture: img }) => {
  try { if (aoVer) aoVer(img.getVideoFrame()); } finally { img.release(); }
});
contextBridge.exposeInMainWorld('ponte', {
  fontes: () => ipcRenderer.invoke('fontes'),
  ligarVideo: () => ipcRenderer.invoke('ligar-video'),
  desligarVideo: () => ipcRenderer.send('desligar-video'),
  aoVer: (quadro, fim) => { aoVer = quadro; ipcRenderer.removeAllListeners('video-fim'); ipcRenderer.on('video-fim', () => fim()); },
  ligarSom: () => ipcRenderer.send('ligar-som'),
  desligarSom: () => ipcRenderer.send('desligar-som'),
  aoOuvir: fn => { ipcRenderer.removeAllListeners('som'); ipcRenderer.on('som', (_, b) => fn(new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)))); },
  versaoNova: () => ipcRenderer.invoke('versao-nova'),
  atualizar: () => ipcRenderer.send('atualizar'),
  aoAtualizar: fn => { ipcRenderer.removeAllListeners('atualizacao'); ipcRenderer.on('atualizacao', (_, e) => fn(e)); },
  escolher: id => ipcRenderer.invoke('escolher', id),
});
