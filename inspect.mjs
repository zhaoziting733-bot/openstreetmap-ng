import assert from "node:assert/strict"
import { test } from "node:test"
import { setup } from "./harness.mjs"

test("Trace a node, a deleted edit, a reversed way and a relation, then close the diff", async (t) => {
  const ui = await setup(t)
  const url = ui.w.location.href
  function summarize(step) {
    const option = ui.one("select")?.selectedOptions[0]?.textContent
    const side = ui.one("button[aria-pressed=true]")?.textContent
    const features = ui
      .features()
      .map((f) =>
        [
          f.geometry.type,
          f.properties.id,
          ...(f.geometry.type === "Point" ? f.geometry.coordinates : []),
        ].join(" "),
      )
    assert.equal(ui.w.location.href, url)
    console.log(
      [
        step,
        option ?? "Overview",
        side ?? "—",
        "GetDiff calls " + ui.diffRequests().length,
        features.join(" + ") || "No geometry",
        ui.w.location.pathname,
      ].join(" | "),
    )
  }
  summarize("Initial")
  await ui.click(ui.button("Open changeset diff"))
  await ui.waitFor(() => ui.features()[0]?.geometry.type === "Point")
  summarize("Opened")
  await ui.click(ui.button("Before"))
  summarize("Before")
  await ui.click(ui.button("After"))
  summarize("After")
  await ui.choose(3)
  await ui.waitFor(() => ui.features()[0]?.properties.id === "20")
  summarize("Deleted")
  await ui.choose(5)
  await ui.waitFor(() => ui.features()[0]?.geometry.type === "LineString")
  summarize("Reversed")
  await ui.choose(6)
  await ui.waitFor(() => ui.one('th[scope="row"]') && ui.features().length === 0)
  summarize("Members only")
  await ui.click(ui.button("Close diff"))
  await ui.waitFor(() => ui.features()[0]?.properties.type === "changeset")
  summarize("Closed")
  assert.equal(ui.diffRequests().length, 4)
})
