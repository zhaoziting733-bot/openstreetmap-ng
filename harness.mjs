// Read-only integration fixture for the Preact sidebar. See README.md for boundaries.
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { readFileSync, existsSync } from "node:fs"
import { join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { build } from "esbuild"
import { JSDOM, VirtualConsole } from "jsdom"

const root = resolve(
  process.env.TIMELINE_ROOT || fileURLToPath(new URL("../timeline/", import.meta.url)),
)
const revision = process.env.TIMELINE_REV
if (revision) assert.match(revision, /^[a-f0-9]{7,40}$/)
function source(path) {
  return revision
    ? execFileSync("git", ["-C", root, "show", revision + ":" + path], {
        encoding: "utf8",
        env: { ...process.env, GIT_NO_LAZY_FETCH: "1", GIT_ALLOW_PROTOCOL: "file" },
      })
    : readFileSync(join(root, path), "utf8")
}
const proto = resolve(process.env.TIMELINE_PROTO_ROOT || root)
const bindings = join(proto, "app/views/proto")
for (const p of ["element", "shared"]) {
  assert.ok(
    existsSync(join(bindings, p + "_pb.ts")),
    "Run proto-pipeline or set TIMELINE_PROTO_ROOT to a tree containing generated TypeScript bindings",
  )
  assert.equal(
    readFileSync(join(proto, "app/models/proto", p + ".proto"), "utf8"),
    source("app/models/proto/" + p + ".proto"),
    "Stale " + p + ".proto",
  )
}
const config = source("app/config.py")
const locale = source("config/locale/extra_en.yaml")
const element = Object.fromEntries(
  [...locale.match(/^element:\n(?:  [^\n]+\n)+/m)[0].matchAll(/^  (\w+): (.+)$/gm)].map(
    ([, key, text]) => [key, text.replace(/^['"]|['"]$/g, "")],
  ),
)
const constants = [
  ...config.matchAll(
    /^(STANDARD_PAGINATION_(?:MAX_FULL_PAGES|DISTANCE)|ELEMENT_HISTORY_PAGE_SIZE) = (\d+)$/gm,
  ),
]
  .map(([, name, value]) => "export const " + name + " = " + value)
  .join("\n")

const fixtures = {
  "@components/bootstrap-wrappers": "export const BTooltip = ({children}) => children",
  "@components/datetime-inputs": "export const Time = () => null",
  "@components/user-link": "export const UserLink = () => null",
  "@std/assert": "export const assert = (test, message) => {if (!test) throw new Error(message)}",
  "@map/main-map": "export const mainMap = {value:null}",
  "@index/index": "export const IndexRoute = {}",
  "@map/layers/focus-layer": "export const focusObjects = (map, data) => map.focus(data)",
  "@map/layers/layers": "export const addMapLayer = () => {}, removeMapLayer = () => {}",
  "@map/render-objects": "export const convertRenderElementsData = render => render",
  "@map/state": "export const encodeMapState = () => {}, parseLonLatZoom = () => {}",
  "@runtime/title": "export const setPageTitle = text => {document.title = text}",
  "@utils/config": 'export const API_URL = "", primaryLanguage = "en"\n' + constants,
  "@utils/coords":
    "export const isLatitude = () => false, isLongitude = isLatitude, isZoom = isLatitude",
  "@std/bytes/starts-with": "export const startsWith = () => false",
  "@utils/rpc": `
    import {create, fromBinary, toBinary} from "@bufbuild/protobuf"
    const roundTrip = (schema, value) => fromBinary(schema,toBinary(schema,create(schema,value)))
    export const rpcUnary = method => async (request, options) => {
      const response = await window.reply(method.localName, roundTrip(method.input, request), options.signal)
      return roundTrip(method.output, response)
    }
    export const connectErrorToMessage = error => error.message
  `,
  "@connectrpc/connect": "export const ConnectError = {from: error => error}, Code = {Canceled: 1}",
  "@std/cache/memoize": "export const memoize = fn => fn",
  "./tags.macro": "export const getWikiData = () => ({localeSets:[], wikiPages:{}})",
  "libphonenumber-js/min": "export const parsePhoneNumberFromString = () => null",
}

const output = await build({
  absWorkingDir: root,
  nodePaths: [fileURLToPath(new URL("./node_modules/", import.meta.url))],
  tsconfig: join(root, "tsconfig.json"),
  bundle: true,
  write: false,
  metafile: true,
  format: "iife",
  globalName: "ui",
  platform: "browser",
  jsx: "automatic",
  jsxImportSource: "preact",
  stdin: {
    resolveDir: root,
    loader: "tsx",
    contents: `
      import {render} from "preact"
      import {act} from "preact/test-utils"
      import {configureRouter} from "@index/router"
      import {IndexRouterOutlet} from "@index/router-outlet"
      import {mainMap} from "@map/main-map"
      import {init} from "i18next"
      import {ElementHistoryRoute} from "./app/views/index/element-history.tsx"

      export {act}
      export async function mount(map, element) {
        mainMap.value = map
        configureRouter([ElementHistoryRoute])
        await init({lng:"en", initAsync:false, resources:{en:{translation:{
          element, browse:{version:"Version", node:{history_title_html:"History of node {{name}}"}}
        }}}})
        await act(() => render(<IndexRouterOutlet sidebarRef={{current:document.body}} />, document.body))
      }
      export const unmount = () => act(() => render(null, document.body))
    `,
  },
  plugins: [
    {
      name: "local-fixtures",
      setup(ctx) {
        ctx.onResolve({ filter: /^@proto\// }, ({ path }) => ({
          path: join(bindings, path.slice(7) + ".ts"),
        }))
        ctx.onResolve({ filter: /.*/ }, ({ path }) =>
          Object.hasOwn(fixtures, path) ? { path, namespace: "fixture" } : undefined,
        )
        ctx.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({
          contents: fixtures[path],
          resolveDir: root,
        }))
        if (revision)
          ctx.onLoad({ filter: /\/app\/views\/.*\.tsx?$/ }, ({ path }) =>
            path.startsWith(bindings)
              ? undefined
              : {
                  loader: path.endsWith(".tsx") ? "tsx" : "ts",
                  contents: source(relative(root, path)),
                },
          )
      },
    },
  ],
})
for (const mod of [
  "index/element-history.tsx",
  "index/element.tsx",
  "index/router.ts",
  "index/router-outlet.tsx",
  "utils/query-contract.ts",
  "index/_action-sidebar.tsx",
  "components/standard-pagination.tsx",
  "components/tags.tsx",
  "utils/dispose-scope.ts",
  "utils/local-storage.ts",
  "utils/path-codecs.ts",
  "utils/url-state.ts",
  "utils/format.ts",
]) {
  assert.ok(output.metafile.inputs["app/views/" + mod], "Missing real module " + mod)
}
const bundle = output.outputFiles[0].text

function tags(v) {
  return {
    name: "Station " + v,
    railway: "station",
    ...(v % 2 ? { lit: "yes" } : { shelter: "yes" }),
  }
}

function fixture(request, total, readTags) {
  const pageSize = request.pageSize ?? 10
  const numPages = Math.ceil(total / pageSize)
  assert.ok([10, 25, 50].includes(pageSize))
  if (request.state.state) assert.equal(request.state.state.pageSize, pageSize)
  const page = request.state.requestedPage ?? 1
  assert.ok(page >= 1 && page <= numPages)
  const head = total - (page - 1) * pageSize
  const elements = Array.from({ length: Math.min(pageSize, head) }, (_, i) => {
    const v = head - i
    const current = readTags(v)
    return {
      ref: { ...request.element, version: BigInt(v) },
      nextVersion: v === total ? undefined : BigInt(v + 1),
      prevVersion: v === 1 ? undefined : BigInt(v - 1),
      visible: current !== null,
      context: { render: { nodes: [{ id: BigInt(v) }] } },
      changeset: { id: BigInt(1000 + v), createdAt: 123n, commentRich: "Example edit " + v },
      tags: current ?? {},
      tagsOld: request.tagsDiff && v > 1 ? (readTags(v - 1) ?? {}) : {},
    }
  })
  const first = elements[0].ref.version
  const last = elements.at(-1).ref.version
  const state = {
    pageFirstId: first,
    pageLastId: last,
    pageSize,
    currentPage: page,
    snapshotMaxId: BigInt(total),
    cursors: { case: "u64", value: { snapshot: BigInt(total), pageFirst: first, pageLast: last } },
    totalExtent: { case: "knownTotal", value: { numPages, numItems: total } },
  }
  return { elements, state }
}

export async function setup(
  t,
  { type = "node", id = 42n, total = 57, query = "", storage = {}, readTags = tags } = {},
) {
  const requests = [],
    errors = [],
    focuses = []
  const virtualConsole = new VirtualConsole()
  virtualConsole.on("jsdomError", (error) => errors.push(error.message))
  virtualConsole.on("error", (...args) => errors.push(args.join(" ")))
  const dom = new JSDOM("<!doctype html><body></body>", {
    url: "https://local.invalid/" + type + "/" + id + "/history" + query,
    runScripts: "outside-only",
    virtualConsole,
  })
  const w = dom.window
  Object.assign(w, { TextDecoder, TextEncoder })
  for (const [key, value] of Object.entries(storage)) w.localStorage.setItem(key, value)
  w.reply = async (method, request, signal) => {
    signal.throwIfAborted()
    assert.equal(method, "getHistory")
    requests.push(structuredClone(request))
    return fixture(request, total, readTags)
  }
  const app = w.eval(bundle + "\nui")
  const one = (selector) => w.document.querySelector(selector)
  const all = (selector) => [...w.document.querySelectorAll(selector)]
  const versions = () => all(".version-badge").map((a) => Number(a.pathname.split("/").at(-1)))
  const settle = async () => {
    for (let i = 0; i < 100; i++) {
      await new Promise((resolve) => setTimeout(resolve, 2))
      assert.deepEqual(errors, [])
      if (one(".sp-content-wrapper") && !one(".sp-spinner")) return
    }
    assert.fail("History did not render")
  }
  t.after(async () => {
    await app.unmount()
    w.close()
    assert.deepEqual(errors, [])
  })
  const act = async (fn) => {
    await app.act(fn)
    await settle()
  }
  await app.mount({ focus: (objects) => focuses.push(objects) }, element)
  await settle()
  const click = (node) => {
    assert.ok(node, "Missing interactive control")
    return act(() => node.click())
  }
  const control = (key) =>
    all("label")
      .find((label) => label.textContent.includes(element[key]))
      ?.querySelector("input, select")
  const checkbox = () => control("tags_diff_mode")
  const group = () => control("tag_history")
  const select = () => control("versions_per_page")
  const change = (value) =>
    act(() => {
      const input = select()
      assert.ok(input, "Missing versions per page control")
      input.value = String(value)
      input.dispatchEvent(new w.Event("change", { bubbles: true }))
    })
  return {
    requests,
    focuses,
    w,
    one,
    all,
    versions,
    act,
    click,
    checkbox,
    group,
    select,
    change,
    element,
  }
}
