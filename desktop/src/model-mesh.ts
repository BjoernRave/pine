// A geometry-only preview, not a slicer. Never mount, extract or load a package resource.
// Limit actual inflated data, tag/vertex counts and the final instanced mesh independently.
import { MAX_MODEL_BYTES } from "../../src/output-link.ts";

const MAX_XML = 12 * 1024 * 1024;
const MAX_FACES = 50_000;
const decoder = new TextDecoder("utf-8", { fatal: true });

function check(ok: unknown): asserts ok {
	if (!ok) throw new Error("Invalid or unsupported model.");
}
function limit(ok: boolean) {
	if (!ok) throw new Error("Model too complex for a preview.");
}

/** Read only the conventional 3MF core part. The central directory gives the sizes even when
 * the local header uses a data descriptor. No ZIP64, encryption, or relationship traversal. */
async function modelPart(data: Uint8Array<ArrayBuffer>, view: DataView): Promise<string> {
	const u16 = (at: number) => view.getUint16(at, true);
	const u32 = (at: number) => view.getUint32(at, true);
	let end = data.length - 22;
	while (end >= Math.max(0, data.length - 65557) && u32(end) !== 0x06054b50) end--;
	check(end >= 0 && u32(end) === 0x06054b50 && end + 22 + u16(end + 20) === data.length);
	const count = u16(end + 10);
	limit(count <= 512);
	let pos = u32(end + 16);
	check(pos + u32(end + 12) === end);
	for (let i = 0; i < count; i++) {
		check(pos + 46 <= end && u32(pos) === 0x02014b50);
		const n = u16(pos + 28);
		const next = pos + 46 + n + u16(pos + 30) + u16(pos + 32);
		check(next <= end);
		if (decoder.decode(data.subarray(pos + 46, pos + 46 + n)).toLowerCase() === "3d/3dmodel.model") {
			const local = u32(pos + 42);
			const method = u16(pos + 10);
			const size = u32(pos + 24);
			const packed = u32(pos + 20);
			limit(size <= MAX_XML);
			check(u32(local) === 0x04034b50 && !(u16(pos + 8) & 1) && u16(local + 8) === method);
			const start = local + 30 + u16(local + 26) + u16(local + 28);
			check(start + packed <= pos && (method === 0 || method === 8));
			const bytes = data.subarray(start, start + packed);
			if (method === 0) {
				check(size === packed);
				return decoder.decode(bytes);
			}
			// Small inputs per pull: a forged tiny size must not let one large deflate chunk
			// expand unboundedly before we get a chance to cancel the stream.
			let offset = 0;
			const compressed = new ReadableStream<Uint8Array<ArrayBuffer>>({
				pull(controller) {
					if (offset >= packed) return controller.close();
					controller.enqueue(bytes.subarray(offset, offset + 4096));
					offset += 4096;
				},
			});
			const reader = compressed.pipeThrough(new DecompressionStream("deflate-raw")).getReader();
			const xml = new Uint8Array(size);
			let written = 0;
			try {
				for (;;) {
					const { done, value } = await reader.read();
					if (done) break;
					limit(written + value.length <= size);
					xml.set(value, written);
					written += value.length;
				}
			} finally {
				await reader.cancel();
			}
			check(written === size);
			return decoder.decode(xml);
		}
		pos = next;
	}
	throw new Error("No supported 3MF model part.");
}

function coordinate(token: string): number {
	check(token && token.length <= 48 && /^[+\-.\deE]+$/.test(token));
	const value = Number(token);
	check(Number.isFinite(value) && Math.abs(value) <= 1e9);
	return value;
}

/** Core mesh objects and build transforms only. Scan numeric tags as text, never interpret
 * XML entities, scripts, textures, embedded thumbnails or references to other files. */
function mesh3mf(xml: string): number[] {
	check(!/<!DOCTYPE|<!ENTITY/i.test(xml));
	const objects = new Map<number, number[]>();
	const vertices: number[] = [];
	let faces: number[] | undefined;
	let tags = 0, points = 0, triangles = 0;
	const result: number[] = [];
	for (const match of xml.matchAll(/<([^<>]+)>/g)) {
		limit(++tags <= 200_000 && match[1].length <= 4096);
		const tag = /^[\w:.-]+/.exec(match[1])?.[0].split(":").pop();
		if (tag !== "object" && tag !== "vertex" && tag !== "triangle" && tag !== "item" && tag !== "component") continue;
		const attrs: Record<string, string> = Object.create(null);
		for (const a of match[1].matchAll(/\s([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]] = a[2] ?? a[3];
		if (tag === "object") {
			const id = coordinate(attrs.id);
			check(!objects.has(id));
			faces = [];
			objects.set(id, faces);
			vertices.length = 0;
		} else if (tag === "vertex") {
			limit(++points <= 100_000);
			vertices.push(coordinate(attrs.x), coordinate(attrs.y), coordinate(attrs.z));
		} else if (tag === "triangle") {
			limit(++triangles <= MAX_FACES);
			check(faces);
			for (const key of ["v1", "v2", "v3"]) {
				const index = coordinate(attrs[key]);
				check(Number.isInteger(index) && index >= 0 && index * 3 < vertices.length);
				faces.push(vertices[index * 3], vertices[index * 3 + 1], vertices[index * 3 + 2]);
			}
		} else {
			// Components may only reference earlier local objects. No recursion, cycles or
			// cross-part paths. Count duplicated geometry against the same allocation cap.
			const part = objects.get(coordinate(attrs.objectid));
			const dest = tag === "item" ? result : faces;
			check(part?.length && dest && part !== dest && !Object.keys(attrs).some((key) => /(^|:)path$/i.test(key)));
			if (tag === "component") {
				triangles += part.length / 9;
				limit(triangles <= MAX_FACES);
			}
			limit(dest.length + part.length <= MAX_FACES * 9);
			const m = attrs.transform?.trim().split(/\s+/).map(coordinate) ?? [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
			check(m.length === 12);
			for (let i = 0; i < part.length; i += 3) {
				for (let j = 0; j < 3; j++) {
					const value = part[i] * m[j] + part[i + 1] * m[j + 3] + part[i + 2] * m[j + 6] + m[j + 9];
					check(Number.isFinite(value) && Math.abs(value) <= 1e9);
					dest.push(value);
				}
			}
		}
	}
	return result;
}

function meshStl(data: Uint8Array, view: DataView): number[] {
	const faces: number[] = [];
	const count = data.length >= 84 ? view.getUint32(80, true) : 0;
	if (count && 84 + 50 * count === data.length) {
		limit(count <= MAX_FACES);
		for (let i = 96; i < data.length; i += 50) {
			for (let j = 0; j < 36; j += 4) {
				const value = view.getFloat32(i + j, true);
				check(Number.isFinite(value) && Math.abs(value) <= 1e9);
				faces.push(value);
			}
		}
	} else {
		const text = decoder.decode(data);
		check(/^\s*solid\b/i.test(text) && /\bendsolid\b/i.test(text));
		for (const vertex of text.matchAll(/\bvertex\s+(\S+)\s+(\S+)\s+(\S+)/gi)) {
			limit(faces.length < MAX_FACES * 9);
			faces.push(coordinate(vertex[1]), coordinate(vertex[2]), coordinate(vertex[3]));
		}
	}
	return faces;
}

/** Flat XYZ triangles centered in the unit sphere, ready to rotate without further parsing. */
export async function modelMesh(file: string, data: Uint8Array<ArrayBuffer>): Promise<Float32Array> {
	limit(data.byteLength <= MAX_MODEL_BYTES);
	const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
	const mesh = /\.3mf$/i.test(file) ? mesh3mf(await modelPart(data, view)) : meshStl(data, view);
	check(mesh.length && mesh.length % 9 === 0);
	const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
	for (let i = 0; i < mesh.length; i++) {
		lo[i % 3] = Math.min(lo[i % 3], mesh[i]);
		hi[i % 3] = Math.max(hi[i % 3], mesh[i]);
	}
	const radius = Math.hypot(...hi.map((v, i) => v - lo[i])) / 2;
	check(radius > 0);
	return Float32Array.from(mesh, (v, i) => (v - (lo[i % 3] + hi[i % 3]) / 2) / radius);
}
