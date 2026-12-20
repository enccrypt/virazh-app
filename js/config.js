// ===== Настройки приложения «Вираж» =====

// 1. Подключение к облачной базе Firebase Firestore.
// Если apiKey пустой, приложение работает в демо-режиме:
// все данные хранятся в памяти браузера (localStorage) на этом устройстве.
const FIREBASE_CONFIG = {
  apiKey: "",
  authDomain: "",
  projectId: "",
  storageBucket: "",
  messagingSenderId: "",
  appId: ""
};

// 2. Настройки парка аттракционов
const PARK = {
  name: "Вираж",
  fullName: "Парк аттракционов «Вираж»",
  slogan: "Всесезонный крытый парк развлечений",
  address: "г. Москва, Парковая ул., д. 7",
  phone: "+7 (495) 100-20-30",
  openHour: 10,        // начало работы парка (час)
  closeHour: 21,       // окончание работы парка (час)
  daysAhead: 7,        // на сколько дней вперёд продаются билеты
  maxTickets: 6,       // сколько билетов можно купить за один раз
  stopSaleMinutes: 5   // за сколько минут до начала сеанса закрывается продажа
};

// 3. Сотрудники, которые входят в приложение по PIN-коду.
// role: "operator" — оператор аттракциона, "manager" — начальник службы эксплуатации
const EMPLOYEES = [
  { id: "e1", name: "Ковалёв Дмитрий",    role: "operator", rideId: "coaster",  pin: "1111" },
  { id: "e2", name: "Сафина Алина",       role: "operator", rideId: "tower",    pin: "2222" },
  { id: "e3", name: "Лебедев Артём",      role: "operator", rideId: "wheel",    pin: "3333" },
  { id: "e4", name: "Гусейнов Тимур",     role: "operator", rideId: "bumper",   pin: "4444" },
  { id: "e5", name: "Ильина Ольга",       role: "operator", rideId: "carousel", pin: "5555" },
  { id: "e6", name: "Никитин Павел",      role: "operator", rideId: "raft",     pin: "6666" },
  { id: "m1", name: "Орлова Марина",      role: "manager",  rideId: null,       pin: "7777" }
];
