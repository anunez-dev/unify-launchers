// Signing in happens on the launcher's own page, in Steam's browser. This only waits for the page that shows the code.
import { ChromeDevToolsProtocol } from 'millennium';
import { waitForCode, type Page } from './code';

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Not steam://openurl: Steam sends the pages of other sites to the person's own browser, out of our sight.
async function open(url: string) {
	const browser = () => (window as any).MainWindowBrowserManager;
	// Steam only creates its browser the first time that somebody visits a page.
	if (!browser()) SteamClient.URL.ExecuteSteamURL('steam://store');
	for (let tries = 0; !browser() && tries < 100; tries++) await wait(100);
	if (!browser()) throw new Error('El navegador de Steam no está listo. Abre la Tienda e inténtalo de nuevo.');
	browser().ShowURL(url);
}

const pages: Page = {
	open,
	leave: () => SteamClient.URL.ExecuteSteamURL('steam://nav/games'),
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
