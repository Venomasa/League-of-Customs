// Loads frontend scripts (written for the browser) into a Node vm with a minimal fake DOM,
// so their top-level functions can be unit-tested. Elements named in `elements` are real
// objects the test controls; every other DOM lookup returns a harmless "anything" stub.
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const SRC = path.join(__dirname, "..", "..", "src", "js");

function anything() {
  const target = function () {};
  return new Proxy(target, {
    get(t, key) {
      if (key === Symbol.toPrimitive) return () => "";
      if (key === Symbol.iterator) return function* () {};
      if (key === "length") return 0;
      if (key === "then") return undefined; // never look like a Promise
      return anything();
    },
    set() { return true; },
    apply() { return anything(); },
    construct() { return anything(); },
  });
}

function memoryStorage(initial) {
  const data = new Map(Object.entries(initial || {}));
  return {
    get length() { return data.size; },
    key(i) { return Array.from(data.keys())[i] ?? null; },
    getItem(k) { return data.has(String(k)) ? data.get(String(k)) : null; },
    setItem(k, v) { data.set(String(k), String(v)); },
    removeItem(k) { data.delete(String(k)); },
    clear() { data.clear(); },
    _data: data,
  };
}

function loadScripts(files, { elements = {}, globals = {}, storage } = {}) {
  const localStorage = memoryStorage(storage);
  const document = new Proxy({
    getElementById: (id) => (id in elements ? elements[id] : anything()),
    querySelector: () => anything(),
    querySelectorAll: () => [],
    createElement: () => anything(),
    addEventListener() {},
    body: anything(),
    documentElement: anything(),
  }, { get: (t, k) => (k in t ? t[k] : anything()) });
  const sandbox = {
    console, setTimeout, clearTimeout, setInterval, clearInterval, Math, Date, JSON, Promise,
    URL, URLSearchParams, TextEncoder, crypto: require("crypto").webcrypto,
    document, localStorage, sessionStorage: memoryStorage(),
    navigator: { clipboard: anything(), userAgent: "node" },
    location: { href: "file:///test/index.html", hash: "" },
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    fetch: () => Promise.reject(new Error("no network in tests")),
    showToast() {},
    addEventListener() {},
    removeEventListener() {},
    ...globals,
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  vm.createContext(sandbox);
  for (const f of files) {
    const file = path.join(SRC, f);
    vm.runInContext(fs.readFileSync(file, "utf8"), sandbox, { filename: file });
  }
  return sandbox;
}

module.exports = { loadScripts, memoryStorage };
