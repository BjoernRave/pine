/** Runs only inside a sandboxed preview, before its scripts. One output per frame. Never
 * send media, DOM nodes, labels, or a routing key to the parent, only two booleans. */
export function frameAudio(report: (state: { type: "audio"; active: boolean; muted: boolean }) => void) {
	let muted = false;
	let active = false;
	const media = new Set<HTMLMediaElement>();
	const silenced = new Set<HTMLMediaElement>();
	const outputs = new Map<AudioContext, { gain: GainNode; meter: AnalyserNode }>();
	let timer: number | undefined;
	let heardUntil = 0;

	function changed(force = false) {
		const next = media.size > 0 || performance.now() < heardUntil;
		if (next === active && !force) return;
		active = next;
		report({ type: "audio", active, muted });
	}

	// Keep native mute choices: only restore elements that we muted ourselves.
	function sync(element: HTMLMediaElement) {
		const playing = !element.paused && !element.ended && !element.error && element.volume > 0;
		if (playing && (!element.muted || silenced.has(element))) {
			media.add(element);
			if (muted && !element.muted) {
				silenced.add(element);
				element.muted = true;
			}
		} else media.delete(element);
		if ((!playing || !muted) && silenced.delete(element)) element.muted = false;
		changed();
	}
	// Follow the element itself once it starts. A removed video's final pause no longer
	// reaches the document, and new Audio() need not be attached in the first place.
	const watch = (e: Event) => { if (e.target instanceof HTMLMediaElement) sync(e.target); };
	function observe(element: HTMLMediaElement) {
		for (const event of ["playing", "pause", "volumechange", "ended", "error", "emptied"]) element.addEventListener(event, watch);
	}
	document.addEventListener("playing", (e) => {
		if (e.target instanceof HTMLMediaElement) {
			observe(e.target);
			sync(e.target);
		}
	}, true);
	const play = HTMLMediaElement.prototype.play;
	HTMLMediaElement.prototype.play = function () {
		observe(this);
		return play.call(this);
	};

	// A running Web Audio context may be silent. Tap the signal before a unity gain at the
	// destination, so muting doesn't suspend the context, desynchronise an animation or hide
	// the signal. Leave offline rendering, intermediate nodes and AudioParam overloads alone.
	const samples = new Float32Array(8192);
	function sample() {
		timer = undefined;
		let running = false;
		for (const [context, { meter }] of outputs) {
			if (context.state === "closed") outputs.delete(context);
			if (context.state !== "running") continue;
			running = true;
			meter.getFloatTimeDomainData(samples);
			if (samples.some((v) => Math.abs(v) > 0.0001)) heardUntil = performance.now() + 450;
		}
		changed();
		if (running || performance.now() < heardUntil) timer = window.setTimeout(sample, 125);
	}
	const wake = () => { if (timer === undefined) sample(); };
	const connect = AudioNode.prototype.connect;
	function output(context: AudioContext) {
		let out = outputs.get(context);
		if (!out) {
			const gain = context.createGain();
			gain.gain.value = muted ? 0 : 1;
			const meter = context.createAnalyser();
			meter.fftSize = samples.length;
			meter.connect(gain);
			Reflect.apply(connect, gain, [context.destination]);
			outputs.set(context, out = { gain, meter });
			context.addEventListener("statechange", wake);
			wake();
		}
		return out.meter;
	}
	for (const method of ["connect", "disconnect"] as const) {
		const original = AudioNode.prototype[method];
		const wrapped = new Proxy(original, {
			apply(target, node: AudioNode, args: unknown[]) {
				const dest = args[0];
				if (!(dest instanceof AudioDestinationNode) || !(node.context instanceof AudioContext) || node.context.destination !== dest) return Reflect.apply(target, node, args);
				args[0] = output(node.context);
				Reflect.apply(target, node, args);
				return method === "connect" ? dest : undefined;
			},
		});
		Object.defineProperty(AudioNode.prototype, method, { value: wrapped });
	}

	return (value: boolean) => {
		muted = value;
		for (const element of media) sync(element);
		for (const { gain } of outputs.values()) gain.gain.value = muted ? 0 : 1;
		changed(true);
	};
}
