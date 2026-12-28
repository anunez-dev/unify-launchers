"""Battle.net in Millennium's own Lua engine, with a made-up account and updater list.

    py -X utf8 pruebas/battlenet.py <short path of the .star>
"""
import json, os, random, shutil, sys, tempfile
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from motor import Engine


def number(n):
    out = b''
    while n > 127: out += bytes([n & 127 | 128]); n >>= 7
    return out + bytes([n])
def field(n, v): return number(n << 3) + number(v) if isinstance(v, int) else number(n << 3 | 2) + number(len(v)) + v
def product(uid, code, folder, installed, playable): return field(1, field(1, uid.encode()) + field(2, code.encode()) + field(3, field(1, folder.replace('\\', '/').encode()) + field(2, b'eu')) + field(4, field(1, field(1, installed) + field(2, playable) + field(7, b'1.2')) + field(2, b'\x09' + b'\0' * 8)))
def title(code): return int.from_bytes(code.encode(), 'big')


class Local(Engine):
    def answer(self, m, p): return {'path': self.folder} if m in ('get_install_path', 'install_path') else super().answer(m, p)
    def do(self, name, *a): return json.loads(self.lua(name, *a)['value'])
    def bnet(self): lib = next(x for x in self.do('get_libraries') if x['id'] == 'battlenet'); lib['by'] = {g['key'][10:]: g for g in lib.get('games') or []}; return lib


def main(star):
    folder = Local.folder = tempfile.mkdtemp(prefix='bibbn'); agent = folder + '/Battle.net/Agent'; os.makedirs(agent); os.makedirs(folder + '/config'); start = lambda: Local(star, {'ProgramData': folder, 'LOCALAPPDATA': folder}); e = start()
    try:
        lib = e.bnet(); assert lib['available'] and not lib['signed_in'] and not lib['by'] and lib['page_session'] and 'Falta' in lib['note'] and not lib.get('problem'), lib
        for bad in ('', '{', 'null', '[]', '{"games":1,"classics":[]}', '{"games":[]}'): assert not e.do('sign_in', 'battlenet', bad)['ok'], bad
        assert not e.bnet()['signed_in']
        data = dict(games=[dict(id=title(c), name='x') for c in ('S1', 'WTCG', 'WoW', 'WoW', 'Pro', 'DST2', 'D3', 'OSI')] + [dict(id=title('NEWG'), name='Juego\u00a0Nuevo™'), dict(id=title('NADA')), dict(id=-1, name='a'), dict(id=1.5, name='b'), dict(id='1', name='c'), dict(id=2 ** 40, name='d'), 7, dict(id=0x226578, name='malo')],
                    classics=[dict(name='Diablo® II'), dict(name='Warcraft® III: The Frozen Throne®'), dict(name='The Lost Vikings'), dict(), 3])
        r = e.do('sign_in', 'battlenet', json.dumps(data)); assert r['ok'], r; lib = e.bnet(); by = lib['by']; assert lib['signed_in'] and set(by) == {'S1', 'WTCG', 'WoW', 'WoWC', 'Pro', 'D3', 'OSI', 'NEWG', 'd2', 'w3tft', 'The Lost Vikings'}, set(by)
        assert by['NEWG']['title'] == 'Juego Nuevo' and by['Pro']['same'] == 'overwatch'; print('lista de la cuenta: correcto')
        assert all(not g['installed'] and g['exe'].lower() == '"c:\\windows\\explorer.exe"' and g['options'].startswith('"https://www.blizzard.com/') for g in by.values()) and by['d2']['options'].endswith('id=d2"'); print('sin Battle.net: correcto')

        bnet, games = folder + '\\Bnet', folder + '\\Juegos'
        for d in (bnet, games + '\\hs', games + '\\wow', games + '\\d3'): os.makedirs(d)
        for f in (bnet + '\\Battle.net.exe', games + '\\wow\\World of Warcraft Launcher.exe'): open(f, 'w').close()
        db = product('battle.net', 'bna', bnet, 1, 1) + product('hs_beta', 'hsb', games + '\\hs', 1, 1) + product('diablo3_enus', 'd3', games + '\\d3', 1, 0) + product('s1', 's1', games + '\\nohay', 1, 1) + product('osi', 'osi', games + '\\d3', 0, 0) + product('wow_classic', 'wow_classic', games + '\\wow', 1, 1) + field(5, 3) + field(6, b'xx')
        open(agent + '/product.db', 'wb').write(db); lib = e.bnet(); by = lib['by']; assert 'note' not in lib; exe = '"' + bnet + '\\Battle.net.exe"'
        assert {k for k, g in by.items() if g['installed']} == {'WTCG', 'D3', 'WoWC'}, {k: g['installed'] for k, g in by.items()}
        assert by['WTCG']['options'] == '--exec="launch WTCG"' and by['WTCG']['exe'] == exe and by['WTCG']['folder'] == '"' + bnet + '"' and by['S1']['options'] == '--install --game=s1' and by['Pro']['options'] == '--install --game=prometheus' and by['NEWG']['options'] == '--install --game=newg'
        assert by['WoWC']['options'] == '--productcode=wow_classic' and 'Launcher.exe' in by['WoWC']['exe'] and by['w3tft']['options'] == '--game=w3' and 'explorer' in by['d2']['exe']; print('instalar y jugar: correcto')
        random.seed(1)
        for i in range(400):
            bad = bytearray(db[:random.randrange(len(db))] if i % 2 else db)
            for _ in range(random.randrange(6)):
                if bad: bad[random.randrange(len(bad))] = random.randrange(256)
            open(agent + '/product.db', 'wb').write(bad); lib = e.bnet(); assert len(lib['by']) == 11 and not lib.get('problem'), (i, lib.get('problem'))
        open(agent + '/product.db', 'wb').write(db); print('archivo dañado: correcto')
        assert e.do('expire', 'battlenet')['ok']; e.close(); e = start(); lib = e.bnet(); assert not lib['signed_in'] and len(lib['by']) == 11
        assert e.do('sign_in', 'battlenet', json.dumps(dict(games=[], classics=[])))['ok'] and e.bnet()['signed_in'] and not e.bnet()['by']
        assert e.do('sign_out', 'battlenet')['ok'] and not e.bnet()['signed_in'] and not os.listdir(folder + '/config'); assert not e.do('expire', 'epic')['ok']; print('todo correcto')
    finally: e.close(); shutil.rmtree(folder)


main(sys.argv[1])
