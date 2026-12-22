// Nível do som captado agora, sem tocar nem gravar. Uso: node testes/nivel.js tela | processo <pid>
const { spawn } = require('node:child_process'), path = require('node:path');
const [modo, pid] = process.argv.slice(2);
const p = spawn(path.join(__dirname, '../som/som.exe'), modo === 'tela' ? ['tela', process.pid] : ['processo', pid, process.pid], { windowsHide: true });
let resto = Buffer.alloc(0), pico = 0, soma = 0, n = 0, erros = '';
p.stderr.on('data', d => { erros += String(d).trim() + '; '; });
p.stdout.on('data', d => { const b = Buffer.concat([resto, d]), f = b.length - b.length % 4; for (let i = 0; i < f; i += 4) { const v = Math.abs(b.readFloatLE(i)); if (v > pico) pico = v; soma += v * v; n++; } resto = b.subarray(f); });
setTimeout(() => { p.stdin.end(); console.log(process.argv.slice(2).join(' '), '| pico', pico.toFixed(4), '| médio', Math.sqrt(soma / n).toFixed(5), '|', erros); setTimeout(() => process.exit(), 200); }, 6000);
