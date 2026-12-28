// Reads a list from the person's own page in a launcher's website, where they have signed in. The session stays in the browser.
// It has no imports, so the tests run it with a made-up browser.

export interface Browser {
	/** Shows a web page in a window of Steam, or loads it out of sight. */
	open(url: string, hidden: boolean): Promise<void>;
	close(): void;
	/** False when the person has closed that window. */
	isOpen(): boolean;
	list(): Promise<{ id: string; url: string }[]>;
	/** What that script answers inside the page. */
	run(id: string, script: string): Promise<unknown>;
	wait(ms: number): Promise<void>;
}

export interface Site {
	url: string;
	/** Is this a page of the account, with the session already open? */
	isAccount(url: string): boolean;
	isSignIn(url: string): boolean;
	script: string;
}

export class SignedOut extends Error {}

export const BATTLENET: Site = {
	url: 'https://account.battle.net/',
	isAccount: (url) => /^https:\/\/account\.battle\.net\/(?!oauth2|callback|login|api)/.test(url),
	isSignIn: (url) => /^https:\/\/([a-z]+\.)?(account\.)?battle\.net\/([^?#]*\/)?login\b/.test(url),
	// Only the games leave the page: the answer also has the names of the accounts.
	script: `(async () => {
		const read = async (name, key) => {
			const response = await fetch('/api/' + name, { headers: { Accept: 'application/json' } });
			if (!response.ok) throw new Error('HTTP ' + response.status);
			const list = (await response.json())[key];
			if (!Array.isArray(list)) throw new Error('respuesta desconocida');
			return list;
		};
		const [games, classics] = await Promise.all([read('games-and-subs', 'gameAccounts'), read('classic-games', 'classicGames')]);
		return JSON.stringify({ games: games.map((game) => ({ id: game.titleId, name: game.localizedGameName })), classics: classics.map((game) => ({ name: game.localizedGameName })) });
	})()`,
};

const TEN_MINUTES = 600;
const HALF_A_MINUTE = 30;
const ON_SIGN_IN = 5;

/** Waits until the person has signed in. Hidden, nobody can: if the page asks for it, the session is over. */
export async function readAccount(browser: Browser, site: Site, options: { hidden: boolean; cancelled?: () => boolean }): Promise<string> {
	const { hidden } = options;
	let problem: unknown;
	let last = '';
	let asking = 0;
	const failure = (text: string) => {
		const details = [problem && `Motivo: ${problem instanceof Error ? problem.message : problem}.`, last && `Última página: ${last}`];
		return new Error([text, ...details].filter(Boolean).join(' '));
	};
	try {
		await browser.open(site.url, hidden);
		for (let second = 0; second < (hidden ? HALF_A_MINUTE : TEN_MINUTES); second++) {
			await browser.wait(1000);
			if (options.cancelled?.()) throw new Error('Inicio de sesión cancelado.');
			let pages: { id: string; url: string }[] = [];
			try {
				pages = await browser.list();
			} catch (error) {
				problem = error;
			}
			const account = pages.find(({ url }) => site.isAccount(url));
			const signIn = pages.find(({ url }) => site.isSignIn(url));
			// Without what follows "?", which may be secret.
			last = (account ?? signIn)?.url.split(/[?#]/)[0] ?? last;
			if (account) {
				try {
					const answer = await browser.run(account.id, site.script);
					if (typeof answer === 'string' && answer) return answer;
				} catch (error) {
					// The page may still be loading.
					problem = error;
				}
			}
			asking = signIn && !account ? asking + 1 : 0;
			if (hidden && asking >= ON_SIGN_IN) throw new SignedOut('sesión caducada');
			if (!hidden && !browser.isOpen()) throw failure('La ventana de inicio de sesión se cerró antes de terminar.');
		}
		throw failure(hidden ? 'La página de la cuenta no respondió.' : 'Se acabó el tiempo para iniciar sesión.');
	} finally {
		browser.close();
	}
}
