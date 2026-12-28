# Changeset diff interaction tests

[The patched checkout](after.log) passed 20 of 20 DOM checks. [The base revision](before.log) passed three existing sidebar checks. The other 17 stopped at the missing “Open changeset diff” button. The [interaction trace](trace.log) shows each selected version, focus geometry and request count. Switching sides reused the same response. Closing the diff restored the overview at the same URL.

## Returning to a changeset

[24 checks passed](after-navigation.log) on [f6273ad](https://github.com/zhaoziting733-bot/openstreetmap-ng/commit/f6273adc1f07385ac706bde3c6257e88bba70295). The [previous revision](before-navigation.log) passed 21 and failed three. To reproduce, open the diff for changeset 812, choose the way and select Before. Visit 813, then go back to 812. Previously the sidebar requested the first node and showed its After geometry. The fix restores the changeset overview and its zoom listener without an extra request. Changing a query parameter on the same changeset preserves the selection.

The [four navigation cases](return.test.mjs) include Back and Forward and a request that resolves after navigation. To run the comparison against the earlier PR revision, use `CHANGESET_REV=c567b91c3074ed164592bfc4831a25a1ddc6407b node --test --test-reporter=spec changeset.test.mjs return.test.mjs` with the setup below.

## Reproduce the checks

Use Node.js 22 and a checkout containing the proposed fix for [OpenStreetMap-NG #7](https://github.com/openstreetmap-ng/openstreetmap-ng/issues/7). The checks can live in a separate directory from the application. The recorded runs used Node.js 22.23.5, the versions in [package.json](package.json) and TypeScript bindings generated with Buf 1.76.0 and protoc-gen-es 2.11.0.

1. In the application checkout, run `proto-pipeline` from [the project’s Nix shell](https://github.com/openstreetmap-ng/openstreetmap-ng/blob/918b3ccff8a20cba4bf68d96e00d1ffe0710dd93/AGENTS.md#4-dev-environment-and-command-model). Check that `app/views/proto/element_pb.ts` contains `GetDiffResponse_Revision_Location`.
2. In this test directory, run the commands below. Replace the example application path with the checkout from step 1. The included `.npmrc` directs the scoped JSR aliases to the JSR registry.

```sh
export CHANGESET_ROOT=/path/to/openstreetmap-ng
npm install
node --test --test-reporter=spec changeset.test.mjs return.test.mjs
node --test --test-reporter=spec inspect.mjs
```

If bindings were generated in a separate tree, set `CHANGESET_PROTO_ROOT` to its root. The tree must contain the matching source files under `app/models/proto` and generated modules under `app/views/proto`. Without explicit paths the scripts check a sibling `osm` checkout and, if needed, the sibling build tree `types/active`.

## Compare against the base revision

Keep `CHANGESET_ROOT` set to the patched checkout. It must include the base commit in local Git history. In a separate checkout of [the base commit](https://github.com/openstreetmap-ng/openstreetmap-ng/tree/918b3ccff8a20cba4bf68d96e00d1ffe0710dd93), generate the original bindings with `proto-pipeline`. Point `CHANGESET_PROTO_ROOT` at that directory. The command reads original source files with `git show` and should exit with status 1.

```sh
CHANGESET_REV=918b3ccff8a20cba4bf68d96e00d1ffe0710dd93 \
CHANGESET_PROTO_ROOT=/path/to/base-build \
node --test --test-reporter=spec changeset.test.mjs
```

## Scope

esbuild bundles the checkout’s Preact route, sidebar, pagination, signal effects, focus layer, geometry conversion and polyline code in memory. jsdom dispatches clicks, selects revisions and changes routes. Synthetic RPC requests and responses round-trip through the generated protobuf binary codecs. The map fixture records source data and paint operations from the real focus layer and uses MapLibre’s LngLatBounds. It simulates projection, zoom events, layer registration and the canvas. Other stand-ins include time and user widgets, authentication, wiki metadata, selected build constants, translations outside the diff and the home route.

Tests cover IDs larger than Number.MAX_SAFE_INTEGER, repeated edits of a single element, equivalent IDs across types, deletion and restoration, reversed ways, duplicate relation members, changed roles and member pagination. They check escaped text, blank tags, stale responses, missing versions, retries and cleanup on several exit paths. One test isolates a 0.0000001° node move whose coordinates would become identical in single precision. It checks both the seven-decimal text and the two GeoJSON points. Tests run offline after setup and do not verify a graphical browser, CSS, WebGL pixels, a live RPC transport, the server or the database. Logs replace local file paths with relative paths.
