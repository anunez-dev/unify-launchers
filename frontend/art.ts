// Launcher pictures come in other shapes than Steam's: they are centred over a blurred copy of themselves.

async function read(url: string): Promise<Blob> {
	let response: Response;
	try {
		response = await fetch(url);
	} catch {
		// Some sites do not let a page read their pictures: the backend can.
		const data = await backend.download_image(url);
		if (!data) throw new Error('no disponible');
		return new Blob([Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0))]);
	}
	if (!response.ok) throw new Error(`HTTP ${response.status}`);
	return response.blob();
}

const load = async (url: string) => createImageBitmap(await read(url));

const base64 = (canvas: HTMLCanvasElement, type: string) => canvas.toDataURL(type, 0.9).split('base64,')[1];

function draw(context: CanvasRenderingContext2D, image: ImageBitmap, scale: number) {
	const { width, height } = context.canvas;
	const [w, h] = [image.width * scale, image.height * scale];
	context.drawImage(image, (width - w) / 2, (height - h) / 2, w, h);
}

/** JPEG in base64, of exactly that size. A background is cut to fill it; a cover is always shown whole. */
export async function framed(url: string, width: number, height: number, cut = false): Promise<string> {
	const image = await load(url);
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	const context = canvas.getContext('2d')!;
	const [fill, fit] = [Math.max(width / image.width, height / image.height), Math.min(width / image.width, height / image.height)];
	if (!cut && fill / fit > 1.02) {
		context.filter = 'blur(24px) brightness(0.6)';
		draw(context, image, fill * 1.15);
		context.filter = 'none';
	}
	draw(context, image, cut ? fill : fit);
	image.close();
	return base64(canvas, 'image/jpeg');
}

export async function plain(url: string): Promise<string> {
	const image = await load(url);
	const canvas = document.createElement('canvas');
	canvas.width = image.width;
	canvas.height = image.height;
	draw(canvas.getContext('2d')!, image, 1);
	image.close();
	return base64(canvas, 'image/png');
}
