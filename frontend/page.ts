// Leaves a launcher that has just been opened in the page of the game. It has no imports, so the tests run it with a made-up launcher.

/** Opening the launcher can include updating it. */
const TWO_MINUTES = 120;

/** The shortcut that Steam starts, from the long number that it uses for games. Zero if it is not a shortcut. */
export function shortcutOf(gameId: unknown): number {
	try {
		return Number(BigInt(String(gameId)) >> 32n);
	} catch {
		return 0;
	}
}

/**
 * "show" makes one attempt: "waiting" and "pressed" ask for another one, and anything else ends it.
 * The launcher may go back to its favourite game while it loads, so the right one has to be seen twice in a row.
 */
export async function goToGame(show: () => Promise<string>, wait: (ms: number) => Promise<void>, cancelled: () => boolean): Promise<boolean> {
	let seen = 0;
	for (let second = 0; second < TWO_MINUTES && !cancelled(); second++) {
		const result = await show();
		if (result === 'done') {
			if (++seen === 2) return true;
		} else if (result === 'waiting' || result === 'pressed') {
			seen = 0;
		} else {
			return false;
		}
		await wait(1000);
	}
	return false;
}
