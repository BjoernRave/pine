import { BoxIcon, CopyIcon, DownloadIcon, FileIcon, FolderOpenIcon } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Pulse } from "@/components/pulse";
import { MAX_MODEL_BYTES, modelFile, type OutputFile } from "../../src/output-link.ts";
import { agentBasePath, api, bytesOf } from "./api.ts";
import { bridge } from "./bridge.ts";
import { downloadFromView, SHOW_IN } from "./FileActions.tsx";
import { store } from "./model.ts";
import { baseName, errText, size } from "./text.ts";
import { modelMesh } from "./model-mesh.ts";
import { ModelPreview } from "./ModelPreview.tsx";

interface OutputProps {
	agent: string;
	session: string;
	file: string;
	image?: (path: string) => ReactNode;
}

/** An answer supplies only the label and the path, never a URL, a shell command or an action.
 * Nothing is looked up until the reader asks. Keep the actual target visible even if mislabeled. */
export function OutputLink({ children, className, ...props }: OutputProps & { children: ReactNode; className: string }) {
	const [open, setOpen] = useState(false);
	const Icon = modelFile(props.file) ? BoxIcon : FileIcon;
	return (
		<>
			<button type="button" className={className} aria-expanded={open} onClick={() => setOpen(!open)}>
				<Icon className="mr-1 inline size-3.5" aria-hidden />{children}
			</button>
			{children !== props.file ? <span className="ml-1 font-mono text-xs wrap-anywhere text-muted-foreground">{props.file}</span> : null}
			{open ? <OutputDetails {...props} /> : null}
		</>
	);
}

function OutputDetails({ agent, session, file, image }: OutputProps) {
	const [info, setInfo] = useState<OutputFile>();
	const [error, setError] = useState("");
	const [attempt, setAttempt] = useState(0);
	const [mesh, setMesh] = useState<Float32Array>();
	const model = modelFile(file);
	useEffect(() => {
		let closed = false;
		const load = async () => {
			const { base64, ...found } = await api.output(agent, session, file, model);
			if (closed) return;
			setInfo(found);
			if (!model) return;
			if (found.size > MAX_MODEL_BYTES) throw new Error("Model preview limit: 8 MiB.");
			if (!base64) throw new Error("No geometry to preview.");
			const triangles = await modelMesh(file, bytesOf(base64));
			if (!closed) setMesh(triangles);
		};
		load().catch((err) => { if (!closed) setError(errText(err)); });
		return () => { closed = true; };
	}, [agent, session, file, model, attempt]);

	const act = async (how: "open" | "reveal" | "copy") => {
		try {
			const current = await api.output(agent, session, file);
			if (current.path !== info?.path) throw new Error("File location changed. Try again.");
			if (how === "copy") {
				await navigator.clipboard.writeText(current.path);
				store.flash("Copied the path.");
			} else if (how === "reveal") {
				if (store.local && !store.remote) await bridge.reveal(current.path);
			} else {
				const tab = store.answerTab(agent, session);
				if (!tab || !current.view) throw new Error("This file is not in the open folder.");
				if (store.active !== tab) store.activate(tab);
				store.setCodeFile(tab.key, current.view);
				tab.codeTick++;
				tab.touch();
				store.setCodeView("files");
				if (!store.shown("code")) store.open("code");
			}
		} catch (err) {
			setError(errText(err));
		}
	};
	return (
		<span className="my-2 flex min-w-0 flex-col gap-2">
			{info ? (
				<>
					<span className="text-xs wrap-anywhere text-muted-foreground">{info.path} · {size(info.size)}</span>
					<span className="flex flex-wrap gap-1">
						{info.view && !model ? <Button variant="outline" size="xs" onClick={() => void act("open")}>Open in Pine</Button> : null}
						{store.local && !store.remote ? <Button variant="outline" size="xs" onClick={() => void act("reveal")}><FolderOpenIcon data-icon="inline-start" />{SHOW_IN[store.platform] ?? "Reveal"}</Button> : null}
						<Button variant="outline" size="xs" onClick={() => void act("copy")}><CopyIcon data-icon="inline-start" />Copy path</Button>
						{typeof bridge.download === "function" ? <Button variant="outline" size="xs" onClick={() => void downloadFromView(`${agentBasePath(agent)}/view/download`, { session, output: file, expected: info.path }, baseName(file))}><DownloadIcon data-icon="inline-start" />Download…</Button> : null}
					</span>
					{image?.(info.path)}
					{mesh ? <ModelPreview mesh={mesh} file={file} /> : null}
				</>
			) : null}
			{error ? (
				<span role="status" className="flex flex-wrap items-center gap-2 text-xs wrap-anywhere text-muted-foreground">
					{error}
					<Button variant="outline" size="xs" onClick={() => { setError(""); setInfo(undefined); setMesh(undefined); setAttempt(attempt + 1); }}>Retry</Button>
				</span>
			) : !info || (model && !mesh) ? <Pulse label="Loading file" /> : null}
		</span>
	);
}
