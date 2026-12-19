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
const now = new Date();
const accountButton = document.querySelector("#account-button");
const authSection = document.querySelector("#auth-section");
const authForm = document.querySelector("#auth-form");
const authStatus = document.querySelector("#auth-status");
const entrySection = document.querySelector("#entry-section");
const userInfo = document.querySelector("#user-info");
const form = document.querySelector("#energy-form");
const yearInput = document.querySelector("#year");
const monthInput = document.querySelector("#month");
const hoursInput = document.querySelector("#kilowatt-hours");
const displayYear = document.querySelector("#display-year");
const overview = document.querySelector("#overview");
const yearTotal = document.querySelector("#year-total");
const tableCaption = document.querySelector("#table-caption");
const allTimeTotal = document.querySelector("#all-time-total");
const summaryYear = document.querySelector("#summary-year");
const summaryYearTotal = document.querySelector("#summary-year-total");
const bestMonth = document.querySelector("#best-month");
const bestMonthValue = document.querySelector("#best-month-value");
const worstMonth = document.querySelector("#worst-month");
const worstMonthValue = document.querySelector("#worst-month-value");
const annualOverview = document.querySelector("#annual-overview");
const status = document.querySelector("#status");
const loadStatus = document.querySelector("#load-status");
const supabaseClient = window.supabase && window.SUPABASE_CONFIG?.url && window.SUPABASE_CONFIG?.anonKey
  ? supabase.createClient(window.SUPABASE_CONFIG.url, window.SUPABASE_CONFIG.anonKey)
  : null;
let session = null;

if (window.location.search) {
  window.history.replaceState({}, document.title, window.location.pathname + window.location.hash);
}

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  });
}

function updateAuthorization(newSession) {
  session = newSession;
  const isAuthorized = Boolean(session);
  entrySection.hidden = !isAuthorized;
  if (isAuthorized) setAuthFormOpen(false);
  accountButton.textContent = isAuthorized ? "Abmelden" : "Anmelden";
  userInfo.textContent = isAuthorized ? `Angemeldet als ${session.user.email}` : "";
}

function setAuthFormOpen(open) {
  authSection.hidden = !open;
  accountButton.setAttribute("aria-expanded", String(open));
  if (open) document.querySelector("#email").focus();
}

async function loadEntries() {
  if (!supabaseClient) {
    throw new Error("Supabase ist noch nicht konfiguriert.");
  }
  const { data, error } = await supabaseClient
    .from("monthly_energy")
    .select("year, month, kilowatt_hours");
  if (error) throw error;
  return Object.fromEntries(
    data.map((entry) => [
      `${entry.year}-${String(entry.month).padStart(2, "0")}`,
      Number(entry.kilowatt_hours),
    ]),
  );
}

function formatNumber(value) {
  return value.toLocaleString("de-DE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatEnergy(value) {
  return `${formatNumber(value)} kWh`;
}

function setEnergy(element, value) {
  const unit = document.createElement("small");
  unit.textContent = "kWh";
  element.replaceChildren(formatNumber(value), unit);
}

function cell(content, className) {
  const td = document.createElement("td");
  if (className) td.className = className;
  td.append(content);
  return td;
}

function bar(value, max) {
  const track = document.createElement("span");
  track.className = "bar";
  const fill = document.createElement("span");
  fill.style.setProperty("--value", `${max > 0 ? (value / max) * 100 : 0}%`);
  track.append(fill);
  return track;
}

function row(label, value, max) {
  const tr = document.createElement("tr");
  const hasValue = typeof value === "number";
  tr.append(
    cell(label),
    cell(bar(hasValue ? value : 0, max)),
    cell(hasValue ? formatEnergy(value) : "–", hasValue ? "" : "empty"),
  );
  return tr;
}

function renderYears(entries, preferredYear) {
  const years = new Set([
    String(now.getFullYear()),
    ...Object.keys(entries).map((key) => key.slice(0, 4)),
  ]);
  if (preferredYear) years.add(preferredYear);
  const selectedYear = preferredYear || displayYear.value || String(now.getFullYear());
  displayYear.replaceChildren(
    ...[...years]
      .sort()
      .reverse()
      .map((year) => new Option(year, year, year === selectedYear, year === selectedYear)),
  );
}

async function render(preferredYear) {
  const entries = await loadEntries();
  loadStatus.hidden = true;
  renderYears(entries, preferredYear);
  const selectedYear = displayYear.value;
  const annualTotals = {};
  const enteredMonths = [];
  Object.entries(entries).forEach(([key, value]) => {
    const year = key.slice(0, 4);
    if (Number.isFinite(value)) {
      annualTotals[year] = (annualTotals[year] || 0) + value;
      enteredMonths.push({ key, value });
    }
  });
  const monthMax = Math.max(0, ...enteredMonths.map((entry) => entry.value));

  let total = 0;
  overview.replaceChildren(
    ...monthNames.map((name, index) => {
      const value = entries[`${selectedYear}-${String(index + 1).padStart(2, "0")}`];
      if (typeof value === "number") total += value;
      return row(name, value, monthMax);
    }),
  );
  tableCaption.textContent = `Ertrag im Jahr ${selectedYear}`;
  yearTotal.textContent = formatEnergy(total);

  setEnergy(allTimeTotal, Object.values(annualTotals).reduce((sum, value) => sum + value, 0));
  summaryYear.textContent = selectedYear;
  setEnergy(summaryYearTotal, annualTotals[selectedYear] || 0);

  if (enteredMonths.length > 0) {
    const best = enteredMonths.reduce((result, entry) => (entry.value > result.value ? entry : result));
    const worst = enteredMonths.reduce((result, entry) => (entry.value < result.value ? entry : result));
    setEnergy(bestMonthValue, best.value);
    bestMonth.textContent = formatMonthKey(best.key);
    setEnergy(worstMonthValue, worst.value);
    worstMonth.textContent = formatMonthKey(worst.key);
  } else {
    bestMonthValue.textContent = "–";
    bestMonth.textContent = "Noch keine Daten";
    worstMonthValue.textContent = "–";
    worstMonth.textContent = "Noch keine Daten";
  }

  annualTotals[selectedYear] = annualTotals[selectedYear] || 0;
  const annualMax = Math.max(0, ...Object.values(annualTotals));
  annualOverview.replaceChildren(
    ...Object.keys(annualTotals)
      .sort()
      .reverse()
      .map((year) => row(year, annualTotals[year], annualMax)),
  );
}

function formatMonthKey(key) {
  const [year, month] = key.split("-");
  return `${monthNames[Number(month) - 1]} ${year}`;
}

function showError(error) {
  loadStatus.textContent = `Die Daten konnten nicht geladen werden: ${error.message}`;
  loadStatus.hidden = false;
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
  const email = document.querySelector("#email").value;
  const password = document.querySelector("#password").value;
  authStatus.textContent = "Anmeldung läuft …";
  const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
  if (error) {
    authStatus.textContent = `Anmeldung fehlgeschlagen: ${error.message}`;
    return;
  }
  authStatus.textContent = "";
  authForm.reset();
});

yearInput.value = now.getFullYear();
monthInput.value = String(now.getMonth() + 1);
displayYear.addEventListener("change", () => render().catch(showError));
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const year = Number(yearInput.value);
  const month = Number(monthInput.value);
  const value = Number(hoursInput.value);
  const decimalPlaces = (hoursInput.value.split(".")[1] || "").length;
  if (
    !form.checkValidity() ||
    !Number.isInteger(year) ||
    year < 2000 ||
    year > 2100 ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > 999.999 ||
    decimalPlaces > 3
  ) {
    status.textContent = "Bitte gültige Werte eingeben.";
    return;
  }
  if (!supabaseClient) {
    status.textContent = "Supabase ist noch nicht konfiguriert.";
    return;
  }
  const { error } = await supabaseClient.from("monthly_energy").upsert(
    {
      year,
      month,
      kilowatt_hours: value,
    },
    { onConflict: "year,month" },
  );
  if (error) {
    status.textContent = `Speichern fehlgeschlagen: ${error.message}`;
    return;
  }
  status.textContent = `${monthNames[month - 1]} ${year} wurde gespeichert.`;
  hoursInput.value = "";
  render(String(year)).catch(showError);
});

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

render().catch(showError);
