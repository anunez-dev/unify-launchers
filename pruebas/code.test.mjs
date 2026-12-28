// node --test pruebas/code.test.mjs      Waiting for the sign-in, with made-up pages.
import test from 'node:test';
import assert from 'node:assert/strict';
import { isCodePage, waitForCode } from '../frontend/code.ts';

const CODE = 'https://www.epicgames.com/id/api/redirect', LOGIN = `https://www.epicgames.com/id/login?redirectUrl=${encodeURIComponent(CODE)}`;
const json = (code) => JSON.stringify({ redirectUrl: 'https://localhost/x', authorizationCode: code });
// Each step is the list of open pages in that second; the last one stays.
function browser(...steps) {
	let second = 0; const b = { opened: [], read: [], open: async (url) => { b.opened.push(url); }, close: () => b.opened.push('cerrada'), isOpen: () => second < b.closesAt, closesAt: Infinity, wait: async () => { second++; }, second: () => second,
		list: async () => { const now = steps[Math.min(second, steps.length - 1)]; if (now instanceof Error) throw now; return now.map(([url], id) => ({ id: String(id), url })); },
		text: async (id) => { const [url, text] = steps[Math.min(second, steps.length - 1)][id]; b.read.push(url); return text; } };
	return b;
}
const go = (b, cancelled = () => false) => waitForCode(b, LOGIN, CODE, cancelled);

test('espera a la página del código y cierra la ventana', async () => {
	const b = browser([], [[LOGIN, 'formulario']], [[LOGIN, 'formulario']], [[`${CODE}?clientId=1`, json('abc')]]);
	assert.equal(await go(b), 'abc'); assert.deepEqual(b.opened, [LOGIN, 'cerrada']); assert.deepEqual(b.read, [`${CODE}?clientId=1`]);
});
test('solo lee la dirección exacta', () => {
	for (const url of [LOGIN, 'https://malo.com/?https://www.epicgames.com/id/api/redirect', `${CODE}or`, 'https://www.epicgames.com.malo.com/id/api/redirect']) assert.equal(isCodePage(url, CODE), false, url);
});
test('ignora el código de una sesión anterior', async () => {
	const old = [`${CODE}?a`, json('viejo')]; assert.equal(await go(browser([old], [old], [[LOGIN, '']], [[`${CODE}?a`, json('nuevo')]])), 'nuevo');
});
test('aguanta una página a medio cargar o sin código', async () => {
	assert.equal(await go(browser([], [[CODE, '']], new Error('cerrada'), [[CODE, json(null)]], [[CODE, json('x1')]])), 'x1');
});
test('avisa pronto si la página no se abrió dentro de Steam', async () => {
	const b = browser([['https://store.steampowered.com/', '']]); await assert.rejects(go(b), /no abrió/); assert.ok(b.second() < 30);
});
test('se puede cancelar', async () => { const b = browser([[LOGIN, '']]); await assert.rejects(go(b, () => b.second() > 3), /cancelado/); assert.deepEqual(b.opened, [LOGIN, 'cerrada']); });
test('si se cierra la ventana lo dice, con la última página y sin sus datos', async () => {
	const b = browser([[`${LOGIN}&secreto=1`, '']]); b.closesAt = 5;
	await assert.rejects(go(b), (e) => /se cerró/.test(e.message) && e.message.endsWith('https://www.epicgames.com/id/login')); assert.equal(b.second(), 5);
});
test('vale aunque la ventana se cierre justo al llegar el código', async () => {
	const b = browser([], [[CODE, json('fin')]]); b.closesAt = 1; assert.equal(await go(b), 'fin');
});
test('no espera para siempre y dice el motivo', async () => {
	await assert.rejects(go(browser([[LOGIN, '']])), /tiempo/); const b = browser(new Error('Target.getTargets prohibido')); await assert.rejects(go(b), /prohibido/); assert.ok(b.second() < 30);
});
