import { definePlugin, DialogButton, Field } from 'millennium';
import { useEffect, useState } from 'react';
import { account, steam, steamIsReady } from './steam';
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

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

const Content = () => {
	const [libraries, setLibraries] = useState<Library[]>([]);
	const [status, setStatus] = useState('');
	const [working, setWorking] = useState(false);

	const refresh = () => readLibraries().then(setLibraries, (error) => {
			console.error('Bibliotecas:', error);
			setStatus(message(error));
		});
	useEffect(() => void refresh(), []);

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
				const found = await readLibraries();
				setLibraries(found);
				const result = await sync(found, state, steam, save, { add: true, onProgress: setStatus });
				return [`${result.added} añadidos, ${result.updated} actualizados.`, ...result.problems].join(' ');
			}),
		);

	const clear = () => run(() => withState(async (state, save) => `${await removeAll(state, steam, save)} juegos quitados.`));

	return (
		<>
			{libraries.map((library) => {
				const games = library.games ?? [];
				const text = library.problem ?? (library.available ? `${games.length} juegos, ${games.filter((game) => game.installed).length} instalados` : 'No está instalado');
				return <Field key={library.id} label={library.name} description={text} />;
			})}
			<Field label="Añadir a la biblioteca" description="Los juegos borrados a mano no vuelven a añadirse.">
				<DialogButton disabled={working} onClick={update}>
					{working ? 'Trabajando…' : 'Actualizar'}
				</DialogButton>
			</Field>
			{status && <Field label={status} />}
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
	return { title: 'Bibliotecas', icon: <Icon />, content: <Content /> };
});
