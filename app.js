/**
 * Work Week Scheduler – app.js
 * Pure Vanilla JS, no dependencies.
 * Stores data in localStorage under key "workWeekSchedule".
 */

"use strict";

// ─────────────────────────────────────────────
// CONSTANTS
// ─────────────────────────────────────────────

const LS_KEY   = "workWeekSchedule";
const INTERVAL = 15; // minutes between time slots

// Quick-pick labels shown on the edit buttons
const QUICK_PICKS = ["Produce", "Cardboard", "Front End", "Register", "Closing", "Off"];

// Day names starting Sunday
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// ─────────────────────────────────────────────
// TIME HELPERS
// ─────────────────────────────────────────────

/**
 * Build an array of time strings ("HH:MM" 24-hour) in INTERVAL-minute steps.
 * @param {number} interval - step in minutes (default 15)
 * @returns {string[]}
 */
function buildTimeOptions(interval = INTERVAL) {
  const times = [];
  for (let h = 0; h < 24; h++) {
    for (let m = 0; m < 60; m += interval) {
      times.push(
        `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`
      );
    }
  }
  return times;
}

/** All available time values, built once */
const ALL_TIMES = buildTimeOptions();

/**
 * Convert 24-hour "HH:MM" to human-friendly 12-hour "h:mm AM/PM".
 * @param {string} hhmm
 * @returns {string}
 */
function formatTime12h(hhmm) {
  if (!hhmm) return "";
  const [hStr, mStr] = hhmm.split(":");
  let h = parseInt(hStr, 10);
  const m = mStr;
  const period = h < 12 ? "AM" : "PM";
  if (h === 0) h = 12;
  else if (h > 12) h -= 12;
  return `${h}:${m} ${period}`;
}

/**
 * Convert "HH:MM" to total minutes from midnight.
 * @param {string} hhmm
 * @returns {number}
 */
function parseTimeToMinutes(hhmm) {
  if (!hhmm) return 0;
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

// ─────────────────────────────────────────────
// DATE HELPERS
// ─────────────────────────────────────────────

/**
 * Return today's date as "YYYY-MM-DD" local time.
 * @returns {string}
 */
function todayISO() {
  const d = new Date();
  return localISO(d);
}

/**
 * Format a Date object as "YYYY-MM-DD" in local time.
 * @param {Date} date
 * @returns {string}
 */
function localISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Return the ISO date string for the Sunday that starts the current calendar week.
 * @returns {string}
 */
function currentWeekSundayISO() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  const dow = d.getDay(); // 0=Sun … 6=Sat
  d.setDate(d.getDate() - dow);
  return localISO(d);
}

/**
 * Return an array of 7 ISO date strings for the current calendar week (Sun–Sat).
 * @returns {string[]}
 */
function getWeekOrRollingWindowDates() {
  const sundayISO = currentWeekSundayISO();
  const sunday = new Date(sundayISO + "T00:00:00");
  const dates = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(sunday);
    d.setDate(sunday.getDate() + i);
    dates.push(localISO(d));
  }
  return dates;
}

/**
 * Format an ISO date string for display, e.g. "Mon, Mar 3".
 * @param {string} iso
 * @returns {string}
 */
function formatDisplayDate(iso) {
  // Parse as local midnight to avoid timezone issues
  const [y, mo, d] = iso.split("-").map(Number);
  const date = new Date(y, mo - 1, d);
  return date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

// ─────────────────────────────────────────────
// DEFAULT SHIFT OBJECT
// ─────────────────────────────────────────────

/**
 * Create a blank (disabled) shift object.
 * @returns {{enabled: boolean, start: string, end: string, desc: string}}
 */
function defaultShift() {
  return { enabled: false, start: "", end: "", desc: "" };
}

/**
 * Create a default day data object for a given ISO date.
 * @param {string} dateISO
 * @returns {object}
 */
function defaultDay(dateISO) {
  return {
    dateISO,
    amShift: defaultShift(),
    pmShift: defaultShift(),
  };
}

// ─────────────────────────────────────────────
// LOCALSTORAGE
// ─────────────────────────────────────────────

/**
 * Load the schedule from localStorage. Returns null if nothing saved.
 * @returns {{anchorDateISO: string, days: object[]}|null}
 */
function loadSchedule() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (e) {
    console.warn("Work Week Scheduler: failed to parse localStorage", e);
    return null;
  }
}

/**
 * Save the schedule to localStorage.
 * @param {{anchorDateISO: string, days: object[]}} schedule
 */
function saveSchedule(schedule) {
  localStorage.setItem(LS_KEY, JSON.stringify(schedule));
}

// ─────────────────────────────────────────────
// SCHEDULE INITIALISATION
// ─────────────────────────────────────────────

/**
 * Build or refresh the in-memory schedule for this week.
 * - If saved anchorDateISO matches current week's Sunday, use saved data.
 * - Otherwise, build fresh days but migrate any overlapping ISO dates.
 * @returns {{anchorDateISO: string, days: object[]}}
 */
function initSchedule() {
  const weekDates = getWeekOrRollingWindowDates();
  const anchorISO = weekDates[0]; // Sunday of current week

  const saved = loadSchedule();

  // Map saved days by dateISO for quick lookup
  const savedMap = {};
  if (saved && Array.isArray(saved.days)) {
    saved.days.forEach((day) => { savedMap[day.dateISO] = day; });
  }

  // If saved anchor matches, use saved days directly (only rebuild missing ones)
  const isSameWeek = saved && saved.anchorDateISO === anchorISO;

  const days = weekDates.map((dateISO) => {
    if (isSameWeek && savedMap[dateISO]) {
      // Trust saved data fully (migration = overlay)
      return savedMap[dateISO];
    }
    // Try to migrate overlapping dates from a different week
    if (!isSameWeek && savedMap[dateISO]) {
      return savedMap[dateISO];
    }
    return defaultDay(dateISO);
  });

  return { anchorDateISO: anchorISO, days };
}

// ─────────────────────────────────────────────
// SEED DATA (first run only)
// ─────────────────────────────────────────────

/**
 * If localStorage is empty, populate today and tomorrow with example shifts.
 * @param {{anchorDateISO: string, days: object[]}} schedule
 */
function seedIfEmpty(schedule) {
  // Only seed when coming from a completely blank state
  if (loadSchedule() !== null) return;

  const today = todayISO();
  const todayIdx = schedule.days.findIndex((d) => d.dateISO === today);

  if (todayIdx !== -1) {
    schedule.days[todayIdx].amShift = { enabled: true, start: "09:00", end: "13:00", desc: "Produce" };
    schedule.days[todayIdx].pmShift = { enabled: true, start: "13:00", end: "17:00", desc: "Cardboard" };
  }

  const tomorrowIdx = todayIdx + 1;
  if (tomorrowIdx < schedule.days.length) {
    schedule.days[tomorrowIdx].amShift = { enabled: true, start: "08:00", end: "12:00", desc: "Front End" };
    schedule.days[tomorrowIdx].pmShift = { enabled: false, start: "", end: "", desc: "" };
  }
}

// ─────────────────────────────────────────────
// AUTO-EXPIRE PAST DAYS
// ─────────────────────────────────────────────

/**
 * Clear shifts for any day whose date is strictly before today.
 * Mutates appSchedule.days in place.
 * @param {{anchorDateISO: string, days: object[]}} schedule
 * @returns {boolean} true if any days were modified
 */
function expirePastDays(schedule) {
  const today = todayISO();
  let changed = false;
  schedule.days.forEach((day) => {
    if (day.dateISO < today) {
      const wasEnabled = day.amShift.enabled || day.pmShift.enabled;
      day.amShift = defaultShift();
      day.pmShift = defaultShift();
      if (wasEnabled) changed = true;
    }
  });
  return changed;
}

// ─────────────────────────────────────────────
// DOM HELPERS
// ─────────────────────────────────────────────

/**
 * Populate a <select> element with time options.
 * @param {HTMLSelectElement} sel
 * @param {string} selected - "HH:MM" value to pre-select
 */
function fillTimeSelect(sel, selected) {
  sel.innerHTML = "";
  // Blank option
  const blank = document.createElement("option");
  blank.value = "";
  blank.textContent = "— select —";
  sel.appendChild(blank);
  ALL_TIMES.forEach((t) => {
    const opt = document.createElement("option");
    opt.value = t;
    opt.textContent = formatTime12h(t);
    if (t === selected) opt.selected = true;
    sel.appendChild(opt);
  });
}

/**
 * Constrain the end-time dropdown so that end > start.
 * If current end is invalid, advance to the next available slot.
 * @param {HTMLSelectElement} startSel
 * @param {HTMLSelectElement} endSel
 */
function constrainEndTime(startSel, endSel) {
  const startVal = startSel.value;
  const startMins = startVal ? parseTimeToMinutes(startVal) : -1;

  // Re-enable all options first
  Array.from(endSel.options).forEach((opt) => {
    opt.disabled = (opt.value !== "" && parseTimeToMinutes(opt.value) <= startMins);
  });

  // If current end is now invalid, pick next valid slot
  const currentEndMins = endSel.value ? parseTimeToMinutes(endSel.value) : -1;
  if (startVal && currentEndMins <= startMins) {
    // Find first valid option after start
    const next = ALL_TIMES.find((t) => parseTimeToMinutes(t) > startMins);
    endSel.value = next || "";
  }
}

// ─────────────────────────────────────────────
// RENDER
// ─────────────────────────────────────────────

/** In-memory schedule (source of truth while page is open) */
let appSchedule = null;

/**
 * Render the full week grid from the current schedule state.
 */
function renderWeek() {
  const grid = document.getElementById("weekGrid");
  grid.innerHTML = "";

  const today = todayISO();
  const template = document.getElementById("dayCardTemplate");

  appSchedule.days.forEach((dayData) => {
    const card = template.content.cloneNode(true).querySelector(".day-card");
    card.dataset.date = dayData.dateISO;

    // Today / past classes
    if (dayData.dateISO === today) card.classList.add("is-today");
    if (dayData.dateISO < today)   card.classList.add("is-past");

    // Day name & date
    const [y, mo, d] = dayData.dateISO.split("-").map(Number);
    const dateObj = new Date(y, mo - 1, d);
    card.querySelector(".card-day-name").textContent = DAY_NAMES[dateObj.getDay()];
    card.querySelector(".card-date").textContent = formatDisplayDate(dayData.dateISO);

    // Populate view
    updateCardView(card, dayData);

    // Populate edit form
    populateEditForm(card, dayData);

    // Wire up events
    wireCardEvents(card, dayData.dateISO);

    grid.appendChild(card);
  });
}

/**
 * Update only the view-mode summary of a card (without re-rendering the whole card).
 * @param {Element} card
 * @param {object} dayData
 */
function updateCardView(card, dayData) {
  ["am", "pm"].forEach((shift) => {
    const key     = shift === "am" ? "amShift" : "pmShift";
    const shiftData = dayData[key];
    const el      = card.querySelector(`.shift-summary[data-shift="${shift}"] .shift-text`);

    if (!shiftData.enabled) {
      el.textContent = "Off";
      el.classList.add("is-off");
    } else {
      const start = formatTime12h(shiftData.start);
      const end   = formatTime12h(shiftData.end);
      const desc  = shiftData.desc ? ` (${shiftData.desc})` : "";
      el.textContent = `${start} – ${end}${desc}`;
      el.classList.remove("is-off");
    }
  });
}

/**
 * Populate the edit-mode form fields from dayData.
 * @param {Element} card
 * @param {object} dayData
 */
function populateEditForm(card, dayData) {
  ["am", "pm"].forEach((shift) => {
    const key       = shift === "am" ? "amShift" : "pmShift";
    const shiftData = dayData[key];
    const fieldset  = card.querySelector(`.shift-fieldset[data-shift="${shift}"]`);

    const enabledCb  = fieldset.querySelector(".shift-enabled");
    const startSel   = fieldset.querySelector(".shift-start");
    const endSel     = fieldset.querySelector(".shift-end");
    const descInput  = fieldset.querySelector(".shift-desc");
    const inputs     = fieldset.querySelector(".shift-inputs");

    enabledCb.checked = shiftData.enabled;
    fillTimeSelect(startSel, shiftData.start);
    fillTimeSelect(endSel, shiftData.end);
    constrainEndTime(startSel, endSel);
    descInput.value = shiftData.desc || "";
    inputs.classList.toggle("disabled", !shiftData.enabled);
  });
}

/**
 * Wire all interactive events for a day card.
 * @param {Element} card
 * @param {string} dateISO
 */
function wireCardEvents(card, dateISO) {
  const editBtn   = card.querySelector(".card-edit-btn");
  const saveBtn   = card.querySelector(".card-save-btn");
  const cancelBtn = card.querySelector(".card-cancel-btn");
  const cardView  = card.querySelector(".card-view");
  const cardEdit  = card.querySelector(".card-edit");
  const errorEl   = card.querySelector(".edit-error");

  // Edit button → toggle into edit mode
  editBtn.addEventListener("click", () => {
    // Refresh form with latest data before opening
    const dayData = getDayData(dateISO);
    populateEditForm(card, dayData);

    cardView.classList.add("hidden");
    cardEdit.classList.remove("hidden");
    editBtn.classList.add("hidden");
    errorEl.classList.add("hidden");
    errorEl.textContent = "";
  });

  // Cancel → back to view
  cancelBtn.addEventListener("click", () => {
    cardEdit.classList.add("hidden");
    cardView.classList.remove("hidden");
    editBtn.classList.remove("hidden");
    errorEl.classList.add("hidden");
  });

  // Save → validate, update, persist, re-render view
  saveBtn.addEventListener("click", () => {
    const result = readEditForm(card);
    if (!result.valid) {
      errorEl.textContent = result.error;
      errorEl.classList.remove("hidden");
      return;
    }

    // Update in-memory schedule
    const dayData = getDayData(dateISO);
    dayData.amShift = result.amShift;
    dayData.pmShift = result.pmShift;
    saveSchedule(appSchedule);

    // Update view
    updateCardView(card, dayData);

    // Back to view mode
    cardEdit.classList.add("hidden");
    cardView.classList.remove("hidden");
    editBtn.classList.remove("hidden");
    errorEl.classList.add("hidden");
  });

  // Enabled checkboxes → toggle input opacity
  card.querySelectorAll(".shift-enabled").forEach((cb) => {
    cb.addEventListener("change", () => {
      const fieldset = cb.closest(".shift-fieldset");
      const inputs   = fieldset.querySelector(".shift-inputs");
      inputs.classList.toggle("disabled", !cb.checked);
    });
  });

  // Start time change → constrain end time
  card.querySelectorAll(".shift-start").forEach((startSel) => {
    startSel.addEventListener("change", () => {
      const fieldset = startSel.closest(".shift-fieldset");
      const endSel   = fieldset.querySelector(".shift-end");
      constrainEndTime(startSel, endSel);
    });
  });

  // Quick-pick buttons → set description text
  card.querySelectorAll(".btn-pick").forEach((btn) => {
    btn.addEventListener("click", () => {
      const fieldset  = btn.closest(".shift-fieldset");
      const descInput = fieldset.querySelector(".shift-desc");
      descInput.value = btn.dataset.desc;
      descInput.focus();
    });
  });
}

// ─────────────────────────────────────────────
// EDIT FORM READ + VALIDATION
// ─────────────────────────────────────────────

/**
 * Read values from the edit form on a card and validate.
 * @param {Element} card
 * @returns {{valid: boolean, error?: string, amShift?: object, pmShift?: object}}
 */
function readEditForm(card) {
  const result = {};

  for (const shift of ["am", "pm"]) {
    const fieldset   = card.querySelector(`.shift-fieldset[data-shift="${shift}"]`);
    const enabled    = fieldset.querySelector(".shift-enabled").checked;
    const start      = fieldset.querySelector(".shift-start").value;
    const end        = fieldset.querySelector(".shift-end").value;
    const desc       = fieldset.querySelector(".shift-desc").value.trim();

    if (enabled) {
      if (!start) {
        return { valid: false, error: `${shift.toUpperCase()} shift: please select a start time.` };
      }
      if (!end) {
        return { valid: false, error: `${shift.toUpperCase()} shift: please select an end time.` };
      }
      if (parseTimeToMinutes(end) <= parseTimeToMinutes(start)) {
        return { valid: false, error: `${shift.toUpperCase()} shift: end time must be after start time.` };
      }
    }

    result[`${shift}Shift`] = { enabled, start: enabled ? start : "", end: enabled ? end : "", desc: enabled ? desc : "" };
  }

  return { valid: true, ...result };
}

// ─────────────────────────────────────────────
// UTILITY
// ─────────────────────────────────────────────

/**
 * Get the in-memory day object for a given date string.
 * @param {string} dateISO
 * @returns {object}
 */
function getDayData(dateISO) {
  return appSchedule.days.find((d) => d.dateISO === dateISO);
}

// ─────────────────────────────────────────────
// EXPORT / IMPORT
// ─────────────────────────────────────────────

/** Download the current schedule as a JSON file. */
function exportJSON() {
  const json    = JSON.stringify(appSchedule, null, 2);
  const blob    = new Blob([json], { type: "application/json" });
  const url     = URL.createObjectURL(blob);
  const anchor  = document.createElement("a");
  anchor.href   = url;
  anchor.download = `work-week-schedule-${appSchedule.anchorDateISO}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

/**
 * Import a JSON file into the schedule.
 * Replaces in-memory schedule, saves to localStorage, re-renders.
 * @param {File} file
 */
function importJSON(file) {
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const parsed = JSON.parse(e.target.result);
      // Basic shape validation
      if (!parsed.anchorDateISO || !Array.isArray(parsed.days)) {
        throw new Error("Invalid schedule format.");
      }
      appSchedule = parsed;
      saveSchedule(appSchedule);
      expirePastDays(appSchedule);
      saveSchedule(appSchedule);
      renderWeek();
      alert("Schedule imported successfully.");
    } catch (err) {
      alert(`Import failed: ${err.message}`);
    }
  };
  reader.readAsText(file);
}

// ─────────────────────────────────────────────
// MIDNIGHT AUTO-EXPIRE
// ─────────────────────────────────────────────

/**
 * Schedule a timeout to fire at the next local midnight, then expire past days.
 * Also checks once per minute as a safety net.
 */
function scheduleMidnightExpiry() {
  // Five-minute safety poll (midnight timeout handles expiry precisely)
  setInterval(() => {
    const changed = expirePastDays(appSchedule);
    if (changed) {
      saveSchedule(appSchedule);
      renderWeek();
    }
  }, 5 * 60 * 1000);

  // Precise timeout to next midnight
  function timeoutToMidnight() {
    const now = new Date();
    const next = new Date(now);
    next.setDate(now.getDate() + 1);
    next.setHours(0, 0, 0, 0);
    const ms = next - now;
    setTimeout(() => {
      const changed = expirePastDays(appSchedule);
      if (changed) {
        saveSchedule(appSchedule);
        renderWeek();
      }
      timeoutToMidnight(); // re-arm for the following midnight
    }, ms);
  }

  timeoutToMidnight();
}

// ─────────────────────────────────────────────
// HEADER DATE
// ─────────────────────────────────────────────

/** Update the header with today's full date. */
function updateHeaderDate() {
  const el = document.getElementById("headerDate");
  const today = new Date();
  el.textContent = today.toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

// ─────────────────────────────────────────────
// GLOBAL BUTTON WIRING
// ─────────────────────────────────────────────

function wireGlobalButtons() {
  // Reset Week
  document.getElementById("btnResetWeek").addEventListener("click", () => {
    if (!confirm("Reset the entire week schedule? This cannot be undone.")) return;
    localStorage.removeItem(LS_KEY);
    appSchedule = initSchedule();
    saveSchedule(appSchedule);
    renderWeek();
  });

  // Export JSON
  document.getElementById("btnExport").addEventListener("click", exportJSON);

  // Import JSON
  document.getElementById("btnImport").addEventListener("click", () => {
    document.getElementById("importFileInput").click();
  });

  document.getElementById("importFileInput").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (file) importJSON(file);
    // Reset so the same file can be re-imported
    e.target.value = "";
  });
}

// ─────────────────────────────────────────────
// BOOT
// ─────────────────────────────────────────────

document.addEventListener("DOMContentLoaded", () => {
  // 1. Initialise schedule (load or build fresh)
  appSchedule = initSchedule();

  // 2. Seed example data on first ever run
  seedIfEmpty(appSchedule);

  // 3. Expire past days
  expirePastDays(appSchedule);

  // 4. Persist
  saveSchedule(appSchedule);

  // 5. Render
  updateHeaderDate();
  renderWeek();

  // 6. Wire global buttons
  wireGlobalButtons();

  // 7. Schedule auto-expiry
  scheduleMidnightExpiry();
});
