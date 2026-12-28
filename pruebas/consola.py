"""What the plugin has written and called inside the running Steam. Reads only.   py -X utf8 pruebas/consola.py"""
import ctypes, json, os, struct
from motor import pack, unpack
NAME = 'local.bibliotecas'


class Channel:
    def __init__(self):
        ws = self.ws = ctypes.WinDLL('ws2_32'); ws.WSAStartup(0x202, ctypes.create_string_buffer(512)); ws.socket.restype = ctypes.c_size_t
        self.s = ctypes.c_size_t(ws.socket(1, 1, 0)); a = struct.pack('<H108s', 1, os.path.join(os.environ['TEMP'], 'millennium-mep.sock').encode())
        timeout = ctypes.c_int(4000); ws.setsockopt(self.s, 0xffff, 0x1006, ctypes.byref(timeout), 4)
        assert ws.connect(self.s, a, len(a)) == 0, 'Steam con Millennium no responde'
    def receive(self, n):
        out = b''
        while len(out) < n:
            b = ctypes.create_string_buffer(n - len(out)); r = self.ws.recv(self.s, b, n - len(out), 0)
            if r <= 0: raise EOFError
            out += b.raw[:r]
        return out
    def ask(self, method, **params):
        d = pack(dict(id=method, method=method, params=params)); d = struct.pack('<I', len(d)) + d; self.ws.send(self.s, d, len(d), 0)
        while True:
            m = unpack(self.receive(struct.unpack('<I', self.receive(4))[0]))
            if m.get('id') == method: return m.get('error') or m['result']


if __name__ == '__main__':
    for method, params in (('plugin.status', dict(name=NAME)), ('plugin.logs', dict(name=NAME)), ('plugin.console', dict(name=NAME)), ('runtime.exceptions', dict(plugin=NAME)), ('plugin.ffi', dict(name=NAME)), ('plugin.config.get_all', dict(name=NAME))):
        try: r = Channel().ask(method, **params)
        except Exception as e: r = repr(e)
        if method == 'plugin.ffi': r = [{k: c.get(k) for k in ('method', 'duration_ms')} for c in r.get('calls', [])][-40:]  # sin argumentos: pueden llevar claves
        print('==', method); print(json.dumps(r, ensure_ascii=False)[:2600])
