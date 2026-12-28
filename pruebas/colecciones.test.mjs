// node --test pruebas/colecciones.test.mjs      The collections of frontend/steam.ts with a made-up Steam.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const source = stripTypeScriptTypes(readFileSync(new URL('../frontend/steam.ts', import.meta.url), 'utf8')).replace(/^import .*$/gm, '').replaceAll('export const', 'const');
const RESERVED = ['todos', 'sin categoría'];

function fake(apps, hidden = []) {
	const collections = new Map(); let saves = 0;
	const make = (name, list) => { const c = { name, apps: new Set(list.map((a) => a.appid)), bAllowsDragAndDrop: true, AsDragDropCollection: () => c, AddApps: (more) => more.forEach((a) => c.apps.add(a.appid)),
		async Save() { if (RESERVED.includes(name.toLowerCase())) throw new Error('Collection name collision.'); saves++; collections.set(name.toLowerCase(), c); } }; return c; };
	const window = { appStore: { get allApps() { return apps; }, GetAppOverviewByAppID: (id) => apps.find((a) => a.appid === id) },
		collectionStore: { BIsHidden: (id) => hidden.includes(id), GetUserCollectionsByName: (n) => [collections.get(n.toLowerCase())].filter(Boolean), NewUnsavedCollection: (n, _, list) => make(n, list) } };
	const steam = new Function('window', `${source}; return steam;`)(window);
	return { steam, apps, ids: (name) => [...(collections.get(name.toLowerCase())?.apps ?? [])].sort((a, b) => a - b), saves: () => saves, collections };
}
const app = (appid, app_type = 1) => ({ appid, app_type });

test('STEAM y TODOS LOS JUEGOS: cada uno con lo suyo', async () => {
	const s = fake([app(1), app(2, 8), app(3, 4), app(4, 8192), app(5), app(900, 1073741824)], [5]);
	await s.steam.gather(false); assert.equal(s.collections.size, 0);
	await s.steam.gather(true); assert.deepEqual(s.ids('STEAM'), [1, 2]); assert.deepEqual(s.ids('TODOS LOS JUEGOS'), [1, 2, 900]);
	const before = s.saves(); await s.steam.gather(false); await s.steam.gather(true); assert.equal(s.saves(), before);
	s.apps.push(app(6), app(901, 1073741824)); await s.steam.gather(false); assert.deepEqual(s.ids('STEAM'), [1, 2, 6]); assert.deepEqual(s.ids('TODOS LOS JUEGOS'), [1, 2, 6, 900, 901]);
});
