// Conexão com a sala e vídeo direto entre os PCs.
const QUALIDADE = { largura: 1920, altura: 1080, fps: 60, bitrate: 12_000_000 };
const REDE_ICE = { iceServers: [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }] };

class Rede extends EventTarget {
  // Sem endereço, a sala é pela internet. Com ws://, usa a sala de teste deste PC.
  constructor(endereco) {
    super();
    this.endereco = endereco;
    this.pessoas = new Map();
    this.enviando = new Map(); // quem assiste -> conexão
    this.recebendo = null;
    this.midia = null;
    this.encerrada = false;
  }
  emitir(tipo, detail) { this.dispatchEvent(new CustomEvent(tipo, { detail })); }

  async entrar(nome, codigo) {
    this.nome = nome;
    this.codigo = codigo;
    // O servidor recebe só um resumo, nunca o código do grupo.
    this.sala = await nomeDaSala(codigo);
    if (!this.encerrada) this.conectar();
  }
  conectar() {
    if (!this.endereco) {
      this.internet = abrirSalaInternet({ sala: this.sala, codigo: this.codigo, nome: this.nome, servidoresIce: REDE_ICE.iceServers,
        aoReceber: m => this.receber(m), aoMudar: s => this.emitir('situacao', s) });
      return;
    }
    const ws = this.ws = new WebSocket(this.endereco);
    ws.onopen = () => ws.send(JSON.stringify({ t: 'entrar', sala: this.sala, nome: this.nome }));
    ws.onmessage = e => this.receber(JSON.parse(e.data));
    ws.onclose = () => {
      this.pessoas.clear();
      for (const id of [...this.enviando.keys()]) this.fecharEnvio(id);
      this.pararDeAssistir('A conexão com a sala caiu.');
      if (this.encerrada) return;
      this.emitir('situacao', this.lotada ? 'lotada' : 'fora');
      this.nova = setTimeout(() => this.conectar(), this.lotada ? 15000 : 3000);
    };
  }
  sair() {
    this.encerrada = true;
    clearTimeout(this.nova);
    this.pararDeCompartilhar();
    this.pararDeAssistir();
    this.ws?.close();
    // Dá tempo de o aviso de saída chegar antes de cortar.
    return this.internet?.fechar();
  }
  mandar(m) { if (this.internet) this.internet.mandar(m); else if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }
  para(destino, dados) { this.mandar({ t: 'para', destino, dados }); }

  receber(m) {
    if (m.t === 'cheia') { this.lotada = true; return; }
    if (m.t === 'entrou') {
      this.lotada = false;
      this.id = m.id;
      this.pessoas = new Map(m.pessoas.map(p => [p.id, p]));
      if (this.midia) this.mandar({ t: 'aovivo', valor: true });
      this.emitir('situacao', 'dentro');
    }
    if (m.t === 'chegou') this.pessoas.set(m.pessoa.id, m.pessoa);
    if (m.t === 'saiu') {
      const nome = this.pessoas.get(m.id)?.nome;
      this.pessoas.delete(m.id);
      this.fecharEnvio(m.id);
      if (this.recebendo?.de === m.id) this.pararDeAssistir(`${nome} saiu da sala.`);
    }
    if (m.t === 'aovivo') {
      const p = this.pessoas.get(m.id);
      if (p) p.aoVivo = m.valor;
      if (!m.valor && this.recebendo?.de === m.id) this.pararDeAssistir(`${p?.nome} parou de compartilhar.`);
    }
    if (m.t === 'de') { this.recado(m.origem, m.dados).catch(e => console.error('recado', e)); return; }
    this.emitir('pessoas');
  }

  async recado(de, d) {
    if (!recadoValido(d)) return;
    if (d.tipo === 'assistir') return this.enviarPara(de, d.sessao);
    if (d.tipo === 'parar') return this.enviando.get(de)?.sessao === d.sessao && this.fecharEnvio(de);
    // A sessão descarta recados atrasados de uma conexão que já foi trocada.
    const c = [this.enviando.get(de), this.recebendo?.de === de ? this.recebendo : null].find(x => x?.sessao === d.sessao);
    if (!c) return;
    if (d.tipo === 'oferta' && c === this.recebendo) {
      await c.pc.setRemoteDescription({ type: 'offer', sdp: d.sdp });
      const resposta = await c.pc.createAnswer();
      await c.pc.setLocalDescription({ type: 'answer', sdp: protegerSom(somEstereo(resposta.sdp)) });
      this.para(de, { tipo: 'resposta', sessao: c.sessao, sdp: c.pc.localDescription.sdp });
      await this.soltarRotas(c);
    }
    if (d.tipo === 'resposta' && c !== this.recebendo) {
      await c.pc.setRemoteDescription({ type: 'answer', sdp: comecarRapido(d.sdp) });
      await this.soltarRotas(c);
    }
    if (d.tipo === 'rota') {
      if (c.pc.remoteDescription) await c.pc.addIceCandidate(d.rota);
      else if (c.rotas.length < 100) c.rotas.push(d.rota);
    }
  }
  async soltarRotas(c) { for (const r of c.rotas.splice(0)) await c.pc.addIceCandidate(r); }
  novaConexao(de, sessao) {
    const c = { de, sessao, pc: new RTCPeerConnection(REDE_ICE), rotas: [] };
    c.pc.onicecandidate = e => e.candidate && this.para(de, { tipo: 'rota', sessao, rota: e.candidate.toJSON() });
    return c;
  }

  // Quem compartilha
  async compartilhar(som = false) {
    // Primeiro a captura própria, direto na placa. Se este PC não aceitar, a do Chrome.
    const midia = await this.capturarNaPlaca() ?? await navigator.mediaDevices.getDisplayMedia({
      video: { width: { max: QUALIDADE.largura }, height: { max: QUALIDADE.altura }, frameRate: { ideal: QUALIDADE.fps, max: QUALIDADE.fps } },
      audio: false,
    });
    const [trilha] = midia.getVideoTracks();
    trilha.contentHint = 'motion';
    midia.addTrack(await this.prepararSom());
    if (som) ponte.ligarSom(); else ponte.desligarSom();
    trilha.onended = () => this.midia === midia && this.pararDeCompartilhar();
    const antiga = this.midia;
    this.midia = midia;
    // Trocar de tela mantém quem já está assistindo.
    for (const c of this.enviando.values()) await c.envio.replaceTrack(trilha);
    antiga?.getVideoTracks().forEach(t => t.stop());
    this.mandar({ t: 'aovivo', valor: true });
    this.emitir('pessoas');
  }
  async capturarNaPlaca() {
    const trilha = new MediaStreamTrackGenerator({ kind: 'video' }), escrita = trilha.writable.getWriter();
    const midia = new MediaStream([trilha]);
    let ocupada = 0;
    ponte.aoVer(quadro => {
      // Se a página atrasar, joga fora em vez de acumular atraso.
      if (ocupada > 1 || trilha.readyState !== 'live') return quadro.close();
      ocupada++;
      escrita.write(quadro).catch(() => quadro.close()).finally(() => ocupada--);
    }, () => this.midia === midia && this.pararDeCompartilhar());
    if (await ponte.ligarVideo()) return midia;
    trilha.stop();
    return null;
  }
  // O som chega do som.exe em blocos de 10 ms e vira uma trilha que dura até sair do app.
  async prepararSom() {
    if (this.trilhaSom) return this.trilhaSom;
    const ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive', sinkId: { type: 'none' } });
    await ctx.audioWorklet.addModule('som-worklet.js');
    const no = new AudioWorkletNode(ctx, 'som', { numberOfInputs: 0, outputChannelCount: [2] });
    const saida = new MediaStreamAudioDestinationNode(ctx, { channelCount: 2 });
    no.connect(saida);
    ponte.aoOuvir(bloco => no.port.postMessage(bloco, [bloco.buffer]));
    await ctx.resume();
    this.trilhaSom = saida.stream.getAudioTracks()[0];
    this.trilhaSom.contentHint = 'music';
    return this.trilhaSom;
  }
  pararDeCompartilhar() {
    if (!this.midia) return;
    this.midia.getVideoTracks().forEach(t => t.stop());
    this.midia = null;
    ponte.desligarVideo();
    ponte.desligarSom();
    for (const id of [...this.enviando.keys()]) this.fecharEnvio(id);
    this.mandar({ t: 'aovivo', valor: false });
    this.emitir('pessoas');
  }
  async enviarPara(de, sessao) {
    if (!this.midia || !this.pessoas.has(de) || typeof sessao !== 'string') return;
    this.fecharEnvio(de);
    const c = this.novaConexao(de, sessao);
    this.enviando.set(de, c);
    const via = c.pc.addTransceiver(this.midia.getVideoTracks()[0], {
      direction: 'sendonly', streams: [this.midia],
      sendEncodings: [{ maxBitrate: QUALIDADE.bitrate, maxFramerate: QUALIDADE.fps, priority: 'high', networkPriority: 'high' }],
    });
    c.envio = via.sender;
    const formatos = RTCRtpReceiver.getCapabilities('video').codecs;
    const h264 = formatos.filter(f => /h264/i.test(f.mimeType));
    if (h264.length) via.setCodecPreferences([...h264, ...formatos.filter(f => /rtx/i.test(f.mimeType))]);
    const som = c.pc.addTransceiver(this.midia.getAudioTracks()[0], { direction: 'sendonly', streams: [this.midia], sendEncodings: [{ maxBitrate: 192_000, priority: 'high', networkPriority: 'high' }] });
    som.setCodecPreferences(RTCRtpReceiver.getCapabilities('audio').codecs.filter(f => /opus|red/i.test(f.mimeType)).sort((a, b) => /red/i.test(b.mimeType) - /red/i.test(a.mimeType)));
    c.pc.onconnectionstatechange = () => {
      if (c.pc.connectionState === 'failed' && this.enviando.get(de) === c) this.fecharEnvio(de);
      this.emitir('pessoas');
    };
    await c.pc.setLocalDescription({ type: 'offer', sdp: protegerSom((await c.pc.createOffer()).sdp) });
    const ajuste = c.envio.getParameters();
    ajuste.degradationPreference = 'maintain-resolution';
    await c.envio.setParameters(ajuste);
    this.para(de, { tipo: 'oferta', sessao, sdp: c.pc.localDescription.sdp });
  }
  fecharEnvio(id) {
    const c = this.enviando.get(id);
    if (!c) return;
    this.enviando.delete(id);
    c.pc.close();
    this.emitir('pessoas');
  }

  // Quem assiste
  assistir(id) {
    this.pararDeAssistir();
    const c = this.recebendo = this.novaConexao(id, crypto.randomUUID());
    const falhou = () => this.recebendo === c && this.pararDeAssistir(
      `Não deu para conectar direto com ${this.pessoas.get(id)?.nome}. Tentem trocar a rede de um dos dois, por exemplo usando o 4G.`);
    c.prazo = setTimeout(falhou, 20000);
    c.pc.ontrack = e => this.recebendo === c && e.track.kind === 'video' && this.emitir('video', e.streams[0]);
    c.pc.onconnectionstatechange = () => {
      if (c.pc.connectionState === 'connected') clearTimeout(c.prazo);
      if (c.pc.connectionState === 'failed') falhou();
    };
    this.para(id, { tipo: 'assistir', sessao: c.sessao });
    this.emitir('pessoas');
  }
  pararDeAssistir(motivo) {
    const c = this.recebendo;
    if (!c) return;
    this.recebendo = null;
    clearTimeout(c.prazo);
    this.para(c.de, { tipo: 'parar', sessao: c.sessao });
    c.pc.close();
    this.emitir('fimvideo', motivo);
    this.emitir('pessoas');
  }

  async medirEnvio() {
    return Promise.all([...this.enviando].map(async ([id, c]) => ({ nome: this.pessoas.get(id)?.nome, ...await medir(c, 'outbound-rtp') })));
  }
  async medirChegada() { return this.recebendo && medir(this.recebendo, 'inbound-rtp'); }
}

// Sem isto o Chrome começa em bitrate baixo e a imagem demora a ficar nítida.
function comecarRapido(sdp) {
  return sdp.replace(/^a=fmtp:(\d+) (.*packetization-mode.*)$/gm, `a=fmtp:$1 $2;x-google-start-bitrate=${QUALIDADE.bitrate * 0.7 / 1000}`);
}

// O padrão do Chrome para som é mono e voltado para voz.
function somEstereo(sdp) {
  return sdp.replace(/^a=fmtp:(\d+) (.*useinbandfec.*)$/gm, 'a=fmtp:$1 $2;stereo=1;sprop-stereo=1;maxaveragebitrate=192000');
}

// O recado vem de outra pessoa: só passa o que tem o formato e o tamanho esperados.
function recadoValido(d) {
  const texto = (v, max) => typeof v === 'string' && v.length > 0 && v.length <= max;
  if (!d || typeof d !== 'object' || !texto(d.sessao, 64)) return false;
  if (d.tipo === 'assistir' || d.tipo === 'parar') return true;
  if (d.tipo === 'oferta' || d.tipo === 'resposta') return texto(d.sdp, 100_000);
  return d.tipo === 'rota' && !!d.rota && typeof d.rota === 'object' && typeof d.rota.candidate === 'string' && d.rota.candidate.length <= 1000;
}

// Pacote de som perdido é pedido de novo, como já acontece com o vídeo. Junto com o RED, que repete
// cada trecho no pacote seguinte, evita que o som corte enquanto a imagem segue normal (testes/rede-ruim.js).
function protegerSom(sdp) {
  return sdp.replace(/^a=rtpmap:(\d+) (opus|red)\/48000\/2\r\n/gm, (linha, n) => sdp.includes(`a=rtcp-fb:${n} nack\r\n`) ? linha : `${linha}a=rtcp-fb:${n} nack\r\n`);
}

// Compara com a leitura anterior para dar valores por segundo.
async function medir(c, tipo) {
  let s = null, rota = null, espera = null;
  const tudo = await c.pc.getStats();
  tudo.forEach(r => {
    if (r.type === tipo && r.kind === 'video') s = r;
    if (r.type === 'transport' && r.selectedCandidatePairId) rota = tudo.get(r.selectedCandidatePairId);
  });
  if (!s) return null;
  const antes = c.leitura;
  c.leitura = s;
  if (!antes || s.timestamp <= antes.timestamp) return null;
  const seg = (s.timestamp - antes.timestamp) / 1000, envio = tipo === 'outbound-rtp';
  const quadros = envio ? s.framesEncoded - antes.framesEncoded : s.framesDecoded - antes.framesDecoded;
  if (!envio && quadros) espera = (s.jitterBufferDelay - antes.jitterBufferDelay) / Math.max(1, s.jitterBufferEmittedCount - antes.jitterBufferEmittedCount) * 1000;
  return {
    largura: s.frameWidth, altura: s.frameHeight, fps: quadros / seg,
    mbps: ((envio ? s.bytesSent - antes.bytesSent : s.bytesReceived - antes.bytesReceived) * 8) / seg / 1e6,
    idaVolta: rota?.currentRoundTripTime == null ? null : rota.currentRoundTripTime * 1000, espera,
    limite: s.qualityLimitationReason, naPlaca: envio ? s.powerEfficientEncoder : s.powerEfficientDecoder,
    codificador: s.encoderImplementation ?? s.decoderImplementation,
    msPorQuadro: envio && quadros ? (s.totalEncodeTime - antes.totalEncodeTime) * 1000 / quadros : null,
    perdidos: envio ? null : s.packetsLost - antes.packetsLost,
  };
}
