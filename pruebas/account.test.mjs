// node --test pruebas/account.test.mjs      Reading the list from the account's page, with a made-up browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BATTLENET, readAccount, SignedOut } from '../frontend/account.ts';

const ACCOUNT = 'https://account.battle.net/overview', SIGN_IN = 'https://eu.battle.net/login/es-es/?ref=secreto';
function fake(steps, run = async () => '{"games":[]}') {
	const b = { second: -1, opened: [], closed: 0, ran: 0, closeAt: Infinity, open: async (url, hidden) => void b.opened.push([url, hidden]), close: () => b.closed++, isOpen: () => b.second < b.closeAt,
		list: async () => { const url = steps[Math.min(b.second, steps.length - 1)]; if (url === 'fallo') throw new Error('sin respuesta'); return [{ id: 'otra', url: 'https://steamloopback.host/' }, ...(url ? [{ id: 'p', url }] : [])]; },
		run: async (id, script) => { assert.equal(id, 'p'); assert.equal(script, BATTLENET.script); b.ran++; return run(b.ran); }, wait: async () => void b.second++ };
	return b;
}
test('espera a que la persona inicie sesión y cierra la ventana', async () => {
	const b = fake([null, 'fallo', SIGN_IN, SIGN_IN, SIGN_IN, SIGN_IN, SIGN_IN, SIGN_IN, SIGN_IN, 'https://account.battle.net/oauth2/x', ACCOUNT]);
	assert.equal(await readAccount(b, BATTLENET, { hidden: false }), '{"games":[]}'); assert.deepEqual(b.opened, [['https://account.battle.net/', false]]); assert.equal(b.closed, 1); assert.equal(b.ran, 1);
});
test('oculta, si pide la contraseña la sesión ha caducado', async () => {
	const b = fake([null, SIGN_IN]); await assert.rejects(readAccount(b, BATTLENET, { hidden: true }), SignedOut); assert.equal(b.closed, 1); assert.ok(b.second < 10);
});
test('oculta, un fallo pasajero no es una sesión caducada', async () => {
	const b = fake([ACCOUNT], async (n) => { if (n < 4) throw new Error('HTTP 503'); return 'ok'; }); assert.equal(await readAccount(b, BATTLENET, { hidden: true }), 'ok');
	const c = fake([ACCOUNT], async () => { throw new Error('HTTP 503'); }); await assert.rejects(readAccount(c, BATTLENET, { hidden: true }), (e) => !(e instanceof SignedOut) && /503/.test(e.message)); assert.equal(c.closed, 1);
	const d = fake([null]); await assert.rejects(readAccount(d, BATTLENET, { hidden: true }), /no respondió/);
});
test('cancelar o cerrar la ventana termina, sin enseñar secretos', async () => {
	const b = fake([SIGN_IN]); b.closeAt = 3; await assert.rejects(readAccount(b, BATTLENET, { hidden: false }), (e) => /se cerró/.test(e.message) && !/secreto/.test(e.message));
	const c = fake([SIGN_IN]); await assert.rejects(readAccount(c, BATTLENET, { hidden: false, cancelled: () => c.second > 2 }), /cancelado/); assert.equal(c.closed, 1);
});
test('solo vale la web de la cuenta', () => {
	for (const url of [ACCOUNT, 'https://account.battle.net/', 'https://account.battle.net/games?x=1']) assert.ok(BATTLENET.isAccount(url), url);
	for (const url of [SIGN_IN, 'https://account.battle.net/login/es', 'https://account.battle.net/oauth2/authorization', 'https://account.battle.net.malo.com/', 'https://malo.com/?https://account.battle.net/', 'http://account.battle.net/']) assert.ok(!BATTLENET.isAccount(url), url);
	for (const url of [SIGN_IN, 'https://account.battle.net/login/es', 'https://us.account.battle.net/login/en/?a']) assert.ok(BATTLENET.isSignIn(url), url); assert.ok(!BATTLENET.isSignIn(ACCOUNT));
});
test('de la respuesta solo salen los juegos', async () => {
	const answers = { '/api/games-and-subs': { gameAccounts: [{ titleId: 21297, localizedGameName: 'StarCraft', gameAccountName: 'privado' }] }, '/api/classic-games': { classicGames: [{ localizedGameName: 'Diablo® II', cdKey: 'privado' }] } };
	const run = (status) => new Function('fetch', `return ${BATTLENET.script}`)(async (url) => ({ ok: status === 200, status, json: async () => answers[url] }));
	assert.deepEqual(JSON.parse(await run(200)), { games: [{ id: 21297, name: 'StarCraft' }], classics: [{ name: 'Diablo® II' }] }); await assert.rejects(run(401), /401/);
	answers['/api/classic-games'] = {}; await assert.rejects(run(200), /desconocida/);
});
