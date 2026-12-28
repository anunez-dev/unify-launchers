// Keeps the Steam library in step with the launchers. It has no imports, so the tests run it with a made-up Steam.

export interface Game {
	key: string;
	title: string;
	/** Equal in every launcher that has the same game. */
	same: string;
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
	/** Keys of what the launcher sells but is not a game. */
	hidden?: string[];
	/** It sells games of other companies, so their own launchers go before it. */
	general?: boolean;
	/** The list is read in the launcher's website, where the session stays. */
	page_session?: boolean;
	note?: string;
}

/** For each picture, where to look for it, the best place first. */
export type Pictures = Partial<Record<'capsule' | 'header' | 'hero' | 'logo' | 'icon', string[]>>;

/** Better pictures than the launcher's. Level 2 is final, 1 could improve with a SteamGridDB key, and 0 has to be tried again. */
export interface Found {
	level: number;
	images?: Pictures;
}

/** A shortcut that this plugin created. Without appid, the user deleted it from Steam, or it is repeated. */
export interface Entry {
	appid: number | null;
	options: string;
	/** Its program. Older versions did not save it. */
	exe?: string;
	title: string;
	/** Level of its pictures. Older versions saved true. */
	art?: number | boolean;
	/** The library that already has this game: STEAM or the id of a launcher. */
	repeated?: string;
}

export type State = Record<string, Entry>;

export interface Steam {
	exists(appid: number): boolean;
	/** The "same" of the games in the Steam library, also those lent by the family. */
	owned(): Promise<string[]>;
	add(game: Game): Promise<number>;
	remove(appid: number): Promise<void>;
	/** Another program or other options for the same shortcut. */
	setTarget(appid: number, game: Game): Promise<void>;
	hasArtKey(): Promise<boolean>;
	/** Pictures for those games, by key. */
	findArt(games: Game[]): Promise<Record<string, Found>>;
	/** False if any of them could not be put. */
	setArt(appid: number, game: Game, images?: Pictures): Promise<boolean>;
	/** Puts the games in the collection with that name, without touching what it already has. */
	collect(name: string, appids: number[]): Promise<void>;
	/** Puts what is missing in the collections of Steam's games and of all games. They are only created when asked to. */
	gather(create: boolean): Promise<void>;
}

export interface Result {
	added: number;
	updated: number;
	deleted: number;
	/** Things that are not games, added by an older version. */
	removed: number;
	/** Games left out because another library already has them. */
	repeated: number;
	problems: string[];
}

/** Millennium parses by itself any text from the backend that looks like JSON; other versions may hand over the text. */
export function decode<T>(value: unknown, empty: T): T {
	if (typeof value === 'string') return value ? JSON.parse(value) : empty;
	return (value ?? empty) as T;
}

const ART_AT_ONCE = 6;
const STEAM = 'steam';

type Save = (state: State) => Promise<void>;

/** All our shortcuts gone at once is a library that is still loading, not a person deleting them one by one. */
export function libraryIsReady(state: State, steam: Steam): boolean {
	const ids = Object.values(state).flatMap((entry) => (entry.appid ? [entry.appid] : []));
	return ids.length < 2 || ids.some((id) => steam.exists(id));
}

export async function sync(libraries: Library[], state: State, steam: Steam, save: Save, options: { add: boolean; onProgress?: (text: string) => void }): Promise<Result> {
	const result: Result = { added: 0, updated: 0, deleted: 0, removed: 0, repeated: 0, problems: [] };
	if (!libraryIsReady(state, steam)) {
		result.problems.push('Steam aún no ha cargado los juegos añadidos. Inténtalo de nuevo en un momento.');
		return result;
	}
	const withoutArt: [Entry, Game][] = [];
	// Who has each game. Steam goes first, then the launchers with their own games, and the general shops at the end.
	// If Steam's list cannot be read this fails, and nothing is touched.
	let unsaved = false;
	const owner = new Map<string, string>(options.add ? (await steam.owned()).map((same) => [same, STEAM]) : []);
	const ordered = [...libraries].sort((a, b) => Number(a.general ?? false) - Number(b.general ?? false));
	/** While a launcher cannot be read, what it has is not known, so its games stay as they were. */
	const unread = (id: string) => libraries.some((library) => library.id === id && (library.problem || !library.games?.length));
	const enough = options.add && (await steam.hasArtKey()) ? 2 : 1;
	for (const library of ordered) {
		if (library.problem) result.problems.push(library.problem);
		for (const key of options.add ? (library.hidden ?? []) : []) {
			const entry = state[key];
			if (!entry) continue;
			if (entry.appid && steam.exists(entry.appid)) {
				await steam.remove(entry.appid);
				result.removed++;
			}
			delete state[key];
			await save(state);
		}
		const games = library.games ?? [];
		const fresh: number[] = [];
		for (const [index, game] of games.entries()) {
			let entry: Entry | undefined = state[game.key];
			if (entry?.appid && !steam.exists(entry.appid)) {
				// Deleted by the user: remembered, so that it does not come back.
				entry.appid = null;
				result.deleted++;
				await save(state);
			}
			const first = owner.get(game.same);
			if (options.add && first && first !== library.id) {
				// One that the user deleted stays deleted, even if the other library loses the game.
				if (entry && !entry.appid && !entry.repeated) continue;
				if (entry?.appid) await steam.remove(entry.appid);
				if (!entry?.repeated) result.repeated++;
				if (entry?.repeated === first) continue;
				state[game.key] = { appid: null, options: game.options, title: game.title, repeated: first };
				await save(state);
				continue;
			}
			// The other library no longer has it.
			if (options.add && entry?.repeated && !unread(entry.repeated)) entry = undefined;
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
				entry = state[game.key] = { appid, options: game.options, exe: game.exe, title: game.title };
				fresh.push(appid);
				result.added++;
				// One by one, and a failure ends everything: there must not be shortcuts that nobody remembers.
				await save(state);
			}
			if (!entry.appid) continue;
			owner.set(game.same, library.id);
			if (entry.exe === undefined) {
				entry.exe = game.exe;
				unsaved = true;
			}
			// The same game can be in another folder now.
			if (entry.options !== game.options || entry.exe !== game.exe) {
				await steam.setTarget(entry.appid, game);
				entry.options = game.options;
				entry.exe = game.exe;
				await save(state);
				result.updated++;
			}
			if (options.add && !(typeof entry.art === 'number' && entry.art >= enough)) withoutArt.push([entry, game]);
		}
		if (fresh.length) {
			await steam.collect(library.name, fresh).catch((error) => {
				result.problems.push(`Colección ${library.name}: ${error instanceof Error ? error.message : error}`);
			});
		}
	}

	if (unsaved) await save(state);

	await steam.gather(options.add).catch((error) => {
		result.problems.push(`Colecciones: ${error instanceof Error ? error.message : error}`);
	});

	// Pictures at the end and several at once: with hundreds of games they take minutes.
	let done = 0;
	const total = withoutArt.length;
	const batches: [Entry, Game][][] = [];
	while (withoutArt.length) batches.push(withoutArt.splice(0, ART_AT_ONCE));
	const look = (batch?: [Entry, Game][]): Promise<Record<string, Found>> => (batch ? steam.findArt(batch.map(([, game]) => game)).catch(() => ({})) : Promise.resolve({}));
	let next = look(batches[0]);
	for (const [index, batch] of batches.entries()) {
		const found = await next;
		// Looks for the following ones while these are being painted.
		next = look(batches[index + 1]);
		await Promise.all(
			batch.map(async ([entry, game]) => {
				const { level = 0, images } = found[game.key] ?? {};
				const good = await steam.setArt(entry.appid!, game, images).catch(() => false);
				if (good && level) entry.art = level;
				options.onProgress?.(`Imágenes: ${++done} de ${total}`);
			}),
		);
		await save(state);
	}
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
