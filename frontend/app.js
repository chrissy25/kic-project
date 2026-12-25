const PRESETS = {
  suv: {
    brand: "Land",
    model: "Rover Range Rover Sport Supercharged HSE",
    model_year: 2015,
    milage: 175000,
    fuel_type: "Gasoline",
    engine: "340.0HP 3.0L V6 Cylinder Engine Gasoline Fuel",
    transmission: "A/T",
    ext_col: "Black",
    int_col: "White",
    accident: "None reported",
    clean_title: "Yes",
  },
  coupe: {
    brand: "Ford",
    model: "Mustang GT Premium",
    model_year: 2015,
    milage: 57300,
    fuel_type: "Gasoline",
    engine: "420.0HP 5.0L 8 Cylinder Engine Gasoline Fuel",
    transmission: "Transmission w/Dual Shift Mode",
    ext_col: "Black",
    int_col: "White",
    accident: "None reported",
    clean_title: "Yes",
  },
  luxury: {
    brand: "Mercedes-Benz",
    model: "AMG C 63 Base",
    model_year: 2017,
    milage: 25510,
    fuel_type: "Gasoline",
    engine: "469.0HP 4.0L 8 Cylinder Engine Gasoline Fuel",
    transmission: "Transmission w/Dual Shift Mode",
    ext_col: "White",
    int_col: "Black",
    accident: "None reported",
    clean_title: "Yes",
  },
};

const MI_TO_KM = 1.609344;
let infoRequest = 0;
let estimateRequest = 0;
const DETAIL_LABELS = {
  lgbm_mae: "Stufe-2-Basis (LGBM MAE)",
  lgbm_mse_diff: "Stufe-2-Korrektur (MSE)",
  mileage_ratio: "Laufleistungs-Faktor (Altersschnitt)",
};
const STATUS_PATHS = {
  ready: "M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Zm3.03 5.03-3.5 3.5a.75.75 0 0 1-1.06 0l-1.5-1.5a.75.75 0 1 1 1.06-1.06L7 8.44l2.97-2.97a.75.75 0 1 1 1.06 1.06Z",
  error: "M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM7.25 4.75h1.5v4h-1.5v-4Zm0 5.5h1.5v1.5h-1.5v-1.5Z",
  loading: "M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM7.25 4.75h1.5v3.75h-1.5V4.75Zm0 5h1.5v1.5h-1.5v-1.5Z",
};
const TAB_IDS = ["tab-basics", "tab-power", "tab-condition"];
const NEXT_TAB_LABELS = {
  "tab-basics": "Weiter zu Antrieb",
  "tab-power": "Weiter zu Lack und Zustand",
  "tab-condition": "Zurück zu Fahrzeug",
};

const fmtInt = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });
const fmtDec = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2 });
const alphaSort = new Intl.Collator("de", { sensitivity: "base", numeric: true }).compare;
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

let backends = [];
let activeBackend = null;
let activeBackendIdx = 0;
let estimatePayload = null;
let lastEstimate = null;
let activeTabId = "tab-basics";
let tickRaf = 0;
let vehicleCatalog = {};
const touched = new WeakSet();
const comboboxes = new Map();

// Elements
const backendPickerEl = document.getElementById("backend-picker");
const backendTriggerEl = document.getElementById("backend-trigger");
const backendTriggerNameEl = document.getElementById("backend-trigger-name");
const backendTriggerMetaEl = document.getElementById("backend-trigger-meta");
const backendIconPathEl = backendTriggerEl.querySelector(".status-icon path");
const backendListboxEl = document.getElementById("backend-listbox");
const backendStatusEl = document.getElementById("backend-status");
const refreshBtn = document.getElementById("refresh-backend");

const formEl = document.getElementById("car-form");
const submitBtn = document.getElementById("submit-btn");
const nextTabBtn = document.getElementById("next-tab-btn");
const presetBtns = [...document.querySelectorAll("[data-preset]")];
const tabBtns = [...document.querySelectorAll('[role="tab"]')];

const brandEl = document.getElementById("brand");
const brandCountEl = document.getElementById("brand-count");
const modelEl = document.getElementById("model");
const modelCountEl = document.getElementById("model-count");
const yearEl = document.getElementById("model_year");
const yearSliderEl = document.getElementById("year-slider");
const yearAgeEl = document.getElementById("year-age");
const milageEl = document.getElementById("milage");
const milageSliderEl = document.getElementById("milage-slider");
const hintMilageEl = document.getElementById("hint-milage");
const fuelEl = document.getElementById("fuel_type");
const transEl = document.getElementById("transmission");
const engineEl = document.getElementById("engine");
const engineCountEl = document.getElementById("engine-count");
const extColEl = document.getElementById("ext_col");
const intColEl = document.getElementById("int_col");
const accidentEl = document.getElementById("accident");
const cleanTitleEl = document.getElementById("clean_title");

const sumBasicsEl = document.getElementById("sum-basics");
const sumPowerEl = document.getElementById("sum-power");
const sumConditionEl = document.getElementById("sum-condition");
const liveCarTitleEl = document.getElementById("live-car-title");
const liveSpecTagsEl = document.getElementById("live-spec-tags");

const resultEmptyEl = document.getElementById("result-empty");
const resultLoadingEl = document.getElementById("result-loading");
const resultErrorEl = document.getElementById("result-error");
const resultContentEl = document.getElementById("result-content");
const priceEl = document.getElementById("predicted-price");
const resultCompareEl = document.getElementById("result-compare");
const metaBackendEl = document.getElementById("meta-backend");
const metaLatencyEl = document.getElementById("meta-latency");
const detailsListEl = document.getElementById("details-list");

// --- Tabs ---
function switchTab(tabId, focusTab = false) {
  if (!TAB_IDS.includes(tabId)) return;
  activeTabId = tabId;
  tabBtns.forEach((btn) => {
    const selected = btn.id === tabId;
    btn.setAttribute("aria-selected", selected ? "true" : "false");
    btn.tabIndex = selected ? 0 : -1;
    const panel = document.getElementById(btn.getAttribute("aria-controls"));
    if (panel) panel.hidden = !selected;
    if (selected && focusTab) btn.focus();
  });
  nextTabBtn.textContent = NEXT_TAB_LABELS[tabId];
}

tabBtns.forEach((btn) => {
  btn.addEventListener("click", () => switchTab(btn.id));
  btn.addEventListener("keydown", (e) => {
    const idx = TAB_IDS.indexOf(btn.id);
    if (e.key === "ArrowRight") {
      e.preventDefault();
      switchTab(TAB_IDS[(idx + 1) % TAB_IDS.length], true);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      switchTab(TAB_IDS[(idx - 1 + TAB_IDS.length) % TAB_IDS.length], true);
    } else if (e.key === "Home") {
      e.preventDefault();
      switchTab(TAB_IDS[0], true);
    } else if (e.key === "End") {
      e.preventDefault();
      switchTab(TAB_IDS[TAB_IDS.length - 1], true);
    }
  });
});

nextTabBtn.addEventListener("click", () => {
  const idx = TAB_IDS.indexOf(activeTabId);
  switchTab(TAB_IDS[(idx + 1) % TAB_IDS.length]);
});

// --- Custom Backend Dropdown ---
function setBackendStatus(state, text, metaText = null) {
  backendPickerEl.dataset.state = state;
  submitBtn.disabled = state !== "ready" || !resultLoadingEl.hidden;
  backendStatusEl.textContent = text;
  if (metaText !== null) backendTriggerMetaEl.textContent = metaText;
  if (backendIconPathEl && STATUS_PATHS[state]) {
    backendIconPathEl.setAttribute("d", STATUS_PATHS[state]);
  }
}

function flipMenuIfNeeded(anchorEl, menuEl) {
  menuEl.classList.remove("is-flipped");
  const rect = anchorEl.getBoundingClientRect();
  const spaceBelow = window.innerHeight - rect.bottom;
  if (spaceBelow < 240 && rect.top > spaceBelow) {
    menuEl.classList.add("is-flipped");
  }
}

function toggleBackendMenu(open) {
  const next = open ?? backendListboxEl.hidden;
  if (next) {
    closeAllComboboxes();
    flipMenuIfNeeded(backendTriggerEl, backendListboxEl);
  }
  backendListboxEl.hidden = !next;
  backendTriggerEl.setAttribute("aria-expanded", next ? "true" : "false");
}

function renderBackendOptions() {
  backendListboxEl.replaceChildren(
    ...backends.map((b, idx) => {
      const li = document.createElement("li");
      li.role = "option";
      li.id = `backend-opt-${idx}`;
      li.className = "dropdown-option";
      li.setAttribute("aria-selected", idx === activeBackendIdx ? "true" : "false");

      const main = document.createElement("span");
      main.className = "dropdown-option-main";
      const title = document.createElement("span");
      title.className = "dropdown-option-title";
      title.textContent = b.name;
      const sub = document.createElement("span");
      sub.className = "dropdown-option-sub measured";
      sub.textContent = b.url.replace(/^https?:\/\//, "");
      main.append(title, sub);

      const badge = document.createElement("span");
      badge.className = "combo-option-badge";
      badge.textContent = idx === activeBackendIdx ? "Aktiv" : "Wählen";

      li.append(main, badge);
      li.addEventListener("click", () => selectBackend(idx));
      return li;
    })
  );
}

function selectBackend(idx) {
  if (!backends[idx]) return;
  activeBackendIdx = idx;
  activeBackend = backends[idx];
  resetPendingEstimate();
  syncYearControls();
  backendTriggerNameEl.textContent = activeBackend.name;
  toggleBackendMenu(false);
  renderBackendOptions();
  if (!resultContentEl.hidden) {
    resultCompareEl.hidden = false;
    resultCompareEl.removeAttribute("data-dir");
    resultCompareEl.textContent = "Backend gewechselt: Preis berechnen klicken für den direkten Modellvergleich.";
  }
  checkActiveBackend();
  window.dispatchEvent(
    new CustomEvent("backendchange", {
      detail: { backend: activeBackend, index: activeBackendIdx, backends },
    })
  );
}

backendTriggerEl.addEventListener("click", (e) => {
  e.stopPropagation();
  toggleBackendMenu();
});

backendTriggerEl.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    if (backendListboxEl.hidden) {
      toggleBackendMenu(true);
      return;
    }
    const dir = e.key === "ArrowDown" ? 1 : -1;
    const next = (activeBackendIdx + dir + backends.length) % backends.length;
    selectBackend(next);
  } else if (e.key === "Escape") {
    toggleBackendMenu(false);
  }
});

// --- Reusable Searchable Combobox ---
function closeAllComboboxes(exceptId = null) {
  comboboxes.forEach((cb, id) => {
    if (id !== exceptId) cb.close();
  });
}

function appendHighlighted(parent, text, query) {
  if (!query) {
    parent.textContent = text;
    return;
  }
  const idx = text.toLowerCase().indexOf(query.toLowerCase());
  if (idx === -1) {
    parent.textContent = text;
    return;
  }
  if (idx > 0) parent.append(document.createTextNode(text.slice(0, idx)));
  const mark = document.createElement("mark");
  mark.textContent = text.slice(idx, idx + query.length);
  parent.append(mark);
  if (idx + query.length < text.length) {
    parent.append(document.createTextNode(text.slice(idx + query.length)));
  }
}

function formatEngineMeta(value) {
  const hp = /(\d+(?:\.\d+)?)\s*HP/i.exec(value);
  const lit = /(\d+(?:\.\d+)?)L/i.exec(value);
  if (!hp && !lit) return "";
  return [hp ? `${Math.round(Number(hp[1]))} HP` : "", lit ? `${lit[1]}L` : ""].filter(Boolean).join(" / ");
}

function createCombobox({ input, menu, toggleBtn, clearBtn, metaFn = null, strict = false, onCommit = null }) {
  const wrap = input.closest(".combo-wrap");
  let items = [];
  let filtered = [];
  let activeIdx = -1;
  let isOpen = false;
  let lastCommitted = input.value.trim();

  const syncClear = () => {
    if (clearBtn) clearBtn.hidden = input.disabled || input.value.trim().length === 0;
  };

  const render = (showAll = false) => {
    const q = showAll ? "" : input.value.trim();
    filtered = q
      ? items.filter((item) => item.toLowerCase().includes(q.toLowerCase()))
      : items.slice();
    activeIdx = -1;

    if (filtered.length === 0) {
      const empty = document.createElement("li");
      empty.className = "combo-empty";
      empty.textContent = strict
        ? "Keine verfügbare Kombination für diese Suche."
        : "Freitext wird direkt übernommen (kein Vorschlagstreffer).";
      menu.replaceChildren(empty);
      return;
    }

    menu.replaceChildren(
      ...filtered.map((item, idx) => {
        const li = document.createElement("li");
        li.role = "option";
        li.id = `${menu.id}-opt-${idx}`;
        li.className = "combo-option";
        li.setAttribute("aria-selected", item === input.value.trim() ? "true" : "false");

        const label = document.createElement("span");
        appendHighlighted(label, item, q);
        li.append(label);

        if (metaFn) {
          const meta = metaFn(item);
          if (meta) {
            const badge = document.createElement("span");
            badge.className = "combo-option-badge measured";
            badge.textContent = meta;
            li.append(badge);
          }
        }

        li.addEventListener("mousedown", (e) => {
          e.preventDefault();
          choose(item);
        });
        return li;
      })
    );
  };

  const open = (showAll = false) => {
    if (input.disabled) return;
    closeAllComboboxes(input.id);
    toggleBackendMenu(false);
    render(showAll);
    flipMenuIfNeeded(input, menu);
    menu.hidden = false;
    isOpen = true;
    input.setAttribute("aria-expanded", "true");
    if (wrap) wrap.dataset.open = "true";
  };

  const close = () => {
    if (!isOpen) return;
    menu.hidden = true;
    isOpen = false;
    activeIdx = -1;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    if (wrap) wrap.dataset.open = "false";
  };

  const highlight = (idx) => {
    const opts = [...menu.querySelectorAll(".combo-option")];
    opts.forEach((o, i) => o.classList.toggle("is-active", i === idx));
    activeIdx = idx;
    if (opts[idx]) {
      input.setAttribute("aria-activedescendant", opts[idx].id);
      opts[idx].scrollIntoView({ block: "nearest" });
    }
  };

  const commitStrictOnBlur = () => {
    if (!strict) return;
    const raw = input.value.trim();
    if (raw === "") {
      if (lastCommitted !== "") {
        lastCommitted = "";
        onCommit?.("");
        syncAriaValidity(input);
        syncAllViews();
      }
      return;
    }
    const exact = items.find((item) => item.toLowerCase() === raw.toLowerCase());
    if (exact) {
      const changed = exact !== lastCommitted;
      input.value = exact;
      lastCommitted = exact;
      if (changed) onCommit?.(exact);
      syncClear();
      syncAriaValidity(input);
      syncAllViews();
    } else {
      input.value = items.includes(lastCommitted) ? lastCommitted : "";
      lastCommitted = input.value;
      syncClear();
      onCommit?.(input.value);
      syncAriaValidity(input);
      syncAllViews();
    }
  };

  const choose = (val) => {
    input.value = val;
    lastCommitted = val;
    input.setCustomValidity("");
    close();
    touched.add(input);
    setActivePreset(null);
    onCommit?.(val);
    syncAriaValidity(input);
    syncAllViews();
  };

  const shouldShowAll = () => {
    const cur = input.value.trim();
    return cur === "" || items.includes(cur);
  };

  input.addEventListener("focus", () => {
    open(shouldShowAll());
  });
  input.addEventListener("click", () => {
    if (!isOpen) open(shouldShowAll());
  });
  input.addEventListener("input", () => {
    input.setCustomValidity("");
    open(false);
    syncClear();
  });
  input.addEventListener("blur", () => {
    setTimeout(() => {
      close();
      commitStrictOnBlur();
    }, 120);
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!isOpen) open(true);
      if (filtered.length) highlight((activeIdx + 1) % filtered.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!isOpen) open(true);
      if (filtered.length) highlight((activeIdx - 1 + filtered.length) % filtered.length);
    } else if (e.key === "Enter" && isOpen) {
      if (activeIdx >= 0 && filtered[activeIdx]) {
        e.preventDefault();
        choose(filtered[activeIdx]);
      } else if (strict && filtered.length === 1) {
        e.preventDefault();
        choose(filtered[0]);
      }
    } else if (e.key === "Escape") {
      close();
    }
  });

  if (toggleBtn) {
    toggleBtn.addEventListener("mousedown", (e) => {
      e.preventDefault();
      if (input.disabled) return;
      if (isOpen) close();
      else {
        input.focus();
        open(true);
      }
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener("mousedown", (e) => {
      e.preventDefault();
      if (input.disabled) return;
      input.value = "";
      lastCommitted = "";
      input.setCustomValidity("");
      setActivePreset(null);
      syncClear();
      onCommit?.("");
      syncAllViews();
      input.focus();
      open(true);
    });
  }

  const api = {
    setItems(next) {
      items = (next || []).filter((v) => v && v !== "–" && v !== "-").sort(alphaSort);
      if (isOpen) render(false);
    },
    setCommitted(val) {
      lastCommitted = val || "";
    },
    setDisabled(disabled) {
      input.disabled = Boolean(disabled);
      if (toggleBtn) toggleBtn.disabled = Boolean(disabled);
      syncClear();
      if (disabled) close();
    },
    getItems() {
      return items;
    },
    close,
    syncClear,
  };
  comboboxes.set(input.id, api);
  return api;
}

const brandCombo = createCombobox({
  input: brandEl,
  menu: document.getElementById("menu-brand"),
  toggleBtn: document.querySelector('[data-combo-toggle="brand"]'),
  clearBtn: document.querySelector('[data-combo-clear="brand"]'),
  strict: true,
  onCommit: () => syncCatalogCascade("brand"),
});
const modelCombo = createCombobox({
  input: modelEl,
  menu: document.getElementById("menu-model"),
  toggleBtn: document.querySelector('[data-combo-toggle="model"]'),
  clearBtn: document.querySelector('[data-combo-clear="model"]'),
  strict: true,
  onCommit: () => syncCatalogCascade("model"),
});
createCombobox({
  input: transEl,
  menu: document.getElementById("menu-transmission"),
  toggleBtn: document.querySelector('[data-combo-toggle="transmission"]'),
  clearBtn: document.querySelector('[data-combo-clear="transmission"]'),
});
const engineCombo = createCombobox({
  input: engineEl,
  menu: document.getElementById("menu-engine"),
  toggleBtn: document.querySelector('[data-combo-toggle="engine"]'),
  clearBtn: document.querySelector('[data-combo-clear="engine"]'),
  metaFn: formatEngineMeta,
  strict: true,
  onCommit: () => syncCatalogCascade("engine"),
});
createCombobox({
  input: extColEl,
  menu: document.getElementById("menu-ext_col"),
  toggleBtn: document.querySelector('[data-combo-toggle="ext_col"]'),
  clearBtn: document.querySelector('[data-combo-clear="ext_col"]'),
});
createCombobox({
  input: intColEl,
  menu: document.getElementById("menu-int_col"),
  toggleBtn: document.querySelector('[data-combo-toggle="int_col"]'),
  clearBtn: document.querySelector('[data-combo-clear="int_col"]'),
});

// Close custom menus when clicking outside
document.addEventListener("click", (e) => {
  if (!backendPickerEl.contains(e.target)) toggleBackendMenu(false);
  if (!e.target.closest(".combo-wrap")) closeAllComboboxes();
});

// --- Backend Fetching & Cascading Vehicle Catalog ---
function syncFuelFromEngine(engineStr) {
  if (!engineStr) return;
  if (/Electric Motor|Electric Fuel/i.test(engineStr)) fuelEl.value = "";
  else if (/Diesel/i.test(engineStr)) fuelEl.value = "Diesel";
  else if (/Plug-In/i.test(engineStr)) fuelEl.value = "Plug-In Hybrid";
  else if (/Hybrid/i.test(engineStr)) fuelEl.value = "Hybrid";
  else if (/Flex Fuel/i.test(engineStr)) fuelEl.value = "E85 Flex Fuel";
  else if (/Gasoline/i.test(engineStr)) fuelEl.value = "Gasoline";
}

function syncCatalogCascade(changedField = null) {
  const brands = Object.keys(vehicleCatalog).sort(alphaSort);
  if (brands.length === 0) return;

  brandCombo.setItems(brands);
  brandCountEl.textContent = `${brands.length} Marken`;

  const rawBrand = brandEl.value.trim();
  const matchedBrand = brands.find((b) => b.toLowerCase() === rawBrand.toLowerCase()) || "";
  if (rawBrand !== matchedBrand) brandEl.value = matchedBrand;
  brandCombo.setCommitted(matchedBrand);
  brandEl.setCustomValidity("");

  if (!matchedBrand) {
    modelEl.value = "";
    modelCombo.setCommitted("");
    modelCombo.setItems([]);
    modelCombo.setDisabled(true);
    modelEl.placeholder = "Zuerst Marke auswählen";
    modelCountEl.textContent = "Marke wählen";
    engineEl.value = "";
    engineCombo.setCommitted("");
    engineCombo.setItems([]);
    engineCombo.setDisabled(true);
    engineEl.placeholder = "Zuerst Marke und Modell wählen";
    engineCountEl.textContent = "Modell wählen";
    return;
  }

  const models = Object.keys(vehicleCatalog[matchedBrand] || {}).sort(alphaSort);
  modelCombo.setDisabled(false);
  modelCombo.setItems(models);
  modelEl.placeholder = "Verfügbares Modell wählen";
  modelCountEl.textContent = `${models.length} ${models.length === 1 ? "Modell" : "Modelle"}`;

  const rawModel = modelEl.value.trim();
  let matchedModel = models.find((m) => m.toLowerCase() === rawModel.toLowerCase()) || "";
  if (!matchedModel && models.length === 1) {
    matchedModel = models[0];
  }
  modelEl.value = matchedModel;
  modelCombo.setCommitted(matchedModel);
  modelEl.setCustomValidity("");
  syncAriaValidity(modelEl);

  if (!matchedModel) {
    engineEl.value = "";
    engineCombo.setCommitted("");
    engineCombo.setItems([]);
    engineCombo.setDisabled(true);
    engineEl.placeholder = "Zuerst Modell auswählen";
    engineCountEl.textContent = "Modell wählen";
    return;
  }

  const engines = [...(vehicleCatalog[matchedBrand][matchedModel] || [])].sort(alphaSort);
  if (engines.length === 0) {
    engineEl.value = "";
    engineCombo.setCommitted("");
    engineCombo.setItems([]);
    engineCombo.setDisabled(true);
    engineEl.placeholder = "Keine spezifische Motorisierung im Datensatz";
    engineCountEl.textContent = "0 Motoren";
    return;
  }

  engineCombo.setDisabled(false);
  engineCombo.setItems(engines);
  engineEl.placeholder = "Verfügbare Motorisierung wählen";
  engineCountEl.textContent = `${engines.length} ${engines.length === 1 ? "Motorisierung" : "Motorisierungen"}`;

  const rawEngine = engineEl.value.trim();
  let matchedEngine = engines.find((e) => e.toLowerCase() === rawEngine.toLowerCase()) || "";
  if ((rawEngine !== "" && !matchedEngine) || (changedField === "model" && !matchedEngine)) {
    matchedEngine = engines[0];
  }
  engineEl.value = matchedEngine;
  engineCombo.setCommitted(matchedEngine);
  engineEl.setCustomValidity("");

  if ((changedField === "model" || changedField === "engine") && matchedEngine) {
    syncFuelFromEngine(matchedEngine);
  }
}

function populateSuggestions(suggestions = {}, catalog = null) {
  Object.entries(suggestions).forEach(([field, items]) => {
    if (catalog && Object.keys(catalog).length > 0 && (field === "brand" || field === "model" || field === "engine")) {
      return;
    }
    const cb = comboboxes.get(field);
    if (cb && Array.isArray(items)) cb.setItems(items);
  });

  if (catalog && Object.keys(catalog).length > 0) {
    vehicleCatalog = catalog;
    syncCatalogCascade(null);
    syncAllViews();
  }
}

async function checkActiveBackend() {
  if (!activeBackend) return;
  const request = ++infoRequest;
  setBackendStatus("loading", "Prüfe Backend …", "Prüfe …");
  try {
    const res = await fetch(`${activeBackend.url}/info`, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const info = await res.json();
    if (request !== infoRequest) return;
    if (info.status === "ready") {
      const modelTag = info.best_model || "Bereit";
      const status = activeBackend.optional
        ? "Bei der Berechnung gehen Fahrzeugdaten an Prior Labs."
        : "Bereit für eine lokale Berechnung";
      setBackendStatus("ready", status, modelTag);
      populateSuggestions(info.suggestions, info.catalog);
    } else {
      const guidance = activeBackend.optional
        ? "TabPFN einrichten · siehe docs/TRAINING.md"
        : "Modell zuerst trainieren · siehe docs/TRAINING.md";
      setBackendStatus("error", info.error ? `${guidance} (${info.error})` : guidance, "Nicht bereit");
    }
  } catch (err) {
    if (request !== infoRequest) return;
    const message = activeBackend.optional
      ? "Optionales Cloud-Profil inaktiv oder nicht erreichbar · siehe docs/TRAINING.md"
      : `Nicht erreichbar (${err.message})`;
    setBackendStatus("error", message, "Offline");
  }
}

async function loadBackends() {
  try {
    const res = await fetch("./backends.json", { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    backends = await res.json();
  } catch (err) {
    setBackendStatus("error", `backends.json Fehler: ${err.message}`, "Konfigurationsfehler");
    return;
  }

  if (backends.length > 0) {
    selectBackend(0);
  }
}

refreshBtn.addEventListener("click", checkActiveBackend);

// --- Sliders, Chips, Swatches & Live Spec Sync ---
function syncYearControls(fromSlider = false) {
  if (fromSlider) {
    yearEl.value = yearSliderEl.value;
    syncAriaValidity(yearEl);
  } else {
    const n = Number(yearEl.value);
    if (Number.isFinite(n) && n >= 1950 && n <= 2030) {
      yearSliderEl.value = String(Math.min(2025, Math.max(1990, Math.round(n))));
    }
  }
  const y = Number(yearEl.value);
  if (Number.isFinite(y) && y >= 1950 && y <= 2030) {
    const reference = activeBackend?.referenceYear || 2024;
    const age = Math.max(1, reference - y);
    yearAgeEl.textContent = `${age} ${age === 1 ? "Jahr" : "Jahre"} (Basis ${reference})`;
  } else {
    yearAgeEl.textContent = "Bereich 1950 bis 2030";
  }
}

function syncMilageControls(fromSlider = false) {
  if (fromSlider) {
    milageEl.value = milageSliderEl.value;
    syncAriaValidity(milageEl);
  } else {
    const n = Number(milageEl.value);
    if (Number.isFinite(n) && n >= 0) {
      milageSliderEl.value = String(Math.min(250000, Math.max(0, Math.round(n))));
    }
  }
  const m = Number(milageEl.value);
  if (milageEl.value.trim() !== "" && Number.isFinite(m) && m >= 0 && m <= 2000000) {
    const km = Math.round(m * MI_TO_KM);
    hintMilageEl.textContent = `ca. ${fmtInt.format(km)} km`;
  } else {
    hintMilageEl.textContent = "0 bis 2.000.000 mi";
  }
}

function syncPressedButtons(selector, attr, currentVal) {
  document.querySelectorAll(selector).forEach((btn) => {
    const active = btn.getAttribute(attr) === currentVal;
    const isRadio = btn.getAttribute("role") === "radio";
    btn.setAttribute(isRadio ? "aria-checked" : "aria-pressed", active ? "true" : "false");
  });
}

function serializeVehicle() {
  const fd = new FormData(formEl);
  const optText = (name) => String(fd.get(name) || "").trim() || null;
  return JSON.stringify({
    brand: String(fd.get("brand") || "").trim(),
    model: String(fd.get("model") || "").trim(),
    model_year: yearEl.valueAsNumber,
    milage: milageEl.valueAsNumber,
    fuel_type: optText("fuel_type"),
    engine: optText("engine"),
    transmission: optText("transmission"),
    ext_col: optText("ext_col"),
    int_col: optText("int_col"),
    accident: optText("accident"),
    clean_title: optText("clean_title"),
  });
}

function syncAllViews() {
  // Presets, sliders and catalog updates can change fields without an input event.
  if (estimatePayload !== null && estimatePayload !== serializeVehicle()) {
    clearEstimate();
  }

  comboboxes.forEach((cb) => cb.syncClear());
  syncYearControls(false);
  syncMilageControls(false);

  const brand = brandEl.value.trim();
  const model = modelEl.value.trim();
  const year = yearEl.value.trim();
  const milageNum = Number(milageEl.value);
  const fuel = fuelEl.value;
  const trans = transEl.value.trim();
  const engine = engineEl.value.trim();
  const ext = extColEl.value.trim();
  const intc = intColEl.value.trim();
  const accident = accidentEl.value;
  const cleanTitle = cleanTitleEl.value;

  syncPressedButtons("[data-set-brand]", "data-set-brand", brand);
  syncPressedButtons("[data-set-milage]", "data-set-milage", milageEl.value.trim());
  syncPressedButtons("[data-fuel]", "data-fuel", fuel);
  syncPressedButtons("[data-set-trans]", "data-set-trans", trans);
  syncPressedButtons("[data-set-ext]", "data-set-ext", ext);
  syncPressedButtons("[data-set-int]", "data-set-int", intc);
  syncPressedButtons("[data-accident]", "data-accident", accident);
  syncPressedButtons("[data-title]", "data-title", cleanTitle);

  const milageLabel = milageEl.value.trim() !== "" && Number.isFinite(milageNum) ? `${fmtInt.format(milageNum)} mi` : "Laufleistung offen";
  sumBasicsEl.textContent = brand || model ? `${[brand, model].filter(Boolean).join(" ")}, ${milageLabel}` : "Marke, Modell, Laufleistung";
  sumPowerEl.textContent = [fuel || "Kraftstoff offen", trans || "Getriebe offen"].join(", ");
  sumConditionEl.textContent = [ext || "Farbe offen", accident === "None reported" ? "Unfallfrei" : accident ? "Unfall" : "Historie offen"].join(", ");

  const titleParts = [year, brand, model].filter(Boolean);
  liveCarTitleEl.textContent = titleParts.length ? titleParts.join(" ") : "Fahrzeug wählen";

  const tags = [
    { text: milageLabel, tab: "tab-basics" },
    fuel ? { text: fuel, tab: "tab-power" } : null,
    trans ? { text: trans, tab: "tab-power" } : null,
    engine ? { text: formatEngineMeta(engine) || engine.slice(0, 26), tab: "tab-power" } : null,
    ext ? { text: `Außen: ${ext}`, tab: "tab-condition" } : null,
    intc ? { text: `Innen: ${intc}`, tab: "tab-condition" } : null,
    accident ? { text: accident === "None reported" ? "Unfallfrei" : "Unfall gemeldet", tab: "tab-condition" } : null,
    cleanTitle === "Yes" ? { text: "Clean Title", tab: "tab-condition" } : null,
  ].filter(Boolean);

  liveSpecTagsEl.replaceChildren(
    ...tags.map((item) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "spec-tag";
      btn.textContent = item.text;
      btn.addEventListener("click", () => switchTab(item.tab, true));
      return btn;
    })
  );
}

// Event bindings for sliders & selectors
yearSliderEl.addEventListener("input", () => {
  setActivePreset(null);
  syncYearControls(true);
  syncAllViews();
});

document.querySelectorAll("[data-year-step]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const delta = Number(btn.dataset.yearStep);
    const cur = Number(yearEl.value) || 2015;
    yearEl.value = String(Math.min(2030, Math.max(1950, cur + delta)));
    setActivePreset(null);
    syncAriaValidity(yearEl);
    syncAllViews();
  });
});

milageSliderEl.addEventListener("input", () => {
  setActivePreset(null);
  syncMilageControls(true);
  syncAllViews();
});

document.querySelectorAll("[data-set-brand]").forEach((btn) => {
  btn.addEventListener("click", () => {
    brandEl.value = btn.dataset.setBrand;
    touched.add(brandEl);
    setActivePreset(null);
    syncCatalogCascade("brand");
    syncAriaValidity(brandEl);
    syncAllViews();
  });
});

document.querySelectorAll("[data-set-milage]").forEach((btn) => {
  btn.addEventListener("click", () => {
    milageEl.value = btn.dataset.setMilage;
    touched.add(milageEl);
    setActivePreset(null);
    syncAriaValidity(milageEl);
    syncAllViews();
  });
});

document.querySelectorAll("[data-fuel]").forEach((btn) => {
  btn.addEventListener("click", () => {
    fuelEl.value = btn.dataset.fuel;
    setActivePreset(null);
    syncAllViews();
  });
});

document.querySelectorAll("[data-set-trans]").forEach((btn) => {
  btn.addEventListener("click", () => {
    transEl.value = btn.dataset.setTrans;
    setActivePreset(null);
    syncAllViews();
  });
});

document.querySelectorAll("[data-set-ext]").forEach((btn) => {
  btn.addEventListener("click", () => {
    extColEl.value = btn.dataset.setExt;
    setActivePreset(null);
    syncAllViews();
  });
});

document.querySelectorAll("[data-set-int]").forEach((btn) => {
  btn.addEventListener("click", () => {
    intColEl.value = btn.dataset.setInt;
    setActivePreset(null);
    syncAllViews();
  });
});

document.querySelectorAll("[data-accident]").forEach((btn) => {
  btn.addEventListener("click", () => {
    accidentEl.value = btn.dataset.accident;
    setActivePreset(null);
    syncAllViews();
  });
});

document.querySelectorAll("[data-title]").forEach((btn) => {
  btn.addEventListener("click", () => {
    cleanTitleEl.value = btn.dataset.title;
    setActivePreset(null);
    syncAllViews();
  });
});

// --- Presets ---
function setActivePreset(activeKey) {
  presetBtns.forEach((btn) => {
    btn.setAttribute("aria-pressed", btn.dataset.preset === activeKey ? "true" : "false");
  });
}

function applyPreset(key) {
  const data = PRESETS[key];
  if (!data) return;
  Object.entries(data).forEach(([k, v]) => {
    const input = formEl.elements.namedItem(k);
    if (input) {
      input.value = String(v);
      input.classList.remove("user-invalid-fallback");
      touched.delete(input);
      syncAriaValidity(input);
    }
  });
  setActivePreset(key);
  syncCatalogCascade(null);
  syncAllViews();
}

presetBtns.forEach((btn) => {
  btn.addEventListener("click", () => applyPreset(btn.dataset.preset));
});

// --- Validation ---
function syncAriaValidity(el, forceInvalid = false) {
  if (!el.matches?.("input") || el.type === "hidden" || el.type === "range") return;
  if (el.validity.valid) {
    el.classList.remove("user-invalid-fallback");
  } else if (forceInvalid || touched.has(el)) {
    el.classList.add("user-invalid-fallback");
  }
  const invalid = !el.validity.valid && (forceInvalid || touched.has(el) || el.matches(":user-invalid") || el.classList.contains("user-invalid-fallback"));
  el.setAttribute("aria-invalid", invalid ? "true" : "false");
  const errId = el.dataset.error;
  if (!errId) return;
  const ids = (el.getAttribute("aria-describedby") || "").split(/\s+/).filter((x) => x && x !== errId);
  if (invalid) ids.push(errId);
  if (ids.length) el.setAttribute("aria-describedby", ids.join(" "));
  else el.removeAttribute("aria-describedby");
}

formEl.addEventListener("blur", (e) => {
  if (!e.target.matches?.("input")) return;
  touched.add(e.target);
  syncAriaValidity(e.target);
}, true);

formEl.addEventListener("input", (e) => {
  if (e.target.type === "range") return;
  setActivePreset(null);
  syncAriaValidity(e.target);
  syncAllViews();
});

function resetPendingEstimate() {
  estimateRequest++;
  if (!resultLoadingEl.hidden || !resultErrorEl.hidden) {
    resultEmptyEl.hidden = !resultContentEl.hidden;
    resultErrorEl.hidden = true;
    resultLoadingEl.hidden = true;
    submitBtn.removeAttribute("aria-busy");
    submitBtn.textContent = "Preis berechnen";
    submitBtn.disabled = backendPickerEl.dataset.state !== "ready";
  }
}

function clearEstimate() {
  resetPendingEstimate();
  cancelAnimationFrame(tickRaf);
  estimatePayload = null;
  lastEstimate = null;
  resultContentEl.hidden = true;
  resultCompareEl.hidden = true;
  resultEmptyEl.hidden = false;
  priceEl.textContent = "";
  resultCompareEl.textContent = "";
  detailsListEl.replaceChildren();
}

formEl.addEventListener("reset", () => {
  clearEstimate();
  setTimeout(() => {
    formEl.querySelectorAll("input").forEach((el) => {
      touched.delete(el);
      el.setCustomValidity("");
      el.classList.remove("user-invalid-fallback");
      syncAriaValidity(el);
    });
    fuelEl.value = "";
    accidentEl.value = "";
    cleanTitleEl.value = "";
    setActivePreset(null);
    syncCatalogCascade("brand");
    syncAllViews();
  });
});

// --- Results & Telemetry ---
function showLoading() {
  resultEmptyEl.hidden = true;
  resultErrorEl.hidden = true;
  resultContentEl.hidden = true;
  resultLoadingEl.hidden = false;
}

function showError(msg) {
  resultEmptyEl.hidden = true;
  resultLoadingEl.hidden = true;
  resultContentEl.hidden = true;
  resultErrorEl.hidden = false;
  resultErrorEl.textContent = msg;
}

function animatePrice(target, currency) {
  cancelAnimationFrame(tickRaf);
  if (reducedMotion()) {
    priceEl.textContent = `${fmtInt.format(target)} ${currency}`;
    return;
  }
  const start = performance.now();
  const dur = 360;
  const step = (now) => {
    const t = Math.min(1, (now - start) / dur);
    const eased = 1 - Math.pow(1 - t, 3);
    priceEl.textContent = `${fmtInt.format(Math.round(target * eased))} ${currency}`;
    if (t < 1) tickRaf = requestAnimationFrame(step);
    else priceEl.textContent = `${fmtInt.format(target)} ${currency}`;
  };
  tickRaf = requestAnimationFrame(step);
}

function formatDetailValue(key, val, currency) {
  if (typeof val !== "number") return String(val);
  if (key === "lgbm_mae") return `${fmtInt.format(val)} ${currency}`;
  if (key === "lgbm_mse_diff") {
    const sign = val > 0 ? "+" : "";
    return `${sign}${fmtInt.format(val)} ${currency}`;
  }
  if (key === "mileage_ratio") return `${fmtDec.format(val)} x`;
  return fmtDec.format(val);
}

function showResult(data, payloadKey, backendKey) {
  resultEmptyEl.hidden = true;
  resultLoadingEl.hidden = true;
  resultErrorEl.hidden = true;
  resultContentEl.hidden = false;

  const currency = data.currency || "USD";
  const backendLabel = data.model_name || data.backend_id;

  animatePrice(data.predicted_price, currency);
  metaBackendEl.textContent = backendLabel;
  metaLatencyEl.textContent = `${fmtDec.format(data.latency_ms)} ms`;

  if (lastEstimate && lastEstimate.payloadKey === payloadKey && lastEstimate.backendKey !== backendKey) {
    const diff = data.predicted_price - lastEstimate.price;
    const pct = lastEstimate.price ? (diff / lastEstimate.price) * 100 : 0;
    const sign = diff > 0 ? "+" : "";
    resultCompareEl.hidden = false;
    resultCompareEl.dataset.dir = diff > 0 ? "up" : diff < 0 ? "down" : "flat";
    resultCompareEl.textContent = `Vergleich zu ${lastEstimate.backendLabel}: ${sign}${fmtInt.format(Math.round(diff))} ${currency} (${sign}${fmtDec.format(pct)} %)`;
  } else {
    resultCompareEl.hidden = true;
    resultCompareEl.removeAttribute("data-dir");
    resultCompareEl.textContent = "";
  }

  lastEstimate = {
    payloadKey,
    backendKey,
    backendLabel,
    price: data.predicted_price,
    currency,
  };

  const entries = Object.entries(data.details || {});
  if (entries.length > 0) {
    detailsListEl.hidden = false;
    detailsListEl.replaceChildren(
      ...entries.map(([k, v]) => {
        const row = document.createElement("div");
        const dt = document.createElement("dt");
        const dd = document.createElement("dd");
        dt.textContent = DETAIL_LABELS[k] || k;
        dd.textContent = formatDetailValue(k, v, currency);
        row.append(dt, dd);
        return row;
      })
    );
  } else {
    detailsListEl.hidden = true;
    detailsListEl.replaceChildren();
  }
}

formEl.addEventListener("submit", async (e) => {
  e.preventDefault();
  syncCatalogCascade(null);
  brandEl.setCustomValidity("");
  modelEl.setCustomValidity("");
  engineEl.setCustomValidity("");
  if (Object.keys(vehicleCatalog).length > 0) {
    const bVal = brandEl.value.trim();
    const mVal = modelEl.value.trim();
    const eVal = engineEl.value.trim();
    if (!bVal || !vehicleCatalog[bVal]) {
      brandEl.setCustomValidity("Bitte eine verfügbare Marke aus der Liste wählen.");
    } else if (!mVal || !vehicleCatalog[bVal][mVal]) {
      modelEl.setCustomValidity("Bitte ein verfügbares Modell der Marke wählen.");
    } else if (eVal && !vehicleCatalog[bVal][mVal].includes(eVal)) {
      engineEl.setCustomValidity("Bitte eine verfügbare Motorisierung für dieses Modell wählen.");
    }
  }
  if (!formEl.checkValidity()) {
    switchTab(!brandEl.validity.valid || !modelEl.validity.valid || !yearEl.validity.valid || !milageEl.validity.valid ? "tab-basics" : "tab-power");
    formEl.querySelectorAll("input").forEach((el) => {
      if (el.type === "hidden" || el.type === "range") return;
      touched.add(el);
      syncAriaValidity(el, !el.validity.valid);
    });
    formEl.querySelector(":invalid")?.focus();
    return;
  }

  if (!activeBackend || submitBtn.disabled) {
    return;
  }

  const payload = serializeVehicle();
  estimatePayload = payload;
  const request = ++estimateRequest;
  const backend = activeBackend;
  submitBtn.disabled = true;
  submitBtn.setAttribute("aria-busy", "true");
  submitBtn.textContent = "Berechne …";
  showLoading();

  try {
    const res = await fetch(`${backend.url}/predict`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.detail || `HTTP ${res.status}`);
    if (request === estimateRequest) showResult(body, payload, backend.id || backend.url);
  } catch (err) {
    if (request === estimateRequest) showError(`Fehler bei der Berechnung: ${err.message}`);
  } finally {
    if (request === estimateRequest) {
      submitBtn.disabled = backendPickerEl.dataset.state !== "ready";
      submitBtn.removeAttribute("aria-busy");
      submitBtn.textContent = "Preis berechnen";
    }
  }
});

// Init
window.pricingBackends = {
  getState: () => ({ backend: activeBackend, index: activeBackendIdx, backends }),
  select: selectBackend,
};
applyPreset("coupe");
loadBackends();
