/** A tab number is for display only. A stale click must never mute its successor. */
export interface BrowserAudio {
	room: string;
	id: string;
	index: number;
	title: string;
	muted: boolean;
}

/** During a switch the requested host, attached service and visible state can disagree.
 * Do not disclose local tab titles or accept mute requests until all three are local. */
export function hasLocalBrowser(w: { host?: string; service?: { host?: string }; state: { status: string; host?: string } }): boolean {
	return !w.host && !!w.service && !w.service.host && w.state.status === "ready" && !w.state.host;
}

/** Resolve only within the requested room of the primary local service, never by global webContents ID. */
export function browserAudioTarget<T extends { session: string }>(
	rooms: ReadonlyMap<string, { tabs: readonly T[] }>, room: unknown, id: unknown, muted: unknown,
): { tab: T; muted: boolean } | undefined {
	if (typeof room !== "string" || typeof id !== "string" || typeof muted !== "boolean") return;
	const tab = rooms.get(room)?.tabs.find((t) => t.session === id);
	if (tab) return { tab, muted };
}
