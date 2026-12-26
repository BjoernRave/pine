/** Renderer-local playback. The room comes from the pane that owns the player, never the
 * selected conversation, a media URL, or any message from a sandboxed frame. */
import { createContext, useContext, useLayoutEffect, useSyncExternalStore, type RefObject } from "react";
import type { BrowserAudio } from "../electron/browser-audio.ts";
import { bridge, type ServiceState } from "./bridge.ts";

export const AudioRoom = createContext<string | undefined>(undefined);
export const audioEnvironment = (service: ServiceState) => JSON.stringify([service.host, service.status === "ready" ? service.home : null]) + "\0";
export const audioRoom = (service: ServiceState, key: string) => audioEnvironment(service) + key;

// A task or live share must not collide with a conversation of an agent named “task” or “live”.
export const audioTabKey = (tab: { kind: string; key: string }) => tab.kind === "chat" || tab.kind === "peer-chat" ? tab.key : `:${tab.key}`;

export interface Source {
	id: string;
	label: string;
	muted: boolean;
	browserIndex?: number;
	mute: (muted: boolean) => void;
}

const empty: Source[] = [];
let rooms = new Map<string, Source[]>();
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
	listeners.add(fn);
	return () => void listeners.delete(fn);
};

function publish(room: string, sources: Source[]) {
	rooms = new Map(rooms);
	if (sources.length) rooms.set(room, sources);
	else rooms.delete(room);
	for (const notify of listeners) notify();
}

export function useSources(room?: string) {
	return useSyncExternalStore(subscribe, () => room ? rooms.get(room) ?? empty : empty);
}

export function useAudioRooms() {
	return useSyncExternalStore(subscribe, () => rooms);
}

/** Each mount/clip owns exactly one slot. A late event after disposal cannot recreate it. */
let sequence = 0;
export function playback(room: string | undefined, label: string, mute: Source["mute"]) {
	const id = `player-${++sequence}`;
	let closed = false;
	const update = (active: boolean, muted: boolean) => {
		if (closed || !room) return;
		const list = rooms.get(room) ?? empty;
		const previous = list.find((s) => s.id === id);
		if (!active) {
			if (previous) publish(room, list.filter((s) => s !== previous));
		} else if (previous?.muted !== muted) {
			const source = { id, label, muted, mute: (value: boolean) => { if (!closed) mute(value); } };
			publish(room, previous ? list.map((s) => s === previous ? source : s) : [...list, source]);
		}
	};
	return { update, close: () => { update(false, false); closed = true; } };
}

/** Called only after checking the exact iframe window or private port. No frame-supplied
 * identifier or command can influence another frame or reach the browser bridge. */
export function previewAudio(room: string | undefined, label: string, post: (message: { type: "mute"; muted: boolean }) => void) {
	const player = playback(room, label, (muted) => post({ type: "mute", muted }));
	return {
		close: player.close,
		receive(m: { active?: unknown; muted?: unknown }) {
			if (typeof m.active === "boolean" && typeof m.muted === "boolean") player.update(m.active || m.muted, m.muted);
		},
	};
}

/** Native controls and the mixer change the same muted flag. Never seek, pause or rewrite volume. */
export function watchMedia(room: string | undefined, label: string, media: HTMLMediaElement) {
	if (!room) return () => {};
	const player = playback(room, label, (muted) => {
		media.muted = muted;
		sync();
	});
	const sync = () => player.update(!media.paused && !media.ended && !media.error && media.volume > 0 && media.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA, media.muted);
	const events = ["playing", "pause", "volumechange", "ended", "error", "emptied", "loadeddata", "waiting"];
	for (const event of events) media.addEventListener(event, sync);
	sync();
	return () => {
		for (const event of events) media.removeEventListener(event, sync);
		player.close();
	};
}

export function useMediaPlayback(ref: RefObject<HTMLMediaElement | null>, label: string, src: string, attempt = 0, failed = false) {
	const room = useContext(AudioRoom);
	useLayoutEffect(() => {
		if (ref.current) return watchMedia(room, label, ref.current);
	}, [room, ref, label, src, attempt, failed]);
}

/** The main process sees *all* native tabs, including detached ones. Subscribe before taking
 * the first snapshot; a newer push wins over a late initial reply or a previous environment. */
export function useBrowserAudio(service: ServiceState) {
	const env = audioEnvironment(service);
	const local = !service.host && service.status === "ready";
	useLayoutEffect(() => {
		if (!local || !bridge.browserAudio || !bridge.onBrowserAudio) return;
		let initial = true;
		let previous = new Set<string>();
		const apply = (tabs: BrowserAudio[]) => {
			initial = false;
			const next = new Map<string, Source[]>();
			for (const { room, id, index, title, muted } of tabs) {
				const key = env + room;
				const list = next.get(key) ?? [];
				list.push({
					id, browserIndex: index, label: `Browser tab ${index + 1}${title ? ` · ${title}` : ""}`, muted,
					mute: (value) => void bridge.browserMute?.(room, id, value).catch(() => {}),
				});
				next.set(key, list);
			}
			for (const room of new Set([...previous, ...next.keys()])) {
				const players = rooms.get(room)?.filter((s) => s.browserIndex === undefined) ?? [];
				publish(room, [...players, ...(next.get(room) ?? [])]);
			}
			previous = new Set(next.keys());
		};
		const off = bridge.onBrowserAudio(apply);
		void bridge.browserAudio().then((tabs) => { if (initial) apply(tabs); }).catch(() => {});
		return () => { off(); apply([]); };
	}, [env, local]);
}
