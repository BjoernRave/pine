import { parsePeerTarget } from "./config.ts";
import { PeerError, type ControlHttpRequest, type PeerRecord } from "./peer-protocol.ts";
import { machineAccess, type MachineHistory, type MachineView } from "./machine-sidebar.ts";

export type MachineQuery = { op: "list" }
	| { op: "history"; agent: string; session: string; before?: number }
	| { op: "send"; agent: string; session: string; prompt: string };

/** Never treat a limited delegation grant as consent to browse a machine. Recheck both ends. */
export function requireMachineOwner(peer: PeerRecord | undefined, authenticatedId: string | undefined, expected: string): void {
	if (!/^[\w-]{43}$/.test(expected) || authenticatedId !== expected || peer?.peerId !== expected || !machineAccess(peer)) {
		throw new PeerError("forbidden", "All machines requires an unrestricted owner pairing");
	}
}

/** Named owner conversations only. Never normalize a restricted (~u or mode-capped) or transient key into a different session. */
export const machineSession = (session: string) => /^[a-zA-Z0-9-][a-zA-Z0-9_-]{0,79}$/.test(session) && session !== "new" && !session.startsWith("room-live-");

/** Reject malformed or incompatible responses before they can break other machines' sidebar rows. */
export function validMachineReply(op: MachineQuery["op"], data: unknown): boolean {
	const count = (n: number) => Number.isSafeInteger(n) && n >= 0;
	const text = (s: unknown) => typeof s === "string";
	if (!data || typeof data !== "object") return false;
	if (op === "send") return "task" in data && Number.isSafeInteger(data.task) && Number(data.task) > 0;
	if (op === "history") {
		const h = data as MachineHistory;
		return typeof h.shared === "boolean" && typeof h.working === "boolean" && count(h.approvals) &&
			(h.before === undefined || (count(h.before) && h.before > 0)) && Array.isArray(h.turns) && h.turns.length <= 40 &&
			h.turns.every((t) => t && count(t.id) && text(t.kind) && text(t.prompt) && text(t.status) &&
				(t.result === undefined || text(t.result)) && (t.error === undefined || text(t.error)));
	}
	const v = data as MachineView;
	return count(v.approvals) && Array.isArray(v.agents) && Array.isArray(v.automations) &&
		v.agents.every((a) => a && text(a.id) && parsePeerTarget(`${a.id}@host`) && Array.isArray(a.conversations) &&
			a.conversations.every((c) => c && text(c.session) && machineSession(c.session) && text(c.title) &&
				typeof c.working === "boolean" && typeof c.archived === "boolean" && count(c.approvals) && (c.lastReply === undefined || count(c.lastReply)))) &&
		v.automations.every((a) => a && ["source", "schedule", "route"].includes(a.kind) && text(a.name) && (a.scope === undefined || text(a.scope)));
}

/** Build the loopback request here, not on the calling Pine. Never accept a path, headers or a prompt options bag. */
export function machineControlRequest(raw: unknown): ControlHttpRequest {
	const q = raw as MachineQuery | null;
	if (q?.op === "list") return { method: "GET", path: "/ui/machine" };
	if (!q || (q.op !== "history" && q.op !== "send") || typeof q.agent !== "string" || !parsePeerTarget(`${q.agent}@host`) ||
		typeof q.session !== "string" || !machineSession(q.session)) {
		throw new PeerError("bad_request", "invalid machine conversation");
	}
	if (q.op === "history") {
		const params = new URLSearchParams({ agent: q.agent, session: q.session });
		if (q.before !== undefined) {
			if (!Number.isSafeInteger(q.before) || q.before < 1) throw new PeerError("bad_request", "invalid history cursor");
			params.set("before", String(q.before));
		}
		return { method: "GET", path: `/ui/machine/history?${params}` };
	}
	if (typeof q.prompt !== "string" || !q.prompt.trim() || q.prompt.length > 100_000) throw new PeerError("bad_request", "invalid machine prompt");
	return {
		method: "POST", path: `/agents/${q.agent}/prompt?existing=1`, headers: { "content-type": "application/json" },
		bodyBase64: Buffer.from(JSON.stringify({ session: q.session, prompt: q.prompt, wait: false })).toString("base64"),
	};
}
