// What the panel says about each launcher. It has no imports, so the tests run it alone.
import type { Library, State } from './sync';

export const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

export interface Shelf {
	total: number;
	installed: number;
	/** Games that the next update would add. */
	pending: number;
	/** Shortcuts in Steam, the installed games first. */
	shortcuts: { appid: number; title: string }[];
}

export function shelfOf({ games = [] }: Library, state: State): Shelf {
	const pending = games.filter(({ key }) => !state[key] || state[key].repeated).length;
	const ordered = [...games.filter((game) => game.installed), ...games.filter((game) => !game.installed)];
	const shortcuts = ordered.flatMap(({ key, title }) => (state[key]?.appid ? [{ appid: state[key].appid!, title }] : []));
	return { total: games.length, installed: games.filter((game) => game.installed).length, pending, shortcuts };
}

/** The line under the shelf. */
export function describe(library: Library, shelf: Shelf): string {
	if (!library.available) return library.problem ?? 'No está instalado en este equipo.';
	if (library.problem) return library.problem;
	if (library.signed_in === false) return shelf.total ? 'La sesión ha caducado. Sus juegos se conservan.' : 'Inicia sesión para ver tus juegos.';
	const parts = [plural(shelf.installed, 'instalado')];
	if (shelf.pending) parts.push(`${shelf.pending} por añadir`);
	return parts.join(', ') + (library.note ? `. ${library.note}.` : '');
}

export function headline(inSteam: number, shelves: Shelf[], signedOut: boolean): { title: string; text: string } {
	const pending = shelves.reduce((sum, shelf) => sum + shelf.pending, 0);
	const title = inSteam ? `${plural(inSteam, 'juego')} en Steam` : 'Trae tus juegos a Steam';
	if (pending) return { title, text: `Hay ${plural(pending, 'juego')} por añadir.` };
	if (inSteam) return { title, text: 'Actualiza cuando compres un juego nuevo.' };
	return { title, text: signedOut ? 'Inicia sesión en tus launchers y pulsa Actualizar.' : 'Pulsa Actualizar para buscarlos.' };
}

/** What an update did, without the problems. */
export function outcome({ added, updated, removed }: { added: number; updated: number; removed: number }): string {
	const parts = [
		added && `${plural(added, 'juego añadido', 'juegos añadidos')}.`,
		updated && `${plural(updated, 'juego actualizado', 'juegos actualizados')}.`,
		removed && `${plural(removed, 'elemento quitado', 'elementos quitados')} por no ser un juego.`,
	].filter(Boolean);
	return parts.join(' ') || 'Todo está al día.';
}
