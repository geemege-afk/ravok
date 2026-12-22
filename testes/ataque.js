// Uma pessoa mal-intencionada, com o código, entra na sala e manda lixo. O app tem de seguir funcionando. Janelas ocultas.
const { rodar, entrar, compartilhar, assistir, fonte, js, ate, espera } = require('./comum');
const { nomeDaSala } = require('../src/tela/codigo'), WebSocket = require('ws');
const ok = t => console.log('ok  ' + t), exigir = (v, t) => { if (!v) throw new Error(t); ok(t); };
rodar(async p => {
  await fonte('FONTE-A', 1280, 720);
  const ana = await entrar('Ana', p), bia = await entrar('Bia');
  const alvo = {}, sala = await nomeDaSala('abcd-efgh-jkmn'), ws = new WebSocket(process.env.TDG_SALA);
  await new Promise(r => ws.on('open', r));
  ws.on('message', b => { const m = JSON.parse(b); if (m.t === 'entrou') for (const x of m.pessoas) alvo[x.nome] = x.id; });
  ws.send(JSON.stringify({ t: 'entrar', sala, nome: '<img src=x onerror=xss=1>' }));
  await ate(ana, `$('pessoas').innerText.includes('<img')`, 'intruso aparecer');
  exigir(await js(ana, `!document.querySelector('#pessoas img') && typeof xss==='undefined'`), 'nome com código aparece como texto');
  await compartilhar(ana, 'FONTE-A'); await assistir(bia, 'Ana');
  const para = dados => ws.send(JSON.stringify({ t: 'para', destino: alvo.Ana, dados })), sessao = 'x';
  for (const d of [null, 5, [], {}, { tipo: 'assistir' }, { tipo: 'assistir', sessao: {} }, { tipo: 'assistir', sessao: 'y'.repeat(5000) }]) para(d);
  await espera(400); exigir(await js(ana, `rede.enviando.size===1`), 'pedidos malformados não abrem envio');
  para({ tipo: 'assistir', sessao }); await ate(ana, `rede.enviando.size===2`, 'pedido válido abrir envio');
  for (const d of [{ tipo: 'resposta', sessao, sdp: {} }, { tipo: 'resposta', sessao, sdp: 'lixo' }, { tipo: 'rota', sessao }, { tipo: 'rota', sessao, rota: { candidate: {} } }, { tipo: 'oferta', sessao, sdp: 'v=0' }]) para(d);
  for (let i = 0; i < 500; i++) para({ tipo: 'rota', sessao, rota: { candidate: 'candidate:1 1 udp 1 127.0.0.1 9 typ host', sdpMid: '0', sdpMLineIndex: 0 } });
  await espera(1000);
  exigir(await js(ana, `[...rede.enviando.values()].every(c=>c.rotas.length<=100)`), 'enxurrada de endereços fica limitada');
  const antes = await js(bia, `$('video').currentTime`); await espera(1500);
  exigir(await js(bia, `$('video').currentTime`) > antes + 1, 'quem assiste continua vendo durante o ataque');
  ws.close(); await ate(ana, `rede.enviando.size===1`, 'intruso sair'); ok('saída do intruso limpa o envio dele');
  exigir(await js(ana, `(async()=>{try{await fetch('https://example.com');return false}catch{}
    const s=await new Promise(r=>{const v=[];document.addEventListener('securitypolicyviolation',e=>v.push(e.effectiveDirective));try{new WebSocket('wss://example.com')}catch{};setTimeout(()=>r(v),500)});return s.includes('connect-src')})()`), 'página não fala com endereço fora da lista');
  exigir(await js(ana, `(async()=>{const e=async n=>(await navigator.permissions.query({name:n})).state;return await e('camera')==='denied'&&await e('microphone')==='denied'&&await e('clipboard-write')==='granted'})()`), 'câmera e microfone negados, copiar código liberado');
});
