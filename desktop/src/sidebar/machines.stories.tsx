import type { Meta, StoryObj } from "@storybook/react-vite";
import { SidebarProvider } from "@/components/ui/sidebar";
import { MachineTranscript } from "../MachineConversation.tsx";
import { MachineGroup } from "./machines.tsx";

function MachinesFixture() {
	return (
		<SidebarProvider className="min-h-0 w-72 flex-col">
			<MachineGroup label="This Mac" online view={{
				agents: [{ id: "main", conversations: [{ session: "main", title: "Release notes", working: true, approvals: 0, archived: false }] }],
				automations: [{ kind: "source", name: "inbox", scope: "main" }], approvals: 0,
			}} />
			<MachineGroup label="studio" peer={{ name: "studio", peerId: "fixture-studio" }} online view={{
				agents: [{ id: "main", conversations: [
					{ session: "main", title: "Release notes", working: true, approvals: 1, archived: false },
					{ session: "docs", title: "Getting started", working: false, approvals: 0, archived: false, lastReply: 28 },
				] }],
				automations: [{ kind: "schedule", name: "morning-check", scope: "main" }, { kind: "route", name: "build-status" }], approvals: 1,
			}} />
			<MachineGroup label="laptop" peer={{ name: "laptop", peerId: "fixture-laptop" }} online onShow={() => {}} />
			<MachineGroup label="lab" peer={{ name: "lab", peerId: "fixture-lab" }} online={false} />
			<MachineGroup label="shared" peer={{ name: "shared", peerId: "fixture-shared" }} online note="Owner access required" />
		</SidebarProvider>
	);
}

const meta = { title: "Sidebar/All machines", component: MachinesFixture, parameters: { layout: "centered" } } satisfies Meta<typeof MachinesFixture>;
export default meta;
type Story = StoryObj<typeof meta>;
export const MixedAccess: Story = {};
export const RemoteHistory: Story = {
	render: () => (
		<div className="flex h-80 w-80 flex-col">
			<MachineTranscript agent="main" history={{ working: true, shared: false, approvals: 0, turns: [
				{ id: 21, kind: "prompt", prompt: "Which changes need release notes?", status: "done", result: "The new sidebar and the pairing flow." },
				{ id: 23, kind: "prompt", prompt: "Draft the notes.", status: "running" },
			] }} />
		</div>
	),
};
