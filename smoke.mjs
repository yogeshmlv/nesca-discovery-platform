import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(process.env.BASE_URL || "http://127.0.0.1:3000");
  await p.getByText("Pharmacies", { exact: true }).click();
  await p.getByLabel("Location", { exact: true }).fill("Bengaluru");
  await p.locator(".option,p[role=alert]").first().waitFor();
  if (await p.locator(".option").count()) {
    await p.locator(".option").first().click();
    await p.locator(".business button").first().click();
    await p.locator("dialog").waitFor();
    await p.keyboard.press("Escape");
    console.log("Businesses", await p.locator(".business").count());
    await p.locator(".pin").first().waitFor();
    const before = await p.locator(".business b").first().innerText();
    await p.getByText("Cafés",{exact:true}).click();
    await p.waitForFunction(old=>{const t=document.querySelector(".business b")?.textContent;return t&&t!==old},before);
    await p.getByLabel("Location",{exact:true}).fill("Chennai");
    await p.locator(".option").first().click();
    await p.locator(".business").first().waitFor();
    console.log("Map, category and location changes OK");
  } else throw Error(await p.locator("p[role=alert]").innerText());
  await p.getByText("Discover", { exact: true }).click();
  await p.locator(".post").first().waitFor();
  console.log(
    "Posts",
    await p.locator(".post").count(),
    await p.locator("section p").allTextContents(),
  );
  for(const platform of ["YouTube","DEV","Hacker News"]){
    await p.getByRole("button",{name:platform,exact:true}).click();
    assert((await p.locator(".post small").first().innerText()).includes(platform));
  }
  await p.getByLabel("Bookmark", { exact: true }).first().click();
  await p.getByText("Saved 1").click();
  assert.equal(await p.locator(".post").count(), 1);
  const updated=p.waitForResponse(r=>r.url().includes("feed?q=Python"));
  await p.getByText("#Python").click();
  await updated;
  await p.locator(".post").first().waitFor();
  assert(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  assert.deepEqual(errors, []);
  console.log("Search, bookmarks, mobile width OK");
} finally {
  await browser.close();
}

