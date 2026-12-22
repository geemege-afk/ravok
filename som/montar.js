// O compilador da Microsoft falha em caminhos longos, por isso a compilação usa uma pasta curta.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const alvo = path.join(os.tmpdir(), 'tdg-som');
for (const etapa of [['test', '--release', '--locked'], ['build', '--release', '--locked']]) execFileSync('cargo', etapa, { cwd: __dirname, stdio: 'inherit', env: { ...process.env, CARGO_TARGET_DIR: alvo } });
for (const exe of ['som.exe', 'video.exe']) fs.copyFileSync(path.join(alvo, 'release', exe), path.join(__dirname, exe));
