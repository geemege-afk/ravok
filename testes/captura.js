// Só o video.exe: ritmo dos quadros no segundo monitor, sem transmitir nada.
const { rodar, fonte, espera, segundoMonitor } = require('./comum');
const { screen } = require('electron'), { spawn } = require('node:child_process'), path = require('node:path');
rodar(async () => {
  const f = await fonte('FONTE-P', 640, 360);
  const r = screen.dipToScreenRect(null, segundoMonitor().bounds);
  const p = spawn(path.join(__dirname, '../som/video.exe'), process.env.JANELA ? ['janela', f.getMediaSourceId().split(':')[1], process.pid] : ['tela', r.x + r.width / 2, r.y + r.height / 2, process.pid].map(String), { windowsHide: true });
  const t = [];
  p.stderr.on('data', d => console.log('[video]', String(d).trim()));
  let resto = '';
  p.stdout.on('data', d => { const l = (resto + d).split('\n'); resto = l.pop(); for (const x of l) { const [tipo, id, us] = x.split(' '); if (tipo === 'quadro') { t.push(+us / 1000); p.stdin.write(`livre ${id}\n`); } } });
  await espera(6000); p.stdin.end();
  const u = t.slice(60), d = u.slice(1).map((v, i) => v - u[i]).sort((a, b) => a - b);
  console.log(`${((u.length - 1) / (u.at(-1) - u[0]) * 1000).toFixed(1)} fps | intervalo mediano ${d[d.length >> 1].toFixed(1)} ms, 99% até ${d[Math.floor(d.length * .99)].toFixed(1)} ms, pior ${d.at(-1).toFixed(1)} ms`);
});
