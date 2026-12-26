import assert from "node:assert/strict";
import { test } from "node:test";
import { browserAudioTarget, hasLocalBrowser } from "../electron/browser-audio.ts";

test("only a ready window on the primary local service can inspect or control native audio", () => {
	const local = { service: {}, state: { status: "ready" } };
	assert.equal(hasLocalBrowser(local), true);
	assert.equal(hasLocalBrowser({ ...local, service: undefined }), false);
	assert.equal(hasLocalBrowser({ ...local, state: { status: "starting" } }), false);
	assert.equal(hasLocalBrowser({ ...local, host: "peer:other" }), false);
	assert.equal(hasLocalBrowser({ ...local, service: { host: "local:other" } }), false);
	assert.equal(hasLocalBrowser({ ...local, state: { status: "ready", host: "remote" } }), false);
});

test("browser mute resolves only a live tab in the exact room, never its replacement or a different conversation", () => {
	const tabs = [{ session: "pine-1" }, { session: "pine-2" }];
	const rooms = new Map([["a:main", { tabs }], ["b:main", { tabs: [{ session: "pine-3" }] }]]);
	assert.equal(browserAudioTarget(rooms, "a:main", "pine-3", true), undefined);
	assert.equal(browserAudioTarget(rooms, "a:main", "pine-1", "false"), undefined);
	tabs.shift();
	assert.equal(browserAudioTarget(rooms, "a:main", "pine-1", true), undefined);
	assert.equal(browserAudioTarget(rooms, "a:main", 0, true), undefined);
	assert.deepEqual(browserAudioTarget(rooms, "a:main", "pine-2", false), { tab: tabs[0], muted: false });
});
