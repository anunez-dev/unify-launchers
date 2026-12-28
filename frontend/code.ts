// Waits for the sign-in to end. It has no imports, so the tests run it with made-up pages.

export interface Page {
	/** Shows that web page inside Steam. */
	open(url: string): Promise<void>;
	/** Back to the library. */
	leave(): void;
	list(): Promise<{ id: string; url: string }[]>;
	text(id: string): Promise<string>;
	wait(ms: number): Promise<void>;
}

const TEN_MINUTES = 600;
const TIME_TO_OPEN = 20;

/** Only that exact address: neither the sign-in page, which carries it as a parameter, nor another site. */
export function isCodePage(url: string, codeUrl: string): boolean {
	return url === codeUrl || url.startsWith(`${codeUrl}?`);
}

const unreadable = (problem: unknown) => new Error(`No se pudo leer la página de inicio de sesión: ${problem instanceof Error ? problem.message : problem}`);

export async function waitForCode(page: Page, signInUrl: string, codeUrl: string, cancelled: () => boolean): Promise<string> {
	const codes = async () => {
		const found = (await page.list()).filter(({ url }) => isCodePage(url, codeUrl));
		return Promise.all(found.map(async ({ id }) => JSON.parse(await page.text(id)).authorizationCode as string | null));
	};
	// Steam keeps the page of an earlier sign-in, whose code no longer works.
	const used = await codes().catch(() => []);
	await page.open(signInUrl);
	const site = new URL(signInUrl).origin;
	let problem: unknown;
	let opened = false;
	for (let second = 0; second < TEN_MINUTES && !cancelled(); second++) {
		await page.wait(1000);
		if (!opened && second >= TIME_TO_OPEN) throw problem ? unreadable(problem) : new Error('Steam no abrió la página de inicio de sesión dentro de su ventana.');
		try {
			const code = (await codes()).find((value) => value && !used.includes(value));
			problem = undefined;
			opened ||= (await page.list()).some(({ url }) => url.startsWith(`${site}/`));
			if (code) {
				page.leave();
				return code;
			}
		} catch (error) {
			// The page may still be loading.
			problem = error;
		}
	}
	if (cancelled()) throw new Error('Inicio de sesión cancelado.');
	throw problem ? unreadable(problem) : new Error('Se acabó el tiempo para iniciar sesión.');
}
