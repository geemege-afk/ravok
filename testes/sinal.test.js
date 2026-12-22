const test = require('node:test');
const assert = require('node:assert/strict');
const { WebSocket } = require('ws');
const { iniciar, MAX_PESSOAS } = require('../sinal/servidor');
const A = 'a'.repeat(64), B = 'b'.repeat(64);

async function pessoa(porta) {
  const ws = new WebSocket(`ws://127.0.0.1:${porta}`), fila = [], esperas = [];
  ws.on('message', d => { const m = JSON.parse(d); esperas.length ? esperas.shift()(m) : fila.push(m); });
  const fechou = new Promise(r => ws.on('close', r));
  await new Promise(r => ws.on('open', r));
  return { ws, fila, fechou, enviar: m => ws.send(typeof m === 'string' ? m : JSON.stringify(m)),
    ler: () => fila.length ? Promise.resolve(fila.shift()) : new Promise(r => esperas.push(r)) };
}
async function entrar(porta, sala, nome) {
  const p = await pessoa(porta); p.enviar({ t: 'entrar', sala, nome });
  p.entrou = await p.ler(); p.id = p.entrou.id; return p;
}
async function com(fn) { const s = await iniciar({ porta: 0 }); try { await fn(s); } finally { await s.fechar(); } }

test('avisa quem chega, quem transmite e quem sai', () => com(async s => {
  const ana = await entrar(s.porta, A, 'Ana');
  assert.deepEqual(ana.entrou.pessoas, []);
  ana.enviar({ t: 'aovivo', valor: true });
  const bia = await entrar(s.porta, A, '  Bia ');
  assert.deepEqual(bia.entrou.pessoas, [{ id: ana.id, nome: 'Ana', aoVivo: true }]);
  assert.deepEqual(await ana.ler(), { t: 'chegou', pessoa: { id: bia.id, nome: 'Bia', aoVivo: false } });
  ana.enviar({ t: 'aovivo', valor: false });
  assert.deepEqual(await bia.ler(), { t: 'aovivo', id: ana.id, valor: false });
  bia.ws.close();
  assert.deepEqual(await ana.ler(), { t: 'saiu', id: bia.id });
}));

test('recado chega só ao destino, com a origem definida pelo servidor', () => com(async s => {
  const [ana, bia, caio] = [await entrar(s.porta, A, 'Ana'), await entrar(s.porta, A, 'Bia'), await entrar(s.porta, A, 'Caio')];
  bia.enviar({ t: 'para', destino: caio.id, origem: ana.id, dados: { x: 1 } });
  assert.deepEqual(await caio.ler(), { t: 'de', origem: bia.id, dados: { x: 1 } });
  assert.ok(![...ana.fila, ...bia.fila].some(m => m.t === 'de'));
}));

test('salas diferentes não se enxergam', () => com(async s => {
  const ana = await entrar(s.porta, A, 'Ana'), bia = await entrar(s.porta, B, 'Bia');
  assert.deepEqual(bia.entrou.pessoas, []);
  bia.enviar({ t: 'para', destino: ana.id, dados: 1 });
  bia.enviar({ t: 'aovivo', valor: true });
  await new Promise(r => setTimeout(r, 80));
  assert.deepEqual(ana.fila, []);
}));

test('recusa mensagem inválida, sala lotada e limpa a sala vazia', () => com(async s => {
  for (const ruim of ['{', 'null', '{"t":"para"}', JSON.stringify({ t: 'entrar', sala: 'x', nome: 'Z' }), JSON.stringify({ t: 'entrar', sala: A, nome: ' ' })]) {
    const p = await pessoa(s.porta); p.enviar(ruim); await p.fechou;
  }
  assert.equal(s.salas.size, 0);
  const todos = [];
  for (let i = 0; i < MAX_PESSOAS; i++) todos.push(await entrar(s.porta, A, 'P' + i));
  assert.equal((await entrar(s.porta, A, 'Sobra')).entrou.t, 'cheia');
  for (const p of todos) p.ws.close();
  await Promise.all(todos.map(p => p.fechou));
  await new Promise(r => setTimeout(r, 50));
  assert.equal(s.salas.size, 0);
}));
