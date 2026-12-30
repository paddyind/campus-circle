#!/usr/bin/env node
/**
 * Records the tour videos from the real screens, with made-up people (seed.sql).
 *
 *   infra/scripts/docker-manage.sh dev          # the web app on http://localhost:3100
 *   infra/demo/stack.sh up                      # private demo backend, never the real data
 *   npm i --no-save playwright                  # once, or set PLAYWRIGHT_PATH to an existing install
 *   node infra/demo/record.mjs [overview joining parent interschool admin]
 *   infra/demo/stack.sh down
 *
 * The app's API calls are sent to the demo backend, whatever address it was built with.
 * Writes frontend/public/videos/<name>.mp4 and .jpg (poster). Needs Docker for the mp4 conversion.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, renameSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(HERE, "../../frontend/public/videos");
const APP = "http://localhost:3100";
const REAL_API = /^http:\/\/[^/]+:3101\//;
const DEMO_API = "http://localhost:3191/";
const FFMPEG = "jrottenberg/ffmpeg:6.1-ubuntu";

const pw = await import(process.env.PLAYWRIGHT_PATH || "playwright");
const chromium = pw.chromium || pw.default.chromium;

const LAYOUT = {
  phone: { w: 390, h: 672 },
  wide: { w: 1200, h: 584 },
};

const stage = (layout, title) => `<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box}body{margin:0;width:1280px;height:720px;overflow:hidden;color:#fff;font-family:-apple-system,Segoe UI,Roboto,sans-serif;
background:linear-gradient(135deg,#3730a3,#6d28d9 60%,#9333ea);display:flex;align-items:center}
body.phone{gap:72px;padding:0 90px}body.wide{flex-direction:column;justify-content:space-between;padding:18px 40px 20px}
.frame{flex:none;background:#0f0f1a;box-shadow:0 20px 60px rgba(0,0,0,.45);overflow:hidden}
.phone .frame{padding:10px;border-radius:34px}.phone iframe{border-radius:25px}.wide .frame{border-radius:14px}
iframe{display:block;border:0;background:#fff;width:${LAYOUT[layout].w}px;height:${LAYOUT[layout].h}px}
.brand{font-size:20px;font-weight:700;opacity:.9}.title{font-size:44px;font-weight:800;line-height:1.15;margin:10px 0 44px}
.step{font-weight:700}.note{opacity:.9}
.phone .step{font-size:32px;line-height:1.25;min-height:84px}.phone .note{font-size:21px;line-height:1.4;margin-top:12px;min-height:90px}
.wide .side{width:100%;height:84px;display:flex;flex-direction:column;justify-content:center;text-align:center}
.wide .brand,.wide .title{display:none}.wide .step{font-size:28px}.wide .note{font-size:19px;margin-top:4px}
#card{position:absolute;inset:0;pointer-events:none;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;
background:linear-gradient(135deg,#3730a3,#6d28d9 60%,#9333ea);transition:opacity .5s}
#card h1{font-size:60px;margin:0 0 14px}#card p{font-size:26px;opacity:.9;margin:0;max-width:900px;line-height:1.4}
</style><body class="${layout}"><div class="frame"><iframe id="app" src="${APP}/"></iframe></div>
<div class="side"><div class="brand">CampusCircle</div><div class="title">${title}</div><div class="step" id="step"></div><div class="note" id="note"></div></div>
<div id="card"></div></body>`;

/** Everything a scenario needs: `s.say(step, note)`, `s.tap(locator)`, `s.f` (the app's frame). */
class Scene {
  constructor(page, frame) { this.page = page; this.f = frame; }
  wait(ms) { return this.page.waitForTimeout(ms); }
  async say(step, note = "", ms = 1600) {
    await this.page.evaluate(([a, b]) => { step.textContent = a; note.textContent = b; }, [step, note]);
    await this.wait(ms);
  }
  async card(title, text, ms = 3500) {
    await this.page.evaluate(([a, b]) => {
      card.replaceChildren(Object.assign(document.createElement("h1"), { textContent: a }), Object.assign(document.createElement("p"), { textContent: b }));
      card.style.opacity = 1;
    }, [title, text]);
    await this.wait(ms);
  }
  async uncover() { await this.page.evaluate(() => { card.style.opacity = 0; }); await this.wait(700); }
  async tap(locator, after = 1200) {
    await locator.waitFor({ timeout: 20000 });
    await locator.evaluate((e) => e.scrollIntoView({ block: "center", behavior: "smooth" }));
    await this.wait(700);
    await locator.click();
    await this.wait(after);
  }
  async type(locator, text) { await locator.click(); await locator.pressSequentially(text, { delay: 45 }); await this.wait(300); }
  /** The control under a visible label (the app's forms don't link the two). */
  field(label) { return this.f.locator("div", { has: this.f.locator("> label", { hasText: label }) }).last().locator("input, select, textarea").first(); }
  button(name, exact = false) { return this.f.getByRole("button", { name, exact }).first(); }
  link(name, exact = false) { return this.f.getByRole("link", { name, exact }).first(); }
  async scroll(y, ms = 1500) { await this.f.evaluate((top) => window.scrollTo({ top, behavior: "smooth" }), y); await this.wait(ms); }
  async open(path) {
    await this.f.evaluate((p) => { window.history.pushState({}, "", p); window.dispatchEvent(new PopStateEvent("popstate")); }, path);
    await this.wait(1200);
  }
  async signIn(email) {
    await this.open("/login");
    await this.type(this.f.locator("#email"), email);
    await this.type(this.f.locator("#password"), "demo-only");
    await this.tap(this.button("Sign in", true), 0);
    await this.f.waitForURL(/dashboard/, { timeout: 20000 });
    await this.wait(1200);
  }
}

const inDays = (days, time) => {
  const d = new Date(Date.now() + days * 864e5);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}T${time}`;
};

const VIDEOS = {
  overview: {
    layout: "phone", title: "What is CampusCircle?",
    async run(s) {
      await s.card("CampusCircle", "One place for a school's events: parents, students and organizers together.");
      await s.uncover();
      await s.say("Private to your school", "Visitors see the welcome page. Events open only after you log in.", 2600);
      await s.signIn("meera@example.com");
      await s.say("Your own dashboard", "Everything you have signed up for, in one place.", 3000);
      await s.open("/events");
      await s.say("All upcoming events", "Dates, places and how many seats are taken.", 1500);
      await s.scroll(500); await s.scroll(1000, 1800);
      await s.scroll(0, 900);
      await s.say("See them on a calendar", "Switch between list and calendar any time.", 600);
      await s.tap(s.button("Calendar", true), 3000);
      await s.open("/events/bbbbbbbb-0000-4000-8000-000000000001");
      await s.say("Details for every event", "Schedule, venue, seats, and files from the organizer.", 3000);
      await s.scroll(500, 2500);
      await s.say("Works on phone and computer", "The same account everywhere.", 2500);
      await s.card("See it in action", "Next: how a parent registers a child, and how a school runs an event.");
    },
  },
  parent: {
    layout: "phone", title: "For parents",
    async run(s) {
      await s.card("For parents", "Register your child for a school event in under a minute.", 3000);
      await s.uncover();
      await s.say("Log in", "With your email and password.", 600);
      await s.signIn("meera@example.com");
      await s.open("/events");
      await s.say("Find an event", "Pick one that suits your child.", 1800);
      await s.scroll(420, 1200);
      await s.tap(s.f.locator('a[href="/events/bbbbbbbb-0000-4000-8000-000000000002"]').first(), 1000);
      await s.say("Read the details", "Date, time, venue and free seats.", 2600);
      await s.tap(s.button(/Register/), 1200);
      await s.say("Choose the child", "All children the school has approved.", 1500);
      await s.tap(s.button(/Aarav Nair/), 1800);
      await s.button(/Cancel Aarav/).waitFor({ timeout: 20000 });
      await s.f.getByText("Registration Status").evaluate((e) => e.scrollIntoView({ block: "center", behavior: "smooth" }));
      await s.wait(700);
      await s.say("Registered!", "Plans changed? Cancel here until the organizer's deadline.", 3500);
      await s.open("/my-events");
      await s.say("My Events", "Every registration for your children, in one list.", 3500);
      await s.card("That's it", "Your child is on the list, and the organizer can see it.", 3000);
    },
  },
  joining: {
    layout: "phone", title: "Joining your school",
    async run(s) {
      const label = (text) => s.f.getByLabel(text, { exact: true });
      await s.card("Joining your school", "Sign up with the school's code. The school approves you.", 3000);
      await s.uncover();
      await s.open("/register/parent");
      await s.say("Enter the join code", "You get it from your school.", 900);
      await s.type(label("Join code"), "DEMQ2345");
      await s.f.getByText("You are joining").waitFor();
      await s.say("Your details", "So the school knows who you are.", 600);
      await s.type(label("Full name"), "Anil Kumar");
      await s.type(label("Email"), `anil${Date.now() % 1000}@example.com`);
      await s.type(label("Phone"), "555-0177");
      await s.type(label("Password"), "demo-only");
      await s.type(label("Repeat password"), "demo-only");
      await s.tap(s.button("Sign up", true), 0);
      await s.button("Add a child under 14").waitFor({ timeout: 20000 });
      await s.say("Now the school checks", "Until then you can't see any events.", 2800);
      await s.say("Add your children", "Under 14 they don't need their own login.", 600);
      await s.tap(s.button("Add a child under 14"), 700);
      await s.type(label("Full name"), "Tia Kumar");
      await label("Date of birth").fill("2017-02-01");
      await label("School").selectOption({ index: 1 });
      await label("Grade").selectOption({ index: 3 });
      await s.wait(900);
      await s.tap(s.button("Add child", true), 2500);
      await s.card("Meanwhile, at the school", "The admin sees who is waiting.", 2500);
      await s.f.evaluate(() => localStorage.clear());
      await s.f.goto(APP);
      await s.signIn("priya@example.com");
      await s.open("/admin/approvals");
      const person = (name) => s.f.locator("article", { has: s.f.getByRole("heading", { name }) });
      await person("Anil Kumar").waitFor({ timeout: 20000 });
      await person("Anil Kumar").evaluate((e) => e.scrollIntoView({ block: "start" }));
      await s.say("The admin checks", "", 0);
      await s.uncover();
      await s.say("The admin checks", "In person or by phone. The app notes what was checked, not copies of documents.", 2500);
      await s.tap(person("Anil Kumar").getByLabel("School ID seen"), 900);
      await s.tap(person("Anil Kumar").getByRole("button", { name: "Approve", exact: true }), 1200);
      await person("Tia Kumar").evaluate((e) => e.scrollIntoView({ block: "start", behavior: "smooth" }));
      await s.wait(900);
      await s.say("Then the child", "Age, school and grade are shown.", 1800);
      await s.tap(person("Tia Kumar").getByLabel("Grade confirmed with the school"), 900);
      await s.tap(person("Tia Kumar").getByRole("button", { name: "Approve", exact: true }), 0);
      await s.scroll(0, 1500);
      await s.card("Welcome!", "Now the family sees the events and can register.", 3000);
    },
  },
  interschool: {
    layout: "phone", title: "Another school's event",
    async run(s) {
      const label = (text) => s.f.getByLabel(text, { exact: true });
      await s.card("Taking part in another school's event", "Schools can open a competition to children from other schools.", 3200);
      await s.uncover();
      await s.open("/open-events");
      await s.f.getByText("Inter-School Quiz").waitFor();
      await s.say("Open events", "Anyone can read the short notice. No login needed.", 2800);
      await s.tap(s.link("Details and apply"), 1500);
      await s.say("Who can apply", "Age, grade, places for each school and the deadline.", 3200);
      await s.tap(s.link("Make a guest account"), 900);
      await s.say("A guest account", "For schools that don't use CampusCircle. Otherwise just log in.", 700);
      await s.type(label("Your full name"), "Olga Reyes");
      await s.type(label("Email"), `olga${Date.now() % 1000}@example.com`);
      await s.type(label("Phone"), "555-0188");
      await s.type(label("Password"), "demo-only");
      await s.type(label("Repeat password"), "demo-only");
      await s.tap(s.button("Sign up", true), 0);
      await label("Full name of the participant").waitFor({ timeout: 20000 });
      await s.say("Apply for your child", "Under 18, a parent has to do this.", 500);
      await s.type(label("Full name of the participant"), "Mia Reyes");
      await label("Date of birth").fill(`${new Date().getFullYear() - 10}-02-01`);
      await s.type(label("School"), "Hill View School");
      await label("Grade").selectOption("5");
      await s.tap(s.f.getByLabel("I am the parent"), 500);
      await s.say("You see what is sent", "Only this school gets it.", 500);
      await s.tap(s.f.getByLabel(/^Send this to/), 900);
      await s.tap(s.button("Apply", true), 0);
      await s.f.getByText("Sent. The organizer").waitFor({ timeout: 20000 });
      await s.say("Sent", "Now the organizer checks it.", 2600);
      const guest = await s.f.evaluate(() => JSON.stringify(localStorage));
      await s.card("Meanwhile, at the host school", "The organizer sees who applied.", 2200);
      await s.f.evaluate(() => localStorage.clear());
      await s.f.goto(APP);
      await s.signIn("priya@example.com");
      await s.open("/admin/applications");
      const mia = s.f.locator("article", { has: s.f.getByRole("heading", { name: "Mia Reyes" }) });
      await mia.waitFor({ timeout: 20000 });
      await mia.evaluate((e) => e.scrollIntoView({ block: "start" }));
      await s.say("The organizer checks", "The app checks age, grade and places. The rest is checked by phone or in person.", 0);
      await s.uncover();
      await s.wait(2600);
      await s.tap(mia.getByLabel("School ID seen"), 600);
      await s.tap(mia.getByLabel("Age proof seen"), 600);
      await s.tap(mia.getByRole("button", { name: "Approve", exact: true }), 900);
      await s.card("Back to the parent", "", 1200);
      await s.f.evaluate((saved) => { localStorage.clear(); Object.entries(JSON.parse(saved)).forEach(([k, v]) => localStorage.setItem(k, v)); }, guest);
      await s.f.goto(`${APP}/my-applications`);
      await s.f.getByText("Three rounds").waitFor({ timeout: 20000 });
      await s.say("Approved!", "Now the details and files of this event are there. Nothing else of the school.", 0);
      await s.uncover();
      await s.wait(4000);
      await s.card("See you at the quiz", "Each school's people and other events stay private.", 3000);
    },
  },
  admin: {
    layout: "wide", title: "For schools",
    async run(s) {
      await s.card("For schools", "Create an event, share files and see who is coming.", 3000);
      await s.uncover();
      await s.say("The school admin logs in", "", 300);
      await s.signIn("priya@example.com");
      await s.say("Admin dashboard", "People, events and messages from families.", 2600);
      await s.open("/admin/events");
      await s.say("All events of the school", "With the number of registrations for each.", 2600);
      await s.tap(s.button("Create Event", true), 800);
      await s.say("Create an event", "Title, description, time and place.", 300);
      await s.type(s.field("Title"), "Inter-house Quiz");
      await s.type(s.field("Description"), "Teams of three, Grades 5 to 8.");
      await s.field("Start time").fill(inDays(15, "10:00"));
      await s.field("End time").fill(inDays(15, "12:00"));
      await s.type(s.field("Location"), "School Library");
      await s.say("Set a limit", "Registration closes when the seats are full.", 300);
      await s.type(s.field("Max registrations"), "60");
      await s.wait(600);
      await s.say("Open it to other schools?", "Choose it here, with rules for age and grade. You approve every guest.", 300);
      await s.f.getByLabel("Open to").evaluate((e) => e.scrollIntoView({ block: "center", behavior: "smooth" }));
      await s.wait(2600);
      await s.tap(s.f.locator('form button[type="submit"]').last(), 2000);
      const mine = s.f.locator("div.bg-white", { has: s.f.locator("h3", { hasText: "Inter-house Quiz" }) }).last();
      await s.say("Published", "Parents and students see it right away.", 800);
      await s.tap(mine.getByRole("link", { name: "View Details" }), 1500);
      await s.say("Share files", "For everyone at school, only for participants, or only for organizers.", 800);
      await s.f.locator('input[type="file"]').setInputFiles({ name: "Quiz rules.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF") });
      await s.f.locator('input[type="file"]').evaluate((e) => e.scrollIntoView({ block: "center" }));
      await s.wait(1800);
      await s.tap(s.button("Upload", true), 2500);
      await s.open("/admin/events");
      const sports = s.f.locator("div.bg-white", { has: s.f.locator("h3", { hasText: "Sports Day" }) }).last();
      await s.say("Who is coming?", "Open the registrations of any event.", 800);
      await s.tap(sports.getByRole("button", { name: "Registrations" }), 4500);
      await s.card("Ready for your school", "Each school has its own space. Its people and events stay private.", 3500);
    },
  },
};

async function record(name) {
  const { layout, title, run } = VIDEOS[name];
  execFileSync(join(HERE, "stack.sh"), ["reseed"]);
  const tmp = mkdtempSync(join(tmpdir(), "cc-video-"));
  const browser = await chromium.launch({ channel: "chrome" });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: tmp, size: { width: 1280, height: 720 } } });
  await context.route(REAL_API, (route) => route.continue({ url: route.request().url().replace(REAL_API, DEMO_API) }));
  await context.addInitScript(() => {
    if (window.top === window) return;
    // Show where the "finger" taps
    document.addEventListener("pointerdown", (e) => {
      const d = document.createElement("div");
      d.style.cssText = `position:fixed;left:${e.clientX - 18}px;top:${e.clientY - 18}px;width:36px;height:36px;border-radius:50%;background:rgba(251,191,36,.65);pointer-events:none;z-index:99999;transition:transform .5s,opacity .5s`;
      document.documentElement.append(d);
      requestAnimationFrame(() => { d.style.transform = "scale(1.7)"; d.style.opacity = "0"; });
      setTimeout(() => d.remove(), 600);
    }, true);
  });
  const page = await context.newPage();
  const started = Date.now();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const stageUrl = `${APP}/__demo_stage__`; // same origin as the app, so the frame may keep its login
  await page.route(stageUrl, (route) => route.fulfill({ contentType: "text/html", body: stage(layout, title) }));
  await page.goto(stageUrl);
  const frame = await (await page.locator("#app").elementHandle()).contentFrame();
  await frame.getByText("Welcome to").first().waitFor({ timeout: 30000 });
  const trim = (Date.now() - started) / 1000; // cut the loading time
  const scene = new Scene(page, frame);
  try {
    await run(scene);
  } catch (e) {
    await page.screenshot({ path: join(tmpdir(), `cc-video-${name}-failed.png`) });
    throw e;
  }
  const video = page.video();
  await context.close();
  await browser.close();
  if (errors.length) throw new Error(`${name}: errors on the page: ${errors.join("; ")}`);
  renameSync(await video.path(), join(tmp, "in.webm"));
  const ff = (...a) => execFileSync("docker", ["run", "--rm", "-v", `${tmp}:/v`, "-w", "/v", FFMPEG, "-loglevel", "error", "-y", ...a]);
  ff("-ss", trim.toFixed(1), "-i", "in.webm", "-c:v", "libx264", "-crf", "26", "-preset", "slow", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an", "out.mp4");
  ff("-ss", "1.5", "-i", "out.mp4", "-frames:v", "1", "-q:v", "4", "out.jpg");
  mkdirSync(OUT, { recursive: true });
  for (const ext of ["mp4", "jpg"]) execFileSync("cp", [join(tmp, `out.${ext}`), join(OUT, `${name}.${ext}`)]);
  rmSync(tmp, { recursive: true, force: true });
  console.log(`wrote ${name}.mp4 (${Math.round((Date.now() - started) / 1000 - trim)} s of filming)`);
}

for (const name of process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(VIDEOS)) await record(name);
