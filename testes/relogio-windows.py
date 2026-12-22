# Muda como o Windows trata o relogio fino de processos: "lento" imita um programa coberto por um jogo, "certo" pede precisao sempre, "padrao" devolve ao Windows.
import ctypes as C, ctypes.wintypes as W, sys
k = C.WinDLL('kernel32', use_last_error=True); k.OpenProcess.restype = W.HANDLE
class T(C.Structure): _fields_ = [('v', W.ULONG), ('controle', W.ULONG), ('estado', W.ULONG)]
k.SetProcessInformation.argtypes = [W.HANDLE, C.c_int, C.c_void_p, W.DWORD]; k.CloseHandle.argtypes = [W.HANDLE]
c, e = {'lento': (4, 4), 'certo': (4, 0), 'padrao': (0, 0)}[sys.argv[1]]
for pid in map(int, sys.argv[2:]):
    h = k.OpenProcess(0x0200, False, pid); t = T(1, c, e)
    print(pid, bool(h and k.SetProcessInformation(h, 4, C.byref(t), C.sizeof(t)))); h and k.CloseHandle(h)
