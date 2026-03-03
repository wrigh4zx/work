/*
  Work Week Scheduler
  - Stores data in localStorage key: workWeekSchedule
  - Mobile-focused editing with two dropdowns: Time + AM/PM
*/

const STORAGE_KEY = "workWeekSchedule";
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const WEEKDAY_MESSAGES = {
  Sunday: "Sunday reset mode: plan a light start and ease in.",
  Monday: "Monday momentum: one strong start sets the tone.",
  Tuesday: "Tuesday energy: keep the streak alive.",
  Wednesday: "Midweek win: you are halfway there.",
  Thursday: "Thursday push: finish strong before the weekend.",
  Friday: "Friday vibes: payday is here — finish proud!",
  Saturday: "Saturday shift, weekend spirit: keep it smooth."
};

const timeOptions = buildTimeOptions(15);
let scheduleData = null;
let editingDayIndex = null;
let dayChangeWatcher = null;

const weekGrid = document.getElementById("weekGrid");
const dayCardTemplate = document.getElementById("dayCardTemplate");
const todayDisplay = document.getElementById("todayDisplay");

init();

function init() {
  renderHeaderDate();
  scheduleData = loadSchedule();
  expirePastDays();
  renderWeek();
  startDayChangeWatcher();
}

function buildTimeOptions(interval = 15) {
  const values = [];
  for (let minutes = 0; minutes < 12 * 60; minutes += interval) {
    const hour24 = Math.floor(minutes / 60);
    const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
    const mins = (minutes % 60).toString().padStart(2, "0");
    values.push(`${hour12}:${mins}`);
  }
  return values;
}

function parseTimeToMinutes(time12, period) {
  if (!time12 || !period || !/^\d{1,2}:\d{2}$/.test(time12)) {
    return NaN;
  }

  const [hText, mText] = time12.split(":");
  const hour12 = Number(hText);
  const minute = Number(mText);

  if (hour12 < 1 || hour12 > 12 || minute < 0 || minute > 59) {
    return NaN;
  }

  const normalizedHour = hour12 === 12 ? 0 : hour12;
  const hour24 = period === "PM" ? normalizedHour + 12 : normalizedHour;
  return hour24 * 60 + minute;
}

function getDateISO(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getWeekOrRollingWindowDates() {
  const now = new Date();
  const startOfWeek = new Date(now);
  startOfWeek.setHours(0, 0, 0, 0);
  startOfWeek.setDate(now.getDate() - now.getDay());

  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(startOfWeek);
    date.setDate(startOfWeek.getDate() + index);
    return date;
  });
}

function createEmptyDay() {
  return {
    enabled: false,
    startTime: "",
    startPeriod: "",
    endTime: "",
    endPeriod: "",
    desc: ""
  };
}

function createDefaultSchedule() {
  const weekDates = getWeekOrRollingWindowDates();
  const days = weekDates.map((date) => ({
    dateISO: getDateISO(date),
    ...createEmptyDay()
  }));

  return {
    anchorDateISO: days[0].dateISO,
    days
  };
}

function createSeedSchedule() {
  const seeded = createDefaultSchedule();
  const todayIndex = new Date().getDay();

  if (seeded.days[todayIndex]) {
    seeded.days[todayIndex] = {
      ...seeded.days[todayIndex],
      enabled: true,
      startTime: "8:00",
      startPeriod: "AM",
      endTime: "12:00",
      endPeriod: "PM",
      desc: "Produce"
    };
  }

  return seeded;
}

function normalizeDay(day) {
  if (!day || typeof day !== "object") {
    return createEmptyDay();
  }

  if (
    typeof day.enabled === "boolean" ||
    typeof day.startTime === "string" ||
    typeof day.startPeriod === "string" ||
    typeof day.endTime === "string" ||
    typeof day.endPeriod === "string" ||
    typeof day.desc === "string"
  ) {
    return {
      enabled: Boolean(day.enabled),
      startTime: typeof day.startTime === "string" ? day.startTime : "",
      startPeriod: day.startPeriod === "AM" || day.startPeriod === "PM" ? day.startPeriod : "",
      endTime: typeof day.endTime === "string" ? day.endTime : "",
      endPeriod: day.endPeriod === "AM" || day.endPeriod === "PM" ? day.endPeriod : "",
      desc: typeof day.desc === "string" ? day.desc : ""
    };
  }

  if (typeof day.time === "string" || typeof day.period === "string") {
    const startMinutes = parseTimeToMinutes(day.time, day.period);
    if (Number.isNaN(startMinutes)) {
      return createEmptyDay();
    }
    const endMinutes = Math.min(startMinutes + 60, 23 * 60 + 45);
    const startPair = formatMinutesTo12hPair(startMinutes);
    const endPair = formatMinutesTo12hPair(endMinutes);
    return {
      enabled: Boolean(day.enabled),
      startTime: startPair.time,
      startPeriod: startPair.period,
      endTime: endPair.time,
      endPeriod: endPair.period,
      desc: ""
    };
  }

  const oldShift = day.amShift?.enabled ? day.amShift : day.pmShift?.enabled ? day.pmShift : null;
  if (!oldShift) {
    return createEmptyDay();
  }

  const oldStart = oldShift.start || "";
  if (!/^\d{2}:\d{2}$/.test(oldStart)) {
    return createEmptyDay();
  }

  const [hText, mText] = oldStart.split(":");
  const hour24 = Number(hText);
  const minute = Number(mText);
  const period = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;

  return {
    enabled: true,
    startTime: `${hour12}:${minute.toString().padStart(2, "0")}`,
    startPeriod: period,
    endTime: "",
    endPeriod: "",
    desc: typeof oldShift.desc === "string" ? oldShift.desc : ""
  };
}

function formatMinutesTo12hPair(totalMinutes) {
  const safe = Math.max(0, Math.min(23 * 60 + 59, totalMinutes));
  const hours24 = Math.floor(safe / 60);
  const minutes = safe % 60;
  const period = hours24 >= 12 ? "PM" : "AM";
  const hour12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return {
    time: `${hour12}:${minutes.toString().padStart(2, "0")}`,
    period
  };
}

function normalizeImportedData(raw) {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.days)) {
    throw new Error("Invalid schedule payload");
  }

  return {
    anchorDateISO: typeof raw.anchorDateISO === "string" ? raw.anchorDateISO : "",
    days: raw.days.slice(0, 7).map((day) => ({
      dateISO: typeof day?.dateISO === "string" ? day.dateISO : "",
      ...normalizeDay(day)
    }))
  };
}

function normalizeToCurrentWindow(sourceSchedule) {
  const base = createDefaultSchedule();

  if (!sourceSchedule || !Array.isArray(sourceSchedule.days)) {
    return base;
  }

  const byDate = new Map(
    sourceSchedule.days
      .filter((day) => typeof day.dateISO === "string")
      .map((day) => [day.dateISO, day])
  );

  base.days = base.days.map((day) => {
    const existing = byDate.get(day.dateISO);
    if (!existing) {
      return day;
    }

    const normalized = normalizeDay(existing);
    return {
      dateISO: day.dateISO,
      ...normalized
    };
  });

  return base;
}

function loadSchedule() {
  const raw = localStorage.getItem(STORAGE_KEY);

  if (!raw) {
    const seeded = createSeedSchedule();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
    return seeded;
  }

  try {
    const parsed = JSON.parse(raw);
    const normalized = normalizeImportedData(parsed);

    if (normalized.anchorDateISO !== createDefaultSchedule().anchorDateISO) {
      const adjusted = normalizeToCurrentWindow(normalized);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(adjusted));
      return adjusted;
    }

    const inWindow = normalizeToCurrentWindow(normalized);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(inWindow));
    return inWindow;
  } catch (error) {
    console.warn("Schedule data invalid, resetting to seed schedule.", error);
    const seeded = createSeedSchedule();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
    return seeded;
  }
}

function saveSchedule() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(scheduleData));
}

function expirePastDays() {
  const todayISO = getDateISO(new Date());
  let changed = false;

  const expectedAnchor = createDefaultSchedule().anchorDateISO;
  if (scheduleData.anchorDateISO !== expectedAnchor) {
    scheduleData = normalizeToCurrentWindow(scheduleData);
    changed = true;
  }

  scheduleData.days.forEach((day) => {
    if (day.dateISO < todayISO && (day.enabled || day.startTime || day.startPeriod || day.endTime || day.endPeriod || day.desc)) {
      day.enabled = false;
      day.startTime = "";
      day.startPeriod = "";
      day.endTime = "";
      day.endPeriod = "";
      day.desc = "";
      changed = true;
    }
  });

  if (changed) {
    saveSchedule();
  }
}

function renderHeaderDate() {
  const now = new Date();
  todayDisplay.textContent = `Today: ${now.toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric"
  })}`;
}

function renderWeek() {
  weekGrid.innerHTML = "";

  const entries = getDisplayDayEntries();

  entries.forEach((entry, displayIndex) => {
    const { day, index } = entry;
    const card = dayCardTemplate.content.firstElementChild.cloneNode(true);
    card.dataset.dayIndex = String(index);
    card.style.setProperty("--stack-index", String(displayIndex));
    card.style.setProperty("--stack-z", String(300 - displayIndex));

    const date = new Date(`${day.dateISO}T00:00:00`);
    const dayName = DAY_NAMES[date.getDay()];

    card.querySelector(".day-date").textContent = date.toLocaleDateString(undefined, {
      weekday: "long",
      month: "short",
      day: "numeric",
      year: "numeric"
    });

    if (day.dateISO === getDateISO(new Date())) {
      card.classList.add("today");
    }

    if (displayIndex === 0) {
      card.classList.add("featured-day");
    }

    updateSummaryText(card, day, dayName);
    wireCardButtons(card, index);

    if (editingDayIndex === index) {
      enableEditMode(card, day);
    }

    weekGrid.append(card);
  });
}

function getDisplayDayEntries() {
  const todayISO = getDateISO(new Date());
  const entries = scheduleData.days.map((day, index) => ({ day, index }));
  const todayPosition = entries.findIndex((entry) => entry.day.dateISO === todayISO);

  if (todayPosition <= 0) {
    return entries;
  }

  return entries.slice(todayPosition).concat(entries.slice(0, todayPosition));
}

function updateSummaryText(card, day, dayName) {
  const summary = card.querySelector(".time-summary");
  const message = card.querySelector(".day-message");

  summary.textContent =
    day.enabled && day.startTime && day.startPeriod && day.endTime && day.endPeriod
      ? `${day.startTime} ${day.startPeriod} - ${day.endTime} ${day.endPeriod}${day.desc ? ` (${day.desc})` : ""}`
      : "No shift set";
  message.textContent = WEEKDAY_MESSAGES[dayName] || "Have a great shift today.";
}

function wireCardButtons(card, index) {
  const editBtn = card.querySelector(".edit-btn");
  const cancelBtn = card.querySelector(".cancel-btn");
  const form = card.querySelector(".edit-mode");

  editBtn.addEventListener("click", () => {
    editingDayIndex = index;
    renderWeek();
  });

  cancelBtn.addEventListener("click", () => {
    editingDayIndex = null;
    renderWeek();
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const draft = collectDayForm(card);
    const errorMessage = validateDayDraft(draft);
    const errorEl = card.querySelector(".error-message");

    if (errorMessage) {
      errorEl.textContent = errorMessage;
      return;
    }

    scheduleData.days[index] = {
      dateISO: scheduleData.days[index].dateISO,
      ...draft
    };

    saveSchedule();
    editingDayIndex = null;
    renderWeek();
  });
}

function enableEditMode(card, day) {
  card.querySelector(".view-mode").hidden = true;
  card.querySelector(".edit-mode").hidden = false;
  card.querySelector(".edit-btn").hidden = true;

  const startTimeSelect = card.querySelector(".start-time-select");
  const startPeriodSelect = card.querySelector(".start-period-select");
  const endTimeSelect = card.querySelector(".end-time-select");
  const endPeriodSelect = card.querySelector(".end-period-select");
  const descInput = card.querySelector(".desc-input");

  populateTimeSelect(startTimeSelect, day.startTime);
  populateTimeSelect(endTimeSelect, day.endTime);
  startPeriodSelect.value = day.startPeriod || "";
  endPeriodSelect.value = day.endPeriod || "";
  descInput.value = day.desc || "";
}

function populateTimeSelect(selectEl, selectedValue) {
  selectEl.innerHTML = "";
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Select time";
  selectEl.append(placeholder);

  timeOptions.forEach((time) => {
    const option = document.createElement("option");
    option.value = time;
    option.textContent = time;
    selectEl.append(option);
  });

  selectEl.value = timeOptions.includes(selectedValue) ? selectedValue : "";
}

function collectDayForm(card) {
  const startTime = card.querySelector(".start-time-select").value;
  const startPeriod = card.querySelector(".start-period-select").value;
  const endTime = card.querySelector(".end-time-select").value;
  const endPeriod = card.querySelector(".end-period-select").value;
  const desc = card.querySelector(".desc-input").value.trim();

  if (!startTime && !startPeriod && !endTime && !endPeriod && !desc) {
    return {
      enabled: false,
      startTime: "",
      startPeriod: "",
      endTime: "",
      endPeriod: "",
      desc: ""
    };
  }

  return {
    enabled: true,
    startTime,
    startPeriod,
    endTime,
    endPeriod,
    desc
  };
}

function validateDayDraft(dayDraft) {
  if (!dayDraft.enabled) {
    return "";
  }

  if (!dayDraft.startTime || !dayDraft.startPeriod || !dayDraft.endTime || !dayDraft.endPeriod) {
    return "Select start and end time with AM/PM.";
  }

  const startMinutes = parseTimeToMinutes(dayDraft.startTime, dayDraft.startPeriod);
  const endMinutes = parseTimeToMinutes(dayDraft.endTime, dayDraft.endPeriod);

  if (Number.isNaN(startMinutes) || Number.isNaN(endMinutes)) {
    return "Please choose a valid time.";
  }

  if (endMinutes <= startMinutes) {
    return "End time must be later than start time.";
  }

  return "";
}

function startDayChangeWatcher() {
  let currentDateISO = getDateISO(new Date());

  if (dayChangeWatcher) {
    clearInterval(dayChangeWatcher);
  }

  dayChangeWatcher = window.setInterval(() => {
    const nowISO = getDateISO(new Date());
    if (nowISO !== currentDateISO) {
      currentDateISO = nowISO;
      renderHeaderDate();
      scheduleData = normalizeToCurrentWindow(scheduleData);
      expirePastDays();
      if (editingDayIndex !== null) {
        editingDayIndex = null;
      }
      renderWeek();
    }
  }, 60 * 1000);
}
