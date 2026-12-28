// Waits for the sign-in to end. It has no imports, so the tests run it with made-up pages.

export interface Page {
	open(url: string): void;
	list(): Promise<{ id: string; url: string }[]>;
	text(id: string): Promise<string>;
	wait(ms: number): Promise<void>;
}

const TEN_MINUTES = 600;

/** Only that exact address: neither the sign-in page, which carries it as a parameter, nor another site. */
export function isCodePage(url: string, codeUrl: string): boolean {
	return url === codeUrl || url.startsWith(`${codeUrl}?`);
}

export async function waitForCode(page: Page, signInUrl: string, codeUrl: string, cancelled: () => boolean): Promise<string> {
	const codes = async () => {
		const found = (await page.list()).filter(({ url }) => isCodePage(url, codeUrl));
		return Promise.all(found.map(async ({ id }) => JSON.parse(await page.text(id)).authorizationCode as string | null));
	};
	// Steam keeps the page of an earlier sign-in, whose code no longer works.
	const used = await codes().catch(() => []);
	page.open(`steam://openurl/${signInUrl}`);
	let problem: unknown;
	for (let second = 0; second < TEN_MINUTES && !cancelled(); second++) {
		await page.wait(1000);
		try {
			const code = (await codes()).find((value) => value && !used.includes(value));
			problem = undefined;
			if (code) {
				page.open('steam://nav/games');
				return code;
			}
		} catch (error) {
			// The page may still be loading.
			problem = error;
		}
	}
	if (cancelled()) throw new Error('Inicio de sesión cancelado.');
	throw new Error(problem ? `No se pudo leer la página de inicio de sesión: ${problem instanceof Error ? problem.message : problem}` : 'Se acabó el tiempo para iniciar sesión.');
}
