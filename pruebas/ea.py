"""EA in Millennium's own Lua engine, with a made-up EA: no account and no network.

    py -X utf8 pruebas/ea.py <short path of the .star>
"""
import json, os, re, shutil, sys, tempfile
from urllib.parse import parse_qs, urlparse
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from motor import Engine

LM = '[HKEY_LOCAL_MACHINE\\SOFTWARE\\'
# Two values that every Windows with Steam has: one in the 64-bit registry and one only in the 32-bit one.
HERE, STEAM = LM + 'Microsoft\\Windows\\CurrentVersion\\ProgramFilesDir]', LM + 'Valve\\Steam\\InstallPath]'
def offer(id, name, check='', kind='FullGame', content='', run=''): return dict(offerId=id, contentId=content, displayName=name, displayType=kind, installCheckOverride=check, executePathOverride=run)
def owned(id, name='x', slug=None, download=True, kind='BASE_GAME'): return dict(id=id, product=dict(name=name, downloadable=download, gameSlug=slug, baseItem=dict(gameType=kind)))


class EA(Engine):
    def __init__(self, star, folder): self.folder, self.requests, self.fail, self.items, self.offers = folder, [], None, [], {}; super().__init__(star, {'LOCALAPPDATA': folder, 'ProgramData': folder})
    def answer(self, m, p):
        if m in ('get_install_path', 'install_path'): return {'path': self.folder}
        if m != 'http_request': return super().answer(m, p)
        url = urlparse(p['url']); q = parse_qs(url.query)['query'][0]; auth = p['headers'].get('Authorization'); self.requests.append((q, auth)); mine = 'ownedGameProducts' in q
        assert url.scheme == 'https' and url.hostname.endswith('.ea.com') and 'permiso' not in p['url'] and 'friends' not in q and 'displayName}' not in q
        if self.fail and self.fail[0] == mine: return self.fail[1]
        if mine: return dict(status=200, headers={}, body=json.dumps(dict(data=dict(me=dict(ownedGameProducts=dict(items=self.items)))))) if auth == 'Bearer permiso.a-b_c' else dict(status=401, headers={}, body='{"errors":[{"message":"Not authenticated.","extensions":{"code":"UNAUTHENTICATED"}}],"data":null}')
        ids = json.loads(re.search(r'offerIds:(\[.*?\])', q)[1]); assert auth is None and len(ids) <= 40, 'los detalles son públicos'
        return dict(status=200, headers={}, body=json.dumps(dict(data=dict(legacyOffers=[self.offers[i] for i in ids if i in self.offers]))))
    def do(self, name, *a): return json.loads(self.lua(name, *a)['value'])
    def ea(self): lib = next(x for x in self.do('get_libraries') if x['id'] == 'ea'); lib['by'] = {g['key'][3:]: g for g in lib.get('games') or []}; return lib


def main(star):
    folder = tempfile.mkdtemp(prefix='bibea'); os.makedirs(folder + '/config'); game = folder + '\\juego'; os.makedirs(game + '\\__Installer'); open(game + '\\nuevo.exe', 'w').close(); e = EA(star, folder)
    try:
        lib = e.ea(); assert lib['available'] and not lib['signed_in'] and not lib['by'] and lib['page_session'] and not lib.get('problem'), lib
        for bad in ('', 'a b', 'x"y', 'a' * 9000): assert not e.do('sign_in', 'ea', bad)['ok']
        assert not e.requests; r = e.do('sign_in', 'ea', 'otro'); assert not r['ok'] and '401' in r['problem'] and 'UNAUTHENTICATED' in r['problem'], r; assert not os.listdir(folder + '/config')
        full = [('A.1', 'Hay™ Uno®', HERE + 'Common Files', '10'), ('A.2', 'Con Steam', STEAM + '\\steam.exe', '20'), ('A.3', 'Sin clave', LM + 'Bib\\NoHay\\Install Dir]a.exe', '30'), ('DR:4', 'Falta el archivo', HERE + 'nohay\\a.exe', ''),
                ('A.5', 'Directo', game + '\\nuevo.exe', '50'), ('A.6', 'Vacío', '', '60'), ('A.7', 'Rara', '[HKEY_CURRENT_USER\\x\\y]a', '70')]
        e.offers = {i: offer(i, n, c, content=k) for i, n, c, k in full}; e.offers['A.8'] = offer('A.8', 'Extra', kind='Addon'); e.offers['A.9'] = offer('A.9', 'HAY UNO'); e.offers['B.1'] = offer('B.1', 'Edición de lujo'); e.offers['A.6']['executePathOverride'] = HERE + 'Common Files'
        e.items = [owned('A.9', download=False), *[owned(i) for i, *_ in full], owned('A.1'), owned('A.8'), owned('A.10', 'Otro extra', kind='EXPANSION'), owned('A.11', 'Sin detalles™'), owned('B.1', slug='uno'), dict(id=None), dict(id=5), 7, dict(id='A.12'), owned('a"b', 'Malo'), *[owned(f'N.{n}', f'Juego {n}') for n in range(100)]]
        e.items[1]['product']['gameSlug'] = 'uno'
        r = e.do('sign_in', 'ea', 'permiso.a-b_c'); assert r['ok'], r; lib = e.ea(); by = lib['by']; names = {k for k in by if k[0] != 'N'}; assert names == {'A.1', 'A.2', 'A.3', 'DR:4', 'A.5', 'A.6', 'A.7', 'A.11', 'B.1'}, names; assert len(by) == 109 and lib['signed_in']
        assert by['A.1']['title'] == 'Hay Uno' and by['A.11']['title'] == 'Sin detalles'; assert sum(1 for q, a in e.requests if a) == 2; print('lista de la cuenta: correcto')
        if 'note' in lib: assert all('ea.com/ea-app' in g['options'] for g in by.values()); print('sin la EA app')
        else:
            assert {k for k, g in by.items() if g['installed']} == {'A.1', 'A.2', 'A.5', 'A.6', 'B.1'}, {k for k, g in by.items() if g['installed']}
            assert by['A.1']['options'] == '"origin2://game/launch?offerIds=10"' and by['B.1']['options'].endswith('offerIds=B.1"') and by['DR:4']['options'] == '"origin2://library/open?offerIds=DR:4"' and re.fullmatch(r'"[A-Z]:\\.*\.exe"', by['A.1']['exe']) and os.path.exists(by['A.1']['exe'].strip('"')); print('instalar y jugar: correcto', by['A.1']['exe'])
        n = len(e.requests); e.ea(); assert len(e.requests) == n; before = open(folder + '/config/bibliotecas-ea.json', encoding='utf8').read(); assert 'permiso.a' not in before + json.dumps(e.logs) + json.dumps(e.config)
        for mine in (True, False):
            for what in (dict(error='sin red'), dict(status=503, headers={}, body='<html>'), *[dict(status=200, headers={}, body=b) for b in ('', '{', 'null', '[]', '{"data":null}', '{"data":{"me":')]):
                e.fail = (mine, what); r = e.do('sign_in', 'ea', 'permiso.a-b_c'); assert not r['ok'] and 'error interno' not in r['problem'], r
        e.fail = (True, dict(status=200, headers={}, body='{"data":{"me":{"ownedGameProducts":null}}}')); assert 'no se entiende' in e.do('sign_in', 'ea', 'permiso.a-b_c')['problem']; e.fail = None
        assert open(folder + '/config/bibliotecas-ea.json', encoding='utf8').read() == before and 'permiso.a' not in json.dumps(e.logs); print('fallos de EA: correcto')
        assert e.do('expire', 'ea')['ok']; e.close(); e = EA(star, folder); lib = e.ea(); assert not lib['signed_in'] and len(lib['by']) == 109
        assert e.do('sign_in', 'ea', 'permiso.a-b_c')['ok'] and e.ea()['signed_in'] and not e.ea()['by']; assert e.do('sign_out', 'ea')['ok'] and not os.listdir(folder + '/config') and not e.ea()['signed_in']; print('todo correcto')
    finally: e.close(); shutil.rmtree(folder)


main(sys.argv[1])
