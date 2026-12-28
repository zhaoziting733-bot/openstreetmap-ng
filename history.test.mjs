import assert from "node:assert/strict"
import { test } from "node:test"
import { setup } from "./harness.mjs"

test("History links list versions in descending order and mark only the latest", async (t) => {
  const { requests, one, all, versions, focuses, w } = await setup(t)
  assert.equal(requests.length, 1)
  assert.deepEqual(requests[0].element, { $typeName: "ElementRef", type: 0, id: 42n })
  assert.deepEqual(versions(), [57, 56, 55, 54, 53, 52, 51, 50, 49, 48])
  assert.equal(all(".version-badge.is-latest").length, 1)
  assert.equal(one(".version-badge.is-latest").pathname, "/node/42/history/57")
  assert.equal(one(".social-entry a").pathname, "/changeset/1057")
  const latest = one(".version-badge.is-latest")
  latest.dispatchEvent(new w.MouseEvent("mouseenter"))
  assert.equal(focuses.at(-1).nodes[0].id, 57n)
  latest.dispatchEvent(new w.MouseEvent("mouseleave"))
  assert.equal(focuses.at(-1), undefined)
})

test("The diff control shows additions, modifications and deletions, and toggles storage", async (t) => {
  const { requests, one, all, w, click, checkbox } = await setup(t, { total: 3 })
  assert.equal(checkbox().checked, true)
  assert.equal(requests[0].tagsDiff, true)
  const rows = () => all(".version-section:first-child tr")
  const changed = (status) => rows().find((row) => row.dataset.status === status)
  assert.equal(changed("added").cells[0].textContent, "lit")
  assert.equal(changed("deleted").cells[0].textContent, "shelter")
  assert.equal(changed("modified").querySelector(".tag-values").textContent, "Station 3")
  assert.equal(changed("modified").querySelector(".tag-previous").textContent, "Station 2")
  assert.equal(one(".version-section:last-child tr[data-status]"), null)
  await click(checkbox())
  assert.equal(requests.at(-1).tagsDiff, false)
  assert.equal(w.localStorage.getItem("tagsDiff"), "false")
  assert.equal(all("tr[data-status], .tag-previous").length, 0)
  assert.equal(rows().length, 3)
  await click(checkbox())
  assert.equal(requests.at(-1).tagsDiff, true)
  assert.equal(w.localStorage.getItem("tagsDiff"), "true")
  assert.ok(changed("modified"))
})

function assertPage(ui, size, page, top, count) {
  const req = ui.requests.at(-1)
  const params = new URL(ui.w.location.href).searchParams
  assert.ok(ui.select(), "Missing versions per page control")
  assert.equal(ui.select().value, String(size))
  assert.equal(req.pageSize, size)
  assert.equal(req.state.requestedPage, page)
  if (req.state.state) assert.equal(req.state.state.pageSize, size)
  assert.equal(params.get("limit"), size === 10 ? null : String(size))
  assert.equal(params.get("page"), page === 1 ? null : String(page))
  assert.deepEqual(
    ui.versions(),
    Array.from({ length: count }, (_, i) => top - i),
  )
}

function pageButton(ui, first) {
  const button = ui.all("nav button").find((b) => parseInt(b.textContent, 10) === first)
  assert.ok(button, "Missing pagination button for version " + first)
  return button
}

test("Changing 10 → 25 → 50 → 10 preserves the element and resets the page and cursor", async (t) => {
  const ui = await setup(t, { type: "way", id: 9007199254740993n })
  assertPage(ui, 10, 1, 57, 10)
  assert.deepEqual(
    [...ui.select().options].map((o) => o.value),
    ["10", "25", "50"],
  )
  await ui.change(25)
  assertPage(ui, 25, 1, 57, 25)
  await ui.click(pageButton(ui, 32))
  assertPage(ui, 25, 2, 32, 25)
  assert.equal(ui.requests.at(-1).state.state.currentPage, 1)
  assert.equal(ui.requests.at(-1).state.state.cursors.value.pageLast, 33n)
  await ui.change(50)
  assertPage(ui, 50, 1, 57, 50)
  assert.equal(ui.requests.at(-1).state.state, undefined)
  await ui.click(pageButton(ui, 7))
  assertPage(ui, 50, 2, 7, 7)
  await ui.change(10)
  assertPage(ui, 10, 1, 57, 10)
  assert.equal(ui.requests.at(-1).state.state, undefined)
  assert.equal(ui.w.location.pathname, "/way/9007199254740993/history")
  assert.equal(ui.requests.at(-1).element.id, 9007199254740993n)
  assert.equal(ui.requests.at(-1).element.type, 1)
})

test("A direct link with limit=25&page=2 loads the middle page and keeps its limit on page 3", async (t) => {
  const ui = await setup(t, { query: "?limit=25&page=2" })
  assertPage(ui, 25, 2, 32, 25)
  assert.equal(ui.one("nav [aria-current]").textContent, "32‐8")
  await ui.click(pageButton(ui, 7))
  assertPage(ui, 25, 3, 7, 7)
  await ui.click(pageButton(ui, 57))
  assertPage(ui, 25, 1, 57, 25)
})

function travel(ui, direction) {
  return ui.act(
    () =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error("Missing popstate after " + direction)),
          1000,
        )
        ui.w.addEventListener(
          "popstate",
          () => {
            clearTimeout(timer)
            resolve()
          },
          { once: true },
        )
        ui.w.history[direction]()
      }),
  )
}

test("Back and forward restore limits, ranges and version links after a page-size change", async (t) => {
  const ui = await setup(t)
  await ui.change(25)
  await ui.click(pageButton(ui, 32))
  await ui.change(50)
  await travel(ui, "back")
  assertPage(ui, 25, 2, 32, 25)
  await travel(ui, "back")
  assertPage(ui, 25, 1, 57, 25)
  await travel(ui, "back")
  assertPage(ui, 10, 1, 57, 10)
  await travel(ui, "forward")
  assertPage(ui, 25, 1, 57, 25)
  await travel(ui, "forward")
  assertPage(ui, 25, 2, 32, 25)
  await travel(ui, "forward")
  assertPage(ui, 50, 1, 57, 50)
})

test("An unsupported limit falls back to 10 before sending a request", async (t) => {
  const ui = await setup(t, { query: "?limit=999999" })
  assertPage(ui, 10, 1, 57, 10)
  assert.equal(ui.requests.length, 1)
})

const details = (ui) => ui.all("details")
const key = (detail) => detail.querySelector("summary bdi").textContent
const changes = (ui, name) => {
  const detail = details(ui).find((d) => key(d) === name)
  assert.ok(detail, "Missing tag " + name)
  return [...detail.querySelectorAll("li")].map((li) => [
    li.querySelector("a").pathname,
    li.querySelector("del")?.textContent,
    li.querySelector("ins")?.textContent,
  ])
}

test("Grouped history asks for predecessors without overwriting a disabled diff preference", async (t) => {
  const ui = await setup(t, { storage: { tagsDiff: "false" } })
  assert.equal(ui.checkbox().checked, false)
  assert.equal(ui.requests.at(-1).tagsDiff, false)
  await ui.click(ui.group())
  assert.equal(ui.checkbox(), undefined)
  assert.equal(ui.requests.at(-1).tagsDiff, true)
  assert.equal(ui.w.localStorage.tagsDiff, "false")
  assert.equal(ui.versions().length, 0)
  assert.deepEqual(details(ui).map(key), ["lit", "name", "shelter"])
  assert.equal(changes(ui, "name").length, 10)
  await ui.change(25)
  assert.equal(ui.requests.at(-1).tagsDiff, true)
  assert.equal(changes(ui, "name").length, 25)
  await ui.click(pageButton(ui, 32))
  assert.equal(changes(ui, "name")[0][0], "/node/42/history/32")
  await ui.click(ui.group())
  assert.equal(ui.requests.at(-1).tagsDiff, false)
  assert.equal(ui.checkbox().checked, false)
  assert.equal(ui.w.localStorage.tagsDiff, "false")
  assertPage(ui, 25, 2, 32, 25)
})

test("A page-boundary deletion, an unchanged version and a restoration are distinguished", async (t) => {
  const ui = await setup(t, {
    type: "relation",
    total: 12,
    readTags: (v) => {
      if (v <= 2) return { name: "Old" }
      if (v === 3) return null
      if (v <= 10) return { name: "New" }
      return { name: "Final" }
    },
  })
  await ui.click(ui.group())
  assert.equal(details(ui).length, 1)
  const detail = details(ui)[0]
  assert.match(detail.querySelector("summary").textContent, /3 changes/)
  await ui.click(detail.querySelector("summary"))
  assert.equal(detail.open, true)
  assert.deepEqual(changes(ui, "name"), [
    ["/relation/42/history/11", "New", "Final"],
    ["/relation/42/history/4", undefined, "New"],
    ["/relation/42/history/3", "Old", undefined],
  ])
  await ui.click(pageButton(ui, 2))
  assert.deepEqual(changes(ui, "name"), [["/relation/42/history/1", undefined, "Old"]])
  assert.match(details(ui)[0].querySelector("summary").textContent, /1 change$/)
})

test("Multiple keys retain blank values, non-Latin text and literal markup", async (t) => {
  const ui = await setup(t, {
    total: 3,
    readTags: (v) => {
      if (v === 1) return { "name:zh": "车站", ref: "", 名称: "駅" }
      if (v === 2) return { "name:zh": "火车站", ref: "A1", 名称: "駅" }
      return { "name:zh": "火车站", ref: "", 名称: "駅", note: "<b>محطة</b>" }
    },
  })
  await ui.click(ui.group())
  assert.deepEqual(
    details(ui).map(key),
    ["name:zh", "ref", "名称", "note"].sort((a, b) => a.localeCompare(b)),
  )
  assert.deepEqual(changes(ui, "name:zh"), [
    ["/node/42/history/2", "车站", "火车站"],
    ["/node/42/history/1", undefined, "车站"],
  ])
  assert.deepEqual(changes(ui, "ref"), [
    ["/node/42/history/3", "A1", '""'],
    ["/node/42/history/2", '""', "A1"],
    ["/node/42/history/1", undefined, '""'],
  ])
  assert.deepEqual(changes(ui, "名称"), [["/node/42/history/1", undefined, "駅"]])
  assert.deepEqual(changes(ui, "note"), [["/node/42/history/3", undefined, "<b>محطة</b>"]])
  assert.equal(ui.one("details b"), null)
})

test("A tag named constructor appears and disappears like any other key", async (t) => {
  const ui = await setup(t, { total: 3, readTags: (v) => (v === 3 ? {} : { constructor: "A" }) })
  await ui.click(ui.group())
  assert.deepEqual(changes(ui, "constructor"), [
    ["/node/42/history/3", "A", undefined],
    ["/node/42/history/1", undefined, "A"],
  ])
})

test("An unchanged page shows the English empty state and the next page contains creation", async (t) => {
  const ui = await setup(t, { total: 11, readTags: () => ({ name: "Same" }) })
  await ui.click(ui.group())
  assert.equal(details(ui).length, 0)
  assert.equal(ui.one(".sp-content-wrapper").textContent, ui.element.no_tag_changes)
  await ui.click(pageButton(ui, 1))
  assert.deepEqual(changes(ui, "name"), [["/node/42/history/1", undefined, "Same"]])
})
