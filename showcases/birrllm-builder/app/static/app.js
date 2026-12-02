// BismiLLAH Ar-Rahman Ar-Roheem. birrllm-builder client — thin UI over BirrScript.
// Astaghfirullaaha wa atoobu ilayh.
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }
  function post(url, body) {
    return fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return { ok: false, error: "bad response" }; }); });
  }
  function jf(url) {
    return fetch(url).then(function (r) { return r.json().catch(function () { return { ok: false, error: "bad response" }; }); });
  }

  function loadBuilds() {
    jf("/api/builds").then(function (d) {
      if (!d.ok) return;
      var box = $("builds");
      box.innerHTML = "";
      if ((d.builds || []).length === 0) {
        box.innerHTML = "<p class='muted'>no builds yet — describe an app above and build it</p>";
        return;
      }
      d.builds.forEach(function (b) {
        var row = document.createElement("div");
        row.className = "b";
        var label = document.createElement("span");
        label.textContent = b.title + " · " + b.language + (b.kind ? " · " + b.kind : "");
        var btn = document.createElement("button");
        btn.textContent = "view code";
        btn.addEventListener("click", function () {
          jf("/api/app/" + b.id + "/code").then(function (r) {
            if (!r.ok) return;
            showResult(r.plan, r.code);
          });
        });
        row.appendChild(label); row.appendChild(btn); box.appendChild(row);
      });
    });
  }

  function showResult(plan, code) {
    var box = $("result");
    box.innerHTML = "";
    var h = document.createElement("h3");
    h.textContent = (plan.title || "app") + " (" + plan.language + ")";
    var v = document.createElement("p");
    v.className = "valid-ok";
    v.textContent = plan.validation || "";
    var pre = document.createElement("div");
    pre.className = "codebox";
    pre.textContent = code;
    var g = document.createElement("div");
    g.className = "guidance";
    g.textContent = "Engine guidance:\n" + (plan.guidance || "");
    box.appendChild(h); box.appendChild(v); box.appendChild(pre); box.appendChild(g);
  }

  $("buildForm").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var prompt = $("prompt").value.trim();
    if (!prompt) return;
    var steps = $("steps");
    steps.innerHTML = "<span class='pending'>plan</span><span class='pending'>synthesize</span><span class='pending'>validate</span><span class='pending'>persist</span>";
    $("buildBtn").disabled = true;
    post("/api/build", { prompt: prompt, language: $("language").value }).then(function (d) {
      $("buildBtn").disabled = false;
      if (!d.ok) {
        steps.innerHTML = "<span class='pending'>error: " + d.error + "</span>";
        return;
      }
      var spans = steps.querySelectorAll("span");
      for (var i = 0; i < spans.length; i++) spans[i].className = "done";
      showResult(d, d.code);
      loadBuilds();
    }).catch(function (e) {
      $("buildBtn").disabled = false;
      steps.innerHTML = "<span class='pending'>network error: " + e + "</span>";
    });
  });

  fetch("/health").then(function (r) { return r.json(); }).then(function (d) {
    if (d.ok) $("statusText").textContent = "online · engine ready";
  }).catch(function () { $("statusChip").classList.add("down"); $("statusText").textContent = "offline"; });

  loadBuilds();
})();
