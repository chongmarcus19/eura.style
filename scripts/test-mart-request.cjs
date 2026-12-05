// The "Full request" expander on the customer mart page shows the customer's whole request,
// even though the API caps the stored mart name at 200 characters.
// Run: node scripts/test-mart-request.cjs
const vm = require('node:vm'), fs = require('node:fs'), assert = require('node:assert/strict');
const source = fs.readFileSync(require('node:path').join(__dirname, '../m/m.js'), 'utf8');
const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.attrs = {}; this.handlers = {}; this.classList = { add() {}, remove() {} }; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k]; }
  set className(v) { this.attrs.class = v; }
  get className() { return this.attrs.class || ''; }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  addEventListener(k, fn) { this.handlers[k] = fn; }
  querySelector(q) { return new Element(q); }
}
const text = n => (n instanceof Element ? n.children.map(text).join('') : String(n));
const all = (n, cls, out = []) => {
  if (!(n instanceof Element)) return out;
  if (n.className === cls) out.push(n);
  n.children.forEach(c => all(c, cls, out));
  return out;
};

async function renderMart(data) {
  const main = new Element('main');
  const context = {
    window: { matchMedia: () => ({ matches: true }), setInterval() {}, setTimeout, dataLayer: [] },
    Node: Element, URL, URLSearchParams, AbortController, Intl, setTimeout, clearTimeout,
    location: { hostname: 'localhost', origin: 'http://localhost', search: `?id=${id}`, hash: '#t=secret' },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    document: { getElementById: () => main, createElement: t => new Element(t), head: new Element('head') },
    fetch: async url => (url.endsWith('/engagement') ? { ok: true } : { ok: true, json: async () => ({ data: { items: [], ...data } }) })
  };
  vm.runInNewContext(source, context);
  await new Promise(resolve => setTimeout(resolve, 10));
  const details = all(main, 'mart-request');
  return {
    title: all(main, 'title').map(text).join(''),
    request: details.length ? text(details[0].children[1]) : null
  };
}

const full = 'Simple shirts with one main color and a pop of color for some character. thick t-shirts with maybe one interesting thing like a front pocket or a differently cut neck, nothing too extreme. I have a very simple style. Single color shoes that match the pop of color from the shirt.';
const stored = full.slice(0, 200);
const second = 'Black loafers for the office';

const cases = [
  // The reported bug: name cut at 200, the line label keeps the whole request.
  ['long single request', { name: stored, lines: [{ label: full }] }, full],
  // Several lines: the request is every label, joined like the stored name.
  ['several lines', { name: `${full} + ${second}`.slice(0, 200), lines: [{ label: full }, { label: second }] }, `${full} + ${second}`],
  // No lines (older payloads): fall back to the stored name.
  ['no lines', { name: full, lines: [] }, full],
  // Short request that fits the title: no expander.
  ['short request', { name: second, lines: [{ label: second }] }, null],
  // A blank or missing label is skipped, not shown as an empty part.
  ['blank label', { name: stored, lines: [{ label: '  ' }, { label: full }, {}] }, full]
];

(async () => {
  for (const [label, data, expected] of cases) {
    const { title, request } = await renderMart(data);
    assert.equal(request, expected, `expander text for: ${label}`);
    assert.ok(title.length <= 73, `title stays short for: ${label}`);
  }
  console.log(`Mart full-request checks passed (${cases.length} cases)`);
})().catch(e => { console.error(e); process.exitCode = 1; });
