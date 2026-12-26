import fs from "node:fs";
import path from "node:path";
import { validOutputPath, type OutputFile } from "./output-link.ts";
import { homeSecret } from "./workspace-view.ts";

type Entry = Pick<fs.Stats, "dev" | "ino" | "isFile" | "isDirectory" | "nlink" | "size">;

/** Resolve only existing, ordinary files. Unlike inline media this never acquires account-wide
 * reach, even in bypass mode. Don't follow links (including directory links) to another root. */
export function locateOutput(roots: string[], file: string, stat: (name: string) => Entry = fs.lstatSync): { info: OutputFile; entry: Entry } | undefined {
	if (!validOutputPath(file)) return;
	for (const [i, root] of roots.entries()) {
		const relative = path.relative(root, path.resolve(root, file));
		if (!relative || path.isAbsolute(relative) || relative === ".." || relative.startsWith(`..${path.sep}`)) continue;
		const names = relative.split(path.sep);
		if (names.some((name) => name.startsWith(".")) || homeSecret(relative)) return;
		let here = root;
		try {
			for (const [j, name] of names.entries()) {
				here = path.join(here, name);
				const entry = stat(here);
				if (j === names.length - 1) {
					if (!entry.isFile() || entry.nlink !== 1) return;
					return { entry, info: { path: here, size: entry.size, ...(i === 0 ? { view: names.join("/") } : {}) } };
				}
				if (!entry.isDirectory()) return;
			}
		} catch (err) {
			// Only a missing file permits a workspace fallback, never a permission error.
			if ((err as NodeJS.ErrnoException).code !== "ENOENT") return;
		}
	}
}

/** Pin the checked file for the entire read, including a streaming download. Reject swaps,
 * links in the root itself and aliases whose real name would evade the path checks. */
export async function openOutput(roots: string[], file: string) {
	const hit = locateOutput(roots, file);
	if (!hit) return;
	const { info, entry } = hit;
	if (fs.realpathSync.native(info.path) !== info.path) return;
	const handle = await fs.promises.open(info.path, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0) | (fs.constants.O_NONBLOCK ?? 0));
	try {
		const st = await handle.stat();
		// Check the directory chain again after opening. A canonical name alone does not
		// tell us whether the file currently there is the one the descriptor points to.
		const now = locateOutput(roots, info.path);
		if (st.isFile() && st.nlink === 1 && st.dev === entry.dev && st.ino === entry.ino && st.size === info.size &&
			now?.entry.dev === st.dev && now.entry.ino === st.ino && fs.realpathSync.native(info.path) === info.path) {
			return { info, handle };
		}
	} catch {
		// No partial information if a path disappeared or access changed.
	}
	await handle.close();
}
