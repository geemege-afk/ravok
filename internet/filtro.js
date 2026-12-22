// Quem tem o código entra direto, então o que chega dos outros é conferido antes de usar.
const MAX_PESSOAS = 12, MAX_RECADOS = 300, JANELA_MS = 10_000;

// Tira quebras de linha e caracteres invisíveis, que serviriam para disfarçar um nome. Mantém os que montam emojis.
function limparNome(nome) {
  const limpo = typeof nome === 'string' ? nome.slice(0, 200).replace(/(?!\u200d)[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '').trim() : '';
  return [...limpo].slice(0, 30).join('').trim() || 'Sem nome';
}
// Uma conexão normal manda poucas dezenas de recados. Acima do limite, o resto é ignorado até a janela virar.
function criarLimite(agora = Date.now) {
  const contas = new Map();
  return {
    passa(id) {
      const t = agora(); let c = contas.get(id);
      if (!c || t - c.desde >= JANELA_MS) contas.set(id, c = { desde: t, n: 0 });
      return ++c.n <= MAX_RECADOS;
    },
    esquecer(id) { contas.delete(id); },
  };
}
module.exports = { MAX_PESSOAS, MAX_RECADOS, JANELA_MS, limparNome, criarLimite };
