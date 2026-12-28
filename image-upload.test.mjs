// Standalone regression checks for OpenStreetMap-NG #31. See README.md for fixtures.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { fileURLToPath } from "node:url"
import { build } from "esbuild"
import { JSDOM, VirtualConsole } from "jsdom"
import jsdomIDL from "jsdom/lib/jsdom/living/generated/utils.js"
const { implForWrapper } = jsdomIDL

const root = fileURLToPath(new URL("../avatar/", import.meta.url))
const config = readFileSync(root + "app/config.py", "utf8")
const trace = readFileSync(root + "app/models/proto/trace.proto", "utf8")
const macro = readFileSync(root + "app/views/utils/config.macro.ts", "utf8")
const xmlLimit = Number(config.match(/XML_PARSE_MAX_SIZE = _ByteSize\('(\d+) MiB'\)/)[1]) * 1024 * 1024
const traceLimit = Number(trace.match(/message UploadRequest \{\s+bytes file = 1[^}]+max_len: (\d+)/)[1])
const limit = Math.max(xmlLimit, traceLimit)
const locale = readFileSync(root + "config/locale/extra_en.yaml", "utf8")
const validation = Object.fromEntries(["invalid_image", "image_too_large"].map(key => {
  const match = locale.match(new RegExp("^  " + key + ": (.+)$", "m"))
  assert.ok(match, "Missing English translation for validation." + key)
  return [key, match[1].replace(/^["']|["']$/g, "")]
}))

// Stub dependencies that require a running application, generated protobufs or
// unrelated profile widgets. The image forms and StandardForm are never copied.
const fixtures = {
  "@utils/config": "export const REQUEST_PAYLOAD_MAX_SIZE = " + limit +
    ", OAUTH_APP_NAME_MAX_LENGTH = 255, USER_RECENT_ACTIVITY_ENTRIES = 5, config = {}",
  "@utils/proto-page": 'export function mountProtoPage(schema, render) { if (schema === "application") window.EditApplication = render }',
  "@utils/password-transmission": "export const createPasswordTransformState = () => ({collect: async () => ({}), tryUpdateSchema: () => false})",
  "@utils/rpc": "export const rpcUnary = method => request => window.invoke(method, request), connectErrorToMessage = error => error.message, connectErrorToStandardFeedback = () => null, fromBinaryValid = () => null",
  "@connectrpc/connect": "export const ConnectError = {from: value => value}",
  "@proto/profile_pb": 'export const PageSchema = "profile"',
  "@proto/settings_pb": 'export const Service = {method: {updateAvatar: "user.avatar", updateBackground: "user.background"}}, UpdateAvatarRequest_Preset = {default: 0, gravatar: 1}',
  "@proto/settings_applications_pb": 'export const EditPageSchema = "application", Service = {method: {updateAvatar: "app.avatar"}}',
  "@proto/shared_pb": "export const StandardFeedbackDetail_Severity = {}, Scope = {}",
  "@map/layers/layers": "export const addMapLayer = () => {}, removeMapLayer = () => {}",
  "@std/assert": "export const assertExists = value => { if (value == null) throw new Error('missing DOM element') }, assertFalse = value => { if (value) throw new Error('expected false') }, unreachable = () => { throw new Error('unreachable') }",
  "@std/media-types/parse-media-type": "export const parseMediaType = () => null",
  "@std/text/unstable-to-sentence-case": "export const toSentenceCase = value => value",
  "@utils/dom-helpers": "export const throwAbortError = () => { throw new Error('unexpected unrelated form') }",
  "@utils/i18n": "export const tRich = () => null",
  "@components/bootstrap-wrappers": "export const BTooltip = () => null",
  "@components/datetime-inputs": "export const Time = () => null",
  "@components/follow-toggle-form": "export const FollowToggleForm = () => null",
  "@components/report": "export const ReportButton = () => null",
  "@components/copy-group": "export const CopyButton = () => null",
  "@components/scope": "export const SCOPES_NO_WEB_USER = [], SCOPE_LABEL = {}, formDataScopes = () => []",
  "../../traces/summary": "export const SummaryRow = () => null",
  "./_about-section": "export const AboutSection = () => null",
  "./_activity": "export const Activity = () => null",
  "./_description-modal": "export const DescriptionModal = () => null",
  "./_socials-modal": "export const SocialsModal = () => null",
  "../nav": "export const Nav = () => null",
  "./_nav": "export const ApplicationsNav = () => null",
}

const output = await build({
  absWorkingDir: root,
  nodePaths: [fileURLToPath(new URL("./node_modules/", import.meta.url))],
  tsconfig: root + "tsconfig.json",
  bundle: true, write: false, format: "iife", globalName: "subject", platform: "browser",
  jsx: "automatic", jsxImportSource: "preact", metafile: true,
  stdin: {
    resolveDir: root, loader: "tsx",
    contents: [
      'import { render } from "preact"',
      'import { act } from "preact/test-utils"',
      'import { signal } from "@preact/signals"',
      'import { init } from "i18next"',
      'import { AvatarForm, BackgroundForm } from "./app/views/user/profile/profile.tsx"',
      'import "./app/views/settings/applications/edit.tsx"',
      'export async function mount(kind, validation) {',
      '  await init({lng: "en", initAsync: false, resources: {en: {translation: {validation, action: {remove_image: "Remove image"}, profiles: {edit: {gravatar: {gravatar: "Gravatar"}}}}}}})',
      '  const App = window.EditApplication',
      '  const url = signal("/old.webp")',
      '  const form = kind === "app.avatar" ? <App id={123n} name="Test" avatarUrl={url.value} redirectUris={[]} scopes={[]} />',
      '    : kind === "user.avatar" ? <AvatarForm isSelf avatarUrl={url} />',
      '    : <BackgroundForm isSelf backgroundUrl={url} />',
      '  await act(() => render(form, document.body))',
      '}',
      'export const unmount = () => act(() => render(null, document.body))',
    ].join("\n"),
  },
  plugins: [{
    name: "local-fixtures",
    setup(ctx) {
      ctx.onResolve({filter: /.*/}, ({path}) =>
        Object.hasOwn(fixtures, path) ? {path, namespace: "fixture"} : undefined)
      ctx.onLoad({filter: /.*/, namespace: "fixture"}, ({path}) => ({contents: fixtures[path]}))
      ctx.onLoad({filter: /\/user\/profile\/profile\.tsx$/}, ({path}) => ({
        contents: readFileSync(path, "utf8") + "\nexport {AvatarForm, BackgroundForm}\n",
        loader: "tsx",
      }))
    },
  }],
})
for (const path of ["user/profile/profile.tsx", "settings/applications/edit.tsx", "components/standard-form.tsx", "utils/dispose-scope.ts", "utils/image-upload.ts"]) {
  assert.ok(output.metafile.inputs["app/views/" + path], "Real module missing: " + path)
}
const bundle = output.outputFiles[0].text

test("the browser fixture matches the configured payload size and macro export", () => {
  assert.equal(limit, 52428800)
  assert.match(config, /REQUEST_PAYLOAD_MAX_SIZE = max\(TRACE_FILE_UPLOAD_MAX_SIZE, XML_PARSE_MAX_SIZE\)/)
  assert.match(config, /REQUEST_BODY_MAX_SIZE = REQUEST_PAYLOAD_MAX_SIZE \+ _ByteSize\('8 KiB'\)/)
  assert.match(macro, /"REQUEST_PAYLOAD_MAX_SIZE"/)
})

async function setup(t, kind) {
  const unexpected = []
  const console = new VirtualConsole()
  console.on("jsdomError", error => unexpected.push(error.message))
  console.on("error", (line, error) => {
    if (line !== "StandardForm: buildRequest failed" || !Object.values(validation).includes(error?.message)) {
      unexpected.push(String(line))
    }
  })
  const dom = new JSDOM("<!doctype html><body></body>", {
    url: "https://local.invalid/", runScripts: "outside-only", virtualConsole: console,
  })
  const w = dom.window
  const requests = []
  let failures = 0
  w.invoke = async (method, request) => {
    requests.push({method, request})
    if (failures) {
      failures--
      throw new w.Error(validation.image_too_large)
    }
    return {avatarUrl: "/saved.webp", backgroundUrl: "/saved.webp"}
  }
  const subject = w.eval(bundle + "\nsubject")
  await subject.mount(kind, validation)
  t.after(async () => {
    await subject.unmount()
    w.close()
    assert.deepEqual(unexpected, [])
  })
  const form = w.document.querySelector("form." + (kind === "user.background" ? "background" : "avatar") + "-form")
  const input = form.querySelector('input[type="file"]')
  const image = form.querySelector("img")
  const messages = () => [...form.querySelectorAll('.form-feedback.alert.alert-danger[role="alert"]')].map(a => a.textContent)
  const counts = {reads: 0, submits: 0}
  form.addEventListener("submit", () => { counts.submits++ })
  const settled = async () => {
    for (let i = 0; i < 250; i++) {
      await new Promise(resolve => setTimeout(resolve, 2))
      if (!form.querySelector("fieldset").disabled && !form.classList.contains("pending")) return
    }
    assert.fail("StandardForm is still pending")
  }
  const fixture = (size, failOnce = false) => {
    const data = new Uint8Array(size)
    if (size) { data[0] = 137; data[size - 1] = 99 }
    const file = new w.File([data], "photo.png", {type:"image/png"})
    // jsdom 26 supplies FileReader, but File.arrayBuffer() is not implemented.
    file.arrayBuffer = () => {
      counts.reads++
      if (failOnce) {
        failOnce = false
        return Promise.reject(new w.Error("read failed"))
      }
      return new Promise((resolve, reject) => {
        const reader = new w.FileReader()
        reader.onload = () => resolve(reader.result)
        reader.onerror = () => reject(reader.error)
        reader.readAsArrayBuffer(file)
      })
    }
    return file
  }
  const select = async file => {
    assert.equal(input.files.length, 0, "input must be cleared to allow retry")
    // No DataTransfer constructor in jsdom 26. Seed the native FileList and let
    // jsdom perform normal submit, FormData snapshot and input.value reset.
    if (file) implForWrapper(input.files).push(implForWrapper(file))
    input.dispatchEvent(new w.Event("change", {bubbles:true}))
    assert.equal(input.files.length, 0, "selection was not reset synchronously")
    await settled()
  }
  const click = async text => {
    const button = [...form.querySelectorAll("button")].find(b => b.textContent.trim() === text)
    assert.ok(button, text)
    button.click()
    await settled()
  }
  const assertUpload = (size, index = 0) => {
    const {method, request} = requests[index]
    assert.equal(method, kind)
    if (kind === "app.avatar") assert.equal(request.id, 123n)
    if (kind === "user.avatar") assert.equal(request.avatar.case, "avatarFile")
    const data = request.avatar?.value ?? request.avatarFile ?? request.backgroundFile
    assert.equal(data.length, size)
    if (size) { assert.equal(data[0],137); assert.equal(data[size - 1],99) }
  }
  const assertImage = expected => assert.equal(image.getAttribute("src"), expected)
  return {form, input, messages, requests, counts, select, fixture, click, assertUpload, assertImage,
    rejectNext: () => { failures++ }}
}

for (const kind of ["user.avatar","user.background","app.avatar"]) {
  test(kind + ": cancelling does not submit, a named empty image never removes or changes the preset", async t => {
    const ui = await setup(t, kind)
    await ui.select(null)
    assert.equal(ui.counts.submits, 0)
    assert.deepEqual(ui.messages(), [])
    await ui.select(ui.fixture(0))
    assert.equal(ui.counts.submits, 1)
    assert.deepEqual(ui.messages(), [validation.invalid_image])
    assert.equal(ui.counts.reads, 0)
    assert.equal(ui.requests.length, 0)
    ui.assertImage("/old.webp")
  })

  test(kind + ": 50 MiB + 1 is rejected before reading, a 321 KiB replacement clears feedback", async t => {
    const ui = await setup(t, kind)
    await ui.select(ui.fixture(limit + 1))
    assert.deepEqual(ui.messages(), [validation.image_too_large])
    assert.equal(ui.requests.length, 0)
    assert.equal(ui.counts.reads, 0)
    ui.assertImage("/old.webp")
    const size = 321 * 1024
    await ui.select(ui.fixture(size))
    assert.deepEqual(ui.messages(), [])
    assert.equal(ui.counts.reads, 1)
    assert.equal(ui.requests.length, 1)
    ui.assertUpload(size)
    ui.assertImage("/saved.webp")
  })

  test(kind + ": failed read keeps previous image and permits the exact same File to be retried", async t => {
    const ui = await setup(t, kind)
    const file = ui.fixture(150, true)
    await ui.select(file)
    assert.deepEqual(ui.messages(), [validation.invalid_image])
    assert.equal(ui.requests.length, 0)
    ui.assertImage("/old.webp")
    await ui.select(file)
    assert.equal(ui.counts.reads, 2)
    assert.equal(ui.requests.length, 1)
    assert.deepEqual(ui.messages(), [])
    ui.assertUpload(150)
    ui.assertImage("/saved.webp")
  })

  test(kind + ": a rejected RPC keeps the old image and retry succeeds", async t => {
    const ui = await setup(t, kind)
    const file = ui.fixture(2048)
    ui.rejectNext()
    await ui.select(file)
    assert.deepEqual(ui.messages(), [validation.image_too_large])
    ui.assertImage("/old.webp")
    await ui.select(file)
    assert.equal(ui.requests.length, 2)
    assert.deepEqual(ui.messages(), [])
    ui.assertUpload(2048, 1)
    ui.assertImage("/saved.webp")
  })

  test(kind + ": only explicit remove sends the default preset or an empty byte array", async t => {
    const ui = await setup(t, kind)
    await ui.select(ui.fixture(0))
    await ui.click("Remove image")
    assert.equal(ui.requests.length, 1)
    assert.equal(ui.counts.reads, 0)
    assert.deepEqual(ui.messages(), [])
    if (kind === "user.avatar") {
      assert.equal(ui.requests[0].method, kind)
      assert.equal(ui.requests[0].request.avatar.case, "preset")
      assert.equal(ui.requests[0].request.avatar.value, 0)
    } else ui.assertUpload(0)
  })
}

test("user.avatar: Gravatar can be selected and reset explicitly after an invalid file", async t => {
  const ui = await setup(t, "user.avatar")
  await ui.click("Gravatar")
  assert.equal(ui.requests[0].request.avatar.case, "preset")
  assert.equal(ui.requests[0].request.avatar.value, 1)
  await ui.select(ui.fixture(0))
  assert.equal(ui.requests.length, 1)
  assert.deepEqual(ui.messages(), [validation.invalid_image])
  await ui.click("Remove image")
  assert.equal(ui.requests[1].request.avatar.value, 0)
})

test("user.avatar: exactly 50 MiB is accepted and bytes arrive intact", async t => {
  const ui = await setup(t, "user.avatar")
  await ui.select(ui.fixture(limit))
  assert.equal(ui.counts.reads, 1)
  assert.equal(ui.requests.length, 1)
  ui.assertUpload(limit)
  assert.deepEqual(ui.messages(), [])
  ui.assertImage("/saved.webp")
})
