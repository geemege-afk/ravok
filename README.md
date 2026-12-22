# Ravok

![Ravok](marca/assinatura.png)

App para Windows que compartilha a tela em até 1080p60, com som, direto entre os PCs.

## Usar

1. Cada pessoa baixa e abre o [Instalar-Ravok.exe](https://github.com/geemege-afk/ravok/releases/latest/download/Instalar-Ravok.exe). O instalador não tem assinatura paga, então o Windows pode mostrar um aviso: clique em "Mais informações" e em "Executar assim mesmo".
2. Uma pessoa clica em "Criar código" e manda o código para as outras. Quem tem o código entra na sala e pode assistir. Só valem códigos criados pelo botão.
3. Todos precisam da mesma versão: da 0.1.2 em diante, o app não encontra quem ficou na 0.1.1.
4. Da 0.1.4 em diante, o app mostra um aviso quando sai versão nova. Um clique em "Atualizar e reabrir" baixa, instala e abre de novo.
5. Quem quer mostrar clica em "Compartilhar tela". Quem quer ver clica no nome da pessoa.

O vídeo sai uma vez para cada pessoa que assiste, com no mínimo 6 Mbps de upload por pessoa e até 12.

## Como funciona

- `internet/`: os PCs se acham por servidores públicos da rede Nostr, que recebem só um resumo do código e dados cifrados com ele.
- `som/src/bin/video.rs`: captura a tela na placa de vídeo. Se falhar, o app usa a captura do Chrome.
- `som/src/main.rs`: captura o som dos programas, menos o Discord e o próprio app.
- `src/atualizar.js`: lê o `versao.json` da última versão no GitHub e só instala se o arquivo baixado tiver o tamanho e o SHA-256 informados ali.
- `sinal/`: sala local, usada só nos testes.

## Desenvolver

    npm install
    npm run dois            duas cópias neste PC
    npm run instalador      precisa do Rust instalado

## Publicar

Aumente a versão no `package.json`, rode `npm run instalador` e anexe à versão `vX.Y.Z` do GitHub os dois arquivos de `instalador/`: `Instalar-Ravok.exe` e `versao.json`. Sem o segundo, ninguém recebe o aviso.

## Testar

Precisa de um segundo monitor. As janelas de teste só aparecem nele.

    npm test                salas
    npm run test:app        app completo
    npm run test:internet   sala pela internet
    npm run test:entrada    código do grupo na tela de entrada
    npm run test:atualizar  aviso de versão nova
    npm run test:ataque     pessoa mal-intencionada dentro da sala
    python testes/pacote.py programa montado, sem mostrar janelas
    npm run test:som        toca dois tons baixos e captura o monitor principal
    electron testes/carga.js   jogo falso pesado em tela cheia no monitor principal

## Não testado

- Duas redes diferentes. Sem servidor pago de repasse, algumas redes podem bloquear a conexão direta.
- Upload fraco e placas AMD ou Intel.
