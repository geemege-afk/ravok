// Sala pela internet, sem servidor nosso. Os PCs se acham por retransmissores públicos (rede Nostr),
// que só veem um resumo do código e dados cifrados com ele. Depois os recados vão direto entre os PCs.
import { joinRoom, getRelaySockets } from 'trystero';
import { retransmissores } from './retransmissores.json';
import { MAX_PESSOAS, limparNome, criarLimite } from './filtro';

globalThis.abrirSalaInternet = ({ sala, codigo, nome, servidoresIce, aoReceber, aoMudar, urls = retransmissores }) => {
  const quarto = joinRoom({ appId: 'ravok-v1', password: codigo, rtcConfig: { iceServers: servidoresIce }, relayConfig: { urls, warnOnRelayFailure: false } }, sala);
  const canal = quarto.makeAction('recado'), conhecidos = new Set(), limite = criarLimite();
  let aoVivo = false, fechada = false, ligada;
  const enviar = (m, target) => canal.send(m, target ? { target } : undefined).catch(e => fechada || console.warn('recado não enviado', e.message));
  quarto.onPeerJoin(({ peerId }) => enviar({ t: 'oi', nome, aoVivo }, peerId));
  quarto.onPeerLeave(({ peerId }) => { limite.esquecer(peerId); if (conhecidos.delete(peerId)) aoReceber({ t: 'saiu', id: peerId }); });
  quarto.onError(e => { if (e.code === 'peer-connect-failed' || e.code === 'handshake-failed') aoMudar('semrota'); });
  canal.onMessage((m, { peerId }) => {
    if (fechada || !m || typeof m !== 'object' || !limite.passa(peerId)) return;
    if (m.t === 'oi') {
      if (!conhecidos.has(peerId) && conhecidos.size >= MAX_PESSOAS) return;
      conhecidos.add(peerId);
      aoReceber({ t: 'chegou', pessoa: { id: peerId, nome: limparNome(m.nome), aoVivo: m.aoVivo === true } });
    } else if (!conhecidos.has(peerId)) return;
    else if (m.t === 'aovivo') aoReceber({ t: 'aovivo', id: peerId, valor: m.valor === true });
    else if (m.t === 'de') aoReceber({ t: 'de', origem: peerId, dados: m.dados });
  });
  const vigiar = () => {
    const agora = Object.values(getRelaySockets()).some(s => s.readyState === 1);
    if (agora !== ligada) aoMudar((ligada = agora) ? 'dentro' : 'fora');
  };
  const vigia = setInterval(vigiar, 1000);
  return {
    mandar(m) {
      if (m.t === 'aovivo') { aoVivo = m.valor; if (conhecidos.size) enviar({ t: 'aovivo', valor: aoVivo }); }
      if (m.t === 'para' && conhecidos.has(m.destino)) enviar({ t: 'de', dados: m.dados }, m.destino);
    },
    fechar() { fechada = true; clearInterval(vigia); return quarto.leave(); },
  };
};
