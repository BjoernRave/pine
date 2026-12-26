import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { locateOutput } from "../src/output-file.ts";
import { outputPath } from "../src/output-link.ts";

// Stand in for lstat; no owner files or running daemon.
const project = path.resolve("project");
const workspace = path.resolve("workspace");
const roots = [project, workspace];
const stat = (name: string) => {
	const part = path.basename(name);
	if (part === "missing" || (part === "right.stl" && name.startsWith(project))) throw Object.assign(new Error(), { code: "ENOENT" });
	if (part === "denied" && name.startsWith(project)) throw Object.assign(new Error(), { code: "EACCES" });
	const isDirectory = () => ["Badge files", "nested"].includes(part);
	return { dev: 1, ino: 2, nlink: part === "hardlink" ? 2 : 1, size: 12, isDirectory, isFile: () => !isDirectory() && part !== "symlink" };
};

test("answer outputs resolve independently, folder first, workspace only for a missing file", () => {
	const files = ["./Badge%20files/nested/left.3mf", "Badge%20files/nested/right.stl", "Badge%20files/100%2520.png"];
	const resolve = (href: string) => locateOutput(roots, outputPath(href)!, stat)?.info;
	const expected = [
		{ path: path.join(project, "Badge files/nested/left.3mf"), view: "Badge files/nested/left.3mf", size: 12 },
		{ path: path.join(workspace, "Badge files/nested/right.stl"), size: 12 },
		{ path: path.join(project, "Badge files/100%20.png"), view: "Badge files/100%20.png", size: 12 },
	];
	assert.deepEqual(files.map(resolve), expected);
	assert.deepEqual(files.toReversed().map(resolve), expected.toReversed());
	assert.deepEqual(resolve("Badge files/nested/left.3mf"), expected[0]);
	if (path.sep === "/") {
		assert.deepEqual(resolve(encodeURI(expected[0].path)), expected[0]);
		assert.deepEqual(resolve(encodeURI(expected[1].path)), expected[1]);
		assert.equal(resolve(`${workspace}-sibling/right.stl`), undefined);
	}
});

test("file destinations cannot cross roots, follow links, disclose secrets or fall back on denied access", () => {
	for (const href of ["../escape", "%2e%2e%2fescape", "//host/share", "%5C%5Chost%5Cfile", "file:///x", "https://example.org", "javascript%3Aalert(1)", "data:text/html,hi", "C:/x", "nul.txt", "x%00.png", "a%0Ab", "x%E2%80%AEgnp.exe", "%ZZ", "x?url", "#target"]) {
		assert.equal(outputPath(href), undefined, href);
	}
	for (const file of ["../other/file", "/project-sibling/out.stl", "/etc/passwd", ".env", "Badge files/.git/config", "auth.json", "private.key", "missing", "denied", "symlink", "symlink/file", "hardlink", "nested", "a\\..\\b"]) {
		assert.equal(locateOutput(roots, file, stat), undefined, file);
	}
});
