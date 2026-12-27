// Despesas Casa Diretoria: funciona sem internet. Troque VERSION a cada publicação.
// O site github.io tem outros apps: este só mexe nos caches com o prefixo "dcd-".
const VERSION = "dcd-d7-backup";
const CORE = [
  "./", "index.html", "manifest.webmanifest", "nfce.js", "relatorio.js", "scanner.js", "qualidade.js", "backup.js", "qr-extra.js",
  "icons/icon-192-d1.png", "icons/icon-512-d1.png", "icons/apple-touch-icon-d1.png",
  "vendor/jsQR.js", "vendor/pdf.min.js", "vendor/pdf.worker.min.js",
  "vendor/tesseract/tesseract.min.js", "vendor/tesseract/worker.min.js",
  "vendor/tesseract/tesseract-core-relaxedsimd-lstm.wasm.js", "vendor/tesseract/tesseract-core-simd-lstm.wasm.js", "vendor/tesseract/tesseract-core-lstm.wasm.js",
  "vendor/tesseract/lang/por.traineddata.gz",
  "fonts/plus-jakarta-sans-latin-400-normal.woff2", "fonts/plus-jakarta-sans-latin-500-normal.woff2", "fonts/plus-jakarta-sans-latin-600-normal.woff2", "fonts/plus-jakarta-sans-latin-700-normal.woff2", "fonts/plus-jakarta-sans-latin-800-normal.woff2"
];
self.addEventListener("install", e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("dcd-") && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request; if (req.method !== "GET") return;
  if (req.mode === "navigate") {
    e.respondWith(fetch(req).then(r => { const c = r.clone(); caches.open(VERSION).then(x => x.put("index.html", c)); return r; }).catch(() => caches.match("index.html", { cacheName: VERSION })));
    return;
  }
  // JS do app: rede primeiro (atualiza rápido); resto: cópia salva primeiro
  const app = /\/(nfce|relatorio|scanner)\.js$/.test(new URL(req.url).pathname);
  if (app) { e.respondWith(fetch(req).then(r => { const c = r.clone(); caches.open(VERSION).then(x => x.put(req, c)); return r; }).catch(() => caches.match(req, { cacheName: VERSION }))); return; }
  e.respondWith(caches.match(req, { cacheName: VERSION }).then(hit => hit || fetch(req).then(r => { if (r.ok) { const c = r.clone(); caches.open(VERSION).then(x => x.put(req, c)); } return r; })));
});
