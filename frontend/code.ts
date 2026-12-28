// Waits for the sign-in to end. It has no imports, so the tests run it with made-up pages.

export interface Page {
	/** Shows that web page in a window of Steam. */
	open(url: string): Promise<void>;
	/** Closes what "open" opened. */
	close(): void;
	/** False when the person has closed that window. */
	isOpen(): boolean;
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

export async function waitForCode(page: Page, signInUrl: string, codeUrl: string, cancelled: () => boolean): Promise<string> {
	const site = new URL(signInUrl).origin;
	let problem: unknown;
	let last = '';

	const codes = async () => {
		const found = await page.list();
		// Without what follows "?", which may be secret.
		last = found.find(({ url }) => url.startsWith(`${site}/`))?.url.split(/[?#]/)[0] ?? last;
		const texts = await Promise.all(found.filter(({ url }) => isCodePage(url, codeUrl)).map(({ id }) => page.text(id)));
		return texts.map((text) => JSON.parse(text).authorizationCode as string | null);
	};
	const failure = (text: string) => {
		const details = [problem && `Motivo: ${problem instanceof Error ? problem.message : problem}.`, last && `Última página: ${last}`];
		return new Error([text, ...details].filter(Boolean).join(' '));
	};

	// A page of an earlier sign-in may still be there, and its code no longer works.
	const used = await codes().catch(() => []);
	last = '';
	try {
		await page.open(signInUrl);
		for (let second = 0; second < TEN_MINUTES; second++) {
			await page.wait(1000);
			if (cancelled()) throw new Error('Inicio de sesión cancelado.');
			try {
				const code = (await codes()).find((value) => value && !used.includes(value));
				problem = undefined;
				if (code) return code;
			} catch (error) {
				// The page may still be loading.
				problem = error;
			}
			if (!page.isOpen()) throw failure('La ventana de inicio de sesión se cerró antes de terminar.');
			if (!last && second >= TIME_TO_OPEN) throw failure('Steam no abrió la página de inicio de sesión.');
		}
		throw failure('Se acabó el tiempo para iniciar sesión.');
	} finally {
		page.close();
	}
}
