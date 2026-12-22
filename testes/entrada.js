// Tela de entrada: código fraco não passa, código salvo por versão antiga pede troca. As janelas ficam ocultas.
const { rodar, js, ate, espera } = require('./comum');
const ok = t => console.log('ok  ' + t);
const recarregar = async p => { const c = new Promise(r => p.webContents.once('did-finish-load', r)); p.webContents.reload(); await c; };
const fora = async (p, nome) => { await espera(1000); if (await js(p, `!!rede || $('entrada').hidden || !$('erro-codigo').textContent`)) throw new Error(nome); ok(nome); };
rodar(async p => {
  if (p.webContents.isLoading()) await new Promise(r => p.webContents.once('did-finish-load', r));
  await js(p, `$('nome').value='Ana';$('codigo').value='amigos123';$('form-entrada').requestSubmit()`);
  await fora(p, 'código inventado não entra e mostra o aviso');
  await js(p, `localStorage.nome='Ana';localStorage.codigo='grupo-de-teste';localStorage.entrar='sim'`); await recarregar(p);
  await fora(p, 'código antigo salvo não entra sozinho e mostra o aviso');
  await js(p, `$('criar-codigo').click()`);
  if (await js(p, `$('erro-codigo').textContent`)) throw new Error('aviso não sumiu');
  await js(p, `$('codigo').value=$('codigo').value.toUpperCase().replaceAll('-','');$('form-entrada').requestSubmit()`);
  await ate(p, `rede?.id`, 'entrar com código criado'); ok('código criado entra, mesmo em maiúsculas e sem traço');
  await recarregar(p); await ate(p, `rede?.id`, 'voltar sozinho'); ok('ao reabrir, entra sozinho');
});
