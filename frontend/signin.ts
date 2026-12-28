// Signing in happens on the launcher's own page, in Steam's browser. This only waits for the page that shows the code.
import { ChromeDevToolsProtocol } from 'millennium';
import { waitForCode, type Page } from './code';

const pages: Page = {
	open: (url) => SteamClient.URL.ExecuteSteamURL(url),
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
	wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

export const openPage = (url: string) => pages.open(`steam://openurl/${url}`);

export const askForCode = (signInUrl: string, codeUrl: string, cancelled: () => boolean) => waitForCode(pages, signInUrl, codeUrl, cancelled);
