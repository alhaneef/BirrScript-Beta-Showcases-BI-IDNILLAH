/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu la sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * BirrLLM Alpha1 Studio UI logic: overview, pack editing, fine-tuning, test bench,
 * LLM building and sandbox preview.
 */
(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const status = (el, text, ok) => {
    el.textContent = text;
    el.className = "small " + (ok ? "status-ok" : "status-err");
  };

  // ---- tabs
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
      document.querySelectorAll(".panel").forEach((p) => p.classList.remove("active"));
      tab.classList.add("active");
      $("panel-" + tab.dataset.tab).classList.add("active");
    });
  });

  async function api(path, options) {
    const res = await fetch(path, options);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || res.statusText);
    return data;
  }

  // ---- overview
  async function loadOverview() {
    const d = await api("/api/overview");
    $("badge").textContent = d.corpusEntries + " passages - " + d.packs.length + " packs";
    $("ov-entries").textContent = d.corpusEntries.toLocaleString();
    $("ov-packs").textContent = d.packs.length;
    $("ov-profiles").textContent = d.profiles.length;
    const tbody = $("ov-table").querySelector("tbody");
    tbody.textContent = "";
    for (const p of d.packs) {
      const tr = document.createElement("tr");
      const td1 = document.createElement("td"); td1.innerHTML = "<code>" + p.pack + "</code>";
      const td2 = document.createElement("td"); td2.textContent = p.entries;
      const td3 = document.createElement("td"); td3.className = "small"; td3.textContent = (p.description || "").slice(0, 110);
      tr.append(td1, td2, td3);
      tbody.appendChild(tr);
    }
    const pl = $("ov-profile-list");
    pl.textContent = "";
    if (d.profiles.length === 0) pl.innerHTML = '<p class="small">No profiles yet - build one in the "Build LLM" tab.</p>';
    for (const name of d.profiles) {
      const item = document.createElement("div");
      item.className = "profile-item";
      const span = document.createElement("span");
      span.innerHTML = "<code>" + name + "</code>";
      const btn = document.createElement("a");
      btn.className = "btn"; btn.textContent = "Export"; btn.href = "/api/profiles/" + name + "/export";
      item.append(span, btn);
      pl.appendChild(item);
    }
    // also refresh pack select + weights + build checkboxes
    const select = $("pack-select");
    const keep = select.value;
    select.textContent = "";
    for (const p of d.packs) {
      const opt = document.createElement("option");
      opt.value = p.pack; opt.textContent = p.pack + " (" + p.entries + ")";
      select.appendChild(opt);
    }
    if (keep) select.value = keep;
    renderWeights(d.packs.map((p) => p.pack), d.weights);
    renderBuildChecks(d.packs);
  }

  // ---- packs
  async function loadEntries() {
    const pack = $("pack-select").value;
    if (!pack) return;
    const d = await api("/api/packs/" + pack);
    const tbody = $("entries-table").querySelector("tbody");
    tbody.textContent = "";
    for (const e of d.entries) {
      const tr = document.createElement("tr");
      tr.dataset.id = e.id;
      const radio = document.createElement("td");
      const input = document.createElement("input");
      input.type = "radio"; input.name = "entry-pick"; input.value = e.id;
      input.style.minHeight = "14px"; input.style.width = "14px";
      radio.appendChild(input);
      const id = document.createElement("td"); id.innerHTML = "<code>" + e.id + "</code>";
      const topics = document.createElement("td"); topics.className = "small"; topics.textContent = e.topics.slice(0, 3).join(", ") + (e.topics.length > 3 ? "..." : "");
      const source = document.createElement("td"); source.className = "small"; source.textContent = e.source.slice(0, 60);
      tr.append(radio, id, topics, source);
      tbody.appendChild(tr);
    }
  }

  $("pack-select").addEventListener("change", loadEntries);

  $("pack-export").addEventListener("click", () => {
    const pack = $("pack-select").value;
    if (pack) window.location.href = "/api/packs/" + pack + "/export";
  });

  $("entry-add").addEventListener("click", async () => {
    const pack = $("pack-select").value;
    if (!pack) return;
    const body = {
      id: $("entry-id").value.trim(),
      topics: $("entry-topics").value.split(",").map((s) => s.trim()).filter(Boolean),
      text: $("entry-text").value.trim(),
      source: $("entry-source").value.trim(),
    };
    try {
      const d = await api("/api/packs/" + pack + "/entries", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      status($("pack-status"), "Added " + d.id + " - pack now " + d.total + " entries, engine reloaded.", true);
      $("entry-id").value = ""; $("entry-text").value = "";
      await loadOverview(); await loadEntries();
    } catch (e) { status($("pack-status"), e.message, false); }
  });

  $("entry-delete").addEventListener("click", async () => {
    const pack = $("pack-select").value;
    const picked = document.querySelector("input[name='entry-pick']:checked");
    if (!pack || !picked) { status($("pack-status"), "Select an entry row first.", false); return; }
    try {
      const d = await api("/api/packs/" + pack + "/entries/" + encodeURIComponent(picked.value), { method: "DELETE" });
      status($("pack-status"), "Removed " + d.removed + " - engine reloaded.", true);
      await loadOverview(); await loadEntries();
    } catch (e) { status($("pack-status"), e.message, false); }
  });

  $("import-btn").addEventListener("click", async () => {
    try {
      const packJson = JSON.parse($("import-json").value);
      const d = await api("/api/packs/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(packJson) });
      status($("import-status"), "Imported " + d.pack + " with " + d.entries + " entries.", true);
      $("import-json").value = "";
      await loadOverview();
    } catch (e) { status($("import-status"), e.message, false); }
  });

  // ---- weights
  function renderWeights(packNames, weights) {
    const list = $("weights-list");
    list.textContent = "";
    for (const pack of packNames) {
      const w = weights[pack] ?? 1;
      const row = document.createElement("div");
      row.className = "weight-row";
      const label = document.createElement("code"); label.textContent = pack;
      const slider = document.createElement("input");
      slider.type = "range"; slider.min = "0"; slider.max = "10"; slider.step = "0.1";
      slider.value = String(w); slider.dataset.pack = pack;
      const val = document.createElement("span"); val.className = "weight-val"; val.textContent = Number(w).toFixed(1);
      slider.addEventListener("input", () => { val.textContent = Number(slider.value).toFixed(1); });
      row.append(label, slider, val);
      list.appendChild(row);
    }
  }

  $("weights-save").addEventListener("click", async () => {
    const weights = {};
    for (const slider of $("weights-list").querySelectorAll("input[type='range']")) {
      weights[slider.dataset.pack] = Number(slider.value);
    }
    try {
      await api("/api/weights", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(weights) });
      status($("weights-status"), "Weights saved and applied to the engine.", true);
    } catch (e) { status($("weights-status"), e.message, false); }
  });

  $("weights-reset").addEventListener("click", async () => {
    try {
      await api("/api/weights", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      status($("weights-status"), "Weights reset to neutral (1.0).", true);
      await loadOverview();
    } catch (e) { status($("weights-status"), e.message, false); }
  });

  // ---- test bench
  $("bench-run").addEventListener("click", async () => {
    const q = $("bench-q").value.trim();
    if (!q) return;
    $("bench-out").textContent = "running...";
    try {
      const d = await api("/api/test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: q }) });
      const out = $("bench-out");
      out.textContent = "";
      const meta = document.createElement("p"); meta.className = "small";
      meta.textContent = "intent: " + d.intent + " | latency: " + d.latencyMs + "ms";
      const ans = document.createElement("div"); ans.className = "chatlog"; ans.style.height = "auto"; ans.style.maxHeight = "240px"; ans.textContent = d.answer;
      const cites = document.createElement("p"); cites.className = "cites";
      cites.textContent = "citations: " + (d.citations.map((c) => c.id).join(", ") || "none (honest fallback)");
      out.append(meta, ans, cites);
      const retrieved = document.createElement("div"); retrieved.className = "retrieved";
      for (const r of d.retrieved) {
        const row = document.createElement("div"); row.className = "ret-row";
        const score = document.createElement("span"); score.className = "score"; score.textContent = r.score.toFixed(2);
        const id = document.createElement("span"); id.innerHTML = "<code>" + r.id + "</code> <span class='small'>[" + r.pack + "]</span> matched: " + r.matchedTerms.join(" ");
        row.append(score, id);
        retrieved.appendChild(row);
      }
      out.appendChild(retrieved);
    } catch (e) { $("bench-out").textContent = e.message; }
  });

  // ---- build LLM
  function renderBuildChecks(packs) {
    const box = $("llm-packs");
    const existing = new Set([...box.querySelectorAll("input:checked")].map((i) => i.value));
    box.textContent = "";
    for (const p of packs) {
      const label = document.createElement("label");
      const input = document.createElement("input");
      input.type = "checkbox"; input.value = p.pack;
      if (existing.has(p.pack)) input.checked = true;
      label.append(input, document.createTextNode(p.pack));
      box.appendChild(label);
    }
  }

  function selectedPacks() {
    return [...$("llm-packs").querySelectorAll("input:checked")].map((i) => i.value);
  }

  $("llm-build").addEventListener("click", async () => {
    const packs = selectedPacks();
    if (packs.length === 0) { status($("llm-status"), "Select at least one pack.", false); return; }
    try {
      const d = await api("/api/profiles", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: $("llm-name").value.trim(),
          persona: $("llm-persona").value.trim(),
          description: $("llm-desc").value.trim(),
          packs,
        }),
      });
      status($("llm-status"), "Built '" + d.profile.name + "' with " + d.profile.corpusEntries + " entries. Export available in Overview.", true);
      await loadOverview();
    } catch (e) { status($("llm-status"), e.message, false); }
  });

  $("llm-sandbox").addEventListener("click", async () => {
    const packs = selectedPacks();
    if (packs.length === 0) { status($("llm-status"), "Select at least one pack.", false); return; }
    try {
      const d = await api("/api/sandbox/build", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packs, persona: $("llm-persona").value.trim() }),
      });
      $("sandbox-info").textContent = "Sandbox LLM live: " + d.corpusEntries + " entries from " + d.packs + " packs.";
      $("sandbox-chat").textContent = "";
      document.querySelector(".tab[data-tab='sandbox']").click();
    } catch (e) { status($("llm-status"), e.message, false); }
  });

  // ---- sandbox chat
  async function sandboxAsk() {
    const q = $("sandbox-q").value.trim();
    if (!q) return;
    $("sandbox-q").value = "";
    const log = $("sandbox-chat");
    const u = document.createElement("div"); u.className = "m u"; u.textContent = q; log.appendChild(u);
    try {
      const d = await api("/api/sandbox/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: q }) });
      const a = document.createElement("div"); a.className = "m a";
      a.textContent = d.text;
      if (d.citations.length) {
        const cites = document.createElement("div"); cites.className = "cites";
        cites.textContent = "^ " + d.citations.map((c) => c.id).join(", ");
        a.appendChild(cites);
      }
      log.appendChild(a);
    } catch (e) {
      const a = document.createElement("div"); a.className = "m a"; a.textContent = e.message; log.appendChild(a);
    }
    log.scrollTop = log.scrollHeight;
  }

  $("sandbox-send").addEventListener("click", sandboxAsk);
  $("sandbox-q").addEventListener("keydown", (e) => { if (e.key === "Enter") sandboxAsk(); });

  loadOverview().then(loadEntries).catch(() => {});
})();

// Astaghfirullaaha wa atoobu ilayh.
