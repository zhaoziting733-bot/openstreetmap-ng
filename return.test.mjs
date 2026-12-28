import assert from "node:assert/strict"
import { test } from "node:test"
import { setup, bigId } from "./harness.mjs"

// Exercise the same route component across two IDs, including real jsdom history traversal.
const visit = async (ui, id, direction) => {
  const path = "/changeset/" + id
  await ui.act(() => {
    if (direction) return ui.w.history[direction]()
    ui.w.history.pushState({}, "", path)
    ui.w.dispatchEvent(new ui.w.PopStateEvent("popstate"))
  })
  await ui.waitFor(
    () =>
      ui.w.location.pathname === path &&
      ui.one(".sidebar-title")?.textContent.includes(String(id)) &&
      ui.features()?.length,
    path,
  )
}

const open = async (ui) => {
  await ui.click(ui.button("Open changeset diff"))
  await ui.waitFor(() => ui.features()?.[0]?.properties.type === "node")
}

const selectBefore = async (ui) => {
  await open(ui)
  await ui.choose(5)
  await ui.waitFor(() => ui.features()?.[0]?.properties.type === "way")
  await ui.click(ui.button("Before"))
  assert.equal(ui.button("Before").getAttribute("aria-pressed"), "true")
  assert.equal(ui.features()[0].properties.id, String(bigId))
  assert.equal(ui.diffRequests().length, 2)
}

const overview = async (ui, id, count) => {
  assert.deepEqual(
    {
      diffCalls: ui.diffRequests().length,
      selection: ui.one("select")?.selectedIndex ?? null,
      after: ui.button("After")?.getAttribute("aria-pressed") ?? null,
      focus: ui.features()[0].properties.type + "#" + ui.features()[0].properties.id,
      zoomListeners: ui.listeners.get("zoomend").size,
    },
    {
      diffCalls: count,
      selection: null,
      after: null,
      focus: "changeset#" + id,
      zoomListeners: 1,
    },
  )
  assert.equal(ui.button("Open changeset diff").getAttribute("aria-expanded"), "false")
  const writes = ui.writes.length
  await ui.zoom()
  assert.equal(ui.writes.length, writes + 1)
  assert.equal(ui.features()[0].properties.id, String(id))
}

test("Returning to a changeset through another route does not auto-fetch the first node", async (t) => {
  const ui = await setup(t)
  await selectBefore(ui)
  await visit(ui, 813)
  await overview(ui, 813, 2)
  await visit(ui, 812)
  await overview(ui, 812, 2)
  await open(ui)
  assert.equal(ui.diffRequests().length, 3)
})

test("Back and Forward restore the overview without an unsolicited revision request", async (t) => {
  const ui = await setup(t)
  await selectBefore(ui)
  await visit(ui, 813)
  await visit(ui, 812, "back")
  await overview(ui, 812, 2)
  await visit(ui, 813, "forward")
  await overview(ui, 813, 2)
})

test("A pending way request is aborted and cannot replace the overview on return", async (t) => {
  const gate = Promise.withResolvers()
  const ui = await setup(t, {
    diff: (result, _, __, n) => (n === 2 ? gate.promise.then(() => result) : result),
  })
  await open(ui)
  await ui.choose(5)
  await ui.waitFor(() => ui.diffRequests().length === 2)
  const { signal } = ui.diffRequests()[1]
  assert.equal(signal.aborted, false)
  await visit(ui, 813)
  assert.equal(signal.aborted, true)
  await visit(ui, 812, "back")
  await ui.act(() => gate.resolve())
  await overview(ui, 812, 2)
})

test("Same-ID history changes preserve the selected way and Before side", async (t) => {
  const ui = await setup(t)
  await selectBefore(ui)
  await ui.act(() => {
    ui.w.history.pushState({}, "", "/changeset/812?page=1")
    ui.w.dispatchEvent(new ui.w.PopStateEvent("popstate"))
  })
  assert.equal(ui.one("select").selectedIndex, 5)
  assert.equal(ui.button("Before").getAttribute("aria-pressed"), "true")
  assert.equal(ui.features()[0].properties.type, "way")
  assert.equal(ui.diffRequests().length, 2)
})
