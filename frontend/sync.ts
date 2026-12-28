// Keeps the Steam library in step with the launchers. It has no imports, so the tests run it with a made-up Steam.

export interface Game {
	key: string;
	title: string;
	installed: boolean;
	exe: string;
	folder: string;
	options: string;
	images: { capsule?: string; hero?: string; logo?: string };
}

export interface Library {
	id: string;
	name: string;
	available: boolean;
	problem?: string;
	/** Only for the launchers that need an account. */
	signed_in?: boolean;
	sign_in_url?: string;
	code_url?: string;
	games?: Game[];
}

/** A shortcut that this plugin created. Without appid, the user deleted it from Steam. */
export interface Entry {
	appid: number | null;
	options: string;
	title: string;
	art?: boolean;
}

export type State = Record<string, Entry>;

export interface Steam {
	exists(appid: number): boolean;
	add(game: Game): Promise<number>;
	remove(appid: number): Promise<void>;
	setOptions(appid: number, options: string): Promise<void>;
	setArt(appid: number, game: Game): Promise<boolean>;
	/** Puts the games in the collection with that name, without touching what it already has. */
	collect(name: string, appids: number[]): Promise<void>;
}

export interface Result {
	added: number;
	updated: number;
	deleted: number;
	problems: string[];
}

/** Millennium parses by itself any text from the backend that looks like JSON; other versions may hand over the text. */
export function decode<T>(value: unknown, empty: T): T {
	if (typeof value === 'string') return value ? JSON.parse(value) : empty;
	return (value ?? empty) as T;
}

const ART_AT_ONCE = 4;

type Save = (state: State) => Promise<void>;

/** All our shortcuts gone at once is a library that is still loading, not a person deleting them one by one. */
export function libraryIsReady(state: State, steam: Steam): boolean {
	const ids = Object.values(state).flatMap((entry) => (entry.appid ? [entry.appid] : []));
	return ids.length < 2 || ids.some((id) => steam.exists(id));
}

export async function sync(libraries: Library[], state: State, steam: Steam, save: Save, options: { add: boolean; onProgress?: (text: string) => void }): Promise<Result> {
	const result: Result = { added: 0, updated: 0, deleted: 0, problems: [] };
	if (!libraryIsReady(state, steam)) {
		result.problems.push('Steam aún no ha cargado los juegos añadidos. Inténtalo de nuevo en un momento.');
		return result;
	}
	const withoutArt: [Entry, Game][] = [];
	for (const library of libraries) {
		if (library.problem) result.problems.push(library.problem);
		const games = library.games ?? [];
		const fresh: number[] = [];
		for (const [index, game] of games.entries()) {
			let entry = state[game.key];
			if (entry?.appid && !steam.exists(entry.appid)) {
				// Deleted by the user: remembered, so that it does not come back.
				entry.appid = null;
				result.deleted++;
				await save(state);
			}
			if (!entry) {
				if (!options.add) continue;
				options.onProgress?.(`${library.name}: ${index + 1} de ${games.length}`);
				let appid: number;
				try {
					appid = await steam.add(game);
				} catch (error) {
					result.problems.push(`${game.title}: ${error instanceof Error ? error.message : error}`);
					continue;
				}
				entry = state[game.key] = { appid, options: game.options, title: game.title };
				fresh.push(appid);
				result.added++;
				// One by one, and a failure ends everything: there must not be shortcuts that nobody remembers.
				await save(state);
			}
			if (!entry.appid) continue;
			if (entry.options !== game.options) {
				await steam.setOptions(entry.appid, game.options);
				entry.options = game.options;
				await save(state);
				result.updated++;
			}
			if (!entry.art && options.add) withoutArt.push([entry, game]);
		}
		if (fresh.length) {
			await steam.collect(library.name, fresh).catch((error) => {
				result.problems.push(`Colección ${library.name}: ${error instanceof Error ? error.message : error}`);
			});
		}
	}

	// Pictures at the end and several at once: with hundreds of games they take minutes.
	let done = 0;
	let saving = Promise.resolve();
	const total = withoutArt.length;
	const paint = async () => {
		for (let next = withoutArt.shift(); next; next = withoutArt.shift()) {
			const [entry, game] = next;
			entry.art = await steam.setArt(entry.appid!, game).catch(() => false);
			options.onProgress?.(`Imágenes: ${++done} de ${total}`);
			// One save after another, so that an older list never overwrites a newer one.
			if (entry.art) await (saving = saving.then(() => save(state)));
		}
	};
	await Promise.all(Array.from({ length: ART_AT_ONCE }, paint));
	return result;
}

/** Takes away only what this plugin added. */
export async function removeAll(state: State, steam: Steam, save: Save): Promise<number> {
	let removed = 0;
	for (const [key, entry] of Object.entries(state)) {
		if (entry.appid && steam.exists(entry.appid)) {
			await steam.remove(entry.appid);
			removed++;
		}
		delete state[key];
		await save(state);
	}
	return removed;
}
