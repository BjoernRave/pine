import type { PeerRecord } from "./peer-protocol.ts";
import type { Task } from "./types.ts";

/** A delegation grant (including one narrowed by the CLI) is not owner access to a machine. */
export function machineAccess(peer: Pick<PeerRecord, "trust" | "agents" | "approval" | "rateLimit" | "files">): boolean {
	return peer.trust === "owner" && Array.isArray(peer.agents) && peer.agents.includes("*") && peer.approval === "auto" && peer.rateLimit === 0 && peer.files === true;
}

/** Only labels and status cross the channel before the owner opens a conversation. */
export interface MachineView {
	agents: { id: string; conversations: MachineConversation[] }[];
	automations: { kind: "source" | "schedule" | "route"; name: string; scope?: string }[];
	approvals: number;
}

export interface MachineConversation {
	session: string;
	title: string;
	working: boolean;
	archived: boolean;
	approvals: number;
	lastReply?: number;
}

export interface MachineHistory {
	working: boolean;
	shared: boolean;
	approvals: number;
	turns: Pick<Task, "id" | "kind" | "prompt" | "result" | "status" | "error">[];
	before?: number;
}
