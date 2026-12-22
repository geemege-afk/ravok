// Código do grupo. Só vale o sorteado: um código inventado pode ser descoberto por tentativa.
const LETRAS_CODIGO = 'abcdefghjkmnpqrstuvwxyz23456789';

function sortearCodigo() {
  for (;;) {
    const codigo = lerCodigo([...crypto.getRandomValues(new Uint32Array(12))].map(n => LETRAS_CODIGO[n % LETRAS_CODIGO.length]).join(''));
    if (codigo) return codigo;
  }
}
// Aceita com ou sem traços e em maiúsculas. Devolve null se não tem a cara de um código sorteado.
function lerCodigo(texto) {
  const letras = String(texto ?? '').toLowerCase().replace(/[\s-]/g, '');
  if (letras.length !== 12 || [...letras].some(l => !LETRAS_CODIGO.includes(l)) || new Set(letras).size < 6) return null;
  return letras.match(/.{4}/g).join('-');
}
// Os servidores públicos veem um resumo deste nome. A conta é lenta de propósito, para encarecer cada tentativa de adivinhar o código.
async function nomeDaSala(codigo) {
  const texto = new TextEncoder(), chave = await crypto.subtle.importKey('raw', texto.encode(codigo), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: texto.encode('ravok:sala:v2'), iterations: 600_000 }, chave, 256);
  return [...new Uint8Array(bits)].map(b => b.toString(16).padStart(2, '0')).join('');
}

if (typeof module !== 'undefined') module.exports = { sortearCodigo, lerCodigo, nomeDaSala };
