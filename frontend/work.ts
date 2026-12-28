// What the plugin does and how it is going. It lives outside the panel, which Millennium destroys every time that the person closes it.
import { SignedOut } from './account';
import { outcome, plural } from './shelf';
import { askForCode, forgetSession, openPage, readGames } from './signin';
import { account, steam, steamIsReady, wait } from './steam';
import { decode, removeAll, sync, type Library, type State } from './sync';

export interface Note {
	text: string;
	problems?: string[];
}

export interface View {
	/** Nothing until they are read for the first time. */
	libraries?: Library[];
	state: State;
	hasKey: boolean;
	working?: 'update' | 'account' | 'key' | 'clear';
	/** Launcher whose sign-in window is open. */
	waiting?: string;
	progress?: { text: string; fraction?: number };
	/** Answers, next to what the person pressed: "update", "key", "clear" or the id of a launcher. */
	notes: Record<string, Note>;
}

let view: View = { state: {}, hasKey: false, notes: {} };
const listeners = new Set<() => void>();

export const current = () => view;

export function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => void listeners.delete(listener);
}

function change(part: Partial<View>) {
	view = { ...view, ...part };
	listeners.forEach((listener) => listener());
}

const note = (place: string, text: string, problems?: string[]) => change({ notes: { ...view.notes, [place]: { text, problems } } });
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

let busy = false;

const readLibraries = async (): Promise<Library[]> => decode(await backend.get_libraries(), []);

// The shortcuts belong to one Steam account, so each account has its own list.
async function readStates(): Promise<Record<string, State>> {
	return decode(await backend.load_state(), {});
}

async function withState<T>(work: (state: State, save: (state: State) => Promise<void>) => Promise<T>): Promise<T> {
	if (busy) throw new Error('Ya hay una actualización en marcha.');
	if (!steamIsReady()) throw new Error('Steam aún está cargando.');
	busy = true;
	try {
		const states = await readStates();
		const user = account();
		let checked = false;
		const save = async (state: State) => {
			states[user] = state;
			if (!(await backend.save_state(JSON.stringify(states)))) throw new Error('No se pudo guardar la lista de accesos.');
			if (checked) return;
			const count = Object.keys((await readStates())[user] ?? {}).length;
			if (count !== Object.keys(state).length) throw new Error('La lista de accesos no se guardó bien.');
			checked = true;
		};
		return await work(states[user] ?? {}, save);
	} finally {
		busy = false;
	}
}

/** Changes Install into Play, and back. New games are only added with the button. */
export async function followChanges() {
	if (busy || !steamIsReady()) return;
	try {
		await withState(async (state, save) => {
			if (Object.keys(state).length) await sync(await readLibraries(), state, steam, save, { add: false });
		});
	} catch (error) {
		console.warn('Unify Launchers:', error);
	}
}

/** The game of that shortcut, if this plugin added it. */
export async function keyOf(appid: number): Promise<string | undefined> {
	return Object.entries((await readStates())[account()] ?? {}).find(([, entry]) => entry.appid === appid)?.[0];
}

export async function refresh() {
	try {
		const [libraries, states, hasKey] = await Promise.all([readLibraries(), readStates(), steam.hasArtKey()]);
		// While an update runs, it is the one that knows.
		change(view.working === 'update' ? { hasKey } : { libraries, state: states[account()] ?? {}, hasKey });
	} catch (error) {
		console.error('Unify Launchers:', error);
		note('update', message(error));
	}
}

async function run(working: View['working'], place: string, work: () => Promise<Note | string>) {
	if (view.working) return;
	const { [place]: _, ...notes } = view.notes;
	change({ working, notes });
	try {
		// The check of every minute takes a moment, and it is not something that the person has to know about.
		for (let tries = 0; busy && tries < 100; tries++) await wait(100);
		const done = await work();
		if (typeof done === 'string') note(place, done);
		else note(place, done.text, done.problems);
	} catch (error) {
		console.error('Unify Launchers:', error);
		note(place, message(error));
	}
	change({ working: undefined, waiting: undefined, progress: undefined });
	await refresh();
}

/** What the backend answers when it is asked to do something. */
interface Answer {
	ok: boolean;
	problem?: string;
	problems?: string[];
	url?: string;
}

const answer = (value: unknown) => decode<Answer>(value, { ok: false, problem: 'El plugin no respondió.' });

/** Launchers whose list is in a website: it is read again without showing anything. Returns the problems. */
async function updateFromPages(libraries: Library[]): Promise<string[]> {
	const problems: string[] = [];
	for (const { id, name } of libraries.filter((library) => library.page_session && library.signed_in)) {
		try {
			const { ok, problem } = answer(await backend.sign_in(id, await readGames(id, true)));
			if (!ok) problems.push(problem!);
		} catch (error) {
			if (error instanceof SignedOut) await backend.expire(id);
			problems.push(error instanceof SignedOut ? `La sesión de ${name} ha caducado. Vuelve a iniciar sesión.` : `${name}: ${message(error)}`);
		}
	}
	return problems;
}

export const update = () =>
	run('update', 'update', () =>
		withState(async (state, save) => {
			change({ notes: {}, progress: { text: 'Leyendo las bibliotecas' } });
			const { problems = [] } = answer(await backend.update_libraries());
			problems.push(...(await updateFromPages(await readLibraries())));
			const libraries = await readLibraries();
			change({ libraries, state });
			const result = await sync(libraries, state, steam, save, { add: true, onProgress: (text, fraction) => change({ progress: { text, fraction } }) });
			// Those of a launcher are already in its shelf.
			const shown = new Set(libraries.map((library) => library.problem));
			return { text: outcome(result), problems: [...problems, ...result.problems].filter((problem) => !shown.has(problem)) };
		}),
	);

let cancelled = false;

export const cancelSignIn = () => void (cancelled = true);

export const signIn = (library: Library) =>
	run('account', library.id, async () => {
		cancelled = false;
		change({ waiting: library.id });
		let code: string;
		try {
			code = library.page_session ? await readGames(library.id, false, () => cancelled) : await askForCode(library.sign_in_url!, library.code_url!, () => cancelled);
		} finally {
			change({ waiting: undefined });
		}
		const { ok, problem, url } = answer(await backend.sign_in(library.id, code));
		if (url) await openPage(url);
		if (!ok) return `${problem}${url ? ' Hazlo en la ventana que se abre y vuelve a iniciar sesión aquí.' : ''}`;
		return 'Sesión iniciada. Pulsa Actualizar para añadir sus juegos.';
	});

export const signOut = (library: Library) =>
	run('account', library.id, async () => {
		const { ok, problem } = answer(await backend.sign_out(library.id));
		const forgotten = !library.page_session || (await forgetSession(library.id).then(() => true, () => false));
		if (!ok) return problem!;
		return forgotten ? 'Sesión cerrada. Sus juegos siguen en Steam.' : 'Lista borrada, pero su web puede seguir con la sesión abierta en el navegador de Steam.';
	});

export const saveKey = (text: string) =>
	run('key', 'key', async () => {
		const { ok, problem } = answer(await backend.save_art_key(text.trim()));
		if (!ok) return problem!;
		return text ? 'Clave guardada. Pulsa Actualizar para buscar las imágenes que faltan.' : 'Clave quitada.';
	});

export const clear = () => run('clear', 'clear', () => withState(async (state, save) => `${plural(await removeAll(state, steam, save), 'juego quitado', 'juegos quitados')}.`));
