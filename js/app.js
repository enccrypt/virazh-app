// ===== Главный модуль: управление окнами приложения =====
const $ = id => document.getElementById(id);

// Защита от HTML-разметки во введённом тексте
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const RIDE_STATUS = {
  open:   { text: "Работает",            cls: "st-open" },
  wait:   { text: "Ожидает осмотра",     cls: "st-wait" },
  pause:  { text: "Технический перерыв", cls: "st-pause" },
  broken: { text: "Неисправен",          cls: "st-broken" }
};
const TICKET_STATUS = {
  active:    { text: "Активен",     cls: "st-active" },
  used:      { text: "Использован", cls: "st-used" },
  cancelled: { text: "Возвращён",   cls: "st-cancelled" }
};
const TITLES = {
  home: PARK.name, rides: "Аттракционы", session: "Выбор сеанса", form: "Оформление", done: "Ваш билет",
  my: "Мои билеты", login: "Вход", operator: "Пульт оператора", inspection: "Ежедневный осмотр", manager: "Сводка по парку"
};
const WEEK = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];
const MONTHS = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];

const app = {
  current: "home",
  history: [],
  order: {},          // текущая покупка: аттракцион, день, сеанс, количество
  group: "all",       // выбранная группа аттракционов в каталоге
  rideStates: {},     // состояния аттракционов из базы
  insItems: {},       // ответы в чек-листе осмотра
  mgrDate: null,

  async init() {
    const res = await createStore();
    this.store = res.store;
    this.online = res.online;
    this.schedule = new Schedule(PARK, this.store);
    $("mode").textContent = res.online ? "онлайн" : "демо";
    $("mode").className = "mode " + (res.online ? "on" : "off");

    document.querySelectorAll(".park-name").forEach(e => e.textContent = PARK.fullName);
    $("parkSlogan").textContent = PARK.slogan;
    $("parkAddress").textContent = PARK.address + " · " + PARK.phone;
    $("parkHours").textContent = "Ежедневно с " + PARK.openHour + ":00 до " + PARK.closeHour + ":00";
    $("loginEmployee").innerHTML = EMPLOYEES.map(e => `<option value="${e.id}">${e.name} — ${
      e.role === "manager" ? "начальник службы эксплуатации" : "оператор: " + findRide(e.rideId).shortName}</option>`).join("");
    if (!res.online) $("btnReset").classList.remove("hidden");

    document.querySelectorAll("[data-go]").forEach(b => b.addEventListener("click", () => this.go(b.dataset.go)));
    document.querySelectorAll("[data-logout]").forEach(b => b.addEventListener("click", () => this.logout()));
    $("btnBack").addEventListener("click", () => this.back());
    $("qtyMinus").addEventListener("click", () => this.changeQty(-1));
    $("qtyPlus").addEventListener("click", () => this.changeQty(1));
    $("btnToForm").addEventListener("click", () => this.showForm());
    $("ticketForm").addEventListener("submit", e => { e.preventDefault(); this.buy(); });
    $("ticketForm").addEventListener("input", () => { $("formError").textContent = ""; });
    $("btnFind").addEventListener("click", () => this.findMy());
    $("btnLogin").addEventListener("click", () => this.login());
    $("pin").addEventListener("keydown", e => { if (e.key === "Enter") this.login(); });
    $("btnCheck").addEventListener("click", () => this.checkTicket());
    $("ticketCode").addEventListener("keydown", e => { if (e.key === "Enter") this.checkTicket(); });
    $("btnSaveIns").addEventListener("click", () => this.saveInspection());
    $("modalClose").addEventListener("click", () => this.closeModal());
    $("btnReset").addEventListener("click", () =>
      this.ask("Удалить все записи на этом устройстве и заново создать демо-данные?", "Сбросить", () => {
        this.store.reset();
        location.reload();
      }));

    const saved = LS.getItem("virazh_phone");
    if (saved) $("myPhone").value = this.formatPhone(saved);

    this.renderGroups();
    await this.renderHome();
  },

  // ---------- Переходы между окнами ----------
  go(name, reset) {
    const staff = this.staff();
    if (name === "login" && staff) name = staff.role === "manager" ? "manager" : "operator";
    if (reset || name === "home") this.history = [];
    else if (this.current !== name) this.history.push(this.current);
    document.querySelectorAll(".screen").forEach(s => s.classList.add("hidden"));
    $("screen-" + name).classList.remove("hidden");
    $("title").textContent = TITLES[name];
    $("btnBack").classList.toggle("hidden", name === "home");
    this.current = name;
    window.scrollTo(0, 0);
    if (name === "home") this.renderHome();
    if (name === "rides") this.renderRides();
    if (name === "session") this.renderSession();
    if (name === "operator") this.renderOperator();
    if (name === "inspection") this.renderInspection();
    if (name === "manager") this.renderManager();
  },
  back() {
    const prev = this.history.pop() || "home";
    const rest = this.history;
    this.go(prev, true);
    this.history = prev === "home" ? [] : rest;
  },

  toast(text) {
    const t = $("toast");
    t.textContent = text;
    t.classList.remove("hidden");
    clearTimeout(this._t);
    this._t = setTimeout(() => t.classList.add("hidden"), 2800);
  },
  openModal(html) { $("modalBody").innerHTML = html; $("modal").classList.remove("hidden"); },
  closeModal() { $("modal").classList.add("hidden"); },
  // Окно подтверждения действия (вместо системного confirm)
  ask(text, okText, onOk) {
    this.openModal(`<h3>Подтвердите действие</h3><p>${esc(text)}</p>
      <button class="btn small bad" id="btnAskOk">${esc(okText)}</button>`);
    $("btnAskOk").addEventListener("click", () => { this.closeModal(); onOk(); });
  },

  // ---------- Вспомогательные функции ----------
  dateText(key) {
    const [y, m, d] = key.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    return d + " " + MONTHS[m - 1] + " (" + WEEK[dt.getDay()] + ")";
  },
  cleanPhone(p) {
    let digits = p.replace(/\D/g, "");
    if (digits.length === 11 && digits[0] === "8") digits = "7" + digits.slice(1);
    if (digits.length === 10) digits = "7" + digits;
    return digits;
  },
  formatPhone(d) {
    return "+" + d[0] + " " + d.slice(1, 4) + " " + d.slice(4, 7) + "-" + d.slice(7, 9) + "-" + d.slice(9);
  },
  money(n) { return n.toLocaleString("ru-RU") + " ₽"; },
  qrSvg(text) {
    const qr = qrcode(0, "M");
    qr.addData(text);
    qr.make();
    return qr.createSvgTag({ cellSize: 5, margin: 2, scalable: true, alt: "QR-код билета " + text });
  },
  badge(map, key) { return `<span class="badge ${map[key].cls}">${map[key].text}</span>`; },

  // Текущее состояние аттракциона. Каждый новый день аттракцион
  // начинает в состоянии «Ожидает осмотра», неисправность сохраняется до устранения
  statusOf(rideId) {
    const st = this.rideStates[rideId];
    if (!st) return "wait";
    if (st.status === "broken") return "broken";
    if (st.date !== Schedule.todayKey()) return "wait";
    return st.status;
  },
  async loadStates() { this.rideStates = await this.store.getRideStates(); },
  async setRideStatus(rideId, status, note) {
    const now = new Date();
    await this.store.setRideState(rideId, { status: status, date: Schedule.toKey(now), updatedAt: Schedule.stamp(), note: note || "" });
    await this.loadStates();
  },
  timeNow() { return Schedule.fromMinutes(Schedule.nowMinutes()); },

  // ---------- Окно 1: главное ----------
  async renderHome() {
    await this.loadStates();
    const working = RIDES.filter(r => this.statusOf(r.id) === "open").length;
    const broken = RIDES.filter(r => this.statusOf(r.id) === "broken");
    let html = `🟢 Сейчас работают <b>${working} из ${RIDES.length}</b> аттракционов`;
    broken.forEach(r => html += `<br>🔴 ${r.icon} ${r.name} — временно не работает`);
    $("homeStatus").innerHTML = html;
  },

  // ---------- Окно 2: каталог аттракционов ----------
  renderGroups() {
    const groups = Object.assign({ all: "Все" }, GROUPS);
    $("groupList").innerHTML = Object.keys(groups).map(k =>
      `<button class="chip ${k === this.group ? "active" : ""}" data-group="${k}">${groups[k]}</button>`).join("");
    document.querySelectorAll("[data-group]").forEach(b => b.addEventListener("click", () => {
      this.group = b.dataset.group;
      this.renderGroups();
      this.renderRides();
    }));
  },

  async renderRides() {
    await this.loadStates();
    const list = RIDES.filter(r => this.group === "all" || r.group === this.group);
    $("rideList").innerHTML = list.map(r => {
      const st = this.statusOf(r.id);
      const off = st === "broken";
      return `
      <div class="card ride ${off ? "off dim" : ""}" data-ride="${r.id}">
        <div class="icon">${r.icon}</div>
        <div class="info">
          <div class="row"><b>${r.name}</b>${this.badge(RIDE_STATUS, st)}</div>
          <span class="muted">${r.description}</span>
          <span class="limits">⚠️ ${r.limitsText()} · <span class="nowrap">${r.risk}</span></span>
          <span class="meta">⏱ ${r.duration} мин · 👥 ${r.capacity} мест · <b>${this.money(r.price)}</b></span>
          ${off ? `<span class="error">Продажа билетов приостановлена</span>` : ""}
        </div>
      </div>`;
    }).join("");
    document.querySelectorAll("[data-ride]").forEach(c => c.addEventListener("click", () => {
      const ride = findRide(c.dataset.ride);
      if (this.statusOf(ride.id) === "broken") { this.toast("Аттракцион временно не работает"); return; }
      this.order = { ride: ride, qty: 1 };
      this.go("session");
    }));
  },

  // ---------- Окно 3: день, сеанс и количество ----------
  renderSession() {
    const r = this.order.ride;
    $("chosenRide").innerHTML = `${r.icon} <b>${r.name}</b><br>⏱ ${r.duration} мин · ${this.money(r.price)} за билет · ${r.limitsText()}`;
    const days = this.schedule.getDays();
    const today = Schedule.todayKey();
    $("dayList").innerHTML = days.map(d => {
      const k = Schedule.toKey(d);
      return `<button class="chip day ${k === today ? "today" : ""}" data-date="${k}">
        <small>${k === today ? "сегодня" : WEEK[d.getDay()]}</small><b>${d.getDate()}</b><small>${MONTHS[d.getMonth()]}</small></button>`;
    }).join("");
    document.querySelectorAll("#dayList .day").forEach(b => b.addEventListener("click", () => this.pickDay(b.dataset.date)));
    this.order.qty = 1;
    this.updateQty();
    this.pickDay(today);
  },

  async pickDay(date) {
    document.querySelectorAll("#dayList .day").forEach(b => b.classList.toggle("active", b.dataset.date === date));
    this.order.date = date;
    this.order.time = null;
    this.order.free = null;
    $("btnToForm").disabled = true;
    $("sessionList").innerHTML = '<p class="muted">Загрузка…</p>';
    const sessions = await this.schedule.getSessionsWithSeats(this.order.ride, date);
    if (sessions.length === 0) {
      $("sessionList").innerHTML = '<p class="muted">На этот день сеансов больше нет — выберите другой день</p>';
      this.updateQty();
      return;
    }
    $("sessionList").innerHTML = sessions.map(s =>
      `<button class="chip session" data-time="${s.time}" data-free="${s.free}" ${s.free === 0 ? "disabled" : ""}>
        ${s.time} <small>(${s.free})</small></button>`).join("");
    document.querySelectorAll(".session").forEach(b => b.addEventListener("click", () => {
      document.querySelectorAll(".session").forEach(x => x.classList.remove("active"));
      b.classList.add("active");
      this.order.time = b.dataset.time;
      this.order.free = Number(b.dataset.free);
      if (this.order.qty > this.order.free) this.order.qty = this.order.free;
      this.updateQty();
      $("btnToForm").disabled = false;
    }));
    this.updateQty();
  },

  changeQty(delta) {
    const max = Math.min(PARK.maxTickets, this.order.free || PARK.maxTickets);
    this.order.qty = Math.min(max, Math.max(1, this.order.qty + delta));
    if (delta > 0 && this.order.qty === max) this.toast(this.order.free && this.order.free <= PARK.maxTickets
      ? "На этот сеанс осталось мест: " + this.order.free : "За один раз можно купить до " + PARK.maxTickets + " билетов");
    this.updateQty();
  },
  updateQty() {
    $("qtyValue").textContent = this.order.qty;
    $("qtyTotal").textContent = "Итого: " + this.money(this.order.qty * this.order.ride.price);
  },

  // ---------- Окно 4: оформление ----------
  orderText() {
    const o = this.order;
    return `${o.ride.icon} <b>${o.ride.name}</b><br>📅 ${this.dateText(o.date)}, сеанс ${o.time}<br>🎟️ ${o.qty} × ${this.money(o.ride.price)} = <b>${this.money(o.qty * o.ride.price)}</b>`;
  },
  showForm() {
    $("summary").innerHTML = this.orderText();
    $("fLimitsText").textContent = this.order.ride.limitsText();
    $("formError").textContent = "";
    this.go("form");
  },

  async buy() {
    const name = $("fName").value.trim();
    const phone = this.cleanPhone($("fPhone").value);
    const err = t => { $("formError").textContent = t; };
    if (!name) return err("Укажите ваше имя");
    if (phone.length !== 11 || phone[0] !== "7") return err("Проверьте номер телефона");
    if (!$("fLimits").checked) return err("Подтвердите, что пассажиры соответствуют ограничениям");
    if (!$("fAgree").checked) return err("Нужно согласие на обработку персональных данных");

    const btn = $("btnPay");
    btn.disabled = true;
    try {
      const o = this.order;
      // Повторная проверка: аттракцион работает и места ещё есть
      await this.loadStates();
      if (this.statusOf(o.ride.id) === "broken") return err("Аттракцион только что выведен из работы. Выберите другой.");
      const free = await this.schedule.getFreeSeats(o.ride, o.date, o.time);
      if (free < o.qty) return err(free > 0 ? "Осталось только " + free + " мест. Вернитесь и измените количество." : "На этот сеанс мест не осталось. Выберите другой.");

      let code = Ticket.makeCode();
      while (await this.store.findTicketByCode(code)) code = Ticket.makeCode();
      const ticket = new Ticket({
        code: code, rideId: o.ride.id, rideName: o.ride.name, date: o.date, time: o.time,
        qty: o.qty, price: o.ride.price, total: o.qty * o.ride.price, ownerName: name, phone: phone
      });
      await this.store.addTicket(ticket);
      LS.setItem("virazh_phone", phone);
      $("myPhone").value = this.formatPhone(phone);
      $("doneTicket").innerHTML = this.ticketHtml(ticket);
      $("ticketForm").reset();
      this.go("done", true);
    } catch (e) {
      err("Ошибка связи. Попробуйте ещё раз.");
      console.log(e);
    } finally {
      btn.disabled = false;
    }
  },

  ticketHtml(t) {
    const ride = findRide(t.rideId);
    return `
      <h2>${ride.icon} ${t.rideName}</h2>
      <div class="qr">${this.qrSvg(t.code)}</div>
      <div class="code">${t.code}</div>
      <div class="lines">
        📅 ${this.dateText(t.date)}, сеанс <b>${t.time}</b><br>
        🎟️ ${t.qty} ${t.qty === 1 ? "место" : (t.qty < 5 ? "места" : "мест")} · ${this.money(t.total)}<br>
        👤 ${esc(t.ownerName)} · ${this.formatPhone(t.phone)}<br>
        Статус: ${this.badge(TICKET_STATUS, t.status)}
      </div>`;
  },

  // ---------- Окно 6: мои билеты ----------
  async findMy() {
    const phone = this.cleanPhone($("myPhone").value);
    if (phone.length !== 11) { this.toast("Введите номер телефона полностью"); return; }
    $("myList").innerHTML = '<p class="muted">Загрузка…</p>';
    const list = await this.store.getTicketsByPhone(phone);
    list.sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
    if (list.length === 0) { $("myList").innerHTML = '<p class="muted">Билетов не найдено</p>'; return; }
    const today = Schedule.todayKey();
    const now = Schedule.nowMinutes();
    $("myList").innerHTML = list.map(t => {
      const future = t.date > today || (t.date === today && Schedule.toMinutes(t.time) > now);
      return `
      <div class="card ${t.status !== "active" ? "dim" : ""}">
        <div class="row"><b>${findRide(t.rideId).icon} ${t.rideName}</b>${this.badge(TICKET_STATUS, t.status)}</div>
        <div class="muted">📅 ${this.dateText(t.date)}, ${t.time} · ${t.qty} шт. · ${this.money(t.total)} · код ${t.code}</div>
        ${t.status === "active" ? `<button class="btn small" data-qr="${t.id}">Показать QR-код</button>` : ""}
        ${t.status === "active" && future ? `<button class="btn small ghost" data-refund="${t.id}">Вернуть билет</button>` : ""}
      </div>`;
    }).join("");
    document.querySelectorAll("[data-qr]").forEach(b => b.addEventListener("click", () => {
      const t = list.find(x => x.id === b.dataset.qr);
      this.openModal(`<div class="ticket">${this.ticketHtml(t)}</div>`);
    }));
    document.querySelectorAll("[data-refund]").forEach(b => b.addEventListener("click", () =>
      this.ask("Вернуть билет? Деньги вернутся на карту, место освободится для других посетителей.", "Вернуть билет", async () => {
        await this.store.updateTicket(b.dataset.refund, { status: "cancelled" });
        this.toast("Билет возвращён");
        this.findMy();
      })));
  },

  // ---------- Окно 7: вход для персонала ----------
  staff() {
    const id = SS.getItem("virazh_staff");
    return id ? EMPLOYEES.find(e => e.id === id) : null;
  },
  login() {
    const emp = EMPLOYEES.find(e => e.id === $("loginEmployee").value);
    if (emp && $("pin").value === emp.pin) {
      SS.setItem("virazh_staff", emp.id);
      $("pin").value = ""; $("pinError").textContent = "";
      this.go(emp.role === "manager" ? "manager" : "operator", true);
    } else {
      $("pinError").textContent = "Неверный PIN-код";
    }
  },
  logout() {
    SS.removeItem("virazh_staff");
    this.go("home", true);
  },

  // ---------- Окно 8: пульт оператора ----------
  async renderOperator() {
    const emp = this.staff();
    if (!emp || emp.role !== "operator") { this.go("login", true); return; }
    const ride = findRide(emp.rideId);
    const today = Schedule.todayKey();
    await this.loadStates();
    const st = this.statusOf(ride.id);
    const ins = (await this.store.getInspectionsByDate(today)).filter(i => i.rideId === ride.id).sort((a, b) => b.time.localeCompare(a.time))[0];

    let buttons = "";
    if (st === "wait") buttons = `<button class="btn small" id="opInspect">Пройти ежедневный осмотр</button>`;
    if (st === "open") buttons = `<button class="btn small warn" data-st="pause">Перерыв</button><button class="btn small bad" id="opFault">Неисправность</button>`;
    if (st === "pause") buttons = `<button class="btn small ok" data-st="open">Возобновить работу</button><button class="btn small bad" id="opFault">Неисправность</button>`;
    const brokenNote = st === "broken" ? `<p class="muted">Аттракцион выведен из работы. После ремонта начальник службы эксплуатации отметит неисправность как устранённую, затем нужно пройти осмотр.</p>` : "";

    $("opRide").innerHTML = `
      <div class="row"><b>${ride.icon} ${ride.name}</b>${this.badge(RIDE_STATUS, st)}</div>
      <div class="muted">Оператор: ${emp.name}</div>
      <div class="muted">${ins ? (ins.ok ? "✅ Осмотр пройден в " + ins.time : "❌ Осмотр в " + ins.time + ": есть замечания") : "Осмотр сегодня ещё не проводился"}</div>
      ${brokenNote}${buttons}`;
    if ($("opInspect")) $("opInspect").addEventListener("click", () => this.go("inspection"));
    if ($("opFault")) $("opFault").addEventListener("click", () => this.reportFault());
    document.querySelectorAll("#opRide [data-st]").forEach(b => b.addEventListener("click", async () => {
      await this.setRideStatus(ride.id, b.dataset.st);
      this.toast("Статус: " + RIDE_STATUS[b.dataset.st].text);
      this.renderOperator();
    }));

    const tickets = (await this.store.getTicketsByDate(today)).filter(t => t.rideId === ride.id);
    const sold = tickets.filter(t => t.status !== "cancelled").reduce((s, t) => s + t.qty, 0);
    const passed = tickets.filter(t => t.status === "used").reduce((s, t) => s + t.qty, 0);
    const left = this.schedule.getSessions(ride).filter(t => Schedule.toMinutes(t) > Schedule.nowMinutes()).length;
    $("opStats").innerHTML = `
      <div><b>${passed}</b><small>пропущено</small></div>
      <div><b>${sold}</b><small>продано мест</small></div>
      <div><b>${left}</b><small>сеансов осталось</small></div>`;

    const now = Schedule.nowMinutes();
    const active = tickets.filter(t => t.status === "active")
      .filter(t => Schedule.toMinutes(t.time) + ride.duration + 30 >= now)
      .sort((a, b) => a.time.localeCompare(b.time));
    const shown = active.slice(0, 5);
    $("opTickets").innerHTML = shown.length === 0 ? '<p class="muted">Активных билетов на сегодня нет</p>' : shown.map(t => `
      <div class="card">
        <div class="row"><b>Сеанс ${t.time} · ${t.qty} ${t.qty === 1 ? "место" : "места"}</b><span class="muted">${t.code}</span></div>
        <div class="muted">👤 ${esc(t.ownerName)}</div>
        <button class="btn small" data-admit="${t.id}" ${st === "open" ? "" : "disabled"}>Пропустить</button>
      </div>`).join("") + (active.length > shown.length ? `<p class="muted center">и ещё ${active.length - shown.length} билетов на более поздние сеансы</p>` : "");
    document.querySelectorAll("[data-admit]").forEach(b => b.addEventListener("click", () =>
      this.admit(tickets.find(t => t.id === b.dataset.admit))));
  },

  // Проверка билета по коду (код напечатан под QR-кодом)
  async checkTicket() {
    const emp = this.staff();
    const ride = findRide(emp.rideId);
    const code = $("ticketCode").value.trim().toUpperCase();
    if (code.length < 6) { this.toast("Введите код билета из 6 символов"); return; }
    const t = await this.store.findTicketByCode(code);
    await this.loadStates();
    const st = this.statusOf(ride.id);
    const today = Schedule.todayKey();
    let level = "ok", title = "✅ Билет действителен", note = "";

    if (!t) { level = "bad"; title = "❌ Билет не найден"; note = "Проверьте код ещё раз"; }
    else if (t.rideId !== ride.id) { level = "bad"; title = "❌ Билет на другой аттракцион"; note = t.rideName; }
    else if (t.status === "cancelled") { level = "bad"; title = "❌ Билет возвращён"; }
    else if (t.status === "used") { level = "bad"; title = "❌ Билет уже использован"; note = t.usedAt ? "Пропуск в " + t.usedAt.slice(11, 16) : ""; }
    else if (t.date !== today) { level = "bad"; title = "❌ Билет на другой день"; note = this.dateText(t.date) + ", сеанс " + t.time; }
    else if (st !== "open") { level = "bad"; title = "⛔ Аттракцион не работает"; note = "Пропуск пассажиров возможен только в статусе «Работает»"; }
    else {
      const start = Schedule.toMinutes(t.time), now = Schedule.nowMinutes();
      if (now < start - 30) { level = "warn"; title = "⚠️ Сеанс ещё не начался"; note = "Посадка на сеанс " + t.time + " начнётся в " + Schedule.fromMinutes(start - 30); }
      else if (now > start + ride.duration + 15) { level = "warn"; title = "⚠️ Сеанс уже прошёл"; note = "Билет был на " + t.time; }
    }

    $("checkResult").innerHTML = `
      <div class="card result ${level === "ok" ? "" : level}">
        <h4>${title}</h4>
        ${note ? `<div class="muted">${esc(note)}</div>` : ""}
        ${t && level !== "bad" ? `<div>Сеанс ${t.time} · ${t.qty} пасс. · ${esc(t.ownerName)}</div>
          <button class="btn small ${level === "ok" ? "ok" : "warn"}" id="btnAdmit">${level === "ok" ? "Пропустить " + t.qty + " пасс." : "Пропустить всё равно"}</button>` : ""}
      </div>`;
    if ($("btnAdmit")) $("btnAdmit").addEventListener("click", () => this.admit(t));
  },

  async admit(t) {
    const emp = this.staff();
    await this.store.updateTicket(t.id, { status: "used", usedAt: Schedule.stamp(), usedBy: emp.name });
    $("checkResult").innerHTML = "";
    $("ticketCode").value = "";
    this.toast("Пропущено пассажиров: " + t.qty);
    this.renderOperator();
  },

  reportFault() {
    this.openModal(`
      <h3>Сообщить о неисправности</h3>
      <p class="muted">Аттракцион будет остановлен, продажа билетов на него прекратится, начальник службы эксплуатации увидит сообщение.</p>
      <label>Что случилось<textarea id="faultText" rows="3" maxlength="300"></textarea></label>
      <p id="faultError" class="error"></p>
      <button class="btn small bad" id="btnFaultSend">Остановить и сообщить</button>`);
    $("btnFaultSend").addEventListener("click", async () => {
      const text = $("faultText").value.trim();
      if (text.length < 5) { $("faultError").textContent = "Опишите неисправность"; return; }
      const emp = this.staff();
      const ride = findRide(emp.rideId);
      await this.store.addIncident(new Incident({
        rideId: ride.id, rideName: ride.name, date: Schedule.todayKey(), time: this.timeNow(),
        description: text, reportedBy: emp.name
      }));
      await this.setRideStatus(ride.id, "broken", text);
      this.closeModal();
      this.toast("Аттракцион остановлен, сообщение отправлено");
      this.renderOperator();
    });
  },

  // ---------- Окно 9: ежедневный осмотр ----------
  renderInspection() {
    const emp = this.staff();
    if (!emp || emp.role !== "operator") { this.go("login", true); return; }
    const ride = findRide(emp.rideId);
    this.insItems = {};
    $("insRide").innerHTML = `${ride.icon} <b>${ride.name}</b><br>📅 ${this.dateText(Schedule.todayKey())} · проводит: ${emp.name}`;
    $("insComment").value = "";
    $("insError").textContent = "";
    $("insList").innerHTML = CHECKLIST.map((c, i) => `
      <div class="card check-item">
        <span>${i + 1}. ${c.text}</span>
        <div class="yn"><button class="yes" data-key="${c.key}" data-val="1">Норма</button><button class="no" data-key="${c.key}" data-val="0">Нет</button></div>
      </div>`).join("");
    document.querySelectorAll("#insList [data-key]").forEach(b => b.addEventListener("click", () => {
      this.insItems[b.dataset.key] = b.dataset.val === "1";
      document.querySelectorAll(`#insList [data-key="${b.dataset.key}"]`).forEach(x => x.classList.toggle("active", x === b));
    }));
  },

  async saveInspection() {
    const answered = CHECKLIST.filter(c => c.key in this.insItems).length;
    if (answered < CHECKLIST.length) { $("insError").textContent = "Отметьте все пункты (" + answered + " из " + CHECKLIST.length + ")"; return; }
    const failed = CHECKLIST.filter(c => !this.insItems[c.key]);
    const comment = $("insComment").value.trim();
    if (failed.length && !comment) { $("insError").textContent = "Опишите замечания в поле ниже"; return; }

    const emp = this.staff();
    const ride = findRide(emp.rideId);
    const today = Schedule.todayKey();
    const time = this.timeNow();
    await this.store.addInspection(new Inspection({
      rideId: ride.id, rideName: ride.name, date: today, time: time, employee: emp.name,
      items: Object.assign({}, this.insItems), ok: failed.length === 0, comment: comment
    }));
    if (failed.length === 0) {
      await this.setRideStatus(ride.id, "open");
      this.toast("Осмотр пройден, аттракцион открыт");
    } else {
      const text = "По итогам осмотра не в норме: " + failed.map(c => c.text.toLowerCase()).join("; ") + ". " + comment;
      await this.store.addIncident(new Incident({ rideId: ride.id, rideName: ride.name, date: today, time: time, description: text, reportedBy: emp.name }));
      await this.setRideStatus(ride.id, "broken", comment);
      this.toast("Аттракцион не допущен к работе");
    }
    this.go("operator", true);
  },

  // ---------- Окно 10: сводка начальника службы эксплуатации ----------
  async renderManager() {
    const emp = this.staff();
    if (!emp || emp.role !== "manager") { this.go("login", true); return; }
    const t = new Date();
    const days = [];
    for (let i = -4; i <= 6; i++) days.push(new Date(t.getFullYear(), t.getMonth(), t.getDate() + i));
    const today = Schedule.todayKey();
    if (!this.mgrDate) this.mgrDate = today;
    $("mgrDays").innerHTML = days.map(d => {
      const k = Schedule.toKey(d);
      return `<button class="chip day ${k === this.mgrDate ? "active" : ""} ${k === today ? "today" : ""}" data-date="${k}">
        <small>${k === today ? "сегодня" : WEEK[d.getDay()]}</small><b>${d.getDate()}</b><small>${MONTHS[d.getMonth()]}</small></button>`;
    }).join("");
    document.querySelectorAll("#mgrDays .day").forEach(b => b.addEventListener("click", () => { this.mgrDate = b.dataset.date; this.renderManager(); }));
    const activeChip = document.querySelector("#mgrDays .active");
    if (activeChip) activeChip.scrollIntoView({ inline: "center", block: "nearest" });
    window.scrollTo(0, 0);
    await this.loadManager();
  },

  async loadManager() {
    const date = this.mgrDate;
    const today = Schedule.todayKey();
    await this.loadStates();
    const tickets = await this.store.getTicketsByDate(date);
    const sold = tickets.filter(t => t.status !== "cancelled");
    const seats = sold.reduce((s, t) => s + t.qty, 0);
    const revenue = sold.reduce((s, t) => s + t.total, 0);
    const passed = tickets.filter(t => t.status === "used").reduce((s, t) => s + t.qty, 0);
    $("mgrStats").innerHTML = `
      <div><b>${seats}</b><small>продано мест</small></div>
      <div><b>${this.money(revenue)}</b><small>выручка</small></div>
      <div><b>${passed}</b><small>пропущено</small></div>`;

    $("mgrRides").innerHTML = RIDES.map(r => {
      const rt = sold.filter(t => t.rideId === r.id);
      const rSeats = rt.reduce((s, t) => s + t.qty, 0);
      const rRev = rt.reduce((s, t) => s + t.total, 0);
      const rPassed = rt.filter(t => t.status === "used").reduce((s, t) => s + t.qty, 0);
      const load = Math.round(100 * rSeats / (this.schedule.getSessions(r).length * r.capacity));
      return `
      <div class="card">
        <div class="row"><b>${r.icon} ${r.name}</b>${date === today ? this.badge(RIDE_STATUS, this.statusOf(r.id)) : ""}</div>
        <div class="muted">Продано ${rSeats} · пропущено ${rPassed} · ${this.money(rRev)} · загрузка ${load}%</div>
        <div class="bar"><i style="width:${Math.min(100, load)}%"></i></div>
      </div>`;
    }).join("");

    const incidents = (await this.store.getIncidents())
      .sort((a, b) => (a.status === b.status ? (b.date + b.time).localeCompare(a.date + a.time) : (a.status === "open" ? -1 : 1)))
      .slice(0, 6);
    $("mgrIncidents").innerHTML = incidents.length === 0 ? '<p class="muted">Неисправностей нет</p>' : incidents.map(i => `
      <div class="card ${i.status === "resolved" ? "dim" : ""}">
        <div class="row"><b>${findRide(i.rideId).icon} ${i.rideName}</b>${i.status === "open" ? '<span class="badge st-broken">Открыта</span>' : '<span class="badge st-resolved">Устранена</span>'}</div>
        <div>${esc(i.description)}</div>
        <div class="muted">${this.dateText(i.date)}, ${i.time} · сообщил(а): ${esc(i.reportedBy)}${i.resolvedAt ? " · устранена " + this.dateText(i.resolvedAt.slice(0, 10)) : ""}</div>
        ${i.status === "open" ? `<button class="btn small ok" data-resolve="${i.id}">Неисправность устранена</button>` : ""}
      </div>`).join("");
    document.querySelectorAll("[data-resolve]").forEach(b => b.addEventListener("click", async () => {
      const inc = incidents.find(x => x.id === b.dataset.resolve);
      await this.store.updateIncident(inc.id, { status: "resolved", resolvedAt: Schedule.stamp(), resolvedBy: this.staff().name });
      if (this.statusOf(inc.rideId) === "broken") await this.setRideStatus(inc.rideId, "wait");
      this.toast("Отмечено. Аттракцион ожидает повторного осмотра");
      this.loadManager();
    }));

    const journal = (await this.store.getInspectionsByDate(date)).sort((a, b) => a.time.localeCompare(b.time));
    $("mgrJournal").innerHTML = journal.length === 0 ? '<p class="muted">За этот день осмотров нет</p>' : journal.map(j => `
      <div class="card">
        <div class="row"><b>${j.time} · ${findRide(j.rideId).icon} ${j.rideName}</b>${j.ok ? '<span class="badge st-okk">Допущен</span>' : '<span class="badge st-fail">Не допущен</span>'}</div>
        <div class="muted">Провёл(а): ${esc(j.employee)}${j.comment ? " · " + esc(j.comment) : ""}</div>
      </div>`).join("");
  }
};

document.addEventListener("DOMContentLoaded", () => app.init());

// Регистрация service worker — чтобы приложение можно было установить на телефон
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}
