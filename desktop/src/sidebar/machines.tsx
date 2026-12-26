import { ChevronRightIcon, ClockIcon, LaptopIcon, MessageSquareIcon, RadarIcon, ServerIcon, WaypointsIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { StatusMark } from "@/components/status-mark";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { SidebarGroup, SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar";
import { machineAccess, type MachineView } from "../../../src/machine-sidebar.ts";
import { api, ApiError, type PeerSummary } from "../api.ts";
import { computerWord } from "../machines.ts";
import { store, useModel } from "../model.ts";

/** Each machine refreshes independently. A slow or offline peer never blocks another machine. */
function Machine({ peer }: { peer?: PeerSummary }) {
	const s = useModel(store);
	const name = peer?.name;
	const id = peer?.peerId;
	const online = s.connected && (!peer || peer.online);
	const owner = !peer || (Boolean(id && name) && Number.isSafeInteger(peer.addedAt) && machineAccess(peer));
	const allowed = !peer || (owner && s.canViewMachine(peer));
	const [view, setView] = useState<MachineView>();
	const [error, setError] = useState<string>();
	useEffect(() => {
		if (!online || !allowed) {
			setView(undefined);
			return;
		}
		let closed = false;
		let next: ReturnType<typeof setTimeout>;
		async function refresh() {
			try {
				const data = await api.machineView(name !== undefined && id !== undefined ? { name, peerId: id } : undefined);
				if (closed) return;
				if (id && !s.machineRead.has(id)) {
					const read = new Map<string, number>();
					for (const a of data.agents) for (const c of a.conversations) read.set(`${a.id}:${c.session}`, c.lastReply ?? 0);
					s.machineRead.set(id, read);
				}
				setView(data);
				setError(undefined);
			} catch (e) {
				if (closed) return;
				setView(undefined);
				setError(e instanceof ApiError && e.status === 403 ? "Owner access required" : "Unavailable · Check Pine versions");
			}
			if (!closed) next = setTimeout(refresh, 6000);
		}
		void refresh();
		return () => { closed = true; clearTimeout(next); };
	}, [s, id, name, online, allowed]);
	const label = name ?? (s.service.host ? s.nameOf(s.service.host) : `This ${computerWord(s.platform)}`);
	return (
		<MachineGroup label={label} peer={peer} online={online} view={online && allowed ? view : undefined}
			note={!owner ? "Owner access required" : online && allowed ? error : undefined}
			onShow={peer && online && owner && !allowed ? () => { s.machineConsent.set(peer.peerId, peer.addedAt); s.touch(); } : undefined}
		/>
	);
}

export function MachineGroup({ label, peer, online, view, note, onShow }: {
	label: string; peer?: Pick<PeerSummary, "name" | "peerId">; online: boolean; view?: MachineView; note?: string; onShow?: () => void;
}) {
	const s = useModel(store);
	const { setOpenMobile } = useSidebar();
	const read = peer && s.machineRead.get(peer.peerId);
	const Host = peer ? ServerIcon : LaptopIcon;
	return (
		<SidebarGroup>
			<Collapsible defaultOpen>
				<CollapsibleTrigger render={<SidebarMenuButton className="font-medium" />}>
					<Host />
					<span className="flex-1 truncate" title={label}>{label}</span>
					{view?.approvals ? <Badge variant="secondary" title="Pending approvals">{view.approvals} pending</Badge> : null}
					<span className="text-xs text-muted-foreground">{online ? "Online" : "Offline"}</span>
				</CollapsibleTrigger>
				<CollapsibleContent className="ps-2">
					{onShow ? (
						<div className="flex flex-col items-start gap-1 px-2 py-1">
							<p className="text-xs text-muted-foreground">Show conversations, agents and automations from {label} in this window.</p>
							<Button size="xs" variant="outline" onClick={onShow} aria-label={`Show conversations and automations from ${label}`}>Show in sidebar</Button>
						</div>
					) : note || (online && !view) ? <p role="status" className="px-2 py-1 text-xs text-muted-foreground">{note || "Loading…"}</p> : null}
					{view?.agents.map((a) => (
						<Collapsible key={a.id} defaultOpen>
							<CollapsibleTrigger render={<SidebarMenuButton className="group/agent" />}>
								<ChevronRightIcon className="group-aria-expanded/agent:rotate-90" />
								<span className="flex-1 truncate">{a.id}</span>
								<span className="text-xs text-muted-foreground">{a.conversations.length}</span>
							</CollapsibleTrigger>
							<CollapsibleContent>
								<SidebarMenu className="ps-3">
									{a.conversations.map((c) => {
										const key = `${a.id}:${c.session}`;
										const active = s.active;
										const selected = peer ? active?.machine?.id === peer.peerId && active.machine.agent === a.id && active.machine.session === c.session : active?.kind === "chat" && active.key === key;
										const unread = peer ? (c.lastReply ?? 0) > (read?.get(key) ?? 0) : s.standing(a.id, [c.session]) === "unread";
										const standing = c.approvals ? "waits" : c.working ? "working" : unread ? "unread" : undefined;
										return (
											<SidebarMenuItem key={c.session}>
												<SidebarMenuButton isActive={selected} title={`${label} · ${a.id} · ${c.title}`} onClick={() => {
													if (peer) s.openMachineConversation({ peer: peer.name, id: peer.peerId, agent: a.id, session: c.session }, c.title);
													else void s.openFromSidebar(a.id, c.session, false);
													setOpenMobile(false);
												}}>
													{standing ? <StatusMark standing={standing} /> : <MessageSquareIcon className="text-muted-foreground" />}
													<span className="flex-1 truncate">{c.title}</span>
													{c.archived ? <Badge variant="outline">Archived</Badge> : null}
												</SidebarMenuButton>
											</SidebarMenuItem>
										);
									})}
								</SidebarMenu>
							</CollapsibleContent>
						</Collapsible>
					))}
					{view?.automations.length ? (
						<Collapsible defaultOpen>
							<CollapsibleTrigger render={<SidebarMenuButton className="group/auto" />}><ChevronRightIcon className="group-aria-expanded/auto:rotate-90" />Automations</CollapsibleTrigger>
							<CollapsibleContent className="ps-3">
								{view.automations.map(({ name, scope, kind }) => {
									const Icon = kind === "route" ? WaypointsIcon : kind === "schedule" ? ClockIcon : RadarIcon;
									return <div key={`${kind}:${scope}:${name}`} className="flex items-center gap-2 px-2 py-1 text-sm" title={`${kind} · ${scope ?? "global"} · ${name}`}><Icon className="size-4 shrink-0 text-muted-foreground" /><span className="truncate">{name}</span><span className="ms-auto truncate text-xs text-muted-foreground">{scope ?? "global"}</span></div>;
								})}
							</CollapsibleContent>
						</Collapsible>
					) : null}
				</CollapsibleContent>
			</Collapsible>
		</SidebarGroup>
	);
}

export function AllMachines() {
	const s = useModel(store);
	const peers = s.peersStatus?.peers ?? [];
	return (
		<>
			<Machine />
			{peers.map((peer) => <Machine key={`${peer.peerId}:${peer.name}:${peer.addedAt}`} peer={peer} />)}
			{!peers.length ? <Button variant="ghost" size="sm" onClick={() => s.openSettings("pair")}>Pair another computer…</Button> : null}
		</>
	);
}
