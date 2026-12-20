// Сценарный тест приложения «Вираж» и снятие скриншотов окон
// Запуск: npm i playwright && npx playwright install chromium && node tests/scenario.mjs ./shots http://localhost:8000/index.html
import { chromium } from "playwright";
import fs from "fs";

const OUT = process.argv[2] || "./shots";
const URL = process.argv[3] || "http://localhost:8123/index.html";
const VIDEO = process.argv[4] === "video";
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({  });
const ctxOpts = {
  viewport: VIDEO ? { width: 780, height: 1688 } : { width: 390, height: 844 }, deviceScaleFactor: VIDEO ? 1 : 2, isMobile: true, hasTouch: true,
  locale: "ru-RU", timezoneId: "Europe/Moscow"
};
if (VIDEO) ctxOpts.recordVideo = { dir: OUT + "/video", size: { width: 780, height: 1688 } };
const ctx = await browser.newContext(ctxOpts);
const page = await ctx.newPage();
if (VIDEO) await page.addInitScript(() => document.addEventListener("DOMContentLoaded", () => document.documentElement.style.zoom = "2"));
await page.clock.setFixedTime(new Date("2026-12-20T12:07:00+03:00"));
const errors = [];
page.on("pageerror", e => errors.push("pageerror: " + e.message));
page.on("console", m => { if (m.type() === "error") errors.push("console: " + m.text()); });
page.on("dialog", d => d.accept());

let n = 0;
const pause = ms => page.waitForTimeout(VIDEO ? ms : 150);
const shot = async (name, full = false, keepToast = false) => {
  await page.waitForTimeout(VIDEO ? 900 : 250);
  if (!VIDEO) {
    if (full) await page.evaluate(() => window.scrollTo(0, 0));
    if (!keepToast) await page.evaluate(() => document.getElementById("toast").classList.add("hidden"));
  }
  if (VIDEO && full) {
    const h = await page.evaluate(() => document.body.scrollHeight);
    for (let y = 0; y < h - 844; y += 300) { await page.mouse.wheel(0, 600); await page.waitForTimeout(350); }
    await page.waitForTimeout(600);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" }));
    await page.waitForTimeout(700);
  }
  if (!VIDEO) await page.screenshot({ path: `${OUT}/${String(++n).padStart(2, "0")}_${name}.png`, fullPage: full });
  console.log("shot", name);
};
const fillv = async (sel, text) => {
  if (!VIDEO) return page.fill(sel, text);
  await page.fill(sel, "");
  await page.locator(sel).pressSequentially(text, { delay: 70 });
  await pause(300);
};
const tap = async sel => { await page.locator(sel).first().click(); await pause(700); };

await page.goto(URL);
await page.waitForSelector("#homeStatus b");
await shot("home");

// Посетитель: каталог
await tap('[data-go="rides"]');
await page.waitForSelector(".ride");
await shot("rides", true);
await tap('[data-group="extreme"]');
await shot("rides_extreme");
await tap('[data-group="all"]');

// Выбор сеанса
await tap('[data-ride="coaster"]');
await page.waitForSelector(".session");
await tap('.session[data-time="12:20"]');
await tap("#qtyPlus");
await shot("session", true);

// Оформление: сначала ошибка, потом верно
await tap("#btnToForm");
await fillv("#fName", "Ислам");
await pause(400);
await fillv("#fPhone", "8 912 345-67-89");
await pause(400);
await tap("#btnPay");
await shot("form_error");
await tap("#fLimits");
await tap("#fAgree");
await shot("form_filled");
await tap("#btnPay");
await page.waitForSelector("#doneTicket .code");
const code = (await page.textContent("#doneTicket .code")).trim();
console.log("ticket code", code);
await shot("done", true);

// Мои билеты
await tap('#screen-done [data-go="home"]');
await tap('[data-go="my"]');
await tap("#btnFind");
await page.waitForSelector("#myList .card");
await shot("my", true);
await tap("[data-qr]");
await shot("my_qr");
await tap("#modalClose");

// Демонстрационный посетитель
await fillv("#myPhone", "+7 900 123-45-67");
await tap("#btnFind");
await shot("my_demo", true);

// Оператор башни: неверный PIN, вход, осмотр
await page.goto(URL);
await page.waitForSelector("#homeStatus b");
await tap('[data-go="login"]');
await page.selectOption("#loginEmployee", "e2");
await fillv("#pin", "1234");
await tap("#btnLogin");
await shot("login_error");
await fillv("#pin", "2222");
await tap("#btnLogin");
await page.waitForSelector("#opRide .badge");
await shot("operator_wait", true);
await tap("#opInspect");
for (const b of await page.locator('#insList .yes').all()) { await b.click(); await pause(250); }
await shot("inspection", true);
await tap("#btnSaveIns");
await page.waitForSelector("#opRide .st-open");
await shot("operator_open", true);
await tap("#screen-operator [data-logout]");

// Оператор горок: проверка купленного билета
await tap('[data-go="login"]');
await page.selectOption("#loginEmployee", "e1");
await fillv("#pin", "1111");
await tap("#btnLogin");
await page.waitForSelector("#opRide .badge");
await fillv("#ticketCode", code.toLowerCase());
await pause(500);
await tap("#btnCheck");
await shot("check_ok");
await tap("#btnAdmit");
await fillv("#ticketCode", code);
await tap("#btnCheck");
await shot("check_used");
await tap("#opFault");
await fillv("#faultText", "Посторонний стук в тележке № 2 при прохождении петли");
await pause(500);
await shot("fault_modal");
await tap("#btnFaultSend");
await page.waitForSelector("#opRide .st-broken");
await shot("operator_broken", true);
await tap("#screen-operator [data-logout]");

// Начальник службы эксплуатации
await tap('[data-go="login"]');
await page.selectOption("#loginEmployee", "m1");
await fillv("#pin", "7777");
await tap("#btnLogin");
await page.waitForSelector("#mgrRides .card");
await shot("manager", true);
await tap("[data-resolve]");
await shot("manager_resolved", true);
await tap('#mgrDays [data-date="2026-12-18"]');
await page.waitForTimeout(400);
await shot("manager_past", true);

const lsSize = await page.evaluate(() => Object.keys(localStorage).reduce((s, k) => s + localStorage.getItem(k).length, 0));
console.log("localStorage chars:", lsSize);
console.log("ERRORS:", errors.length ? errors.join("\n") : "нет");
await ctx.close();
await browser.close();
