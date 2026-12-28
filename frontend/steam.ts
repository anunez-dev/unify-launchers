import { framed, plain } from './art';
import type { Game, Steam } from './sync';

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
// The parts of Steam that Millennium does not describe.
const internals = window as any;
const CAPSULE = 0, HERO = 1, LOGO = 2, HEADER = 3;

const overview = (appid: number) => internals.appStore?.GetAppOverviewByAppID(appid) ?? null;

export const account = (): string => internals.App?.m_CurrentUser?.strSteamID ?? '';

export const steamIsReady = (): boolean => Boolean(account() && internals.collectionStore && internals.appStore?.allApps?.length);

async function until(condition: () => boolean, ms: number): Promise<boolean> {
	for (let waited = 0; waited < ms; waited += 100) {
		if (condition()) return true;
		await wait(100);
	}
	return condition();
}

export const steam: Steam = {
	exists: (appid) => overview(appid) !== null,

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
		SteamClient.Apps.RemoveShortcut(appid);
		await wait(50);
	},

	async setOptions(appid, options) {
		SteamClient.Apps.SetShortcutLaunchOptions(appid, options);
	},

	async setArt(appid, { images }) {
		const pieces: [string | undefined, number, 'jpg' | 'png', (url: string) => Promise<string>][] = [
			[images.capsule, CAPSULE, 'jpg', (url) => framed(url, 600, 900)],
			[images.hero, HEADER, 'jpg', (url) => framed(url, 920, 430, true)],
			[images.hero, HERO, 'jpg', (url) => framed(url, 1920, 620, true)],
			[images.logo, LOGO, 'png', plain],
		];
		let complete = true;
		for (const [url, asset, type, convert] of pieces) {
			if (!url) continue;
			try {
				await SteamClient.Apps.SetCustomArtworkForApp(appid, await convert(url), type, asset);
			} catch (error) {
				console.warn('Bibliotecas: imagen no disponible', asset, error);
				complete = false;
			}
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
};
