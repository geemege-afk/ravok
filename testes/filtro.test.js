const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { MAX_RECADOS, JANELA_MS, limparNome, criarLimite } = require('../internet/filtro');

test('nome perde disfarces e mantém acento e emoji', () => {
  assert.equal(limparNome('  João 👨‍👩‍👧 '), 'João 👨‍👩‍👧');
  assert.equal(limparNome('A\u202Ena\n\u200B\u2066'), 'Ana');
  for (const n of [null, {}, 7, '', '\u200B\u200B']) assert.equal(limparNome(n), 'Sem nome');
  assert.equal([...limparNome('x'.repeat(5000))].length, 30);
});
test('excesso de recados de um não atrapalha os outros e passa com o tempo', () => {
  let t = 0; const l = criarLimite(() => t);
  for (let i = 0; i < MAX_RECADOS; i++) assert.ok(l.passa('a'));
  assert.equal(l.passa('a'), false); assert.ok(l.passa('b'));
  t = JANELA_MS; assert.ok(l.passa('a'));
});
test('a página só pode falar com os servidores da lista', () => {
  const html = fs.readFileSync(path.join(__dirname, '../src/tela/index.html'), 'utf8');
  const csp = /connect-src ([^;"]+)/.exec(html)[1].split(' ');
  assert.deepEqual(csp, ['ws://127.0.0.1:*', ...require('../internet/retransmissores.json').retransmissores]);
});
