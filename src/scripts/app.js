const config = { electricityPrice: 0.35, systemCost: null, co2KgPerKwh: 0.38, ...window.APP_CONFIG };
const monthNames = [
  "Januar",
  "Februar",
  "März",
  "April",
  "Mai",
  "Juni",
  "Juli",
  "August",
  "September",
  "Oktober",
  "November",
  "Dezember",
];
const CACHE_KEY = "balkonkraftwerk:entries";
const REFRESH_AFTER_MS = 60_000;
const now = new Date();
const $ = (selector) => document.querySelector(selector);

const accountButton = $("#account-button");
const authSection = $("#auth-section");
const authForm = $("#auth-form");
const authStatus = $("#auth-status");
const loadStatus = $("#load-status");
const updated = $("#updated");

const entrySection = $("#entry-section");
const form = $("#energy-form");
const modeInputs = [...document.querySelectorAll('input[name="entry-mode"]')];
const monthInput = $("#month");
const yearInput = $("#year");
const hoursInput = $("#kilowatt-hours");
const meterInput = $("#meter-reading");
const meterPreviousInput = $("#meter-previous");
const meterResult = $("#meter-result");
const overwriteHint = $("#overwrite-hint");
const deleteButton = $("#delete-button");
const status = $("#status");
const userInfo = $("#user-info");

const overviewSection = $("#overview-section");
const displayYear = $("#display-year");
const yearPrev = $("#year-prev");
const yearNext = $("#year-next");
const legend = $("#legend");
const legendCurrent = $("#legend-current");
const legendPrev = $("#legend-prev");
const legendPrevItem = $("#legend-prev-item");
const columnChart = $("#column-chart");
const overview = $("#overview");
const overviewFoot = $("#overview-foot");
const yearTotal = $("#year-total");
const tableCaption = $("#table-caption");
const editTip = $("#edit-tip");

const allTimeTotal = $("#all-time-total");
const co2Detail = $("#co2-detail");
const summaryYear = $("#summary-year");
const summaryYearTotal = $("#summary-year-total");
const yearCompare = $("#year-compare");
const yearForecast = $("#year-forecast");
const savingsTotal = $("#savings-total");
const savingsDetail = $("#savings-detail");
const averageMonth = $("#average-month");
const averageDetail = $("#average-detail");
const bestMonthValue = $("#best-month-value");
const bestMonth = $("#best-month");
const worstMonthValue = $("#worst-month-value");
const worstMonth = $("#worst-month");
const paybackCard = $("#payback-card");
const paybackValue = $("#payback-value");
const paybackProgress = $("#payback-progress");
const paybackFill = $("#payback-fill");
const paybackDetail = $("#payback-detail");
const annualOverview = $("#annual-overview");

const updateBanner = $("#update-banner");

const supabaseClient = window.supabase && window.SUPABASE_CONFIG?.url && window.SUPABASE_CONFIG?.anonKey
  ? supabase.createClient(window.SUPABASE_CONFIG.url, window.SUPABASE_CONFIG.anonKey)
  : null;

let session = null;
let entries = {};
let lastLoaded = 0;
let hasData = false;
let swRegistration = null;

if (window.location.search) {
  window.history.replaceState({}, document.title, window.location.pathname + window.location.hash);
}

/* ---------- Formatierung ---------- */

const number2 = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const number0 = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });
const euro = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
const time = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit" });
const dayMonth = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit" });

const formatEnergy = (value) => `${number2.format(value)} kWh`;
const formatPercent = (ratio) => {
  const percent = Math.round(ratio * 100);
  return `${percent > 0 ? "+" : percent < 0 ? "−" : "±"}${Math.abs(percent)} %`;
};
const formatMass = (kg) => (kg >= 1000 ? `${number2.format(kg / 1000)} t` : `${number0.format(kg)} kg`);
const round3 = (value) => Math.round(value * 1000) / 1000;
const sum = (values) => values.reduce((total, value) => total + value, 0);

function setValue(element, text, unit) {
  const small = document.createElement("small");
  small.textContent = unit;
  element.replaceChildren(text, small);
}

/* ---------- Daten ---------- */

const keyOf = (year, month) => `${year}-${String(month).padStart(2, "0")}`;
const getEntry = (year, month) => entries[keyOf(year, month)];
const previousMonth = (year, month) => (month === 1 ? [year - 1, 12] : [year, month - 1]);

async function loadEntries() {
  if (!supabaseClient) {
    throw new Error("Supabase ist noch nicht konfiguriert.");
  }
  const { data, error } = await supabaseClient.from("monthly_energy").select("*");
  if (error) throw error;
  return Object.fromEntries(
    data.map((entry) => [
      keyOf(entry.year, entry.month),
      {
        kwh: Number(entry.kilowatt_hours),
        meter: entry.meter_reading == null ? null : Number(entry.meter_reading),
      },
    ]),
  );
}

function readCache() {
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY));
    if (cached?.entries) return cached;
  } catch {
    // Ungültiger Cache wird ignoriert.
  }
  return null;
}

function writeCache() {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ entries, loadedAt: lastLoaded }));
  } catch {
    // Speicher voll oder gesperrt: dann eben ohne Offline-Stand.
  }
}

async function refresh(preferredYear) {
  const loaded = await loadEntries();
  entries = loaded;
  lastLoaded = Date.now();
  hasData = true;
  writeCache();
  loadStatus.hidden = true;
  draw(preferredYear);
}

function showError(error) {
  const offline = !navigator.onLine;
  loadStatus.textContent = offline
    ? `Keine Internetverbindung.${hasData ? " Angezeigt wird der zuletzt geladene Stand." : ""}`
    : `Die Daten konnten nicht geladen werden: ${error.message}`;
  loadStatus.hidden = false;
}

/* ---------- Darstellung ---------- */

function enteredMonths() {
  return Object.entries(entries)
    .map(([key, entry]) => ({
      key,
      year: Number(key.slice(0, 4)),
      month: Number(key.slice(5)),
      kwh: entry.kwh,
    }))
    .filter((entry) => Number.isFinite(entry.kwh));
}

function draw(preferredYear) {
  document.body.classList.remove("is-loading");
  renderYears(preferredYear);
  const year = Number(displayYear.value);
  const list = enteredMonths();
  const annual = {};
  list.forEach((entry) => {
    annual[entry.year] = (annual[entry.year] || 0) + entry.kwh;
  });

  drawSummary(year, list, annual);
  drawMonths(year, list);
  drawAnnual(year, annual);
  updateEntryHints();
  drawUpdated();
}

function drawUpdated() {
  if (!lastLoaded) {
    updated.textContent = "";
    return;
  }
  const loadedAt = new Date(lastLoaded);
  const day = loadedAt.toDateString() === new Date().toDateString() ? "heute" : dayMonth.format(loadedAt);
  updated.textContent = `Stand: ${day}, ${time.format(loadedAt)}`;
}

function renderYears(preferredYear) {
  const years = new Set([String(now.getFullYear()), ...Object.keys(entries).map((key) => key.slice(0, 4))]);
  if (preferredYear) years.add(String(preferredYear));
  const selectedYear = String(preferredYear || displayYear.value || now.getFullYear());
  displayYear.replaceChildren(
    ...[...years]
      .sort()
      .reverse()
      .map((year) => new Option(year, year, year === selectedYear, year === selectedYear)),
  );
  yearNext.disabled = displayYear.selectedIndex <= 0;
  yearPrev.disabled = displayYear.selectedIndex >= displayYear.options.length - 1;
}

function drawSummary(year, list, annual) {
  const total = sum(list.map((entry) => entry.kwh));
  const yearSum = annual[year] || 0;

  setValue(allTimeTotal, number2.format(total), "kWh");
  co2Detail.textContent = list.length
    ? `≈ ${formatMass(total * config.co2KgPerKwh)} CO₂ vermieden`
    : "Noch keine Daten";

  summaryYear.textContent = year;
  setValue(summaryYearTotal, number2.format(yearSum), "kWh");

  // Vergleich mit dem Vorjahr über dieselben Monate.
  let current = 0;
  let previous = 0;
  let pairs = 0;
  for (let month = 1; month <= 12; month += 1) {
    const a = getEntry(year, month);
    const b = getEntry(year - 1, month);
    if (a && b) {
      current += a.kwh;
      previous += b.kwh;
      pairs += 1;
    }
  }
  yearCompare.textContent = pairs > 0 && previous > 0
    ? `${formatPercent((current - previous) / previous)} ggü. ${year - 1}`
    : `Kein Vergleich mit ${year - 1}`;
  yearCompare.title = pairs > 0 ? `Verglichen über ${pairs} Monate, die in beiden Jahren eingetragen sind.` : "";

  // Hochrechnung: fehlende Monate mit dem Mittel der anderen Jahre auffüllen.
  const missing = monthNames.map((_, index) => index + 1).filter((month) => !getEntry(year, month));
  let forecast = "";
  if (missing.length > 0 && missing.length < 12) {
    let estimate = yearSum;
    const complete = missing.every((month) => {
      const others = list.filter((entry) => entry.month === month && entry.year !== year);
      if (others.length === 0) return false;
      estimate += sum(others.map((entry) => entry.kwh)) / others.length;
      return true;
    });
    if (complete) forecast = `Prognose ≈ ${number0.format(estimate)} kWh`;
  }
  yearForecast.textContent = forecast;
  yearForecast.hidden = !forecast;

  setValue(savingsTotal, number2.format(total * config.electricityPrice), "€");
  savingsDetail.textContent = `${year}: ${euro.format(yearSum * config.electricityPrice)}`;
  savingsDetail.title = `Berechnet mit ${number2.format(config.electricityPrice)} €/kWh`;

  if (list.length > 0) {
    setValue(averageMonth, number2.format(total / list.length), "kWh");
    averageDetail.textContent = `aus ${list.length} ${list.length === 1 ? "Monat" : "Monaten"}`;
    const best = list.reduce((result, entry) => (entry.kwh > result.kwh ? entry : result));
    const worst = list.reduce((result, entry) => (entry.kwh < result.kwh ? entry : result));
    setValue(bestMonthValue, number2.format(best.kwh), "kWh");
    bestMonth.textContent = `${monthNames[best.month - 1]} ${best.year}`;
    setValue(worstMonthValue, number2.format(worst.kwh), "kWh");
    worstMonth.textContent = `${monthNames[worst.month - 1]} ${worst.year}`;
  } else {
    [averageMonth, bestMonthValue, worstMonthValue].forEach((element) => {
      element.textContent = "–";
    });
    averageDetail.textContent = "";
    bestMonth.textContent = "Noch keine Daten";
    worstMonth.textContent = "Noch keine Daten";
  }

  drawPayback(list, total);
}

function drawPayback(list, total) {
  const cost = Number(config.systemCost);
  paybackCard.hidden = !(cost > 0);
  if (!(cost > 0)) return;

  const saved = total * config.electricityPrice;
  const ratio = Math.min(saved / cost, 1);
  paybackValue.textContent = `${number0.format(ratio * 100)} %`;
  paybackFill.style.width = `${ratio * 100}%`;
  paybackProgress.setAttribute("aria-valuenow", String(Math.round(ratio * 100)));

  if (saved >= cost) {
    paybackDetail.textContent = `${euro.format(saved)} gespart – die Anlage hat sich bezahlt gemacht.`;
    return;
  }
  // Sparrate aus den letzten zwölf eingetragenen Monaten.
  const recent = [...list].sort((a, b) => b.key.localeCompare(a.key)).slice(0, 12);
  const perYear = recent.length ? (sum(recent.map((entry) => entry.kwh)) / recent.length) * 12 * config.electricityPrice : 0;
  let text = `${euro.format(saved)} von ${euro.format(cost)}`;
  if (perYear > 0) {
    const yearsLeft = (cost - saved) / perYear;
    const paidOff = new Date(Date.now() + yearsLeft * 365.25 * 24 * 60 * 60 * 1000);
    text += ` · voraussichtlich ${paidOff.getFullYear()} abbezahlt`;
  }
  paybackDetail.textContent = text;
}

function cell(content, className) {
  const td = document.createElement("td");
  if (className) td.className = className;
  td.append(...[content].flat());
  return td;
}

function bars(value, previous, max) {
  const wrapper = document.createElement("span");
  wrapper.className = "bars";
  const make = (amount, className) => {
    const track = document.createElement("span");
    track.className = className;
    const fill = document.createElement("span");
    fill.style.width = `${max > 0 ? (amount / max) * 100 : 0}%`;
    track.append(fill);
    return track;
  };
  wrapper.append(make(value ?? 0, "bar"));
  if (previous != null) wrapper.append(make(previous, "bar bar-prev"));
  return wrapper;
}

function emptyRow(text, columns) {
  const tr = document.createElement("tr");
  const td = document.createElement("td");
  td.colSpan = columns;
  td.className = "empty-row";
  td.textContent = text;
  tr.append(td);
  return tr;
}

function drawMonths(year, list) {
  const max = Math.max(0, ...list.map((entry) => entry.kwh));
  const yearEntries = monthNames.map((_, index) => getEntry(year, index + 1));
  const previousEntries = monthNames.map((_, index) => getEntry(year - 1, index + 1));
  const hasYear = yearEntries.some(Boolean);
  const hasPrevious = previousEntries.some(Boolean);
  const best = Math.max(0, ...yearEntries.filter(Boolean).map((entry) => entry.kwh));
  const isCurrentYear = year === now.getFullYear();

  tableCaption.textContent = `Ertrag im Jahr ${year}`;
  legend.hidden = !hasYear;
  legendCurrent.textContent = String(year);
  legendPrev.textContent = String(year - 1);
  legendPrevItem.hidden = !hasPrevious;
  editTip.hidden = !session;

  if (!hasYear) {
    overview.replaceChildren(emptyRow(`Für ${year} sind noch keine Werte eingetragen.`, 3));
    overviewFoot.hidden = true;
    columnChart.replaceChildren();
    columnChart.hidden = true;
    return;
  }
  overviewFoot.hidden = false;
  columnChart.hidden = false;

  let total = 0;
  overview.replaceChildren(
    ...monthNames.map((name, index) => {
      const month = index + 1;
      const entry = yearEntries[index];
      const previous = previousEntries[index];
      if (entry) total += entry.kwh;

      const tr = document.createElement("tr");
      const nameParts = [name];
      if (isCurrentYear && month === now.getMonth() + 1) {
        tr.classList.add("is-current");
        const badge = document.createElement("span");
        badge.className = "badge";
        badge.textContent = "aktuell";
        nameParts.push(badge);
      }
      if (entry && entry.kwh === best && best > 0) {
        tr.classList.add("is-best");
        const star = document.createElement("span");
        star.className = "star";
        star.title = "Bester Monat des Jahres";
        star.textContent = "★";
        nameParts.push(star);
      }

      const valueParts = [entry ? formatEnergy(entry.kwh) : "–"];
      if (entry && previous && previous.kwh > 0) {
        const ratio = (entry.kwh - previous.kwh) / previous.kwh;
        const delta = document.createElement("small");
        delta.className = `delta ${ratio >= 0 ? "delta-up" : "delta-down"}`;
        delta.textContent = formatPercent(ratio);
        delta.title = `${monthNames[index]} ${year - 1}: ${formatEnergy(previous.kwh)}`;
        valueParts.push(delta);
      }

      tr.append(
        cell(nameParts, "month-name"),
        cell(bars(entry?.kwh, previous?.kwh, max)),
        cell(valueParts, entry ? "value" : "value empty"),
      );
      if (session) {
        tr.classList.add("editable");
        tr.tabIndex = 0;
        tr.dataset.month = String(month);
        tr.setAttribute("aria-label", `${name} ${year} bearbeiten`);
      }
      return tr;
    }),
  );
  yearTotal.textContent = formatEnergy(total);
  drawChart(year, yearEntries, previousEntries, max);
}

function drawChart(year, yearEntries, previousEntries, max) {
  columnChart.replaceChildren(
    ...monthNames.map((name, index) => {
      const entry = yearEntries[index];
      const previous = previousEntries[index];
      const group = document.createElement("div");
      group.className = "chart-group";
      const titleParts = [`${name} ${year}: ${entry ? formatEnergy(entry.kwh) : "–"}`];
      if (previous) titleParts.push(`${year - 1}: ${formatEnergy(previous.kwh)}`);
      group.title = titleParts.join(" · ");

      const value = document.createElement("span");
      value.className = "chart-value";
      value.textContent = entry ? number0.format(entry.kwh) : "";

      const columns = document.createElement("div");
      columns.className = "chart-columns";
      if (previous) {
        const column = document.createElement("span");
        column.className = "chart-column chart-column-prev";
        column.style.height = `${max > 0 ? (previous.kwh / max) * 100 : 0}%`;
        columns.append(column);
      }
      const column = document.createElement("span");
      column.className = "chart-column";
      column.style.height = `${entry && max > 0 ? (entry.kwh / max) * 100 : 0}%`;
      columns.append(column);

      const label = document.createElement("span");
      label.className = "chart-label";
      label.textContent = name.slice(0, 3);

      group.append(value, columns, label);
      return group;
    }),
  );
}

function drawAnnual(selectedYear, annual) {
  const totals = { ...annual, [selectedYear]: annual[selectedYear] || 0 };
  const max = Math.max(0, ...Object.values(totals));
  annualOverview.replaceChildren(
    ...Object.keys(totals)
      .sort()
      .reverse()
      .map((year) => {
        const tr = document.createElement("tr");
        tr.className = "editable";
        if (Number(year) === selectedYear) tr.classList.add("is-selected");
        tr.tabIndex = 0;
        tr.dataset.year = year;
        tr.setAttribute("aria-label", `${year} anzeigen`);
        tr.append(cell(year), cell(bars(totals[year], null, max)), cell(formatEnergy(totals[year]), "value"));
        return tr;
      }),
  );
}

function renderSkeleton() {
  const line = () => {
    const span = document.createElement("span");
    span.className = "skeleton";
    return span;
  };
  overview.replaceChildren(
    ...monthNames.map(() => {
      const tr = document.createElement("tr");
      tr.append(cell(line()), cell(line()), cell(line()));
      return tr;
    }),
  );
  annualOverview.replaceChildren(
    ...[1, 2].map(() => {
      const tr = document.createElement("tr");
      tr.append(cell(line()), cell(line()), cell(line()));
      return tr;
    }),
  );
}

/* ---------- Jahr wechseln ---------- */

function selectYear(year) {
  displayYear.value = String(year);
  draw();
}

function shiftYear(direction) {
  // direction +1 = neueres Jahr (Liste ist absteigend sortiert).
  const index = displayYear.selectedIndex - direction;
  if (index < 0 || index >= displayYear.options.length) return;
  selectYear(displayYear.options[index].value);
}

displayYear.addEventListener("change", () => draw());
yearPrev.addEventListener("click", () => shiftYear(-1));
yearNext.addEventListener("click", () => shiftYear(1));

let touchStart = null;
overviewSection.addEventListener(
  "touchstart",
  (event) => {
    const touch = event.changedTouches[0];
    touchStart = { x: touch.clientX, y: touch.clientY };
  },
  { passive: true },
);
overviewSection.addEventListener(
  "touchend",
  (event) => {
    if (!touchStart) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - touchStart.x;
    const dy = touch.clientY - touchStart.y;
    touchStart = null;
    if (Math.abs(dx) > 60 && Math.abs(dy) < 40) shiftYear(dx < 0 ? 1 : -1);
  },
  { passive: true },
);

annualOverview.addEventListener("click", (event) => {
  const row = event.target.closest("tr[data-year]");
  if (row) selectYear(row.dataset.year);
});
annualOverview.addEventListener("keydown", (event) => {
  const row = event.target.closest("tr[data-year]");
  if (row && (event.key === "Enter" || event.key === " ")) {
    event.preventDefault();
    selectYear(row.dataset.year);
  }
});

/* ---------- Bearbeiten ---------- */

function startEdit(year, month) {
  const entry = getEntry(year, month);
  yearInput.value = String(year);
  monthInput.value = String(month);
  setMode("kwh");
  hoursInput.value = entry ? String(entry.kwh) : "";
  status.textContent = "";
  updateEntryHints();
  entrySection.scrollIntoView({ behavior: "smooth", block: "start" });
  hoursInput.focus({ preventScroll: true });
}

overview.addEventListener("click", (event) => {
  const row = event.target.closest("tr[data-month]");
  if (row && session) startEdit(Number(displayYear.value), Number(row.dataset.month));
});
overview.addEventListener("keydown", (event) => {
  const row = event.target.closest("tr[data-month]");
  if (row && session && (event.key === "Enter" || event.key === " ")) {
    event.preventDefault();
    startEdit(Number(displayYear.value), Number(row.dataset.month));
  }
});

function currentMode() {
  return modeInputs.find((input) => input.checked)?.value || "kwh";
}

function setMode(mode) {
  modeInputs.forEach((input) => {
    input.checked = input.value === mode;
  });
  const isMeter = mode === "meter";
  document.querySelectorAll(".mode-kwh").forEach((element) => {
    element.hidden = isMeter;
  });
  document.querySelectorAll(".mode-meter").forEach((element) => {
    element.hidden = !isMeter;
  });
  hoursInput.required = !isMeter;
  meterInput.required = isMeter;
  meterPreviousInput.required = isMeter;
  updateEntryHints();
}

modeInputs.forEach((input) => input.addEventListener("change", () => setMode(currentMode())));

function selectedEntryTarget() {
  return { year: Number(yearInput.value), month: Number(monthInput.value) };
}

function updateEntryHints() {
  const { year, month } = selectedEntryTarget();
  const valid = Number.isInteger(year) && year >= 2000 && year <= 2100;
  const existing = valid ? getEntry(year, month) : null;

  overwriteHint.hidden = !existing;
  overwriteHint.textContent = existing
    ? `Für ${monthNames[month - 1]} ${year} sind bereits ${formatEnergy(existing.kwh)} eingetragen. Speichern ersetzt den Wert.`
    : "";
  deleteButton.hidden = !existing;

  // Zählerstand des Vormonats vorbelegen, solange der Nutzer ihn nicht selbst geändert hat.
  if (valid && meterPreviousInput.dataset.edited !== "true") {
    const previous = getEntry(...previousMonth(year, month));
    meterPreviousInput.value = previous?.meter != null ? String(previous.meter) : "";
  }
  updateMeterResult();
}

function meterDifference() {
  if (meterInput.value === "" || meterPreviousInput.value === "") return null;
  return round3(Number(meterInput.value) - Number(meterPreviousInput.value));
}

function updateMeterResult() {
  if (currentMode() !== "meter") return;
  const difference = meterDifference();
  meterResult.hidden = false;
  meterResult.classList.toggle("form-hint-warning", difference != null && (difference < 0 || difference > 999.999));
  if (difference == null) {
    meterResult.textContent = "Monatsertrag = Zählerstand Monatsende − Zählerstand Vormonat";
  } else if (difference < 0) {
    meterResult.textContent = "Der Zählerstand muss größer sein als der des Vormonats.";
  } else if (difference > 999.999) {
    meterResult.textContent = "Die Differenz ist größer als 999,999 kWh. Bitte die Zählerstände prüfen.";
  } else {
    meterResult.textContent = `Monatsertrag: ${number2.format(difference)} kWh`;
  }
}

[monthInput, yearInput].forEach((input) =>
  input.addEventListener("input", () => {
    meterPreviousInput.dataset.edited = "";
    status.textContent = "";
    updateEntryHints();
  }),
);
meterInput.addEventListener("input", updateMeterResult);
meterPreviousInput.addEventListener("input", () => {
  meterPreviousInput.dataset.edited = "true";
  updateMeterResult();
});

function decimals(value) {
  return (value.split(".")[1] || "").length;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const { year, month } = selectedEntryTarget();
  if (!Number.isInteger(year) || year < 2000 || year > 2100 || month < 1 || month > 12) {
    status.textContent = "Bitte Monat und ein Jahr zwischen 2000 und 2100 wählen.";
    return;
  }

  let kwh;
  let meter;
  if (currentMode() === "meter") {
    const difference = meterDifference();
    if (difference == null || decimals(meterInput.value) > 3 || decimals(meterPreviousInput.value) > 3) {
      status.textContent = "Bitte beide Zählerstände mit höchstens drei Nachkommastellen eingeben.";
      return;
    }
    if (difference < 0 || difference > 999.999) {
      updateMeterResult();
      status.textContent = "Bitte die Zählerstände prüfen.";
      return;
    }
    kwh = difference;
    meter = round3(Number(meterInput.value));
  } else {
    kwh = Number(hoursInput.value);
    if (hoursInput.value === "" || !Number.isFinite(kwh) || kwh < 0 || kwh > 999.999 || decimals(hoursInput.value) > 3) {
      status.textContent = "Bitte einen Ertrag zwischen 0 und 999,999 kWh eingeben.";
      return;
    }
    const previous = getEntry(...previousMonth(year, month));
    if (previous?.meter != null) meter = round3(previous.meter + kwh);
  }

  if (!supabaseClient) {
    status.textContent = "Supabase ist noch nicht konfiguriert.";
    return;
  }
  const row = { year, month, kilowatt_hours: kwh };
  if (meter !== undefined) row.meter_reading = meter;
  const { error } = await supabaseClient.from("monthly_energy").upsert(row, { onConflict: "year,month" });
  if (error) {
    status.textContent = `Speichern fehlgeschlagen: ${error.message}`;
    return;
  }
  status.textContent = `${monthNames[month - 1]} ${year} wurde gespeichert (${formatEnergy(kwh)}).`;
  hoursInput.value = "";
  meterInput.value = "";
  meterPreviousInput.dataset.edited = "";
  refresh(year).catch(showError);
});

deleteButton.addEventListener("click", async () => {
  const { year, month } = selectedEntryTarget();
  const label = `${monthNames[month - 1]} ${year}`;
  if (!window.confirm(`${label} wirklich löschen?`)) return;
  const { error } = await supabaseClient.from("monthly_energy").delete().eq("year", year).eq("month", month);
  if (error) {
    status.textContent = `Löschen fehlgeschlagen: ${error.message}`;
    return;
  }
  status.textContent = `${label} wurde gelöscht.`;
  hoursInput.value = "";
  refresh(year).catch(showError);
});

/* ---------- Anmeldung ---------- */

function updateAuthorization(newSession) {
  session = newSession;
  const isAuthorized = Boolean(session);
  entrySection.hidden = !isAuthorized;
  if (isAuthorized) setAuthFormOpen(false);
  accountButton.textContent = isAuthorized ? "Abmelden" : "Anmelden";
  userInfo.textContent = isAuthorized ? `Angemeldet als ${session.user.email}` : "";
  if (hasData) draw();
}

function setAuthFormOpen(open) {
  authSection.hidden = !open;
  accountButton.setAttribute("aria-expanded", String(open));
  if (open) $("#email").focus();
}

accountButton.addEventListener("click", async () => {
  if (!session) {
    setAuthFormOpen(authSection.hidden);
    return;
  }
  const { error } = await supabaseClient.auth.signOut();
  if (error) showError(new Error(`Abmeldung fehlgeschlagen: ${error.message}`));
});

authForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!supabaseClient) {
    authStatus.textContent = "Supabase ist noch nicht konfiguriert.";
    return;
  }
  const email = $("#email").value;
  const password = $("#password").value;
  authStatus.textContent = "Anmeldung läuft …";
  const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
  if (error) {
    authStatus.textContent = `Anmeldung fehlgeschlagen: ${error.message}`;
    return;
  }
  authStatus.textContent = "";
  authForm.reset();
});

/* ---------- App-Verhalten ---------- */

if ("serviceWorker" in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (hadController) updateBanner.hidden = false;
  });
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("sw.js")
      .then((registration) => {
        swRegistration = registration;
      })
      .catch(() => {});
  });
}
$("#update-reload").addEventListener("click", () => window.location.reload());

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  swRegistration?.update().catch(() => {});
  if (Date.now() - lastLoaded > REFRESH_AFTER_MS) refresh().catch(showError);
  else drawUpdated();
});
window.addEventListener("online", () => refresh().catch(showError));

/* ---------- Start ---------- */

yearInput.value = String(now.getFullYear());
monthInput.value = String(now.getMonth() + 1);
setMode("kwh");

const cached = readCache();
if (cached) {
  entries = cached.entries;
  lastLoaded = cached.loadedAt || 0;
  hasData = true;
  draw();
} else {
  renderSkeleton();
}

if (supabaseClient) {
  supabaseClient.auth.onAuthStateChange((_event, newSession) => updateAuthorization(newSession));
  supabaseClient.auth.getSession().then(({ data, error }) => {
    if (error) {
      showError(new Error(`Authentifizierung fehlgeschlagen: ${error.message}`));
      return;
    }
    updateAuthorization(data.session);
  });
} else {
  updateAuthorization(null);
}

refresh().catch(showError);
