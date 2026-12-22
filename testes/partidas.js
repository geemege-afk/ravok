// Começa a assistir 8 vezes seguidas: nenhuma partida pode ficar presa em poucos quadros.
const { rodar, entrar, compartilhar, assistir, fonte, js, espera } = require('./comum');
const ler = `(async()=>{const c=[...rede.enviando.values()][0];let s;(await c.pc.getStats()).forEach(r=>{if(r.type==='outbound-rtp'&&r.kind==='video')s=r});return{t:s.timestamp,q:s.framesEncoded,b:s.bytesSent,qp:s.qpSum}})()`;
rodar(async p => {
  await fonte('FONTE-A', 1920, 1080);
  const ana = await entrar('Ana', p), bia = await entrar('Bia'), out = [];
  let ruins = 0;
  await compartilhar(ana, 'FONTE-A');
  for (let i = 0; i < 8; i++) {
    await assistir(bia, 'Ana'); await espera(1500);
    const a = await js(ana, ler); await espera(1300); const b = await js(ana, ler), s = (b.t - a.t) / 1000;
    if ((b.q - a.q) / s < 55) ruins++;
    out.push(`${Math.round((b.q - a.q) / s)}fps/${((b.b - a.b) * 8 / s / 1e6).toFixed(0)}M/qp${Math.round((b.qp - a.qp) / Math.max(1, b.q - a.q))}`);
    await js(bia, `$('fechar').click()`); await espera(150);
  }
  console.log(out.join('  '));
  if (ruins) throw new Error(`${ruins} de 8 partidas abaixo de 55 fps`);
});
