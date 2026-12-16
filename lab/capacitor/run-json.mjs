// Prints the Capacitor bench's run.json (apps/bench/src/capacitor.ts): the base query and every story in
// lab/matrix/ci/stories.txt (or STORIES_FILE; STORIES="name name" keeps only those), which the app runs one
// after another as <label>~<story>.
//
//   node lab/capacitor/run-json.mjs 'auto=1&label=ios-capacitor&server=http://localhost:8799' > dist/run.json
import { readFileSync } from 'node:fs';

const query = process.argv[2];
if (!query) throw new Error('usage: run-json.mjs <base query>');
const stories = readFileSync(process.env.STORIES_FILE ?? 'lab/matrix/ci/stories.txt', 'utf8')
  .split('\n')
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith('#'))
  .map((l) => {
    const [name, q = ''] = l.split(/\s+/);
    return { name, query: q };
  })
  .filter((s) => !process.env.STORIES || process.env.STORIES.split(' ').includes(s.name));
console.log(JSON.stringify({ query, stories }));
