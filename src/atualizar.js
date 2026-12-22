// Procura versão nova no GitHub, baixa o instalador, confere e abre. Só instala depois do clique da pessoa.
const { spawn } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs'), path = require('node:path');
const NOME = 'Instalar-Ravok.exe', LIMITE = 400e6;
const VERSAO = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;

function maisNova(a, b) {
  const [x, y] = [a, b].map(v => v.split('.').map(Number));
  const i = x.findIndex((n, i) => n !== y[i]);
  return i >= 0 && x[i] > y[i];
}
function lerAviso(d) {
  if (!d || typeof d.versao !== 'string' || !VERSAO.test(d.versao) || !/^[0-9a-f]{64}$/.test(d.sha256) || !Number.isInteger(d.tamanho) || d.tamanho < 1 || d.tamanho > LIMITE) throw new Error('aviso de versão inválido');
  return { versao: d.versao, sha256: d.sha256, tamanho: d.tamanho };
}
// O instalador mostra uma janela pequena de progresso e abre o Ravok no fim.
const abrirInstalador = arquivo => new Promise((ok, erro) => {
  const p = spawn(arquivo, ['--updated', '--force-run'], { detached: true, stdio: 'ignore' });
  p.on('error', erro);
  p.on('spawn', () => { p.unref(); ok(); });
});

function criarAtualizador({ base, versao, pasta, buscar = fetch, abrir = abrirInstalador, avisar = () => {}, semDados = 30000 }) {
  let novo = null, estado = null, ocupado = false;
  const mudar = e => { estado = e; avisar(e); };
  const limpar = () => fs.promises.rm(pasta, { recursive: true, force: true }).catch(() => {});
  async function procurar() {
    if (ocupado) return;
    try {
      const r = await buscar(`${base}/releases/latest/download/versao.json`, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
      if (!r.ok) return;
      const d = lerAviso(JSON.parse((await r.text()).slice(0, 2000)));
      if (ocupado || !maisNova(d.versao, versao) || novo?.versao === d.versao) return;
      novo = d;
      mudar({ fase: 'disponivel', versao: d.versao });
    } catch (e) { console.log('[atualizar]', e.message); } // sem internet: tenta na próxima
  }
  async function baixar({ versao, sha256, tamanho }) {
    await limpar();
    await fs.promises.mkdir(pasta, { recursive: true });
    const arquivo = path.join(pasta, NOME), corta = new AbortController(), soma = createHash('sha256');
    let prazo, recebido = 0, mostrado = 0;
    const folga = () => { clearTimeout(prazo); prazo = setTimeout(() => corta.abort(new Error('o download parou')), semDados); };
    const saida = await fs.promises.open(arquivo, 'w');
    try {
      folga();
      const r = await buscar(`${base}/releases/download/v${versao}/${NOME}`, { signal: corta.signal });
      if (!r.ok) throw new Error('resposta ' + r.status);
      for await (const b of r.body) {
        folga();
        recebido += b.length;
        if (recebido > tamanho) throw new Error('arquivo maior que o esperado');
        soma.update(b);
        await saida.writeFile(b);
        const pct = Math.floor(recebido / tamanho * 100);
        if (pct > mostrado) mudar({ fase: 'baixando', versao, pct: mostrado = pct });
      }
    } finally { clearTimeout(prazo); await saida.close(); }
    if (recebido !== tamanho || soma.digest('hex') !== sha256) throw new Error('o arquivo baixado não confere');
    return arquivo;
  }
  // Responde true quando o instalador abriu e o app pode fechar.
  async function atualizar() {
    if (!novo || ocupado) return false;
    ocupado = true;
    try {
      mudar({ fase: 'baixando', versao: novo.versao, pct: 0 });
      const arquivo = await baixar(novo);
      mudar({ fase: 'abrindo', versao: novo.versao });
      await abrir(arquivo);
      return true;
    } catch (e) {
      console.error('[atualizar]', e.message);
      await limpar();
      ocupado = false;
      mudar({ fase: 'erro', versao: novo.versao });
      return false;
    }
  }
  return { procurar, atualizar, limpar, estado: () => estado };
}
module.exports = { criarAtualizador, maisNova, lerAviso };
