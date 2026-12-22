const test = require('node:test'), assert = require('node:assert/strict'), http = require('node:http'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { createHash } = require('node:crypto');
const { criarAtualizador, maisNova, lerAviso } = require('../src/atualizar');
const exe = Buffer.alloc(3e6, 7), sha256 = createHash('sha256').update(exe).digest('hex');
async function cenario(t, { aviso = {}, corpo = exe, travar = false, abrir } = {}) {
  const pedidos = [], srv = http.createServer((q, r) => {
    pedidos.push(q.url);
    if (q.url.endsWith('versao.json')) return r.end(JSON.stringify({ versao: '0.2.0', sha256, tamanho: exe.length, ...aviso }));
    if (travar) return r.write(corpo.subarray(0, 1000));
    r.end(corpo);
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const pasta = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ravok-atu-')), 'x'), fases = [], abertos = [];
  t.after(() => { srv.closeAllConnections(); srv.close(); fs.rmSync(path.dirname(pasta), { recursive: true, force: true }); });
  const a = criarAtualizador({ base: 'http://127.0.0.1:' + srv.address().port, versao: '0.1.4', pasta, semDados: 300, avisar: e => fases.push(e), abrir: abrir ?? (async f => { abertos.push(fs.readFileSync(f).equals(exe)); }) });
  return { a, pasta, fases, abertos, pedidos };
}
test('compara versões por número', () => {
  assert.ok(maisNova('0.1.10', '0.1.9')); assert.ok(maisNova('1.0.0', '0.9.9'));
  assert.ok(!maisNova('0.1.4', '0.1.4')); assert.ok(!maisNova('0.1.3', '0.1.4')); assert.ok(!maisNova('0.9.9', '1.0.0'));
});
test('recusa aviso malformado', () => {
  for (const d of [null, {}, { versao: '../x', sha256, tamanho: 1 }, { versao: '1.0.0', sha256: 'x', tamanho: 1 }, { versao: '1.0.0', sha256, tamanho: 1e10 }]) assert.throws(() => lerAviso(d));
});
test('avisa, e só baixa e abre depois do pedido', async t => {
  const c = await cenario(t); await c.a.procurar();
  assert.deepEqual(c.fases, [{ fase: 'disponivel', versao: '0.2.0' }]); assert.equal(c.pedidos.length, 1);
  assert.equal(await c.a.atualizar(), true);
  assert.deepEqual(c.abertos, [true]); assert.equal(c.fases.at(-1).fase, 'abrindo'); assert.ok(c.fases.some(f => f.pct === 100));
  assert.equal(c.pedidos.at(-1), '/releases/download/v0.2.0/Instalar-Ravok.exe');
});
test('versão igual ou antiga não gera aviso', async t => {
  for (const versao of ['0.1.4', '0.1.3']) { const c = await cenario(t, { aviso: { versao } }); await c.a.procurar(); assert.equal(c.a.estado(), null); assert.equal(await c.a.atualizar(), false); }
});
test('arquivo trocado, cortado, maior ou travado nunca é aberto e pode tentar de novo', async t => {
  const trocado = Buffer.from(exe); trocado[9] = 1;
  for (const o of [{ corpo: trocado }, { corpo: exe.subarray(0, 100) }, { corpo: Buffer.concat([exe, exe]) }, { travar: true }]) {
    const c = await cenario(t, o); await c.a.procurar();
    assert.equal(await c.a.atualizar(), false); assert.deepEqual(c.abertos, []); assert.equal(c.a.estado().fase, 'erro'); assert.ok(!fs.existsSync(c.pasta));
    assert.equal(await c.a.atualizar(), false);
  }
});
test('instalador que não abre vira erro, sem fechar o app', async t => {
  const c = await cenario(t, { abrir: async () => { throw new Error('bloqueado'); } }); await c.a.procurar();
  assert.equal(await c.a.atualizar(), false); assert.equal(c.a.estado().fase, 'erro');
});
