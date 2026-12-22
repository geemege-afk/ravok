// A fila do som com atrasos inventados: precisa voltar à folga certa e parar de falhar.
const { test } = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
function nova() {
  let Classe;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/tela/som-worklet.js'), 'utf8'), { AudioWorkletProcessor: class { port = { postMessage() {} }; }, registerProcessor: (_, c) => Classe = c, Float32Array, Math, Infinity });
  return new Classe();
}
// Relógio em ms: um bloco de 10 ms chega com o atraso dado por fn(t); a leitura é de 128 em 128 amostras.
function correr(f, seg, atraso = () => 0, ritmo = 1, fase = { t: 0, k: 0, n: 0 }) {
  const fim = fase.t + seg * 1000, saida = [new Float32Array(128), new Float32Array(128)]; let maiorSalto = 0, antes = null; const inicio = f.conta.faltas;
  for (; fase.t < fim; fase.t += 128 / 48) {
    while (fase.k * 10 * ritmo + atraso(fase.k * 10 * ritmo) <= fase.t) { const b = new Float32Array(960); for (let i = 0; i < 480; i++) b[i * 2] = b[i * 2 + 1] = Math.sin(fase.n++ * 2 * Math.PI * 440 / 48000); f.port.onmessage({ data: b }); fase.k++; }
    const tocava = f.tocando; f.process(null, [saida]);
    if (tocava && f.tocando) for (const v of saida[0]) { if (antes !== null) maiorSalto = Math.max(maiorSalto, Math.abs(v - antes)); antes = v; } else antes = null;
    saida[0].fill(0); saida[1].fill(0);
  }
  return { faltas: f.conta.faltas - inicio, maiorSalto, fase };
}
test('folga que sobrou de um aperto volta ao normal sem estalo', () => {
  const f = nova(), a = correr(f, 3); f.port.onmessage({ data: new Float32Array(960 * 8).fill(0) });
  assert.ok(f.tem > 4500); const r = correr(f, 40, undefined, 1, a.fase);
  assert.equal(r.faltas, 0); assert.ok(f.tem < 2900, 'ficou em ' + f.tem);
});
test('relógios desencontrados não causam falta nem corte em 7 minutos', () => {
  for (const ritmo of [0.9995, 1.0005]) { const f = nova(), r = correr(f, 420, undefined, ritmo); assert.equal(r.faltas, 0); assert.equal(f.conta.cortes, 0); assert.ok(r.maiorSalto < 0.0585, 'salto ' + r.maiorSalto); }
});
test('atrasos repetidos de 60 ms param de falhar depois que a folga cresce', () => {
  const f = nova(), atraso = t => t % 700 < 60 ? 60 - t % 700 : 0, a = correr(f, 15, atraso), r = correr(f, 60, atraso, 1, a.fase);
  assert.equal(r.faltas, 0);
});
test('desligar e ligar de novo começa com a folga curta', () => {
  const f = nova(), a = correr(f, 3, t => t % 700 < 60 ? 60 - t % 700 : 0); assert.ok(f.alvo > 1920);
  for (let i = 0; i < 600; i++) f.process(null, [[new Float32Array(128), new Float32Array(128)]]);
  assert.equal(f.alvo, 1920);
});
