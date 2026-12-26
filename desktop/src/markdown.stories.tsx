import type { Meta, StoryObj } from "@storybook/react-vite";
import { Markdown } from "./markdown.tsx";

const table = [
	"Compared:",
	"",
	"| | Local model | Hosted model |",
	"|---|---|---|",
	"| First token | ~7-15 min (long prompt) | ~1-3 s |",
	"| Complex reasoning | fine for everyday tasks, slower on long contexts | very good |",
].join("\n");

const wide = [
	"| Model | First token | Speed | Context | Cost | Note |",
	"|---|---|---|---|---|---|",
	"| Local model | ~7-15 min (long prompt) | 12 tok/s | 128k | free | slow on long contexts |",
	"| Hosted model | ~1-3 s | 80 tok/s | 1M | paid | very good reasoning |",
	"| https://example.com/a/very/long/path/with/no/space/at/all | `a-long-identifier-in-code` | y | z | w | v |",
].join("\n");

// Markdown in an answer. A table is shadcn's Table: at a phone's width it scrolls sideways, its cells break
// between words, and an address or code breaks anywhere.
const meta = {
	title: "Components/Markdown",
	component: Markdown,
	args: { text: table },
	parameters: { layout: "padded" },
	render: (args) => (
		<section className="text-base leading-snug">
			<Markdown {...args} />
		</section>
	),
} satisfies Meta<typeof Markdown>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Table: Story = {};

/** No daemon or external fetch. The second model demonstrates a missing file. */
export const LocalOutputs: Story = {
	args: {
		where: { agent: "main", session: "badges", outputs: true },
		text: [
			"- [Left badge](exports/Badge%20files/left.stl)",
			"- [Download right badge (.3mf)](exports/Badge%20files/right.3mf)",
			"- [Assembly notes](exports/notes.md)",
		].join("\n"),
	},
	beforeEach: () => {
		const call = window.pine.call;
		const vertices = ["0 0 0", "1 0 0", "0.5 1 0", "0.5 0.5 1"];
		const faces = [0, 1, 2, 0, 1, 3, 0, 2, 3, 1, 2, 3].map((i) => `vertex ${vertices[i]}`).join("\n");
		const stl = `solid badge\n${faces}\nendsolid badge`;
		window.pine.call = async (method, url, body) => {
			if (!url.startsWith("/agents/main/view/output?")) return call(method, url, body);
			const q = new URLSearchParams(url.split("?")[1]);
			const file = q.get("path") ?? "";
			if (file.endsWith(".3mf")) return { ok: false, status: 404, data: { error: "File missing or access denied." } };
			return { ok: true, status: 200, data: { path: `/project/${file}`, view: file, size: stl.length, ...(q.has("preview") ? { base64: btoa(stl) } : {}) } };
		};
		return () => void (window.pine.call = call);
	},
};

export const Disclosures: Story = {
	args: {
		text: [
			'<details><summary>Read the <strong>station report</strong> for <a href="https://example.org/archive">Wednesday</a> before filing a correction.</summary>',
			"The gate counter missed the 08:10 train.",
			"</details>",
			"<details>",
			"Extra counts from the east gate.",
			"</details>",
			"[![Platform plan](https://example.org/plan.png)](https://example.org/details)",
		].join("\n\n"),
	},
};

/** More columns than a phone has room for: the table scrolls sideways in a ScrollArea, the page does not, and the side with more beyond it fades. */
export const WideTable: Story = { args: { text: wide } };

/** Lists: the marker stands outside, so a wrapped line starts under the text; an item's two paragraphs stay two. */
export const Lists: Story = {
	args: {
		text: [
			"- An item long enough to wrap onto a second line in a narrow window, which starts under its text.",
			"",
			"  Its second paragraph.",
			"",
			"- Another item",
			"  - nested",
			"",
			"1. First step",
			"2. Second step",
		].join("\n"),
	},
};

/** Code blocks: the stock Code Block, titled with the file the opening line names, else the language, else "text". */
export const CodeBlocks: Story = {
	args: {
		text: ['```ts title="src/app.ts"', "// a comment", "export const answer = 42;", "```", "", "```bash", "echo hello", "```", "", "```", "no language", "```", "", "Inline `code` too."].join("\n"),
	},
};

/** Unified diffs in markdown share `DiffBlock` with the Changes panel. */
export const Diff: Story = {
	args: {
		text: [
			"```diff",
			"diff --git a/src/util.ts b/src/util.ts",
			"index f1718749..92e4f246 100644",
			"--- a/src/util.ts",
			"+++ b/src/util.ts",
			"@@ -4,3 +4,4 @@ import path from \"node:path\";",
			" ",
			"-export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));",
			"+export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, Math.max(0, ms)));",
			"+export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));",
			"```",
		].join("\n"),
	},
};

/** The rest of an answer's text: headings on the answer's scale, a quote, tasks as read-only boxes, keys, bold, a separator. */
export const Text: Story = {
	args: {
		text: ["# A heading", "", "## A smaller one", "", "> A quote, in the text's own color.", ">", "> > And one inside it.", "", "- [x] a task done", "- [ ] a task to do", "", "---", "", "**Bold**, *italic*, ~~struck~~, and <kbd>Cmd</kbd> <kbd>K</kbd>."].join("\n"),
	},
};

/** A footnote: its number in the text and the note below a separator, without addresses of places in the page. */
export const Footnotes: Story = { args: { text: "A claim[^1] and another[^2].\n\n[^1]: Its source.\n[^2]: Another source." } };

/** Mermaid diagrams (flowcharts, sequence diagrams, etc.) draw as themed inert SVGs with a source toggle and lightbox. */
export const Mermaid: Story = {
	args: {
		text: [
			"Architecture overview:",
			"",
			"```mermaid",
			"flowchart LR",
			'    Agent["Agent"] -->|writes| Folder["Folder"]',
			'    Folder <-->|API| Daemon["Daemon"]',
			'    Daemon <-->|events| UI["Renderer"]',
			"```",
		].join("\n"),
	},
};

/** Fenced markdown blocks default to highlighted source and toggle to a sanitized rendered preview. */
export const MarkdownFence: Story = {
	args: {
		text: [
			"Concrete GitHub changelog example:",
			"",
			'````markdown title="CHANGELOG.md"',
			"## v0.14.0 — 2026-12-09",
			"",
			"### Highlights",
			"",
			"- **Top bar agent picker & search popover** — [#269](https://github.com/pmndrs/pine/pull/269)",
			"- **Inline chat questionnaires** — [#268](https://github.com/pmndrs/pine/pull/268)",
			"",
			"```markdown",
			"# Nested fence stays plain source",
			"```",
			"````",
		].join("\n"),
	},
};
