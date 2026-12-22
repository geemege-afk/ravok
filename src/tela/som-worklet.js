// Fila curta entre o som.exe e a transmissão. Começa com 40 ms de folga e se corrige sozinha:
// folga fora do lugar volta aos poucos (0,5% mais rápido ou mais devagar) e cada falta pede uma folga maior.
const TAM = 48000, INICIO = 1920, FOLGA_MAXIMA = 5760, MAXIMO = 11520, BLOCO = 480, PASSO = 0.005;
registerProcessor('som', class extends AudioWorkletProcessor {
  constructor() {
    super();
    this.fila = new Float32Array(TAM * 2);
    this.ler = this.tem = this.fracao = this.parado = this.medidas = this.semFalta = 0;
    this.passo = 1; this.alvo = INICIO; this.menor = Infinity;
    this.tocando = false;
    this.conta = { entrou: 0, saiu: 0, faltas: 0, cortes: 0 };
    this.port.onmessage = e => {
      if (e.data === 'conta') return this.port.postMessage({ ...this.conta, tem: this.tem, alvo: this.alvo });
      const b = e.data, n = b.length / 2;
      for (let i = 0; i < n; i++) { const k = (this.ler + this.tem + i) % TAM * 2; this.fila[k] = b[i * 2]; this.fila[k + 1] = b[i * 2 + 1]; }
      this.tem += n; this.conta.entrou += n;
      if (this.tem > MAXIMO) { this.conta.cortes++; const fora = this.tem - this.alvo; this.ler = (this.ler + fora) % TAM; this.tem -= fora; }
    };
  }
  // Uma vez por segundo compara a menor folga vista com a desejada.
  regular(n) {
    this.menor = Math.min(this.menor, this.tem);
    if ((this.medidas += n) < TAM) return;
    const certa = this.alvo - BLOCO, erro = this.menor - certa;
    this.passo = Math.abs(erro) > BLOCO ? 1 + Math.sign(erro) * PASSO : 1;
    if ((this.semFalta += this.medidas) > TAM * 120 && this.alvo > INICIO) { this.alvo -= BLOCO; this.semFalta = 0; }
    this.menor = Infinity; this.medidas = 0;
  }
  process(_, [[esq, dir]]) {
    const n = esq.length;
    this.conta.saiu += n;
    if (!this.tocando) {
      this.parado += n;
      if (this.parado > TAM / 2) this.alvo = INICIO; // foi desligado, não faltou
      if (this.tem < this.alvo) return true;
      this.tocando = true; this.parado = this.fracao = this.medidas = 0; this.passo = 1; this.menor = Infinity;
    }
    const fim = this.fracao + this.passo * n;
    if (this.tem < Math.floor(fim) + 2) {
      this.tocando = false; this.conta.faltas++; this.semFalta = 0;
      this.alvo = Math.min(this.alvo + BLOCO * 2, FOLGA_MAXIMA);
      return true;
    }
    for (let i = 0; i < n; i++) {
      const p = this.fracao + this.passo * i, a = Math.floor(p), r = p - a, k = (this.ler + a) % TAM * 2, q = (this.ler + a + 1) % TAM * 2;
      esq[i] = this.fila[k] + (this.fila[q] - this.fila[k]) * r; dir[i] = this.fila[k + 1] + (this.fila[q + 1] - this.fila[k + 1]) * r;
    }
    const inteiros = Math.floor(fim);
    this.fracao = fim - inteiros; this.ler = (this.ler + inteiros) % TAM; this.tem -= inteiros;
    this.regular(n);
    return true;
  }
});
