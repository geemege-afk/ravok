// O criador do instalador falha em caminhos longos, por isso trabalha numa cópia em pasta curta.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const curta = path.join(os.tmpdir(), 'tdg-inst'), nome = 'Instalar-Ravok.exe';
fs.rmSync(curta, { recursive: true, force: true });
fs.mkdirSync(curta);
for (const x of ['src', 'node_modules', 'package.json']) fs.cpSync(path.join(__dirname, x), path.join(curta, x), { recursive: true });
fs.mkdirSync(path.join(curta, 'som'));
for (const x of ['som.exe', 'video.exe']) fs.copyFileSync(path.join(__dirname, 'som', x), path.join(curta, 'som', x));
execFileSync(process.execPath, [path.join(curta, 'node_modules/electron-builder/cli.js'), '--win', 'nsis', '--publish', 'never'], { cwd: curta, stdio: 'inherit' });
const saida = path.join(__dirname, 'instalador');
fs.rmSync(saida, { recursive: true, force: true });
fs.mkdirSync(saida);
fs.copyFileSync(path.join(curta, 'instalador', nome), path.join(saida, nome));
fs.cpSync(path.join(curta, 'instalador/win-unpacked/resources'), path.join(saida, 'conferencia'), { recursive: true });
fs.rmSync(curta, { recursive: true, force: true });
