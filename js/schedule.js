// ===== Расписание сеансов и свободные места =====
class Schedule {
  constructor(settings, store) {
    this.s = settings;
    this.store = store;
  }

  // Дата в формате "ГГГГ-ММ-ДД"
  static toKey(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  static todayKey() { return Schedule.toKey(new Date()); }

  // "12:40" -> 760 минут от начала суток
  static toMinutes(time) {
    const [h, m] = time.split(":").map(Number);
    return h * 60 + m;
  }
  static nowMinutes() {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  }
  // Отметка времени по местному времени: "2026-12-20T12:07:31"
  static stamp() {
    const d = new Date();
    return Schedule.toKey(d) + "T" + d.toTimeString().slice(0, 8);
  }
  static fromMinutes(min) {
    return String(Math.floor(min / 60)).padStart(2, "0") + ":" + String(min % 60).padStart(2, "0");
  }

  // Дни, на которые продаются билеты: сегодня и ещё daysAhead - 1 дней
  getDays() {
    const days = [];
    const t = new Date();
    for (let i = 0; i < this.s.daysAhead; i++) days.push(new Date(t.getFullYear(), t.getMonth(), t.getDate() + i));
    return days;
  }

  // Все сеансы аттракциона за день: от открытия парка с шагом interval,
  // последний сеанс должен закончиться до закрытия парка
  getSessions(ride) {
    const list = [];
    const end = this.s.closeHour * 60;
    for (let t = this.s.openHour * 60; t + ride.duration <= end; t += ride.interval) list.push(Schedule.fromMinutes(t));
    return list;
  }

  // Занятые места по каждому сеансу: { "12:40": 5, ... }
  async getBusySeats(ride, date) {
    const tickets = await this.store.getTicketsByDate(date);
    const busy = {};
    tickets
      .filter(t => t.rideId === ride.id && t.status !== "cancelled")
      .forEach(t => busy[t.time] = (busy[t.time] || 0) + t.qty);
    return busy;
  }

  // Сеансы с количеством свободных мест. Для сегодняшнего дня
  // убираются сеансы, продажа на которые уже закрыта
  async getSessionsWithSeats(ride, date) {
    const busy = await this.getBusySeats(ride, date);
    const isToday = date === Schedule.todayKey();
    const now = Schedule.nowMinutes();
    return this.getSessions(ride)
      .filter(time => !isToday || Schedule.toMinutes(time) - this.s.stopSaleMinutes > now)
      .map(time => ({ time: time, free: Math.max(0, ride.capacity - (busy[time] || 0)) }));
  }

  async getFreeSeats(ride, date, time) {
    const busy = await this.getBusySeats(ride, date);
    return ride.capacity - (busy[time] || 0);
  }
}
