"""Rockstar in Millennium's own Lua engine, with made-up files and a made-up registry.

    py -X utf8 pruebas/rockstar.py
"""
import json, os, shutil, subprocess, sys, tempfile
sys.dont_write_bytecode = True
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, os.path.join(ROOT, 'pruebas'))
from motor import Engine

UN, RS = 'SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\', 'SOFTWARE\\WOW6432Node\\Rockstar Games\\'


def build(folder):
    """The same plugin, except that the registry is a file: writing in the real one needs an administrator."""
    src = folder + '\\s'; os.makedirs(src); light = ROOT + '\\node_modules\\@steambrew\\starlight'
    for f in ('backend', 'frontend'): shutil.copytree(f'{ROOT}\\{f}', f'{src}\\{f}')
    for f in ('millennium.toml', 'package.json', 'tsconfig.json'): shutil.copy(f'{ROOT}\\{f}', src)
    shutil.copy(light + '\\binaries\\starlight-win32-x64.exe', src + '\\starlight.exe'); shutil.copytree(light + '\\bin\\millennium\\types', src + '\\types')
    path = src + '\\backend\\windows.lua'; text = open(path, encoding='utf8').read(); mark = 'function M.registry_string(subkey, value, classes)\n'; assert mark in text
    open(path, 'w', encoding='utf8').write(text.replace(mark, mark + '    do local all = require("reader").table(require("utils").read_file(os.getenv("BIB_REGISTRO"))) or {}; return all[subkey .. "|" .. tostring(value)] end\n'))
    path = src + '\\backend\\rockstar.lua'; text = open(path, encoding='utf8').read(); mark = 'picker.select("Rockstar Games Launcher"'; assert mark in text
    open(path, 'w', encoding='utf8').write(text.replace(mark, 'picker.select("No existe"'))
    r = subprocess.run([src + '\\starlight.exe', 'pack'], cwd=src, env={**os.environ, 'STARLIGHT_TYPES_DIR': src + '\\types'}, capture_output=True, text=True); assert r.returncode == 0, r.stdout + r.stderr
    return src + '\\bibliotecas.star'


class Local(Engine):
    def rockstar(self): lib = next(x for x in json.loads(self.lua('get_libraries')['value']) if x['id'] == 'rockstar'); lib['by'] = {g['key'][9:]: g for g in lib.get('games') or []}; return lib


def main():
    folder = tempfile.mkdtemp(prefix='bibrs'); files = folder + '\\Rockstar Games\\Launcher'; reg = folder + '\\reg.json'; e = None
    def put(values): json.dump(values, open(reg, 'w'))
    def make(*parts): p = os.path.join(folder, *parts); os.makedirs(os.path.dirname(p), exist_ok=True); open(p, 'w').close(); return p
    try:
        put({}); star = build(folder); e = Local(star, {'LOCALAPPDATA': folder, 'BIB_REGISTRO': reg})
        assert e.rockstar()['available'] is False
        app = make('rgl', 'Launcher.exe'); base = {UN + 'Rockstar Games Launcher|InstallLocation': folder + '\\rgl'}
        put(base); lib = e.rockstar(); assert lib['available'] and not lib['by'] and not lib.get('problem') and 'signed_in' not in lib, lib
        os.makedirs(files)
        for n in ('gta5_dev_1175', 'gta5_gen9_dev_1176', 'gta5_gen9_dev_1179', 'rdr2_1133', 'rdr2_sp_rgl_dev_12', 'rdr2_rdo_3', 'launcher_dev_1180', 'launcher_1332', 'gtasa_dev_1', 'gtasaunreal_dev_1', 'mp3_dev_1', 'gta3_dev_1', 'gta4_1', 'gta6_dev_9', 'gtatrilogy_1'): make('Rockstar Games', 'Launcher', f'manifest_{n}.xml')
        for n in ('settings_user.dat', 'manifest_bully_dev_1.xml.tmp', 'manifest_.xml', 'xmanifest_bully_dev_1.xml', 'dxdiag.txt'): make('Rockstar Games', 'Launcher', n)
        lib = e.rockstar(); by = lib['by']; assert set(by) == {'gta5', 'gta5_gen9', 'rdr2', 'gtasa', 'gtasaunreal', 'mp3', 'gta3', 'gta4'}, set(by); assert lib['note'] == 'Sin reconocer: gta6', lib['note']
        assert all(not g['installed'] and g['exe'] == f'"{app}"' and g['folder'] == f'"{folder}\\rgl"' and g['options'] == f'-enableFullMode -install={k}' for k, g in by.items()); assert by['gta5']['same'] == by['gta5_gen9']['same'] and by['gtasa']['same'] != by['gtasaunreal']['same']; print('lista del equipo: correcto')

        legacy, gen9, sa, red, trilogy, three, steam = (make(*p) for p in (('j', 'GTA V', 'PlayGTAV.exe'), ('j', 'GTA V Enhanced', 'PlayGTAV.exe'), ('j', 'sa', 'dentro', 'gta_sa.exe'), ('j', 'rdr', 'RDR2.exe'), ('j', 'sade', 'Gameface', 'Binaries', 'Win64', 'SanAndreas.exe'), ('j', 'mp3', 'otro.exe'), ('steamapps', 'common', 'GTAIV', 'PlayGTAIV.exe')))
        make('j', 'GTA V', '@commandline.txt'); j = folder + '\\j\\'
        put({**base, UN + '{5EFC6C07-6B87-43FC-9524-F9E967241741}|InstallLocation': j + 'nohay', UN + '{E01FA564-2094-4833-8F2F-1FFEC6AFCC46}|InstallLocation': '"' + j + 'GTA V\\"', RS + 'GTA V Enhanced|InstallFolder': j + 'GTA V Enhanced', RS + 'GTA: San Andreas|InstallFolder': j + 'sa',
             UN + 'Red Dead Redemption 2|InstallLocation': j + 'rdr', UN + 'GTA San Andreas - Definitive Edition|InstallLocation': j + 'sade', RS + 'MP3MTL|InstallFolder': j + 'mp3', RS + 'Grand Theft Auto IV|InstallFolder': os.path.dirname(steam)})
        by = e.rockstar()['by']; assert {k for k, g in by.items() if g['installed']} == {'gta5', 'gta5_gen9', 'gtasa', 'gtasaunreal', 'rdr2'}, {k for k, g in by.items() if g['installed']}
        want = {'gta5': (legacy, j + 'GTA V', f'-launchTitleInFolder "{j}GTA V" @commandline.txt'), 'gta5_gen9': (gen9, j + 'GTA V Enhanced', f'-launchTitleInFolder "{j}GTA V Enhanced"'), 'gtasa': (sa, j + 'sa\\dentro', ''), 'rdr2': (app, folder + '\\rgl', '-minmodeapp=rdr2'), 'gtasaunreal': (trilogy, j + 'sade', '-scCommerceProvider=4')}
        for k, (exe, place, options) in want.items(): assert (by[k]['exe'], by[k]['folder'], by[k]['options']) == (f'"{exe}"', f'"{place}"', options), by[k]
        show = lambda key: e.lua('show_game', key)['value']  # With the name of a window that does not exist: the real launcher is not touched.
        assert (show('rockstar:bully'), show('rockstar:rdr2'), show('rockstar:nada'), show('epic:x'), show('x'), show('')) == ('waiting', 'installed', 'installed', 'unknown', 'unknown', 'unknown'); print('ir al juego: correcto')
        assert not e.logs or 'error' not in json.dumps(e.logs[1:]); print('instalar y jugar: correcto; todo correcto')
    finally:
        if e: e.close()
        shutil.rmtree(folder)


main()
