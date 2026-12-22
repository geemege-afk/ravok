// Ritmo da captura do monitor principal com o app em uso. Só conta quadros: não abre janela nem guarda imagem.
const { spawn, execFile } = require('node:child_process'), path = require('node:path');
const p = spawn(process.env.EXE || path.join(__dirname, '../som/video.exe'), ['tela', '960', '540', String(process.pid)], { windowsHide: true });
let resto = '', t = [];
p.stderr.on('data', d => console.log('[captura]', String(d).trim()));
p.stdout.on('data', d => { const l = (resto + d).split('\n'); resto = l.pop(); for (const x of l) { const [a, id, us] = x.trim().split(' '); if (a === 'quadro') { t.push(+us / 1000); p.stdin.write(`livre ${id}\n`); } } });
let i = 0;
const v = setInterval(() => execFile('nvidia-smi', ['--query-gpu=utilization.gpu,utilization.encoder,encoder.stats.averageFps,encoder.stats.averageLatency,clocks.gr,pstate,temperature.gpu', '--format=csv,noheader'], (e, s) => {
  const n = t.length; const u = t.splice(0); const d = u.slice(1).map((x, k) => x - u[k]).sort((a, b) => a - b);
  console.log(`captura de teste: ${n} quadros, intervalo mediano ${(d[d.length >> 1] ?? 0).toFixed(1)} ms, pior ${(d.at(-1) ?? 0).toFixed(0)} ms | placa ${String(s).trim()}`);
  if (++i === 8) { clearInterval(v); p.stdin.end(); setTimeout(() => process.exit(), 300); }
}), 1000);
