// node --test pruebas/sync.test.mjs      The library logic with a made-up Steam.
import test from 'node:test';
import assert from 'node:assert/strict';
import { decode, sync, removeAll } from '../frontend/sync.ts';

const game = (n, installed = false) => ({ key: `ubisoft:${n}`, title: `Juego ${n}`, installed, exe: '"u.exe"', folder: '"c"', options: `uplay://${installed ? 'launch' : 'install'}/${n}`, images: {} });
const library = (games, more = {}) => [{ id: 'ubisoft', name: 'Ubisoft', available: true, games, ...more }];

function fakeSteam() {
	const apps = new Map([[1, { title: 'Acceso del usuario', options: '' }]]);
	const s = { apps, collections: { Ubisoft: [1] }, saved: null, next: 100, artFails: false, addFails: null,
		exists: (id) => apps.has(id),
		async add(g) { if (s.addFails === g.key) throw new Error('fallo'); apps.set(++s.next, { title: g.title, options: g.options, art: 0 }); return s.next; },
		async remove(id) { apps.delete(id); },
		async setTarget(id, g) { apps.get(id).options = g.options; apps.get(id).exe = g.exe; },
		async setArt(id, g, images) { apps.get(id).art++; apps.get(id).images = images; return !s.artFails; },
		key: false, level: 2, asked: [], hasArtKey: async () => s.key,
		async findArt(games) { s.asked.push(games.length); if (s.findFails) throw new Error('red'); return Object.fromEntries(games.map((g) => [g.key, { level: s.level, images: { hero: [`${g.key}.jpg`] } }])); },
		gathered: [], async gather(create) { if (s.gatherFails) throw new Error('nube'); s.gathered.push([create, apps.size]); },
		async collect(name, ids) { (s.collections[name] ??= []).push(...ids); } };
	s.save = async (state) => { s.saved = structuredClone(state); };
	s.sync = (games, state, add = true, more) => sync(library(games, more), state, s, s.save, { add });
	return s;
}

test('añade todos, instalados o no, y no repite', async () => {
	const s = fakeSteam(), state = {}, games = [game(1), game(2, true), game(3)];
	assert.equal((await s.sync(games, state)).added, 3);
	assert.equal((await s.sync(games, state)).added, 0);
	assert.equal(s.apps.size, 4); assert.deepEqual(s.collections.Ubisoft, [1, 101, 102, 103]);
	assert.deepEqual([...s.apps.values()].slice(1).map((a) => a.art), [1, 1, 1]);
});
test('tras reiniciar Steam recuerda los accesos guardados', async () => {
	const s = fakeSteam(); await s.sync([game(1), game(2)], {});
	assert.equal((await s.sync([game(1), game(2)], s.saved)).added, 0);
});
test('al instalar un juego, Instalar pasa a Jugar', async () => {
	const s = fakeSteam(), state = {}; await s.sync([game(1), game(2)], state);
	const r = await s.sync([game(1, true), game(2)], state, false);
	assert.equal(r.updated, 1); assert.equal(s.apps.get(101).options, 'uplay://launch/1'); assert.equal(s.saved['ubisoft:1'].options, 'uplay://launch/1');
});
test('lo que borra el usuario no vuelve', async () => {
	const s = fakeSteam(), state = {}, games = [game(1), game(2), game(3)]; await s.sync(games, state); s.apps.delete(102);
	assert.equal((await s.sync(games, state)).deleted, 1); assert.equal((await s.sync(games, state)).added, 0); assert.equal(s.apps.has(102), false);
});
test('con la biblioteca de Steam sin cargar no hace nada', async () => {
	const s = fakeSteam(), state = {}, games = [game(1), game(2), game(3)]; await s.sync(games, state);
	const before = structuredClone(state); s.apps.clear(); const r = await s.sync(games, state);
	assert.equal(r.added, 0); assert.equal(r.problems.length, 1); assert.deepEqual(state, before);
});
test('la comprobación automática no añade juegos', async () => {
	const s = fakeSteam(), state = {}; await s.sync([game(1)], state); assert.equal((await s.sync([game(1), game(2)], state, false)).added, 0);
});
test('un fallo no detiene a los demás y se reintenta', async () => {
	const s = fakeSteam(), state = {}, games = [game(1), game(2), game(3)]; s.addFails = 'ubisoft:2';
	const r = await s.sync(games, state); assert.equal(r.added, 2); assert.match(r.problems[0], /Juego 2/);
	s.addFails = null; assert.equal((await s.sync(games, state)).added, 1);
});
test('una lista que no se pudo leer no quita nada', async () => {
	const s = fakeSteam(), state = {}; await s.sync([game(1), game(2)], state);
	const r = await s.sync(undefined, state, true, { problem: 'clave no disponible' }); assert.deepEqual(r.problems, ['clave no disponible']); assert.equal(s.apps.size, 3);
});
test('las carátulas que fallan se reintentan', async () => {
	const s = fakeSteam(), state = {}; s.artFails = true; await s.sync([game(1)], state); s.artFails = false; await s.sync([game(1)], state); await s.sync([game(1)], state);
	assert.equal(s.apps.get(101).art, 2);
});
test('si se interrumpe, cada acceso creado queda anotado', async () => {
	const s = fakeSteam(); let saves = 0;
	const save = async (state) => { await s.save(state); if (++saves === 3) throw new Error('corte'); };
	await sync(library([game(1), game(2), game(3)]), {}, s, save, { add: true }).catch(() => {});
	assert.deepEqual(Object.values(s.saved).map((e) => e.appid).filter((id) => s.apps.has(id)).length, s.apps.size - 1);
});
test('acepta los datos ya interpretados por Millennium y también en texto', () => {
	const list = library([game(1)]);
	assert.deepEqual(decode(list, []), list); assert.deepEqual(decode(JSON.stringify(list), []), list);
	assert.deepEqual(decode('', {}), {}); assert.deepEqual(decode(null, {}), {});
});
test('si no se puede guardar, se detiene en el primer juego', async () => {
	const s = fakeSteam(), games = [game(1), game(2), game(3)];
	await assert.rejects(sync(library(games), {}, s, async () => { throw new Error('disco'); }, { add: true }), /disco/); assert.equal(s.apps.size, 2);
});
test('Quitar respeta los accesos del usuario', async () => {
	const s = fakeSteam(), state = {}; await s.sync([game(1), game(2)], state);
	assert.equal(await removeAll(state, s, s.save), 2); assert.deepEqual([...s.apps.keys()], [1]); assert.deepEqual(s.saved, {});
	assert.equal((await s.sync([game(1), game(2)], state)).added, 2);
});
test('las imágenes van después de los accesos, varias a la vez, y todas quedan guardadas', async () => {
	const s = fakeSteam(), state = {}, games = Array.from({ length: 20 }, (_, i) => game(i)); let now = 0, most = 0, appsAtFirst = 0;
	s.setArt = async () => { appsAtFirst ||= s.apps.size; most = Math.max(most, ++now); await new Promise((r) => setTimeout(r, 2)); now--; return true; };
	const save = s.save; s.save = async (st) => { const copy = structuredClone(st); await new Promise((r) => setTimeout(r, Math.random() * 3)); await save(copy); };
	await s.sync(games, state); assert.equal(most, 6); assert.deepEqual(s.asked, [6, 6, 6, 2]); assert.equal(appsAtFirst, 21); assert.ok(Object.values(s.saved).every((e) => e.art));
});
test('lo que no es un juego se quita, y solo eso', async () => {
	const s = fakeSteam(), state = {}; await s.sync([game(1), game(2), game(3)], state);
	const r = await s.sync([game(1), game(3)], state, true, { hidden: ['ubisoft:2', 'ubisoft:9'] });
	assert.equal(r.removed, 1); assert.deepEqual([...s.apps.keys()], [1, 101, 103]); assert.equal('ubisoft:2' in s.saved, false);
	await s.sync([game(1)], state, false, { hidden: ['ubisoft:3'] }); assert.equal(s.apps.has(103), true);
});
test('las imágenes de una versión anterior se renuevan una sola vez', async () => {
	const s = fakeSteam(), state = {}; await s.sync([game(1)], state); state['ubisoft:1'].art = true;
	await s.sync([game(1)], state); await s.sync([game(1)], state); assert.equal(s.apps.get(101).art, 2); assert.deepEqual(s.apps.get(101).images, { hero: ['ubisoft:1.jpg'] }); assert.equal(s.saved['ubisoft:1'].art, 2);
});
test('al poner la clave solo se repiten las que podían mejorar', async () => {
	const s = fakeSteam(), state = {}; await s.sync([game(1)], state); s.level = 1; await s.sync([game(1), game(2)], state); await s.sync([game(1), game(2)], state);
	assert.equal(s.apps.get(102).art, 1); s.key = true; s.level = 2; await s.sync([game(1), game(2)], state); await s.sync([game(1), game(2)], state);
	assert.deepEqual([s.apps.get(101).art, s.apps.get(102).art], [1, 2]);
});
test('sin red quedan las del launcher y se reintenta', async () => {
	const s = fakeSteam(), state = {}; s.findFails = true; await s.sync([game(1)], state); assert.equal(s.apps.get(101).art, 1); assert.equal(s.apps.get(101).images, undefined); assert.ok(!state['ubisoft:1'].art);
	s.findFails = false; await s.sync([game(1)], state); assert.equal(state['ubisoft:1'].art, 2);
});

test('el mismo juego en dos launchers se añade en los dos', async () => {
	const s = fakeSteam(), state = {}, both = [{ id: 'epic', name: 'Epic', available: true, games: [{ ...game(1), key: 'epic:1' }] }, ...library([game(1)])];
	assert.equal((await sync(both, state, s, s.save, { add: true })).added, 2); assert.equal((await sync(both, state, s, s.save, { add: true })).added, 0); assert.ok(state['epic:1'].appid && state['ubisoft:1'].appid);
});
test('los que una versión anterior dejó fuera por repetidos vuelven con Actualizar, y los borrados no', async () => {
	const s = fakeSteam(), state = { 'ubisoft:1': { appid: null, options: 'x', title: 'Juego 1', repeated: 'steam' }, 'ubisoft:2': { appid: null, options: 'x', title: 'Juego 2' } };
	assert.equal((await s.sync([game(1), game(2)], state, false)).added, 0); const r = await s.sync([game(1), game(2)], state); assert.equal(r.added, 1); assert.ok(s.saved['ubisoft:1'].appid); assert.equal('repeated' in s.saved['ubisoft:1'], false); assert.equal(state['ubisoft:2'].appid, null);
	s.apps.delete(state['ubisoft:1'].appid); await s.sync([game(1), game(2)], state); assert.equal((await s.sync([game(1), game(2)], state)).added, 0);
});
test('las colecciones generales se completan tras añadir, y solo Actualizar las crea', async () => {
	const s = fakeSteam(), state = {}; await s.sync([game(1), game(2)], state); await s.sync([game(1), game(2)], state, false); assert.deepEqual(s.gathered, [[true, 3], [false, 3]]);
	s.gatherFails = true; const r = await s.sync([game(1), game(2), game(3)], state); assert.match(r.problems[0], /nube/); assert.equal(r.added, 1); assert.equal(state['ubisoft:3'].art, 2);
});
test('si el juego cambia de carpeta, el acceso también', async () => {
	const s = fakeSteam(), state = {}, there = { ...game(1, true), exe: '"D:\\u.exe"' }; await s.sync([game(1, true), game(2)], state);
	const r = await s.sync([there, game(2)], state, false); assert.equal(r.updated, 1); assert.equal(s.apps.get(101).exe, there.exe); assert.equal(s.saved['ubisoft:1'].exe, there.exe); assert.equal((await s.sync([there, game(2)], state, false)).updated, 0);
	// The lists saved by older versions do not have the program: it is noted down, and nothing else is touched.
	delete state['ubisoft:1'].exe; const before = s.apps.get(101); before.exe = 'intacto'; s.saved = null; assert.equal((await s.sync([there, game(2)], state, false)).updated, 0); assert.equal(before.exe, 'intacto'); assert.equal(s.saved['ubisoft:1'].exe, there.exe);
	s.saved = null; await s.sync([there, game(2)], state, false); assert.equal(s.saved, null);
});
