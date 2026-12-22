// Captura o som dos programas, sem o Discord e sem o próprio app, e escreve
// PCM float estéreo de 48 kHz na saída padrão, em blocos de 10 ms.
//   som.exe tela <pid do app>            todos os programas
//   som.exe janela <hwnd> <pid do app>   só o programa dono da janela
//   som.exe processo <pid> <pid do app> só um processo, para teste
//   som.exe prioridade <pid>...          põe os processos do app na frente do jogo na fila da placa
use std::collections::{HashMap, HashSet, VecDeque};
use std::io::{Read, Write};
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use wasapi::{AudioClient, DeviceEnumerator, Direction, SampleType, StreamMode, WaveFormat, initialize_mta};
use windows::Win32::Foundation::{CloseHandle, HWND};
use windows::Win32::System::Diagnostics::ToolHelp::*;
use windows::Win32::System::Threading::{ABOVE_NORMAL_PRIORITY_CLASS, HIGH_PRIORITY_CLASS, OpenProcess, PROCESS_SET_INFORMATION, SetPriorityClass};
use windows::Win32::System::Threading::{PROCESS_POWER_THROTTLING_CURRENT_VERSION, PROCESS_POWER_THROTTLING_IGNORE_TIMER_RESOLUTION, PROCESS_POWER_THROTTLING_STATE, ProcessPowerThrottling, SetProcessInformation};
use windows::Win32::UI::WindowsAndMessaging::GetWindowThreadProcessId;

type Res<T> = Result<T, Box<dyn std::error::Error>>;
const BLOCO: usize = 960; // 10 ms, dois canais
const RESERVA: usize = BLOCO * 3;
const MAXIMO: usize = BLOCO * 12;
const FORA: [&str; 6] = ["discord.exe", "discordptb.exe", "discordcanary.exe", "discorddevelopment.exe", "vesktop.exe", "ravok.exe"];

struct Processo { pai: u32, nome: String }
type Processos = HashMap<u32, Processo>;

fn processos() -> Res<Processos> {
    let mut lista = HashMap::new();
    unsafe {
        let foto = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0)?;
        let mut p = PROCESSENTRY32W { dwSize: size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        let mut ha = Process32FirstW(foto, &mut p).is_ok();
        while ha {
            let fim = p.szExeFile.iter().position(|c| *c == 0).unwrap_or(p.szExeFile.len());
            lista.insert(p.th32ProcessID, Processo { pai: p.th32ParentProcessID, nome: String::from_utf16_lossy(&p.szExeFile[..fim]).to_lowercase() });
            ha = Process32NextW(foto, &mut p).is_ok();
        }
        let _ = CloseHandle(foto);
    }
    Ok(lista)
}

/// O processo e quem o abriu, do mais próximo ao mais distante.
fn linhagem(lista: &Processos, pid: u32) -> Vec<u32> {
    let (mut atual, mut saida) = (pid, vec![]);
    while atual != 0 && !saida.contains(&atual) && lista.contains_key(&atual) {
        saida.push(atual);
        atual = lista[&atual].pai;
    }
    saida
}

/// Tira quem não deve ir ao ar e quem já entra junto com um processo de cima.
fn escolher(lista: &Processos, com_som: &HashSet<u32>, app: u32) -> HashSet<u32> {
    // O nome do próprio app também fica fora: outra cópia aberta no mesmo PC devolveria o som em eco.
    let meu = lista.get(&app).map(|p| p.nome.as_str());
    let barrado = |pid: &u32| *pid == app || lista.get(pid).is_some_and(|p| FORA.contains(&p.nome.as_str()) || meu == Some(p.nome.as_str()));
    let limpos: HashSet<u32> = com_som.iter().copied().filter(|p| lista.contains_key(p) && !barrado(p) && !linhagem(lista, *p).contains(&app)).collect();
    // A captura leva a árvore inteira: quem abriu o Discord levaria a voz junto.
    let com_barrado: HashSet<u32> = lista.keys().filter(|p| barrado(p)).flat_map(|p| linhagem(lista, *p)).collect();
    limpos.iter().copied().filter(|p| !com_barrado.contains(p) && !linhagem(lista, *p)[1..].iter().any(|a| limpos.contains(a))).collect()
}

fn com_som() -> Res<HashSet<u32>> {
    let mut saida = HashSet::new();
    let saidas = DeviceEnumerator::new()?.get_device_collection(Direction::Render)?;
    for i in 0..saidas.get_nbr_devices()? {
        // Um aparelho com defeito não pode calar os outros.
        let _ = (|| -> Res<()> {
            let sessoes = saidas.get_device_at_index(i)?.get_iaudiosessionmanager()?.get_audiosessionenumerator()?;
            for s in 0..sessoes.get_count()? {
                if let Ok(pid) = sessoes.get_session(s).and_then(|x| x.get_process_id()) { if pid != 0 { saida.insert(pid); } }
            }
            Ok(())
        })();
    }
    Ok(saida)
}

#[derive(Default)]
struct Fonte { fim: AtomicBool, fila: Mutex<VecDeque<f32>>, tocando: AtomicBool }

fn capturar(pid: u32, fonte: &Fonte) -> Res<()> {
    initialize_mta().ok()?;
    let mut cliente = AudioClient::new_application_loopback_client(pid, true)?;
    let formato = WaveFormat::new(32, 32, SampleType::Float, 48000, 2, None);
    cliente.initialize_client(&formato, Direction::Capture, StreamMode::EventsShared { autoconvert: true, buffer_duration_hns: 0 }, None)?;
    let evento = cliente.set_get_eventhandle()?;
    let captura = cliente.get_audiocaptureclient()?;
    let mut bytes = VecDeque::new();
    cliente.start_stream()?;
    while !fonte.fim.load(Relaxed) {
        let _ = evento.wait_for_event(200); // programa em silêncio não avisa
        while captura.get_next_packet_size()?.unwrap_or(0) > 0 { captura.read_from_device_to_deque(&mut bytes)?; }
        let inteiros = bytes.len() / 8 * 8;
        let dados: Vec<u8> = bytes.drain(..inteiros).collect();
        let mut fila = fonte.fila.lock().unwrap();
        fila.extend(dados.chunks_exact(4).map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]])).map(|v| if v.is_finite() { v } else { 0. }));
        let sobra = fila.len().saturating_sub(MAXIMO);
        if sobra > 0 { fila.drain(..sobra + MAXIMO - RESERVA); }
    }
    let _ = cliente.stop_stream();
    Ok(())
}

fn somar(fontes: &HashMap<u32, Arc<Fonte>>) -> [f32; BLOCO] {
    let mut bloco = [0f32; BLOCO];
    for f in fontes.values() {
        let mut fila = f.fila.lock().unwrap();
        if !f.tocando.load(Relaxed) && fila.len() >= RESERVA { f.tocando.store(true, Relaxed); }
        if !f.tocando.load(Relaxed) { continue; }
        if fila.len() < BLOCO { f.tocando.store(false, Relaxed); }
        let n = fila.len().min(BLOCO);
        for (saida, v) in bloco.iter_mut().zip(fila.drain(..n)) { *saida += v; }
    }
    for v in &mut bloco { *v = v.clamp(-1., 1.); }
    bloco
}

#[link(name = "gdi32")]
unsafe extern "system" { fn D3DKMTSetProcessSchedulingPriorityClass(processo: *mut std::ffi::c_void, classe: i32) -> i32; }

/// Mostra "pid processador placa"; na placa, 4 é alta e 3 é acima do normal. O Windows pode negar a alta.
fn dar_prioridade(pid: u32) -> Res<()> {
    unsafe {
        let p = OpenProcess(PROCESS_SET_INFORMATION, false, pid)?;
        let cpu = if SetPriorityClass(p, HIGH_PRIORITY_CLASS).is_ok() { "alta" } else { let _ = SetPriorityClass(p, ABOVE_NORMAL_PRIORITY_CLASS); "acima" };
        let placa = [4, 3].into_iter().find(|c| D3DKMTSetProcessSchedulingPriorityClass(p.0, *c) >= 0).unwrap_or(2);
        println!("{pid} {cpu} {placa}");
        let _ = CloseHandle(p);
    }
    Ok(())
}

/// O Windows 11 deixa impreciso o relógio de programas cobertos por outros, como o app atrás de um jogo.
/// Aí o som da página sai uns 30% mais devagar e corta sem parar. Isto pede o relógio preciso sempre.
fn relogio_preciso(pid: u32) {
    let estado = PROCESS_POWER_THROTTLING_STATE { Version: PROCESS_POWER_THROTTLING_CURRENT_VERSION, ControlMask: PROCESS_POWER_THROTTLING_IGNORE_TIMER_RESOLUTION, StateMask: 0 };
    unsafe {
        if let Ok(p) = OpenProcess(PROCESS_SET_INFORMATION, false, pid) {
            let _ = SetProcessInformation(p, ProcessPowerThrottling, &estado as *const _ as *const _, size_of_val(&estado) as u32);
            let _ = CloseHandle(p);
        }
    }
}

fn main() -> Res<()> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let ajuste: Option<fn(u32) -> Res<()>> = match args.first().map(String::as_str) { Some("prioridade") => Some(dar_prioridade), _ => None };
    if let Some(ajustar) = ajuste {
        for pid in &args[1..] { if let Err(e) = ajustar(pid.parse()?) { eprintln!("{pid}: {e}"); } }
        return Ok(());
    }
    let ler = |i: usize| -> Res<u64> { Ok(args.get(i).ok_or("faltou argumento")?.parse()?) };
    let (janela, app) = match args.first().map(String::as_str) {
        Some("tela") => (None, ler(1)? as u32),
        Some("processo") => (Some(ler(1)? as u32), ler(2)? as u32),
        Some("janela") => {
            let mut pid = 0;
            unsafe { GetWindowThreadProcessId(HWND(ler(1)? as usize as *mut _), Some(&mut pid)) };
            if pid == 0 { return Err("janela fechada".into()); }
            (Some(pid), ler(2)? as u32)
        }
        _ => return Err("uso: som tela <pid> | som janela <hwnd> <pid>".into()),
    };
    initialize_mta().ok()?;
    // Sai junto com o app, mesmo se ele travar.
    std::thread::spawn(|| { let _ = std::io::stdin().read_to_end(&mut vec![]); std::process::exit(0) });

    relogio_preciso(std::process::id());

    let fontes: Arc<Mutex<HashMap<u32, Arc<Fonte>>>> = Default::default();
    let vigia = fontes.clone();
    std::thread::spawn(move || {
        let _ = initialize_mta();
        loop {
            if let Ok(lista) = processos() {
                // Repete porque o app pode abrir processos novos.
                for (&pid, p) in &lista { if pid == app || p.pai == app { relogio_preciso(pid); } }
                let candidatos = match janela { Some(pid) => HashSet::from([pid]), None => com_som().unwrap_or_default() };
                let certos = escolher(&lista, &candidatos, app);
                let mut mapa = vigia.lock().unwrap();
                mapa.retain(|pid, f| { let fica = certos.contains(pid) && !f.fim.load(Relaxed); if !fica { f.fim.store(true, Relaxed); } fica });
                for pid in certos {
                    if mapa.contains_key(&pid) { continue; }
                    let fonte = Arc::new(Fonte::default());
                    mapa.insert(pid, fonte.clone());
                    let nome = lista[&pid].nome.clone();
                    std::thread::spawn(move || {
                        eprintln!("captando {nome}");
                        if let Err(e) = capturar(pid, &fonte) { eprintln!("falhou {nome}: {e}"); }
                        fonte.fim.store(true, Relaxed);
                    });
                }
            }
            std::thread::sleep(Duration::from_secs(1));
        }
    });

    let mut saida = std::io::stdout().lock();
    let mut proximo = Instant::now();
    loop {
        proximo += Duration::from_millis(10);
        match proximo.checked_duration_since(Instant::now()) {
            Some(falta) => std::thread::sleep(falta),
            None if proximo.elapsed() > Duration::from_millis(200) => proximo = Instant::now(), // PC voltou da suspensão
            None => {}
        }
        let bloco = somar(&fontes.lock().unwrap());
        let bytes: Vec<u8> = bloco.iter().flat_map(|v| v.to_le_bytes()).collect();
        saida.write_all(&bytes)?;
        saida.flush()?;
    }
}

#[cfg(test)]
mod testes {
    use super::*;
    fn lista(itens: &[(u32, u32, &str)]) -> Processos { itens.iter().map(|(p, pai, n)| (*p, Processo { pai: *pai, nome: n.to_string() })).collect() }

    #[test]
    fn barra_discord_e_o_app_sem_duplicar_arvores() {
        let l = lista(&[(1, 0, "explorer.exe"), (2, 1, "discord.exe"), (3, 2, "discord.exe"), (4, 1, "steam.exe"), (5, 4, "jogo.exe"), (6, 1, "electron.exe"), (7, 6, "electron.exe"), (8, 1, "spotify.exe"), (9, 3, "chrome.exe")]);
        assert_eq!(escolher(&l, &HashSet::from([3, 4, 5, 7, 8, 9, 99]), 6), HashSet::from([4, 8, 9]));
        assert_eq!(escolher(&l, &HashSet::from([1]), 6), HashSet::new());
    }
    #[test]
    fn soma_espera_reserva_e_limita_volume() {
        let f = Arc::new(Fonte::default());
        let m = HashMap::from([(1, f.clone())]);
        f.fila.lock().unwrap().extend(vec![0.5; BLOCO]);
        assert_eq!(somar(&m)[0], 0.);
        f.fila.lock().unwrap().extend(vec![1.5; BLOCO * 2]);
        assert_eq!((somar(&m)[0], somar(&m)[0]), (0.5, 1.));
    }
}
