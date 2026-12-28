// Signing in happens on the launcher's own page, in a window of Steam's browser. This only waits for the page that shows the code.
import { ChromeDevToolsProtocol } from 'millennium';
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

const pages: Page = {
	open,
	close: () => ours().forEach((id) => tabs()?.RemoveWebPageRequest(id)),
	isOpen: () => ours().length > 0,
	async list() {
		const { targetInfos } = await ChromeDevToolsProtocol.send('Target.getTargets');
		return targetInfos.map(({ targetId, url }) => ({ id: targetId, url }));
	},
	async text(id) {
		const { sessionId } = await ChromeDevToolsProtocol.send('Target.attachToTarget', { targetId: id, flatten: true });
		try {
			const { result } = await ChromeDevToolsProtocol.send('Runtime.evaluate', { expression: 'document.body.innerText', returnByValue: true }, sessionId);
			return String(result.value ?? '');
		} finally {
			await ChromeDevToolsProtocol.send('Target.detachFromTarget', { sessionId }).catch(() => {});
		}
	},
	wait,
};

export const openPage = open;

export const askForCode = (signInUrl: string, codeUrl: string, cancelled: () => boolean) => waitForCode(pages, signInUrl, codeUrl, cancelled);
