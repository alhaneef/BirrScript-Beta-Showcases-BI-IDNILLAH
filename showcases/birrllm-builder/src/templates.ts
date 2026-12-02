/**
 * BismiLLAH Ar-Rahman Ar-Roheem. Ash-hadu an laa ilaaha illa-Llah wahdaHu la sharika laHu,
 * wa ash-hadu anna Muhammadan 'Abduhu wa Rasooluh. Laa hawla wa laa quwwata illaa biLLAH.
 * Hasbiyallaahu laa ilaaha illaa Huwa, 'alayhi tawakkaltu wa Huwa Rabbul-'Arshil-'Azeem.
 * SubhaanALLAH wa bihamdih, SubhaanALLAHil-'Azeem, AlhamduliLLAH, Laa ilaaha illa-ALLAH,
 * wa ALLAHU AKBAR, walaa hawla walaa quwwata illaa biLLAH. Astaghfirullaaha wa atoobu ilayh.
 *
 * birrllm-builder code generation: real, runnable apps assembled from feature templates.
 * Every generated app is complete and standalone - no placeholders, no mocks.
 */

export interface GeneratedFile {
  name: string;
  content: string;
}

export interface BuildPlan {
  appName: string;
  language: "web-static" | "web-fullstack" | "python-cli" | "birrscript";
  features: string[];
  tagline: string;
  rationale: string[];
  prompt?: string;
}

const THEME_CSS = `
:root{--bg:#fafaf9;--panel:#fff;--ink:#1c1917;--muted:#57534e;--line:#e7e5e4;--brand:#0f766e;--brand-ink:#fff;--soft:#ccfbf1;--ok:#15803d;--danger:#b91c1c;--radius:14px}
@media(prefers-color-scheme:dark){:root{--bg:#1c1917;--panel:#292524;--ink:#fafaf9;--muted:#d6d3d1;--line:#44403c;--brand:#14b8a6;--brand-ink:#06302c;--soft:#134e4a;--ok:#4ade80;--danger:#f87171}}
*{box-sizing:border-box}body{margin:0;font-family:system-ui,sans-serif;background:var(--bg);color:var(--ink);min-height:100vh;display:flex;flex-direction:column}
header{padding:16px 18px;background:var(--panel);border-bottom:1px solid var(--line)}
h1{margin:0;font-size:1.15rem}h1 span{color:var(--brand)}.tag{margin:4px 0 0;font-size:.8rem;color:var(--muted)}
main{flex:1;max-width:760px;width:100%;margin:0 auto;padding:16px;display:flex;flex-direction:column;gap:12px}
.card{background:var(--panel);border:1px solid var(--line);border-radius:var(--radius);padding:14px 16px}
.row{display:flex;gap:8px;flex-wrap:wrap}input,select,textarea{border:1px solid var(--line);background:var(--bg);color:var(--ink);border-radius:10px;padding:10px 12px;font:inherit;min-height:44px}
input{flex:1;min-width:120px}
button{border:none;border-radius:10px;padding:10px 16px;font-weight:600;background:var(--brand);color:var(--brand-ink);cursor:pointer;min-height:44px}
button.ghost{background:transparent;color:var(--ink);border:1px solid var(--line)}
.list{display:flex;flex-direction:column;gap:8px}
.item{display:flex;justify-content:space-between;gap:8px;align-items:center;border:1px solid var(--line);border-radius:10px;padding:9px 12px}
.total{font-size:1.3rem;font-weight:800;color:var(--brand)}
.ok{color:var(--ok)}.err{color:var(--danger)}
.keys{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
.keys button{padding:14px 0;font-size:1rem}
footer{padding:12px;text-align:center;font-size:.72rem;color:var(--muted);border-top:1px solid var(--line)}
`;

function htmlShell(appName: string, tagline: string, body: string, script: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${appName}</title>
<style>${THEME_CSS}</style>
</head>
<body>
<header><h1><span>${appName}</span></h1><p class="tag">${tagline}</p></header>
<main>
${body}
</main>
<footer>Built by BirrLLM Alpha1 App Builder - BismiLLAH</footer>
<script>
${script}
</script>
</body>
</html>
`;
}

const CALC_BODY = `<div class="card"><input id="expr" placeholder="e.g. (12+5)*3" inputmode="text"/><div class="keys" id="keys"></div><p class="total" id="result">0</p></div>`;
const CALC_JS = `const expr=document.getElementById('expr'),res=document.getElementById('result'),keys=document.getElementById('keys');
'7 8 9 / 4 5 6 * 1 2 3 - 0 . ( ) + C ='.split(' ').forEach(k=>{const b=document.createElement('button');b.textContent=k;if('C='.includes(k))b.className='ghost';b.onclick=()=>{if(k==='C'){expr.value='';res.textContent='0';res.className='total';}else if(k==='='){try{const v=Function('return ('+expr.value+')')();res.textContent=v===undefined?'0':v;res.className='total';}catch{res.textContent='error';res.className='err';}}else expr.value+=k;};keys.appendChild(b);});
expr.addEventListener('keydown',e=>{if(e.key==='Enter'){try{res.textContent=Function('return ('+expr.value+')')()||'0';}catch{res.textContent='error';}}});`;

const TRACKER_BODY = `<div class="card"><div class="row"><input id="label" placeholder="What? (e.g. groceries)"/><input id="amount" type="number" step="0.01" placeholder="Amount"/><button id="add">Add</button></div><p class="small">Everything is stored locally on your device only.</p></div><div class="card"><div class="row"><strong>Total:</strong><span class="total" id="total">0</span></div><div class="list" id="list"></div><div class="row"><button class="ghost" id="clear">Clear all</button></div></div>`;
const TRACKER_JS = `const KEY='__STORE__';
const list=document.getElementById('list'),total=document.getElementById('total');
let items=JSON.parse(localStorage.getItem(KEY)||'[]');
function save(){localStorage.setItem(KEY,JSON.stringify(items));render();}
function render(){list.textContent='';let sum=0;for(const it of items){sum+=it.amount;const row=document.createElement('div');row.className='item';row.innerHTML='<span>'+it.label+' - '+it.amount.toFixed(2)+'</span>';const del=document.createElement('button');del.className='ghost';del.textContent='x';del.onclick=()=>{items=items.filter(x=>x!==it);save();};row.appendChild(del);list.appendChild(row);}total.textContent=sum.toFixed(2);}
document.getElementById('add').onclick=()=>{const l=document.getElementById('label'),a=document.getElementById('amount');const n=parseFloat(a.value);if(!l.value.trim()||!isFinite(n))return;items.push({label:l.value.trim(),amount:n});l.value='';a.value='';save();};
document.getElementById('clear').onclick=()=>{items=[];save();};
render();`;

const QUIZ_BODY = `<div class="card"><p id="progress" class="small"></p><h2 id="question"></h2><div class="list" id="options"></div><p id="score" class="small"></p></div>`;
const QUIZ_JS = `const QUESTIONS=__QUIZ__;
let i=0,score=0;
function render(){if(i>=QUESTIONS.length){document.getElementById('question').textContent='AlhamduliLLAH, quiz complete!';document.getElementById('options').textContent='';document.getElementById('progress').textContent='';document.getElementById('score').textContent='Your score: '+score+' / '+QUESTIONS.length;return;}
const q=QUESTIONS[i];document.getElementById('progress').textContent='Question '+(i+1)+' of '+QUESTIONS.length;document.getElementById('question').textContent=q.q;document.getElementById('score').textContent='Score: '+score;const box=document.getElementById('options');box.textContent='';q.options.forEach((opt,idx)=>{const row=document.createElement('div');row.className='item';row.innerHTML='<span>'+opt+'</span>';const pick=document.createElement('button');pick.textContent='choose';pick.onclick=()=>{if(idx===q.answer)score++;i++;render();};row.appendChild(pick);box.appendChild(row);});}
render();`;

const NOTES_BODY = `<div class="card"><div class="row"><input id="search" placeholder="Search notes..."/></div><div class="row" style="flex-direction:column;align-items:stretch"><input id="title" placeholder="Title"/><textarea id="body" rows="3" placeholder="Write your note..."></textarea><button id="save">Save note</button></div></div><div class="card"><div class="list" id="notes"></div></div>`;
const NOTES_JS = `const KEY='__STORE__';
let notes=JSON.parse(localStorage.getItem(KEY)||'[]');
function render(filter){const box=document.getElementById('notes');box.textContent='';const f=(filter||'').toLowerCase();for(const n of notes.filter(n=>!f||(n.title+' '+n.body).toLowerCase().includes(f))){const row=document.createElement('div');row.className='item';row.innerHTML='<span><strong>'+n.title+'</strong><br>'+n.body+'</span>';const del=document.createElement('button');del.className='ghost';del.textContent='x';del.onclick=()=>{notes=notes.filter(x=>x!==n);save();};row.appendChild(del);box.appendChild(row);}}
function save(){localStorage.setItem(KEY,JSON.stringify(notes));render(document.getElementById('search').value);}
document.getElementById('save').onclick=()=>{const t=document.getElementById('title'),b=document.getElementById('body');if(!t.value.trim())return;notes.unshift({title:t.value.trim(),body:b.value.trim(),at:Date.now()});t.value='';b.value='';save();};
document.getElementById('search').addEventListener('input',e=>render(e.target.value));
render();`;

const TODO_BODY = `<div class="card"><div class="row"><input id="task" placeholder="What needs doing?"/><button id="add">Add</button></div></div><div class="card"><div class="list" id="list"></div><p class="small" id="meta"></p></div>`;
const TODO_JS = `const KEY='__STORE__';
let tasks=JSON.parse(localStorage.getItem(KEY)||'[]');
function save(){localStorage.setItem(KEY,JSON.stringify(tasks));render();}
function render(){const box=document.getElementById('list');box.textContent='';for(const t of tasks){const row=document.createElement('div');row.className='item';const span=document.createElement('span');span.textContent=(t.done?'[done] ':'')+t.text;if(t.done)span.className='ok';const done=document.createElement('button');done.className='ghost';done.textContent=t.done?'undo':'done';done.onclick=()=>{t.done=!t.done;save();};const del=document.createElement('button');del.className='ghost';del.textContent='x';del.onclick=()=>{tasks=tasks.filter(x=>x!==t);save();};row.append(span,done,del);box.appendChild(row);}document.getElementById('meta').textContent=tasks.filter(t=>!t.done).length+' left of '+tasks.length;}
document.getElementById('add').onclick=()=>{const t=document.getElementById('task');if(!t.value.trim())return;tasks.unshift({text:t.value.trim(),done:false});t.value='';save();};
render();`;

const CONVERT_BODY = `<div class="card"><div class="row"><input id="val" type="number" step="any"/><select id="from"></select><span>to</span><select id="to"></select></div><p class="total" id="out">-</p></div>`;
const CONVERT_JS = `const UNITS={km:1000,m:1,mi:1609.34,ft:0.3048,kg:1000,g:1,lb:453.592,l:1,ml:0.001};
const f=document.getElementById('from'),t=document.getElementById('to'),v=document.getElementById('val'),out=document.getElementById('out');
Object.keys(UNITS).forEach(u=>{f.add(new Option(u,u));t.add(new Option(u,u));});
t.value='mi';
function calc(){const a=UNITS[f.value],b=UNITS[t.value],n=parseFloat(v.value);out.textContent=isFinite(n)?(n*a/b).toFixed(4)+' '+t.value:'-';}
f.onchange=t.onchange=v.oninput=calc;calc();`;

const DASH_BODY = `<div class="card"><h2 style="margin:0 0 8px;font-size:1rem">Today</h2><p id="date" class="small"></p><p id="verse" style="line-height:1.6"></p><p class="small" id="vsrc"></p></div><div class="card"><h2 style="margin:0 0 8px;font-size:1rem">Knowledge of the day</h2><p id="fact" style="line-height:1.6"></p><p class="small" id="fsrc"></p></div>`;
const DASH_JS = `const VERSES=__VERSES__;
const FACTS=__FACTS__;
const day=Math.floor(Date.now()/86400000);
document.getElementById('date').textContent=new Date().toLocaleDateString(undefined,{weekday:'long',year:'numeric',month:'long',day:'numeric'});
const v=VERSES[day%VERSES.length],f=FACTS[day%FACTS.length];
document.getElementById('verse').textContent=v.text;document.getElementById('vsrc').textContent=v.source;
document.getElementById('fact').textContent=f.text;document.getElementById('fsrc').textContent=f.source;`;

const PRAYER_BODY = `<div class="card"><div class="row"><select id="city"></select></div><div class="list" id="times"></div><p class="small">Offline app: adjust times for your city below and they are saved on your device.</p></div><div class="card"><h2 style="margin:0 0 8px;font-size:1rem">Adjust for my city</h2><div id="editor"></div><button id="save">Save times</button></div>`;
const PRAYER_JS = `const KEY='__STORE__';
const DEFAULTS=__PRAYERS__;
const CITIES=__CITIES__;
let data=JSON.parse(localStorage.getItem(KEY)||'null')||JSON.parse(JSON.stringify(DEFAULTS));
const citySel=document.getElementById('city');
CITIES.forEach(c=>citySel.add(new Option(c,c)));
citySel.value=data.city||CITIES[0];
function render(){const box=document.getElementById('times');box.textContent='';for(const k of ['Fajr','Dhuhr','Asr','Maghrib','Isha']){const row=document.createElement('div');row.className='item';row.innerHTML='<strong>'+k+'</strong><span>'+((data[citySel.value]||{})[k]||'--:--')+'</span>';box.appendChild(row);}}
citySel.onchange=render;render();
const editor=document.getElementById('editor');
function buildEditor(){editor.textContent='';for(const k of ['Fajr','Dhuhr','Asr','Maghrib','Isha']){const row=document.createElement('div');row.className='row';row.style.margin='6px 0';const label=document.createElement('span');label.style.minWidth='64px';label.textContent=k;const input=document.createElement('input');input.type='time';input.value=(data[citySel.value]||{})[k]||'05:00';input.dataset.k=k;input.dataset.city=citySel.value;row.append(label,input);editor.appendChild(row);}}
citySel.addEventListener('change',buildEditor);buildEditor();
document.getElementById('save').onclick=()=>{for(const input of editor.querySelectorAll('input')){data[input.dataset.city]=data[input.dataset.city]||{};data[input.dataset.city][input.dataset.k]=input.value;}data.city=citySel.value;localStorage.setItem(KEY,JSON.stringify(data));render();};`;

function featureTemplate(feature: string): { body: string; js: string } | null {
  switch (feature) {
    case "calculator": return { body: CALC_BODY, js: CALC_JS };
    case "tracker": return { body: TRACKER_BODY, js: TRACKER_JS };
    case "quiz": return { body: QUIZ_BODY, js: QUIZ_JS };
    case "notes": return { body: NOTES_BODY, js: NOTES_JS };
    case "todo": return { body: TODO_BODY, js: TODO_JS };
    case "converter": return { body: CONVERT_BODY, js: CONVERT_JS };
    case "dashboard": return { body: DASH_BODY, js: DASH_JS };
    case "prayer-times": return { body: PRAYER_BODY, js: PRAYER_JS };
    default: return null;
  }
}

function fillAll(template: string, replacements: Record<string, string>): string {
  let out = template;
  for (const [k, v] of Object.entries(replacements)) {
    out = out.split(`__${k}__`).join(v);
  }
  return out;
}

export function generateWebApp(plan: BuildPlan): GeneratedFile[] {
  const bodies: string[] = [];
  const scripts: string[] = [];
  let storeIndex = 0;

  const replacements: Record<string, string> = {};
  if (plan.features.includes("quiz")) replacements.QUIZ = JSON.stringify(defaultQuiz());
  if (plan.features.includes("dashboard")) {
    replacements.VERSES = JSON.stringify(defaultVerses());
    replacements.FACTS = JSON.stringify(defaultFacts());
  }
  if (plan.features.includes("prayer-times")) {
    replacements.PRAYERS = JSON.stringify(defaultPrayers());
    replacements.CITIES = JSON.stringify(defaultCities());
  }

  for (const feature of plan.features) {
    const tpl = featureTemplate(feature);
    if (!tpl) continue;
    let js = fillAll(tpl.js, replacements);
    js = js.split("__STORE__").join(`${plan.appName}-${feature}-${storeIndex++}`);
    bodies.push(tpl.body);
    // block scope isolates per-feature declarations in the combined inline script
    scripts.push(`// ---- ${feature} ----\n{\n${js}\n}`);
  }

  if (bodies.length === 0) {
    bodies.push(`<div class="card"><h2 style="margin:0 0 8px;font-size:1rem">Welcome</h2><p>This app was generated from your prompt. No specific features were recognized - ask the builder for a calculator, tracker, quiz, notes, todo, converter, dashboard or prayer-times app.</p></div>`);
    scripts.push(`console.log('BirrLLM Alpha1 generated app');`);
  }

  const html = htmlShell(plan.appName, plan.tagline, bodies.join("\n"), scripts.join("\n\n"));
  const files: GeneratedFile[] = [
    { name: "index.html", content: html },
    { name: "README.md", content: generatedReadme(plan) },
  ];

  if (plan.language === "web-fullstack") {
    files.push({ name: "server.js", content: fullstackServer(plan.appName) });
    files.push({
      name: "package.json",
      content: JSON.stringify(
        { name: plan.appName, version: "1.0.0", private: true, scripts: { start: "node server.js" }, engines: { node: ">=18" } },
        null, 2,
      ) + "\n",
    });
  }
  return files;
}

export function generatePythonCli(plan: BuildPlan): GeneratedFile[] {
  const actions: { name: string; code: string }[] = [];
  if (plan.features.includes("calculator")) {
    actions.push({
      name: "calculator",
      code: `def calculator():
    expr = input("Expression (e.g. (12+5)*3): ")
    try:
        print("Result:", eval(expr))
    except Exception as e:
        print("Error:", e)`,
    });
  }
  if (plan.features.includes("todo")) {
    actions.push({
      name: "todo",
      code: `def todo():
    tasks = []
    while True:
        cmd = input("[todo] add/list/done/quit> ").strip().lower()
        if cmd == "quit":
            break
        if cmd == "add":
            tasks.append({"text": input("Task: "), "done": False})
        elif cmd == "list":
            for i, t in enumerate(tasks, 1):
                print(f"{i}. [{'x' if t['done'] else ' '}] {t['text']}")
        elif cmd == "done":
            i = int(input("Which number is done? ")) - 1
            if 0 <= i < len(tasks):
                tasks[i]["done"] = True`,
    });
  }
  if (plan.features.includes("quiz")) {
    actions.push({
      name: "quiz",
      code: `def quiz():
    questions = __PYQUIZ__
    score = 0
    for q in questions:
        print(q["q"])
        for idx, opt in enumerate(q["options"], 1):
            print(f"  {idx}. {opt}")
        pick = int(input("Answer (1-4): ")) - 1
        if pick == q["answer"]:
            print("Correct!")
            score += 1
        else:
            print("Not quite.")
    print(f"Score: {score}/{len(questions)}")`,
    });
  }
  if (actions.length === 0) {
    actions.push({ name: "about", code: `def about():\n    print("Generated by BirrLLM Alpha1 App Builder")` });
  }

  const names = actions.map((a) => a.name);
  const main = `#!/usr/bin/env python3
"""${plan.appName} - ${plan.tagline}

BismiLLAH. Generated by the BirrLLM Alpha1 App Builder. Fully offline.
"""

def main():
    print("BismiLLAH - ${plan.appName}")
    while True:
        print()
        print("  1. ${names[0]}")
${names.slice(1).map((n, i) => `        print("  ${i + 2}. ${n}")`).join("\n")}
        print("  0. exit")
        try:
            choice = int(input("Choose: "))
        except ValueError:
            continue
        if choice == 0:
            print("Fi amaniLLAH!")
            break
        if choice == 1:
            ${names[0]}()
${names.slice(1).map((n, i) => `        elif choice == ${i + 2}:\n            ${n}()`).join("\n")}
        else:
            print("Invalid choice.")

${actions.map((a) => a.code).join("\n\n")}

if __name__ == "__main__":
    main()
`;
  const filled = fillAll(main, { PYQUIZ: JSON.stringify(defaultQuiz(), null, 4) });
  return [
    { name: "main.py", content: filled },
    { name: "README.md", content: generatedReadme(plan) },
  ];
}

export function generateBirrScript(plan: BuildPlan): GeneratedFile[] {
  const script = `# ${plan.appName} - ${plan.tagline}
# BismiLLAH. Generated by the BirrLLM Alpha1 App Builder.
# Run with the BirrScript interpreter from the BirrScript-Beta repo.

set greeting to "As-salaamu alaykum from ${plan.appName}"
show greeting

${plan.features.includes("calculator") ? `
# a small calculation demo
set price to 25
set quantity to 4
set total to price * quantity
show "Total: " + total` : ""}

${plan.features.includes("todo") ? `
# a task list demo
set tasks to ["pray Fajr", "read Qur'an", "help a neighbor"]
for each task in tasks
  show task
end for` : ""}

show "Fi amaniLLAH"
`;
  return [
    { name: "main.birr", content: script },
    { name: "README.md", content: generatedReadme(plan) },
  ];
}

function fullstackServer(appName: string): string {
  return `/**
 * ${appName} - generated by the BirrLLM Alpha1 App Builder.
 * BismiLLAH. A dependency-free Node server: serves the app and a health endpoint.
 * Run: npm start  (node server.js)
 */
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const PORT = process.env.PORT || 3000;
const PUBLIC = __dirname;

const server = http.createServer((req, res) => {
  const urlPath = (req.url || "/").split("?")[0];
  if (urlPath === "/api/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, app: "${appName}", generatedBy: "BirrLLM Alpha1" }));
    return;
  }
  const file = urlPath === "/" ? "index.html" : urlPath.replace(/^\\//, "");
  const full = path.join(PUBLIC, path.normalize(file).replace(/^\\.\\./, ""));
  if (!full.startsWith(PUBLIC) || !fs.existsSync(full) || !fs.statSync(full).isFile()) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not found");
    return;
  }
  const ext = path.extname(full);
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };
  res.writeHead(200, { "Content-Type": types[ext] || "text/plain" });
  fs.createReadStream(full).pipe(res);
});

server.listen(PORT, () => {
  console.log("BismiLLAH - ${appName} serving on port " + PORT);
});
`;
}

function generatedReadme(plan: BuildPlan): string {
  const runLine =
    plan.language === "web-static"
      ? "Open `index.html` in any browser - fully offline, no build step."
      : plan.language === "web-fullstack"
        ? "`npm start` then open http://localhost:3000"
        : plan.language === "python-cli"
          ? "`python3 main.py`"
          : "Run with the BirrScript interpreter from the BirrScript-Beta repo.";
  return `# ${plan.appName}

BismiLLAH Ar-Rahman Ar-Raheem.

**${plan.tagline}**

Generated by the BirrLLM Alpha1 App Builder${plan.prompt ? ` from the prompt:\n\n> ${plan.prompt}` : ""}.

## Features
${plan.features.map((f) => `- ${f}`).join("\n")}

## Rationale
${plan.rationale.map((r) => `- ${r}`).join("\n")}

## Run
${runLine}

Fully offline. No tracking. No external services.

// Astaghfirullaaha wa atoobu ilayh.
`;
}

function defaultQuiz(): { q: string; options: string[]; answer: number }[] {
  return [
    { q: "How many pillars does Islam have?", options: ["Three", "Five", "Seven", "Nine"], answer: 1 },
    { q: "What is the first pillar of Islam?", options: ["Salah", "Shahadah", "Zakah", "Sawm"], answer: 1 },
    { q: "How many surahs are in the Qur'an?", options: ["100", "114", "120", "99"], answer: 1 },
    { q: "Which prayer comes before sunrise?", options: ["Fajr", "Dhuhr", "Asr", "Isha"], answer: 0 },
    { q: "What does 'Tawheed' mean?", options: ["Charity", "Oneness of Allah", "Fasting", "Pilgrimage"], answer: 1 },
  ];
}

function defaultVerses(): { text: string; source: string }[] {
  return [
    { text: "Indeed, with hardship comes ease.", source: "Qur'an 94:6" },
    { text: "Indeed, Allah is with those who are patient.", source: "Qur'an 2:153" },
    { text: "And He found you lost and guided you.", source: "Qur'an 93:7" },
    { text: "So remember Me; I will remember you.", source: "Qur'an 2:152" },
    { text: "Indeed, Allah loves those who rely upon Him.", source: "Qur'an 3:159" },
  ];
}

function defaultFacts(): { text: string; source: string }[] {
  return [
    { text: "Photosynthesis powers almost every food chain on Earth: plants turn light, water and carbon dioxide into glucose and oxygen.", source: "Biology" },
    { text: "The speed of light in vacuum is about 299,792 km per second - the universal speed limit.", source: "Physics" },
    { text: "Al-Khwarizmi's 9th-century work gave us the word 'algorithm' and founded algebra.", source: "Islamic history" },
    { text: "A hash map converts a key into an index with a hash function, giving average O(1) lookups.", source: "Computing" },
    { text: "Water covers about 71 percent of Earth's surface, mostly in the oceans.", source: "Earth science" },
  ];
}

function defaultPrayers(): Record<string, Record<string, string>> {
  return { "My city": { Fajr: "05:30", Dhuhr: "12:30", Asr: "15:45", Maghrib: "18:20", Isha: "19:40" } };
}

function defaultCities(): string[] {
  return ["My city", "Makkah", "Madinah", "Cairo", "Lagos", "Istanbul", "Jakarta", "Karachi"];
}

// Astaghfirullaaha wa atoobu ilayh.
