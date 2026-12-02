// Browser checks for the December 2026 meeting PRD (§10), against the dev server on :3200.
const { chromium } = require("/home/grega/.claude/skills/dev-browser/node_modules/playwright");
// Run: node browser-check.cjs, with the dev server on :3200 (see README.md). Screenshots go to ./shots.
const OUT = __dirname + "/shots";
require("fs").mkdirSync(OUT, { recursive: true });
const BASE = "http://localhost:3200";
const ADMIN = "http://admin.localhost:3200";
const results = [];
const ok = (name, pass, detail = "") => {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? " — " + detail : ""}`);
};

async function open(browser, url, width) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  const bad = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("response", (r) => {
    if (r.status() >= 400 && !r.url().includes("favicon")) bad.push(`${r.status()} ${r.url()}`);
  });
  const res = await page.goto(url, { waitUntil: "networkidle", timeout: 90000 });
  return { ctx, page, errors, bad, status: res.status() };
}
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

(async () => {
  const browser = await chromium.launch();

  // US-001: no "Šmarno" on /, /zupnija, /kontakt at 390 and 1440 px.
  for (const path of ["/", "/zupnija", "/kontakt"]) {
    for (const w of [390, 1440]) {
      const { ctx, page, errors, bad, status } = await open(browser, BASE + path, w);
      const text = await page.evaluate(() => document.body.innerText);
      ok(`US-001 ${path} @${w}: no »Šmarno«, 2xx, 0 console errors`, !text.includes("Šmarno") && status < 300 && errors.length === 0 && bad.length === 0, `status ${status}, errors ${errors.length}${errors[0] ? ": " + errors[0].slice(0, 120) : ""}, bad ${bad.join(", ")}`);
      await ctx.close();
    }
  }

  // US-004: every Mass row up to Sunday shows its church at 390 px, no overflow.
  {
    const { ctx, page, errors } = await open(browser, BASE + "/", 390);
    const rows = await page.evaluate(() =>
      [...document.querySelectorAll("[data-mass]")].map((el) => {
        const li = el.closest("li");
        return { text: el.textContent.trim(), church: (el.querySelector("[class*=ch]")?.textContent ?? "").trim(), fits: li.scrollWidth <= li.clientWidth };
      }),
    );
    const today = await page.evaluate(() => /Sveta maša danes ob 18\.00[\s\S]*Marijina cerkev/.test(document.body.innerText));
    ok("US-004 / @390: every week-tile Mass row has a church and fits", rows.length > 0 && rows.every((r) => r.church && r.fits), JSON.stringify(rows));
    ok("US-004 / @390: today's Mass names its church (Danes widget)", today);
    ok("US-004 / @390: page does not scroll sideways, 0 console errors", (await noHScroll(page)) && errors.length === 0, `errors ${errors.length}`);
    const advent = await page.evaluate(() => [...document.querySelectorAll("a")].some((a) => a.textContent.includes("Adventni koledar") && a.getAttribute("href") === "/koledar?sezona=advent"));
    ok("US-010 / : in Advent the homepage links the Advent calendar", advent);
    await ctx.close();
  }

  // US-003: /berila without the API key.
  {
    const { ctx, page, errors, status } = await open(browser, BASE + "/berila", 1440);
    const text = await page.evaluate(() => document.body.innerText);
    ok("US-003 /berila renders the day and the hozana link, 0 console errors", status === 200 && /hozana\.si/.test(text) && errors.length === 0, `saint line: ${/Svetnik dneva/.test(text)}, thought: ${/Misel dneva/.test(text)}, errors ${errors.length}`);
    await ctx.close();
  }

  // US-005: /daruj, no address inputs; Ana Novak + 20 updates the QR.
  for (const w of [390, 1440]) {
    const { ctx, page, errors } = await open(browser, BASE + "/daruj", w);
    const labels = await page.evaluate(() => [...document.querySelectorAll("label")].map((l) => l.textContent.trim()));
    const before = await page.evaluate(() => document.querySelector("figure svg")?.outerHTML.length + ":" + (document.querySelector("figure svg path")?.getAttribute("d") ?? "").slice(0, 80));
    await page.getByLabel("Ime plačnika").fill("Ana Novak");
    await page.getByLabel("Znesek").fill("20");
    await page.waitForTimeout(300);
    const after = await page.evaluate(() => document.querySelector("figure svg")?.outerHTML.length + ":" + (document.querySelector("figure svg path")?.getAttribute("d") ?? "").slice(0, 80));
    const aria = await page.evaluate(() => document.querySelector("figure [aria-label]")?.getAttribute("aria-label"));
    ok(`US-005 /daruj @${w}: »Ime plačnika«, no payer address inputs, QR changes, 0 console errors`, labels.includes("Ime plačnika") && !labels.some((l) => /Ulica plačnika|Pošta in kraj plačnika/.test(l)) && before !== after && errors.length === 0 && (await noHScroll(page)), `labels ${labels.join(" | ")}; qr label ${aria}`);
    await page.screenshot({ path: `${OUT}/daruj-${w}.png`, fullPage: true });
    await ctx.close();
  }

  // US-006: the subscribe form's two checkboxes; weekly only.
  {
    const { ctx, page, errors } = await open(browser, BASE + "/kontakt", 1440);
    const boxes = await page.evaluate(() => [...document.querySelectorAll("footer input[type=checkbox]")].map((b) => ({ label: b.closest("label").textContent.trim(), checked: b.checked })));
    ok("US-006 form: »Mesečna oznanila« (checked) and »Tedenska obvestila (vsako nedeljo)«", JSON.stringify(boxes) === JSON.stringify([{ label: "Mesečna oznanila", checked: true }, { label: "Tedenska obvestila (vsako nedeljo)", checked: false }]), JSON.stringify(boxes));
    const help = await page.evaluate(() => document.querySelector("footer form")?.innerText ?? "");
    ok("US-006 form copy no longer says only »enkrat mesečno«", !/enkrat mesečno/.test(help));
    await page.locator("footer input[name=monthly]").uncheck();
    const posted = [];
    page.on("response", (r) => r.request().method() === "POST" && posted.push(r.status()));
    await page.locator("footer input[name=email]").fill("brskalnik@example.com");
    await page.locator("footer input[name=weekly]").check();
    await page.locator("footer button[type=submit]").click();
    await page.waitForFunction(() => /poslali sporočilo s povezavo/.test(document.querySelector("footer form")?.innerText ?? ""), null, { timeout: 30000 });
    ok("US-006 subscribe weekly only: thank-you text, POST 2xx, 0 console errors", posted.length > 0 && posted.every((s) => s < 300) && errors.length === 0, `POST ${posted.join(",")}`);
    await ctx.close();
  }

  // US-010: /koledar at 390 and 1440.
  for (const w of [390, 1440]) {
    const { ctx, page, errors, bad } = await open(browser, BASE + "/koledar", w);
    const n = await page.evaluate(() => document.querySelectorAll("ul[data-month] > li").length);
    const months = await page.evaluate(() => [...document.querySelectorAll("ul[data-month]")].map((u) => u.getAttribute("data-month")));
    ok(`US-010 /koledar @${w}: 14 events, months in order, no sideways scroll, 0 console errors, 2xx`, n === 14 && months.join() === [...months].sort().join() && (await noHScroll(page)) && errors.length === 0 && bad.length === 0, `events ${n}, months ${months.join(" ")}, bad ${bad.join(", ")}`);
    await page.screenshot({ path: `${OUT}/koledar-${w}.png`, fullPage: true });
    if (w === 390) {
      await page.getByRole("link", { name: "Adventni koledar" }).click();
      await page.waitForURL(/sezona=advent/);
      await page.waitForLoadState("networkidle");
      const a = await page.evaluate(() => document.querySelectorAll("ul[data-month] > li").length);
      ok("US-010 the Advent filter shows 4", a === 4, `got ${a}`);
      await page.goto(BASE + "/koledar?leto=2025-26", { waitUntil: "networkidle" });
      await page.reload({ waitUntil: "networkidle" });
      const y = await page.evaluate(() => [document.querySelectorAll("ul[data-month] > li").length, document.body.innerText.includes("2025/26")]);
      ok("US-010 ?leto=2025-26 survives a refresh and shows 3", y[0] === 3 && y[1], JSON.stringify(y));
      const links = await page.evaluate(() => ({ ics: !!document.querySelector('a[href^="webcal://"][href$="/koledar.ics"]'), dogodki: !!document.querySelector('a[href="/dogodki"]') }));
      ok("US-010 links /koledar.ics and /dogodki", links.ics && links.dogodki, JSON.stringify(links));
    }
    await ctx.close();
  }

  // US-011/012/013: /zupnija at 390 and 1440.
  for (const w of [390, 1440]) {
    const { ctx, page, errors, bad } = await open(browser, BASE + "/zupnija", w);
    const t = await page.evaluate(() => document.body.innerText);
    const html = await page.content();
    ok(`US-011/012 /zupnija @${w}: old-site text, »Za otroke«, »Sveti in odbori«, 0 errors, 2xx, no sideways scroll`, t.includes("Po drugi svetovni vojni") && t.includes("April 2016") && t.includes("Za otroke") && t.includes("Sveti in odbori") && errors.length === 0 && bad.length === 0 && (await noHScroll(page)), `errors ${errors.length} bad ${bad.join(", ")}`);
    ok(`US-013 /zupnija @${w}: marija@example.com in no HTML`, !html.includes("marija@example.com"));
    await page.screenshot({ path: `${OUT}/zupnija-${w}.png`, fullPage: true });
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser, BASE + "/zupnija/skupine?kategorija=sveti", 1440);
    const n = await page.evaluate(() => document.querySelectorAll('main li.flex a[href^="/zupnija/skupine/"], li.flex > a[href^="/zupnija/skupine/"]').length);
    ok("US-012 /zupnija/skupine?kategorija=sveti shows the 2 councils", n === 2, `got ${n}`);
    await page.goto(BASE + "/zupnija/skupine/zupnijski-gospodarski-svet", { waitUntil: "networkidle" });
    const t = await page.evaluate(() => document.body.innerText);
    ok("US-012 ŽGS page lists members with roles; US-013 no hidden e-mail", t.includes("Marija Kos") && t.includes("predsednica") && !(await page.content()).includes("marija@example.com"));
    for (const p of ["/zupnija/duhovniki", "/kontakt"]) {
      await page.goto(BASE + p, { waitUntil: "networkidle" });
      ok(`US-013 ${p}: marija@example.com in no HTML`, !(await page.content()).includes("marija@example.com"));
    }
    await ctx.close();
  }

  // US-014: the request form doesn't offer sv. Tomaž; no Tomaž intention anywhere public.
  {
    const { ctx, page, errors } = await open(browser, BASE + "/masni-nameni/prosnja", 1440);
    const opts = await page.evaluate(() => [...document.querySelectorAll("select option")].map((o) => o.value));
    ok("US-014 /masni-nameni/prosnja does not offer sv-tomaz", !opts.includes("sv-tomaz") && opts.includes("sv-kriz") && errors.length === 0, opts.join(","));
    for (const p of ["/masni-nameni", "/masni-nameni?teden=2026-12-06", "/"]) {
      await page.goto(BASE + p, { waitUntil: "networkidle" });
      ok(`US-014 ${p}: no »Test Tomaž«`, !(await page.evaluate(() => document.body.innerText)).includes("Test Tomaž"));
    }
    await ctx.close();
  }

  // US-008: /verouk CTA and documents.
  {
    const { ctx, page, errors } = await open(browser, BASE + "/verouk", 1440);
    const r = await page.evaluate(() => ({ cta: [...document.querySelectorAll("a")].find((a) => a.textContent.trim() === "Vpis v verouk")?.getAttribute("href"), text: document.body.innerText }));
    ok("US-008 /verouk: »Vpis v verouk« → /verouk/vpis, no prijavnica, 9. razred in Pevska soba", r.cta === "/verouk/vpis" && !/Prijavnica/i.test(r.text) && r.text.includes("Pevska soba v župnišču") && errors.length === 0);
    await ctx.close();
  }

  // US-002: /oznanila still December.
  {
    const { ctx, page } = await open(browser, BASE + "/oznanila", 1440);
    const t = await page.evaluate(() => document.body.innerText);
    ok("US-002 /oznanila shows December, not January, before 27 December", t.includes("December 2026") && !t.includes("Januar 2027"));
    await ctx.close();
  }

  // US-016: sign up for Oratorij 2027.
  {
    const { ctx, page, errors } = await open(browser, BASE + "/dogodki/oratorij-2027-17", 1440);
    const posted = [];
    page.on("response", (r) => r.request().method() === "POST" && posted.push(r.status()));
    await page.getByLabel("Ime in priimek").fill("Ana Novak");
    await page.getByLabel("E-pošta").fill("ana@example.com");
    await page.getByLabel("Število oseb").fill("2");
    await page.locator("input[name=consent]").check();
    await page.getByRole("button", { name: "Prijavi se" }).click();
    await page.getByText("Hvala, prijava je oddana.").waitFor({ timeout: 30000 });
    ok("US-016 event signup: »Hvala, prijava je oddana.«, POST 2xx, 0 console errors", posted.length > 0 && posted.every((s) => s < 300) && errors.length === 0, `POST ${posted.join(",")} errors ${errors.join(" | ").slice(0, 200)}`);
    await ctx.close();
  }

  // Admin (DEV_ACTOR=blaz).
  {
    const { ctx, page, errors } = await open(browser, ADMIN + "/oznanila", 1440);
    ok("US-002 admin: January row »Objava: ned. 27. 12. 2026 ob 6.00«", (await page.evaluate(() => document.body.innerText)).includes("Objava: ned. 27. 12. 2026 ob 6.00"));
    await page.screenshot({ path: `${OUT}/admin-oznanila-1440.png`, fullPage: true });

    await page.goto(ADMIN + "/vsebina/settings", { waitUntil: "networkidle" });
    const sw = page.locator("#birma-letos");
    // Start from off (switching through the UI also expires the public cache).
    if (await sw.isChecked()) {
      await sw.click();
      await page.waitForTimeout(2500);
    }
    const was = await sw.isChecked();
    await page.waitForTimeout(4500); // the previous toast is gone
    await sw.click();
    await page.getByText(/^Shranjeno/).first().waitFor({ timeout: 30000 });
    await page.waitForFunction(() => document.querySelector("#birma-letos")?.checked === true, null, { timeout: 30000 }).catch(() => {});
    const on = await sw.isChecked();
    const birmaPublic = async () => {
      const q = await ctx.newPage();
      await q.goto(BASE + "/dogodki", { waitUntil: "networkidle" });
      const r = (await q.evaluate(() => document.body.innerText)).includes("Sveta birma");
      await q.close();
      return r;
    };
    const shownOn = await birmaPublic();
    await sw.click();
    await page.waitForTimeout(2500);
    const shownOff = await birmaPublic();
    ok("US-009 admin → Nastavitve: »Birma letos« toggles, toast »Shranjeno«; birma event shows only while on", was === false && on === true && shownOn && !shownOff && !(await sw.isChecked()), `on ${on} shownOn ${shownOn} shownOff ${shownOff}`);

    await page.goto(ADMIN + "/vsebina/person/person-marija-kos", { waitUntil: "networkidle" });
    const t = await page.evaluate(() => document.body.innerText);
    ok("US-013 admin person: »Javno: slika / e-pošta / telefon« switches", ["Javno: slika", "Javno: e-pošta", "Javno: telefon"].every((x) => t.includes(x)));

    await page.goto(ADMIN + "/sporocila", { waitUntil: "networkidle" });
    const inbox = await page.evaluate(() => document.body.innerText);
    ok("US-015/016 admin Sporočila: the signup and the newsletter notice are there", inbox.includes("Prijava na dogodek: Oratorij 2027") && inbox.includes("Prijava na obvestila"));
    await page.screenshot({ path: `${OUT}/admin-sporocila-1440.png`, fullPage: true });

    await page.goto(ADMIN + "/dogodki?dogodek=17", { waitUntil: "networkidle" });
    const ev = await page.evaluate(() => document.body.innerText);
    ok("US-016 admin event: the signups are shown (one per check run)", /\d+ prijav[aie]?\b/.test(ev) && ev.includes("Ana Novak"), ev.match(/\d+ prijav\w*[^\n]*/)?.[0]);
    await page.screenshot({ path: `${OUT}/admin-dogodek-1440.png`, fullPage: true });
    ok("admin pages: 0 console errors", errors.length === 0, errors.join(" | ").slice(0, 300));
    await ctx.close();
  }

  await browser.close();
  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(2);
});
