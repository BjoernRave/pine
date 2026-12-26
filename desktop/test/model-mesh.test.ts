import assert from "node:assert/strict";
import { test } from "node:test";
import { zipBuffer } from "../../src/zip.ts";
import { modelMesh } from "../src/model-mesh.ts";

const triangle = `<model><resources><object id="1" type="model"><mesh><vertices>
	<vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/>
</vertices><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh></object></resources>
<build><item objectid="1" transform="1 0 0 0 1 0 0 0 1 4 5 6"/></build></model>`;
const pack = async (xml: string) => new Uint8Array(await zipBuffer([{ name: "3D/3dmodel.model", data: Buffer.from(xml) }]));

test("deflated 3MF and ASCII and binary STL describe the same centered triangle", async () => {
	const ascii = new TextEncoder().encode("solid part\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendsolid part");
	const binary = Buffer.alloc(134);
	binary.writeUInt32LE(1, 80);
	binary.writeFloatLE(1, 108);
	binary.writeFloatLE(1, 124);
	const mesh = await modelMesh("part.3mf", await pack(triangle));
	assert.equal(mesh.length, 9);
	const assembly = triangle.replace('<item objectid="1"', '<item objectid="2"').replace('</resources>', '<object id="2"><components><component objectid="1"/></components></object></resources>');
	assert.deepEqual(await modelMesh("part.3mf", await pack(assembly)), mesh);
	await assert.rejects(modelMesh("part.3mf", await pack(assembly.replace('<component objectid="1"', '<component objectid="2"'))));
	assert.deepEqual(await modelMesh("part.STL", ascii), mesh);
	assert.deepEqual(await modelMesh("part.stl", binary), mesh);
});

test("model previews refuse invalid geometry, external XML entities and forged expansion sizes", async () => {
	const invalid = Buffer.alloc(134);
	invalid.writeUInt32LE(1, 80);
	invalid.writeFloatLE(NaN, 96);
	await assert.rejects(modelMesh("part.stl", invalid));
	await assert.rejects(modelMesh("part.3mf", await pack(triangle.replace('v3="2"', 'v3="9"'))));
	await assert.rejects(modelMesh("part.3mf", await pack(triangle.replace('<item ', '<item p:path="/other.model" '))));
	const oversized = Buffer.alloc(84 + 50 * 50_001);
	oversized.writeUInt32LE(50_001, 80);
	await assert.rejects(modelMesh("part.stl", oversized), /too complex/);
	await assert.rejects(modelMesh("part.3mf", await pack(`<!DOCTYPE model [<!ENTITY x SYSTEM "file:///x">]>${triangle}`)));
	const archive = await pack(triangle);
	const index = new DataView(archive.buffer);
	const central = index.getUint32(archive.length - 6, true);
	for (const size of [1, 0xffffffff]) {
		index.setUint32(central + 24, size, true);
		await assert.rejects(modelMesh("part.3mf", archive));
	}
});
