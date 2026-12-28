import assert from "node:assert/strict"
import { test } from "node:test"
import { setup, bigId, changeset } from "./harness.mjs"

test("The sidebar loads comments, exact version links and bounds without prefetching revisions", async (t) => {
  const ui = await setup(t)
  assert.deepEqual(
    ui.requests.map((r) => [r.service, r.method, r.request.id]),
    [
      ["changeset.Service", "get", 812n],
      ["changeset.Service", "getComments", 812n],
    ],
  )
  assert.match(ui.one(".sp-content-wrapper").textContent, /Reviewed\./)
  assert.equal(ui.all(".element-row-meta a").length, 7)
  assert.ok(ui.one('a[href="/node/' + bigId + '/history/4"]'))
  assert.ok(ui.one('a[href="/way/' + bigId + '/history/3"]'))
  assert.ok(ui.one('a[href="/relation/' + bigId + '/history/3"]'))
  assert.ok(ui.one('.deleted a[href="/node/20/history/7"]'))
  assert.deepEqual(
    ui.features().map((f) => f.geometry.type),
    ["LineString", "Polygon"],
  )
  assert.equal(ui.listeners.get("zoomend").size, 1)
  const count = ui.writes.length
  await ui.zoom()
  assert.equal(ui.writes.length, count + 1)
  assert.equal(ui.features()[0].properties.id, "812")
})

test("Changing changesets reuses the sidebar with fresh bounds and releases focus on close", async (t) => {
  const ui = await setup(t)
  await ui.navigate(813n)
  await ui.waitFor(
    () =>
      ui.one(".sidebar-title")?.textContent.includes("813") &&
      ui.features()?.[0]?.properties.id === "813",
  )
  assert.equal(ui.features()[0].properties.id, "813")
  assert.equal(ui.listeners.get("zoomend").size, 1)
  await ui.click(ui.one(".sidebar-close-btn"))
  assert.equal(ui.w.location.pathname, "/")
  assert.equal(ui.listeners.get("zoomend").size, 0)
  assert.deepEqual(ui.features(), [])
})

const begin = async (ui, delay = false) => {
  const open = ui.button("Open changeset diff")
  assert.ok(open, "Missing Open changeset diff control")
  await ui.click(open)
  assert.equal(ui.button("Close diff").getAttribute("aria-expanded"), "true")
  if (!delay)
    await ui.waitFor(() => ui.features()?.[0]?.properties.type === "node", "first diff point")
}
const choose = async (ui, i) => {
  const count = ui.diffRequests().length
  await ui.choose(i)
  await ui.waitFor(() => ui.diffRequests().length > count, "a request for the selected version")
  assert.equal(ui.diffRequests().length, count + 1)
  await ui.waitFor(
    () => ui.button("Retry") || (ui.button("After") && (i === 6 || ui.features()?.length)),
    "comparison results",
  )
}
const revision = (ui) =>
  ui.diffRequests().map(
    ({
      request: {
        ref: { type, id, version },
      },
    }) => [type, id, version],
  )
const coords = (ui) => ui.features()?.[0]?.geometry.coordinates
const tags = (ui) =>
  ui.all("div.text-break > bdi.fw-semibold").map((key) => {
    const oldValue = key.parentElement.querySelector("del")?.textContent
    const newValue = key.parentElement.querySelector("ins")?.textContent
    return [
      oldValue === undefined ? "added" : newValue === undefined ? "deleted" : "modified",
      key.textContent,
      oldValue,
      newValue,
    ]
  })
test("Opening and closing the diff keeps the current changeset, URL, discussion and history length", async (t) => {
  const ui = await setup(t, { query: "?page=1#map=11/49/10" })
  const url = ui.w.location.href,
    count = ui.w.history.length
  await begin(ui)
  assert.equal(ui.w.location.href, url)
  assert.equal(ui.w.history.length, count)
  assert.equal(ui.one("select").options.length, 7)
  assert.equal(ui.one("select").selectedIndex, 0)
  assert.deepEqual(revision(ui), [[0, bigId, 3n]])
  await ui.click(ui.button("Close diff"))
  assert.equal(ui.one("select"), null)
  assert.ok(ui.button("Open changeset diff"))
  assert.equal(ui.features()[0].properties.id, "812")
  assert.equal(ui.features()[0].properties.type, "changeset")
  assert.equal(ui.w.location.href, url)
  assert.equal(ui.w.history.length, count)
  assert.match(ui.one(".sp-content-wrapper").textContent, /Reviewed\./)
  assert.equal(ui.requests.filter((r) => r.method === "get").length, 1)
})

test("Node diff shows added, modified and deleted tags and switches geometry without another request", async (t) => {
  const ui = await setup(t)
  await begin(ui)
  assert.deepEqual(tags(ui), [
    ["deleted", "lit", "yes", undefined],
    ["modified", "name", "South", "North"],
    ["added", "shelter", undefined, "yes"],
  ])
  assert.equal(ui.features()[0].properties.id, String(bigId))
  assert.equal(ui.one('div[dir="ltr"] del').textContent, "49.2500000, 10.2500000")
  assert.equal(ui.one('div[dir="ltr"] ins').textContent, "49.3750000, 10.3750000")
  assert.equal(ui.button("After").getAttribute("aria-pressed"), "true")
  assert.equal(ui.paint.get("focus:circle circle-color"), "#158450")
  assert.equal(ui.button("After").nextElementSibling.pathname, "/node/" + bigId + "/history/3")
  assert.equal(ui.button("Before").nextElementSibling.pathname, "/node/" + bigId + "/history/2")
  assert.deepEqual(coords(ui), [10.375, 49.375])
  await ui.click(ui.button("Before"))
  assert.deepEqual(coords(ui), [10.25, 49.25])
  assert.equal(ui.button("Before").getAttribute("aria-pressed"), "true")
  assert.equal(ui.paint.get("focus:circle circle-color"), "#c43e31")
  await ui.zoom()
  assert.deepEqual(coords(ui), [10.25, 49.25])
  await ui.click(ui.button("After"))
  assert.deepEqual(coords(ui), [10.375, 49.375])
  assert.deepEqual(revision(ui), [[0, bigId, 3n]])
  await choose(ui, 1)
  assert.deepEqual(tags(ui), [["modified", "name", "North", "East"]])
  assert.deepEqual(revision(ui), [
    [0, bigId, 3n],
    [0, bigId, 4n],
  ])
  assert.deepEqual(coords(ui), [10.5, 49.5])
})

test("Created, deleted and restored revisions focus only the visible side", async (t) => {
  const ui = await setup(t)
  await begin(ui)
  await choose(ui, 2)
  assert.equal(ui.button("Before").disabled, true)
  assert.deepEqual(coords(ui), [10.125, 49.125])
  assert.deepEqual(tags(ui), [["added", "name", undefined, "New station"]])
  await choose(ui, 3)
  assert.equal(ui.button("After").disabled, true)
  assert.deepEqual(coords(ui), [10.75, 49.75])
  assert.deepEqual(tags(ui), [["deleted", "name", "Old station", undefined]])
  await choose(ui, 4)
  assert.equal(ui.button("Before").disabled, true)
  assert.deepEqual(coords(ui), [11.0, 50.0])
  assert.deepEqual(tags(ui), [["added", "name", undefined, "Old station"]])
  assert.deepEqual(revision(ui), [
    [0, bigId, 3n],
    [0, 19n, 1n],
    [0, 20n, 7n],
    [0, 20n, 8n],
  ])
})

test("Ways with the same numeric ID and revision as a node use way geometry on both sides", async (t) => {
  const ui = await setup(t)
  await begin(ui)
  await choose(ui, 5)
  assert.deepEqual(revision(ui), [
    [0, bigId, 3n],
    [1, bigId, 3n],
  ])
  assert.equal(ui.features()[0].geometry.type, "LineString")
  assert.deepEqual(coords(ui), [
    [11, 50],
    [10, 49],
  ])
  await ui.click(ui.button("Before"))
  assert.deepEqual(coords(ui), [
    [10, 49],
    [11, 50],
  ])
})

test("A failed request can be retried on the same revision without reloading the changeset", async (t) => {
  const ui = await setup(t, {
    diff: (result, _, __, n) => {
      if (n === 2) throw new Error("Synthetic read failure")
      return result
    },
  })
  await begin(ui)
  await choose(ui, 1)
  assert.match(ui.w.document.body.textContent, /Synthetic read failure/)
  assert.deepEqual(tags(ui), [])
  assert.deepEqual(ui.features(), [])
  await ui.click(ui.button("Retry"))
  await ui.waitFor(() => ui.features()?.length)
  assert.deepEqual(revision(ui), [
    [0, bigId, 3n],
    [0, bigId, 4n],
    [0, bigId, 4n],
  ])
  assert.deepEqual(tags(ui), [["modified", "name", "North", "East"]])
  assert.deepEqual(coords(ui), [10.5, 49.5])
  assert.equal(ui.requests.filter((r) => r.method === "get").length, 1)
})

test("An older response arriving after selection cannot replace the current revision or map", async (t) => {
  const gate = Promise.withResolvers()
  const ui = await setup(t, {
    diff: (result, _, __, n) => (n === 1 ? gate.promise.then(() => result) : result),
  })
  await begin(ui, true)
  const first = ui.diffRequests()[0]
  assert.equal(first.signal.aborted, false)
  await choose(ui, 1)
  assert.equal(first.signal.aborted, true)
  assert.deepEqual(coords(ui), [10.5, 49.5])
  await ui.act(() => gate.resolve())
  assert.equal(ui.one("select").selectedIndex, 1)
  assert.deepEqual(coords(ui), [10.5, 49.5])
  assert.deepEqual(tags(ui), [["modified", "name", "North", "East"]])
})

test("Closing during a delayed request releases its signal and keeps the changeset bounds", async (t) => {
  const gate = Promise.withResolvers()
  const ui = await setup(t, { diff: (result) => gate.promise.then(() => result) })
  await begin(ui, true)
  await ui.click(ui.button("Close diff"))
  assert.equal(ui.diffRequests()[0].signal.aborted, true)
  await ui.act(() => gate.resolve())
  assert.equal(ui.one("select"), null)
  assert.equal(ui.features()[0].properties.type, "changeset")
  await ui.zoom()
  assert.equal(ui.features()[0].properties.type, "changeset")
})

test("Switching the route during comparison discards the old geometry, diff and zoom subscription", async (t) => {
  const ui = await setup(t)
  await begin(ui)
  await ui.navigate(813n)
  await ui.waitFor(
    () =>
      ui.one(".sidebar-title")?.textContent.includes("813") &&
      ui.features()?.[0]?.properties.id === "813",
  )
  assert.equal(ui.features()[0].properties.id, "813")
  assert.equal(ui.listeners.get("zoomend").size, 1)
  assert.equal(ui.one("select"), null)
  assert.deepEqual(revision(ui), [[0, bigId, 3n]])
})

test("No revisions leaves the discussion usable without a diff action", async (t) => {
  const ui = await setup(t, {
    get: (id) => ({
      ...changeset(id),
      nodes: [],
      ways: [],
      relations: [],
      numCreate: 0,
      numModify: 0,
      numDelete: 0,
    }),
  })
  assert.equal(ui.button("Open changeset diff"), undefined)
  assert.deepEqual(revision(ui), [])
  assert.match(ui.one(".sp-content-wrapper").textContent, /Reviewed\./)
})

const memberRows = (ui) =>
  ui
    .all('th[scope="row"]')
    .map((th) => [
      th.textContent,
      ...[...th.parentElement.querySelectorAll("td")].map((td) => [
        td.querySelector("a")?.pathname,
        ...[...td.querySelectorAll("bdi")].map((role) => role.textContent),
      ]),
    ])

test("A relation with duplicate members, changed roles and no geometry clears the point and keeps order", async (t) => {
  const ui = await setup(t)
  await begin(ui)
  await choose(ui, 6)
  assert.deepEqual(revision(ui), [
    [0, bigId, 3n],
    [2, bigId, 3n],
  ])
  assert.deepEqual(ui.features(), [])
  assert.match(ui.w.document.body.textContent, /No geometry to display for this version/)
  assert.deepEqual(memberRows(ui), [
    ["#1", ["/way/64", "outer"], ["/way/64", "inner"]],
    ["#2", ["/node/7", "label"], ["/way/64", "outer"]],
    ["#3", ["/way/64", "outer"], ["/node/7", "label"]],
  ])
  await ui.click(ui.button("Before"))
  assert.deepEqual(ui.features(), [])
  assert.equal(ui.button("Before").getAttribute("aria-pressed"), "true")
  await ui.click(ui.button("Close diff"))
  assert.equal(ui.features()[0].properties.type, "changeset")
})

test("An insertion between shared members trims both ends and retains original positions across pages", async (t) => {
  const ui = await setup(t, {
    diff: (result, { ref }) => {
      if (ref.type !== 2) return result
      const row = (id) => ({ ref: { type: 0, id }, roles: ["stop"] })
      result.before.context.members = [row(711n), row(888n)]
      result.after.context.members = [
        row(711n),
        ...Array.from({ length: 18 }, (_, i) => row(BigInt(900 + i))),
        row(888n),
      ]
      return result
    },
  })
  await begin(ui)
  await choose(ui, 6)
  const inserted = Array.from({ length: 18 }, (_, i) => [
    "#" + (i + 2),
    [undefined],
    ["/node/" + (900 + i), "stop"],
  ])
  assert.deepEqual(memberRows(ui), inserted.slice(0, 15))
  await ui.click(ui.button("2"))
  assert.deepEqual(memberRows(ui), inserted.slice(15))
  await ui.click(ui.button("1"))
  assert.deepEqual(memberRows(ui), inserted.slice(0, 15))
  assert.equal(ui.diffRequests().length, 2)
})

test("A single changed member role survives equal prefix and suffix trimming", async (t) => {
  const ui = await setup(t, {
    diff: (result, { ref }) => {
      if (ref.type !== 2) return result
      result.after.context.members = structuredClone(result.before.context.members)
      result.after.context.members[1].roles = ["admin_centre"]
      return result
    },
  })
  await begin(ui)
  await choose(ui, 6)
  assert.deepEqual(memberRows(ui), [["#2", ["/node/7", "label"], ["/node/7", "admin_centre"]]])
})

test("Literal markup, long semicolon lists, blank strings, Unicode and a constructor tag survive encoding", async (t) => {
  const value = Array.from({ length: 14 }, (_, i) => "A" + i).join(";")
  const ui = await setup(t, {
    diff: (result) => {
      result.before.tags = {
        constructor: "Old",
        blank: "",
        gone: "",
        stable: "retained",
        "name:zh": "车站",
      }
      result.after.tags = {
        note: "<b>Station</b>",
        blank: "Now",
        stable: "retained",
        "name:zh": "車站",
        route_ref: value,
      }
      return result
    },
  })
  await begin(ui)
  assert.deepEqual(tags(ui), [
    ["modified", "blank", '""', "Now"],
    ["deleted", "constructor", "Old", undefined],
    ["deleted", "gone", '""', undefined],
    ["modified", "name:zh", "车站", "車站"],
    ["added", "note", undefined, "<b>Station</b>"],
    ["added", "route_ref", undefined, value],
  ])
  assert.equal(ui.one("ins b"), null)
})

test("A revision with unchanged tags, position and members shows the empty state", async (t) => {
  const ui = await setup(t, {
    diff: (result) => {
      result.before = { ...result.after, ref: result.before.ref }
      return result
    },
  })
  await begin(ui)
  assert.match(ui.w.document.body.textContent, /No changes to tags, position or members/)
  assert.deepEqual(tags(ui), [])
  assert.deepEqual(memberRows(ui), [])
  assert.equal(ui.one('div[dir="ltr"] ins'), null)
})

test("A changeset without bounds still clears the focused element on close", async (t) => {
  const ui = await setup(t, { get: (id) => ({ ...changeset(id), bounds: [] }) })
  assert.equal(ui.writes.length, 0)
  await begin(ui)
  assert.equal(ui.features()[0].geometry.type, "Point")
  await ui.click(ui.button("Close diff"))
  assert.deepEqual(ui.features(), [])
  assert.equal(ui.listeners.get("zoomend")?.size ?? 0, 0)
})

test("Closing the entire sidebar while focused removes all GeoJSON and subscriptions", async (t) => {
  const ui = await setup(t)
  await begin(ui)
  await ui.click(ui.one(".sidebar-close-btn"))
  assert.equal(ui.w.location.pathname, "/")
  assert.deepEqual(ui.features(), [])
  assert.equal(ui.listeners.get("zoomend").size, 0)
  const count = ui.writes.length
  await ui.zoom()
  assert.equal(ui.writes.length, count)
})

test("A missing predecessor can be retried without leaving stale member details", async (t) => {
  const ui = await setup(t, {
    diff: (result, _, __, n) => {
      if (n === 3) throw Object.assign(new Error("Absent"), { code: 5 })
      return result
    },
  })
  await begin(ui)
  await choose(ui, 6)
  assert.equal(memberRows(ui).length, 3)
  await choose(ui, 1)
  assert.equal(memberRows(ui).length, 0)
  assert.equal(ui.button("Before"), undefined)
  await ui.click(ui.button("Retry"))
  await ui.waitFor(() => ui.features()?.length)
  assert.deepEqual(coords(ui), [10.5, 49.5])
  assert.deepEqual(revision(ui), [
    [0, bigId, 3n],
    [2, bigId, 3n],
    [0, bigId, 4n],
    [0, bigId, 4n],
  ])
})

test("Coordinates separated by 0.0000001 degrees survive the wire format, labels and map focus", async (t) => {
  const from = { lon: 10.25, lat: 49.25 }
  const to = { lon: 10.2500001, lat: 49.2500001 }
  assert.equal(Math.fround(from.lon), Math.fround(to.lon))
  assert.equal(Math.fround(from.lat), Math.fround(to.lat))
  const ui = await setup(t, {
    diff: (result) => {
      for (const [side, location] of [
        ["before", from],
        ["after", to],
      ]) {
        const revision = result[side]
        revision.tags = { name: "Station" }
        revision.location = location
        revision.context.render.nodes = [{ id: revision.ref.id, location }]
      }
      return result
    },
  })
  await begin(ui)
  assert.deepEqual(tags(ui), [])
  assert.equal(ui.one('div[dir="ltr"] del')?.textContent, "49.2500000, 10.2500000")
  assert.equal(ui.one('div[dir="ltr"] ins')?.textContent, "49.2500001, 10.2500001")
  assert.deepEqual(coords(ui), [to.lon, to.lat])
  await ui.click(ui.button("Before"))
  assert.deepEqual(coords(ui), [from.lon, from.lat])
  assert.equal(ui.diffRequests().length, 1)
})
