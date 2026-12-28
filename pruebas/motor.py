"""Runs the packaged plugin in Millennium's own Lua engine, with this script in the place of Steam.

    py -X utf8 pruebas/motor.py            the real library of this computer
"""
import ctypes, json, os, struct, subprocess, sys, tempfile, time
HOST = r'C:\Program Files (x86)\Steam\millennium\bin\millennium.luavm64.exe'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def pack(v):
    if v is None: return b'\xc0'
    if v is True: return b'\xc3'
    if v is False: return b'\xc2'
    if isinstance(v, int): return b'\xd3' + struct.pack('>q', v)
    if isinstance(v, float): return b'\xcb' + struct.pack('>d', v)
    if isinstance(v, str): v = v.encode(); return b'\xdb' + struct.pack('>I', len(v)) + v
    if isinstance(v, list): return b'\xdd' + struct.pack('>I', len(v)) + b''.join(map(pack, v))
    return b'\xdf' + struct.pack('>I', len(v)) + b''.join(pack(k) + pack(x) for k, x in v.items())


def unpack(b):
    def go(p):
        c = b[p]; p += 1
        text = lambda n, p: (b[p:p + n].decode('utf8'), p + n)
        def many(n, p, pairs):
            out = []
            for _ in range(n * (2 if pairs else 1)): x, p = go(p); out.append(x)
            return (dict(zip(out[::2], out[1::2])) if pairs else out), p
        if c < 0x80: return c, p
        if c < 0x90: return many(c & 15, p, True)
        if c < 0xa0: return many(c & 15, p, False)
        if c < 0xc0: return text(c & 31, p)
        if c in (0xc0, 0xc2, 0xc3): return {0xc0: None, 0xc2: False, 0xc3: True}[c], p
        if c >= 0xe0: return c - 256, p
        f = {0xca: '>f', 0xcb: '>d', 0xcc: '>B', 0xcd: '>H', 0xce: '>I', 0xcf: '>Q', 0xd0: '>b', 0xd1: '>h', 0xd2: '>i', 0xd3: '>q',
             0xd9: '>B', 0xda: '>H', 0xdb: '>I', 0xdc: '>H', 0xdd: '>I', 0xde: '>H', 0xdf: '>I'}[c]
        n = struct.unpack_from(f, b, p)[0]; p += struct.calcsize(f)
        if c in (0xd9, 0xda, 0xdb): return text(n, p)
        if c >= 0xdc: return many(n, p, c >= 0xde)
        return n, p
    return go(0)[0]


class Engine:
    def __init__(self, star, env=None):
        self.config, self.logs, self.ready = {}, [], False
        ws = self.ws = ctypes.WinDLL('ws2_32'); ws.WSAStartup(0x202, ctypes.create_string_buffer(512))
        for n in ('socket', 'accept'): getattr(ws, n).restype = ctypes.c_size_t
        listener = ctypes.c_size_t(ws.socket(1, 1, 0)); self.path = tempfile.mktemp(suffix='.sock', prefix='bib')
        address = struct.pack('<H108s', 1, self.path.encode())
        assert ws.bind(listener, address, len(address)) == 0 and ws.listen(listener, 1) == 0
        self.process = subprocess.Popen([HOST, self.path], env={**os.environ, **(env or {})}, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        self.s = ctypes.c_size_t(ws.accept(listener, None, None)); ws.closesocket(listener); self.next = 0
        self.call('init', dict(plugin_name='local.bibliotecas', plugin_format=self.star_format(), backend_file=star, backend_entry='backend/main.lua',
                               backend_dir='', steam_path=r'C:\Program Files (x86)\Steam', crash_dump_dir=tempfile.gettempdir(), steam_pid=os.getpid()))
    @staticmethod
    def star_format(): return int(os.environ.get('STAR_FORMAT', '1'))
    def receive(self, n):
        out = b''
        while len(out) < n:
            part = ctypes.create_string_buffer(n - len(out)); r = self.ws.recv(self.s, part, n - len(out), 0)
            if r <= 0: raise EOFError('engine closed: ' + self.process.stdout.read().decode('utf8', 'replace')[-1500:])
            out += part.raw[:r]
        return out
    def send(self, m): d = pack(m); d = struct.pack('<I', len(d)) + d; self.ws.send(self.s, d, len(d), 0)
    def answer(self, m, p):
        if m == 'ready': self.ready = True
        elif m == 'log': self.logs.append(p)
        elif m == 'config_set': self.config[p['key']] = p['value']; return {'success': True, 'ok': True}
        elif m == 'config_get': return {'success': True, 'value': self.config.get(p['key'])}
        return {'success': True}
    def call(self, method, params):
        self.next += 1; mine = self.next; self.send(dict(type='req', id=mine, method=method, params=params))
        while True:
            m = unpack(self.receive(struct.unpack('<I', self.receive(4))[0]))
            if m['type'] == 'res' and m['id'] == mine:
                if 'error' in m: raise RuntimeError(m['error'])
                return m['result']
            if m['type'] == 'req': self.send(dict(type='res', id=m['id'], result=self.answer(m['method'], m.get('params') or {})))
            elif m['type'] == 'notify': self.answer(m['method'], m.get('params') or {})
    def lua(self, name, *args):
        r = self.call('evaluate', dict(methodName=name, argumentList=list(args)))
        return r
    def close(self): self.ws.closesocket(self.s); self.process.wait(10); os.path.exists(self.path) and os.remove(self.path)


if __name__ == '__main__':
    e = Engine((sys.argv[1:] or [os.path.join(ROOT, 'dist', 'unify-launchers.star')])[0])
    try:
        t = time.time(); r = e.lua('get_libraries'); print('ready', e.ready, 'ms', round((time.time() - t) * 1000)); t = time.time(); e.lua('get_libraries'); print('segunda ms', round((time.time() - t) * 1000))
        libs = json.loads(r['value'])
        json.dump(libs, open(os.path.join(ROOT, 'dist', 'biblioteca.json'), 'w', encoding='utf8'), ensure_ascii=False)
        for l in libs:
            print({k: v for k, v in l.items() if k != 'games'}, len(l.get('games') or []))
            for g in l.get('games') or []: print(' ', g['key'], g['title'], g['installed'], g['options'], sorted(g['images']))
        print('guardar', e.lua('save_state', '{"a":"ñ"}'), 'leer', e.lua('load_state'), e.logs)
        e.config['state'] = {'a': {'appid': 4294967295}}; print('tabla', e.lua('load_state'))
    finally: e.close()
