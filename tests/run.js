// Safety checks for Everyday Highlights. Run before every push:  node tests/run.js
// Needs Playwright with Chromium (npm i -D playwright && npx playwright install chromium).
// Serves the repo at /everyday-highlights/ (like GitHub Pages) and checks that saved data survives
// upgrades, wipes, two open windows, corrupt values and restores, plus the main screens.
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..");
const BASE = "/everyday-highlights/";
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".webmanifest": "application/manifest+json",
  ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".md": "text/plain" };
const FIX = (f) => path.join(__dirname, "fixtures", f);
const V1 = JSON.parse(fs.readFileSync(FIX("v1-localstorage.json"), "utf8"));

let failures = 0;
function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
  if (!ok) failures++;
}

function serve() {
  return new Promise((res) => {
    const srv = http.createServer((req, rsp) => {
      let p = decodeURIComponent(req.url.split("?")[0]);
      if (!p.startsWith(BASE)) { rsp.writeHead(404); rsp.end(); return; }
      p = p.slice(BASE.length) || "index.html";
      const file = path.join(ROOT, p);
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { rsp.writeHead(404); rsp.end(); return; }
      rsp.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" });
      fs.createReadStream(file).pipe(rsp);
    }).listen(0, () => res(srv));
  });
}

(async () => {
  const srv = await serve();
  const URL = `http://localhost:${srv.address().port}${BASE}`;
  const browser = await chromium.launch();
  const errors = [];
  async function fresh(opts = {}) {
    const ctx = await browser.newContext(Object.assign({ viewport: { width: 800, height: 1280 }, timezoneId: "Europe/Athens", serviceWorkers: "block" }, opts));
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(URL);
    return { ctx, page };
  }
  const ls = (page) => page.evaluate(() => Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)])));
  const waitMirror = (page) => page.waitForTimeout(900);
  async function addTask(page, day, text) {
    // open the given day of the shown month and save one task
    await page.locator(".day", { hasText: new RegExp(`^${day}$`) }).first().click();
    await page.fill(".ttext >> nth=0", text);
    await page.click("#saveBtn");
    await page.waitForTimeout(200);
  }
  async function gotoMonth(page, y, m) {
    await page.evaluate(([y, m]) => { location.hash = `day-${y}-${String(m).padStart(2, "0")}-01`; }, [y, m]);
    await page.waitForTimeout(150);
    await page.click("#dayBack"); await page.waitForTimeout(150);
  }

  // 1. Upgrade: data written by the first live version must come through untouched.
  {
    const { ctx, page } = await fresh();
    await page.evaluate((v1) => { localStorage.clear(); for (const k in v1) localStorage.setItem(k, v1[k]); }, V1);
    await page.reload(); await waitMirror(page);
    const after = await ls(page);
    for (const k of Object.keys(V1)) check(`upgrade keeps ${k} byte-for-byte`, after[k] === V1[k]);
    check("upgrade stamps data version 1", after.eh_version === "1");
    await gotoMonth(page, 2026, 12);
    check("upgrade shows Dec 5 as a task day", await page.locator(".day.has-tasks", { hasText: /^5$/ }).count() === 1);
    check("upgrade keeps own photo background", (await page.evaluate(() => document.getElementById("bg").style.backgroundImage)).includes("data:image/jpeg"));
    check("upgrade keeps chosen colour", (await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--ink").trim())) === "#8e44ad");
    await ctx.close();
  }

  // 2. Wipe of localStorage only: the device copy brings everything back.
  {
    const { ctx, page } = await fresh();
    await page.evaluate(() => localStorage.clear()); await page.reload(); await waitMirror(page);
    await addTask(page, 9, "Κολύμβηση"); await addTask(page, 12, "Χορός"); await waitMirror(page);
    await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("eh_")).forEach((k) => localStorage.removeItem(k)));
    await page.reload(); await waitMirror(page);
    const days = JSON.parse((await ls(page)).eh_days || "{}");
    check("wipe: tasks restored from device copy", Object.keys(days).length === 2, JSON.stringify(Object.keys(days)));
    check("wipe: recovery message shown", (await page.textContent("#toast")).length > 0 && await page.isVisible("#toast"));
    // 3. deleting everything on purpose must NOT bring tasks back
    for (const d of [9, 12]) {
      await page.locator(".day", { hasText: new RegExp(`^${d}$`) }).first().click();
      while (await page.locator(".ttext").first().inputValue()) { await page.click(".del >> nth=0"); }
      await page.click("#saveBtn"); await page.waitForTimeout(150);
    }
    await waitMirror(page); await page.reload(); await waitMirror(page);
    check("deleted tasks stay deleted", (await ls(page)).eh_days === "{}");
    await ctx.close();
  }

  // 4. Two windows saving different days keep both.
  {
    const { ctx, page } = await fresh();
    await page.evaluate(() => localStorage.clear()); await page.reload();
    const page2 = await ctx.newPage(); await page2.goto(URL); await page2.waitForTimeout(300);
    await addTask(page, 3, "Αγγλικά");
    await addTask(page2, 4, "Μπαλέτο");
    const days = JSON.parse((await ls(page)).eh_days);
    check("two windows: both days kept", Object.keys(days).length === 2, JSON.stringify(Object.keys(days)));
    check("two windows: first window sees the second's day", await page.locator(".day.has-tasks").count() === 2);
    await ctx.close();
  }

  // 5. A corrupt value is parked, not thrown away.
  {
    const { ctx, page } = await fresh();
    await page.evaluate(() => { localStorage.clear(); localStorage.setItem("eh_days", "{broken"); });
    await page.reload(); await page.waitForTimeout(300);
    await addTask(page, 6, "Ζωγραφική");
    const after = await ls(page);
    check("corrupt data kept in rescue key", after.eh_rescue_days === "{broken");
    check("app keeps working after corrupt data", JSON.parse(after.eh_days)[Object.keys(JSON.parse(after.eh_days))[0]][0].text === "Ζωγραφική");
    await ctx.close();
  }

  // 6. Restoring an old backup file (v1 format) keeps a copy of what was there before.
  {
    const { ctx, page } = await fresh();
    await page.evaluate(() => localStorage.clear()); await page.reload(); await waitMirror(page);
    await addTask(page, 7, "Θα αντικατασταθεί"); await waitMirror(page);
    await page.click("#lookBtn"); await page.click("#tabSafe");
    await page.setInputFiles("#restoreInput", FIX("v1-backup.json")); await page.waitForTimeout(200);
    await page.click("#cfYes"); await page.waitForTimeout(800);
    const days = JSON.parse((await ls(page)).eh_days);
    check("v1 backup file restores all days", Object.keys(days).length === 3);
    await page.click("#tabBg"); await page.click("#tabSafe"); await page.waitForTimeout(500);
    check("restore leaves a 'before' device copy to undo with", await page.locator(".autorow").count() >= 1);
    await ctx.close();
  }

  // 7. Main screens: save, unsaved-changes prompt, languages, month change.
  {
    const { ctx, page } = await fresh();
    await page.evaluate(() => localStorage.clear()); await page.reload();
    await page.locator(".day", { hasText: /^5$/ }).first().click();
    await page.fill(".ttext >> nth=0", "Πιάνο");
    await page.click("#dayBack");
    check("unsaved changes prompt appears", await page.isVisible("#dialog"));
    await page.click("#dlgSave"); await page.waitForTimeout(200);
    check("saving from the prompt marks the day as busy", await page.locator(".day.has-tasks").count() === 1);
    const before = await page.textContent("#monthTitle");
    await page.click("#nextBtn");
    check("next month arrow works", (await page.textContent("#monthTitle")) !== before);
    for (const [i, word] of [[1, "January"], [2, "Janvier"], [3, "Januar"], [4, "Enero"], [0, "Ιανουάριος"]]) {
      await page.click("#langBtn"); await page.locator("#langMenu button").nth(i).click(); await page.waitForTimeout(100);
      const title = await page.textContent("#monthTitle");
      check(`language ${word}`, title.startsWith(word) || title.includes("Ιανουάριος") === (word === "Ιανουάριος"), title);
    }
    await ctx.close();
  }

  // 8. Offline: after one visit the app opens without internet (service worker on).
  {
    const { ctx, page } = await fresh({ serviceWorkers: "allow" });
    await page.waitForTimeout(1500); await page.reload(); await page.waitForTimeout(1200);
    await ctx.setOffline(true); await page.reload(); await page.waitForTimeout(800);
    check("opens offline", await page.isVisible("#calView"));
    await ctx.close();
  }

  // 9. Data upgraded by a NEWER app version: this (older) code must not write over it.
  {
    const { ctx, page } = await fresh();
    await page.evaluate((v1) => { localStorage.clear(); for (const k in v1) localStorage.setItem(k, v1[k]); localStorage.setItem("eh_version", "2"); }, V1);
    await page.reload(); await page.waitForTimeout(1500);
    await gotoMonth(page, 2026, 12);
    await addTask(page, 20, "Δεν πρέπει να γραφτεί");
    await page.waitForTimeout(800);
    const after = await ls(page);
    check("newer data: tasks not overwritten", after.eh_days === V1.eh_days);
    check("newer data: version not lowered", after.eh_version === "2");
    check("newer data: asks to reopen the app", await page.isVisible("#toast"));
    await ctx.close();
  }

  // 10. Unreadable tasks value: recovered from the device copy, original kept in a rescue key.
  {
    const { ctx, page } = await fresh();
    await page.evaluate(() => localStorage.clear()); await page.reload(); await waitMirror(page);
    await addTask(page, 14, "Θέατρο"); await waitMirror(page);
    await page.evaluate(() => localStorage.setItem("eh_days", "{broken"));
    await page.reload(); await waitMirror(page);
    const after = await ls(page);
    let ok = false; try { ok = Object.values(JSON.parse(after.eh_days)).flat().some((x) => x.text === "Θέατρο"); } catch (e) { ok = false; }
    check("unreadable data: tasks recovered from device copy", ok);
    check("unreadable data: original kept in rescue key", after.eh_rescue_days === "{broken");
    await ctx.close();
  }

  // 11. Something removes the keys while the app is open: the open window puts them back.
  {
    const { ctx, page } = await fresh();
    await page.evaluate(() => localStorage.clear()); await page.reload();
    await addTask(page, 15, "Βιβλίο");
    const page2 = await ctx.newPage(); await page2.goto(URL); await page2.waitForTimeout(300);
    await page2.evaluate(() => localStorage.removeItem("eh_days"));
    await page.waitForTimeout(300);
    const after = await ls(page);
    check("removed while open: open window restores the tasks", (after.eh_days || "").includes("Βιβλίο"));
    await ctx.close();
  }

  // 12. Voice typing (stubbed recogniser: headless Chromium has no speech service) and no placeholder text.
  {
    const ctx = await browser.newContext({ viewport: { width: 800, height: 1280 }, serviceWorkers: "block" });
    await ctx.addInitScript(() => {
      window.__micLang = null;
      window.SpeechRecognition = window.webkitSpeechRecognition = class {
        start() {
          window.__micLang = this.lang;
          // Android Chrome style: an interim result, then the final one repeating earlier text
          setTimeout(() => this.onresult && this.onresult({ results: [[{ transcript: "μάθημα" }]] }), 30);
          setTimeout(() => this.onresult && this.onresult({ results: [[{ transcript: "μάθημα πιάνου" }]] }), 60);
          setTimeout(() => this.onend && this.onend(), 90);
        }
        stop() { setTimeout(() => this.onend && this.onend(), 0); }
      };
    });
    const page = await ctx.newPage(); page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(URL); await page.evaluate(() => localStorage.clear()); await page.reload();
    await page.locator(".day", { hasText: /^11$/ }).first().click();
    check("no example text in the task field", (await page.getAttribute(".ttext >> nth=0", "placeholder")) == null);
    check("microphone button shown", await page.isVisible(".mic >> nth=0"));
    await page.click(".mic >> nth=0"); await page.waitForTimeout(250);
    check("voice typing fills the task", (await page.inputValue(".ttext >> nth=0")) === "Μάθημα πιάνου", await page.inputValue(".ttext >> nth=0"));
    check("voice typing uses the app language", (await page.evaluate(() => window.__micLang)) === "el-GR");
    check("mic stops listening after speech", !(await page.locator(".mic.listening").count()));
    await page.click("#saveBtn"); await page.waitForTimeout(200);
    check("dictated task is saved", (await ls(page)).eh_days.includes("Μάθημα πιάνου"));
    await ctx.close();
  }

  // 13. AI microphone: key typed on the device, OpenRouter answer stubbed, task added to the right day.
  {
    const ctx = await browser.newContext({ viewport: { width: 800, height: 1280 }, timezoneId: "Europe/Athens", serviceWorkers: "block", acceptDownloads: true });
    await ctx.addInitScript(() => {
      window.SpeechRecognition = window.webkitSpeechRecognition = class {
        start() {
          setTimeout(() => this.onresult && this.onresult({ results: [[{ transcript: "στις 2 Ιανουαρίου έχω να πάω στο πάρτι της φίλης μου της Μαρίας ώρα 2" }]] }), 30);
          setTimeout(() => this.onend && this.onend(), 60);
        }
        stop() { setTimeout(() => this.onend && this.onend(), 0); }
      };
    });
    const page = await ctx.newPage(); page.on("pageerror", (e) => errors.push(e.message));
    const calls = [];
    let reply = { status: 200, body: { choices: [{ message: { content: '```json\n{"tasks":[{"date":"2030-01-02","time":"14:00","text":"πάρτι της φίλης μου της Μαρίας"}]}\n```' } }] } };
    const MODELS = { data: [
      { id: "anthropic/claude-haiku-5.5", name: "Anthropic: Claude Haiku 5.5", created: 3, pricing: { prompt: "0.0000001", completion: "0.0000005" }, architecture: { output_modalities: ["text"] } },
      { id: "google/gemini-9-test", name: "Google: Gemini 9 Test", created: 5, pricing: { prompt: "0.000001", completion: "0.000002" }, architecture: { output_modalities: ["text"] } },
      { id: "google/gemini-9-image", name: "Google: Gemini 9 Image", created: 4, pricing: { prompt: "0.000001", completion: "0.000002" }, architecture: { output_modalities: ["image", "text"] } },
      { id: "openai/gpt-9-luna", name: "OpenAI: GPT-9 Luna", created: 6, pricing: { prompt: "0.0000001", completion: "0.0000005" }, architecture: { output_modalities: ["text"] } },
      { id: "meta/llama-9", name: "Meta: Llama 9", created: 7, pricing: { prompt: "0", completion: "0" }, architecture: { output_modalities: ["text"] } },
    ] };
    await page.route("https://openrouter.ai/**", async (route) => {
      const req = route.request();
      if (req.url().endsWith("/api/v1/models")) { await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(MODELS) }); return; }
      calls.push({ auth: req.headers()["authorization"], body: JSON.parse(req.postData() || "{}") });
      await route.fulfill({ status: reply.status, contentType: "application/json", body: typeof reply.body === "string" ? reply.body : JSON.stringify(reply.body) });
    });
    await page.goto(URL); await page.evaluate(() => localStorage.clear()); await page.reload();
    await page.evaluate(() => { location.hash = "day-2030-01-02"; });
    await page.fill(".ttext >> nth=0", "Πιάνο"); await page.click("#saveBtn"); await page.waitForTimeout(200);

    check("AI mic shown on the home screen", await page.isVisible("#aiBtn"));
    await page.click("#aiBtn");
    check("AI mic without a key asks for the key first", await page.isVisible("#aiKeyInput"));
    check("no request sent without a key", calls.length === 0);
    await page.waitForTimeout(300);
    const groups = await page.$$eval("#aiModelSel optgroup", (gs) => gs.map((g) => [g.label, [...g.querySelectorAll("option")].map((o) => o.value)]));
    const ids = groups.flatMap((g) => g[1]);
    check("model list has Anthropic, Google and OpenAI groups", groups.length === 3 && /Anthropic/.test(groups[0][0]) && /Google/.test(groups[1][0]) && /OpenAI/.test(groups[2][0]), JSON.stringify(groups.map((g) => g[0])));
    check("model list: tested picks plus live text models only", ids.includes("google/gemini-3.5-flash-lite") && ids.includes("openai/gpt-6-luna") && ids.includes("google/gemini-9-test") && ids.includes("openai/gpt-9-luna") && !ids.includes("google/gemini-9-image") && !ids.includes("meta/llama-9"));
    check("model list starts on the current model", (await page.inputValue("#aiModelSel")) === "anthropic/claude-opus-5.5");
    await page.fill("#aiKeyInput", "sk-or-v1-test-key-123456");
    await page.click("#aiKeySave");
    await page.waitForSelector("#aiResultStage:not([hidden])", { timeout: 5000 }).catch(() => {});
    check("speech goes to OpenRouter by itself", calls.length === 1);
    const c = calls[0] || { body: {} };
    check("request carries the key and the model", c.auth === "Bearer sk-or-v1-test-key-123456" && c.body.model === "anthropic/claude-opus-5.5", c.auth + " " + c.body.model);
    const msgs = JSON.stringify(c.body.messages || []);
    check("request has today's date and the spoken sentence", msgs.includes(await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; })) && msgs.includes("πάρτι της φίλης μου της Μαρίας ώρα 2"));
    check("no temperature in the request", !("temperature" in c.body));
    check("confirmation card shows the date and time", (await page.textContent("#aiList")).includes("2030") && (await page.inputValue("#aiList input[type=time]")) === "14:00");
    await page.click("#aiAdd"); await page.waitForTimeout(250);
    const days = JSON.parse((await ls(page)).eh_days);
    const jan2 = days["2030-01-02"] || [];
    check("AI task added to 2 January with its time, old task kept", jan2.length === 2 && jan2[0].time === "14:00" && jan2[0].text === "Πάρτι της φίλης μου της Μαρίας" && jan2[1].text === "Πιάνο", JSON.stringify(jan2));
    check("calendar jumps to January 2030", (await page.textContent("#monthTitle")).includes("2030"));

    // errors: bad JSON, wrong key, cancel -> nothing saved
    const before = (await ls(page)).eh_days;
    for (const [name, r] of [["bad answer", { status: 200, body: { choices: [{ message: { content: "Sorry, I can't." } }] } }], ["wrong key", { status: 401, body: { error: { code: 401, message: "No auth" } } }]]) {
      reply = r;
      await page.click("#aiBtn"); await page.waitForTimeout(400);
      check(`AI ${name}: back to talking, nothing saved`, await page.isVisible("#aiTalkStage") && (await ls(page)).eh_days === before);
      await page.click("#aiCancel");
    }
    reply = { status: 200, body: { choices: [{ message: { content: '{"tasks":[{"date":"2030-01-05","time":"","text":"Κάτι"}]}' } }] } };
    await page.click("#aiBtn"); await page.waitForSelector("#aiResultStage:not([hidden])", { timeout: 5000 }).catch(() => {});
    await page.click("#aiCancel2"); await page.waitForTimeout(200);
    check("AI cancel saves nothing", (await ls(page)).eh_days === before && await page.isHidden("#aiModal"));

    // the key never leaves the device: not in the backup file, not in the device copies
    await page.waitForTimeout(900);
    await page.click("#lookBtn"); await page.click("#tabSafe");
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#downloadBtn")]);
    const file = fs.readFileSync(await dl.path(), "utf8");
    check("backup file has the tasks but not the AI key", file.includes("Μαρίας") && !file.includes("sk-or-v1-test"));
    const idb = await page.evaluate(() => new Promise((res) => {
      const rq = indexedDB.open("everyday-highlights-safe");
      rq.onsuccess = () => { const tx = rq.result.transaction("kv").objectStore("kv").getAll(); tx.onsuccess = () => res(JSON.stringify(tx.result)); };
      rq.onerror = () => res("");
    }));
    check("device copies do not hold the AI key", idb.includes("Μαρίας") && !idb.includes("sk-or-v1-test"));
    check("AI key status shown in Backup tab", (await page.textContent("#aiSafeLine")).includes("✓"));
    await page.click("#aiKeyBtn");
    await page.selectOption("#aiModelSel", "__other"); await page.fill("#aiModelInput", "luna"); await page.click("#aiKeySave");
    check("unknown model name is refused with a message", await page.isVisible("#aiModelInput") && (await page.getAttribute("#aiModelNote", "class")).includes("bad") && !(await ls(page)).eh_aiModel?.includes("luna"));
    await page.selectOption("#aiModelSel", "google/gemini-3.5-flash-lite"); await page.click("#aiKeySave"); await page.waitForTimeout(150);
    check("picking a Google model saves it, key kept", JSON.parse((await ls(page)).eh_aiModel) === "google/gemini-3.5-flash-lite" && JSON.parse((await ls(page)).eh_aiKey) === "sk-or-v1-test-key-123456");
    await page.click("#aiKeyDel");
    check("AI key can be deleted", JSON.parse((await ls(page)).eh_aiKey) === "");
    await ctx.close();
  }

  // 14. Days with tasks: a darker shade of the letter colour, not red.
  {
    const { ctx, page } = await fresh();
    await page.evaluate(() => { localStorage.clear(); localStorage.setItem("eh_settings", JSON.stringify({ bg: "d-roses", ink: "#b07cd8", lang: "el" })); });
    await page.reload();
    await addTask(page, 10, "Χορός");
    const [ink, busy] = await page.evaluate(() => [getComputedStyle(document.querySelector(".day:not(.has-tasks)")).color, getComputedStyle(document.querySelector(".day.has-tasks")).color]);
    const hsl = (rgb) => { const [r, g, b] = rgb.match(/\d+/g).map((v) => v / 255); const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let h = 0; const d = mx - mn;
      if (d) { h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; } return [h, l * 100]; };
    const [hi, li] = hsl(ink), [hb, lb] = hsl(busy);
    check("lilac letters: task days are dark purple", lb < li - 20 && Math.abs(hb - hi) < 15 && hb > 250 && hb < 300, `${ink} -> ${busy}`);
    await ctx.close();
  }

  check("no page errors", errors.length === 0, errors.join(" | "));
  await browser.close(); srv.close();
  console.log(failures ? `\n${failures} check(s) failed — do not push.` : "\nAll checks passed.");
  process.exit(failures ? 1 : 0);
})();
