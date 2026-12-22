// Fila curta entre o som.exe e a transmissão: começa com 40 ms e nunca passa de 160 ms de atraso.
const TAM = 48000, INICIO = 1920, MAXIMO = 7680;
registerProcessor('som', class extends AudioWorkletProcessor {
  constructor() {
    super();
    this.fila = new Float32Array(TAM * 2);
    this.ler = this.tem = 0;
    this.tocando = false;
    this.port.onmessage = e => {
      const b = e.data, n = b.length / 2;
      for (let i = 0; i < n; i++) { const k = (this.ler + this.tem + i) % TAM * 2; this.fila[k] = b[i * 2]; this.fila[k + 1] = b[i * 2 + 1]; }
      this.tem += n;
      if (this.tem > MAXIMO) { const fora = this.tem - INICIO; this.ler = (this.ler + fora) % TAM; this.tem -= fora; }
    };
  }
  process(_, [[esq, dir]]) {
    if (!this.tocando && this.tem >= INICIO) this.tocando = true;
    if (this.tocando && this.tem < esq.length) this.tocando = false;
    if (this.tocando) {
      for (let i = 0; i < esq.length; i++) { const k = (this.ler + i) % TAM * 2; esq[i] = this.fila[k]; dir[i] = this.fila[k + 1]; }
      this.ler = (this.ler + esq.length) % TAM;
      this.tem -= esq.length;
    }
    return true;
  }
});
