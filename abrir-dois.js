// Liga a sala neste PC e abre duas cópias do app, como se fossem dois amigos.
const { spawn } = require('node:child_process');
const electron = require('electron');
const { iniciar } = require('./sinal/servidor');
iniciar().then(s => {
  const apps = [[], ['--perfil=amigo']].map(a => spawn(electron, [__dirname, ...a], { stdio: 'inherit', env: { ...process.env, TDG_SALA: 'ws://127.0.0.1:4700' } }));
  let abertos = apps.length;
  for (const a of apps) a.on('exit', () => --abertos || s.fechar().then(() => process.exit()));
}).catch(e => { console.error('Não deu para abrir a sala:', e.message); process.exit(1); });
