// Aviso de versão nova na tela, com o download falhando de propósito. Janela oculta. FOTO=pasta guarda imagens.
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const porta = 21000 + process.pid % 30000, sha256 = 'a'.repeat(64);
process.env.TDG_ATUALIZACOES = 'http://127.0.0.1:' + porta;
http.createServer((q, r) => q.url.endsWith('versao.json') ? r.end(JSON.stringify({ versao: '9.0.0', sha256, tamanho: 1e6 }))
  : (r.write(Buffer.alloc(4e5)), setTimeout(() => r.end(Buffer.alloc(6e5)), 1500))).listen(porta, '127.0.0.1');
const { rodar, entrar, compartilhar, fonte, js, ate, espera } = require('./comum');
const ok = t => console.log('ok  ' + t), exigir = (v, t) => { if (!v) throw new Error(t); ok(t); };
rodar(async p => {
  const foto = async n => { if (process.env.FOTO) { await espera(700); fs.writeFileSync(path.join(process.env.FOTO, n + '.png'), (await p.webContents.capturePage()).toPNG()); } };
  const inteira = `document.documentElement.scrollHeight<=innerHeight && document.querySelector('main:not([hidden])').getBoundingClientRect().bottom<=innerHeight+1`;
  await ate(p, `$('texto-novidade').textContent==='Saiu a versão 9.0.0.' && !$('novidade').hidden`, 'aviso aparecer'); ok('aviso aparece na entrada');
  exigir(await js(p, inteira), 'a entrada continua cabendo na janela'); await foto('entrada');
  await entrar('Ana', p); await fonte('FONTE-A', 1280, 720); await compartilhar(p, 'FONTE-A');
  exigir(await js(p, `$('texto-novidade').textContent.includes('transmissão para')`), 'avisa que a transmissão para');
  exigir(await js(p, inteira), 'a sala continua cabendo na janela'); await foto('sala');
  await js(p, `$('atualizar').click()`);
  await ate(p, `/Baixando a versão 9.0.0: 40%/.test($('texto-novidade').textContent) && $('atualizar').hidden`, 'progresso'); ok('mostra o progresso'); await foto('baixando');
  await ate(p, `$('atualizar').textContent==='Tentar de novo' && !$('atualizar').hidden`, 'erro');
  exigir(await js(p, `!!rede.midia`), 'arquivo que não confere é recusado e a transmissão segue');
  await js(p, `$('depois').click()`); exigir(await js(p, `$('novidade').hidden`), 'Depois esconde o aviso');
});
