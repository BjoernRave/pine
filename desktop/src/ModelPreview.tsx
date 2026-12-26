import { useEffect, useRef } from "react";

/** A small orthographic thumbnail. Sort back to front and shade faces with a fixed light.
 * Nothing animates while idle. No WebGL context, plug-ins or third-party viewer. */
function draw(canvas: HTMLCanvasElement, mesh: Float32Array, yaw: number, pitch: number) {
	const ctx = canvas.getContext("2d");
	if (!ctx) return;
	const points = new Float32Array(mesh.length);
	const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
	for (let i = 0; i < mesh.length; i += 3) {
		const x = mesh[i], y = mesh[i + 1], z = mesh[i + 2];
		const depth = sy * x + cy * y;
		points[i] = cy * x - sy * y;
		points[i + 1] = -cp * z - sp * depth;
		points[i + 2] = sp * z - cp * depth;
	}
	const order = Array.from({ length: mesh.length / 9 }, (_, i) => i * 9);
	const depth = (i: number) => points[i + 2] + points[i + 5] + points[i + 8];
	order.sort((a, b) => depth(a) - depth(b));
	ctx.reset();
	ctx.translate(canvas.width / 2, canvas.height / 2);
	ctx.scale(canvas.height * 0.47, canvas.height * 0.47);
	const { color, backgroundColor } = getComputedStyle(canvas);
	const shades = Array.from({ length: 66 }, (_, i) => `color-mix(in srgb, ${color} ${30 + i}%, ${backgroundColor})`);
	let area = 0;
	for (const i of order) {
		const x = points[i], y = points[i + 1], z = points[i + 2];
		const ax = points[i + 3] - x, ay = points[i + 4] - y, az = points[i + 5] - z;
		const bx = points[i + 6] - x, by = points[i + 7] - y, bz = points[i + 8] - z;
		const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
		if (!nz) continue;
		// Bound overdraw even for a deliberately overlapping stack of enormous faces.
		area += Math.abs(nz);
		if (area > 256) break;
		const light = Math.abs(-0.3 * nx - 0.6 * ny + 0.74 * nz) / Math.hypot(nx, ny, nz);
		ctx.fillStyle = shades[Math.round(light * 65)];
		ctx.beginPath();
		ctx.moveTo(x, y);
		ctx.lineTo(x + ax, y + ay);
		ctx.lineTo(x + bx, y + by);
		ctx.fill();
	}
}

export function ModelPreview({ mesh, file }: { mesh: Float32Array; file: string }) {
	const ref = useRef<HTMLCanvasElement>(null);
	const drag = useRef<{ x: number; y: number } | null>(null);
	const angle = useRef({ yaw: -0.5, pitch: 0.55 });
	const frame = useRef(0);
	const rotate = (dx: number, dy: number) => {
		angle.current.yaw += dx;
		angle.current.pitch += dy;
		cancelAnimationFrame(frame.current);
		frame.current = requestAnimationFrame(() => {
			if (ref.current) draw(ref.current, mesh, angle.current.yaw, angle.current.pitch);
		});
	};
	useEffect(() => {
		if (ref.current) draw(ref.current, mesh, angle.current.yaw, angle.current.pitch);
		return () => cancelAnimationFrame(frame.current);
	}, [mesh]);
	return (
		<span className="block max-w-md">
			<canvas
				ref={ref} width={720} height={480} tabIndex={0}
				aria-label={`${file} preview. Drag or use arrow keys to rotate.`}
				className="w-full cursor-grab touch-none rounded-md border bg-muted text-foreground outline-none focus-visible:ring-1 focus-visible:ring-ring active:cursor-grabbing"
				onPointerDown={(e) => {
					e.currentTarget.setPointerCapture(e.pointerId);
					drag.current = { x: e.clientX, y: e.clientY };
				}}
				onLostPointerCapture={() => { drag.current = null; }}
				onPointerMove={(e) => {
					if (!drag.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
					rotate((e.clientX - drag.current.x) / 80, (e.clientY - drag.current.y) / 80);
					drag.current = { x: e.clientX, y: e.clientY };
				}}
				onKeyDown={(e) => {
					if (!e.key.startsWith("Arrow")) return;
					e.preventDefault();
					e.stopPropagation();
					rotate(e.key === "ArrowLeft" ? -0.2 : e.key === "ArrowRight" ? 0.2 : 0, e.key === "ArrowUp" ? -0.2 : e.key === "ArrowDown" ? 0.2 : 0);
				}}
			/>
			<span className="block text-xs text-muted-foreground">Geometry preview · Drag or use arrow keys to rotate</span>
		</span>
	);
}
