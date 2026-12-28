// Read-only integration fixture for the Preact sidebar. See README.md for boundaries.
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { readFileSync, existsSync } from "node:fs"
import { join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import maplibre from "maplibre-gl"
import { build } from "esbuild"
import { JSDOM, VirtualConsole } from "jsdom"

const root = resolve(
  process.env.CHANGESET_ROOT || fileURLToPath(new URL("../osm/", import.meta.url)),
)
const revision = process.env.CHANGESET_REV
if (revision) assert.match(revision, /^[a-f0-9]{7,40}$/)
function source(path) {
  return revision
    ? execFileSync("git", ["-C", root, "show", revision + ":" + path], {
        encoding: "utf8",
        env: { ...process.env, GIT_NO_LAZY_FETCH: "1", GIT_ALLOW_PROTOCOL: "file" },
      })
    : readFileSync(join(root, path), "utf8")
}
const proto = resolve(
  process.env.CHANGESET_PROTO_ROOT ||
    (existsSync(join(root, "app/views/proto/element_pb.ts"))
      ? root
      : fileURLToPath(new URL("../types/active", import.meta.url))),
)
const bindings = join(proto, "app/views/proto")
for (const p of ["changeset", "element", "shared", "note", "user_subscription"]) {
  assert.ok(
    existsSync(join(bindings, p + "_pb.ts")),
    "Run proto-pipeline or set CHANGESET_PROTO_ROOT to a tree containing generated TypeScript bindings",
  )
  assert.equal(
    readFileSync(join(proto, "app/models/proto", p + ".proto"), "utf8"),
    source("app/models/proto/" + p + ".proto"),
    "Stale " + p + ".proto",
  )
}
const config = source("app/config.py")
const locale = source("config/locale/extra_en.yaml")
const lang = (section) =>
  Object.fromEntries(
    [
      ...locale
        .match(new RegExp("^" + section + ":\n(?:  [^\n]+\n)+", "m"))[0]
        .matchAll(/^  (\w+): (.+)$/gm),
    ].map(([, key, text]) => [key, text.replace(/^['"]|['"]$/g, "")]),
  )
const translations = {
  changeset: lang("changeset"),
  element: lang("element"),
  action: lang("action"),
  javascripts: { query: { node: "Node", way: "Way", relation: "Relation" } },
  browse: {
    in_changeset: "Changeset",
    version: "Version",
    closed: "Closed",
    created: "Created",
    anonymous: "Anonymous",
    changeset: {
      node: "Nodes ({{count}})",
      way: "Ways ({{count}})",
      relation: "Relations ({{count}})",
      discussion: "Discussion",
    },
  },
}
const constants = [
  ...config.matchAll(/^(STANDARD_PAGINATION_(?:MAX_FULL_PAGES|DISTANCE)) = (\d+)$/gm),
]
  .map(([, name, value]) => "export const " + name + " = " + value)
  .join("\n")

const layerFixture = `
  export const addMapLayer = () => {}, removeMapLayer = () => {}
  export const emptyFeatureCollection = {type:"FeatureCollection",features:[]}
  export const layersConfig = new Map()
  export const getExtendedLayerId = (id, type) => id+":"+type
`
const fixtures = {
  "@components/report": "export const ReportButton = () => null",
  "@components/standard-form": "export const StandardForm = () => null",
  "../user/login": "export const showLoginModal = () => {}",
  "maplibre-gl": "export const LngLatBounds = window.LngLatBounds",
  "./layers": layerFixture,
  "@map/layers/layers": layerFixture,
  "@components/bootstrap-wrappers": "export const BTooltip = ({children}) => children",
  "@components/datetime-inputs": "export const Time = () => null",
  "@components/user-link": "export const UserLink = () => null",
  "@std/assert":
    "export const assert = (test, message) => {if (!test) throw new Error(message)}; export const assertExists = x => assert(x != null)",
  "@map/main-map": "export const mainMap = {value:null}",
  "@index/index":
    'import {defineRoute} from "@index/router"; export const IndexRoute = defineRoute({id:"index", path:"/", Component:()=>null})',
  "@map/state": "export const encodeMapState = () => {}, parseLonLatZoom = () => {}",
  "@runtime/title": "export const setPageTitle = text => {document.title = text}",
  "@utils/config":
    'export const API_URL = "", primaryLanguage = "en", config = {}, isLoggedIn = false, CHANGESET_COMMENT_BODY_MAX_LENGTH = 5000\n' +
    constants,
  "@utils/coords":
    "export const isLatitude = () => false, isLongitude = isLatitude, isZoom = isLatitude, clampLatitude = x => Math.min(90,Math.max(-90,x))",
  "@std/bytes/starts-with": "export const startsWith = () => false",
  "@utils/rpc": `
    import {create, fromBinary, toBinary} from "@bufbuild/protobuf"
    const roundTrip = (schema, value) => fromBinary(schema,toBinary(schema,create(schema,value)))
    export const rpcUnary = method => async (request, options) => {
      const response = await window.reply(method.parent.typeName, method.localName, roundTrip(method.input, request), options?.signal)
      return roundTrip(method.output, response)
    }
    export const connectErrorToMessage = error => error.message
  `,
  "@connectrpc/connect":
    "export const ConnectError = {from: error => error}, Code = {Canceled: 1, NotFound: 5}",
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

      import {configureRouter,routerNavigate} from "@index/router"
      import {IndexRouterOutlet} from "@index/router-outlet"
      import {IndexRoute} from "@index/index"
      import {mainMap} from "@map/main-map"
      import {init} from "i18next"
      import {ChangesetRoute} from "./app/views/index/changeset.tsx"
      export {polylineEncode} from "@utils/polyline"
      export {act}
      export function navigate(id) {routerNavigate(ChangesetRoute,{id})}
      export async function mount(map, translation) {
        mainMap.value = map
        configureRouter([ChangesetRoute, IndexRoute])
        await init({lng:"en", initAsync:false, resources:{en:{translation}}})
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
  "index/changeset.tsx",
  "map/layers/focus-layer.ts",
  "map/render-objects.ts",
  "map/bounds.ts",
  "utils/polyline.ts",
  "index/element.tsx",
  "index/router.ts",
  "index/router-outlet.tsx",
  "utils/query-contract.ts",
  "index/_action-sidebar.tsx",
  "components/standard-pagination.tsx",
  "components/tags.tsx",
  "utils/dispose-scope.ts",
  "utils/path-codecs.ts",
  "utils/url-state.ts",
  "utils/format.ts",
]) {
  assert.ok(output.metafile.inputs["app/views/" + mod], "Missing real module " + mod)
}
const bundle = output.outputFiles[0].text

export const bigId = 9007199254740993n
export const edits = {
  nodes: [
    { id: bigId, version: 3n, visible: true, name: "North" },
    { id: bigId, version: 4n, visible: true, name: "East" },
    { id: 19n, version: 1n, visible: true, name: "New station" },
    { id: 20n, version: 7n, visible: false },
    { id: 20n, version: 8n, visible: true, name: "Restored" },
  ],
  ways: [{ id: bigId, version: 3n, visible: true, name: "River" }],
  relations: [{ id: bigId, version: 3n, visible: true, name: "District" }],
}
export const bounds = [{ minLon: 9, minLat: 48, maxLon: 12, maxLat: 51 }]
export function changeset(id) {
  return {
    ...edits,
    id,
    bounds,
    closedAt: 1234n,
    createdAt: 1200n,
    commentRich: "Survey " + id,
    numCreate: 1,
    numModify: 5,
    numDelete: 1,
    tags: { created_by: "Field team" },
  }
}

function comments() {
  return {
    comments: [
      { user: { id: 21n, displayName: "Local" }, createdAt: 1250n, bodyRich: "Reviewed." },
    ],
    state: {
      pageFirstId: 1n,
      pageLastId: 1n,
      pageSize: 10,
      currentPage: 1,
      snapshotMaxId: 1n,
      cursors: { case: "u64", value: { snapshot: 1n, pageFirst: 1n, pageLast: 1n } },
      totalExtent: { case: "knownTotal", value: { numPages: 1, numItems: 1 } },
    },
  }
}

const entry = (type, id, ...roles) => ({ ref: { type, id }, roles })
const version = (app, type, id, v) => {
  const data = {
    ref: { type, id, version: v },
    visible: true,
    tags: {},
    context: { render: {} },
  }
  if (type === 0) {
    if (id === 20n && v === 7n) return { ...data, visible: false }
    const location = { lon: 10 + Number(v) / 8, lat: 49 + Number(v) / 8 }
    const tags =
      id === bigId
        ? {
            name: { 2: "South", 3: "North", 4: "East" }[v],
            railway: "station",
            ...(v === 2n ? { lit: "yes" } : { shelter: "yes" }),
          }
        : { name: id === 19n ? "New station" : "Old station" }
    return { ...data, tags, location, context: { render: { nodes: [{ id, location }] } } }
  }
  if (type === 1) {
    const line = app.polylineEncode(
      v === 2n
        ? [
            [10, 49],
            [11, 50],
          ]
        : [
            [11, 50],
            [10, 49],
          ],
      6,
    )
    const ids = v === 2n ? [81n, 82n] : [82n, 81n]
    return {
      ...data,
      tags: { waterway: "river" },
      context: { render: { ways: [{ id, line }] }, members: ids.map((n) => entry(0, n)) },
    }
  }
  const members =
    v === 2n
      ? [entry(1, 64n, "outer"), entry(0, 7n, "label"), entry(1, 64n, "outer")]
      : [entry(1, 64n, "inner"), entry(1, 64n, "outer"), entry(0, 7n, "label")]
  return { ...data, tags: { type: "multipolygon" }, context: { render: {}, members } }
}
function mapFixture() {
  const listeners = new Map(),
    writes = [],
    fits = [],
    paint = new Map()
  const map = {
    on(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set())
      const fns = listeners.get(type)
      fns.add(fn)
      return { unsubscribe: () => fns.delete(fn) }
    },
    fire(type) {
      for (const fn of [...(listeners.get(type) ?? [])]) fn({ type, target: map })
    },
    project: ([lon, lat]) => ({ x: lon * 100, y: -lat * 100 }),
    unproject: ({ x, y }) => ({ lng: x / 100, lat: -y / 100 }),
    getBounds: () => new maplibre.LngLatBounds([8, 47, 13, 52]),
    fitBounds: (b) => fits.push(b.toArray()),
    getZoom: () => 10,
    getLayer: (id) => ({ id }),
    setPaintProperty: (id, k, v) => paint.set(id + " " + k, v),
    setLayoutProperty: () => {},
    getSource(id) {
      assert.equal(id, "focus")
      return { setData: (data) => writes.push(structuredClone(data.features)) }
    },
  }
  return { map, listeners, writes, fits, paint, features: () => writes.at(-1) }
}

export async function setup(t, { id = 812n, get = changeset, diff, query = "" } = {}) {
  const requests = [],
    errors = []
  const virtualConsole = new VirtualConsole()
  virtualConsole.on("jsdomError", (error) => errors.push(error.message))
  virtualConsole.on("error", (...args) => errors.push(args.join(" ")))
  const dom = new JSDOM("<!doctype html><body></body>", {
    url: "https://local.invalid/changeset/" + id + query,
    runScripts: "outside-only",
    virtualConsole,
    pretendToBeVisual: true,
  })
  const w = dom.window
  Object.assign(w, { TextDecoder, TextEncoder, LngLatBounds: maplibre.LngLatBounds })
  const app = w.eval(bundle + "\nui")
  const { map, listeners, writes, fits, paint, features } = mapFixture()
  const one = (sel) => w.document.querySelector(sel)
  const all = (sel) => [...w.document.querySelectorAll(sel)]
  const button = (label) => all("button").find((b) => b.textContent.trim() === label)
  const diffRequests = () => requests.filter((r) => r.method === "getDiff")
  let current = id
  w.reply = async (service, method, request, signal) => {
    signal?.throwIfAborted()
    requests.push({ service, method, request: structuredClone(request), signal })
    if (service === "changeset.Service") {
      if (method === "get") {
        current = request.id
        return { changeset: get(current) }
      }
      if (method === "getComments") return comments()
    }
    if (service === "element.Service" && method === "getDiff") {
      const { type, id, version: v } = request.ref
      const listed = get(current)[["nodes", "ways", "relations"][type]].some(
        (i) => i.id === id && i.version === v,
      )
      if (!listed) throw new Error("Requested a version outside the active changeset")
      const result = {
        before: v > 1n ? version(app, type, id, v - 1n) : undefined,
        after: version(app, type, id, v),
      }
      return diff ? diff(result, request, signal, diffRequests().length) : result
    }
    throw new Error("Unexpected RPC " + service + "." + method)
  }
  const waitFor = async (condition, label = "expected state") => {
    for (let i = 0; i < 500; i++) {
      await new Promise((resolve) => setTimeout(resolve, 2))
      assert.deepEqual(errors, [])
      if (condition()) return
    }
    assert.fail(
      "Timed out waiting for " + label + " · " + w.document.body.textContent.slice(0, 800),
    )
  }
  const act = async (fn) => {
    await app.act(fn)
    await waitFor(() => true)
  }
  const click = async (node) => {
    assert.ok(node, "Missing interactive control")
    assert.equal(node.disabled, false)
    await act(() => node.click())
  }
  const choose = async (index) => {
    const select = one("select")
    assert.ok(select?.options[index], "Missing option " + index)
    await act(() => {
      select.selectedIndex = index
      select.dispatchEvent(new w.Event("change", { bubbles: true }))
    })
  }
  const navigate = (id) => act(() => app.navigate(id))
  const zoom = () => act(() => map.fire("zoomend"))
  t.after(async () => {
    await app.unmount()
    w.close()
    assert.deepEqual(errors, [])
    for (const handlers of listeners.values()) assert.equal(handlers.size, 0, "Leaked map listener")
  })
  await app.mount(map, translations)
  await waitFor(
    () => one(".sidebar-title") && one(".sp-content-wrapper") && !one(".sp-spinner"),
    "changeset and comments",
  )
  return {
    one,
    all,
    button,
    click,
    choose,
    navigate,
    zoom,
    waitFor,
    w,
    act,
    requests,
    diffRequests,
    listeners,
    writes,
    fits,
    paint,
    features,
  }
}
