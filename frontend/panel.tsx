// The panel, in Millennium's side bar: 310 pixels wide. Each launcher is a shelf with the covers that Steam already has of its games.
import { DialogButton, TextField } from 'millennium';
import { useEffect, useState } from 'react';
import { describe, headline, plural, shelfOf, type Shelf } from './shelf';
import { coverOf, steam } from './steam';
import { styles } from './style';
import type { Library } from './sync';
import { cancelSignIn, clear, current, refresh, saveKey, signIn, signOut, subscribe, update, type Note, type View } from './work';

const COVERS = 8;
const KEY_PAGE = 'https://www.steamgriddb.com/profile/preferences/api';

function useView(): View {
	const [view, setView] = useState(current);
	useEffect(() => {
		const stop = subscribe(() => setView(current()));
		refresh();
		return stop;
	}, []);
	return view;
}

interface ButtonProps {
	kind?: 'main' | 'quiet' | 'danger';
	disabled?: boolean;
	onClick: () => void;
	children: string;
}

const Button = ({ kind, ...rest }: ButtonProps) => <DialogButton className={`bib-button ${kind ? `bib-${kind}` : ''}`} {...rest} />;

const Answer = ({ note }: { note?: Note }) =>
	note ? (
		<div className="bib-answer" role="status">
			{note.text}
			{note.problems?.map((problem) => (
				<div key={problem} className="bib-problem">
					{problem}
				</div>
			))}
		</div>
	) : null;

const Cover = ({ appid, title }: { appid: number; title: string }) => {
	const [broken, setBroken] = useState(false);
	const url = coverOf(appid);
	if (!url || broken) return <div className="bib-cover bib-untold" title={title}>{title}</div>;
	return <img className="bib-cover" src={url} alt="" title={title} onError={() => setBroken(true)} />;
};

const Launcher = ({ library, shelf, view }: { library: Library; shelf: Shelf; view: View }) => {
	const waiting = view.waiting === library.id;
	const hasAccount = library.available && library.sign_in_url;
	const signedOut = hasAccount && !library.signed_in;
	const wrong = library.problem || (signedOut && shelf.total > 0);
	return (
		<section className="bib-launcher" data-launcher={library.id}>
			<header className="bib-line">
				<h3>{library.name}</h3>
				{shelf.total > 0 && <span className="bib-soft">{plural(shelf.total, 'juego')}</span>}
			</header>
			{library.available && (
				<div className="bib-shelf" data-empty={!shelf.shortcuts.length || undefined}>
					{shelf.shortcuts.length
						? shelf.shortcuts.slice(0, COVERS).map((game) => <Cover key={game.appid} {...game} />)
						: Array.from({ length: COVERS }, (_, place) => <div key={place} className="bib-cover bib-gap" />)}
				</div>
			)}
			<div className="bib-line">
				<span className={wrong && !waiting ? 'bib-problem' : 'bib-soft'}>{waiting ? 'Termina de entrar en la ventana que se ha abierto.' : describe(library, shelf)}</span>
				{waiting && <Button onClick={cancelSignIn}>Cancelar</Button>}
				{hasAccount && !waiting && (
					<Button kind={signedOut ? 'main' : 'quiet'} disabled={Boolean(view.working)} onClick={() => (signedOut ? signIn(library) : signOut(library))}>
						{signedOut ? 'Iniciar sesión' : 'Cerrar sesión'}
					</Button>
				)}
			</div>
			<Answer note={view.notes[library.id]} />
		</section>
	);
};

const Pictures = ({ view }: { view: View }) => {
	const [key, setKey] = useState('');
	const working = Boolean(view.working);
	return (
		<section className="bib-option">
			<h3>Imágenes</h3>
			<p className="bib-soft">{view.hasKey ? 'Tu clave de SteamGridDB completa las que Steam no tiene.' : 'Con una clave gratuita de SteamGridDB se completan las que Steam no tiene.'}</p>
			{view.hasKey ? (
				<Button disabled={working} onClick={() => saveKey('')}>
					Quitar clave
				</Button>
			) : (
				<>
					<div className="bib-key">
						<TextField bIsPassword aria-label="Clave de SteamGridDB" value={key} onChange={(event) => setKey(event.target.value)} />
						<Button disabled={working || !key.trim()} onClick={() => saveKey(key).then(() => current().hasKey && setKey(''))}>
							Guardar
						</Button>
					</div>
					<Button kind="quiet" onClick={() => SteamClient.System.OpenInSystemBrowser(KEY_PAGE)}>
						Conseguir una clave
					</Button>
				</>
			)}
			<Answer note={view.notes.key} />
		</section>
	);
};

const Removal = ({ view, count }: { view: View; count: number }) => {
	const [asking, setAsking] = useState(false);
	const working = Boolean(view.working);
	return (
		<section className="bib-option">
			<h3>Quitar los juegos</h3>
			<p className="bib-soft">{asking ? `Se quitarán de Steam ${plural(count, 'juego')}. Seguirán instalados y en sus launchers.` : 'Quita de Steam solo lo que añadió este plugin. No desinstala nada.'}</p>
			{asking ? (
				<div className="bib-pair">
					<Button
						kind="danger"
						disabled={working}
						onClick={() => {
							setAsking(false);
							clear();
						}}
					>
						{`Quitar ${plural(count, 'juego')}`}
					</Button>
					<Button onClick={() => setAsking(false)}>Cancelar</Button>
				</div>
			) : (
				<Button disabled={working || !count} onClick={() => setAsking(true)}>
					{view.working === 'clear' ? 'Quitando…' : 'Quitar juegos'}
				</Button>
			)}
			<Answer note={view.notes.clear} />
		</section>
	);
};

export const Panel = () => {
	const view = useView();
	const libraries = view.libraries ?? [];
	const shelves = libraries.map((library) => {
		const shelf = shelfOf(library, view.state);
		return { ...shelf, shortcuts: shelf.shortcuts.filter(({ appid }) => steam.exists(appid)) };
	});
	const count = Object.values(view.state).filter(({ appid }) => appid && steam.exists(appid)).length;
	const signedOut = libraries.some((library) => library.available && library.sign_in_url && !library.signed_in);
	const { title, text } = headline(count, shelves, signedOut);
	const { progress, working } = view;
	return (
		<div className="bib">
			<style>{styles}</style>
			<div className="bib-top">
				<h2>{view.libraries ? title : 'Leyendo tus bibliotecas…'}</h2>
				<p className="bib-soft" role="status">
					{progress?.text ?? (view.libraries ? text : '')}
				</p>
				<Button kind="main" disabled={Boolean(working) || !view.libraries} onClick={update}>
					{working === 'update' ? 'Actualizando…' : 'Actualizar'}
				</Button>
				{progress && (
					<div className="bib-progress" role="progressbar" aria-valuenow={Math.round((progress.fraction ?? 0) * 100)}>
						<div style={{ width: `${(progress.fraction ?? 0) * 100}%` }} />
					</div>
				)}
				<Answer note={view.notes.update} />
			</div>
			{libraries.map((library, index) => (
				<Launcher key={library.id} library={library} shelf={shelves[index]} view={view} />
			))}
			{view.libraries && (
				<>
					<Pictures view={view} />
					<Removal view={view} count={count} />
				</>
			)}
		</div>
	);
};
