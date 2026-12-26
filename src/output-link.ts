/** Answer links are paths, never URLs. Decode Markdown destinations once, not again at the daemon. */
export function outputPath(href: string): string | undefined {
	if (!href || href.length > 4096 || /[?#]/.test(href)) return;
	try {
		const file = decodeURIComponent(href).replace(/^\.\//, "");
		return validOutputPath(file) ? file : undefined;
	} catch {
		return;
	}
}

/** Applied again to the decoded name at the file boundary, including on download. No schemes,
 * network paths, ambiguous Windows names, traversal, or invisible direction changes. */
export function validOutputPath(file: string): boolean {
	if (!file || file.length > 4096 || file !== file.trim() || file.startsWith("~") || /[\\:*?"<>|\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/.test(file)) return false;
	const parts = file.replace(/^\//, "").split("/");
	return parts.length <= 128 && parts.every((name) => name && !/[. ]$/.test(name) && !/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(name));
}

export interface OutputFile {
	path: string;
	size: number;
	/** Only a file under the conversation's own Files root can be opened in its editor. */
	view?: string;
}

export const MAX_MODEL_BYTES = 8 * 1024 * 1024;
export const modelFile = (file: string): boolean => /\.(?:3mf|stl)$/i.test(file);
