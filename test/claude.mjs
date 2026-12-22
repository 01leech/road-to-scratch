// Claude helpers (no network): node test/claude.mjs
import * as c from '../js/claude.js';
import { FIELDS } from '../js/screenread.js';
let fail = 0; const ok = (x, m) => { console.log((x ? 'ok   ' : 'FAIL ') + m); if (!x) fail++; };
ok(c.SCREEN_KEYS.length === FIELDS.length && FIELDS.every(f => c.SCREEN_KEYS.includes(f.key)), 'Claude reads the same fields as the phone reader');
const vs = c.SCREEN_SCHEMA.properties.values;
ok(vs.required.length === c.SCREEN_KEYS.length && vs.additionalProperties === false && Object.values(vs.properties).every(p => JSON.stringify(p.type) === '["number","null"]'), 'every value is a number or null');
const noNullable = o => !JSON.stringify(o).includes('nullable');
ok(noNullable(c.SCREEN_SCHEMA) && noNullable(c.COACH_SCHEMA), 'no non-JSON-Schema keywords');
const strictObjects = o => typeof o !== 'object' || o === null || ((o.type !== 'object' || (o.additionalProperties === false && JSON.stringify(Object.keys(o.properties).sort()) === JSON.stringify([...o.required].sort()))) && Object.values(o.properties || {}).every(strictObjects) && strictObjects(o.items));
ok(strictObjects(c.SCREEN_SCHEMA) && strictObjects(c.COACH_SCHEMA), 'objects closed, every property required');
ok(c.looksLikeKey('sk-ant-api03-abcdefghijklmnopqrstuvwxyz_-12') && !c.looksLikeKey('github_pat_abc') && !c.looksLikeKey(''), 'key shape');
ok(Math.abs(c.costOf({ in: 1e6, out: 1e6 }) - 24) < 1e-9 && c.costOf(null) === 0, 'cost');
ok(/refused the API key/.test(c.errorText({ status: 401 })) && /rate limited/.test(c.errorText({ status: 429 })) && /out of credit/.test(c.errorText({ status: 400, message: 'Your credit balance is too low' })), 'error messages');
console.log(fail ? `${fail} FAIL` : 'all ok'); process.exit(fail ? 1 : 0);
