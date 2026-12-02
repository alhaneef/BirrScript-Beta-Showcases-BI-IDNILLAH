/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu la sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * BirrLLM Alpha1 web UI: streaming chat with citations, tools and memory controls.
 */
(() => {
  "use strict";

  const chat = document.getElementById("chat");
  const form = document.getElementById("composer");
  const input = document.getElementById("input");
  const charCount = document.getElementById("char-count");
  const sendBtn = document.getElementById("btn-send");
  const resetBtn = document.getElementById("btn-reset");
  const packList = document.getElementById("pack-list");
  const quick = document.getElementById("quick-prompts");

  const MAX_CHARS = 2000;
  let busy = false;

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function autoScroll() {
    chat.scrollTop = chat.scrollHeight;
  }

  function addUser(text) {
    const wrap = el("div", "msg msg-user");
    wrap.appendChild(el("div", "bubble", text));
    chat.appendChild(wrap);
    autoScroll();
  }

  function assistantShell() {
    const wrap = el("div", "msg msg-assistant");
    const bubble = el("div", "bubble");
    const typing = el("span", "typing");
    for (let i = 0; i < 3; i++) typing.appendChild(document.createElement("i"));
    bubble.appendChild(typing);
    wrap.appendChild(bubble);
    chat.appendChild(wrap);
    autoScroll();
    return { wrap, bubble };
  }

  function renderFinal(bubble, data) {
    bubble.textContent = "";
    for (const paragraph of data.text.split(/\n\n+/)) {
      const p = el("p", null, paragraph);
      // Arabic verse blocks arrive as "> arabic" lines inside the text
      if (paragraph.startsWith("> ")) {
        p.className = "arabic";
        p.textContent = paragraph.slice(2);
      }
      bubble.appendChild(p);
    }
    const chips = el("div", "citations");
    for (const cite of data.citations ?? []) {
      chips.appendChild(el("span", "cite-chip", cite.id + " - " + cite.source));
    }
    for (const tool of data.toolsUsed ?? []) {
      chips.appendChild(el("span", "tool-chip", (tool.ok ? "" : "!") + tool.tool + ": " + tool.output));
    }
    if (chips.childElementCount > 0) bubble.appendChild(chips);
    autoScroll();
  }

  async function send(message) {
    if (busy || !message) return;
    busy = true;
    sendBtn.disabled = true;
    addUser(message);
    const { bubble } = assistantShell();

    try {
      const res = await fetch("/api/chat/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
      });
      if (!res.ok || !res.body) {
        const err = await res.json().catch(() => ({ error: "Request failed." }));
        bubble.textContent = err.error ?? "Request failed.";
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let streamed = "";
      let finalData = null;

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";
        for (const block of events) {
          let event = "message";
          let payload = "";
          for (const line of block.split("\n")) {
            if (line.startsWith("event: ")) event = line.slice(7).trim();
            else if (line.startsWith("data: ")) payload += line.slice(6);
          }
          if (!payload) continue;
          try {
            const data = JSON.parse(payload);
            if (event === "delta") {
              streamed += data.chunk ?? "";
              bubble.textContent = streamed;
              autoScroll();
            } else if (event === "final") {
              finalData = data;
            }
          } catch {
            // ignore malformed keep-alive fragments
          }
        }
      }

      if (finalData) renderFinal(bubble, finalData);
      else bubble.textContent = streamed || "No answer produced.";
      refreshStats();
    } catch (err) {
      bubble.textContent = "Network error: the engine could not be reached. Is the server running?";
    } finally {
      busy = false;
      sendBtn.disabled = false;
      input.focus();
    }
  }

  async function refreshStats() {
    try {
      const res = await fetch("/api/stats");
      const data = await res.json();
      document.getElementById("badge-stats").textContent =
        data.corpusEntries + " grounded entries - " + data.packs + " packs - offline";
      document.getElementById("kv-corpus").textContent = data.corpusEntries.toLocaleString() + " entries";
      document.getElementById("kv-packs").textContent = data.packs + " packs";
      document.getElementById("kv-facts").textContent = data.memory.facts;
      document.getElementById("engine-sub").textContent =
        "Tiny offline knowledge-grounded engine - " + data.corpusEntries.toLocaleString() + " passages";
      packList.textContent = "";
      for (const pack of data.packNames ?? []) {
        packList.appendChild(el("span", "pack-tag", pack));
      }
    } catch {
      document.getElementById("badge-stats").textContent = "engine offline";
    }
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const message = input.value.trim();
    if (!message) return;
    input.value = "";
    charCount.textContent = "0 / " + MAX_CHARS;
    autoGrow();
    send(message);
  });

  input.addEventListener("input", () => {
    charCount.textContent = input.value.length + " / " + MAX_CHARS;
    autoGrow();
  });

  function autoGrow() {
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 160) + "px";
  }

  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      form.requestSubmit();
    }
  });

  quick.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-q]");
    if (btn) send(btn.dataset.q);
  });

  resetBtn.addEventListener("click", async () => {
    try {
      await fetch("/api/reset");
      await refreshStats();
      resetBtn.textContent = "Memory cleared";
      setTimeout(() => (resetBtn.textContent = "Clear memory"), 1500);
    } catch {
      // non-fatal
    }
  });

  autoGrow();
  refreshStats();
  input.focus();
})();

// Astaghfirullaaha wa atoobu ilayh.
