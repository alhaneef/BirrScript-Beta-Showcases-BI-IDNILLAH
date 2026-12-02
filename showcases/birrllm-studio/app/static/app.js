// BismiLLAH Ar-Rahman Ar-Roheem. birrllm-studio client — thin UI layer over the
// BirrScript server. Astaghfirullaaha wa atoobu ilayh.
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }
  function jf(url, opts) {
    return fetch(url, opts).then(function (r) {
      return r.json().catch(function () { return { ok: false, error: "bad response" }; });
    });
  }
  function post(url, body) {
    return jf(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  }

  // tabs
  var tabs = document.querySelectorAll(".tab");
  for (var i = 0; i < tabs.length; i++) {
    (function (t) {
      t.addEventListener("click", function () {
        tabs.forEach(function (x) { x.classList.remove("active"); x.setAttribute("aria-selected", "false"); });
        t.classList.add("active"); t.setAttribute("aria-selected", "true");
        document.querySelectorAll(".panel").forEach(function (p) { p.classList.remove("active"); });
        $("tab-" + t.getAttribute("data-tab")).classList.add("active");
      });
    })(tabs[i]);
  }

  // overview
  function loadStats() {
    jf("/api/stats").then(function (d) {
      if (!d.ok) return;
      $("engineName").textContent = d.engine + " v" + d.version;
      $("engineMeta").textContent = (d.totalDocs || 0) + " documents · uptime " + Math.round(d.uptimeSeconds || 0) + "s";
      var tb = $("sourceTable").querySelector("tbody");
      tb.innerHTML = "";
      (d.sources || []).forEach(function (s) {
        var tr = document.createElement("tr");
        var td1 = document.createElement("td"); td1.textContent = s.source;
        var td2 = document.createElement("td"); td2.textContent = s.docs;
        tr.appendChild(td1); tr.appendChild(td2); tb.appendChild(tr);
      });
      var m = d.memory || {};
      $("memoryStats").textContent = "sessions " + (m.sessions || 0) + " · turns " + (m.turns || 0) + " · facts " + (m.facts || 0);
      $("activeProfile").textContent = d.activeProfile ? (d.activeProfile.name + " · domains: " + (d.activeProfile.domains || ["all"]).join(", ")) : "default (full store, all domains)";
      $("statusText").textContent = "online · " + (d.totalDocs || 0) + " docs";
      $("titleWeight").value = (d.weights && d.weights.titleWeight) || 2;
      $("titleWeightVal").textContent = $("titleWeight").value;
      $("bodyWeight").value = (d.weights && d.weights.bodyWeight) || 1;
      $("bodyWeightVal").textContent = $("bodyWeight").value;
    }).catch(function () { $("statusChip").classList.add("down"); $("statusText").textContent = "offline"; });
  }

  // weights
  $("titleWeight").addEventListener("input", function () { $("titleWeightVal").textContent = this.value; });
  $("bodyWeight").addEventListener("input", function () { $("bodyWeightVal").textContent = this.value; });
  $("applyWeights").addEventListener("click", function () {
    post("/api/weights", { titleWeight: parseFloat($("titleWeight").value), bodyWeight: parseFloat($("bodyWeight").value) }).then(function (d) {
      $("weightsMsg").textContent = d.ok ? "applied ✓" : ("error: " + d.error);
    });
  });

  // bench
  $("benchForm").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var q = $("benchQuestion").value.trim();
    if (!q) return;
    $("benchHits").innerHTML = "<p class='muted'>running…</p>";
    $("benchAnswer").innerHTML = "";
    post("/api/bench", { question: q }).then(function (d) {
      if (!d.ok) { $("benchHits").innerHTML = "<p class='muted'>error: " + d.error + "</p>"; return; }
      var hitsBox = $("benchHits");
      hitsBox.innerHTML = "<h3>Retrieval (" + (d.hits || []).length + " hits)</h3>";
      (d.hits || []).forEach(function (h) {
        var div = document.createElement("div");
        div.className = "hit";
        var s = document.createElement("span"); s.className = "score"; s.textContent = h.score.toFixed ? h.score.toFixed(2) : h.score;
        var t = document.createElement("strong"); t.textContent = h.title;
        var dm = document.createElement("div"); dm.className = "domain"; dm.textContent = h.domain + (h.subtitle ? " · " + h.subtitle : "");
        var sn = document.createElement("div"); sn.className = "snippet"; sn.textContent = (h.snippet || "").replace(/[⟦⟧]/g, "");
        div.appendChild(s); div.appendChild(t); div.appendChild(dm); div.appendChild(sn);
        hitsBox.appendChild(div);
      });
      var ans = document.createElement("div");
      ans.className = "answer-box";
      ans.textContent = d.answer + (d.citations && d.citations.length ? "\n\nsources: " + d.citations.map(function (c) { return c.ref; }).join(", ") : "");
      $("benchAnswer").appendChild(ans);
      var meta = document.createElement("p");
      meta.className = "muted";
      meta.textContent = "intent " + d.intent + " · confidence " + Math.round((d.confidence || 0) * 100) + "% · " + d.latencyMs + " ms";
      $("benchAnswer").appendChild(meta);
    });
  });

  // profiles
  function loadProfiles() {
    jf("/api/profiles").then(function (d) {
      if (!d.ok) return;
      var list = $("profileList");
      list.innerHTML = "";
      (d.profiles || []).forEach(function (name) {
        var b = document.createElement("button");
        b.className = "profile-btn";
        b.textContent = "apply: " + name;
        b.addEventListener("click", function () {
          post("/api/profile/apply", { name: name }).then(function (r) {
            $("buildMsg").textContent = r.ok ? ("applied " + name) : ("error: " + r.error);
            loadStats();
          });
        });
        list.appendChild(b);
      });
      if ((d.profiles || []).length === 0) list.innerHTML = "<p class='muted'>no profiles yet — build one above</p>";
    });
  }
  $("profileForm").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var name = $("profileName").value.trim();
    var sel = $("profileDomains");
    var domains = [];
    for (var i = 0; i < sel.selectedOptions.length; i++) {
      if (sel.selectedOptions[i].value) domains.push(sel.selectedOptions[i].value);
    }
    post("/api/profiles", { name: name, domains: domains.length ? domains : null,
      titleWeight: parseFloat($("titleWeight").value), bodyWeight: parseFloat($("bodyWeight").value) }).then(function (d) {
      $("buildMsg").textContent = d.ok ? ("built and applied: " + name + (domains.length ? " (domains: " + domains.join(", ") + ")" : " (all domains)")) : ("error: " + d.error);
      loadProfiles(); loadStats();
    });
  });

  // sandbox chat
  $("chatForm").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var input = $("chatInput");
    var q = input.value.trim();
    if (!q) return;
    input.value = "";
    var log = $("chatLog");
    var you = document.createElement("div");
    you.innerHTML = "<div class='who'>you</div><div class='what'></div>";
    you.querySelector(".what").textContent = q;
    log.appendChild(you);
    post("/api/chat", { message: q, session: "sandbox" }).then(function (d) {
      var row = document.createElement("div");
      var cites = (d.citations || []).map(function (c) { return c.ref; }).join(", ");
      row.innerHTML = "<div class='who'>engine · " + (d.intent || "") + " · " + (d.latencyMs || 0) + " ms</div><div class='what'></div>" +
        (cites ? "<div class='cites'>sources: " + cites + "</div>" : "");
      row.querySelector(".what").textContent = d.ok ? d.answer : ("error: " + d.error);
      log.appendChild(row);
      log.scrollTop = log.scrollHeight;
    });
  });

  loadStats();
  loadProfiles();
})();
