const test = require('node:test'), assert = require('node:assert/strict');
const { sortearCodigo, lerCodigo, nomeDaSala } = require('../src/tela/codigo');

test('todo código sorteado é aceito e não se repete', () => {
  const vistos = new Set();
  for (let i = 0; i < 5000; i++) { const c = sortearCodigo(); assert.equal(lerCodigo(c), c); vistos.add(c); }
  assert.equal(vistos.size, 5000);
});
test('aceita maiúsculas, espaços e falta de traço', () => {
  for (const c of ['ABCD-efgh-jkmn', ' abcdefghjkmn ', 'abcd efgh jkmn']) assert.equal(lerCodigo(c), 'abcd-efgh-jkmn');
});
test('recusa código inventado, curto, comprido ou repetido', () => {
  for (const c of ['amigos123', 'grupo-de-teste', '', null, 'abcd-efgh-jkm', 'abcd-efgh-jkmnp', 'aaaa-bbbb-cccc', 'abcd-efgh-jkm1']) assert.equal(lerCodigo(c), null, String(c));
});
test('o nome da sala é estável, muda com o código e não é o resumo rápido da versão antiga', async () => {
  const a = await nomeDaSala('abcd-efgh-jkmn'), antigo = require('node:crypto').createHash('sha256').update('ravok:abcd-efgh-jkmn').digest('hex');
  const certo = require('node:crypto').pbkdf2Sync('abcd-efgh-jkmn', 'ravok:sala:v2', 600000, 32, 'sha256').toString('hex');
  assert.equal(a, certo);
  assert.notEqual(a, antigo);
  assert.notEqual(a, await nomeDaSala('abcd-efgh-jkmp'));
});
