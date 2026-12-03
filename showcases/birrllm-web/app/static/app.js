// BismiLLAH Ar-Rahman Ar-Roheem. birrllm-web client — thin UI layer; ALL app logic
// lives in BirrScript on the server. Astaghfirullaaha wa atoobu ilayh.
(function () {
  "use strict";
  var chat = document.getElementById("chat");
  var form = document.getElementById("composer");
  var input = document.getElementById("input");
  var sendBtn = document.getElementById("send");
  var statusChip = document.getElementById("statusChip");
  var statusText = document.getElementById("statusText");
  var session = null;
  try {
    session = localStorage.getItem("birrllm-session");
    if (!session) {
      session = "s-" + Math.random().toString(36).slice(2, 10);
      localStorage.setItem("birrllm-session", session);
    }
  } catch (e) { session = "s-anon"; }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function scrollBottom() { chat.scrollTop = chat.scrollHeight; }

  function addMessage(role, text) {
    var wrap = el("div", "msg " + role);
    var bubble = el("div", "bubble");
    bubble.textContent = text;
    wrap.appendChild(bubble);
    chat.appendChild(wrap);
    scrollBottom();
    return bubble;
  }

  function addTyping() {
    var wrap = el("div", "msg assistant");
    var bubble = el("div", "bubble");
    var typing = el("span", "typing");
    typing.appendChild(el("span"));
    typing.appendChild(el("span"));
    typing.appendChild(el("span"));
    bubble.appendChild(typing);
    wrap.appendChild(bubble);
    chat.appendChild(wrap);
    scrollBottom();
    return wrap;
  }

  function renderResult(bubble, data) {
    var think = data.thinking || [];
    if (think.length > 0) {
      var thinkBox = el("details", "thinking");
      thinkBox.appendChild(el("summary", "", "Thinking (" + think.length + " steps)"));
      var list = el("div", "think-steps");
      for (var t = 0; t < think.length; t++) {
        list.appendChild(el("div", "think-step", think[t]));
      }
      thinkBox.appendChild(list);
      bubble.appendChild(thinkBox);
    }
    bubble.appendChild(el("p", "answer-text", data.answer || "(empty answer)"));
    var cites = data.citations || [];
    if (cites.length > 0) {
      var box = el("div", "citations");
      for (var i = 0; i < cites.length; i++) {
        var label = cites[i].ref || cites[i].title || "source";
        if (cites[i].edition) label += " · " + cites[i].edition;
        box.appendChild(el("span", "c", "[" + (i + 1) + "] " + label));
      }
      bubble.appendChild(box);
    }
    var meta = el("div", "meta");
    var intentChip = el("span", "chip", data.intent || "chat");
    meta.appendChild(intentChip);
    var conf = Math.round((data.confidence || 0) * 100);
    meta.appendChild(document.createTextNode("confidence " + conf + "% · " + (data.latencyMs || 0) + " ms · fully offline"));
    bubble.appendChild(meta);
    scrollBottom();
  }

  function send(text) {
    if (!text) return;
    addMessage("user", text);
    var typingWrap = addTyping();
    sendBtn.disabled = true;
    fetch("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: text, session: session })
    }).then(function (res) {
      return res.json().catch(function () { return { ok: false, error: "bad response" }; });
    }).then(function (data) {
      var bubble = typingWrap.querySelector(".bubble");
      bubble.innerHTML = "";
      if (!data.ok) {
        bubble.appendChild(el("p", "", "Error: " + (data.error || "unknown")));
      } else {
        renderResult(bubble, data);
      }
    }).catch(function (err) {
      var bubble = typingWrap.querySelector(".bubble");
      bubble.innerHTML = "";
      bubble.appendChild(el("p", "", "Network error: " + err));
    }).finally(function () {
      sendBtn.disabled = false;
      input.focus();
    });
  }

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var text = input.value.trim();
    if (!text) return;
    input.value = "";
    send(text);
  });
  input.addEventListener("keydown", function (ev) {
    if (ev.key === "Enter" && !ev.shiftKey) {
      ev.preventDefault();
      form.dispatchEvent(new Event("submit"));
    }
  });

  var suggestionButtons = document.querySelectorAll(".suggestions button");
  for (var i = 0; i < suggestionButtons.length; i++) {
    (function (btn) {
      btn.addEventListener("click", function () { send(btn.getAttribute("data-q")); });
    })(suggestionButtons[i]);
  }

  fetch("/health").then(function (r) { return r.json(); }).then(function (d) {
    if (d.ok) {
      statusText.textContent = "online · fully offline engine";
    } else {
      statusChip.classList.add("down");
      statusText.textContent = "degraded";
    }
  }).catch(function () {
    statusChip.classList.add("down");
    statusText.textContent = "offline";
  });
  input.focus();
})();
