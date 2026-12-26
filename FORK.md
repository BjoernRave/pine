# Pine Fork for macOS

`fork/mac` combines the changes below. Each feature branch starts at `pmndre/pine` commit `cbc0e435` (tag `v0.104.1`), not at the previous feature. To review or merge one change, compare that branch to `next` or cherry-pick its commit. Do not merge this combined branch upstream: it includes local packaging changes.

| Upstream issue | Branch | How to use it |
| --- | --- | --- |
| [#536](https://github.com/pmndre/pine/issues/536) | `issue/536-project-mcp` | Settings → MCP servers → Add → Limit to a project. Open the approved folder or a subfolder. |
| [#586](https://github.com/pmndre/pine/issues/586) | `issue/586-all-machines` | Machine menu → All machines → Show in sidebar. Both machines need a compatible build and an unrestricted owner pairing. Remote tabs are text-only; handle approvals on the host. |
| [#662](https://github.com/pmndre/pine/issues/662) | `issue/662-conversation-titles` | Settings → General → Appearance → Conversations. Off by default. The selected model receives up to 1,000 characters of the first typed message in new private conversations. |
| [#665](https://github.com/pmndre/pine/issues/665) | `issue/665-private-dns` | Navigate with the built-in browser. Check the hostname, port and private addresses before approving. Keep `allowPrivate` off. |
| [#666](https://github.com/pmndre/pine/issues/666) | `issue/666-audio-controls` | Use a sidebar speaker for the conversation or the audio menu for individual browser tabs and media. |
| [#677](https://github.com/pmndre/pine/issues/677) | `issue/677-file-deliverables` | Click a file link in a reply. STL and 3MF previews show geometry, not materials or external assemblies. |
| [#756](https://github.com/pmndre/pine/issues/756) | `feat/visible-progress-updates` | Standard and Extended keep progress messages visible. Compact keeps a single summary. |

## Run alongside official Pine

Open **Pine Fork.app**. Complete first-run setup and sign in to a model provider in the fork. The packaged Mac app uses `~/.pine-fork`, `~/Library/Application Support/Pine Fork`, and a separate loopback control port (17463) on first setup. It does not import accounts, pairings, agents or history. Do not select your production home when testing. The app does not register the `pine:` protocol, install the `pine` command or check for official app updates.

Use the packaged app, not `npm run desktop`: the development launcher does not use this isolation. Do not run a release workflow to build this fork.

## Rebuild on your Mac

With Node 24+ and the macOS 26+ SDK, check out `fork/mac` and install the locked dependencies in the root and `desktop/`. Package with `PINE_VERSION=0.104.1 npm --prefix desktop run pack -- --dir`, then run `node desktop/scripts/smoke.mjs`. The app is in `desktop/release/mac-arm64/Pine Fork.app` on Apple silicon. The default signature is ad hoc, for local use only. Rebuild on a different Mac rather than distributing the bundle.
