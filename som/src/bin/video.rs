// Captura um monitor ou uma janela na placa de vídeo e entrega texturas compartilhadas ao app, em até 1080p60.
//   video.exe tela <x> <y> <pid do app>      monitor que contém o ponto, em pixels reais
//   video.exe janela <hwnd> <pid do app>
// Saída:   textura <id> <largura> <altura> <handle>  |  quadro <id> <microssegundos>
// Entrada: livre <id>, quando o app terminou de usar a textura. Fechar a entrada encerra o programa.
use std::io::{BufRead, Write};
use std::sync::mpsc::{Receiver, channel};
use std::time::{Duration, Instant};
use windows::Graphics::Capture::{Direct3D11CaptureFrame, Direct3D11CaptureFramePool, GraphicsCaptureItem};
use windows::Graphics::DirectX::Direct3D11::IDirect3DDevice;
use windows::Graphics::DirectX::DirectXPixelFormat;
use windows::Graphics::SizeInt32;
use windows::Win32::Foundation::*;
use windows::Win32::Graphics::Direct3D::D3D_DRIVER_TYPE_HARDWARE;
use windows::Win32::Graphics::Direct3D11::*;
use windows::Win32::Graphics::Dxgi::Common::*;
use windows::Win32::Graphics::Dxgi::{IDXGIDevice, IDXGIResource1};
use windows::Win32::Graphics::Gdi::{MONITOR_DEFAULTTONULL, MonitorFromPoint};
use windows::Win32::System::Threading::*;
use windows::Win32::System::WinRT::Direct3D11::{CreateDirect3D11DeviceFromDXGIDevice, IDirect3DDxgiInterfaceAccess};
use windows::Win32::System::WinRT::Graphics::Capture::IGraphicsCaptureItemInterop;
use windows::Win32::System::WinRT::{RO_INIT_MULTITHREADED, RoInitialize};
use windows::Win32::UI::HiDpi::{DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2, SetProcessDpiAwarenessContext};
use windows::core::{Interface, factory};

type Res<T> = Result<T, Box<dyn std::error::Error>>;
const QUADRO: Duration = Duration::from_nanos(16_666_667);
const TEXTURAS: usize = 6;

#[link(name = "gdi32")]
unsafe extern "system" { fn D3DKMTSetProcessSchedulingPriorityClass(processo: *mut std::ffi::c_void, classe: i32) -> i32; }

struct Textura { id: u32, tex: ID3D11Texture2D, vista: ID3D11VideoProcessorOutputView, remoto: HANDLE, livre: bool }

/// Encolhe para caber em 1920x1080 sem deformar. O codificador exige medidas pares.
fn caber(l: i32, a: i32) -> (u32, u32) {
    let f = (1920. / l as f64).min(1080. / a as f64).min(1.);
    (((l as f64 * f / 2.).round() as u32 * 2).max(16), ((a as f64 * f / 2.).round() as u32 * 2).max(16))
}
/// Onde a imagem fica dentro da textura enquanto a janela muda de tamanho.
fn encaixar(l: i32, a: i32, (sl, sa): (u32, u32)) -> RECT {
    let f = (sl as f64 / l as f64).min(sa as f64 / a as f64);
    let (w, h) = ((l as f64 * f).round() as i32, (a as f64 * f).round() as i32);
    let (x, y) = ((sl as i32 - w) / 2, (sa as i32 - h) / 2);
    RECT { left: x, top: y, right: x + w, bottom: y + h }
}

struct Placa { dev: ID3D11Device, ctx: ID3D11DeviceContext, vdev: ID3D11VideoDevice, vctx: ID3D11VideoContext, fim: ID3D11Query, app: HANDLE, proximo: u32 }
struct Saida { tam: (u32, u32), enumerador: ID3D11VideoProcessorEnumerator, proc: ID3D11VideoProcessor, anel: Vec<Textura> }

impl Placa {
    unsafe fn nova(app: HANDLE) -> Res<Self> { unsafe {
        let (mut dev, mut ctx) = (None, None);
        D3D11CreateDevice(None, D3D_DRIVER_TYPE_HARDWARE, HMODULE::default(), D3D11_CREATE_DEVICE_BGRA_SUPPORT | D3D11_CREATE_DEVICE_VIDEO_SUPPORT, None, D3D11_SDK_VERSION, Some(&mut dev), None, Some(&mut ctx))?;
        let (dev, ctx): (ID3D11Device, ID3D11DeviceContext) = (dev.unwrap(), ctx.unwrap());
        let _ = ctx.cast::<ID3D11Multithread>()?.SetMultithreadProtected(true);
        let _ = dev.cast::<IDXGIDevice>()?.SetGPUThreadPriority(7);
        let mut fim = None;
        dev.CreateQuery(&D3D11_QUERY_DESC { Query: D3D11_QUERY_EVENT, MiscFlags: 0 }, Some(&mut fim))?;
        Ok(Self { vdev: dev.cast()?, vctx: ctx.cast()?, dev, ctx, fim: fim.unwrap(), app, proximo: 0 })
    } }

    unsafe fn saida(&mut self, tam: (u32, u32)) -> Res<Saida> { unsafe {
        let taxa = DXGI_RATIONAL { Numerator: 60, Denominator: 1 };
        let enumerador = self.vdev.CreateVideoProcessorEnumerator(&D3D11_VIDEO_PROCESSOR_CONTENT_DESC { InputFrameFormat: D3D11_VIDEO_FRAME_FORMAT_PROGRESSIVE, InputFrameRate: taxa, InputWidth: tam.0, InputHeight: tam.1, OutputFrameRate: taxa, OutputWidth: tam.0, OutputHeight: tam.1, Usage: D3D11_VIDEO_USAGE_OPTIMAL_QUALITY })?;
        let proc = self.vdev.CreateVideoProcessor(&enumerador, 0)?;
        self.vctx.VideoProcessorSetStreamAutoProcessingMode(&proc, 0, false);
        let mut anel = vec![];
        for _ in 0..TEXTURAS {
            let desc = D3D11_TEXTURE2D_DESC { Width: tam.0, Height: tam.1, MipLevels: 1, ArraySize: 1, Format: DXGI_FORMAT_B8G8R8A8_UNORM, SampleDesc: DXGI_SAMPLE_DESC { Count: 1, Quality: 0 }, Usage: D3D11_USAGE_DEFAULT,
                BindFlags: (D3D11_BIND_RENDER_TARGET.0 | D3D11_BIND_SHADER_RESOURCE.0) as u32, CPUAccessFlags: 0, MiscFlags: (D3D11_RESOURCE_MISC_SHARED.0 | D3D11_RESOURCE_MISC_SHARED_NTHANDLE.0) as u32 };
            let (mut tex, mut vista) = (None, None);
            self.dev.CreateTexture2D(&desc, None, Some(&mut tex))?;
            let tex = tex.unwrap();
            self.vdev.CreateVideoProcessorOutputView(&tex, &enumerador, &D3D11_VIDEO_PROCESSOR_OUTPUT_VIEW_DESC { ViewDimension: D3D11_VPOV_DIMENSION_TEXTURE2D, ..Default::default() }, Some(&mut vista))?;
            let local = tex.cast::<IDXGIResource1>()?.CreateSharedHandle(None, 0x80000001, None)?; // leitura e escrita
            let mut remoto = HANDLE::default();
            DuplicateHandle(GetCurrentProcess(), local, self.app, &mut remoto, 0, false, DUPLICATE_SAME_ACCESS | DUPLICATE_CLOSE_SOURCE)?;
            self.proximo += 1;
            println!("textura {} {} {} {}", self.proximo, tam.0, tam.1, remoto.0 as usize);
            anel.push(Textura { id: self.proximo, tex, vista: vista.unwrap(), remoto, livre: true });
        }
        Ok(Saida { tam, enumerador, proc, anel })
    } }

    unsafe fn copiar(&self, s: &Saida, i: usize, origem: &ID3D11Texture2D, l: i32, a: i32) -> Res<()> { unsafe {
        let mut entrada = None;
        self.vdev.CreateVideoProcessorInputView(origem, &s.enumerador, &D3D11_VIDEO_PROCESSOR_INPUT_VIEW_DESC { FourCC: 0, ViewDimension: D3D11_VPIV_DIMENSION_TEXTURE2D, ..Default::default() }, Some(&mut entrada))?;
        self.vctx.VideoProcessorSetStreamSourceRect(&s.proc, 0, true, Some(&RECT { left: 0, top: 0, right: l, bottom: a }));
        self.vctx.VideoProcessorSetStreamDestRect(&s.proc, 0, true, Some(&encaixar(l, a, s.tam)));
        let mut fluxo = D3D11_VIDEO_PROCESSOR_STREAM { Enable: true.into(), pInputSurface: std::mem::ManuallyDrop::new(entrada), ..Default::default() };
        let r = self.vctx.VideoProcessorBlt(&s.proc, &s.anel[i].vista, 0, std::slice::from_ref(&fluxo));
        std::mem::ManuallyDrop::drop(&mut fluxo.pInputSurface);
        r?;
        // O app só pode ler depois que a placa terminou de escrever.
        self.ctx.End(&self.fim);
        self.ctx.Flush();
        let comeco = Instant::now();
        let mut pronto = 0u32;
        while self.ctx.GetData(&self.fim, Some((&raw mut pronto).cast()), 4, 0).is_err() || pronto == 0 {
            if comeco.elapsed() > Duration::from_secs(2) { return Err("a placa não respondeu".into()); }
            std::thread::sleep(Duration::from_micros(300));
        }
        Ok(())
    } }
}

fn livres(anel: &mut [Textura], rx: &Receiver<u32>) { for id in rx.try_iter() { if let Some(t) = anel.iter_mut().find(|t| t.id == id) { t.livre = true; } } }

fn main() -> Res<()> { unsafe {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let n = |i: usize| -> Res<i64> { Ok(args.get(i).ok_or("faltou argumento")?.parse()?) };
    let _ = SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    RoInitialize(RO_INIT_MULTITHREADED)?;
    // Passa na frente do jogo só na hora de copiar o quadro, que é um trabalho curto.
    let eu = GetCurrentProcess();
    let _ = SetPriorityClass(eu, HIGH_PRIORITY_CLASS);
    let classe = [4, 3].into_iter().find(|c| D3DKMTSetProcessSchedulingPriorityClass(eu.0, *c) >= 0).unwrap_or(2);
    let relogio = PROCESS_POWER_THROTTLING_STATE { Version: PROCESS_POWER_THROTTLING_CURRENT_VERSION, ControlMask: PROCESS_POWER_THROTTLING_EXECUTION_SPEED | PROCESS_POWER_THROTTLING_IGNORE_TIMER_RESOLUTION, StateMask: 0 };
    let _ = SetProcessInformation(eu, ProcessPowerThrottling, (&raw const relogio).cast(), size_of_val(&relogio) as u32);

    let interop = factory::<GraphicsCaptureItem, IGraphicsCaptureItemInterop>()?;
    let (item, app): (GraphicsCaptureItem, u32) = match args.first().map(String::as_str) {
        Some("tela") => {
            let m = MonitorFromPoint(POINT { x: n(1)? as i32, y: n(2)? as i32 }, MONITOR_DEFAULTTONULL);
            if m.is_invalid() { return Err("monitor não encontrado".into()); }
            (interop.CreateForMonitor(m)?, n(3)? as u32)
        }
        Some("janela") => (interop.CreateForWindow(HWND(n(1)? as usize as *mut _))?, n(2)? as u32),
        _ => return Err("uso: video tela <x> <y> <pid> | video janela <hwnd> <pid>".into()),
    };
    let app = OpenProcess(PROCESS_DUP_HANDLE, false, app)?;
    let mut placa = Placa::nova(app)?;
    let winrt: IDirect3DDevice = CreateDirect3D11DeviceFromDXGIDevice(&placa.dev.cast::<IDXGIDevice>()?)?.cast()?;
    let mut tam = item.Size()?;
    let formato = DirectXPixelFormat::B8G8R8A8UIntNormalized;
    let fila = Direct3D11CaptureFramePool::CreateFreeThreaded(&winrt, formato, 3, tam)?;
    let sessao = fila.CreateCaptureSession(&item)?;
    let _ = sessao.SetIsBorderRequired(false);
    // O padrão do Windows é um quadro a cada 16,7 ms, o que em 144 Hz vira um a cada três: 48 fps.
    // Windows antigo não tem este ajuste e segue com o padrão.
    let intervalo = sessao.SetMinUpdateInterval(windows::Foundation::TimeSpan { Duration: 10_000 }); // 1 ms
    eprintln!("intervalo livre: {}", intervalo.is_ok());
    let (fechou, aviso) = channel();
    item.Closed(&windows::Foundation::TypedEventHandler::new(move |_, _| { let _ = fechou.send(()); Ok(()) }))?;

    let (tx, rx) = channel();
    std::thread::spawn(move || {
        for l in std::io::stdin().lock().lines().map_while(Result::ok) { if let Some(id) = l.strip_prefix("livre ").and_then(|v| v.trim().parse().ok()) { let _ = tx.send(id); } }
        std::process::exit(0);
    });
    eprintln!("prioridade na placa {classe}, origem {}x{}", tam.Width, tam.Height);
    let mut saida = placa.saida(caber(tam.Width, tam.Height))?;
    let mut velhas: Vec<(Instant, Vec<Textura>)> = vec![];
    let relogio = CreateWaitableTimerExW(None, None, CREATE_WAITABLE_TIMER_HIGH_RESOLUTION, TIMER_ALL_ACCESS.0)?;
    sessao.StartCapture()?;

    let inicio = Instant::now();
    let (mut proximo, mut enviado, mut mudou) = (inicio, inicio, None::<Instant>);
    let mut ultimo: Option<Direct3D11CaptureFrame> = None;
    let mut fora = std::io::stdout();
    // Quantos quadros o Windows entregou; ajuda a saber se a perda é da captura ou da própria tela.
    let (mut chegaram, mut conta) = (0u32, inicio);
    while aviso.try_recv().is_err() {
        proximo += QUADRO;
        let agora = Instant::now();
        if proximo > agora {
            SetWaitableTimer(relogio, &-((proximo - agora).as_nanos() as i64 / 100), 0, None, None, false)?;
            WaitForSingleObject(relogio, 100);
        } else if agora - proximo > QUADRO { proximo = agora; }

        livres(&mut saida.anel, &rx);
        if conta.elapsed() >= Duration::from_secs(2) { eprintln!("origem {:.0} fps", chegaram as f64 / conta.elapsed().as_secs_f64()); chegaram = 0; conta = Instant::now(); }
        velhas.retain(|(t, v)| { let fica = t.elapsed() < Duration::from_secs(3); if !fica { for x in v { let _ = DuplicateHandle(app, x.remoto, HANDLE::default(), std::ptr::null_mut(), 0, false, DUPLICATE_CLOSE_SOURCE); } } fica });
        // Fica só com o quadro mais novo; os outros voltam para a fila.
        let mut novo = false;
        while let Ok(q) = fila.TryGetNextFrame() { if let Some(v) = ultimo.replace(q) { let _ = v.Close(); } novo = true; chegaram += 1; }
        let Some(q) = &ultimo else { continue };
        // Tela parada: repete de vez em quando, para quem acabou de entrar receber imagem.
        if !novo && enviado.elapsed() < Duration::from_millis(100) { continue; }
        let c = q.ContentSize()?;
        if c.Width < 2 || c.Height < 2 { continue; }
        if (c.Width, c.Height) != (tam.Width, tam.Height) {
            tam = SizeInt32 { Width: c.Width, Height: c.Height };
            mudou = Some(Instant::now());
            if let Some(v) = ultimo.take() { let _ = v.Close(); }
            fila.Recreate(&winrt, formato, 3, tam)?;
            continue;
        }
        if mudou.is_some_and(|t| t.elapsed() > Duration::from_millis(500)) {
            mudou = None;
            let quer = caber(tam.Width, tam.Height);
            if quer != saida.tam { let velha = std::mem::replace(&mut saida, placa.saida(quer)?); velhas.push((Instant::now(), velha.anel)); }
        }
        let Some(i) = saida.anel.iter().position(|t| t.livre) else { continue };
        let origem: ID3D11Texture2D = q.Surface()?.cast::<IDirect3DDxgiInterfaceAccess>()?.GetInterface()?;
        placa.copiar(&saida, i, &origem, tam.Width, tam.Height)?;
        saida.anel[i].livre = false;
        enviado = Instant::now();
        writeln!(fora, "quadro {} {}", saida.anel[i].id, inicio.elapsed().as_micros())?;
        fora.flush()?;
        let _ = &saida.anel[i].tex;
    }
    Ok(())
} }

#[cfg(test)]
mod testes {
    use super::*;
    #[test]
    fn reduz_sem_deformar_e_com_medidas_pares() {
        assert_eq!(caber(1920, 1080), (1920, 1080));
        assert_eq!(caber(2560, 1440), (1920, 1080));
        assert_eq!(caber(3440, 1440), (1920, 804));
        assert_eq!(caber(801, 601), (802, 602));
        let r = encaixar(1000, 1000, (1920, 1080));
        assert_eq!((r.left, r.top, r.right, r.bottom), (420, 0, 1500, 1080));
    }
}
