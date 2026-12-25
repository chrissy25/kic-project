const modeBtns = [...document.querySelectorAll("[data-diagram-mode]")];
const backendTabsEl = document.getElementById("arch-backend-tabs");
const archSummaryEl = document.getElementById("arch-summary");
const archRootEl = document.getElementById("arch-dynamic-root");

let currentMode = "both";
let activeReqSeq = 0;
let currentBackendUrl = null;
let mermaidApi = null;
let mermaidLoadFailed = false;
let drawioReady = false;
let drawioLoadFailed = false;
let drawioLoading = false;

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined) continue;
    if (k === "className") node.className = v;
    else if (k === "textContent") node.textContent = v;
    else node.setAttribute(k, String(v));
  }
  for (const child of Array.isArray(children) ? children : [children]) {
    if (child !== null && child !== undefined) node.append(child);
  }
  return node;
}

function isVisible(node) {
  return Boolean(node && node.offsetParent !== null && !node.closest("[hidden]"));
}

function shortHost(url) {
  return String(url || "").replace(/^https?:\/\//, "").replace(/\/+$/, "");
}

function renderBackendTabs(backends = [], activeIndex = 0) {
  if (!backendTabsEl) return;
  backendTabsEl.replaceChildren(
    ...backends.map((b, idx) => {
      const btn = el("button", {
        type: "button",
        className: "chip-btn",
        "aria-pressed": idx === activeIndex ? "true" : "false",
        textContent: b.name,
      });
      btn.addEventListener("click", () => {
        window.pricingBackends?.select(idx);
      });
      return btn;
    })
  );
}

function buildTable(headers, rows) {
  const thead = el("thead", {}, [
    el("tr", {}, headers.map((h) => el("th", { scope: "col", textContent: h }))),
  ]);
  const tbody = el(
    "tbody",
    {},
    rows.map((cells) =>
      el(
        "tr",
        {},
        cells.map((c, idx) => {
          const td = el("td");
          if (c && typeof c === "object") {
            if (c.code) td.append(el("code", { textContent: c.code }));
            else td.textContent = String(c.text ?? "");
            if (c.measured) td.className = "measured";
          } else {
            td.textContent = String(c ?? "");
          }
          if (idx === 0 && (!c || !c.code)) td.style.fontWeight = "500";
          return td;
        })
      )
    )
  );
  return el("div", { className: "arch-table-wrap" }, [
    el("table", { className: "arch-table" }, [thead, tbody]),
  ]);
}

function buildDiagramCardMermaid(item, backendUrl) {
  const mmdUrl = `${backendUrl}/diagrams/${encodeURIComponent(item.mermaid_file)}`;
  const codeEl = el("code", { textContent: "Lade Quelltext …" });
  const preEl = el(
    "pre",
    {
      role: "region",
      "aria-label": `Mermaid Quelltext ${item.title}`,
      tabindex: "0",
    },
    [codeEl]
  );

  const stage = el("div", {
    className: "mermaid-stage",
    "data-mermaid-url": mmdUrl,
    "data-mermaid-id": `mmd-${item.id}-${activeReqSeq}`,
    textContent: `Lade Mermaid-Diagramm von ${shortHost(mmdUrl)} …`,
  });
  stage._sourceCodeEl = codeEl;

  return el("figure", { className: "diagram-card", "data-diagram-kind": "mermaid" }, [
    el("div", { className: "diagram-card-head" }, [
      el("span", { className: "diagram-badge diagram-badge--mermaid", textContent: "Mermaid" }),
      el("span", { className: "diagram-title", textContent: item.title }),
      el("span", {
        className: "diagram-origin",
        textContent: `Quelle: ${shortHost(backendUrl)}/diagrams/${item.mermaid_file}`,
      }),
    ]),
    stage,
    el("figcaption", { textContent: item.caption_mermaid || "" }),
    el("details", { className: "source-disclosure" }, [
      el("summary", { textContent: "Mermaid-Quelltext anzeigen" }),
      preEl,
    ]),
  ]);
}

function buildDiagramCardDrawio(item, backendUrl) {
  const drawioUrl = `${backendUrl}/diagrams/${encodeURIComponent(item.drawio_file)}`;
  const downloadUrl = `${drawioUrl}?download=1`;

  const stage = el("div", {
    className: "drawio-stage",
    "data-drawio-url": drawioUrl,
    textContent: `Lade Draw.io-Diagramm von ${shortHost(drawioUrl)} …`,
  });

  return el("figure", { className: "diagram-card", "data-diagram-kind": "drawio" }, [
    el("div", { className: "diagram-card-head" }, [
      el("span", { className: "diagram-badge diagram-badge--drawio", textContent: "Draw.io" }),
      el("span", { className: "diagram-title", textContent: item.title }),
      el("span", {
        className: "diagram-origin",
        textContent: `Quelle: ${shortHost(backendUrl)}/diagrams/${item.drawio_file}`,
      }),
      el(
        "a",
        {
          className: "diagram-dl",
          href: downloadUrl,
          download: item.drawio_file,
        },
        [el("code", { textContent: ".drawio" }), document.createTextNode(" laden")]
      ),
    ]),
    stage,
    el("figcaption", { textContent: item.caption_drawio || "" }),
  ]);
}

function renderManifest(manifest, backend) {
  const backendUrl = backend.url.replace(/\/+$/, "");
  if (archSummaryEl) {
    archSummaryEl.textContent = `${manifest.backend_name || backend.name}: ${manifest.summary || ""}`;
  }

  const fragments = [];

  // 1. KPI Grid
  if (Array.isArray(manifest.kpis) && manifest.kpis.length > 0) {
    const kpiGrid = el(
      "div",
      { className: "arch-kpi-grid", "aria-label": "Trainings- und Ensemble-Kennzahlen" },
      manifest.kpis.map((kpi) =>
        el("article", { className: "arch-kpi" }, [
          el("h3", { className: "arch-kpi-label", textContent: kpi.label }),
          el("p", { className: "arch-kpi-value measured", textContent: kpi.value }),
          el("p", { className: "arch-kpi-note", textContent: kpi.note }),
        ])
      )
    );
    fragments.push(kpiGrid);
  }

  // 2. Diagram sections (pipeline, then ensemble + weights)
  const diagrams = Array.isArray(manifest.diagrams) ? manifest.diagrams : [];
  diagrams.forEach((item) => {
    const children = [
      el("div", { className: "arch-block-head" }, [
        el("h3", { textContent: item.section_title || item.title }),
        el("p", { className: "arch-block-copy", textContent: item.description || "" }),
      ]),
    ];

    if (item.id === "ensemble" && Array.isArray(manifest.l3_weights) && manifest.l3_weights.length > 0) {
      children.push(
        buildTable(
          ["Aktives L3-Modell", "Level & Baumtyp", "Folds × Bäume", "OOF-RMSE", "L3-Gewicht"],
          manifest.l3_weights.map((r) => [
            { code: r.model },
            r.type,
            { text: r.folds_trees, measured: true },
            { text: r.oof_rmse, measured: true },
            { text: r.weight, measured: true },
          ])
        )
      );
      if (manifest.l2_feeders_note) {
        children.push(
          el("details", { className: "source-disclosure" }, [
            el("summary", { textContent: "Reine L2-OOF-Zulieferer & Deployment-Pruning anzeigen" }),
            el("div", { className: "disclosure-body" }, [
              el("p", { textContent: manifest.l2_feeders_note }),
            ]),
          ])
        );
      }
    }

    children.push(
      el("div", { className: "diagram-pair" }, [
        buildDiagramCardMermaid(item, backendUrl),
        buildDiagramCardDrawio(item, backendUrl),
      ])
    );

    fragments.push(el("article", { className: "arch-block" }, children));
  });

  // 3. Tree Families & Holdout Metrics
  if (Array.isArray(manifest.tree_families) && manifest.tree_families.length > 0) {
    const familyChildren = [
      el("div", { className: "arch-block-head" }, [
        el("h3", { textContent: "3. Eingesetzte Entscheidungsbaum-Typen & 80/20-Holdout-Güte" }),
        el("p", {
          className: "arch-block-copy",
          textContent:
            "AutoGluon nutzt presets=\"best_quality\" mit included_model_types=[\"GBM\", \"CAT\"]: 8-Fold-Bagging auf Level 1, Level-2-Stacker mit use_orig_features=True und ein Greedy-Caruana-Ensemble auf Level 3.",
        }),
      ]),
      buildTable(
        ["Baum-Familie / Mechanik", "Varianten im Ensemble", "Split- & Wachstumsstrategie", "Rolle im Datensatz"],
        manifest.tree_families.map((tf) => [tf.family, tf.variants, tf.strategy, tf.role])
      ),
    ];

    if (manifest.holdout_metrics) {
      const hm = manifest.holdout_metrics;
      familyChildren.push(
        buildTable(
          [hm.split_note || "80/20-Holdout-Vergleich", "RMSE", "MAE", "Median AE", "MAPE", "R²", "Treffer ±10 % / ±20 %"],
          [
            [
              manifest.backend_name || backend.name,
              { text: hm.rmse, measured: true },
              { text: hm.mae, measured: true },
              { text: hm.median_ae, measured: true },
              { text: hm.mape, measured: true },
              { text: hm.r2, measured: true },
              { text: hm.within_10_20, measured: true },
            ],
          ]
        )
      );
    }

    fragments.push(el("article", { className: "arch-block" }, familyChildren));
  }

  archRootEl.replaceChildren(...fragments);
  applyDiagramMode(currentMode);
}

async function ensureMermaid() {
  if (mermaidApi || mermaidLoadFailed) return mermaidApi;
  try {
    const mod = await import("https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs");
    const api = mod.default;
    api.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: "dark",
      flowchart: {
        useMaxWidth: true,
        htmlLabels: true,
        curve: "basis",
      },
      fontFamily: '"Host Grotesk", ui-sans-serif, system-ui, sans-serif',
      themeVariables: {
        darkMode: true,
        background: "#14171d",
        primaryColor: "#1e222b",
        primaryTextColor: "#eef0f4",
        primaryBorderColor: "#5fa8ec",
        lineColor: "#8b95a7",
        secondaryColor: "#182b22",
        tertiaryColor: "#2b2418",
      },
    });
    mermaidApi = api;
    return api;
  } catch (err) {
    mermaidLoadFailed = true;
    console.warn("Mermaid load failed:", err);
    return null;
  }
}

async function renderVisibleMermaid() {
  const stages = [...archRootEl.querySelectorAll(".mermaid-stage[data-mermaid-url]")].filter(
    (node) => node.dataset.rendered !== "true" && node.dataset.rendering !== "true" && isVisible(node)
  );
  if (stages.length === 0) return;

  const api = await ensureMermaid();
  for (const stage of stages) {
    stage.dataset.rendering = "true";
    try {
      const res = await fetch(stage.dataset.mermaidUrl, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const def = await res.text();
      if (stage._sourceCodeEl) stage._sourceCodeEl.textContent = def;

      if (!api) {
        stage.textContent = "Mermaid-Renderer konnte nicht geladen werden. Quelltext ist unten einsehbar.";
        stage.classList.add("is-fallback");
        continue;
      }

      const { svg } = await api.render(`${stage.dataset.mermaidId}-${Date.now()}`, def);
      stage.innerHTML = svg;
      stage.dataset.rendered = "true";
    } catch (err) {
      stage.textContent = `Mermaid-Fehler: ${err.message}`;
      stage.classList.add("is-fallback");
    } finally {
      delete stage.dataset.rendering;
    }
  }
}

function loadDrawioScript() {
  if (drawioReady || drawioLoading || drawioLoadFailed) return;
  drawioLoading = true;
  window.onDrawioViewerLoad = () => {
    drawioReady = true;
    drawioLoading = false;
    renderVisibleDrawio();
  };
  const script = document.createElement("script");
  script.src = "https://viewer.diagrams.net/js/viewer-static.min.js";
  script.async = true;
  script.onerror = () => {
    drawioLoadFailed = true;
    drawioLoading = false;
    renderVisibleDrawio();
  };
  document.head.append(script);
}

async function renderVisibleDrawio() {
  const stages = [...archRootEl.querySelectorAll(".drawio-stage[data-drawio-url]")].filter(
    (node) => node.dataset.rendered !== "true" && node.dataset.rendering !== "true" && isVisible(node)
  );
  if (stages.length === 0) return;

  if (drawioLoadFailed) {
    stages.forEach((stage) => {
      stage.textContent = "Draw.io Viewer nicht erreichbar. ";
      stage.append(
        el("a", {
          href: `${stage.dataset.drawioUrl}?download=1`,
          download: "",
          textContent: ".drawio-Datei herunterladen",
        })
      );
      stage.classList.add("is-fallback");
    });
    return;
  }

  if (!drawioReady || !window.GraphViewer) {
    loadDrawioScript();
    return;
  }

  for (const stage of stages) {
    stage.dataset.rendering = "true";
    try {
      const res = await fetch(stage.dataset.drawioUrl, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const xml = await res.text();
      stage.textContent = "";
      stage.dataset.mxgraph = JSON.stringify({
        highlight: "#e5a93c",
        nav: true,
        resize: true,
        toolbar: "zoom lightbox",
        "dark-mode": "light",
        xml,
      });
      window.GraphViewer.createViewerForElement(stage);
      stage.dataset.rendered = "true";
    } catch (err) {
      stage.textContent = `Draw.io konnte nicht geladen werden (${err.message}).`;
      stage.classList.add("is-fallback");
    } finally {
      delete stage.dataset.rendering;
    }
  }
}

function applyDiagramMode(mode) {
  currentMode = mode;
  modeBtns.forEach((btn) => {
    btn.setAttribute("aria-pressed", btn.dataset.diagramMode === mode ? "true" : "false");
  });

  archRootEl.querySelectorAll("[data-diagram-kind]").forEach((card) => {
    const kind = card.dataset.diagramKind;
    card.hidden = mode !== "both" && kind !== mode;
  });

  archRootEl.querySelectorAll(".diagram-pair").forEach((pair) => {
    pair.dataset.mode = mode;
  });

  renderVisibleMermaid();
  renderVisibleDrawio();
  window.dispatchEvent(new Event("resize"));
}

async function loadBackendDiagrams(state) {
  if (!state || !state.backend) return;
  const { backend, index, backends } = state;
  renderBackendTabs(backends || [], index || 0);

  const reqSeq = ++activeReqSeq;
  currentBackendUrl = backend.url;
  archRootEl.replaceChildren(
    el("div", {
      className: "result-empty",
      textContent: `Lade Architektur & Diagramme von ${backend.name} (${shortHost(backend.url)}) …`,
    })
  );

  try {
    const res = await fetch(`${backend.url}/diagrams`, { cache: "no-store" });
    if (reqSeq !== activeReqSeq) return;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const manifest = await res.json();
    if (reqSeq !== activeReqSeq) return;
    renderManifest(manifest, backend);
  } catch (err) {
    if (reqSeq !== activeReqSeq) return;
    archRootEl.replaceChildren(
      el("div", {
        className: "result-error",
        textContent: backend.optional
        ? "Für diese Diagramme das optionale Profil tabpfn starten und das Modell erneut auswählen."
        : `Diagramme von ${backend.name} (${shortHost(backend.url)}) konnten nicht geladen werden: ${err.message}`,
      })
    );
  }
}

modeBtns.forEach((btn) => {
  btn.addEventListener("click", () => applyDiagramMode(btn.dataset.diagramMode));
});

window.addEventListener("backendchange", (e) => {
  loadBackendDiagrams(e.detail);
});

const initial = window.pricingBackends?.getState();
if (initial?.backend && initial.backend.url !== currentBackendUrl) {
  loadBackendDiagrams(initial);
}
