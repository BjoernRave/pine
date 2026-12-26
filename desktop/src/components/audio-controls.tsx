import { Volume2Icon, VolumeXIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { HoverTooltip } from "@/components/hover-tooltip";
import { TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { store, useModel } from "../model.ts";
import { useContext } from "react";
import { audioEnvironment, AudioRoom, audioTabKey, type Source, useAudioRooms, useSources } from "../playback.ts";

/** A conversation toggle affects just its listed sources. Unmuting one cannot unmute its neighbours. */
export function Speaker({ sources, name, className }: { sources: Source[]; name: string; className?: string }) {
	if (!sources.length) return null;
	const muted = sources.every((s) => s.muted);
	const label = `${muted ? "Unmute" : "Mute"} ${name}`;
	return (
		<HoverTooltip>
			<TooltipTrigger render={
				<Button variant="ghost" size="icon-xs" aria-label={label} data-action="mute" className={className}
					onPointerDown={(e) => e.stopPropagation()}
					onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") e.stopPropagation(); }}
					onDoubleClick={(e) => e.stopPropagation()}
					onClick={(e) => {
						e.stopPropagation();
						for (const source of sources) if (source.muted === muted) source.mute(!muted);
					}}
				/>
			}>{muted ? <VolumeXIcon /> : <Volume2Icon />}</TooltipTrigger>
			<TooltipContent>{label}</TooltipContent>
		</HoverTooltip>
	);
}

/** Stay in the conversation even if the player itself is in a hidden panel or far up the thread. */
export function ConversationAudio() {
	const sources = useSources(useContext(AudioRoom));
	if (!sources.length) return null;
	return (
		<div role="group" aria-label="Conversation audio" className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-line-soft px-2 py-1">
			{sources.length > 1 ? <Speaker sources={sources} name="all sources" /> : null}
			{sources.map((s) => (
				<Button key={s.id} size="xs" variant="ghost" title={s.label} className="max-w-56 shrink-0" aria-label={`${s.muted ? "Unmute" : "Mute"} ${s.label}`} onClick={() => s.mute(!s.muted)}>
					{s.muted ? <VolumeXIcon data-icon="inline-start" /> : <Volume2Icon data-icon="inline-start" />}
					<span className="truncate">{s.label}</span>
				</Button>
			))}
		</div>
	);
}

function roomName(key: string) {
	if (key === "view") return "View panel";
	if (key === ":files") return "Files";
	const tab = store.tabs.find((t) => audioTabKey(t) === key);
	if (tab?.kind === "live-share") return store.remoteShareOf(tab.liveShareId ?? tab.session)?.title ?? key;
	if (tab?.kind === "task") return `${tab.agent} · Task ${tab.task}`;
	if (key.startsWith(":")) return key.slice(1);
	const at = key.indexOf(":");
	if (at < 0) return key;
	const agent = tab?.agent ?? key.slice(0, at);
	const session = tab?.session ?? key.slice(at + 1);
	return `${agent} · ${store.titleOf(agent, session) || session}`;
}

/** Also reachable when the sidebar is collapsed, a panel is closed or a conversation is filtered out. */
export function AudioMenu() {
	const env = audioEnvironment(useModel(store).service);
	const groups = [...useAudioRooms()].filter(([room]) => room.startsWith(env));
	if (!groups.length) return null;
	const muted = groups.every(([, list]) => list.every((s) => s.muted));
	return (
		<Popover>
			<PopoverTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Audio sources" title="Audio sources" className="shrink-0 [-webkit-app-region:no-drag]" />}>
				{muted ? <VolumeXIcon /> : <Volume2Icon />}
			</PopoverTrigger>
			<PopoverContent align="end" className="max-h-(--available-height) w-80 max-w-[calc(100vw-1rem)] overflow-y-auto">
				<PopoverTitle>Audio sources</PopoverTitle>
				{groups.map(([room, sources]) => {
					const name = roomName(room.slice(env.length));
					return (
						<div key={room} className="flex flex-col gap-1">
							<div className="flex items-center gap-2">
								<span className="min-w-0 flex-1 truncate font-medium" title={name}>{name}</span>
								<Speaker sources={sources} name={name} />
							</div>
							{sources.map((source) => (
								<div key={source.id} className="flex items-center gap-2 pl-3">
									<span className="min-w-0 flex-1 truncate text-xs text-muted-foreground" title={source.label}>{source.label}</span>
									<Speaker sources={[source]} name={source.label} />
								</div>
							))}
						</div>
					);
				})}
			</PopoverContent>
		</Popover>
	);
}
