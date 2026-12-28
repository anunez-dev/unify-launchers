// node --test pruebas/account.test.mjs      Reading the list from the account's page, with a made-up browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BATTLENET, EA, readAccount, SignedOut } from '../frontend/account.ts';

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
test('EA: reconoce sus páginas y saca solo el permiso', async () => {
	assert.ok(!EA.isAccount(EA.url) && EA.isAccount(EA.quietUrl) && EA.isSignIn('https://signin.ea.com/p/juno/login?x=https%3A%2F%2Faccounts.ea.com%2Fconnect%2Fauth'));
	for (const url of ['https://accounts.ea.com.malo.com/connect/auth?client_id=ORIGIN_JS_SDK', 'https://signin.ea.com/p/juno/login?u=https://accounts.ea.com/connect/auth', 'http://accounts.ea.com/connect/auth?client_id=ORIGIN_JS_SDK', 'https://accounts.ea.com/connect/auth?client_id=EADOTCOM-WEB-SERVER&response_type=code', 'https://www.ea.com/']) assert.ok(!EA.isAccount(url), url);
	const run = (answer) => new Function('fetch', `return ${EA.script}`)(async (url) => { assert.equal(url, EA.quietUrl); return { status: 200, json: async () => answer }; });
	assert.equal(await run({ access_token: 'abc', expires_in: '3599' }), 'abc'); await assert.rejects(run({ error: 'login_required' }), /login_required/);
});
test('EA: oculta y sin sesión, lo dice enseguida; a la vista, espera', async () => {
	const site = { ...BATTLENET, quietUrl: 'https://account.battle.net/quieto', over: /login_required/ };
	const b = fake([ACCOUNT], async () => { throw new Error('Error: login_required'); }); await assert.rejects(readAccount(b, site, { hidden: true }), SignedOut); assert.equal(b.ran, 1); assert.deepEqual(b.opened, [[site.quietUrl, true]]);
	const c = fake([ACCOUNT, SIGN_IN, ACCOUNT], async (n) => { if (n < 2) throw new Error('login_required'); return 'ok'; }); assert.equal(await readAccount(c, site, { hidden: false }), 'ok'); assert.deepEqual(c.opened, [[site.url, false]]);
});
test('EA: se entra por su web y de ahí se pasa al permiso', async () => {
	for (const url of ['https://www.ea.com/', 'https://www.ea.com/es-es', 'https://www.ea.com/news/login-rewards', 'https://www.ea.com/?x=/login', 'https://myaccount.ea.com/cp-ui/aboutme/index']) assert.ok(EA.isLanding(url), url);
	assert.ok(EA.isLanding(EA.url));
	for (const url of ['https://myaccount.ea.com/am/callback/authorization?code=abc', 'https://www.ea.com/login_check?code=abc', 'https://www.ea.com/es-es/login?x=1', 'https://www.ea.com/es-es/login/', 'https://signin.ea.com/p/juno/login', EA.quietUrl, 'https://www.ea.com.malo.com/', 'http://www.ea.com/']) assert.ok(!EA.isLanding(url), url);
	const LOGIN = 'https://signin.ea.com/p/juno/login?fid=secreto', HOME = 'https://myaccount.ea.com/am/ui/account-information';
	// A browser that goes where it is told two seconds later.
	const make = (path, valid) => { const b = { second: -1, at: 0, path, opened: [], moves: [], next: null, open: async (url, hidden) => void b.opened.push([url, hidden]), close: () => (b.closed = true), isOpen: () => b.second < 100,
		list: async () => { if (b.next && b.second >= b.next[0]) { b.path = b.next[1]; b.at = 0; b.next = null; if (b.path[0] === LOGIN) valid.now = true; } return [{ id: 'p', url: b.path[Math.min(b.at++, b.path.length - 1)] }]; }, wait: async () => void b.second++,
		run: async (id, script) => { const to = /^location\.replace\("(.*)"\)$/.exec(script)?.[1]; if (to) { b.moves.push(to); b.next = [b.second + 2, to === EA.url ? [LOGIN, LOGIN, HOME] : [to]]; return; } if (!valid.now) throw new Error('Error: login_required'); return 'permiso'; } }; return b; };
	const b = make([EA.url, EA.url, LOGIN, LOGIN, EA.url, 'https://myaccount.ea.com/am/callback/authorization?code=x', HOME], { now: true }); assert.equal(await readAccount(b, EA, { hidden: false }), 'permiso'); assert.deepEqual(b.opened, [[EA.url, false]]); assert.deepEqual(b.moves, [EA.quietUrl]); assert.ok(b.closed);
	const c = make([HOME], { now: false }); assert.equal(await readAccount(c, EA, { hidden: false }), 'permiso'); assert.deepEqual(c.moves, [EA.quietUrl, EA.url, EA.quietUrl]);
	const d = make([HOME], {}); d.run = async (id, script) => void d.moves.push(script); await assert.rejects(readAccount(d, EA, { hidden: false }), /se cerró/); assert.equal(d.moves.length, 6, 'no da vueltas sin fin');
	const e = make([EA.quietUrl], { now: false }); await assert.rejects(readAccount(e, EA, { hidden: true }), SignedOut); assert.deepEqual(e.opened, [[EA.quietUrl, true]]); assert.equal(e.moves.length, 0);
});
