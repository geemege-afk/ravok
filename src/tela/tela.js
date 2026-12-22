const $ = id => document.getElementById(id);
const SALA_DE_TESTE = new URLSearchParams(location.search).get('sala');
let rede = null;

$('nome').value = localStorage.nome ?? '';
$('codigo').value = localStorage.codigo ?? '';
$('criar-codigo').onclick = () => { $('codigo').value = sortearCodigo(); $('erro-codigo').textContent = ''; };
$('codigo').oninput = () => { $('erro-codigo').textContent = ''; };
const recusarCodigo = () => { $('erro-codigo').textContent = 'Esse código não vale. Use um feito pelo botão Criar código, com 12 letras e números, e mande o mesmo para o grupo.'; };
$('form-entrada').onsubmit = e => {
  e.preventDefault();
  const nome = $('nome').value.trim(), codigo = lerCodigo($('codigo').value);
  if (!codigo) { recusarCodigo(); $('codigo').focus(); }
  if (!nome || !codigo) return;
  localStorage.nome = nome;
  localStorage.codigo = codigo;
  localStorage.entrar = 'sim';
  abrirSala();
};

function abrirSala() {
  $('entrada').hidden = true;
  $('sala').hidden = false;
  $('situacao').textContent = 'Entrando na sala';
  rede = new Rede(SALA_DE_TESTE);
  rede.addEventListener('situacao', e => {
    $('situacao').textContent = { dentro: '', fora: 'Sem conexão com a sala. Tentando de novo.', lotada: 'A sala está cheia. Tentando de novo.', semrota: 'Alguém tentou entrar e a internet de um dos dois bloqueou a conexão direta.' }[e.detail];
  });
  rede.addEventListener('pessoas', desenhar);
  rede.addEventListener('situacao', desenhar);
  rede.addEventListener('video', e => { $('video').srcObject = e.detail; $('video').volume = $('volume').value / 100; $('video').play().catch(() => {}); $('video').hidden = false; $('controles').hidden = false; $('aviso').textContent = ''; });
  rede.addEventListener('fimvideo', e => {
    $('video').srcObject = null;
    $('video').hidden = $('controles').hidden = true;
    $('medidas').textContent = '';
    if (document.fullscreenElement) document.exitFullscreen();
    motivo = e.detail ?? '';
  });
  rede.entrar(localStorage.nome, localStorage.codigo);
  desenhar();
}

// Cada pessoa ganha uma cor de jogador. Sai do nome e da lista da sala, então todos veem as mesmas cores.
function cores() {
  const usadas = new Set(), mapa = new Map();
  const todos = [{ id: 'eu', nome: rede.nome }, ...rede.pessoas.values()].sort((a, b) => a.nome < b.nome ? -1 : a.nome > b.nome ? 1 : 0);
  for (const p of todos) {
    let c = [...p.nome].reduce((n, l) => (n * 31 + l.codePointAt(0)) >>> 0, 7) % 6;
    for (let i = 0; i < 6 && usadas.has(c); i++) c = (c + 1) % 6;
    usadas.add(c);
    mapa.set(p.id, 'j' + c);
  }
  return mapa;
}

// Versão nova. O aviso só aparece dentro da janela do app, e nada é baixado antes do clique.
let novidade = null, adiada = '';
function desenharNovidade() {
  const n = novidade;
  $('novidade').hidden = !n || n.fase !== 'baixando' && n.fase !== 'abrindo' && adiada === n.versao;
  if (!n) return;
  const parado = n.fase === 'disponivel' || n.fase === 'erro';
  $('atualizar').hidden = $('depois').hidden = !parado;
  $('atualizar').textContent = n.fase === 'erro' ? 'Tentar de novo' : 'Atualizar e reabrir';
  const texto = {
    disponivel: `Saiu a versão ${n.versao}.` + (rede?.midia ? ' Se atualizar agora, sua transmissão para.' : ''),
    baixando: `Baixando a versão ${n.versao}: ${n.pct}%. O Ravok fecha e abre de novo quando terminar.`,
    abrindo: 'Instalando. O Ravok já abre de novo.',
    erro: 'Não deu para atualizar. Confira a internet e tente de novo.',
  }[n.fase];
  if ($('texto-novidade').textContent !== texto) $('texto-novidade').textContent = texto;
}
const mostrarNovidade = n => { novidade = n; desenharNovidade(); };
ponte.aoAtualizar(mostrarNovidade);
ponte.versaoNova().then(n => { if (n && !novidade) mostrarNovidade(n); });
$('atualizar').onclick = () => { $('atualizar').hidden = $('depois').hidden = true; ponte.atualizar(); };
$('depois').onclick = () => { adiada = novidade.versao; desenharNovidade(); };

let motivo = '';
function desenhar() {
  desenharNovidade();
  if (!rede) return;
  const lista = $('pessoas'), cor = cores(), foco = document.activeElement?.dataset?.id;
  const lugar = (p, estado, assistir) => {
    const li = document.createElement('li'), dentro = document.createElement(assistir ? 'button' : 'div'), nome = document.createElement('strong'), linha = document.createElement('span');
    li.className = cor.get(p.id);
    dentro.className = p.aoVivo ? 'lugar vivo' : 'lugar';
    nome.textContent = nome.title = p.nome;
    linha.textContent = estado;
    dentro.append(nome, linha);
    if (assistir) {
      dentro.dataset.id = p.id;
      dentro.setAttribute('aria-pressed', rede.recebendo?.de === p.id);
      dentro.onclick = assistir;
    }
    li.append(dentro);
    lista.append(li);
    if (foco === p.id) dentro.focus();
  };
  lista.replaceChildren();
  lugar({ id: 'eu', nome: rede.nome, aoVivo: !!rede.midia }, rede.midia ? 'Você, ao vivo' : 'Você');
  const pessoas = [...rede.pessoas.values()].sort((a, b) => b.aoVivo - a.aoVivo || a.nome.localeCompare(b.nome));
  for (const p of pessoas) {
    if (p.aoVivo) lugar(p, rede.recebendo?.de === p.id ? 'Assistindo' : 'Ao vivo, clique para ver', () => { if (rede.recebendo?.de !== p.id) { motivo = ''; rede.assistir(p.id); } });
    else lugar(p, 'Na sala');
  }
  $('compartilhar').textContent = rede.midia ? 'Trocar de tela' : 'Compartilhar tela';
  $('parar').hidden = $('envio').hidden = $('ver-minha').hidden = !rede.midia;
  const querVer = localStorage.previa !== 'nao';
  $('ver-minha').textContent = querVer ? 'Esconder minha tela' : 'Ver minha tela';
  $('minha').hidden = !rede.midia || !querVer;
  $('minha').className = `${cor.get('eu')} ${rede.recebendo ? 'canto' : ''}`;
  $('video').className = cor.get(rede.recebendo?.de) ?? '';
  mostrarPrevia($('minha').hidden ? null : rede.midia);
  if (!$('video').hidden) return;
  $('aviso').textContent = rede.recebendo ? `Conectando com ${rede.pessoas.get(rede.recebendo.de)?.nome}`
    : !$('minha').hidden ? ''
    : motivo || (pessoas.some(p => p.aoVivo) ? 'Clique em quem está ao vivo para assistir.'
      : rede.midia ? 'Sua tela está no ar.' : 'Ninguém está compartilhando. Clique em Compartilhar tela para começar.');
}

// A prévia mostra os mesmos quadros que saem para os outros, a 15 por segundo para não pesar no jogo.
const espelho = document.createElement('video');
espelho.muted = true;
let previaDe = null;
function mostrarPrevia(midia) {
  if (previaDe === midia) return;
  previaDe = midia;
  const tela = $('previa'), g = tela.getContext('2d', { alpha: false });
  g.fillStyle = '#24262d';
  g.fillRect(0, 0, tela.width, tela.height);
  espelho.srcObject = midia && new MediaStream(midia.getVideoTracks());
  if (!midia) return;
  espelho.play().catch(() => {});
  let ultimo = 0;
  const pintar = agora => {
    if (previaDe !== midia) return;
    if (agora - ultimo > 60 && espelho.videoWidth) {
      ultimo = agora;
      const alto = Math.round(tela.width * espelho.videoHeight / espelho.videoWidth);
      if (tela.height !== alto) tela.height = alto;
      g.drawImage(espelho, 0, 0, tela.width, tela.height);
    }
    espelho.requestVideoFrameCallback(pintar);
  };
  espelho.requestVideoFrameCallback(pintar);
}
$('ver-minha').onclick = () => { localStorage.previa = localStorage.previa === 'nao' ? 'sim' : 'nao'; desenhar(); };

$('compartilhar').onclick = async () => {
  $('compartilhar').disabled = true;
  try {
    const fontes = await ponte.fontes();
    $('fontes').replaceChildren(...fontes.map(f => {
      const b = document.createElement('button'), img = new Image(), nome = document.createElement('span');
      img.src = f.imagem; img.alt = '';
      nome.textContent = f.tela ? (fontes.filter(x => x.tela).length > 1 ? f.nome : 'Tela inteira') : f.nome;
      b.dataset.nome = f.nome;
      b.append(img, nome);
      b.onclick = async () => {
        $('seletor').close();
        try { await ponte.escolher(f.id); localStorage.som = $('com-som').checked ? 'sim' : 'nao'; await rede.compartilhar($('com-som').checked); motivo = ''; }
        catch (e) { console.error(e); motivo = `Não deu para capturar "${f.nome}". A janela pode ter sido fechada ou minimizada.`; }
        desenhar();
      };
      return b;
    }));
    $('com-som').checked = localStorage.som !== 'nao';
    $('seletor').showModal();
  } finally { $('compartilhar').disabled = false; }
};
$('cancelar').onclick = () => $('seletor').close();
$('seletor').onclose = () => $('fontes').replaceChildren(); // miniaturas velhas não ficam guardadas
$('parar').onclick = () => rede.pararDeCompartilhar();
$('fechar').onclick = () => { motivo = ''; rede.pararDeAssistir(); };
$('cheia').onclick = () => document.fullscreenElement ? document.exitFullscreen() : $('palco').requestFullscreen();
$('volume').value = localStorage.volume ?? 100;
$('volume').oninput = () => { localStorage.volume = $('volume').value; $('video').volume = $('volume').value / 100; };
$('video').ondblclick = () => $('cheia').click();
document.onfullscreenchange = () => { $('cheia').textContent = document.fullscreenElement ? 'Sair da tela cheia' : 'Tela cheia'; };
$('copiar').onclick = async () => {
  await navigator.clipboard.writeText(localStorage.codigo);
  $('copiar').textContent = 'Código copiado';
  setTimeout(() => { $('copiar').textContent = 'Copiar código'; }, 1500);
};
$('sair').onclick = async () => {
  $('sair').disabled = true;
  delete localStorage.entrar;
  // Recarrega para voltar com outra identidade. Com a mesma, os outros às vezes não veem a pessoa voltar.
  await Promise.race([rede.sair(), new Promise(r => setTimeout(r, 1500))]);
  location.reload();
};

let descanso;
$('palco').onmousemove = () => {
  $('palco').classList.remove('parado');
  clearTimeout(descanso);
  descanso = setTimeout(() => $('palco').classList.toggle('parado', !$('video').hidden), 2500);
};

const n1 = n => n.toFixed(1).replace('.', ',');
// Com a tela parada quase nada é enviado, e "14 fps, 0,0 Mbps" parecia defeito.
const texto = m => `${m.largura ?? 0}×${m.altura ?? 0}, ` + (m.fps < 20 && m.mbps < 0.3 ? 'imagem parada' : `${Math.round(m.fps)} fps, ${n1(m.mbps)} Mbps`);
setInterval(async () => {
  if (!rede) return;
  const r = rede, chegada = await r.medirChegada(), envios = await r.medirEnvio();
  if (r !== rede) return;
  if (chegada) $('medidas').textContent = texto(chegada) + (chegada.idaVolta == null ? '' : `, rede ${Math.round(chegada.idaVolta)} ms`);
  if (r.midia) $('envio').textContent = r.enviando.size
    ? envios.map(m => m.largura ? `${m.nome}: ${texto(m)}${{ bandwidth: ', internet no limite', cpu: ', PC no limite' }[m.limite] ?? ''}` : `${m.nome}: conectando`).join('\n')
    : 'Ninguém assistindo ainda';
}, 1000);

// Código salvo por uma versão antiga pode ter sido inventado. Nesse caso a pessoa troca antes de entrar.
if (localStorage.codigo && !lerCodigo(localStorage.codigo)) recusarCodigo();
else if (localStorage.entrar && localStorage.nome && localStorage.codigo) abrirSala();
