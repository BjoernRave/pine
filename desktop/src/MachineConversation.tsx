import { ArrowUpIcon, ServerIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { MessageScrollArea, MessageScrollContent, MessageScrollViewport } from "@/components/message-scroll-area";
import { StatusMark } from "@/components/status-mark";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Button } from "@/components/ui/button";
import { Message, MessageContent, MessageHeader } from "@/components/ui/message";
import { MessageScrollerButton, MessageScrollerItem, MessageScrollerProvider } from "@/components/ui/message-scroller";
import { Textarea } from "@/components/ui/textarea";
import type { MachineHistory } from "../../src/machine-sidebar.ts";
import { api, ApiError } from "./api.ts";
import { store, type Tab, useModel } from "./model.ts";

/** Text only: remote file paths, markdown images and links must not resolve against the local daemon. */
export function MachineTranscript({ history, agent }: { history: MachineHistory; agent: string }) {
	return (
		<MessageScrollerProvider autoScroll defaultScrollPosition="end">
			<MessageScrollArea className="flex-1">
				<MessageScrollViewport>
					<MessageScrollContent className="mx-auto w-full max-w-3xl p-4">
						{history.turns.map((t) => (
							<MessageScrollerItem key={t.id} messageId={String(t.id)} className="flex flex-col gap-3 text-sm wrap-anywhere">
								<Message align="end">
									<MessageContent>
										{t.kind !== "prompt" ? <MessageHeader>{t.kind}</MessageHeader> : null}
										<Bubble align="end" variant="muted"><BubbleContent className="whitespace-pre-wrap select-text">{t.prompt}</BubbleContent></Bubble>
									</MessageContent>
								</Message>
								{t.result || t.error || t.status !== "done" ? (
									<Message align="start">
										<MessageContent>
											<MessageHeader>{agent}</MessageHeader>
											<div className="whitespace-pre-wrap select-text">{t.result || t.error || t.status}</div>
										</MessageContent>
									</Message>
								) : null}
							</MessageScrollerItem>
						))}
					</MessageScrollContent>
				</MessageScrollViewport>
				<MessageScrollerButton size="icon-xs" />
			</MessageScrollArea>
		</MessageScrollerProvider>
	);
}

export function MachineConversation({ tab }: { tab: Tab }) {
	const s = useModel(store);
	const target = useModel(tab).machine!;
	const peer = s.peersStatus?.peers.find((p) => p.peerId === target.id && p.name === target.peer);
	const unavailable = !peer || !s.canViewMachine(peer) ? "Owner pairing unavailable" : !peer.online || !s.connected ? "Offline" : undefined;
	const [history, setHistory] = useState<MachineHistory>();
	const [error, setError] = useState<string>();
	const [before, setBefore] = useState<number>();
	const [sent, setSent] = useState(0);
	useEffect(() => {
		let closed = false;
		let next: ReturnType<typeof setTimeout>;
		async function refresh() {
			try {
				const page = await api.machineHistory(target, before);
				if (closed) return;
				setHistory(page);
				setError(undefined);
			} catch (e) {
				if (closed) return;
				setHistory(undefined);
				setError(e instanceof ApiError && e.status === 404 ? "Conversation unavailable" : "Cannot read this conversation");
			}
			if (!closed) next = setTimeout(refresh, before ? 15000 : 4000);
		}
		if (!unavailable) void refresh();
		else setHistory(undefined);
		return () => { closed = true; clearTimeout(next); };
	}, [target, before, sent, unavailable]);

	useEffect(() => {
		if (!history || before || s.active !== tab || !s.focused) return;
		const latest = history.turns.findLast((t) => t.status === "done" && t.result)?.id;
		const read = s.machineRead.get(target.id);
		const key = `${target.agent}:${target.session}`;
		if (latest && read && latest > (read.get(key) ?? 0)) {
			read.set(key, latest);
			s.touch();
		}
	}, [history, before, s, s.active, s.focused, tab, target]);

	const send = async () => {
		if (unavailable || !history || history.shared || before || target.sending || !target.draft.trim()) return;
		target.sending = true;
		target.failed = false;
		tab.touch();
		try {
			await api.machineSend(target, target.draft);
			target.draft = "";
			setSent((n) => n + 1);
		} catch {
			target.failed = true;
		} finally {
			target.sending = false;
			tab.touch();
		}
	};
	return (
		<div className="flex min-h-0 min-w-0 flex-1 flex-col">
			<div className="flex items-center gap-2 p-3 text-sm">
				<ServerIcon className="size-4 shrink-0" /><span className="flex-1 truncate font-medium" title={tab.machineLabel}>{tab.machineLabel}</span>
				{!unavailable && history?.working ? <StatusMark standing="working" /> : null}
				{!unavailable && history?.before ? <Button variant="ghost" size="xs" onClick={() => { setHistory(undefined); setBefore(history.before); }}>Earlier</Button> : null}
				{before ? <Button variant="ghost" size="xs" onClick={() => { setHistory(undefined); setBefore(undefined); }}>Latest</Button> : null}
			</div>
			{unavailable || !history ? <p role="status" className="p-4 text-sm text-muted-foreground">{unavailable || error || "Loading…"}</p> : (
				<>
					{history.approvals ? <p role="status" className="px-4 text-sm text-warn">Pending approvals: {history.approvals}. Review on {target.peer}.</p> : null}
					<MachineTranscript history={history} agent={target.agent} />
					{history.shared ? <p role="status" className="p-3 text-sm text-muted-foreground">This conversation has guests. Send messages on {target.peer}.</p> : !before ? (
						<form className="mx-auto flex w-full max-w-3xl flex-col gap-2 p-3" onSubmit={(e) => { e.preventDefault(); void send(); }}>
							{target.failed ? <p role="alert" className="text-sm text-destructive">Delivery not confirmed. Check the conversation before sending again.</p> : null}
							<div className="flex items-end gap-2">
								<Textarea className="max-h-48" aria-label={`Message ${target.agent} on ${target.peer}`} placeholder={`Message ${target.agent} on ${target.peer}`} value={target.draft} maxLength={100000} disabled={target.sending} onChange={(e) => { target.draft = e.target.value; tab.touch(); }} onKeyDown={(e) => {
									if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); }
								}} />
								<Button type="submit" size="icon" aria-label={`Send to ${target.peer}`} disabled={target.sending || !target.draft.trim()}><ArrowUpIcon /></Button>
							</div>
						</form>
					) : null}
				</>
			)}
		</div>
	);
}
