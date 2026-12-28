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
	/** Another address for the reading out of sight. */
	quietUrl?: string;
	/** Is this a page of the account, with the session already open? */
	isAccount(url: string): boolean;
	isSignIn(url: string): boolean;
	/** Where the website leaves the person after signing in, if that is not a page of the account: from there it goes to quietUrl. */
	isLanding?(url: string): boolean;
	script: string;
	/** What the script fails with when the session is over. */
	over?: RegExp;
	/** Whose cookies are the session. */
	hosts: string[];
}

export class SignedOut extends Error {}

export const BATTLENET: Site = {
	url: 'https://account.battle.net/',
	isAccount: (url) => /^https:\/\/account\.battle\.net\/(?!oauth2|callback|login|api)/.test(url),
	isSignIn: (url) => /^https:\/\/([a-z]+\.)?(account\.)?battle\.net\/([^?#]*\/)?login\b/.test(url),
	hosts: ['', 'account.', 'oauth.', 'eu.', 'us.', 'kr.', 'eu.account.', 'us.account.', 'kr.account.'].map((host) => `${host}battle.net`),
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

// It answers with a pass of a few hours to whoever has signed in on EA's website. It must not be used to sign in: since 2026 EA
// refuses that after the password, with "Service limitations apply".
const EA_PASS = 'https://accounts.ea.com/connect/auth?client_id=ORIGIN_JS_SDK&response_type=token&redirect_uri=nucleus:rest&prompt=none';

export const EA: Site = {
	// The page of the account: EA itself sends from there to the sign-in that it uses at each time.
	url: 'https://myaccount.ea.com/',
	quietUrl: EA_PASS,
	isAccount: (url) => /^https:\/\/accounts\.ea\.com\/connect\/auth\?([^#]*&)?client_id=ORIGIN_JS_SDK\b/.test(url),
	isSignIn: (url) => /^https:\/\/signin\.ea\.com\//.test(url),
	isLanding: (url) => /^https:\/\/(www|myaccount)\.ea\.com\/(?!([^?#]*\/)?(login|login_check|logout|callback)([/?#]|$))/.test(url),
	script: `(async () => {
		const response = await fetch('${EA_PASS}', { cache: 'no-store' });
		const answer = await response.json();
		if (typeof answer.access_token !== 'string') throw new Error(answer.error || 'HTTP ' + response.status);
		return answer.access_token;
	})()`,
	over: /login_required/,
	hosts: ['ea.com', 'accounts.ea.com', 'signin.ea.com', 'www.ea.com'],
};

/** By the launcher's id. */
export const SITES: Record<string, Site> = { battlenet: BATTLENET, ea: EA };

const TEN_MINUTES = 600;
const HALF_A_MINUTE = 30;
const ON_SIGN_IN = 5;
const TO_LOAD = 5;
const SETTLED = 4;
const MOVES = 6;

/** Waits until the person has signed in. Hidden, nobody can: if the page asks for it, the session is over. */
export async function readAccount(browser: Browser, site: Site, options: { hidden: boolean; cancelled?: () => boolean }): Promise<string> {
	const { hidden } = options;
	let problem: unknown;
	let last = '';
	let asking = 0;
	let moves = 0;
	let moved = -TO_LOAD;
	let landed = '';
	let still = 0;
	const failure = (text: string) => {
		const details = [problem && `Motivo: ${problem instanceof Error ? problem.message : problem}.`, last && `Última página: ${last}`];
		return new Error([text, ...details].filter(Boolean).join(' '));
	};
	try {
		await browser.open((hidden && site.quietUrl) || site.url, hidden);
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
			const landing = pages.find(({ url }) => site.isLanding?.(url));
			const move = async (id: string, url: string) => {
				// The page takes a while to change, and it must not go round for ever.
				if (moves >= MOVES || second - moved < TO_LOAD) return;
				moves++;
				moved = second;
				await browser.run(id, `location.replace(${JSON.stringify(url)})`).catch(() => {});
			};
			// Without what follows "?", which may be secret.
			last = (account ?? signIn ?? landing)?.url.split(/[?#]/)[0] ?? last;
			if (account) {
				try {
					const answer = await browser.run(account.id, site.script);
					if (typeof answer === 'string' && answer) return answer;
				} catch (error) {
					// The page may still be loading.
					problem = error;
					if (site.over?.test(error instanceof Error ? error.message : String(error))) {
						if (hidden) throw new SignedOut('sesión caducada');
						await move(account.id, site.url);
					}
				}
			}
			// Until the person signs in, that page may only be on its way to another one.
			still = landing && landing.url === landed ? still + 1 : 1;
			landed = landing?.url ?? '';
			if (landing && !account && site.quietUrl && !hidden && still >= SETTLED) await move(landing.id, site.quietUrl);
			asking = signIn && !account ? asking + 1 : 0;
			if (hidden && asking >= ON_SIGN_IN) throw new SignedOut('sesión caducada');
			if (!hidden && !browser.isOpen()) throw failure('La ventana de inicio de sesión se cerró antes de terminar.');
		}
		throw failure(hidden ? 'La página de la cuenta no respondió.' : 'Se acabó el tiempo para iniciar sesión.');
	} finally {
		browser.close();
	}
}
