// Ponto de encontro das salas. Só repassa os dados de conexão, o vídeo nunca passa por aqui.
const { WebSocketServer } = require('ws');
const { randomUUID } = require('node:crypto');

const MAX_PESSOAS = 12;
const MAX_MENSAGEM = 64 * 1024;

function iniciar({ porta = 4700, host = '127.0.0.1' } = {}) {
  const salas = new Map(); // hash do código -> Map(id -> pessoa)
  const servidor = new WebSocketServer({ port: porta, host, maxPayload: MAX_MENSAGEM });

  const enviar = (ws, msg) => ws.readyState === 1 && ws.send(JSON.stringify(msg));
  const publico = ({ id, nome, aoVivo }) => ({ id, nome, aoVivo });

  servidor.on('connection', ws => {
    let sala = null, chave = null, eu = null;
    ws.vivo = true;
    ws.on('pong', () => { ws.vivo = true; });
    ws.on('error', () => {});
    const avisar = msg => { for (const p of sala.values()) if (p.id !== eu.id) enviar(p.ws, msg); };

    ws.on('message', bruto => {
      let m;
      try { m = JSON.parse(bruto); } catch { return ws.close(1003); }
      if (!m || typeof m !== 'object') return ws.close(1003);

      if (!eu) {
        const nome = typeof m.nome === 'string' ? m.nome.trim().slice(0, 30) : '';
        if (m.t !== 'entrar' || !nome || !/^[0-9a-f]{64}$/.test(m.sala)) return ws.close(1008);
        chave = m.sala;
        sala = salas.get(chave) ?? new Map();
        if (sala.size >= MAX_PESSOAS) { enviar(ws, { t: 'cheia' }); return ws.close(1013); }
        salas.set(chave, sala);
        eu = { id: randomUUID(), nome, aoVivo: false, ws };
        enviar(ws, { t: 'entrou', id: eu.id, pessoas: [...sala.values()].map(publico) });
        sala.set(eu.id, eu);
        return avisar({ t: 'chegou', pessoa: publico(eu) });
      }
      if (m.t === 'aovivo') {
        eu.aoVivo = m.valor === true;
        return avisar({ t: 'aovivo', id: eu.id, valor: eu.aoVivo });
      }
      if (m.t === 'para') {
        const alvo = sala.get(m.destino);
        if (alvo) enviar(alvo.ws, { t: 'de', origem: eu.id, dados: m.dados });
      }
    });

    ws.on('close', () => {
      if (!eu) return;
      sala.delete(eu.id);
      avisar({ t: 'saiu', id: eu.id });
      if (!sala.size && salas.get(chave) === sala) salas.delete(chave);
    });
  });

  // Quem perde a internet sem avisar sai da lista em até 30 segundos.
  const ronda = setInterval(() => {
    for (const ws of servidor.clients) {
      if (!ws.vivo) { ws.terminate(); continue; }
      ws.vivo = false; ws.ping();
    }
  }, 15000);
  servidor.on('close', () => clearInterval(ronda));

  return new Promise((ok, erro) => {
    servidor.once('listening', () => ok({
      porta: servidor.address().port, salas,
      fechar: () => new Promise(r => { for (const c of servidor.clients) c.terminate(); servidor.close(r); }),
    }));
    servidor.once('error', erro);
  });
}

module.exports = { iniciar, MAX_PESSOAS };

if (require.main === module) {
  iniciar({ porta: Number(process.env.PORTA) || 4700 })
    .then(s => console.log(`Salas em ws://127.0.0.1:${s.porta}`))
    .catch(e => { console.error(e.message); process.exit(1); });
}
