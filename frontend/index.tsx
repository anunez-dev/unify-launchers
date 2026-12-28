import { definePlugin, DialogButton, Field, TextField } from 'millennium';
import { useEffect, useRef, useState } from 'react';
import { SignedOut } from './account';
import { goToGame, shortcutOf } from './page';
import { askForCode, forgetSession, openPage, readGames } from './signin';
import { account, onStart, steam, steamIsReady, wait } from './steam';
import { decode, removeAll, sync, type Library, type State } from './sync';

const CHECK_EVERY = 60_000;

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
async function followChanges() {
	if (busy || !steamIsReady()) return;
	try {
		await withState(async (state, save) => {
			if (Object.keys(state).length) await sync(await readLibraries(), state, steam, save, { add: false });
		});
	} catch (error) {
		console.warn('Bibliotecas:', error);
	}
}

let started = 0;

/** Some launchers have no order to open a game: once open, the game is selected in their window. */
async function followStart(gameId: unknown) {
	const mine = ++started;
	const appid = shortcutOf(gameId);
	if (!appid) return;
	try {
		const [key] = Object.entries((await readStates())[account()] ?? {}).find(([, entry]) => entry.appid === appid) ?? [];
		if (key) await goToGame(() => backend.show_game(key), wait, () => mine !== started);
	} catch (error) {
		console.warn('Bibliotecas:', error);
	}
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

function describe({ problem, available, signed_in, note, games = [] }: Library): string {
	if (problem) return problem;
	if (!available) return 'No está instalado';
	const count = [`${games.length} juegos, ${games.filter((game) => game.installed).length} instalados`, note].filter(Boolean).join('. ');
	if (signed_in !== false) return count;
	return games.length ? `${count}. Sesión caducada` : 'Sin sesión iniciada';
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

const Content = () => {
	const [libraries, setLibraries] = useState<Library[]>([]);
	const [status, setStatus] = useState('');
	const [working, setWorking] = useState(false);
	const [waiting, setWaiting] = useState('');
	const [hasKey, setHasKey] = useState(false);
	const [key, setKey] = useState('');
	const [repeated, setRepeated] = useState<string[] | null>(null);
	const cancelled = useRef(false);

	const refresh = () => readLibraries().then(setLibraries, (error) => {
			console.error('Bibliotecas:', error);
			setStatus(message(error));
		});
	useEffect(() => {
		refresh();
		steam.hasArtKey().then(setHasKey, console.error);
	}, []);

	const run = async (work: () => Promise<string>) => {
		setWorking(true);
		try {
			setStatus(await work());
		} catch (error) {
			console.error('Bibliotecas:', error);
			setStatus(message(error));
		}
		setWorking(false);
	};

	const update = () =>
		run(() =>
			withState(async (state, save) => {
				setStatus('Leyendo las bibliotecas…');
				const { problems = [] } = answer(await backend.update_libraries());
				problems.push(...(await updateFromPages(await readLibraries())));
				const found = await readLibraries();
				setLibraries(found);
				const result = await sync(found, state, steam, save, { add: true, onProgress: setStatus });
				const removed = result.removed ? [`${result.removed} que no son juegos, quitados.`] : [];
				const repeated = result.repeated ? [`${result.repeated} repetidos, sin añadir.`] : [];
				return [`${result.added} añadidos, ${result.updated} actualizados.`, ...removed, ...repeated, ...problems, ...result.problems].join(' ');
			}),
		);

	const signIn = (library: Library) =>
		run(async () => {
			cancelled.current = false;
			setWaiting(library.id);
			setStatus(`Inicia sesión en ${library.name} en la ventana que se abre.`);
			let code: string;
			try {
				code = library.page_session
					? await readGames(library.id, false, () => cancelled.current)
					: await askForCode(library.sign_in_url!, library.code_url!, () => cancelled.current);
			} finally {
				setWaiting('');
			}
			const { ok, problem, url } = answer(await backend.sign_in(library.id, code));
			if (url) await openPage(url);
			if (!ok) return `${problem}${url ? ' Hazlo en la ventana que se abre y vuelve a iniciar sesión aquí.' : ''}`;
			await refresh();
			return `Sesión de ${library.name} iniciada. Pulsa Actualizar para añadir sus juegos.`;
		});

	const signOut = (library: Library) =>
		run(async () => {
			const { ok, problem } = answer(await backend.sign_out(library.id));
			const forgotten = !library.page_session || (await forgetSession(library.id).then(() => true, () => false));
			await refresh();
			if (ok && !forgotten) return `Lista de ${library.name} borrada, pero su web puede seguir con la sesión abierta en el navegador de Steam.`;
			return ok ? `Sesión de ${library.name} cerrada. Sus juegos siguen en Steam hasta que pulses Quitar.` : problem!;
		});

	const saveKey = (text: string) =>
		run(async () => {
			const { ok, problem } = answer(await backend.save_art_key(text.trim()));
			if (!ok) return problem!;
			setKey('');
			setHasKey(await steam.hasArtKey());
			return text ? 'Clave guardada. Pulsa Actualizar para buscar las imágenes que faltan.' : 'Clave quitada.';
		});

	const showRepeated = async () => {
		if (repeated) return setRepeated(null);
		const place = (id: string) => libraries.find((library) => library.id === id)?.name ?? 'Steam';
		const entries = Object.values((await readStates())[account()] ?? {}).filter((entry) => entry.repeated);
		setRepeated(entries.map((entry) => `${entry.title} (${place(entry.repeated!)})`).sort());
	};

	const clear = () => run(() => withState(async (state, save) => `${await removeAll(state, steam, save)} juegos quitados.`));

	return (
		<>
			{libraries.map((library) => {
				const account = library.available && library.sign_in_url;
				return (
					<Field key={library.id} label={library.name} description={describe(library)}>
						{account && waiting === library.id && <DialogButton onClick={() => (cancelled.current = true)}>Cancelar</DialogButton>}
						{account && waiting !== library.id && (
							<DialogButton disabled={working} onClick={() => (library.signed_in ? signOut(library) : signIn(library))}>
								{library.signed_in ? 'Cerrar sesión' : 'Iniciar sesión'}
							</DialogButton>
						)}
					</Field>
				);
			})}
			<Field label="Añadir a la biblioteca" description="También mantiene las colecciones STEAM y TODOS LOS JUEGOS. Los juegos borrados a mano no vuelven a añadirse. De los repetidos queda uno: el de Steam, o si no, el de su propio launcher.">
				<DialogButton disabled={working} onClick={update}>
					{working ? 'Trabajando…' : 'Actualizar'}
				</DialogButton>
			</Field>
			{status && <Field label={status} />}
			<Field label="Repetidos" description={repeated ? repeated.join(' · ') || 'Ninguno.' : 'Los que no se añaden, y dónde está el que queda.'}>
				<DialogButton onClick={() => showRepeated().catch((error) => setStatus(message(error)))}>{repeated ? 'Ocultar' : 'Ver'}</DialogButton>
			</Field>
			<Field
				label="SteamGridDB"
				description={hasKey ? 'Clave guardada. Completa las imágenes que Steam no tiene.' : 'Opcional: con tu clave gratuita se completan las imágenes que Steam no tiene. Se crea en steamgriddb.com, Preferences, API.'}
			>
				{hasKey ? (
					<DialogButton disabled={working} onClick={() => saveKey('')}>
						Quitar clave
					</DialogButton>
				) : (
					<>
						<TextField bIsPassword value={key} onChange={(event) => setKey(event.target.value)} />
						<DialogButton disabled={working || !key.trim()} onClick={() => saveKey(key)}>
							Guardar
						</DialogButton>
					</>
				)}
			</Field>
			<Field label="Quitar los juegos añadidos" description="Solo los que añadió este plugin. No desinstala nada.">
				<DialogButton disabled={working} onClick={clear}>
					Quitar
				</DialogButton>
			</Field>
		</>
	);
};

const Icon = () => (
	<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
		<path d="M4 3h3v18H4zM9 3h3v18H9zM14.2 4l2.9-.8 4.7 17.4-2.9.8z" />
	</svg>
);

export default definePlugin(() => {
	setInterval(followChanges, CHECK_EVERY);
	onStart(followStart);
	return { title: 'Bibliotecas', icon: <Icon />, content: <Content /> };
});
