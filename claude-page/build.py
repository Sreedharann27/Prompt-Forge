"""Builds the Claude-hosted PromptForge page (claude-page/promptforge.html) from the website files.

The website (public/ + netlify/functions) calls a server; the Claude page instead asks Claude directly
through the viewer's own Claude account (the artifact `sample` capability). Same markup, same styles,
same prompt builders (claude-page/prompts.js, compiled from src/functions/*.mts).

Run:  python3 claude-page/build.py
"""
import re, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
html = (ROOT / "public/index.html").read_text()
app = (ROOT / "public/app.js").read_text()
prompts = (ROOT / "claude-page/prompts.js").read_text()


def must_replace(src, old, new, count=1):
    assert old in src, f"pattern not found: {old[:80]!r}"
    return src.replace(old, new, count)


# ---------- page markup ----------
head = html[html.index("<head>") + 6: html.index("</head>")]
body = html[html.index("<body>") + 6: html.index("</body>")]
title = re.search(r"<title>.*?</title>", head).group(0)
fonts = "\n".join(re.findall(r'<link rel="(?:preconnect|stylesheet)"[^>]*>', head))
style = re.search(r"<style>.*?</style>", head, re.S).group(0)
body = re.sub(r'\s*<script src="app.js"></script>', "", body)
# No microphone on Claude pages: hide the recorder (attach an audio file instead).
body = must_replace(body, '<div class="row"><button type="button" class="ghost rec" id="rec">', '<div class="row" hidden><button type="button" class="ghost rec" id="rec">')
body = must_replace(body, "MP4/MOV/WebM video. Up to 8 files.", "MP4/MOV/WebM video, and voice notes recorded on your phone. Up to 8 files.")
body = re.sub(r"<footer>.*?</footer>", "<footer>Runs on your own Claude account. Nothing is stored on a server; your recent prompts stay only in this browser.</footer>", body, flags=re.S)

# ---------- page script ----------
# No server: nothing listens to audio here, so never prepare a listening clip.
app = must_replace(app, 'const capsReady = fetch("/api/caps").then(r => (r.ok ? r.json() : {})).catch(() => ({}));',
                   'const capsReady = Promise.resolve({ listen: false });')

# PDFs: always read in the browser (text of every page plus pictures of the first pages).
a = app.index("  async pdf(a) {"); b = app.index("  async docx(a) {")
app = app[:a] + '''  async pdf(a) {
    await loadScript(PDFJS_WORKER); await loadScript(PDFJS);  // the worker script runs on the page itself here
    const doc = await window.pdfjsLib.getDocument({ data: await a.file.arrayBuffer() }).promise;
    let text = "", chars = 0;
    for (let p = 1; p <= doc.numPages && text.length < 80000; p++) {
      const tc = await (await doc.getPage(p)).getTextContent();
      const pt = tc.items.map(i => i.str + (i.hasEOL ? "\\n" : " ")).join(""); chars += pt.trim().length; text += `\\n[Page ${p}]\\n` + pt;
    }
    const images = [], pages = Math.min(3, doc.numPages);
    for (let p = 1; p <= pages; p++) {
      const pg = await doc.getPage(p), vp = pg.getViewport({ scale: 1 }), sc = Math.min(2, 1400 / Math.max(vp.width, vp.height)), v2 = pg.getViewport({ scale: sc });
      const c = document.createElement("canvas"); c.width = v2.width; c.height = v2.height;
      await pg.render({ canvasContext: c.getContext("2d"), viewport: v2 }).promise;
      images.push({ media_type: "image/jpeg", data: c.toDataURL("image/jpeg", 0.8).split(",")[1] });
    }
    a.meta = `${doc.numPages} page${doc.numPages > 1 ? "s" : ""}`;
    a.payload = { text: text.slice(0, 80000), images, facts: `PDF with ${doc.numPages} pages. Its text was extracted in the browser${text.length >= 80000 ? " and cut at 80,000 characters" : ""}${chars < 50 ? " but almost no text was found (it may be scanned images)" : ""}. Images 1 to ${pages} are pictures of the first ${pages === 1 ? "page" : pages + " pages"}.` };
  },
''' + app[b:]

# Server calls -> Claude on the page.
a = app.index("async function postStream(url, bodyObj, signal, onText) {"); b = app.index("async function analyseOne(")
app = app[:a] + '''const SAMPLE = window.claude && claude.use ? claude.use("sample") : Promise.resolve(null);
const DOWNLOADS = window.claude && claude.use ? claude.use("downloads") : Promise.resolve(null);
let IMAGE_LIMIT = null;
const b64ToBlob = (d, type) => { const bin = atob(d), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], { type }); };
const SAMPLE_ERRORS = {
  not_granted: "PromptForge needs your OK to use Claude. Reload the page and choose Allow when asked.",
  sampling_disabled: "Claude isn't available for this account.",
  rate_limited: "You've reached a Claude usage or speed limit. Wait a little, then try again.",
  session_expired: "Your Claude session expired. Sign in again, then reload this page.",
  refused: "Claude declined this request. Try rewording it.",
  empty_completion: "Claude returned nothing. Add a little more detail and try again.",
  prompt_too_large: "That's too much text for one request. Use shorter files or fewer attachments.",
  image_rejected: "One of the images couldn't be used. Try a JPG or PNG.",
};
// Same signature the website used for its server endpoints; here each endpoint becomes one Claude call.
async function postStream(url, body, signal, onText) {
  const sample = await SAMPLE;
  if (!sample) throw new Error("Open PromptForge inside Claude to use it.");
  let prompt, images;
  if (url === "/api/forge") prompt = PF.forgePrompt(body);
  else if (url === "/api/scenes") prompt = PF.scenesPrompt(body);
  else {
    if (IMAGE_LIMIT === null) IMAGE_LIMIT = (await sample.limits().catch(() => null))?.images?.maxCount || 0;
    images = (body.images || []).slice(0, IMAGE_LIMIT).map(i => b64ToBlob(i.data, i.media_type));
    prompt = PF.analyzePrompt(body, images.length);
  }
  const modelTier = body.depth === "quick" ? "quick" : body.depth === "complex" ? "complex" : "default";
  try {
    const r = await sample(prompt, { modelTier, signal, cache: false, images: images && images.length ? images : undefined, onText: onText ? ({ text }) => onText(text) : undefined });
    return r.text;
  } catch (e) {
    if (e && e.code === "cancelled") { const x = new Error("Stopped."); x.name = "AbortError"; throw x; }
    if (e && e.code === "images_unavailable" && images && images.length) return postStream(url, { ...body, images: [] }, signal, onText);
    throw new Error(SAMPLE_ERRORS[e && e.code] || "Claude had a problem answering. Try again.");
  }
}
''' + app[b:]

# Downloads go through Claude's save dialog.
a = app.index("function download(name, obj) {"); b = app.index("function btn(label, onclick)")
app = app[:a] + '''async function download(name, obj) {
  const d = await DOWNLOADS;
  if (!d) { $("status").textContent = "Downloads aren't available here. Use the Copy all buttons instead."; return; }
  try { await d.save({ filename: name, data: JSON.stringify(obj, null, 2) }); }
  catch (e) { if (!e || e.code !== "declined") $("status").textContent = "The download didn't go through. Use the Copy all buttons instead."; }
}
''' + app[b:]

# Claude runs a couple of calls at once per person; queue the rest gently.
app = must_replace(app, "await pool(plan.scenes, 3,", "await pool(plan.scenes, 2,")
app = must_replace(app, "await pool(usable, 3,", "await pool(usable, 2,")
app = must_replace(app, "each scene takes about 30 to 60 seconds.", "each scene takes about 30 to 90 seconds.")

page = f'''{title}
<meta name="claude:viewport-fit-sides" content="cover">
{fonts}
{style}
{body.strip()}
<script>
{prompts}
</script>
<script>
{app}
</script>
'''
(ROOT / "claude-page/promptforge.html").write_text(page)
print("wrote", ROOT / "claude-page/promptforge.html", len(page), "bytes")
