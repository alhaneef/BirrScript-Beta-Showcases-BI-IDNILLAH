const fs = require('fs');
const files = ['fiqh-basics.json','seerah.json','sahaba-scholars.json','dua-adhkar.json','islamic-history.json'];
for (const f of files) {
  const p = 'corpus/' + f;
  if (!fs.existsSync(p)) { console.log(f, 'MISSING'); continue; }
  const raw = fs.readFileSync(p, 'utf8');
  const nonAscii = [...raw].filter(c => c.charCodeAt(0) > 127).length;
  let j;
  try { j = JSON.parse(raw); } catch (err) { console.log(f, 'PARSE FAIL:', err.message); continue; }
  const ids = new Set();
  let dups = 0, badTopics = 0, badFields = 0, extraKeys = 0;
  for (const e of j.entries) {
    if (ids.has(e.id)) dups++;
    ids.add(e.id);
    if (!Array.isArray(e.topics) || !e.topics.length) badTopics++;
    if (!e.id || !e.text || !e.source) badFields++;
    const keys = Object.keys(e).sort().join(',');
    if (keys !== 'id,source,text,topics') extraKeys++;
  }
  const dupList = [];
  const seen = new Set();
  for (const e of j.entries) { if (seen.has(e.id) && !dupList.includes(e.id)) dupList.push(e.id); seen.add(e.id); }
  console.log(f, '| entries:', j.entries.length, '| pack:', j.pack, '| dups:', dups, '| badTopics:', badTopics, '| badFields:', badFields, '| extraKeys:', extraKeys, '| nonAsciiChars:', nonAscii, dupList.length ? '| DUP IDS: ' + dupList.join(',') : '');
}
