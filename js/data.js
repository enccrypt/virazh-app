// ===== Справочники: аттракционы и пункты ежедневного осмотра =====

// Класс «Аттракцион»
class Ride {
  constructor(o) {
    this.id = o.id;
    this.name = o.name;
    this.shortName = o.shortName;   // короткое название для списков
    this.icon = o.icon;
    this.group = o.group;           // extreme — экстрим, family — семейный, kids — детский
    this.risk = o.risk;             // степень биомеханического риска: RB-1, RB-2, RB-3
    this.description = o.description;
    this.minHeight = o.minHeight;   // минимальный рост пассажира, см
    this.minAge = o.minAge;         // минимальный возраст, лет
    this.duration = o.duration;     // длительность сеанса, мин
    this.interval = o.interval;     // как часто начинаются сеансы, мин
    this.capacity = o.capacity;     // мест в одном сеансе
    this.price = o.price;           // цена билета, ₽
  }

  // Текст ограничений для посетителя
  limitsText() {
    const parts = [];
    if (this.minHeight) parts.push("рост от " + this.minHeight + " см");
    if (this.minAge) parts.push("возраст от " + this.minAge + " лет");
    return parts.length ? parts.join(", ") : "без ограничений";
  }
}

const GROUPS = {
  extreme: "Экстрим",
  family: "Семейные",
  kids: "Детские"
};

const RIDES = [
  new Ride({ id: "coaster", name: "Американские горки «Вираж»", shortName: "Горки «Вираж»", icon: "🎢", group: "extreme", risk: "RB-1",
    description: "Скоростная катальная гора с мёртвой петлёй и крутым спуском с высоты 20 м",
    minHeight: 140, minAge: 12, duration: 4, interval: 20, capacity: 24, price: 650 }),
  new Ride({ id: "tower", name: "Башня свободного падения «Ракета»", shortName: "Башня «Ракета»", icon: "🚀", group: "extreme", risk: "RB-1",
    description: "Подъём под самый купол на высоту 25 м и свободное падение",
    minHeight: 130, minAge: 12, duration: 3, interval: 20, capacity: 16, price: 550 }),
  new Ride({ id: "wheel", name: "Колесо обозрения «Панорама»", shortName: "Колесо «Панорама»", icon: "🎡", group: "family", risk: "RB-2",
    description: "Кабины на 6 человек, полный оборот за 12 минут, вид на весь парк под куполом",
    minHeight: 0, minAge: 0, duration: 12, interval: 30, capacity: 48, price: 400 }),
  new Ride({ id: "bumper", name: "Автодром", shortName: "Автодром", icon: "🚗", group: "family", risk: "RB-2",
    description: "Электромобили с мягкими бамперами на крытой площадке",
    minHeight: 120, minAge: 7, duration: 5, interval: 15, capacity: 20, price: 350 }),
  new Ride({ id: "carousel", name: "Карусель «Лошадки»", shortName: "Карусель «Лошадки»", icon: "🎠", group: "kids", risk: "RB-3",
    description: "Классическая двухъярусная карусель с музыкой. Дети до 5 лет — со взрослым",
    minHeight: 90, minAge: 3, duration: 4, interval: 15, capacity: 30, price: 250 }),
  new Ride({ id: "raft", name: "Водный сплав «Река»", shortName: "Сплав «Река»", icon: "🛶", group: "family", risk: "RB-2",
    description: "Сплав на круглых лодках по искусственной реке с порогами и водопадом",
    minHeight: 110, minAge: 6, duration: 8, interval: 30, capacity: 20, price: 450 })
];

function findRide(id) {
  return RIDES.find(r => r.id === id);
}

// Пункты ежедневного осмотра аттракциона перед началом работы
const CHECKLIST = [
  { key: "fence",     text: "Ограждения, входные калитки и площадки посадки исправны" },
  { key: "seats",     text: "Пассажирские места и кабины без повреждений" },
  { key: "restraint", text: "Удерживающие устройства (ремни, рамы, замки) работают" },
  { key: "brakes",    text: "Тормозная система и аварийная остановка проверены" },
  { key: "test",      text: "Выполнен пробный пуск без пассажиров" },
  { key: "signs",     text: "Таблички с правилами и ограничениями на месте" }
];
