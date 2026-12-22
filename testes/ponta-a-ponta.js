const { rodar, entrar, compartilhar, assistir, fonte, js, ate, espera, iniciar } = require('./comum');
const fs = require('node:fs'), assert = require('node:assert/strict');
const fotos = process.env.FOTOS;
const foto = async (j, nome) => { if (fotos) { await espera(300); fs.writeFileSync(`${fotos}/${nome}.png`, (await j.webContents.capturePage()).toPNG()); } };
const ok = t => console.log('ok  ' + t);
rodar(async (primeira, sala) => {
  await fonte('FONTE-A', 1920, 1080); await fonte('FONTE-B', 1280, 720);
  if (fotos) await espera(1200); await foto(primeira, '1-entrada');
  const ana = await entrar('Ana', primeira), bia = await entrar('Bia');
  await ate(ana, `$('pessoas').innerText.includes('Bia')`, 'Ana ver Bia'); ok('as duas pessoas se veem na sala');
  await foto(bia, '2-vazia');
  await compartilhar(ana, 'FONTE-A'); ok('compartilha a janela escolhida');
  await assistir(bia, 'Ana');
  // A captura de janela inclui a borda de 1 ponto do Windows, então a largura pode perder até 4 pontos.
  const [vl, va] = await js(bia, `[$('video').videoWidth,$('video').videoHeight]`); assert.ok(vl >= 1916 && vl <= 1920 && va === 1080, vl + 'x' + va); ok('vídeo chega em ' + vl + 'x' + va);
  const amostra = `(()=>{const k=new OffscreenCanvas(64,36),g=k.getContext('2d');g.drawImage($('video'),0,0,64,36);return [...g.getImageData(0,0,64,36).data].join()})()`;
  const antes = await js(bia, amostra); await espera(400);
  assert.notEqual(await js(bia, amostra), antes); ok('imagem se move');
  await espera(2500); await foto(bia, '3-assistindo'); await foto(ana, '4-compartilhando');
  const previa = `(()=>{const k=new OffscreenCanvas(64,36),g=k.getContext('2d');g.drawImage($('previa'),0,0,64,36);const d=[...g.getImageData(0,0,64,36).data];return {vista:!$('minha').hidden,cheia:d.some((v,i)=>i%4<3&&v>90),soma:d.join()}})()`;
  // Oculta, a janela quase não é redesenhada e a prévia parece parada. Aparece no segundo monitor só nesta etapa.
  { const m = require('./comum').segundoMonitor().bounds; ana.setBounds({ x: m.x + 100, y: m.y + 100, width: 1180, height: 760 }); ana.showInactive(); await espera(800); }
  const p1 = await js(ana, previa); await espera(400); const p2 = await js(ana, previa);
  assert.ok(p1.vista && p1.cheia && p1.soma !== p2.soma, 'prévia parada ou vazia'); ok('quem compartilha vê a própria tela ao vivo'); ana.hide();
  await js(ana, `$('ver-minha').click()`); assert.ok(await js(ana, `$('minha').hidden && $('aviso').textContent.includes('no ar')`)); await js(ana, `$('ver-minha').click()`); ok('esconde e mostra a própria tela');
  if (fotos) { await js(bia, `$('compartilhar').click()`); await ate(bia, `$('seletor').open`, 'seletor', 20000); await js(bia, `document.querySelectorAll('#fontes button').forEach(b=>{if(!b.dataset.nome.startsWith('FONTE'))b.remove()})`); await foto(bia, '5-seletor'); await js(bia, `$('cancelar').click()`);
    await compartilhar(bia, 'FONTE-B'); await espera(1500); await foto(bia, '6-assistindo-e-compartilhando'); await js(bia, `$('parar').click()`); }
  await compartilhar(ana, 'FONTE-B');
  await ate(bia, `$('video').videoHeight<800`, 'troca de tela'); ok('troca de tela sem derrubar quem assiste');
  await js(bia, `$('fechar').click()`); await ate(ana, `rede.enviando.size===0`, 'envio fechar'); ok('parar de assistir encerra o envio');
  await assistir(bia, 'Ana'); await js(ana, `$('parar').click()`);
  await ate(bia, `$('video').hidden && $('aviso').textContent.includes('parou de compartilhar')`, 'aviso de fim'); ok('avisa quando a transmissão termina');
  await compartilhar(ana, 'FONTE-A'); await sala.fechar();
  await ate(bia, `$('situacao').textContent.includes('Sem conexão')`, 'aviso de queda');
  const outra = await iniciar(); sala.fechar = outra.fechar;
  await ate(bia, `rede.pessoas.size===1 && [...rede.pessoas.values()][0].aoVivo`, 'volta à sala', 15000);
  await assistir(bia, 'Ana'); ok('volta sozinho depois que a sala cai');
  ana.close(); await ate(bia, `$('video').hidden && $('aviso').textContent.includes('saiu da sala')`, 'aviso de saída'); ok('avisa quando a pessoa sai');
});
