import { definePlugin } from 'millennium';
import { goToGame, shortcutOf } from './page';
import { Panel } from './panel';
import { onStart, wait } from './steam';
import { followChanges, keyOf } from './work';

const CHECK_EVERY = 60_000;

let started = 0;

/** Some launchers have no order to open a game: once open, the game is selected in their window. */
async function followStart(gameId: unknown) {
	const mine = ++started;
	const appid = shortcutOf(gameId);
	if (!appid) return;
	try {
		const key = await keyOf(appid);
		if (key) await goToGame(() => backend.show_game(key), wait, () => mine !== started);
	} catch (error) {
		console.warn('Unify Launchers:', error);
	}
}

const Icon = () => (
	<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
		<path d="M4 3h3v18H4zM9 3h3v18H9zM14.2 4l2.9-.8 4.7 17.4-2.9.8z" />
	</svg>
);

export default definePlugin(() => {
	setInterval(followChanges, CHECK_EVERY);
	onStart(followStart);
	return { title: 'Unify Launchers', icon: <Icon />, content: <Panel /> };
});
