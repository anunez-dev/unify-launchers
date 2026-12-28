import { framed, plain } from './art';
import { decode, type Found, type Game, type Steam } from './sync';

export const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
// The parts of Steam that Millennium does not describe.
const internals = window as any;
const CAPSULE = 0, HERO = 1, LOGO = 2, HEADER = 3;
const GAME = 1, DEMO = 8, SHORTCUT = 1073741824;
// "TODOS" alone cannot be: Steam in Spanish keeps that name for itself, in capitals or not.
const STEAM_GAMES = 'STEAM', ALL_GAMES = 'TODOS LOS JUEGOS';

const overview = (appid: number) => internals.appStore?.GetAppOverviewByAppID(appid) ?? null;

export const account = (): string => internals.App?.m_CurrentUser?.strSteamID ?? '';

export const steamIsReady = (): boolean => Boolean(account() && internals.collectionStore && internals.appStore?.allApps?.length);

/** Tells which game Steam starts, also the ones that only open their launcher. */
export function onStart(tell: (gameId: string) => void) {
	(SteamClient.Apps as any).RegisterForGameActionStart((_action: number, gameId: string) => tell(gameId));
}

async function until(condition: () => boolean, ms: number): Promise<boolean> {
	for (let waited = 0; waited < ms; waited += 100) {
		if (condition()) return true;
		await wait(100);
	}
	return condition();
}

export const steam: Steam = {
	exists: (appid) => overview(appid) !== null,

	async owned() {
		// Lent by the family or bought, if it can be played from Steam it is there.
		const games = internals.appStore.allApps.filter((app: any) => app.app_type === GAME && (app.subscribed_to || app.owner_account_id));
		const names: string[] = games.map((app: any) => app.display_name);
		const { keys = [] } = decode<{ keys?: string[] }>(await backend.same_keys(JSON.stringify(names)), {});
		if (keys.length !== names.length) throw new Error('No se pudo leer la lista de juegos de Steam.');
		return keys;
	},

	async add(game: Game) {
		const appid = await SteamClient.Apps.AddShortcut(game.title, game.exe, game.folder, game.options);
		if (!appid) throw new Error('Steam no creó el acceso');
		await until(() => overview(appid) !== null, 5000);
		// Steam names a new shortcut after its program, and does not always keep the rest.
		SteamClient.Apps.SetShortcutName(appid, game.title);
		SteamClient.Apps.SetShortcutExe(appid, game.exe);
		SteamClient.Apps.SetShortcutStartDir(appid, game.folder);
		SteamClient.Apps.SetShortcutLaunchOptions(appid, game.options);
		await wait(100);
		return appid;
	},

	async remove(appid) {
		for (const collection of internals.collectionStore?.userCollections ?? []) {
			if (collection.bAllowsDragAndDrop && collection.apps.has(appid)) {
				collection.AsDragDropCollection().RemoveApps([overview(appid)]);
			}
		}
		// Steam forgets the shortcut but would keep its pictures.
		for (const asset of [CAPSULE, HERO, LOGO, HEADER]) await SteamClient.Apps.ClearCustomArtworkForApp(appid, asset).catch(() => {});
		SteamClient.Apps.RemoveShortcut(appid);
		await backend.remove_icon(String(appid));
		await wait(50);
	},

	async setTarget(appid, game) {
		SteamClient.Apps.SetShortcutExe(appid, game.exe);
		SteamClient.Apps.SetShortcutStartDir(appid, game.folder);
		SteamClient.Apps.SetShortcutLaunchOptions(appid, game.options);
	},

	hasArtKey: async () => (await backend.has_art_key()) === true,

	async findArt(games) {
		const list = games.map(({ key, title }) => ({ key, title }));
		return decode<{ found?: Record<string, Found> }>(await backend.find_art(JSON.stringify(list)), {}).found ?? {};
	},

	async setArt(appid, { images }, better = {}) {
		const own = (url?: string) => (url ? [url] : []);
		const put = (asset: number, type: 'jpg' | 'png') => (data: string) => SteamClient.Apps.SetCustomArtworkForApp(appid, data, type, asset);
		// The launcher's background already has the name of the game: a logo over it would repeat it.
		const logos = better.hero ? (better.logo ?? []) : own(images.logo);
		const pieces: [string, string[], (url: string) => Promise<string>, (data: string) => unknown][] = [
			['capsule', [...(better.capsule ?? []), ...own(images.capsule)], (url) => framed(url, 600, 900), put(CAPSULE, 'jpg')],
			['header', [...(better.header ?? []), ...own(images.hero)], (url) => framed(url, 920, 430, true), put(HEADER, 'jpg')],
			['hero', [...(better.hero ?? []), ...own(images.hero)], (url) => framed(url, 1920, 620, true), put(HERO, 'jpg')],
			['logo', logos, plain, put(LOGO, 'png')],
			['icon', better.icon ?? [], plain, async (data) => {
				const file = await backend.save_icon(String(appid), data);
				if (file) SteamClient.Apps.SetShortcutIcon(appid, file);
			}],
		];
		let complete = true;
		for (const [name, urls, convert, use] of pieces) {
			let last: unknown;
			let ready = !urls.length;
			for (const url of urls) {
				try {
					await use(await convert(url));
					ready = true;
					break;
				} catch (error) {
					last = error;
				}
			}
			if (ready) continue;
			console.warn('Bibliotecas: imagen no disponible', name, last);
			// Not every game has a logo or an icon.
			if (name !== 'logo' && name !== 'icon') complete = false;
		}
		return complete;
	},

	async collect(name, appids) {
		const store = internals.collectionStore;
		const apps = appids.map(overview).filter(Boolean);
		if (!store || !apps.length) return;
		// Saving a new collection replaces any other with the same name, so an existing one is always reused.
		const existing = store.GetUserCollectionsByName(name)[0];
		if (existing) {
			if (!existing.bAllowsDragAndDrop) throw new Error('ya existe una colección dinámica con ese nombre');
			existing.AsDragDropCollection().AddApps(apps);
			await existing.Save?.();
		} else {
			await store.NewUnsavedCollection(name, undefined, apps).Save();
		}
	},

	async gather(create) {
		const store = internals.collectionStore;
		// What the user hides stays out.
		const games = internals.appStore.allApps.filter((app: any) => [GAME, DEMO, SHORTCUT].includes(app.app_type) && !store.BIsHidden(app.appid));
		for (const [name, apps] of [[STEAM_GAMES, games.filter((app: any) => app.app_type !== SHORTCUT)], [ALL_GAMES, games]] as const) {
			const existing = store.GetUserCollectionsByName(name)[0];
			if (!existing && !create) continue;
			// Saving goes to the Steam cloud, so only when something is missing.
			const missing = apps.filter((app: any) => !existing?.apps.has(app.appid)).map((app: any) => app.appid);
			if (missing.length) await steam.collect(name, missing);
		}
	},
};
