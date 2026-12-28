// Print a compact trace of requests and the corresponding DOM after each user action.
import { test } from "node:test"
import { setup } from "./harness.mjs"

test("Replay page-size changes and grouped tag history", async (t) => {
  const ui = await setup(t, { storage: { tagsDiff: "false" } })
  const print = (action) => {
    const req = ui.requests.at(-1)
    const versions = ui.versions()
    const groups = ui.all("summary").map((s) => s.textContent)
    console.log(
      action,
      ui.w.location.pathname + ui.w.location.search,
      "size=" + req.pageSize,
      "page=" + req.state.requestedPage,
      "tagsDiff=" + req.tagsDiff,
      versions.length ? "versions=" + versions[0] + ".." + versions.at(-1) : groups.join(", "),
    )
  }
  print("Load")
  await ui.change(25)
  print("Select 25")
  await ui.click(ui.all("nav button").at(-1))
  print("Next page")
  await ui.change(50)
  print("Select 50")
  await ui.click(ui.group())
  print("Group by tag")
  await ui.click(ui.group())
  print("Show versions")
  await ui.change(10)
  print("Select 10")
})
