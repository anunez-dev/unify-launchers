// Signing in happens on the launcher's own page, in a window of Steam's browser. This only waits for the page that shows the code.
import { ChromeDevToolsProtocol } from 'millennium';
import { readAccount, SITES, type Browser } from './account';
import { waitForCode, type Page } from './code';

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** The tabs of Steam's separate browser window. */
interface Tabs {
	web_requests: { requestid: number }[];
	AddWebPageRequest(url: string, active: boolean): void;
	RemoveWebPageRequest(id: number): void;
}

const tabs = (): Tabs | undefined => (window as any).MainWindowBrowserManager?.TabbedBrowserStore;

let previous = new Set<number>();
const ours = () => (tabs()?.web_requests ?? []).map(({ requestid }) => requestid).filter((id) => !previous.has(id));

// Not steam://openurl, which sends the pages of other sites to the person's own browser, out of our sight.
async function open(url: string) {
	// Steam only prepares its browser the first time that somebody visits a page.
	if (!tabs()) SteamClient.URL.ExecuteSteamURL('steam://store');
	for (let tries = 0; !tabs() && tries < 100; tries++) await wait(100);
	const store = tabs();
	if (!store) throw new Error('El navegador de Steam no está listo. Abre la Tienda e inténtalo de nuevo.');
	previous = new Set(store.web_requests.map(({ requestid }) => requestid));
	store.AddWebPageRequest(url, true);
}

async function inPage(id: string, script: string): Promise<unknown> {
	const { sessionId } = await ChromeDevToolsProtocol.send('Target.attachToTarget', { targetId: id, flatten: true });
	try {
		const { result, exceptionDetails } = await ChromeDevToolsProtocol.send('Runtime.evaluate', { expression: script, returnByValue: true, awaitPromise: true }, sessionId);
		if (exceptionDetails) throw new Error(String(exceptionDetails.exception?.description ?? exceptionDetails.text).split('\n')[0]);
		return result.value;
	} finally {
		await ChromeDevToolsProtocol.send('Target.detachFromTarget', { sessionId }).catch(() => {});
	}
}

const pages: Page = {
	open,
	close: () => ours().forEach((id) => tabs()?.RemoveWebPageRequest(id)),
	isOpen: () => ours().length > 0,
	async list() {
		const { targetInfos } = await ChromeDevToolsProtocol.send('Target.getTargets');
		return targetInfos.map(({ targetId, url }) => ({ id: targetId, url }));
	},
	text: async (id) => String((await inPage(id, 'document.body.innerText')) ?? ''),
	wait,
};

// A page of Steam's browser that is never shown.
let view: any;

const browser: Browser = {
	async open(url, hidden) {
		if (!hidden) return open(url);
		view = (SteamClient as any).BrowserView.Create({ strName: 'Unify Launchers', strInitialURL: url, bOnlyAllowTrustedPopups: true });
		view.SetVisible(false);
	},
	close() {
		if (view) (SteamClient as any).BrowserView.Destroy(view);
		else pages.close();
		view = undefined;
	},
	isOpen: pages.isOpen,
	list: pages.list,
	run: inPage,
	wait,
};

export const readGames = (id: string, hidden: boolean, cancelled?: () => boolean) => readAccount(browser, SITES[id], { hidden, cancelled });

/** Makes Steam's browser forget the session of that website, and nothing else. */
export async function forgetSession(id: string) {
	const site = SITES[id];
	await browser.open(site.quietUrl ?? site.url, true);
	try {
		for (let second = 0; second < 15; second++) {
			await wait(1000);
			const page = (await browser.list()).find(({ url }) => site.isAccount(url) || site.isSignIn(url));
			if (!page) continue;
			const { sessionId } = await ChromeDevToolsProtocol.send('Target.attachToTarget', { targetId: page.id, flatten: true });
			try {
				for (const host of site.hosts) {
					await ChromeDevToolsProtocol.send('Storage.clearDataForOrigin', { origin: `https://${host}`, storageTypes: 'cookies' }, sessionId);
				}
			} finally {
				await ChromeDevToolsProtocol.send('Target.detachFromTarget', { sessionId }).catch(() => {});
			}
			const open = site.isAccount(page.url) && (await inPage(page.id, site.script).then(Boolean, () => false));
			if (open) throw new Error('La sesión sigue abierta.');
			return;
		}
		throw new Error('La página de la cuenta no respondió.');
	} finally {
		browser.close();
	}
}

export const openPage = open;

export const askForCode = (signInUrl: string, codeUrl: string, cancelled: () => boolean) => waitForCode(pages, signInUrl, codeUrl, cancelled);
