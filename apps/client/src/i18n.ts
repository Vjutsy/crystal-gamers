const dict = {
  uk: {
    solo: "Одиночна гра",
    qualityLowered: "Якість знижено до «низької» для плавності (⚙ — змінити)",
    fps: (fps: number, ms: number, draws: number, meshes: number) =>
      `${fps.toFixed(0)} FPS · ${ms.toFixed(1)} мс · ${draws} викл. малювання · ${meshes} сіток`,
    online: (n: number, room: string, ping: number) => `Кімната ${room} · гравців: ${n} · пінг ${ping} мс`,
    crystals: (n: number, total: number) => `Кристали: ${n} / ${total}`,
    spirits: (brought: number, need: number, withYou: number) =>
      `Духи: здано ${brought} / ${need}${withYou > 0 ? ` · з тобою ${withYou}` : ""}`,
    guard: (up: boolean, left: number) =>
      up ? "Оберіг: ✦ є" : `Оберіг: відновиться за ${Math.ceil(left)} с`,
    boss: "Ворон-чаклун",
    bossDown: "Ворона переможено!",
    bossTips: {
      start:
        "Ворон у повітрі — мечем не дістати. Кидай у нього зброю (ПКМ) і відбивай його кулі щитом, щоб збити",
      grounded: "Збили! Бий, поки лежить, — гепання Рубфіра найсильніше",
      dive: "Тінь на землі — Ворон зараз упаде туди. Відбіжи!",
      phase2: "Ворон лютішає: частіше чаклує й кличе Бігунів",
      phase3: "Остання сила Ворона — тримайтеся разом!",
    },
    done: {
      title: "Рівень пройдено!",
      time: (t: string) => `Час: ${t}`,
      crystals: (n: number, total: number) => `Зібрано кристалів: ${n} / ${total}`,
      again: "Ще раз",
      lobby: "У лобі",
      you: "Ти",
      spirits: (n: number, total: number) => `Духів урятовано: ${n} / ${total}`,
      cols: ["", "Герой", "Падіння", "Нокаути", "Підняв друзів"],
      best: (name: string) => `Найкращий рятівник: ${name}`,
    },
    hint: "WASD / стрілки — рух, Пробіл — стрибок (ще раз у повітрі — прийом героя), Shift — спін-деш (тримай і відпусти), ЛКМ — удар, ПКМ — кинути зброю, E — підняти друга",
    hintShort: "H — керування · Esc — пауза",
    pause: {
      title: "Пауза",
      soloNote: "Гру зупинено",
      onlineNote: "Гра триває: друзі грають далі",
      resume: "Продовжити (Esc)",
      settings: "Звук і якість",
      lobby: "Вийти в лобі",
      mark: "⏸ пауза",
      keys: [
        ["WASD / стрілки", "рух"],
        ["Пробіл", "стрибок; ще раз у повітрі — прийом героя"],
        ["Shift", "спін-деш: тримай — заряд, відпусти — ривок"],
        ["ЛКМ", "удар (миша — куди цілити)"],
        ["ПКМ", "кинути зброю"],
        ["E", "підняти друга, що впав"],
        ["H", "підказка з керуванням"],
        ["M", "звук увімк./вимк."],
        ["F3", "лічильник FPS"],
      ] as [string, string][],
    },
    lessons: {
      spring: () => "Пружина: стань на неї — підкине вгору",
      booster: () => "Прискорювач: пробіжи по ньому — кине вперед",
      spikes: () => "Шипи! Перестрибни (Пробіл)",
      crate: () => "Ящик: розбий ударами (ЛКМ)",
      lever: () => "Важіль: вдар (ЛКМ) або влуч кинутою зброєю (ПКМ) — відчинить браму",
      plate: (h: string | null) =>
        h === "rubfir"
          ? "Плита: стрибни і вдар згори (Пробіл ще раз у повітрі)"
          : "Плиту продавлює лише Рубфір — ударом згори",
      cracked: (h: string | null) =>
        h === "rubfir"
          ? "Тріснута стіна: твій удар (ЛКМ) ламає її відразу"
          : "Тріснута стіна: бий (ЛКМ) багато разів — або поклич Рубфіра",
      totem: (h: string | null) =>
        h === "nevetes"
          ? "Тотем: підстав щит під його стрілу — вона полетить назад і розіб'є його"
          : "Тотем стріляє. Його розбиває лише стріла, відбита щитом Неветес",
      cage: () => "Клітка з духом: розбий (ЛКМ) — дух полетить за тобою",
      spiritGate: () => "Брама духів: приведи сюди духів із кліток, і вона розчиниться",
      enemy: () => "Ворог! ЛКМ — удар, ПКМ — кинути зброю",
      revive: () => "Друг упав: підійди й натисни E",
    },
    invite: "Скопіювати запрошення",
    disconnected: "(зв'язок втрачено)",
    copied: "Посилання скопійовано ✓",
    lobby: {
      name: "Нікнейм",
      namePlaceholder: "Як тебе звати?",
      create: "Створити кімнату",
      or: "або зайти за кодом",
      join: "Приєднатися",
      solo: "Грати соло",
      connecting: "Підключення…",
      waking: (s: number) => `Сервер прокидається (безкоштовний хостинг спить, до хвилини)… ${s} с`,
      errors: {
        badCode: "Код — це 4 символи, наприклад K7QM.",
        "not-found": "Такої кімнати немає. Перевір код або створи нову.",
        full: "Кімната заповнена (максимум 4 гравці).",
        unreachable: "Не вдалося достукатися до сервера. Спробуй ще раз або грай соло.",
        "hero-taken": "Цього героя щойно взяв хтось інший — обери іншого.",
      },
    },
    picker: {
      title: "Обери героя",
      play: "Грати",
      back: "Назад",
      takenBy: (name: string) => `зайнято: ${name}`,
      stats: { speed: "Швидкість", accel: "Розгін", jump: "Стрибок", stability: "Стійкість" },
      tricks: {
        none: "",
        pound: "Пробіл у повітрі — удар об землю",
        doubleJump: "Пробіл у повітрі — подвійний стрибок",
        airDash: "Пробіл у повітрі — ривок",
        ramSpin: "Спін-деш — таран",
      },
    },
  },
  en: {
    solo: "Solo play",
    qualityLowered: "Quality lowered to “low” to keep it smooth (⚙ to change)",
    fps: (fps: number, ms: number, draws: number, meshes: number) =>
      `${fps.toFixed(0)} FPS · ${ms.toFixed(1)} ms · ${draws} draw calls · ${meshes} meshes`,
    online: (n: number, room: string, ping: number) => `Room ${room} · players: ${n} · ping ${ping} ms`,
    crystals: (n: number, total: number) => `Crystals: ${n} / ${total}`,
    spirits: (brought: number, need: number, withYou: number) =>
      `Spirits: ${brought} / ${need} brought${withYou > 0 ? ` · ${withYou} with you` : ""}`,
    guard: (up: boolean, left: number) => (up ? "Guard: ✦ up" : `Guard: back in ${Math.ceil(left)} s`),
    boss: "Raven Sorcerer",
    bossDown: "The Raven is defeated!",
    bossTips: {
      start:
        "The Raven is up in the air — swords can't reach it. Throw your weapon at it (RMB) and bounce its orbs back with a shield to bring it down",
      grounded: "It's down! Hit it while it lies there — Rubfir's slam hits hardest",
      dive: "A shadow on the ground — the Raven is about to crash there. Run!",
      phase2: "The Raven grows angry: more spells, more Runners",
      phase3: "The Raven's last strength — stick together!",
    },
    done: {
      title: "Level complete!",
      time: (t: string) => `Time: ${t}`,
      crystals: (n: number, total: number) => `Crystals found: ${n} / ${total}`,
      again: "Play again",
      lobby: "To the lobby",
      you: "You",
      spirits: (n: number, total: number) => `Spirits rescued: ${n} / ${total}`,
      cols: ["", "Hero", "Falls", "Knock-outs", "Friends revived"],
      best: (name: string) => `Best rescuer: ${name}`,
    },
    hint: "WASD / arrows — move, Space — jump (again in the air — hero trick), Shift — spin dash (hold and release), LMB — hit, RMB — throw your weapon, E — revive a friend",
    hintShort: "H — controls · Esc — pause",
    pause: {
      title: "Paused",
      soloNote: "The game is stopped",
      onlineNote: "The game goes on: your friends keep playing",
      resume: "Resume (Esc)",
      settings: "Sound and quality",
      lobby: "Back to the lobby",
      mark: "⏸ paused",
      keys: [
        ["WASD / arrows", "move"],
        ["Space", "jump; again in the air — hero trick"],
        ["Shift", "spin dash: hold to charge, release to dash"],
        ["LMB", "hit (aim with the mouse)"],
        ["RMB", "throw your weapon"],
        ["E", "revive a friend who is down"],
        ["H", "controls hint"],
        ["M", "sound on/off"],
        ["F3", "FPS meter"],
      ] as [string, string][],
    },
    lessons: {
      spring: () => "Spring: step on it to bounce up",
      booster: () => "Booster: run over it to be flung forward",
      spikes: () => "Spikes! Jump over them (Space)",
      crate: () => "Crate: break it with blows (LMB)",
      lever: () => "Lever: hit it (LMB) or throw your weapon at it (RMB) to open the gate",
      plate: (h: string | null) =>
        h === "rubfir"
          ? "Plate: jump and slam down (Space again in the air)"
          : "Only Rubfir can press this plate, slamming down from a jump",
      cracked: (h: string | null) =>
        h === "rubfir"
          ? "Cracked wall: one blow of yours (LMB) breaks it"
          : "Cracked wall: hit it (LMB) many times — or call Rubfir",
      totem: (h: string | null) =>
        h === "nevetes"
          ? "Totem: block its bolt with your shield and it flies back to smash it"
          : "The totem shoots. Only a bolt bounced back by Nevetes' shield breaks it",
      cage: () => "Spirit cage: break it (LMB) and the spirit follows you",
      spiritGate: () => "Spirit gate: bring spirits from the cages and it melts away",
      enemy: () => "Enemy! LMB — hit, RMB — throw your weapon",
      revive: () => "A friend is down: go to them and press E",
    },
    invite: "Copy invite link",
    disconnected: "(connection lost)",
    copied: "Link copied ✓",
    lobby: {
      name: "Nickname",
      namePlaceholder: "What's your name?",
      create: "Create room",
      or: "or join by code",
      join: "Join",
      solo: "Play solo",
      connecting: "Connecting…",
      waking: (s: number) => `Server is waking up (free hosting sleeps, up to a minute)… ${s} s`,
      errors: {
        badCode: "A code is 4 characters, e.g. K7QM.",
        "not-found": "No such room. Check the code or create a new one.",
        full: "The room is full (4 players max).",
        unreachable: "Could not reach the server. Try again or play solo.",
        "hero-taken": "Someone just took this hero — pick another one.",
      },
    },
    picker: {
      title: "Choose your hero",
      play: "Play",
      back: "Back",
      takenBy: (name: string) => `taken: ${name}`,
      stats: { speed: "Speed", accel: "Acceleration", jump: "Jump", stability: "Stability" },
      tricks: {
        none: "",
        pound: "Space in the air — ground slam",
        doubleJump: "Space in the air — double jump",
        airDash: "Space in the air — dash",
        ramSpin: "Spin dash — battering ram",
      },
    },
  },
};

export type Lang = keyof typeof dict;

export const lang: Lang = navigator.language.toLowerCase().startsWith("uk") ? "uk" : "en";
export const tr = dict[lang];
