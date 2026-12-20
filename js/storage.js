// ===== Хранение данных =====

// Безопасный доступ к памяти браузера: если браузер запрещает localStorage
// (например, во встроенном окне), данные хранятся в оперативной памяти до закрытия страницы
function safeStorage(kind) {
  try {
    const st = window[kind];
    st.setItem("_virazh_test", "1");
    st.removeItem("_virazh_test");
    return st;
  } catch (e) {
    const mem = {};
    return {
      getItem: k => (k in mem ? mem[k] : null),
      setItem: (k, v) => { mem[k] = String(v); },
      removeItem: k => { delete mem[k]; }
    };
  }
}
const LS = safeStorage("localStorage");
const SS = safeStorage("sessionStorage");

// Класс «Билет»
class Ticket {
  constructor(d) {
    this.id = d.id || "";
    this.code = d.code;               // код билета, он же содержимое QR-кода
    this.rideId = d.rideId;
    this.rideName = d.rideName;
    this.date = d.date;               // "2026-12-20"
    this.time = d.time;               // время начала сеанса "12:40"
    this.qty = d.qty;                 // количество мест
    this.price = d.price;             // цена одного билета
    this.total = d.total;             // сумма
    this.ownerName = d.ownerName;
    this.phone = d.phone;             // только цифры, начиная с 7
    this.status = d.status || "active";   // active, used, cancelled
    this.createdAt = d.createdAt || Schedule.stamp();
    this.usedAt = d.usedAt || "";
    this.usedBy = d.usedBy || "";
  }

  // Случайный код из 6 символов (без похожих букв и цифр: O/0, I/1)
  static makeCode() {
    const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let s = "";
    for (let i = 0; i < 6; i++) s += abc[Math.floor(Math.random() * abc.length)];
    return s;
  }

  toObject() {
    const o = Object.assign({}, this);
    delete o.id;
    return o;
  }
}

// Класс «Ежедневный осмотр»
class Inspection {
  constructor(d) {
    this.id = d.id || "";
    this.rideId = d.rideId;
    this.rideName = d.rideName;
    this.date = d.date;
    this.time = d.time;
    this.employee = d.employee;       // ФИО того, кто проводил осмотр
    this.items = d.items || {};       // результаты по пунктам: { brakes: true, ... }
    this.ok = d.ok;                   // true — аттракцион допущен к работе
    this.comment = d.comment || "";
  }
  toObject() { const o = Object.assign({}, this); delete o.id; return o; }
}

// Класс «Неисправность»
class Incident {
  constructor(d) {
    this.id = d.id || "";
    this.rideId = d.rideId;
    this.rideName = d.rideName;
    this.date = d.date;
    this.time = d.time;
    this.description = d.description;
    this.reportedBy = d.reportedBy;
    this.status = d.status || "open";  // open — открыта, resolved — устранена
    this.resolvedAt = d.resolvedAt || "";
    this.resolvedBy = d.resolvedBy || "";
  }
  toObject() { const o = Object.assign({}, this); delete o.id; return o; }
}

// ---------- Хранилище в памяти браузера (демо-режим) ----------
class LocalStore {
  constructor() { this.prefix = "virazh_"; }

  _get(name) {
    try { return JSON.parse(LS.getItem(this.prefix + name)) || []; }
    catch (e) { return []; }
  }
  _set(name, list) {
    try { LS.setItem(this.prefix + name, JSON.stringify(list)); }
    catch (e) { console.warn("Память браузера заполнена. Сбросьте демо-данные в сводке руководителя."); }
  }
  _add(name, obj) {
    const list = this._get(name);
    const id = name[0] + Date.now() + Math.floor(Math.random() * 1000);
    list.push(Object.assign({ id: id }, obj.toObject()));
    this._set(name, list);
    return id;
  }
  _update(name, id, fields) {
    const list = this._get(name);
    const item = list.find(x => x.id === id);
    if (item) { Object.assign(item, fields); this._set(name, list); }
  }

  async addTicket(t) { t.id = this._add("tickets", t); return t.id; }
  async getTicketsByDate(date) { return this._get("tickets").filter(t => t.date === date).map(t => new Ticket(t)); }
  async getTicketsByPhone(phone) { return this._get("tickets").filter(t => t.phone === phone).map(t => new Ticket(t)); }
  async findTicketByCode(code) {
    const t = this._get("tickets").find(x => x.code === code);
    return t ? new Ticket(t) : null;
  }
  async updateTicket(id, fields) { this._update("tickets", id, fields); }

  async getRideStates() {
    const obj = {};
    this._get("rides").forEach(r => obj[r.id] = r);
    return obj;
  }
  async setRideState(rideId, state) {
    const list = this._get("rides").filter(r => r.id !== rideId);
    list.push(Object.assign({ id: rideId }, state));
    this._set("rides", list);
  }

  async addInspection(i) { i.id = this._add("inspections", i); return i.id; }
  async getInspectionsByDate(date) { return this._get("inspections").filter(i => i.date === date).map(i => new Inspection(i)); }

  async addIncident(i) { i.id = this._add("incidents", i); return i.id; }
  async getIncidents() { return this._get("incidents").map(i => new Incident(i)); }
  async updateIncident(id, fields) { this._update("incidents", id, fields); }

  // Полная очистка демо-данных
  reset() {
    ["tickets", "rides", "inspections", "incidents", "seeded"].forEach(n => LS.removeItem(this.prefix + n));
  }
}

// ---------- Хранилище в облаке Firebase Firestore ----------
class FirebaseStore {
  constructor(db) {
    this.db = db;
    this.tickets = db.collection("tickets");
    this.rides = db.collection("rides");
    this.inspections = db.collection("inspections");
    this.incidents = db.collection("incidents");
  }
  // Превращает ответ базы в массив объектов нужного класса
  _list(snap, Cls) {
    return snap.docs.map(d => new Cls(Object.assign({ id: d.id }, d.data())));
  }

  async addTicket(t) {
    const ref = await this.tickets.add(t.toObject());
    t.id = ref.id;
    return ref.id;
  }
  async getTicketsByDate(date) {
    return this._list(await this.tickets.where("date", "==", date).get(), Ticket);
  }
  async getTicketsByPhone(phone) {
    return this._list(await this.tickets.where("phone", "==", phone).get(), Ticket);
  }
  async findTicketByCode(code) {
    const list = this._list(await this.tickets.where("code", "==", code).get(), Ticket);
    return list[0] || null;
  }
  async updateTicket(id, fields) {
    await this.tickets.doc(id).update(fields);
  }

  async getRideStates() {
    const snap = await this.rides.get();
    const obj = {};
    snap.docs.forEach(d => obj[d.id] = Object.assign({ id: d.id }, d.data()));
    return obj;
  }
  async setRideState(rideId, state) {
    await this.rides.doc(rideId).set(state);
  }

  async addInspection(i) {
    const ref = await this.inspections.add(i.toObject());
    return ref.id;
  }
  async getInspectionsByDate(date) {
    return this._list(await this.inspections.where("date", "==", date).get(), Inspection);
  }

  async addIncident(i) {
    const ref = await this.incidents.add(i.toObject());
    return ref.id;
  }
  async getIncidents() {
    return this._list(await this.incidents.get(), Incident);
  }
  async updateIncident(id, fields) {
    await this.incidents.doc(id).update(fields);
  }
}

// Загрузка библиотеки Firebase с сервера Google (только если заданы настройки)
function loadScript(src) {
  return new Promise((ok, fail) => {
    const s = document.createElement("script");
    s.src = src; s.onload = ok; s.onerror = fail;
    document.head.appendChild(s);
  });
}

// Выбор хранилища: облако, если заданы настройки Firebase, иначе демо-режим
async function createStore() {
  if (FIREBASE_CONFIG.apiKey) {
    try {
      const v = "10.12.2";
      await loadScript("https://www.gstatic.com/firebasejs/" + v + "/firebase-app-compat.js");
      await loadScript("https://www.gstatic.com/firebasejs/" + v + "/firebase-firestore-compat.js");
      firebase.initializeApp(FIREBASE_CONFIG);
      return { store: new FirebaseStore(firebase.firestore()), online: true };
    } catch (e) {
      console.log("Firebase не запустился, включён демо-режим:", e);
    }
  }
  const store = new LocalStore();
  seedDemo(store);
  return { store: store, online: false };
}

// ---------- Демонстрационные данные ----------
// Заполняются один раз при первом запуске в демо-режиме,
// чтобы журнал и сводка руководителя не были пустыми.
function seedDemo(store) {
  if (LS.getItem(store.prefix + "seeded")) return;

  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const names = ["Анна", "Сергей", "Мария", "Игорь", "Елена", "Кирилл", "Дарья", "Максим", "Ольга", "Роман", "Виктория", "Глеб"];
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const tickets = [], inspections = [], incidents = [], rides = [];
  const pad = n => String(n).padStart(2, "0");
  let n = 0;

  const addTicket = (ride, date, time, qty, status, name, phone) => {
    n++;
    tickets.push({
      id: "t_demo" + n, code: Ticket.makeCode(), rideId: ride.id, rideName: ride.name, date: date, time: time,
      qty: qty, price: ride.price, total: ride.price * qty, ownerName: name, phone: phone, status: status,
      createdAt: date + "T09:00:00", usedAt: status === "used" ? date + "T" + time + ":00" : "",
      usedBy: status === "used" ? EMPLOYEES.find(e => e.rideId === ride.id).name : ""
    });
  };

  for (let back = 4; back >= 0; back--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back);
    const date = Schedule.toKey(d);
    RIDES.forEach(ride => {
      // Водный сплав сломался вчера — сегодня по нему продаж нет
      if (ride.id === "raft" && back === 0) return;
      inspections.push({
        id: "i_demo" + date + ride.id, rideId: ride.id, rideName: ride.name, date: date, time: "09:" + pad(10 + Math.floor(rnd() * 40)),
        employee: EMPLOYEES.find(e => e.rideId === ride.id).name,
        items: Object.fromEntries(CHECKLIST.map(c => [c.key, true])), ok: true, comment: ""
      });
      const sessions = new Schedule(PARK, store).getSessions(ride);
      sessions.forEach(time => {
        const [h, m] = time.split(":").map(Number);
        const passed = back > 0 || h * 60 + m < nowMin;
        // Башня сегодня ещё не прошла осмотр — прошедших сеансов по ней не было
        if (ride.id === "tower" && back === 0 && passed) return;
        // Загрузка сеанса: днём и вечером больше, на будущие сеансы продано меньше
        const peak = (h >= 13 && h <= 18) ? 0.35 : 0.15;
        const weekend = [0, 6].includes(d.getDay()) ? 0.2 : 0;
        let target = Math.round(ride.capacity * (passed ? 0.2 + peak + weekend + rnd() * 0.25 : 0.1 + rnd() * 0.3));
        while (target > 0) {
          const qty = Math.min(target, 1 + Math.floor(rnd() * 6));
          target -= qty;
          // Вчера после поломки сплава в 16:20 оставшиеся билеты были отменены
          const cancelled = rnd() < 0.04 || (ride.id === "raft" && back === 1 && time > "16:20");
          addTicket(ride, date, time, qty, cancelled ? "cancelled" : (passed ? "used" : "active"),
            names[Math.floor(rnd() * names.length)], "7916" + String(1000000 + Math.floor(rnd() * 8999999)));
        }
      });
    });
  }

  const today = Schedule.toKey(now);
  const day = k => Schedule.toKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + k));

  // Сегодня осмотр уже прошли все, кроме башни «Ракета» (её осматривают в приложении) и сломанного сплава
  const todayIns = inspections.filter(i => i.date === today && i.rideId === "tower");
  todayIns.forEach(i => inspections.splice(inspections.indexOf(i), 1));
  RIDES.forEach(r => {
    if (r.id === "tower") rides.push({ id: r.id, status: "wait", date: today, updatedAt: today + "T08:00:00", note: "" });
    else if (r.id === "raft") rides.push({ id: r.id, status: "broken", date: day(-1), updatedAt: day(-1) + "T16:20:00", note: "Неисправность насоса" });
    else rides.push({ id: r.id, status: "open", date: today, updatedAt: today + "T09:40:00", note: "" });
  });

  incidents.push({
    id: "x_demo1", rideId: "raft", rideName: findRide("raft").name, date: day(-1), time: "16:20",
    description: "Не работает насос подачи воды в канал, лодки остановились. Пассажиры высажены на станции.",
    reportedBy: "Никитин Павел", status: "open", resolvedAt: "", resolvedBy: ""
  });
  incidents.push({
    id: "x_demo2", rideId: "bumper", rideName: findRide("bumper").name, date: day(-4), time: "13:05",
    description: "Электромобиль № 7 не реагирует на педаль газа. Выведен с площадки.",
    reportedBy: "Гусейнов Тимур", status: "resolved", resolvedAt: day(-4) + "T15:30:00", resolvedBy: "Орлова Марина"
  });

  // Билеты демонстрационного посетителя (телефон +7 900 123-45-67)
  const demoPhone = "79001234567";
  const lastTime = rideKey => { const s = new Schedule(PARK, store).getSessions(findRide(rideKey)); return s[s.length - 1]; };
  addTicket(findRide("coaster"), day(-3), "15:20", 2, "used", "Ислам", demoPhone);
  addTicket(findRide("bumper"), day(-3), "16:00", 2, "used", "Ислам", demoPhone);
  addTicket(findRide("raft"), day(-1), "17:00", 3, "cancelled", "Ислам", demoPhone);
  addTicket(findRide("wheel"), today, lastTime("wheel"), 3, "active", "Ислам", demoPhone);
  addTicket(findRide("carousel"), day(1), "12:00", 1, "active", "Ислам", demoPhone);

  store._set("tickets", tickets);
  store._set("inspections", inspections);
  store._set("incidents", incidents);
  store._set("rides", rides);
  LS.setItem(store.prefix + "seeded", "1");
}
