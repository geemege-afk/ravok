// O mesmo app, mas com a sala de verdade pela internet. Código sorteado, para não cruzar com outra sala.
process.env.INTERNET = '1';
process.env.CODIGO = 'teste-' + require('node:crypto').randomUUID();
const { rodar, entrar, compartilhar, assistir, fonte, js, ate, espera } = require('./comum');
const ok = t => console.log('ok  ' + t);
rodar(async p => {
  await fonte('FONTE-A', 1920, 1080);
  const t = Date.now(), ana = await entrar('Ana', p), bia = await entrar('Bia');
  await ate(ana, `$('pessoas').innerText.includes('Bia')`, 'Ana ver Bia', 40000); await ate(bia, `$('pessoas').innerText.includes('Ana')`, 'Bia ver Ana');
  ok(`se acham pela internet em ${((Date.now() - t) / 1000).toFixed(1)} s`);
  await compartilhar(ana, 'FONTE-A'); await assistir(bia, 'Ana'); await espera(3000);
  ok('vídeo: ' + await js(bia, `$('medidas').textContent`));
  await js(ana, `$('parar').click()`); await ate(bia, `$('aviso').textContent.includes('parou de compartilhar')`, 'aviso de fim'); ok('avisa quando a transmissão termina');
  for (let i = 1; i <= 4; i++) {
    const carregou = new Promise(r => ana.webContents.once('did-finish-load', r));
    await js(ana, `$('sair').click()`); await ate(bia, `!$('pessoas').innerText.includes('Ana')`, 'saída ' + i, 20000); await carregou;
    const v = Date.now();
    await js(ana, `$('nome').value='Ana';$('codigo').value='${process.env.CODIGO}';$('form-entrada').requestSubmit();delete localStorage.entrar`); await ate(bia, `$('pessoas').innerText.includes('Ana')`, 'Ana voltar ' + i, 30000);
    ok(`sai e volta (${i}) em ${((Date.now() - v) / 1000).toFixed(1)} s`);
  }
});
