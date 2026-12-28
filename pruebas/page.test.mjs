// node --test pruebas/page.test.mjs      Going to the page of a game, with a made-up launcher.
import test from 'node:test';
import assert from 'node:assert/strict';
import { goToGame, shortcutOf } from '../frontend/page.ts';

async function go(steps, cancelAt = Infinity) {
	let second = 0, asked = 0;
	const found = await goToGame(async () => { asked++; return steps[Math.min(second, steps.length - 1)]; }, async () => void second++, () => second >= cancelAt);
	return { found, asked };
}
test('espera al launcher, pulsa el juego y comprueba que se queda', async () => {
	assert.deepEqual(await go(['waiting', 'waiting', 'pressed', 'done', 'done']), { found: true, asked: 5 });
	assert.deepEqual(await go(['pressed', 'done', 'pressed', 'done', 'done']), { found: true, asked: 5 });
});
test('termina si el juego está instalado, no es de ese launcher o algo falla', async () => {
	for (const end of ['installed', 'unknown', 'failed', undefined]) assert.deepEqual(await go([end]), { found: false, asked: 1 });
});
test('no insiste para siempre, y para al abrir otro juego', async () => {
	assert.deepEqual(await go(['waiting']), { found: false, asked: 120 }); assert.deepEqual(await go(['waiting'], 3), { found: false, asked: 3 });
});
test('reconoce el acceso por el número de Steam', () => {
	const appid = 3405691582; assert.equal(shortcutOf(((BigInt(appid) << 32n) | 0x02000000n).toString()), appid); assert.equal(shortcutOf('1174180'), 0); assert.equal(shortcutOf(undefined), 0); assert.equal(shortcutOf('x'), 0);
});
