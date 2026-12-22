const $ = id => document.getElementById(id);
const SALA_DE_TESTE = new URLSearchParams(location.search).get('sala');
let rede = null;

$('nome').value = localStorage.nome ?? '';
$('codigo').value = localStorage.codigo ?? '';
$('criar-codigo').onclick = () => {
  const letras = 'abcdefghjkmnpqrstuvwxyz23456789';
  const sorteio = crypto.getRandomValues(new Uint32Array(12));
  $('codigo').value = [...sorteio].map((n, i) => (i && i % 4 === 0 ? '-' : '') + letras[n % letras.length]).join('');
};
$('form-entrada').onsubmit = e => {
  e.preventDefault();
  const nome = $('nome').value.trim(), codigo = $('codigo').value.trim();
  if (!nome || codigo.length < 8) return;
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

let motivo = '';
function desenhar() {
  const lista = $('pessoas');
  const foco = document.activeElement?.dataset?.id;
  lista.replaceChildren();
  const eu = document.createElement('li');
  eu.textContent = `${rede.nome} (você)`;
  if (rede.midia) eu.className = 'vivo';
  lista.append(eu);
  const pessoas = [...rede.pessoas.values()].sort((a, b) => b.aoVivo - a.aoVivo || a.nome.localeCompare(b.nome));
  for (const p of pessoas) {
    const li = document.createElement('li');
    if (p.aoVivo) {
      const b = document.createElement('button'), nome = document.createElement('strong'), estado = document.createElement('span');
      const assistindo = rede.recebendo?.de === p.id;
      nome.textContent = p.nome;
      estado.textContent = assistindo ? 'Assistindo' : 'Ao vivo';
      estado.className = 'vivo';
      b.dataset.id = p.id;
      b.setAttribute('aria-pressed', assistindo);
      b.append(nome, estado);
      b.onclick = () => { if (rede.recebendo?.de !== p.id) { motivo = ''; rede.assistir(p.id); } };
      li.append(b);
    } else li.textContent = p.nome;
    lista.append(li);
    if (foco === p.id) li.firstChild.focus?.();
  }
  $('compartilhar').textContent = rede.midia ? 'Trocar de tela' : 'Compartilhar tela';
  $('parar').hidden = !rede.midia;
  $('envio').hidden = !rede.midia;
  if (!$('video').hidden) return;
  $('aviso').textContent = rede.recebendo ? `Conectando com ${rede.pessoas.get(rede.recebendo.de)?.nome}`
    : motivo || (pessoas.some(p => p.aoVivo) ? 'Escolha ao lado quem você quer assistir.'
      : rede.midia ? 'Sua tela está no ar.' : 'Ninguém está compartilhando. Clique em Compartilhar tela para começar.');
}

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
const texto = m => `${m.largura ?? 0}×${m.altura ?? 0}, ${Math.round(m.fps)} fps, ${n1(m.mbps)} Mbps`;
setInterval(async () => {
  if (!rede) return;
  const r = rede, chegada = await r.medirChegada(), envios = await r.medirEnvio();
  if (r !== rede) return;
  if (chegada) $('medidas').textContent = texto(chegada) + (chegada.idaVolta == null ? '' : `, rede ${Math.round(chegada.idaVolta)} ms`);
  if (r.midia) $('envio').textContent = r.enviando.size
    ? envios.map(m => m.largura ? `${m.nome}: ${texto(m)}${{ bandwidth: ', internet no limite', cpu: ', PC no limite' }[m.limite] ?? ''}` : `${m.nome}: conectando`).join('\n')
    : 'Ninguém assistindo ainda';
}, 1000);

if (localStorage.entrar && localStorage.nome && localStorage.codigo) abrirSala();
