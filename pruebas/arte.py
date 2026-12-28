"""Pictures and filter in Millennium's own Lua engine, with made-up web sites.

    py -X utf8 pruebas/arte.py <short path of the .star>
"""
import base64, json, os, shutil, sys, tempfile
from urllib.parse import parse_qs, unquote, urlparse
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from motor import Engine

STORE = {10: 'Fallout: New Vegas™', 11: 'Fallout: New Vegas Soundtrack', 12: 'Godfall Ultimate Edition', 13: "Assassin's Creed 2", 14: 'Pokémon® & Co', 15: 'Sin Fondo'}
GRID = {77: 'Fortnite', 78: 'Fortnite Beta', 79: 'Godfall'}
PNG = b'\x89PNG\r\n\x1a\n\0\0ab\xff'


class Web(Engine):
    def __init__(self, star, folder): self.folder, self.down, self.seen, self.keys = folder, set(), [], set(); super().__init__(star, {'LOCALAPPDATA': folder})
    def answer(self, m, p):
        if m in ('get_install_path', 'install_path'): return {'path': self.folder}
        if m == 'http_download': open(p['path'], 'wb').write(PNG); return dict(success=True, status=200, bytes_written=len(PNG))
        if m != 'http_request': return super().answer(m, p)
        url = urlparse(p['url']); q = parse_qs(url.query); self.seen.append(p['url']); say = lambda status, body: dict(status=status, body=json.dumps(body), headers={})
        if url.netloc in self.down: return say(503, 'mal')
        if url.netloc == 'store.steampowered.com':
            first = q['term'][0].split()[0]; return say(200, dict(items=[dict(type='app', id=i, name=n) for i, n in STORE.items() if first in n.lower().replace('é', 'e').replace("'", '')]))
        if url.netloc == 'api.steampowered.com':
            ids = [x['appid'] for x in json.loads(q['input_json'][0])['ids']]; assert ids and len(ids) == len(set(ids))
            return say(200, dict(response=dict(store_items=[dict(appid=i, assets=dict(asset_url_format=f'steam/apps/{i}/${{FILENAME}}?t=1', library_capsule='portrait.png' if i == 14 else 'a/c.jpg', **({} if i == 14 else dict(library_capsule_2x='a%2/c2.jpg')), header='h.jpg', community_icon='ab', **({} if i == 15 else dict(library_hero='x.jpg')))) for i in ids])))
        assert url.netloc == 'www.steamgriddb.com'; self.keys.add(p['headers']['Authorization'])
        if p['headers']['Authorization'] != 'Bearer buena1': return say(401, dict(success=False))
        path = unquote(url.path).split('/v2/')[1].split('/')
        if path[0] == 'search': return say(200, dict(success=True, data=[dict(id=i, name=n, types=['egs']) for i, n in GRID.items() if n.lower().startswith(path[2])]))
        assert q.get('types') == ['static']; return say(200, dict(success=True, data=[dict(url=f'https://cdn2.steamgriddb.com/{path[0]}/{path[2]}.png')]))
    def do(self, name, *a): return json.loads(self.lua(name, *a)['value'])
    def find(self, *titles): r = self.do('find_art', json.dumps([dict(key=t, title=t) for t in titles])).get('found') or {}; return {t: (r[t]['level'], r[t].get('images') or {}) for t in titles}


def main(star):
    folder = tempfile.mkdtemp(prefix='bibarte'); os.makedirs(folder + '/config'); e = Web(star, folder); secret = folder + '/config/bibliotecas-steamgriddb.dat'
    try:
        r = e.find('Fallout New Vegas', 'Godfall', "Assassin's Creed II", 'Pokemon and Co.', 'Fortnite', 'Sin Fondo')
        level, i = r['Fallout New Vegas']; assert level == 2 and i['capsule'] == ['https://shared.steamstatic.com/store_item_assets/steam/apps/10/a%2/c2.jpg?t=1', 'https://shared.steamstatic.com/store_item_assets/steam/apps/10/a/c.jpg?t=1'], r
        assert i['logo'][0].endswith('/10/logo.png') and i['icon'][0].endswith('/apps/10/ab.jpg') and i['hero'] and i['header']
        assert r['Godfall'][0] == 1 and '/12/' in r['Godfall'][1]['capsule'][0] and '/13/' in r["Assassin's Creed II"][1]['hero'][0] and '/14/' in r['Pokemon and Co.'][1]['hero'][0]
        assert r['Fortnite'] == (1, {}) and r['Sin Fondo'][0] == 1 and 'hero' not in r['Sin Fondo'][1] and 'logo' not in r['Sin Fondo'][1]; assert r['Pokemon and Co.'][0] == 1 and 'capsule' not in r['Pokemon and Co.'][1]; print('imágenes de Steam: correcto')
        for host in ('store.steampowered.com', 'api.steampowered.com'): e.down = {host}; assert e.find('Fallout New Vegas')['Fallout New Vegas'] == (0, {}), host
        e.down = set(); assert not any('steamgriddb' in u for u in e.seen); print('sin red y sin clave: correcto')
        assert e.lua('has_art_key')['value'] in (False, 'false') and not e.do('save_art_key', 'mala1')['ok'] and not e.do('save_art_key', 'a b/c')['ok'] and not os.path.exists(secret)
        assert e.do('save_art_key', 'buena1')['ok'] and e.lua('has_art_key')['value'] in (True, 'true') and b'buena1' not in open(secret, 'rb').read()
        assert not e.do('save_art_key', 'mala2')['ok']; e.close(); e = Web(star, folder)
        r = e.find('Fortnite', 'Godfall', 'Fallout New Vegas', 'Sin Fondo', 'Nadie Lo Conoce'); i = r['Fortnite'][1]; assert r['Fortnite'][0] == 2 and set(i) == {'capsule', 'header', 'hero', 'logo', 'icon'} and i['hero'] == ['https://cdn2.steamgriddb.com/heroes/77.png'], r
        assert r['Godfall'][1]['capsule'][0].endswith('grids/79.png'); i = r['Fallout New Vegas'][1]; assert '/10/' in i['capsule'][0] and len(i['logo']) == 2 and 'steamgriddb' in i['icon'][0] and '/10/' in i['icon'][1]
        assert 'steamgriddb' in r['Sin Fondo'][1]['hero'][0] and '/15/' in r['Sin Fondo'][1]['capsule'][0] and r['Nadie Lo Conoce'] == (2, {}); assert e.keys == {'Bearer buena1'}; print('SteamGridDB: correcto')
        e.down = {'www.steamgriddb.com'}; r = e.find('Fortnite', 'Fallout New Vegas'); assert r['Fortnite'][0] == 0 and r['Fallout New Vegas'][0] == 0 and '/10/' in r['Fallout New Vegas'][1]['capsule'][0]; e.down = set()
        icon = e.lua('save_icon', '4294967295', base64.b64encode(PNG).decode())['value']; assert open(icon, 'rb').read() == PNG and icon.endswith('4294967295.png')
        assert not e.lua('save_icon', '../x', base64.b64encode(PNG).decode())['value'] and not e.lua('save_icon', '5', 'aG9sYQ==')['value']; e.lua('remove_icon', '4294967295'); assert not os.path.exists(icon)
        assert base64.b64decode(e.lua('download_image', 'https://cdn2.steamgriddb.com/a.png')['value']) == PNG and not e.lua('download_image', 'https://malo.com/a.png')['value'] and not e.lua('download_image', 'https://malo.com/https://cdn2.steamgriddb.com/a')['value']; print('iconos: correcto')
        same = lambda *names: [k for k in e.do('same_keys', json.dumps(names))['keys']]
        for group in (['BioShock Remastered', 'BioShock: Legacy Edition', 'BioShock'], ['Metro Exodus', 'Metro Exodus Enhanced Edition'], ['Borderlands GOTY Enhanced', 'Borderlands: Game of the Year Edition'], ['Killing Floor 2', 'KillingFloor 2'],
                      ['Grand Theft Auto V', 'Grand Theft Auto V Legacy', 'Grand Theft Auto 5 Enhanced'], ['Dragon Age: Inquisition - Edición Juego del año', 'Dragon Age™: Inquisition'], ["Sid Meier’s Civilization® VI", 'Civilization VI'], ['Mafia II (Classic)', 'Mafia II: Definitive Edition'],
                      ['Fallout: A Post Nuclear Role Playing Game', 'Fallout'], ['Alan Wake', 'Alan Wake Remastered']): assert len(set(same(*group))) == 1, group
        different = ['BioShock', 'BioShock 2', 'BioShock Infinite', 'Mafia', 'Mafia: Definitive Edition', 'Far Cry 3', 'Far Cry 3 Blood Dragon', 'Far Cry', 'Watch Dogs: Legion', 'Watch Dogs: Legion of the Dead', 'HITMAN', 'HITMAN 2', 'Grand Theft Auto: San Andreas', 'Grand Theft Auto: San Andreas – The Definitive Edition', "Tom Clancy's The Division", 'The Division 2', 'Alan Wake 2', "Alan Wake's American Nightmare"]
        assert len(set(same(*different))) == len(different); assert all(same('The Edition', 'Legacy', 'Redux', 'HD')); print('nombres parecidos: correcto')
        assert 'buena1' not in json.dumps(e.logs) and e.do('save_art_key', '')['ok'] and not os.path.exists(secret); print('todo correcto')
    finally: e.close(); shutil.rmtree(folder)


main(sys.argv[1])
