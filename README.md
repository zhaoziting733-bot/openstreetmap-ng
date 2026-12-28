# Profile image form regression checks

Place this directory next to an OpenStreetMap-NG checkout named `avatar` containing the proposed changes for issue #31. Dependency versions in `package.json` match the local run on Node.js 22.23.5. With those dependencies present in this directory, run

```sh
node --test --test-reporter=spec image-upload.test.mjs
```

On a new machine, run `npm install` once in this directory if the dependencies are missing. The tests themselves run offline. The output from a local run is in `results.log`.

## What runs

esbuild loads the two profile forms and the application edit page directly from the checkout. The test exposes the private profile components by appending an export to the in-memory module. It renders the actual Preact forms, StandardForm, disposal effects, Bootstrap alert and upload helper inside jsdom. i18next reads the two English error strings from the checked-out locale. The tests use jsdom's native submit events, FormData snapshots, file inputs and input reset behavior.

## Test boundaries

- Generated protobuf identifiers, configuration macro output, page mounting, the RPC transport and error conversion are local fixtures. The configuration check compares the limit to the checked-out XML and trace limits and verifies the macro key. The RPC fixture records the request object before transport serialization. It can reject a request with the server's error text.
- Password handling, assertion helpers and unrelated page widgets, routes, navigation and map modules are stand-ins. No account, network service, secrets or database are needed.
- jsdom 26 lacks a DataTransfer constructor. The test seeds the input's FileList through jsdom's implementation wrapper. It uses FileReader for File.arrayBuffer and counts read attempts. File contents are synthetic byte arrays of the requested size. Server decoding, protobuf validation, storage, CSS layout and visual positioning are outside these tests.
