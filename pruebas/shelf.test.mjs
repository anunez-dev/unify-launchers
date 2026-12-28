// What the panel says of each launcher.   node --test pruebas/shelf.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { describe, headline, outcome, plural, shelfOf } from '../frontend/shelf.ts';

const game = (key, installed = false) => ({ key, title: key, installed });
const library = (games, more = {}) => ({ id: 'x', name: 'X', available: true, games, ...more });
const said = (lib, state = {}) => describe(lib, shelfOf(lib, state));

test('installed games come first, and those deleted by hand are neither shown nor pending', () => {
	const shelf = shelfOf(library([game('a'), game('b', true), game('c'), game('d'), game('e')]), { a: { appid: 1 }, b: { appid: 2 }, c: { appid: null }, d: { appid: null, repeated: 'steam' } });
	assert.deepEqual(shelf.shortcuts.map(({ appid }) => appid), [2, 1]);
	assert.equal(shelf.pending, 2); // "d", left out by an older version, and "e"
	assert.equal(shelf.installed, 1);
	assert.equal(shelf.total, 5);
});

test('each launcher says what is going on', () => {
	assert.equal(said(library([game('a', true)]), { a: { appid: 1 } }), '1 instalado');
	assert.equal(said(library([game('a', true), game('b')], { note: 'Falta instalar X' }), { a: { appid: 1 } }), '1 instalado, 1 por añadir. Falta instalar X.');
	assert.equal(said(library(undefined, { signed_in: false })), 'Inicia sesión para ver tus juegos.');
	assert.equal(said(library([game('a')], { signed_in: false })), 'La sesión ha caducado. Sus juegos se conservan.');
	assert.equal(said(library([game('a')], { signed_in: true, problem: 'X no responde' })), 'X no responde');
	assert.equal(said({ id: 'x', name: 'X', available: false }), 'No está instalado en este equipo.');
	assert.equal(said({ id: 'x', name: 'X', available: false, problem: 'error interno' }), 'error interno');
});

test('the headline and the outcome', () => {
	assert.deepEqual(headline(0, [], true), { title: 'Trae tus juegos a Steam', text: 'Inicia sesión en tus launchers y pulsa Actualizar.' });
	assert.deepEqual(headline(5, [{ pending: 1 }, { pending: 0 }], false), { title: '5 juegos en Steam', text: 'Hay 1 juego por añadir.' });
	assert.equal(headline(1, [{ pending: 0 }], true).title, '1 juego en Steam');
	assert.equal(outcome({ added: 0, updated: 0, removed: 0 }), 'Todo está al día.');
	assert.equal(outcome({ added: 1, updated: 2, removed: 0 }), '1 juego añadido. 2 juegos actualizados.');
	assert.equal(plural(2, 'juego'), '2 juegos');
});
