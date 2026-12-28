# OpenStreetMap-NG #15 · Element history DOM checks

[Patched run](after.log) passed 11 of 11 tests. [Base revision 918b3cc](before.log) passed the two existing history and diff checks. Eight new checks stopped at controls missing from the base revision. The ninth exposed a rendering error for a tag named `constructor`. The [interaction trace](trace.log) pairs each selected option with its URL, serialized request fields and displayed version range.

## Reproduce

Use Node.js 22 with the dependencies in `package.json` installed in this folder. The recorded runs used Node.js 22.23.5 and existing packages. On a fresh machine, install the dependencies with `npm install` first. The included `.npmrc` selects the JSR registry for the scoped JSR aliases.

Set `TIMELINE_ROOT` to an OpenStreetMap-NG checkout with the proposed changes. In that checkout, use the project's Nix shell command `proto-pipeline` to generate the matching TypeScript bindings if needed. Run these commands in the folder containing this README.

```sh
export TIMELINE_ROOT=/path/to/openstreetmap-ng
node --test --test-reporter=spec history.test.mjs
node --test --test-reporter=spec inspect.mjs
```

The harness defaults to a sibling checkout named `timeline`. Set `TIMELINE_PROTO_ROOT` when bindings live in a separate build tree. That tree must contain the matching `app/models/proto/{element,shared}.proto` sources and the generated modules in `app/views/proto`, including their imports. The archived runs used separate builds from each revision with protoc-gen-es 2.11.0.

For the baseline, use a local checkout that also has the base commit and a separate tree with that revision’s bindings. The command reads the original source with `git show` and should return exit code 1.

```sh
TIMELINE_REV=918b3ccff8a20cba4bf68d96e00d1ffe0710dd93 \
TIMELINE_PROTO_ROOT=/path/to/base-build \
node --test --test-reporter=spec history.test.mjs
```

## What runs

esbuild bundles the checkout’s Preact sidebar, router, outlet, URL codecs, storage, tags and pagination in memory. jsdom dispatches select and checkbox changes, expands details, clicks page links and moves back and forward through history. The tests cover 10, 25 and 50 versions, cursor resets, direct links, invalid limits, unchanged pages, cross-page removal and restoration, multilingual tags, empty values and escaped text.

The local RPC fixture round-trips requests and synthetic responses through the generated protobuf schemas. It supplies predecessor tags on request, including at page boundaries. Map drawing, tooltips, time and user widgets, wiki metadata, parts of the build configuration and unrelated helpers use stand-ins. English history labels come from the checkout. These offline tests cover DOM behavior. They do not run a graphical browser, CSS layout, server validation, a database or the network transport. Logs replace local file paths with relative paths.
