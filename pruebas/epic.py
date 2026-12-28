"""Epic's part in Millennium's own Lua engine, with a made-up Epic: no account and no network.

    py -X utf8 pruebas/epic.py <short path of the .star>
"""
import base64, json, os, shutil, sys, tempfile
from urllib.parse import parse_qs, urlparse
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from motor import Engine

TALL, WIDE = 'https://cdn1.epicgames.com/a/tall.jpg', 'http://cdn1.epicgames.com/a/wi de.jpg'


def item(title, app, category='games', platform=('Windows',), **more):
    return dict(title=title, categories=[{'path': 'public'}, {'path': category}], mainGameItem=None, releaseInfo=[dict(appId=app, platform=list(platform))],
                keyImages=[dict(type='DieselGameBoxTall', url=TALL), dict(type='DieselGameBox', url=WIDE)], **more)


CATALOG = {'i1': item(' Zorro ', 'Eel'), 'i2': item('Ábaco', 'Two'), 'i3': item('Extra', 'Dlc', 'addons'), 'i4': item('Teléfono', 'Phone', platform=['Android']),
           'i5': {**item('Pase', 'Pass'), 'mainGameItem': {'id': 'i1'}}, 'i6': item('Medio', 'Mid'), 'i7': item('Zorro Soundtrack', 'Ost'), **{f'x{n}': item(f'Juego {n:03}', f'App{n}') for n in range(120)}}
RECORDS = [dict(namespace='n', catalogItemId=i, appName=c['releaseInfo'][0]['appId'], sandboxType='PUBLIC') for i, c in CATALOG.items()]
RECORDS += [dict(namespace='ue', catalogItemId='i1', appName='Motor'), dict(namespace='n', catalogItemId='i1', appName='Eel'), dict(namespace='n', catalogItemId='i2', appName='Priv', sandboxType='PRIVATE'),
            dict(namespace='n', catalogItemId='gone', appName='Gone'), dict(namespace='n', catalogItemId='i1')]


class Epic(Engine):
    def __init__(self, star, folder):
        self.folder, self.sessions, self.valid, self.count, self.fail, self.requests, self.killed = folder, 0, None, 0, None, [], 0
        super().__init__(star, {'LOCALAPPDATA': folder})
    def reply(self, status, body): return dict(status=status, body=body if isinstance(body, str) else json.dumps(body), headers={})
    def answer(self, m, p):
        if m == 'get_install_path' or m == 'install_path': return {'path': self.folder}
        if m != 'http_request': return super().answer(m, p)
        url, q = urlparse(p['url']), parse_qs(urlparse(p['url']).query); self.requests.append(p)
        if self.fail and self.fail[0] in p['url']: return self.fail[1]
        if url.path.endswith('/oauth/token'):
            form = parse_qs(p['data']); assert p['method'] == 'POST' and p['auth']['user'] and form['token_type'] == ['eg1'], p
            good = form.get('code') == ['bueno'] if form['grant_type'] == ['authorization_code'] else form['refresh_token'] == [self.valid]
            if form.get('code') == ['terminos']: return self.reply(400, dict(errorCode='corrective_action_required', continuationUrl='https://www.epicgames.com/id/login/correction'))
            if not good: return self.reply(400, dict(errorCode='errors.invalid'))
            self.sessions += 1; self.valid = f'secreto-{self.sessions}'
            return self.reply(200, dict(access_token=f'acceso{self.sessions}', refresh_token=self.valid, account_id='cuenta'))
        assert p['headers']['Authorization'] == f'bearer acceso{self.sessions}'
        if '/sessions/kill/' in url.path: self.killed += 1; return self.reply(204, '')
        if url.path.endswith('/items') and 'library' in url.path:
            start = int(q.get('cursor', ['0'])[0]); end = start + 60
            return self.reply(200, dict(records=RECORDS[start:end], responseMetadata=dict(nextCursor=str(end) if end < len(RECORDS) else None)))
        assert len(q['id']) <= 50 and len(q['id']) == len(set(q['id'])); return self.reply(200, {i: CATALOG[i] for i in q['id'] if i in CATALOG})
    def do(self, name, *a): return json.loads(self.lua(name, *a)['value'])
    def epic(self): return next(l for l in self.do('get_libraries') if l['id'] == 'epic')
    def file(self): return os.path.join(self.folder, 'config', 'bibliotecas-epic.dat')


def install(folder, *lines):
    os.makedirs(os.path.join(folder, 'com.epicgames.eglv2'), exist_ok=True)
    with open(os.path.join(folder, 'com.epicgames.eglv2', 'installations.jsonl'), 'w') as f: f.write('{"version":1,"entries":1}\n' + ''.join(json.dumps(l) + '\n' for l in lines) + '{"installationId":"cort')


def main(star):
    folder = tempfile.mkdtemp(prefix='bibepic'); os.makedirs(os.path.join(folder, 'config')); os.makedirs(os.path.join(folder, 'juego', 'bin')); open(os.path.join(folder, 'juego', 'bin', 'a.exe'), 'w').close()
    base = dict(installationId='A', dir=os.path.join(folder, 'juego'), artifactId='Eel', launchExecutable='bin/a.exe')
    e = Epic(star, folder)
    try:
        l = e.epic(); assert l['available'] and l['signed_in'] is False and not l.get('games') and l['code_url'].startswith('https://www.epicgames.com/'), l
        assert parse_qs(urlparse(l['sign_in_url']).query)['redirectUrl'][0].startswith(l['code_url'] + '?clientId=') and not e.requests
        assert e.do('update_libraries')['ok'] and not e.requests, 'sin sesión no debe llamar a nadie'
        assert not e.do('sign_in', 'epic', 'malo')['ok'] and not e.do('sign_in', 'epic', 'a&b=c')['ok'] and not e.do('sign_in', 'otro', 'x')['ok'] and not os.path.exists(e.file())
        assert e.do('sign_in', 'epic', 'terminos')['url'] == 'https://www.epicgames.com/id/login/correction'
        assert e.do('sign_in', 'epic', 'bueno') == {'ok': True}; print('sesión: correcto')
        r = e.do('update_libraries'); assert r['ok'], r
        games = e.epic()['games']; assert len(games) == 123, len(games); by = {g['key']: g for g in games}
        assert e.epic()['hidden'] == ['epic:Ost'] and not {'epic:Ost', 'epic:Dlc', 'epic:Phone', 'epic:Pass', 'epic:Motor', 'epic:Priv', 'epic:Gone'} & set(by)
        g = by['epic:Eel']; assert g['title'] == 'Zorro' and g['options'].endswith('apps/Eel?action=install') and g['images']['capsule'] == TALL + '?resize=1&w=600&h=800', g
        assert g['images']['hero'].startswith('https://cdn1.epicgames.com/a/wi%20de.jpg?') and 'logo' not in g['images'] and g['exe'].endswith('EpicGamesLauncher.exe"'); print('biblioteca: correcto', g)
        n = len(e.requests); e.epic(); assert len(e.requests) == n, 'mirar la lista no debe usar la red'
        for lines, expected in (([{**base, 'complete': False, 'pendingVersion': '1'}], False), ([{**base, 'complete': False}, {**base, 'complete': True, 'version': '1'}], True), ([{**base, 'complete': False, 'version': '1', 'pendingVersion': '2'}], True),
                                ([{**base, 'complete': True}, {'installationId': 'A', 'removed': True}], False), ([{**base, 'complete': True, 'dir': folder + '\\no'}], False)):
            install(folder, *lines); g = next(g for g in e.epic()['games'] if g['key'] == 'epic:Eel'); assert g['installed'] is expected and ('action=launch' in g['options']) is expected, (lines, g)
        print('instalados: correcto')
        raw = open(e.file(), 'rb').read(); assert b'secreto' not in raw and b'Zorro' not in raw and b'cuenta' not in raw
        # Network failures keep the session and the games.
        for where, what in (('oauth/token', dict(error='sin red')), ('library/api', e.reply(503, '<html>')), ('catalog/api', e.reply(500, {}))):
            e.fail = (where, what); r = e.do('update_libraries'); assert not r['ok'] and len(r['problems']) == 1, r; e.fail = None; l = e.epic(); assert l['signed_in'] and len(l['games']) == 123
        assert e.do('update_libraries')['ok']; print('sin red: correcto')
        state = e.sessions, e.valid; e.close(); e = Epic(star, folder); e.sessions, e.valid = state
        assert len(e.epic()['games']) == 123 and e.do('update_libraries')['ok']; print('tras reiniciar: correcto')
        e.valid = 'otro'; r = e.do('update_libraries'); assert 'caducado' in r['problems'][0]; l = e.epic(); assert l['signed_in'] is False and len(l['games']) == 123; print('sesión caducada: correcto')
        assert e.do('sign_in', 'epic', 'bueno')['ok'] and len(e.epic()['games']) == 123
        assert e.do('sign_out', 'epic')['ok'] and e.killed == 1 and not os.path.exists(e.file()) and not e.epic().get('games'); print('cerrar sesión: correcto')
        logs = json.dumps(e.logs) + json.dumps(e.config); assert not any(w in logs for w in ('secreto', 'acceso', 'bueno', 'cuenta')), logs
        e.close(); open(e.file(), 'wb').write(b'roto'); e = Epic(star, folder); assert e.epic()['signed_in'] is False and e.do('sign_in', 'epic', 'bueno')['ok']; print('archivo dañado: correcto')
        # These texts end the engine if they ever reach Millennium's own reader.
        for text in ('', 'hola', '{"a":', '[1,2', '{"a" 1}', '"\\u12"', '{"records":[{]}', '[' * 500, '{} x', 'null', '\xff\xfe{'):
            e.fail = ('library/api', e.reply(200, text)); assert not e.do('update_libraries')['ok'], text
        e.fail = None
        CATALOG['i1']['title'] = 'Ñandú "\\/\t 🎮 <\u2028>'; assert e.do('update_libraries')['ok']; assert any(g['title'] == CATALOG['i1']['title'] for g in e.epic()['games'])
        print('textos dañados: correcto; todo correcto')
    finally: e.close(); shutil.rmtree(folder)


main(sys.argv[1])
