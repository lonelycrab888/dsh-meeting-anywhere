window.__ModuleLoader__.load({ id: "dsh-meeting-anywhere", factory: (require) => { const module = { exports: {} }; const exports = module.exports;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/client.tsx
var client_exports = {};
__export(client_exports, {
  apply: () => apply,
  inject: () => inject
});
module.exports = __toCommonJS(client_exports);
var import_react3 = require("react");

// src/protocol.ts
var API_PATH = "/api/dsh-meeting-anywhere";
var WORKSPACE_NAME = "Meeting-Anywhere";
var SAMPLE_RATE = 16e3;
var BYTES_PER_FRAME = 2;
var WAV_HEADER_BYTES = 44;
var SEGMENT_SECONDS = 30;
var MAX_SPEAKERS_HINT = 16;
var MAX_RECORDING_TITLE = 100;
var MAX_IMPORT_BYTES = 4 * 1024 ** 3;
var MIN_VOICE_SAMPLE_SECONDS = 3;

// src/meeting-api.ts
function route(name, query = {}) {
  return `${API_PATH.slice(1)}/${name}?${new URLSearchParams(query)}`;
}
async function call(name, options, query) {
  const response = await fetch(route(name, query), options).catch((error) => {
    if (options?.signal?.aborted) throw error;
    throw new Error("\u65E0\u6CD5\u8FDE\u63A5 DSH \u4F1A\u8BAE\u670D\u52A1\u3002");
  });
  if (response.status === 204) return void 0;
  const payload = await response.json().catch(() => void 0);
  if (response.ok) return payload;
  throw new Error(typeof payload?.error === "string" ? payload.error : `\u4F1A\u8BAE\u64CD\u4F5C\u5931\u8D25\uFF08HTTP ${response.status}\uFF09\u3002`);
}
function json(data, signal) {
  return { method: "POST", body: JSON.stringify(data), headers: { "Content-Type": "application/json" }, signal };
}
function importAudio(file, metadata, signal, progress) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const request = new XMLHttpRequest();
    const abort = () => request.abort();
    request.open("POST", route("import-audio", { name: file.name, ...metadata }));
    request.responseType = "json";
    request.setRequestHeader("Content-Type", "application/octet-stream");
    request.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) progress(Math.min(99, Math.floor(event.loaded / event.total * 100)));
    };
    request.upload.onload = () => progress(100);
    request.onload = () => {
      const payload = request.response;
      if (request.status >= 200 && request.status < 300 && typeof payload?.id === "string") resolve(payload);
      else reject(new Error(typeof payload?.error === "string" ? payload.error : `\u5BFC\u5165\u5F55\u97F3\u5931\u8D25\uFF08HTTP ${request.status}\uFF09\u3002`));
    };
    request.onerror = () => reject(new Error("\u65E0\u6CD5\u8FDE\u63A5 DSH \u4F1A\u8BAE\u670D\u52A1\uFF0C\u8BF7\u68C0\u67E5\u8FDE\u63A5\u540E\u91CD\u8BD5\u3002"));
    request.onabort = () => reject(new DOMException("\u5DF2\u53D6\u6D88\u4E0A\u4F20\u3002", "AbortError"));
    request.onloadend = () => signal.removeEventListener("abort", abort);
    signal.addEventListener("abort", abort, { once: true });
    request.send(file);
  });
}
var meetingApi = {
  importAudio,
  config: (signal) => call("config", { signal }),
  reportModels: (signal) => call("report-models", { signal }),
  serviceSettings: (settings) => call("service-settings", json(settings)),
  settings: (preferences) => call("settings", json(preferences)),
  models: () => call("models", { method: "POST" }),
  profile: (name, audio) => call("profile", { method: "POST", body: audio }, { name }),
  removeProfile: (id) => call("remove-profile", { method: "POST" }, { id }),
  archives: (signal) => call("archives", { signal }),
  recording: (id, signal) => call("recording", { signal }, { id }),
  start: (sessionId, signal) => call(
    "start",
    json({ sessionId, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }, signal)
  ),
  append: (id, index, audio, signal) => call(
    "chunk",
    { method: "POST", signal, body: audio },
    { id, index: String(index) }
  ),
  finish: (id, signal) => call("finish", { method: "POST", signal }, { id }),
  finishSpeakers: (id) => call("finish", { method: "POST" }, { id, mode: "speakers" }),
  upgradeSpeakers: (id) => call("upgrade-speakers", { method: "POST" }, { id }),
  renameRecording: (id, title) => call("rename-recording", json({ title }), { id }),
  report: (id, replace = false) => call("report", { method: "POST" }, replace ? { id, replace: "1" } : { id }),
  clearRecordings: (ids) => call("clear-recordings", json({ ids })),
  rename: (id, speaker, label, remember) => call("rename-speaker", json({ label, remember }), { id, speaker })
};

// src/meeting-graphics.tsx
var import_react = require("react");
var import_jsx_runtime = require("react/jsx-runtime");
var paths = {
  plus: "M12 5v14M5 12h14",
  upload: "M12 16V3m-5 5 5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3",
  folder: "M2.5 7V5.5a2 2 0 0 1 2-2H9L11.5 6H19a2 2 0 0 1 2 2v1M2.5 9H21a1 1 0 0 1 1 1l-1.6 9a2 2 0 0 1-2 1.5H5A2.5 2.5 0 0 1 2.5 18V7",
  archive: "M4 10v9a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-9M3 4h18v5H3zM10 13h4",
  calendar: "M4 10h16M8 3v4m8-4v4M5.5 5h13A1.5 1.5 0 0 1 20 6.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19.5v-13A1.5 1.5 0 0 1 5.5 5",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 6.8V12l3.4 2",
  manage: "m3 6 1.5 1.5L7.5 4M11 6h10M3 13l1.5 1.5 3-3.5M11 13h10M3 20l1.5 1.5 3-3.5M11 20h10",
  close: "M6 6l12 12M18 6 6 18",
  wave: "M2 10v4m4-8v12m4-16v20m4-14v8m4-11v14m4-9v4",
  mic: "M9 6a3 3 0 1 1 6 0v6a3 3 0 0 1-6 0V6M5 11v1a7 7 0 0 0 14 0v-1M12 19v3M9 22h6",
  fileAudio: "M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10l-7-7ZM13 3v7h7M8 14v2m4-4v6m4-4v2",
  sparkle: "M10 4.7c1.1 6.5 2.6 8 8 9-5.4 1-6.9 2.5-8 8-1.1-5.5-2.6-7-8-8 5.4-1 6.9-2.5 8-9ZM19 2v6M16 5h6",
  document: "M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-6-6ZM14 3v6h6M8 13h8m-8 4h5",
  sliders: "M3 7h3m6 0h9M3 17h9m6 0h3M12 7a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM18 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z",
  model: "m12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5",
  people: "M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12.5 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM16 3.5a4 4 0 0 1 0 7.5M18 14.5a5 5 0 0 1 4 5V21",
  refresh: "M20 10a8 8 0 0 0-14-3L3.6 10m0-6v6h6M4 14a8 8 0 0 0 14 3l2.4-3m0 6v-6h-6",
  check: "M4 12l5 5L20 6",
  quote: "M4 7h6v6c0 3-2 5-5 5M4 7v6h6M14 7h6v6c0 3-2 5-5 5M14 7v6h6",
  chat: "M5 4h14a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H9l-6 3V6a2 2 0 0 1 2-2ZM7 9h10M7 13h7",
  back: "M20 12H4m7-7-7 7 7 7"
};
function Icon({ name, size = 16 }) {
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
    "svg",
    {
      "aria-hidden": "true",
      className: "meeting-icon",
      width: size,
      height: size,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "1.8",
      strokeLinecap: "round",
      strokeLinejoin: "round",
      children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: paths[name] })
    }
  );
}
var ribbon = Array.from({ length: 39 }, (_, i) => {
  const t = i / 38;
  return `M0 96 C62 96 86 ${96 - t * 37} 126 ${96 - t * 37}
    C181 ${96 - t * 37} 184 ${143 - t * 25} ${229 - t * 22} ${143 - t * 25}
    C${297 - t * 47} ${143 - t * 25} ${289 + t * 94} ${15 + t * 141} ${354 + t * 78} ${15 + t * 141}
    C${412 + t * 84} ${15 + t * 141} ${423 + t * 31} ${156 - t * 124} ${480 + t * 26} ${156 - t * 124}
    C${537 + t * 27} ${156 - t * 124} 553 ${76 + t * 22} 640 96`;
});
function SoundRibbon() {
  const id = (0, import_react.useId)();
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("svg", { className: "meeting-ribbon", "aria-hidden": "true", viewBox: "0 0 640 192", preserveAspectRatio: "none", children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("defs", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("linearGradient", { id, children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("stop", { stopColor: "#48a6fa", stopOpacity: "0" }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("stop", { offset: ".27", stopColor: "#398cf9" }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("stop", { offset: ".55", stopColor: "#4e56f6" }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("stop", { offset: ".75", stopColor: "#9661ee" }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("stop", { offset: ".9", stopColor: "#fc7c90" }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("stop", { offset: "1", stopColor: "#fca476", stopOpacity: "0" })
    ] }) }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("g", { fill: "none", stroke: `url(#${id})`, strokeWidth: "1.1", strokeOpacity: ".69", children: ribbon.map((curve, index) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: curve }, index)) })
  ] });
}

// src/panel-style.ts
var panelStyle = `
  :is(.dsh-meeting-anywhere-management, .dsh-meeting-anywhere-panel) {
    --meeting-canvas: light-dark(#f6f8fc, #12141b);
    --meeting-surface: light-dark(#fff, #1c1f28);
    --meeting-subtle: light-dark(#f7f8fb, #242834);
    --meeting-border: light-dark(#e1e5ed, #343945);
    --meeting-hairline: light-dark(#edf0f5, #2d313d);
    --meeting-text: light-dark(#182039, #eff1fb);
    --meeting-muted: light-dark(#626c83, #afb8ce);
    --meeting-accent: light-dark(#3f54c9, #acbbff);
    --meeting-accent-soft: light-dark(#edf1ff, #2b3455);
    --meeting-fill: light-dark(#4059e2, #aab8ff);
    --meeting-on-fill: light-dark(#fff, #151c40);
    --meeting-attention: light-dark(#94551a, #f4ca8d);
    --meeting-attention-soft: light-dark(#fff4df, #422e1b);
    --meeting-progress: light-dark(#225abc, #a9ceff);
    --meeting-progress-soft: light-dark(#eaf3ff, #253959);
    --meeting-danger: light-dark(#ba3b48, #ffacb1);
    --meeting-danger-soft: light-dark(#ffedf0, #4c282f);
    --meeting-ok: light-dark(#11765b, #79ddb9);
    --meeting-ok-soft: light-dark(#e7f8f1, #183d35);
    --meeting-shadow: 0 2px 4px light-dark(#17265604, #0001), 0 6px 24px light-dark(#27356804, #0001);
    --meeting-radius: 9px;
    color: var(--meeting-text);
    font-size: 13px;
    line-height: 1.55;
  }
  :is(.dsh-meeting-anywhere-management, .dsh-meeting-anywhere-panel) :where(button, select, input:not([type="checkbox"]), textarea, .meeting-link-button) {
    box-sizing: border-box;
    max-width: 100%;
    min-height: 35px;
    padding: 6px 12px;
    border: 1px solid var(--meeting-border);
    border-radius: var(--meeting-radius);
    background-color: var(--meeting-surface);
    color: inherit;
    font: inherit;
    min-width: 0;
  }
  :is(.dsh-meeting-anywhere-management, .dsh-meeting-anywhere-panel) :where(button, .meeting-link-button) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    font-weight: 550;
    text-align: center;
    transition: background-color 150ms ease, border-color 150ms ease;
    cursor: pointer;
  }
  :is(.dsh-meeting-anywhere-management, .dsh-meeting-anywhere-panel) :where(button:enabled, .meeting-link-button):hover {
    background-color: var(--meeting-subtle);
    border-color: var(--meeting-muted);
  }
  :is(.dsh-meeting-anywhere-management, .dsh-meeting-anywhere-panel) :is(button, select, input):disabled {
    opacity: 0.53;
    cursor: default;
  }
  :is(.dsh-meeting-anywhere-management, .dsh-meeting-anywhere-panel) :is(button, a, select, input, textarea, summary):focus-visible {
    outline: 2px solid var(--meeting-accent);
    outline-offset: 2px;
  }
  :is(.dsh-meeting-anywhere-management, .dsh-meeting-anywhere-panel) a { color: var(--meeting-accent); }
  :is(.dsh-meeting-anywhere-management, .dsh-meeting-anywhere-panel) .meeting-link-button { text-decoration: none; }
  :is(.dsh-meeting-anywhere-management, .dsh-meeting-anywhere-panel) .meeting-primary {
    border-color: var(--meeting-fill);
    background-color: var(--meeting-fill);
    color: var(--meeting-on-fill);
  }
  :is(.dsh-meeting-anywhere-management, .dsh-meeting-anywhere-panel) .meeting-primary:enabled:hover {
    border-color: var(--meeting-fill);
    background-color: color-mix(in srgb, var(--meeting-fill), var(--meeting-on-fill) 12%);
  }
  :is(.dsh-meeting-anywhere-management, .dsh-meeting-anywhere-panel) p { margin: 0; overflow-wrap: anywhere; }
  :is(.dsh-meeting-anywhere-management, .dsh-meeting-anywhere-panel) .meeting-issue {
    padding: 9px 12px;
    border-radius: var(--meeting-radius);
    background: var(--meeting-danger-soft);
    color: var(--meeting-danger);
  }

  .dsh-meeting-anywhere-management {
    box-sizing: border-box;
    width: 100%;
    height: 100%;
    min-width: 0;
    overflow: auto;
    container: meeting-page / inline-size;
    background: var(--meeting-canvas);
    text-align: start;
  }
  .meeting-icon { flex: none; vertical-align: middle; }
  .meeting-shell {
    --meeting-inset: 22px;
    box-sizing: border-box;
    max-width: 1280px;
    margin-inline: auto;
    padding: clamp(16px, 3.4cqi, 44px);
    display: grid;
    gap: 22px;
  }
  .meeting-shell > *, .meeting-page-card > * { min-width: 0; }
  .meeting-shell [hidden] { display: none; }
  .meeting-hero:not([hidden]) {
    position: relative;
    isolation: isolate;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-items: center;
    padding-block: 7px 8px;
    gap: 12px;
  }
  .meeting-ribbon {
    position: absolute;
    z-index: -1;
    pointer-events: none;
    top: -8px;
    right: -1%;
    width: 57%;
    height: 172px;
    filter: drop-shadow(0 5px 13px #5866ee16);
  }
  .meeting-hero h1, .meeting-recording-heading h1 {
    margin: 0;
    color: var(--meeting-text);
    font-size: clamp(30px, 3.7cqi, 46px);
    line-height: 1.12;
    font-weight: 660;
    letter-spacing: -.036em;
    overflow-wrap: anywhere;
  }
  .meeting-library-info, .meeting-library-info > span, .meeting-folder summary, .meeting-meta, .meeting-meta > *,
  .meeting-timestamp > span, .meeting-person, .meeting-section-title {
    display: flex;
    align-items: center;
    gap: 7px;
  }
  .meeting-library-info { flex-wrap: wrap; gap: 6px 19px; color: var(--meeting-muted); font-variant-numeric: tabular-nums; }
  .meeting-folder { min-width: 0; }
  .meeting-folder summary { width: fit-content; list-style: none; cursor: pointer; }
  .meeting-folder summary::-webkit-details-marker { display: none; }
  .meeting-folder summary::after {
    content: '';
    width: 5px;
    height: 5px;
    border: solid currentColor;
    border-width: 0 1px 1px 0;
    transform: rotate(45deg);
    margin-bottom: 3px;
  }
  .meeting-folder summary:hover, .meeting-folder[open] summary { color: var(--meeting-accent); }
  .meeting-folder[open] { flex-basis: 100%; }
  .meeting-folder p {
    width: fit-content;
    max-width: 100%;
    user-select: text;
    margin-top: 7px;
    background-color: var(--meeting-surface);
    padding: 6px 10px;
    border-radius: var(--meeting-radius);
    font-size: 12px;
  }
  .meeting-shell .meeting-hero-actions { margin-top: 11px; gap: 10px; }
  .dsh-meeting-anywhere-management .meeting-hero-actions > button {
    min-height: 40px;
    padding-inline: 16px;
    gap: 7px;
    font-size: 14px;
    box-shadow: 0 2px 4px light-dark(#21356808, #0002);
  }
  .dsh-meeting-anywhere-management .meeting-hero-actions > .meeting-main-button {
    box-shadow: 0 3px 8px light-dark(#334ee82e, #0003);
  }
  .dsh-meeting-anywhere-management .meeting-hero-actions > .meeting-settings-shortcut { padding-inline: 10px; }

  .meeting-library-layout:not([hidden]), .meeting-recording-detail, .meeting-sidebar, .meeting-reading,
  .meeting-detail-layout, .meeting-participants {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-items: start;
    gap: 18px;
    min-width: 0;
  }
  .meeting-sidebar { scroll-margin-top: 16px; }
  .meeting-participants:empty { display: none; }
  .meeting-page-card {
    box-sizing: border-box;
    display: grid;
    gap: 14px;
    min-width: 0;
    padding: var(--meeting-inset);
    background: var(--meeting-surface);
    border: 1px solid var(--meeting-border);
    border-radius: 16px;
    box-shadow: var(--meeting-shadow);
  }
  .meeting-section-title {
    margin: 0;
    color: var(--meeting-text);
    gap: 9px;
    font-size: 17px;
    font-weight: 650;
    line-height: 1.3;
    letter-spacing: -.024em;
  }
  .meeting-section-title .meeting-icon { color: var(--meeting-accent); }
  .meeting-page-row, .meeting-page-controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .meeting-page-row { justify-content: space-between; gap: 10px 14px; }
  .meeting-field { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; min-width: 0; }
  .meeting-field > span, .meeting-date-field { font-weight: 600; }
  .dsh-meeting-anywhere-management .meeting-field :is(select, input) { min-width: 0; width: 100%; }
  .dsh-meeting-anywhere-management select {
    text-overflow: ellipsis;
    cursor: pointer;
    padding-inline: 9px;
  }
  .dsh-meeting-anywhere-management input[type="checkbox"]:enabled {
    accent-color: var(--meeting-fill);
    cursor: pointer;
  }
  .dsh-meeting-anywhere-management input[role="switch"] {
    appearance: none;
    box-sizing: border-box;
    flex: none;
    position: relative;
    width: 36px;
    height: 20px;
    margin: 0;
    border: 1px solid transparent;
    border-radius: 12px;
    background: light-dark(#b8c0ce, #575e71);
  }
  .dsh-meeting-anywhere-management input[role="switch"]::before {
    content: '';
    position: absolute;
    inset: 2px auto auto 2px;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: #fff;
    box-shadow: 0 1px 3px #16275430;
    transition: transform 150ms ease;
  }
  .dsh-meeting-anywhere-management input[role="switch"]:checked {
    border-color: var(--meeting-fill);
    background: var(--meeting-fill);
  }
  .dsh-meeting-anywhere-management input[role="switch"]:checked::before { transform: translateX(16px); background: var(--meeting-on-fill); }
  .meeting-status {
    --meeting-status-ink: var(--meeting-muted);
    --meeting-status-bg: var(--meeting-subtle);
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: 5px;
    width: fit-content;
    padding: 3px 8px;
    border-radius: 999px;
    background: var(--meeting-status-bg);
    color: var(--meeting-status-ink);
    font-size: 12px;
    font-weight: 500;
    line-height: 1.5;
  }
  .meeting-status::before {
    content: '';
    flex: none;
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: currentColor;
  }
  .meeting-status[data-status="ready"] {
    --meeting-status-ink: var(--meeting-ok);
    --meeting-status-bg: var(--meeting-ok-soft);
  }
  .meeting-status[data-status="processing"] {
    --meeting-status-ink: var(--meeting-progress);
    --meeting-status-bg: var(--meeting-progress-soft);
  }
  .meeting-status[data-status="recording"] {
    --meeting-status-ink: var(--meeting-danger);
    --meeting-status-bg: var(--meeting-danger-soft);
  }
  .meeting-status[data-status="error"] {
    --meeting-status-ink: var(--meeting-attention);
    --meeting-status-bg: var(--meeting-attention-soft);
  }
  .meeting-feedback {
    padding: 10px 12px;
    border: 1px solid var(--meeting-border);
    border-radius: var(--meeting-radius);
    background: var(--meeting-subtle);
    color: var(--meeting-muted);
  }

  .meeting-archive-card { display: block; position: relative; padding: 0; container: meeting-archive / inline-size; }
  :is(.meeting-archive-summary, .meeting-enroll summary, .meeting-timeline summary) {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    list-style: none;
    cursor: pointer;
  }
  :is(.meeting-archive-summary, .meeting-enroll summary, .meeting-timeline summary)::-webkit-details-marker { display: none; }
  :is(.meeting-archive-summary, .meeting-enroll summary, .meeting-timeline summary)::after {
    content: '';
    flex: none;
    width: 6px;
    height: 6px;
    margin: 0 3px 3px;
    color: var(--meeting-muted);
    border: solid currentColor;
    border-width: 0 1.5px 1.5px 0;
    transform: rotate(45deg);
  }
  .dsh-meeting-anywhere-management details[open] > summary::after { margin-block: 3px 0; transform: rotate(225deg); }
  .meeting-archive-card .meeting-archive-summary {
    min-height: 32px;
    justify-content: start;
    padding: 17px var(--meeting-inset);
    border-radius: 16px;
    box-sizing: content-box;
  }
  .meeting-archive-card[open] > .meeting-archive-summary {
    border-radius: 16px 16px 0 0;
    border-bottom: 1px solid var(--meeting-hairline);
  }
  .meeting-archive-body {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    padding: 0 var(--meeting-inset) 12px;
  }
  .meeting-archive-toolbar {
    position: absolute;
    top: 17px;
    right: var(--meeting-inset);
  }
  .meeting-date-field, .dsh-meeting-anywhere-management .meeting-archive-toolbar button {
    position: relative;
    display: inline-flex;
    align-items: center;
    min-height: 32px;
    border: 1px solid var(--meeting-border);
    border-radius: 8px;
    padding: 4px 10px;
    box-sizing: border-box;
    gap: 6px;
    color: var(--meeting-muted);
    font-size: 12px;
    font-weight: 500;
  }
  .meeting-date-field span { display: flex; align-items: center; gap: 6px; }
  .dsh-meeting-anywhere-management .meeting-date-field input {
    position: absolute;
    inset: 0;
    width: 100%;
    min-height: 100%;
    height: 100%;
    padding: 0;
    opacity: 0;
    cursor: pointer;
  }
  .meeting-date-field[data-filtered="false"] input:not(:focus-visible)::-webkit-calendar-picker-indicator {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    padding: 0;
    cursor: pointer;
  }
  .meeting-date-field:is([data-filtered="true"], :focus-within) > span { display: none; }
  .dsh-meeting-anywhere-management .meeting-date-field:is([data-filtered="true"], :focus-within) input {
    position: static;
    width: 114px;
    height: 22px;
    min-height: 22px;
    opacity: 1;
    background: transparent;
    border: 0;
    outline: none;
    font-variant-numeric: tabular-nums;
  }
  .meeting-date-field:focus-within { outline: 2px solid var(--meeting-accent); outline-offset: 2px; }
  .meeting-date-field:hover { border-color: var(--meeting-muted); }
  .dsh-meeting-anywhere-management .meeting-archive-toolbar .meeting-clear-date { padding: 0 6px; margin-inline-start: -5px; }
  .dsh-meeting-anywhere-management .meeting-archive-toolbar button[aria-expanded="true"] {
    border-color: var(--meeting-accent);
    background-color: var(--meeting-accent-soft);
    color: var(--meeting-accent);
  }
  .meeting-import-error, .meeting-import { flex: 1 0 100%; min-width: 0; }
  .meeting-import {
    display: grid;
    gap: 7px;
    padding: 16px;
    background: var(--meeting-surface);
    box-sizing: border-box;
    border: 1px solid var(--meeting-border);
    border-radius: var(--meeting-radius);
  }
  .meeting-import p { margin: 0; color: var(--meeting-muted); }
  .meeting-import .meeting-issue { color: var(--meeting-danger); }
  .meeting-import-name { overflow-wrap: anywhere; }
  .meeting-import progress { width: 100%; height: 7px; accent-color: var(--meeting-progress); }
  .meeting-archive-actions {
    margin-top: 12px;
    padding: 9px 10px;
    background: var(--meeting-subtle);
    border: 1px solid var(--meeting-border);
    border-radius: var(--meeting-radius);
  }
  .dsh-meeting-anywhere-management .meeting-danger {
    background-color: var(--meeting-danger-soft);
    color: var(--meeting-danger);
  }
  .dsh-meeting-anywhere-management .meeting-danger:enabled:hover { border-color: var(--meeting-danger); }
  .meeting-clear-confirmation {
    display: grid;
    gap: 8px;
    padding: 12px;
    border: 1px solid color-mix(in srgb, var(--meeting-danger), var(--meeting-border) 58%);
    border-radius: var(--meeting-radius);
    background: var(--meeting-danger-soft);
    color: var(--meeting-danger);
  }
  .meeting-archive-list, .meeting-archive-list > div { min-width: 0; }
  .meeting-archive-list { display: grid; grid-template-columns: minmax(0, 1fr); }
  .meeting-archive-list h3 {
    margin: 15px 0 2px;
    color: var(--meeting-muted);
    font-size: 12px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .meeting-empty {
    display: grid;
    place-items: center;
    align-content: center;
    gap: 8px;
    min-height: 275px;
    padding: 14px;
    color: var(--meeting-muted);
    text-align: center;
  }
  .meeting-empty strong { font-size: 16px; color: var(--meeting-text); }
  .meeting-empty .meeting-wave-mark { width: 54px; height: 54px; margin-bottom: 6px; border-radius: 17px; }
  .meeting-archive-row {
    display: flex;
    align-items: center;
    gap: 14px;
    margin: 0 -10px;
    padding: 4px 10px;
    border-radius: 10px;
    transition: background-color 140ms ease;
  }
  .meeting-archive-list > div + div:has(> .meeting-archive-row:first-child) {
    border-top: 1px solid var(--meeting-hairline);
  }
  .meeting-archive-row:hover { background-color: var(--meeting-subtle); }
  .meeting-archive-row:has(input:checked) { background-color: var(--meeting-accent-soft); }
  .meeting-archive-row > input { flex: none; margin: 0; width: 16px; height: 16px; }
  .dsh-meeting-anywhere-management .meeting-archive-title {
    flex: 1;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 6px 13px;
    padding: 13px 0;
    border: 0;
    background: transparent;
    text-align: start;
  }
  .dsh-meeting-anywhere-management .meeting-archive-title:hover { background: transparent; }
  .meeting-wave-mark, .meeting-avatar {
    display: grid;
    place-items: center;
    flex: none;
    width: 41px;
    height: 41px;
    border-radius: 12px;
    background: var(--meeting-accent-soft);
    color: var(--meeting-accent);
  }
  .meeting-wave-mark[data-source="upload"], .meeting-avatar[data-tone="1"] {
    background: light-dark(#f3eefe, #392d51);
    color: light-dark(#7b4ac4, #d5afff);
  }
  .meeting-archive-label { min-width: 0; display: grid; gap: 3px; }
  .meeting-archive-label strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 15px;
    font-weight: 600;
  }
  .meeting-archive-title:hover strong { color: var(--meeting-accent); }
  .meeting-meta { flex-wrap: wrap; gap: 1px 12px; font-size: 12px; font-weight: 450; color: var(--meeting-muted); font-variant-numeric: tabular-nums; }
  .meeting-meta > span { gap: 4px; }
  .dsh-meeting-anywhere-management .meeting-report-button {
    flex: none;
    min-height: 32px;
    padding: 5px 10px;
    border-color: transparent;
    border-radius: 8px;
    background: var(--meeting-accent-soft);
    color: var(--meeting-accent);
    font-size: 12px;
    gap: 5px;
    white-space: nowrap;
  }
  .dsh-meeting-anywhere-management .meeting-report-button[data-ready="true"] {
    border-color: var(--meeting-border);
    background: var(--meeting-surface);
    color: var(--meeting-text);
  }
  .dsh-meeting-anywhere-management .meeting-report-button:enabled:hover { border-color: var(--meeting-accent); color: var(--meeting-accent); }
  .dsh-meeting-anywhere-management .meeting-report-button:disabled { background: var(--meeting-subtle); color: var(--meeting-muted); }

  .meeting-settings-card { gap: 15px; }
  .meeting-settings-card > h2 { margin-bottom: 2px; }
  .meeting-setting {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 6px;
    justify-items: start;
    min-width: 0;
  }
  .meeting-setting > .meeting-field, .meeting-setting > select, .meeting-setting > .meeting-page-row, .meeting-enroll { width: 100%; }
  .meeting-setting h3, .meeting-speaker h3 { margin: 0; font-size: 13px; font-weight: 600; }
  .meeting-setting p, .meeting-speaker p { color: var(--meeting-muted); font-size: 12px; }
  .meeting-model-setting { position: relative; }
  .dsh-meeting-anywhere-management .meeting-refresh {
    position: absolute;
    top: -4px;
    right: 0;
    color: var(--meeting-muted);
    min-height: 26px;
    padding: 4px;
    border: 0;
  }
  .meeting-enroll { box-sizing: border-box; border: 1px solid var(--meeting-border); border-radius: var(--meeting-radius); }
  .meeting-enroll > summary { padding: 7px 9px; border-radius: var(--meeting-radius); color: var(--meeting-accent); font-weight: 600; }
  .meeting-enroll form { display: grid; gap: 8px; padding: 9px; border-top: 1px solid var(--meeting-border); }
  .meeting-enroll form :is(input, button) { min-width: 0; }
  .dsh-meeting-anywhere-management input::file-selector-button {
    margin-inline-end: 7px;
    padding: 4px 6px;
    border: 1px solid var(--meeting-border);
    border-radius: 5px;
    background: var(--meeting-subtle);
    color: inherit;
    font: inherit;
  }
  .meeting-profiles {
    margin: 0;
    padding: 0;
    width: 100%;
    list-style: none;
    display: grid;
    gap: 5px;
  }
  .meeting-profiles li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    padding: 4px 5px 4px 9px;
    border-radius: 8px;
    background: var(--meeting-subtle);
  }
  .meeting-profiles li span { min-width: 0; overflow-wrap: anywhere; }
  .meeting-profiles li span:nth-child(2) { margin-right: auto; }
  .dsh-meeting-anywhere-management .meeting-profiles button { min-height: 27px; padding: 3px 7px; border-radius: 6px; font-size: 11px; }

  .meeting-recording-heading { display: grid; gap: 12px; }
  .meeting-recording-heading h1 { font-size: clamp(25px, 3.2cqi, 38px); letter-spacing: -.025em; outline: none; }
  .dsh-meeting-anywhere-management .meeting-back-button {
    background: transparent;
    border-color: transparent;
    margin-inline-start: -9px;
    padding-inline: 9px;
    color: var(--meeting-accent);
  }
  .meeting-timestamp {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px 10px;
    color: var(--meeting-muted);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  .meeting-timestamp time { color: var(--meeting-text); font-weight: 650; }
  .meeting-overview-actions { display: flex; flex-wrap: wrap; align-items: end; justify-content: space-between; gap: 10px 16px; }
  .meeting-rename-form { flex: 1 1 300px; max-width: 580px; align-items: end; }
  .meeting-rename-form .meeting-field { flex: 1 1 180px; }
  .meeting-downloads:empty { display: none; }
  .meeting-report .meeting-page-row { align-items: start; }
  .meeting-report .meeting-section-title { align-self: center; }
  .meeting-report .meeting-page-controls :is(button, a) { font-size: 12px; min-height: 32px; gap: 5px; padding: 4px 9px; }
  .meeting-report-text, .dsh-meeting-anywhere-management .meeting-transcript-text {
    min-width: 0;
    color: var(--meeting-text);
    font: inherit;
    font-size: 14px;
    line-height: 1.85;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    user-select: text;
  }
  .meeting-report-text { border-top: 1px solid var(--meeting-hairline); padding-top: 15px; }
  .meeting-report-text h3 { margin: 18px 0 4px; font-size: 15px; font-weight: 650; }
  .meeting-report-text h3:first-child { margin-top: 0; }
  .meeting-report-text p + p { margin-top: 4px; }
  .meeting-bullet { padding-left: 17px; position: relative; }
  .meeting-bullet::before {
    content: '';
    width: 5px;
    height: 5px;
    border-radius: 50%;
    position: absolute;
    top: .77em;
    left: 1px;
    background: var(--meeting-accent);
  }
  .dsh-meeting-anywhere-management .meeting-transcript-text { width: 100%; min-height: 210px; padding: 15px; resize: vertical; background: var(--meeting-subtle); border-color: var(--meeting-hairline); }
  .meeting-views { display: inline-flex; gap: 2px; padding: 3px; background: var(--meeting-subtle); border-radius: 9px; }
  .dsh-meeting-anywhere-management .meeting-views button {
    font-size: 12px;
    min-height: 26px;
    padding: 3px 10px;
    color: var(--meeting-muted);
    background: transparent;
    border: 0;
    border-radius: 7px;
  }
  .dsh-meeting-anywhere-management .meeting-views button[aria-pressed="true"] {
    color: var(--meeting-accent);
    background: var(--meeting-surface);
    box-shadow: 0 1px 4px light-dark(#13215b1a, #0003);
  }
  .meeting-lines {
    max-height: min(66vh, 760px);
    overflow-y: auto;
    border-top: 1px solid var(--meeting-hairline);
    user-select: text;
  }
  .meeting-lines:focus-visible { outline: 2px solid var(--meeting-accent); outline-offset: 3px; }
  .meeting-line { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 11px; margin-top: 17px; }
  .meeting-line .meeting-person { gap: 5px 12px; flex-wrap: wrap; min-height: 28px; }
  .meeting-person strong { overflow-wrap: anywhere; font-weight: 650; }
  .meeting-person > span:not(.meeting-avatar) { font-size: 12px; color: var(--meeting-muted); font-variant-numeric: tabular-nums; }
  .meeting-line p { font-size: 14px; line-height: 1.8; white-space: pre-wrap; }
  .meeting-lines > button { margin-top: 14px; width: 100%; }
  .meeting-avatar { width: 30px; height: 30px; border-radius: 50%; font-weight: 650; }
  .meeting-avatar[data-tone="-1"] { background: var(--meeting-border); color: var(--meeting-muted); }
  .meeting-avatar[data-tone="2"] { background: var(--meeting-ok-soft); color: var(--meeting-ok); }
  .meeting-avatar[data-tone="3"] { background: var(--meeting-attention-soft); color: var(--meeting-attention); }
  .meeting-person p { margin-inline-start: auto; font-variant-numeric: tabular-nums; }
  .meeting-speakers {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 255px), 1fr));
    gap: 10px;
  }
  .meeting-speaker {
    display: grid;
    align-content: start;
    gap: 8px;
    padding: 12px;
    min-width: 0;
    border: 1px solid var(--meeting-border);
    border-radius: 12px;
    background: var(--meeting-subtle);
  }
  .meeting-speaker h3 { overflow-wrap: anywhere; }
  .meeting-speaker audio { display: block; width: 100%; height: 38px; }
  .meeting-speaker .meeting-page-controls { display: grid; grid-template-columns: minmax(0, 1fr) auto; }
  .meeting-speaker .meeting-remember { grid-row: 2; grid-column: 1 / -1; font-size: 12px; }
  .meeting-remember { display: inline-flex; align-items: center; gap: 5px; color: var(--meeting-muted); }
  .meeting-timeline { display: block; }
  .meeting-timeline summary { font-size: 15px; font-weight: 650; }
  .meeting-speaker-timeline { max-height: 17em; overflow: auto; list-style: none; padding: 0; margin: 12px 0 0; }
  .meeting-speaker-timeline li { padding-block: 6px; border-bottom: 1px solid var(--meeting-border); overflow-wrap: anywhere; }
  .meeting-speaker-timeline span { color: var(--meeting-muted); font-variant-numeric: tabular-nums; margin-inline-end: 7px; }

  .dsh-meeting-anywhere-panel {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    box-sizing: border-box;
    width: calc(100% - 2 * var(--dsh-composer-side-clearance, 16px));
    max-width: var(--dsh-composer-card-max-width, 780px);
    min-width: 0;
    margin: 0 auto 4px;
  }
  .dsh-meeting-anywhere-panel :is(button, select) { min-height: 31px; padding-block: 4px; }
  .dsh-meeting-anywhere-panel .meeting-toggle {
    border-radius: 999px;
    border-color: var(--meeting-border);
    background-color: var(--meeting-subtle);
  }
  .dsh-meeting-anywhere-panel .meeting-toggle[aria-expanded="true"] {
    background-color: var(--meeting-accent-soft);
    color: var(--meeting-accent);
  }
  .dsh-meeting-anywhere-panel .meeting-indicator {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    color: var(--meeting-danger);
    background: currentColor;
    box-shadow: 0 0 0 3px var(--meeting-danger-soft);
  }
  .dsh-meeting-anywhere-panel .meeting-card {
    display: grid;
    gap: 10px;
    flex: 1 0 100%;
    order: 1;
    min-width: 0;
    box-sizing: border-box;
    padding: 13px;
    border: 1px solid var(--meeting-border);
    border-radius: 13px;
    background: var(--meeting-surface);
  }
  .dsh-meeting-anywhere-panel .meeting-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; }
  .dsh-meeting-anywhere-panel .meeting-toolbar select { min-width: 0; }
  .dsh-meeting-anywhere-panel .meeting-helper { color: var(--meeting-muted); }
  .dsh-meeting-anywhere-panel .meeting-stop {
    color: var(--meeting-danger);
    background-color: var(--meeting-danger-soft);
  }
  .dsh-meeting-anywhere-panel textarea {
    width: 100%;
    min-height: 7em;
    max-height: min(16em, 32vh);
    background: var(--meeting-subtle);
    resize: vertical;
  }
  @container meeting-page (min-width: 870px) {
    .meeting-library-layout:not([hidden]) { grid-template-columns: minmax(0, 1fr) clamp(290px, 29cqi, 350px); gap: 22px; }
    .meeting-detail-layout[data-transcribed="true"]:has(.meeting-participants:not(:empty)) {
      grid-template-columns: minmax(0, 1fr) clamp(325px, 31cqi, 372px);
    }
    .dsh-meeting-anywhere-management .meeting-settings-shortcut { display: none; }
  }
  @container meeting-page (min-width: 610px) and (max-width: 869px) {
    .meeting-sidebar { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  @container meeting-page (max-width: 760px) {
    .meeting-ribbon { width: 43%; height: 130px; top: 4px; }
    .meeting-shell { --meeting-inset: 17px; }
  }
  @container meeting-page (max-width: 620px) {
    .meeting-ribbon { right: -1%; width: 37%; height: 65px; top: -7px; }
    .meeting-hero:not([hidden]) { gap: 9px; }
    .meeting-library-info { font-size: 12px; gap: 6px 12px; }
    .meeting-hero-actions > .meeting-settings-shortcut { margin-inline-start: auto; }
    .meeting-shell { gap: 15px; }
  }
  @container meeting-page (max-width: 470px) {
    .meeting-hero h1 { font-size: clamp(24px, 7.5cqi, 32px); }
    .meeting-ribbon { width: 29%; height: 53px; top: -5px; }
    .meeting-shell { --meeting-inset: 16px; }
    .dsh-meeting-anywhere-management .meeting-hero-actions > button { font-size: 13px; padding-inline: 10px; gap: 5px; min-height: 36px; }
    .meeting-shell .meeting-hero-actions { gap: 7px; margin-top: 8px; }
    .meeting-settings-card { gap: 13px; }
    .meeting-speaker { padding: 10px; }
    .meeting-library-info { gap: 6px 11px; }
  }
  @container meeting-page (max-width: 350px) {
    .meeting-ribbon { display: none; }
    .dsh-meeting-anywhere-management .meeting-hero-actions > button { padding-inline: 8px; }
  }
  @container meeting-archive (max-width: 550px) {
    .meeting-archive-row { gap: 8px; }
    .dsh-meeting-anywhere-management .meeting-archive-title { grid-template-columns: auto minmax(0, 1fr); gap: 5px 10px; }
    .meeting-archive-title .meeting-wave-mark { grid-row: span 2; }
    .meeting-archive-title .meeting-status { grid-column: 2; font-size: 11px; padding: 0; background: transparent; }
    .meeting-meta { gap: 2px 7px; }
  }
  @container meeting-archive (max-width: 445px) {
    .meeting-archive-card .meeting-archive-summary { padding-block: 12px; }
    .meeting-archive-toolbar { position: static; margin-top: 13px; }
    .meeting-archive-body { gap: 9px; }
    .meeting-archive-row:has(> input) .meeting-wave-mark { display: none; }
    .dsh-meeting-anywhere-management .meeting-archive-row:has(> input) .meeting-archive-title { grid-template-columns: minmax(0, 1fr); }
    .meeting-archive-row:has(> input) .meeting-status { grid-column: 1; }
    .dsh-meeting-anywhere-management .meeting-archive-title { gap: 4px 7px; }
    .meeting-archive-label strong {
      font-size: 14px;
      display: -webkit-box;
      white-space: normal;
      overflow-wrap: anywhere;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
    }
    .meeting-archive-title .meeting-wave-mark { width: 32px; height: 32px; border-radius: 9px; }
    .dsh-meeting-anywhere-management .meeting-report-button { padding-inline: 7px; font-size: 11px; gap: 4px; }
  }
  @container meeting-archive (max-width: 345px) {
    .dsh-meeting-anywhere-management .meeting-archive-title { grid-template-columns: minmax(0, 1fr); }
    .meeting-archive-title .meeting-wave-mark { display: none; }
    .meeting-archive-title .meeting-status { grid-column: 1; }
    .meeting-report-button .meeting-icon { display: none; }
    .meeting-date-field, .dsh-meeting-anywhere-management .meeting-archive-toolbar button { padding-inline: 7px; }
  }
  @media (prefers-reduced-motion: reduce) {
    .meeting-archive-row { transition: none; }
    :is(.dsh-meeting-anywhere-management, .dsh-meeting-anywhere-panel) :is(button, a, input)::before,
    :is(.dsh-meeting-anywhere-management, .dsh-meeting-anywhere-panel) :is(button, a) { transition: none; }
  }
  @media (forced-colors: active) {
    .dsh-meeting-anywhere-management input[role="switch"] { appearance: auto; width: auto; height: auto; }
    .dsh-meeting-anywhere-management input[role="switch"]::before { display: none; }
  }
`;

// src/microphone.ts
var PROCESSOR = "dsh-meeting-anywhere-microphone";
var workletSource = `
  class MicrophoneProcessor extends AudioWorkletProcessor {
    constructor() {
      super()
      this.capacity = ${SAMPLE_RATE * SEGMENT_SECONDS}
      this.samples = new DataView(new ArrayBuffer(this.capacity * ${BYTES_PER_FRAME}))
      this.used = 0
      this.done = false
      this.port.onmessage = () => this.finish()
    }

    sendSegment() {
      if (this.used === 0) return
      const data = this.used === this.capacity
        ? this.samples.buffer
        : this.samples.buffer.slice(0, this.used * ${BYTES_PER_FRAME})
      this.port.postMessage({ type: 'segment', data }, [data])
      this.used = 0
    }

    finish() {
      if (this.done) return
      this.done = true
      this.sendSegment()
      this.port.postMessage({ type: 'end' })
    }

    process(inputs) {
      if (this.done) return false
      const channel = inputs[0]?.[0]
      if (!channel) return true
      for (const sample of channel) {
        const value = Math.max(-1, Math.min(1, sample))
        this.samples.setInt16(this.used * ${BYTES_PER_FRAME}, value * (value < 0 ? 32768 : 32767), true)
        this.used++
        if (this.used === this.capacity) {
          this.sendSegment()
          this.samples = new DataView(new ArrayBuffer(this.capacity * ${BYTES_PER_FRAME}))
        }
      }
      return true
    }
  }
  registerProcessor('${PROCESSOR}', MicrophoneProcessor)
`;
async function openMicrophone(events, signal) {
  if (!navigator.mediaDevices?.getUserMedia || typeof AudioWorkletNode === "undefined") {
    throw new Error("\u6B64\u9875\u9762\u65E0\u6CD5\u8BBF\u95EE\u9EA6\u514B\u98CE\u3002\u8BF7\u4F7F\u7528 DSH \u684C\u9762\u7AEF\u3001localhost \u6216 HTTPS\u3002");
  }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
  } catch (error) {
    if (error instanceof DOMException && error.name === "NotAllowedError") {
      throw new Error("\u9EA6\u514B\u98CE\u6743\u9650\u672A\u5F00\u542F\u3002\u8BF7\u5728\u7CFB\u7EDF\u6216\u6D4F\u89C8\u5668\u4E2D\u5141\u8BB8 DSH \u4F7F\u7528\u9EA6\u514B\u98CE\u3002");
    }
    throw new Error("\u65E0\u6CD5\u6253\u5F00\u9EA6\u514B\u98CE\u3002\u8BF7\u786E\u8BA4\u9EA6\u514B\u98CE\u5DF2\u8FDE\u63A5\u4E14\u53EF\u7528\u3002");
  }
  const track = stream.getAudioTracks()[0];
  let context;
  let source;
  let node;
  let done = false;
  let stoppingTimer;
  let stopMessage;
  const release = () => {
    if (done) return;
    done = true;
    window.clearTimeout(stoppingTimer);
    signal.removeEventListener("abort", release);
    track?.removeEventListener("ended", onTrackEnded);
    node?.port.close();
    node?.disconnect();
    source?.disconnect();
    stream.getTracks().forEach((input) => input.stop());
    void context?.close().catch(() => {
    });
  };
  const end = (message) => {
    if (done) return;
    release();
    events.ended(message);
  };
  const stop = () => {
    if (done || stoppingTimer !== void 0) return;
    node?.port.postMessage("stop");
    stoppingTimer = window.setTimeout(() => end("\u9EA6\u514B\u98CE\u5904\u7406\u5DF2\u4E2D\u65AD\uFF0C\u5DF2\u4FDD\u7559\u6B64\u524D\u6536\u5230\u7684\u97F3\u9891\u3002"), 2e3);
  };
  const onTrackEnded = () => {
    stopMessage = "\u9EA6\u514B\u98CE\u5DF2\u65AD\u5F00\uFF0C\u5F55\u97F3\u5DF2\u505C\u6B62\u3002";
    stop();
  };
  try {
    signal.throwIfAborted();
    context = new AudioContext({ sampleRate: SAMPLE_RATE });
    if (!track || context.sampleRate !== SAMPLE_RATE) throw new Error("Recording format unavailable");
    signal.addEventListener("abort", release, { once: true });
    const moduleUrl = URL.createObjectURL(new Blob([workletSource], { type: "text/javascript" }));
    try {
      await context.audioWorklet.addModule(moduleUrl);
    } finally {
      URL.revokeObjectURL(moduleUrl);
    }
    signal.throwIfAborted();
    source = context.createMediaStreamSource(stream);
    node = new AudioWorkletNode(context, PROCESSOR, { channelCount: 1, channelCountMode: "explicit" });
    node.port.onmessage = (event) => {
      if (done) return;
      if (event.data.type === "segment") events.segment(event.data.data);
      if (event.data.type === "end") end(stopMessage);
    };
    node.onprocessorerror = () => end("\u9EA6\u514B\u98CE\u5904\u7406\u5DF2\u4E2D\u65AD\uFF0C\u5DF2\u4FDD\u7559\u6B64\u524D\u6536\u5230\u7684\u97F3\u9891\u3002");
    track.addEventListener("ended", onTrackEnded, { once: true });
    if (track.readyState === "ended") throw new Error("Microphone disconnected");
    source.connect(node).connect(context.destination);
    await context.resume();
    signal.throwIfAborted();
    return { stop };
  } catch (_) {
    release();
    signal.throwIfAborted();
    throw new Error("\u65E0\u6CD5\u542F\u52A8\u9EA6\u514B\u98CE\u5F55\u97F3\uFF0C\u8BF7\u68C0\u67E5\u97F3\u9891\u8BBE\u5907\u6216\u66F4\u6362\u6D4F\u89C8\u5668\u3002");
  }
}

// src/wave.ts
var EXPORT_PART_BYTES = 256 * 1024 * 1024;
function waveFile(chunks) {
  const size = chunks.reduce((total, chunk) => total + (chunk instanceof Blob ? chunk.size : chunk.byteLength), 0);
  return new Blob([waveHeader(size), ...chunks], { type: "audio/wav" });
}
function waveHeader(size) {
  if (size + 36 > 4294967295) throw new RangeError("WAV \u6587\u4EF6\u8FC7\u5927\uFF0C\u8BF7\u5206\u6BB5\u4E0B\u8F7D\u3002");
  const header = new ArrayBuffer(WAV_HEADER_BYTES);
  const view = new DataView(header);
  view.setUint32(0, 1380533830);
  view.setUint32(4, size + 36, true);
  view.setUint32(8, 1463899717);
  view.setUint32(12, 1718449184);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * BYTES_PER_FRAME, true);
  view.setUint16(32, BYTES_PER_FRAME, true);
  view.setUint16(34, 16, true);
  view.setUint32(36, 1684108385);
  view.setUint32(40, size, true);
  return header;
}

// src/recorder.ts
function describe(error) {
  return error instanceof Error ? error.message : "\u5F55\u97F3\u64CD\u4F5C\u5931\u8D25\uFF0C\u8BF7\u91CD\u8BD5\u3002";
}
var MeetingRecorder = class {
  constructor(api = meetingApi, capture = openMicrophone) {
    this.api = api;
    this.capture = capture;
  }
  run;
  view;
  timer;
  listeners = /* @__PURE__ */ new Set();
  snapshot = () => this.view;
  subscribe = (listener) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  publish() {
    const run = this.run;
    this.view = run && {
      phase: run.phase,
      sessionId: run.sessionId,
      id: run.id,
      live: run.live,
      speakerOnly: run.speakerOnly,
      elapsed: run.elapsed,
      pending: run.queue.length,
      error: run.error,
      notice: run.notice
    };
    for (const listener of this.listeners) listener();
  }
  async start(sessionId) {
    if (this.run && this.run.phase !== "finished" && this.run.phase !== "failed") return;
    this.run?.lifetime.abort();
    const run = {
      phase: "starting",
      sessionId,
      lifetime: new AbortController(),
      nextIndex: 0,
      queue: [],
      elapsed: 0,
      pending: 0,
      live: false,
      speakerOnly: false,
      startedAt: 0,
      pumping: false,
      ended: false
    };
    this.run = run;
    this.publish();
    const signal = run.lifetime.signal;
    try {
      run.microphone = await this.capture({
        segment: (pcm) => {
          if (signal.aborted) return;
          run.queue.push({ index: run.nextIndex++, audio: waveFile([pcm]) });
          void this.pump(run);
        },
        ended: (message) => {
          if (signal.aborted) return;
          run.ended = true;
          run.notice = message;
          run.microphone = void 0;
          clearInterval(this.timer);
          if (run.phase !== "upload-error") {
            run.phase = "stopping";
            void this.pump(run);
          }
          this.publish();
        }
      }, signal);
      signal.throwIfAborted();
      const record = await this.api.start(sessionId, AbortSignal.any([signal, AbortSignal.timeout(2e4)]));
      signal.throwIfAborted();
      run.id = record.id;
      run.live = record.live;
      run.speakerOnly = !!record.speakerOnly;
      if (run.ended) {
        void this.pump(run);
        return;
      }
      run.phase = "recording";
      run.startedAt = performance.now();
      this.timer = setInterval(() => {
        run.elapsed = (performance.now() - run.startedAt) / 1e3;
        this.publish();
      }, 500);
    } catch (error) {
      if (signal.aborted) return;
      run.lifetime.abort();
      run.queue.length = 0;
      run.phase = "failed";
      run.error = describe(error);
    }
    this.publish();
  }
  stop() {
    const run = this.run;
    if (run?.phase !== "recording") return;
    run.phase = "stopping";
    run.microphone?.stop();
    this.publish();
  }
  cancel() {
    if (this.run?.phase !== "starting") return;
    this.run.lifetime.abort();
    this.run = void 0;
    this.publish();
  }
  retrySave() {
    const run = this.run;
    if (run?.phase !== "upload-error" || !run.ended) return;
    run.phase = "stopping";
    run.error = void 0;
    void this.pump(run);
  }
  async pump(run) {
    if (!run.id || run.pumping || run.phase === "upload-error" || run.lifetime.signal.aborted) return;
    run.pumping = true;
    this.publish();
    const id = run.id;
    const operation = () => AbortSignal.any([run.lifetime.signal, AbortSignal.timeout(2e4)]);
    try {
      while (run.queue.length > 0) {
        const part = run.queue[0];
        await this.api.append(id, part.index, part.audio, operation());
        run.queue.shift();
        this.publish();
      }
      if (run.ended) {
        await this.api.finish(id, operation());
        run.phase = "finished";
      }
    } catch (error) {
      if (run.lifetime.signal.aborted) return;
      run.phase = "upload-error";
      run.error = describe(error);
      run.microphone?.stop();
    } finally {
      run.pumping = false;
      if (!run.lifetime.signal.aborted) this.publish();
    }
  }
  dispose() {
    this.run?.lifetime.abort();
    this.run = void 0;
    clearInterval(this.timer);
    this.listeners.clear();
  }
};

// src/transcript.ts
function recordingClock(record) {
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: record.timeZone,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
  }).format(new Date(record.startedAt));
}
function recordingTitle(record) {
  return record.title || `${record.day} ${recordingClock(record)}`;
}
function timeLabel(seconds) {
  const minutes = Math.floor(seconds / 60);
  const short = `${String(minutes % 60).padStart(2, "0")}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
  return minutes < 60 ? short : `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${short}`;
}
function transcriptText(recording) {
  const labels = new Map(recording.speakers.map((speaker) => [speaker.id, speaker.label]));
  return recording.transcript.filter((line) => line.text).map((line) => `[${timeLabel(line.start)}\u2013${timeLabel(line.end)}] ${labels.get(line.speaker) ?? "\u8BF4\u8BDD\u4EBA\u672A\u8BC6\u522B"}
${line.text}`).join("\n\n");
}

// src/transcript-picker.tsx
var import_react2 = require("react");
var import_jsx_runtime2 = require("react/jsx-runtime");
function TranscriptPicker({ cite }) {
  const [open, setOpen] = (0, import_react2.useState)(false);
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("button", { className: "meeting-toggle", type: "button", "aria-expanded": open, onClick: () => setOpen(!open), children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(Icon, { name: "quote" }),
      "\u5F15\u7528\u4F1A\u8BAE\u8F6C\u5199"
    ] }),
    open && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(TranscriptSelection, { cite })
  ] });
}
function TranscriptSelection({ cite }) {
  const lifetime = (0, import_react2.useRef)(null);
  const [records, setRecords] = (0, import_react2.useState)();
  const [selected, setSelected] = (0, import_react2.useState)("");
  const [busy, setBusy] = (0, import_react2.useState)(false);
  const [notice, setNotice] = (0, import_react2.useState)("");
  const [error, setError] = (0, import_react2.useState)("");
  (0, import_react2.useEffect)(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    void meetingApi.archives(controller.signal).then(
      (entries) => {
        if (!controller.signal.aborted) setRecords(entries.filter((record) => record.hasTranscript));
      },
      (cause) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "\u65E0\u6CD5\u8BFB\u53D6\u5F55\u97F3\u6863\u6848\u3002");
      }
    );
    return () => {
      controller.abort();
      lifetime.current = null;
    };
  }, []);
  async function insert(event) {
    event.preventDefault();
    const signal = lifetime.current?.signal;
    if (!selected || !signal || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const record = await meetingApi.recording(selected, signal);
      signal.throwIfAborted();
      const transcript = transcriptText(record);
      if (!transcript) throw new Error("\u8FD9\u6761\u5F55\u97F3\u6682\u65E0\u8F6C\u5199\u3002");
      if (!cite(transcript, recordingTitle(record))) throw new Error("\u5F53\u524D\u5BF9\u8BDD\u7684\u8349\u7A3F\u6682\u4E0D\u53EF\u7F16\u8F91\u3002");
      setNotice("\u5DF2\u5F15\u7528\u5230\u5F53\u524D\u8349\u7A3F\u3002");
    } catch (cause) {
      if (!signal.aborted) setError(cause instanceof Error ? cause.message : "\u65E0\u6CD5\u5F15\u7528\u4F1A\u8BAE\u8F6C\u5199\u3002");
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("section", { className: "meeting-card", "aria-label": "\u5F15\u7528\u4F1A\u8BAE\u8F6C\u5199", children: [
    records?.length ? /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("form", { className: "meeting-toolbar", onSubmit: (event) => {
      void insert(event);
    }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("select", { "aria-label": "\u9009\u62E9\u5F55\u97F3\u8F6C\u5199", value: selected, onChange: (event) => setSelected(event.target.value), children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("option", { value: "", children: "\u9009\u62E9\u5F55\u97F3\u8F6C\u5199" }),
        records.map((record) => /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("option", { value: record.id, children: [
          recordingTitle(record),
          record.title && ` \xB7 ${record.day} ${recordingClock(record)}`
        ] }, record.id))
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "submit", disabled: !selected || busy, children: busy ? "\u6B63\u5728\u5F15\u7528" : "\u5F15\u7528\u5230\u5F53\u524D\u8349\u7A3F" })
    ] }) : !error && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { role: "status", children: records ? "\u6682\u65E0\u53EF\u5F15\u7528\u7684\u8F6C\u5199\u3002" : "\u6B63\u5728\u8BFB\u53D6\u5F55\u97F3\u6863\u6848\u2026" }),
    notice && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { role: "status", children: notice }),
    error && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("p", { className: "meeting-issue", role: "alert", children: error })
  ] });
}

// src/client.tsx
var import_jsx_runtime3 = require("react/jsx-runtime");
var inject = ["sessions", "slots", "layout", "workspaces", "uiWorkspace"];
var PANEL_ID = "dsh-meeting-anywhere";
function durationText(seconds) {
  const minutes = Math.floor(seconds / 60);
  if (!minutes) return `${Math.floor(seconds)} \u79D2`;
  const hours = Math.floor(minutes / 60);
  return [hours && `${hours} \u5C0F\u65F6`, minutes % 60 && `${minutes % 60} \u5206\u949F`].filter(Boolean).join(" ");
}
function dayText(day) {
  const date = /* @__PURE__ */ new Date(day + "T00:00:00");
  const year = date.getFullYear() === (/* @__PURE__ */ new Date()).getFullYear() ? "" : `${date.getFullYear()} \u5E74 `;
  const weekday = "\u65E5\u4E00\u4E8C\u4E09\u56DB\u4E94\u516D"[date.getDay()];
  return `${year}${date.getMonth() + 1} \u6708 ${date.getDate()} \u65E5 \xB7 \u5468${weekday}`;
}
function errorText(error) {
  return error instanceof Error ? error.message : "\u4F1A\u8BAE\u64CD\u4F5C\u5931\u8D25\uFF0C\u8BF7\u91CD\u8BD5\u3002";
}
function useRecording(id, refresh = 0) {
  const [value, setValue] = (0, import_react3.useState)();
  (0, import_react3.useEffect)(() => {
    if (!id) return;
    const lifetime = new AbortController();
    let timer;
    async function load(recordId) {
      try {
        const next = await meetingApi.recording(recordId, lifetime.signal);
        if (lifetime.signal.aborted) return;
        setValue(next);
        if ((next.status === "ready" || next.status === "error") && next.report?.status !== "generating") return;
      } catch (_) {
        if (lifetime.signal.aborted) return;
      }
      timer = setTimeout(() => {
        void load(recordId);
      }, 2e3);
    }
    void load(id);
    return () => {
      lifetime.abort();
      clearTimeout(timer);
    };
  }, [id, refresh]);
  return value?.id === id ? value : void 0;
}
async function voiceSample(file) {
  if (file.size > 25 * 1024 * 1024) throw new Error("\u8BF7\u4F7F\u7528 3\u201330 \u79D2\u7684\u77ED\u97F3\u9891\u3002");
  const decoder = new AudioContext();
  try {
    const sourceAudio = await decoder.decodeAudioData(await file.arrayBuffer());
    if (sourceAudio.duration < 3 || sourceAudio.duration > 30) throw new Error("\u58F0\u7EB9\u6837\u672C\u987B\u4E3A 3\u201330 \u79D2\u7684\u5355\u4EBA\u8BB2\u8BDD\u3002");
    const output = new OfflineAudioContext(1, Math.round(sourceAudio.duration * SAMPLE_RATE), SAMPLE_RATE);
    const player = output.createBufferSource();
    player.buffer = sourceAudio;
    player.connect(output.destination);
    player.start();
    const samples = (await output.startRendering()).getChannelData(0);
    const pcm = new DataView(new ArrayBuffer(samples.length * BYTES_PER_FRAME));
    for (let i = 0; i < samples.length; i++) {
      const value = Math.max(-1, Math.min(1, samples[i]));
      pcm.setInt16(i * BYTES_PER_FRAME, value * (value < 0 ? 32768 : 32767), true);
    }
    return waveFile([pcm.buffer]);
  } finally {
    await decoder.close().catch(() => {
    });
  }
}
var statuses = { recording: "\u5F55\u97F3\u4E2D", processing: "\u5904\u7406\u4E2D", ready: "\u5DF2\u5B8C\u6210", error: "\u5F85\u5904\u7406" };
function recordingStatus(record) {
  return record.status === "ready" && record.speakerOnly ? "\u8BF4\u8BDD\u4EBA\u533A\u5206\u5B8C\u6210" : statuses[record.status];
}
function LiveSpeakerProgress({ record }) {
  const progress = record?.speakerAnalysis;
  if (!record || !progress) return null;
  const labels = record.speakers.filter((speaker) => !["unknown", "unassigned"].includes(speaker.id)).map((speaker) => speaker.label);
  const phase = {
    collecting: "\u6B63\u5728\u79EF\u7D2F\u9996\u4E2A\u5206\u6790\u7A97\u53E3",
    analyzing: "\u6B63\u5728\u540E\u53F0\u533A\u5206\u8BF4\u8BDD\u4EBA",
    waiting: "\u7B49\u5F85\u4E0B\u4E00\u6BB5\u5F55\u97F3",
    deferred: "\u540E\u53F0\u8BC6\u522B\u6682\u7F13\uFF0C\u5F55\u97F3\u7EE7\u7EED\u4FDD\u5B58"
  }[progress.state];
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("p", { className: "meeting-feedback", role: "status", children: [
    phase,
    progress.analyzedSeconds > 0 && ` \xB7 \u5DF2\u5206\u6790\u81F3 ${timeLabel(progress.analyzedSeconds)}`,
    labels.length > 0 && ` \xB7 ${labels.join("\u3001")}`
  ] });
}
function canGenerateReport(record, hasTranscript) {
  return hasTranscript && (record.status === "ready" || record.status === "error");
}
function SpeakerMark({ name, index }) {
  const initial = index < 0 ? "?" : /^说话人 (\d+)$/.exec(name)?.[1] ?? Array.from(name)[0];
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { "aria-hidden": "true", className: "meeting-avatar", "data-tone": index % 4, children: initial });
}
function ReportContent({ markdown }) {
  const lines = markdown.split(/\r?\n/);
  const start = lines[0]?.endsWith(" \xB7 \u4F1A\u8BAE\u603B\u7ED3\u62A5\u544A") && /^(录音|导入)时间 /.test(lines[2] ?? "") ? 3 : 0;
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "meeting-report-text", children: lines.slice(start).map((line, index) => {
    const text = line.trim();
    if (!text) return null;
    const heading = /^#{1,6}\s+/.exec(text);
    const item = /^[-*+]\s+/.exec(text);
    const body = text.slice((heading ?? item)?.[0].length ?? 0).split(/(\*\*[^*]+\*\*)/g).map((part, i) => i % 2 ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("strong", { children: part.slice(2, -2) }, i) : part);
    return heading ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h3", { children: body }, index) : /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: item ? "meeting-bullet" : void 0, children: body }, index);
  }) });
}
function namedSpeakers(speakers) {
  return speakers.filter((speaker) => speaker.id !== "unassigned" && (speaker.id !== "unknown" || speaker.label !== "\u8BF4\u8BDD\u4EBA\u672A\u8BC6\u522B"));
}
function TranscriptView({ record }) {
  const [plain, setPlain] = (0, import_react3.useState)(false);
  const [limit, setLimit] = (0, import_react3.useState)(100);
  const lines = (0, import_react3.useMemo)(() => record.transcript.filter((line) => line.text), [record.transcript]);
  const speakers = (0, import_react3.useMemo)(() => {
    const positions = new Map(namedSpeakers(record.speakers).map((speaker, index) => [speaker.id, index]));
    return new Map(record.speakers.map(({ id, label }) => [id, { label, index: positions.get(id) ?? -1 }]));
  }, [record.speakers]);
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("section", { className: "meeting-page-card meeting-transcript", children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-page-row", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("h2", { className: "meeting-section-title", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon, { name: "document", size: 19 }),
        "\u4F1A\u8BAE\u8F6C\u5199\u7A3F"
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-views", role: "group", "aria-label": "\u8F6C\u5199\u7A3F\u89C6\u56FE", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", "aria-pressed": !plain, onClick: () => setPlain(false), children: "\u5BF9\u8BDD" }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", "aria-pressed": plain, onClick: () => setPlain(true), children: "\u7EAF\u6587\u672C" })
      ] })
    ] }),
    plain ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("textarea", { className: "meeting-transcript-text", "aria-label": "\u4F1A\u8BAE\u8F6C\u5199\u7A3F", readOnly: true, value: transcriptText(record) }) : /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-lines", role: "region", "aria-label": "\u6309\u53D1\u8A00\u987A\u5E8F\u67E5\u770B\u8F6C\u5199", tabIndex: 0, children: [
      lines.slice(0, limit).map((line, index) => {
        const speaker = speakers.get(line.speaker);
        const label = speaker?.label ?? (line.speaker === "unassigned" ? "\u5F85\u786E\u8BA4\u8BF4\u8BDD\u4EBA" : "\u8BF4\u8BDD\u4EBA\u672A\u8BC6\u522B");
        return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-line", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(SpeakerMark, { name: label, index: speaker?.index ?? -1 }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-person", children: [
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("strong", { children: label }),
              /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { children: [
                timeLabel(line.start),
                "\u2013",
                timeLabel(line.end)
              ] })
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { children: line.text })
          ] })
        ] }, index);
      }),
      lines.length > limit && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("button", { type: "button", onClick: () => setLimit((count) => count + 100), children: [
        "\u663E\u793A\u66F4\u591A\u53D1\u8A00\uFF08\u5DF2\u663E\u793A ",
        limit,
        "/",
        lines.length,
        "\uFF09"
      ] })
    ] })
  ] });
}
function RecordingDetails({ id, refresh, activeId, busy, openSession, action }) {
  const [visibleSpeakers, setVisibleSpeakers] = (0, import_react3.useState)(24);
  const [showTimeline, setShowTimeline] = (0, import_react3.useState)(false);
  const detail = useRecording(id, refresh);
  if (!detail) return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "meeting-feedback", role: "status", children: "\u6B63\u5728\u52A0\u8F7D\u5F55\u97F3\u8BE6\u60C5\u2026" });
  const speakerLabels = new Map(detail.speakers.map((speaker) => [speaker.id, speaker.label]));
  const people = namedSpeakers(detail.speakers);
  const report = detail.report;
  const reportSessionId = report?.sessionId;
  const generating = report?.status === "generating";
  const hasTranscript = detail.transcript.some((line) => line.text.trim());
  const canGenerate = canGenerateReport(detail, hasTranscript);
  function renameSpeaker(event, speaker) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const label = String(values.get("label") ?? "");
    const remember = values.has("remember");
    void action(remember ? "\u6B63\u5728\u4FDD\u5B58\u59D3\u540D\u548C\u58F0\u7EB9" : "\u6B63\u5728\u4FDD\u5B58\u59D3\u540D", () => meetingApi.rename(id, speaker, label, remember));
  }
  function renameRecording(event) {
    event.preventDefault();
    const title = String(new FormData(event.currentTarget).get("title") ?? "");
    void action("\u6B63\u5728\u4FDD\u5B58\u5F55\u97F3\u540D\u79F0", () => meetingApi.renameRecording(id, title));
  }
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(import_jsx_runtime3.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-page-card meeting-overview", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-page-row", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("p", { className: "meeting-timestamp", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon, { name: "calendar" }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("time", { dateTime: detail.startedAt, children: [
            detail.source === "upload" && "\u5BFC\u5165\u65F6\u95F4 ",
            detail.day,
            " ",
            recordingClock(detail)
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { children: detail.timeZone }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon, { name: "clock", size: 15 }),
            timeLabel(detail.seconds)
          ] })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "meeting-status", "data-status": detail.status, role: "status", children: detail.progress ?? recordingStatus(detail) })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-overview-actions", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("form", { className: "meeting-page-controls meeting-rename-form", onSubmit: renameRecording, children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("label", { className: "meeting-field", children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { children: "\u5F55\u97F3\u540D\u79F0" }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
              "input",
              {
                name: "title",
                "aria-label": "\u5F55\u97F3\u540D\u79F0",
                placeholder: "\u6309\u5F55\u97F3\u65F6\u95F4\u663E\u793A",
                maxLength: MAX_RECORDING_TITLE,
                defaultValue: detail.title ?? "",
                disabled: detail.status === "processing"
              }
            )
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "submit", disabled: busy || detail.status === "processing", children: "\u4FDD\u5B58\u540D\u79F0" })
        ] }, detail.title ?? ""),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-page-controls meeting-downloads", children: [
          detail.audio.map((file, index) => /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("a", { className: "meeting-link-button", href: route("file", { id, name: file }), children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon, { name: "download" }),
            detail.audio.length === 1 ? "\u4E0B\u8F7D WAV" : `\u4E0B\u8F7D WAV ${index + 1}`
          ] }, file)),
          (detail.status === "ready" && !detail.speakerOnly || detail.transcript.length > 0) && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("a", { className: "meeting-link-button", href: route("file", { id, name: "transcript.txt" }), children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon, { name: "download" }),
            "\u4E0B\u8F7D\u8F6C\u5199\u7A3F"
          ] }),
          detail.canUpgradeSpeakers && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", disabled: busy || generating, onClick: () => {
            void action("\u6B63\u5728\u63D0\u4EA4\u672C\u5730\u8BF4\u8BDD\u4EBA\u533A\u5206", () => meetingApi.upgradeSpeakers(id));
          }, children: "\u91CD\u65B0\u533A\u5206\u8BF4\u8BDD\u4EBA" }),
          (detail.status === "error" || detail.status === "recording" && activeId !== id) && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", disabled: busy || generating, onClick: () => {
            void action("\u6B63\u5728\u63D0\u4EA4\u5904\u7406", () => meetingApi.finish(id));
          }, children: detail.status === "recording" ? "\u7ED3\u675F\u5E76\u5904\u7406\u5DF2\u4FDD\u5B58\u7247\u6BB5" : "\u91CD\u8BD5\u5904\u7406" }),
          detail.status === "error" && !detail.speakerOnly && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", disabled: busy || generating, onClick: () => {
            void action("\u6B63\u5728\u63D0\u4EA4\u8BF4\u8BDD\u4EBA\u533A\u5206", () => meetingApi.finishSpeakers(id));
          }, children: "\u4EC5\u533A\u5206\u8BF4\u8BDD\u4EBA" })
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(LiveSpeakerProgress, { record: detail }),
      detail.error && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "meeting-issue", children: detail.error }),
      detail.speakerWarning && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "meeting-issue", children: detail.speakerWarning })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-detail-layout", "data-transcribed": hasTranscript, children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-reading", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("section", { className: "meeting-page-card meeting-report", "aria-label": "\u4F1A\u8BAE\u603B\u7ED3\u62A5\u544A", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-page-row", children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("h2", { className: "meeting-section-title", children: [
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon, { name: "sparkle", size: 20 }),
              "\u4F1A\u8BAE\u603B\u7ED3\u62A5\u544A"
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-page-controls", children: [
              report?.markdown && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("a", { className: "meeting-link-button", href: route("file", { id, name: "report.md" }), children: [
                /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon, { name: "download", size: 15 }),
                "\u4E0B\u8F7D\u62A5\u544A"
              ] }),
              reportSessionId && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("button", { type: "button", onClick: () => openSession(reportSessionId), children: [
                /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon, { name: "chat", size: 15 }),
                "\u6253\u5F00\u603B\u7ED3\u5BF9\u8BDD"
              ] }),
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
                "button",
                {
                  className: report?.markdown ? void 0 : "meeting-primary",
                  type: "button",
                  disabled: busy || generating || !canGenerate,
                  onClick: () => {
                    void action("\u6B63\u5728\u63D0\u4EA4\u62A5\u544A\u751F\u6210", () => meetingApi.report(id, !!report?.markdown));
                  },
                  children: report?.markdown ? "\u91CD\u65B0\u751F\u6210" : report?.status === "error" ? "\u91CD\u8BD5\u751F\u6210\u62A5\u544A" : "\u751F\u6210\u603B\u7ED3\u62A5\u544A"
                }
              )
            ] })
          ] }),
          !hasTranscript && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "meeting-feedback", children: "\u751F\u6210\u62A5\u544A\u9700\u8981\u5DF2\u6709\u8F6C\u5199\u3002" }),
          generating && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "meeting-feedback", role: "status", children: "\u6B63\u5728\u751F\u6210\u603B\u7ED3\u62A5\u544A\u2026" }),
          report?.error && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "meeting-issue", role: "alert", children: report.error }),
          report?.markdown && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(ReportContent, { markdown: report.markdown })
        ] }),
        detail.transcript.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(TranscriptView, { record: detail })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-participants", children: [
        detail.speakerOnly && detail.status === "ready" && detail.speakers.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "meeting-feedback", children: "\u672A\u68C0\u6D4B\u5230\u53D1\u8A00\u3002" }),
        (detail.status === "ready" || detail.status === "error") && (people.length > 0 || speakerLabels.has("unassigned")) && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("section", { className: "meeting-page-card", "aria-label": "\u8BF4\u8BDD\u4EBA\u6807\u6CE8", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("h2", { className: "meeting-section-title", children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon, { name: "people", size: 19 }),
            "\u8BF4\u8BDD\u4EBA \xB7 ",
            people.length,
            " \u4F4D"
          ] }),
          speakerLabels.has("unassigned") && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "meeting-feedback", children: "\u90E8\u5206\u53D1\u8A00\u7684\u58F0\u7EB9\u8BC1\u636E\u4E0D\u8DB3\uFF0C\u5DF2\u6807\u4E3A\u300C\u5F85\u786E\u8BA4\u8BF4\u8BDD\u4EBA\u300D\u3002" }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "meeting-speakers", children: people.slice(0, visibleSpeakers).map((speaker, index) => /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(
            "form",
            {
              className: "meeting-speaker",
              onSubmit: (event) => renameSpeaker(event, speaker.id),
              children: [
                /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-person", children: [
                  /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(SpeakerMark, { name: speaker.label, index }),
                  /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h3", { children: speaker.label }),
                  speaker.sample && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("p", { children: [
                    timeLabel(speaker.sample.start),
                    "\u2013",
                    timeLabel(speaker.sample.end)
                  ] })
                ] }),
                speaker.sample && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
                  "audio",
                  {
                    controls: true,
                    preload: "none",
                    "aria-label": `\u8BD5\u542C ${speaker.label}`,
                    src: route("speaker-sample", { id, speaker: speaker.id })
                  }
                ),
                /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-page-controls", children: [
                  /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
                    "input",
                    {
                      name: "label",
                      "aria-label": `${speaker.label}\u7684\u59D3\u540D`,
                      placeholder: "\u8F93\u5165\u59D3\u540D",
                      defaultValue: /^说话人(?: \d+|未识别)$/.test(speaker.label) ? "" : speaker.label,
                      required: true,
                      maxLength: 60
                    }
                  ),
                  speaker.canRemember && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("label", { className: "meeting-remember", children: [
                    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("input", { name: "remember", type: "checkbox", defaultChecked: true }),
                    "\u8BB0\u4F4F\u58F0\u7EB9"
                  ] }),
                  /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { disabled: busy, type: "submit", children: "\u4FDD\u5B58\u59D3\u540D" })
                ] }),
                speaker.sample && !speaker.canRemember && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("p", { children: [
                  "\u8BB0\u4F4F\u58F0\u7EB9\u9700\u8981\u81F3\u5C11 ",
                  MIN_VOICE_SAMPLE_SECONDS,
                  " \u79D2\u5355\u4EBA\u53D1\u8A00\u3002"
                ] })
              ]
            },
            `${speaker.id}-${speaker.label}`
          )) }),
          people.length > visibleSpeakers && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("button", { type: "button", onClick: () => setVisibleSpeakers((count) => count + 24), children: [
            "\u663E\u793A\u66F4\u591A\u8BF4\u8BDD\u4EBA\uFF08\u5DF2\u663E\u793A ",
            visibleSpeakers,
            "/",
            people.length,
            "\uFF09"
          ] })
        ] }),
        !!detail.speakerTurns?.length && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("details", { className: "meeting-page-card meeting-timeline", onToggle: (event) => setShowTimeline(event.currentTarget.open), children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("summary", { children: [
            "\u53D1\u8A00\u65F6\u95F4\u7EBF \xB7 ",
            detail.speakerTurns.length,
            " \u6BB5"
          ] }),
          showTimeline && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("ul", { className: "meeting-speaker-timeline", children: detail.speakerTurns.map((turn) => /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("li", { children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { children: [
              timeLabel(turn.start),
              "\u2013",
              timeLabel(turn.end)
            ] }),
            " ",
            speakerLabels.get(turn.speaker)
          ] }, `${turn.start}-${turn.speaker}`)) })
        ] })
      ] })
    ] })
  ] });
}
function ArchiveRecording({ record, openRecording, busy, action, children }) {
  const name = recordingTitle(record);
  const report = record.report;
  const generating = report?.status === "generating";
  const canGenerate = canGenerateReport(record, record.hasTranscript);
  const needsReport = !generating && !report?.available;
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-archive-row", children: [
    children,
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("button", { type: "button", className: "meeting-archive-title", title: name, onClick: () => openRecording(record.id), children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "meeting-wave-mark", "data-source": record.source, "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon, { name: record.source === "upload" ? "fileAudio" : "wave", size: 21 }) }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { className: "meeting-archive-label", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("strong", { children: record.title || recordingClock(record) }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { className: "meeting-meta", children: [
          (record.title || record.source === "upload") && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("time", { dateTime: record.startedAt, children: [
            record.source === "upload" && "\u5BFC\u5165\u65F6\u95F4 ",
            recordingClock(record)
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon, { name: "clock", size: 13 }),
            timeLabel(record.seconds)
          ] })
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "meeting-status", "data-status": record.status, children: recordingStatus(record) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(
      "button",
      {
        type: "button",
        className: "meeting-report-button",
        "data-ready": !!report?.available,
        disabled: busy || needsReport && !canGenerate,
        title: needsReport && !canGenerate ? "\u751F\u6210\u62A5\u544A\u9700\u8981\u5DF2\u6709\u8F6C\u5199" : void 0,
        onClick: () => {
          openRecording(record.id);
          if (needsReport) void action("\u6B63\u5728\u63D0\u4EA4\u62A5\u544A\u751F\u6210", () => meetingApi.report(record.id));
        },
        children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon, { name: generating ? "clock" : report?.available ? "document" : "sparkle", size: 15 }),
          generating ? "\u67E5\u770B\u751F\u6210\u8FDB\u5EA6" : report?.available ? "\u67E5\u770B\u603B\u7ED3\u62A5\u544A" : report?.status === "error" ? "\u91CD\u8BD5\u751F\u6210\u62A5\u544A" : "\u751F\u6210\u603B\u7ED3\u62A5\u544A"
        ]
      }
    )
  ] });
}
function importRequestId() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = bytes[6] & 15 | 64;
  bytes[8] = bytes[8] & 63 | 128;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}
function asrName(config) {
  if (config?.asr?.mode !== "custom") return "DeepSeek ASR";
  try {
    return `\u81EA\u5B9A\u4E49 ASR\uFF08${new URL(config.asr.endpoint).host}\uFF09`;
  } catch {
    return "\u81EA\u5B9A\u4E49 ASR";
  }
}
function RecordingImport({ config, busy, onImported }) {
  const picker = (0, import_react3.useRef)(null);
  const transfer = (0, import_react3.useRef)(null);
  const [selection, select] = (0, import_react3.useState)();
  const [percent, setPercent] = (0, import_react3.useState)();
  const [message, setMessage] = (0, import_react3.useState)("");
  const uploading = percent !== void 0;
  (0, import_react3.useEffect)(() => () => {
    transfer.current?.abort();
    transfer.current = null;
  }, []);
  async function upload() {
    if (!selection || transfer.current) return;
    const controller = new AbortController();
    transfer.current = controller;
    setMessage("");
    setPercent(0);
    try {
      const record = await meetingApi.importAudio(selection.file, selection.metadata, controller.signal, setPercent);
      if (controller.signal.aborted) return;
      select(void 0);
      onImported(record);
    } catch (error) {
      if (transfer.current === controller) setMessage(controller.signal.aborted ? "\u5DF2\u53D6\u6D88\u4E0A\u4F20\u3002" : errorText(error));
    } finally {
      if (transfer.current === controller) {
        transfer.current = null;
        setPercent(void 0);
      }
    }
  }
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(import_jsx_runtime3.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
      "input",
      {
        type: "file",
        ref: picker,
        hidden: true,
        "aria-label": "\u9009\u62E9\u8981\u4E0A\u4F20\u7684\u5F55\u97F3\u6587\u4EF6",
        accept: "audio/*,.wav,.mp3,.m4a,.aac,.aiff,.aif,.flac,.ogg,.opus,.webm",
        onChange: (event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (!file) return;
          if (!file.size || file.size > MAX_IMPORT_BYTES) {
            select(void 0);
            setMessage(file.size ? "\u5355\u4E2A\u5F55\u97F3\u6587\u4EF6\u6700\u5927\u652F\u6301 4 GiB\uFF0C\u8BF7\u9009\u62E9\u8F83\u5C0F\u7684\u6587\u4EF6\u3002" : "\u6240\u9009\u6587\u4EF6\u4E3A\u7A7A\uFF0C\u8BF7\u91CD\u65B0\u9009\u62E9\u5F55\u97F3\u3002");
            return;
          }
          setMessage("");
          const prior = selection?.file;
          const same = prior && prior.name === file.name && prior.size === file.size && prior.lastModified === file.lastModified;
          select({ file, metadata: same ? selection.metadata : {
            requestId: importRequestId(),
            requestedAt: (/* @__PURE__ */ new Date()).toISOString(),
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone
          } });
        }
      }
    ),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(
      "button",
      {
        type: "button",
        className: "meeting-upload",
        disabled: busy || uploading || !config,
        onClick: () => picker.current?.click(),
        children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon, { name: "upload" }),
          "\u4E0A\u4F20\u5F55\u97F3"
        ]
      }
    ),
    selection && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-import", role: "group", "aria-label": "\u5BFC\u5165\u5F55\u97F3", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("strong", { className: "meeting-import-name", children: selection.file.name }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { children: config?.speakerOnly ? "\u4EC5\u533A\u5206\u8BF4\u8BDD\u4EBA\uFF0C\u97F3\u9891\u5C06\u5728\u672C\u673A\u5904\u7406\u3002" : `\u672C\u5730\u533A\u5206\u8BF4\u8BDD\u4EBA\uFF0C\u968F\u540E\u4F7F\u7528 ${asrName(config)} \u8F6C\u5199\u3002` }),
      uploading && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(import_jsx_runtime3.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("progress", { "aria-label": "\u5F55\u97F3\u4E0A\u4F20\u8FDB\u5EA6", value: percent, max: 100 }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { role: "status", children: percent === 100 ? "\u4E0A\u4F20\u5B8C\u6210\uFF0C\u6B63\u5728\u5BFC\u5165\u5F55\u97F3\u2026" : `\u6B63\u5728\u4E0A\u4F20 ${percent}%` })
      ] }),
      message && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "meeting-issue", role: "status", children: message }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "meeting-page-controls", children: uploading ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", onClick: () => transfer.current?.abort(), children: "\u53D6\u6D88\u4E0A\u4F20" }) : /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(import_jsx_runtime3.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", className: "meeting-primary", disabled: busy || !config, onClick: () => {
          void upload();
        }, children: message ? "\u91CD\u8BD5\u4E0A\u4F20" : "\u5F00\u59CB\u5BFC\u5165" }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", onClick: () => {
          select(void 0);
          setMessage("");
        }, children: "\u53D6\u6D88" })
      ] }) })
    ] }),
    !selection && message && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "meeting-import-error meeting-issue", role: "alert", children: message })
  ] });
}
function modelValue(choice) {
  return JSON.stringify([choice.provider, choice.modelId]);
}
function SummaryModelSetting({ selected, busy, action }) {
  const [choices, setChoices] = (0, import_react3.useState)([]);
  const [refresh, setRefresh] = (0, import_react3.useState)(0);
  const [loading, setLoading] = (0, import_react3.useState)(true);
  const [error, setError] = (0, import_react3.useState)("");
  (0, import_react3.useEffect)(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    void meetingApi.reportModels(controller.signal).then((next) => {
      if (!controller.signal.aborted) setChoices(next);
    }).catch((cause) => {
      if (!controller.signal.aborted) setError(errorText(cause));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [refresh]);
  const current = selected ? modelValue(selected) : "";
  const missing = selected && !choices.some((choice) => modelValue(choice) === current);
  const refreshLabel = loading ? "\u6B63\u5728\u8BFB\u53D6\u6A21\u578B\u2026" : "\u5237\u65B0\u6A21\u578B\u5217\u8868";
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-setting meeting-model-setting", children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("label", { className: "meeting-field", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { children: "\u603B\u7ED3\u6A21\u578B" }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("select", { value: current, title: selected ? `${selected.provider} / ${selected.modelId}` : void 0, disabled: busy, onChange: (event) => {
        const choice = choices.find((item) => modelValue(item) === event.target.value);
        const reportModel = choice ? { provider: choice.provider, modelId: choice.modelId } : null;
        void action("\u6B63\u5728\u4FDD\u5B58\u603B\u7ED3\u6A21\u578B", () => meetingApi.serviceSettings({ reportModel }));
      }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("option", { value: "", children: "\u8DDF\u968F DSH \u9ED8\u8BA4\u6A21\u578B" }),
        missing && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("option", { value: current, disabled: true, children: [
          selected.provider,
          " / ",
          selected.modelId,
          !loading && !error && "\uFF08\u5F53\u524D\u4E0D\u53EF\u7528\uFF09"
        ] }),
        choices.map((choice) => /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("option", { value: modelValue(choice), children: [
          choice.provider,
          " / ",
          choice.modelId
        ] }, modelValue(choice)))
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { children: "\u72EC\u7ACB\u7684\u6807\u51C6 Agent \u4F1A\u8BDD\u5C06\u4F7F\u7528\u6B64\u6A21\u578B\u751F\u6210\u603B\u7ED3\u3002" }),
    !error && !loading && choices.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { children: "\u53EF\u5148\u5728 DSH \u7684\u6A21\u578B\u8BBE\u7F6E\u4E2D\u6DFB\u52A0\u6A21\u578B\uFF0C\u518D\u5237\u65B0\u5217\u8868\u3002" }),
    error && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { role: "alert", className: "meeting-issue", children: error }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
      "button",
      {
        type: "button",
        className: "meeting-refresh",
        title: refreshLabel,
        "aria-label": refreshLabel,
        disabled: busy || loading,
        onClick: () => setRefresh((value) => value + 1),
        children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon, { name: "refresh", size: 15 })
      }
    )
  ] });
}
function AsrSetting({ saved, busy, action }) {
  const [mode, setMode] = (0, import_react3.useState)(saved.mode);
  const [endpoint, setEndpoint] = (0, import_react3.useState)(saved.endpoint);
  const [model, setModel] = (0, import_react3.useState)(saved.model);
  const [key, setKey] = (0, import_react3.useState)("");
  const [clearKey, setClearKey] = (0, import_react3.useState)(false);
  const custom = mode === "custom";
  const hasKey = !!saved.hasKey && endpoint.trim() === saved.endpoint;
  const dirty = mode !== saved.mode || custom && (endpoint.trim() !== saved.endpoint || model.trim() !== saved.model || !!key || clearKey);
  function save(event) {
    event.preventDefault();
    if (!dirty || busy) return;
    const asr = custom ? { mode, endpoint: endpoint.trim(), model: model.trim(), ...key || clearKey ? { key } : {} } : { mode, endpoint: saved.endpoint, model: saved.model };
    void action("\u6B63\u5728\u4FDD\u5B58\u8F6C\u5199\u670D\u52A1", async () => {
      await meetingApi.serviceSettings({ asr });
      setKey("");
      setClearKey(false);
    });
  }
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("form", { className: "meeting-setting", onSubmit: save, children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("label", { className: "meeting-field", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { children: "\u8BED\u97F3\u8F6C\u5199\u670D\u52A1\uFF08ASR\uFF09" }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("select", { value: mode, disabled: busy, onChange: (event) => {
        setMode(event.target.value === "custom" ? "custom" : "deepseek");
        setKey("");
        setClearKey(false);
      }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("option", { value: "deepseek", children: "DeepSeek \u5B98\u65B9 ASR" }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("option", { value: "custom", children: "\u81EA\u5B9A\u4E49 ASR" })
      ] })
    ] }),
    custom ? /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(import_jsx_runtime3.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("label", { className: "meeting-field", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { children: "\u8F6C\u5199\u7AEF\u70B9" }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
          "input",
          {
            type: "url",
            required: true,
            placeholder: "https://host/v1/audio/transcriptions",
            value: endpoint,
            disabled: busy,
            onChange: (event) => {
              setEndpoint(event.target.value);
              setKey("");
              setClearKey(false);
            }
          }
        )
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { children: "\u586B\u5199\u63A5\u6536\u97F3\u9891\u6587\u4EF6\u7684\u5B8C\u6574 HTTP(S) \u5730\u5740\u3002" }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("label", { className: "meeting-field", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { children: "ASR \u6A21\u578B ID\uFF08\u53EF\u9009\uFF09" }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("input", { value: model, disabled: busy, placeholder: "\u4F8B\u5982 whisper-1", onChange: (event) => setModel(event.target.value) })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("label", { className: "meeting-field", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { children: "ASR API Key\uFF08\u53EF\u9009\uFF09" }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
          "input",
          {
            type: "password",
            autoComplete: "new-password",
            value: key,
            disabled: busy || clearKey,
            placeholder: hasKey ? clearKey ? "\u5C06\u5728\u4FDD\u5B58\u65F6\u6E05\u9664" : "\u5DF2\u4FDD\u5B58\uFF0C\u7559\u7A7A\u6CBF\u7528" : "\u65E0\u9274\u6743\u670D\u52A1\u53EF\u7559\u7A7A",
            onChange: (event) => setKey(event.target.value)
          }
        )
      ] }),
      hasKey && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("label", { className: "meeting-remember", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
          "input",
          {
            type: "checkbox",
            checked: clearKey,
            disabled: busy,
            onChange: (event) => {
              setClearKey(event.target.checked);
              setKey("");
            }
          }
        ),
        " \u6E05\u9664\u5DF2\u4FDD\u5B58\u7684 ASR Key"
      ] })
    ] }) : /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { children: "\u4F7F\u7528 DSH\u300C\u8BBE\u7F6E \u2192 \u6A21\u578B \u2192 DeepSeek\u300D\u4E2D\u7684\u5B98\u65B9 API Key\u3002" }),
    (custom || dirty) && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
      "button",
      {
        type: "submit",
        className: "meeting-primary",
        disabled: busy || !dirty || custom && !endpoint.trim(),
        children: "\u4FDD\u5B58\u8F6C\u5199\u670D\u52A1"
      }
    )
  ] });
}
function MeetingManagement({ recorder, newSession, openSession }) {
  const [config, setConfig] = (0, import_react3.useState)();
  const [records, setRecords] = (0, import_react3.useState)([]);
  const [date, setDate] = (0, import_react3.useState)("");
  const [openedId, setOpenedId] = (0, import_react3.useState)("");
  const [refresh, setRefresh] = (0, import_react3.useState)(0);
  const [busy, setBusy] = (0, import_react3.useState)("");
  const [error, setError] = (0, import_react3.useState)("");
  const [archiveSettings, setArchiveSettings] = (0, import_react3.useState)(false);
  const [marked, setMarked] = (0, import_react3.useState)([]);
  const [confirmClear, setConfirmClear] = (0, import_react3.useState)([]);
  const [archiveNotice, setArchiveNotice] = (0, import_react3.useState)("");
  const page = (0, import_react3.useRef)(null);
  const pageHeading = (0, import_react3.useRef)(null);
  const archiveScroll = (0, import_react3.useRef)(0);
  const settings = (0, import_react3.useRef)(null);
  const returnFocus = (0, import_react3.useRef)(null);
  const active = (0, import_react3.useSyncExternalStore)(recorder.subscribe, recorder.snapshot);
  const filtered = date ? records.filter((record) => record.day === date) : records;
  const opened = records.find((record) => record.id === openedId);
  const canClear = (record) => record.status !== "recording" && record.status !== "processing" && record.report?.status !== "generating";
  const clearable = filtered.filter(canClear).map((record) => record.id);
  const checked = clearable.filter((id) => marked.includes(id));
  const allChecked = clearable.length > 0 && checked.length === clearable.length;
  (0, import_react3.useLayoutEffect)(() => {
    if (page.current) page.current.scrollTop = openedId ? 0 : archiveScroll.current;
    if (openedId) pageHeading.current?.focus({ preventScroll: true });
    else returnFocus.current?.focus({ preventScroll: true });
  }, [openedId]);
  function openRecording(id) {
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    archiveScroll.current = page.current?.scrollTop ?? 0;
    setError("");
    setOpenedId(id);
  }
  (0, import_react3.useEffect)(() => {
    const lifetime = new AbortController();
    let timer;
    const load = async () => {
      try {
        const [current, archives] = await Promise.all([meetingApi.config(lifetime.signal), meetingApi.archives(lifetime.signal)]);
        if (lifetime.signal.aborted) return;
        setConfig(current);
        setRecords(archives);
      } catch (cause) {
        if (!lifetime.signal.aborted) setError(errorText(cause));
      }
      if (!lifetime.signal.aborted) timer = setTimeout(() => {
        void load();
      }, 5e3);
    };
    void load();
    return () => {
      lifetime.abort();
      clearTimeout(timer);
    };
  }, [refresh]);
  async function action(label, run) {
    setBusy(label);
    setError("");
    try {
      await run();
      setRefresh((value) => value + 1);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy("");
    }
  }
  function enroll(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const name = String(values.get("name") ?? "").trim();
    const file = values.get("sample");
    if (!name || !(file instanceof File) || !file.size) return;
    void action("\u6B63\u5728\u63D0\u53D6\u58F0\u7EB9", async () => {
      await meetingApi.profile(name, await voiceSample(file));
      form.reset();
    });
  }
  function showImported(record) {
    const { report } = record;
    const entry = {
      ...record,
      hasTranscript: record.transcript.length > 0,
      report: report && { ...report, available: !!report.markdown }
    };
    setRecords((entries) => [entry, ...entries.filter((item) => item.id !== record.id)]);
    setDate((current) => current ? record.day : "");
    setMarked([]);
    setConfirmClear([]);
    setArchiveNotice("");
    openRecording(record.id);
    setRefresh((value) => value + 1);
  }
  function filterDay(day) {
    setDate(day);
    setMarked([]);
    setConfirmClear([]);
    setArchiveNotice("");
  }
  function clearRecordings() {
    void action("\u6B63\u5728\u6E05\u7A7A\u5F55\u97F3", async () => {
      const result = await meetingApi.clearRecordings(confirmClear);
      const messages = [`\u5DF2\u6E05\u7A7A ${result.removed} \u6761\u5F55\u97F3\u3002`];
      if (result.busy) messages.push(`${result.busy} \u6761\u5F55\u97F3\u4ECD\u5728\u5F55\u97F3\u3001\u5904\u7406\u6216\u751F\u6210\u62A5\u544A\u3002`);
      if (result.failed) messages.push(`${result.failed} \u6761\u6E05\u7A7A\u5931\u8D25\uFF0C\u53EF\u4EE5\u91CD\u8BD5\u3002`);
      if (result.pending) messages.push(`${result.pending} \u6761\u5DF2\u79FB\u51FA\u6863\u6848\uFF0C\u5269\u4F59\u6587\u4EF6\u5C06\u5728\u63D2\u4EF6\u4E0B\u6B21\u542F\u52A8\u65F6\u7EE7\u7EED\u6E05\u7406\u3002`);
      setArchiveNotice(messages.join(" "));
      setConfirmClear([]);
      setMarked([]);
    });
  }
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("main", { className: "dsh-meeting-anywhere-management", ref: page, children: /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-shell", children: [
    openedId && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("header", { className: "meeting-recording-heading", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("nav", { "aria-label": "\u5F55\u97F3\u6863\u6848\u5C42\u7EA7", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("button", { className: "meeting-back-button", type: "button", onClick: () => {
        setError("");
        setOpenedId("");
      }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon, { name: "back" }),
        "\u8FD4\u56DE\u5F55\u97F3\u6863\u6848"
      ] }) }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h1", { ref: pageHeading, tabIndex: -1, children: opened ? recordingTitle(opened) : "\u5F55\u97F3\u8BE6\u60C5" })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("header", { className: "meeting-hero", hidden: !!openedId, children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(SoundRibbon, {}),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h1", { children: WORKSPACE_NAME }),
      config && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-library-info", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon, { name: "archive" }),
          records.length,
          " \u6761\u5F55\u97F3"
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon, { name: "clock" }),
          durationText(records.reduce((sum, record) => sum + record.seconds, 0))
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("details", { className: "meeting-folder", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("summary", { title: config.workspacePath, children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon, { name: "folder" }),
            "\u5DE5\u4F5C\u533A\u76EE\u5F55"
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { children: config.workspacePath })
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-page-controls meeting-hero-actions", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(
          "button",
          {
            className: "meeting-primary meeting-main-button",
            type: "button",
            disabled: !config,
            onClick: () => config && newSession(config.workspaceId),
            children: [
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon, { name: "plus", size: 18 }),
              "\u65B0\u5EFA\u4F1A\u8BAE\u4F1A\u8BDD"
            ]
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(RecordingImport, { config, busy: !!busy, onImported: showImported }),
        config && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
          "button",
          {
            type: "button",
            className: "meeting-settings-shortcut",
            title: "\u5F55\u97F3\u8BBE\u7F6E",
            "aria-label": "\u524D\u5F80\u5F55\u97F3\u8BBE\u7F6E",
            onClick: () => {
              settings.current?.focus({ preventScroll: true });
              settings.current?.scrollIntoView({ block: "start" });
            },
            children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon, { name: "sliders", size: 18 })
          }
        )
      ] })
    ] }),
    busy && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("p", { className: "meeting-feedback", role: "status", children: [
      busy,
      "\u2026"
    ] }),
    error && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "meeting-issue", role: "alert", children: error }),
    openedId && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("section", { className: "meeting-recording-detail", "aria-label": "\u5F55\u97F3\u8BE6\u60C5", children: opened ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
      RecordingDetails,
      {
        id: openedId,
        refresh,
        activeId: active?.id,
        busy: !!busy,
        openSession,
        action
      },
      openedId
    ) : /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "meeting-feedback", children: "\u8FD9\u6761\u5F55\u97F3\u5DF2\u79FB\u51FA\u6863\u6848\u3002" }) }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-library-layout", hidden: !!openedId, children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("details", { className: "meeting-page-card meeting-archive-card", open: true, children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("summary", { className: "meeting-archive-summary", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("h2", { className: "meeting-section-title", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon, { name: "archive", size: 19 }),
          "\u5F55\u97F3\u6863\u6848"
        ] }) }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-archive-body", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-page-controls meeting-archive-toolbar", children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("label", { className: "meeting-date-field", "data-filtered": !!date, children: [
              /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { "aria-hidden": "true", children: [
                /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon, { name: "calendar", size: 15 }),
                "\u5168\u90E8\u65E5\u671F"
              ] }),
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
                "input",
                {
                  "aria-label": "\u5F55\u97F3\u65E5\u671F",
                  type: "date",
                  value: date,
                  disabled: !!busy,
                  onChange: (event) => filterDay(event.target.value)
                }
              )
            ] }),
            date && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
              "button",
              {
                type: "button",
                className: "meeting-clear-date",
                "aria-label": "\u6E05\u9664\u65E5\u671F\u7B5B\u9009",
                title: "\u6E05\u9664\u65E5\u671F\u7B5B\u9009",
                disabled: !!busy,
                onClick: () => filterDay(""),
                children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon, { name: "close", size: 14 })
              }
            ),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("button", { type: "button", "aria-expanded": archiveSettings, disabled: !!busy, onClick: () => {
              setArchiveSettings(!archiveSettings);
              setMarked([]);
              setConfirmClear([]);
              setArchiveNotice("");
            }, children: [
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon, { name: archiveSettings ? "close" : "manage", size: 16 }),
              archiveSettings ? "\u5B8C\u6210\u7BA1\u7406" : "\u6863\u6848\u8BBE\u7F6E"
            ] })
          ] }),
          archiveSettings && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-page-controls meeting-archive-actions", "aria-label": "\u6E05\u7A7A\u5F55\u97F3\u6863\u6848", children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
              "button",
              {
                type: "button",
                disabled: !clearable.length || !!busy || !!confirmClear.length,
                onClick: () => {
                  setMarked(allChecked ? [] : clearable);
                  setArchiveNotice("");
                },
                children: allChecked ? "\u53D6\u6D88\u5168\u9009" : "\u5168\u9009\u5F53\u524D\u5217\u8868"
              }
            ),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(
              "button",
              {
                type: "button",
                className: "meeting-danger",
                disabled: !checked.length || !!busy || !!confirmClear.length,
                onClick: () => {
                  setArchiveNotice("");
                  setConfirmClear(checked);
                },
                children: [
                  "\u6E05\u7A7A\u6240\u9009",
                  checked.length > 0 && `\uFF08${checked.length}\uFF09`
                ]
              }
            )
          ] }),
          confirmClear.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-clear-confirmation", role: "group", "aria-label": "\u786E\u8BA4\u6E05\u7A7A\u5F55\u97F3", children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("p", { children: [
              "\u5C06\u6C38\u4E45\u5220\u9664\u6240\u9009 ",
              confirmClear.length,
              " \u6761\u5F55\u97F3\u53CA\u5176\u97F3\u9891\u3001\u7247\u6BB5\u3001\u8F6C\u5199\u7A3F\u548C\u6863\u6848\u5185\u7684\u603B\u7ED3\u62A5\u544A\u3002"
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { children: "\u603B\u7ED3\u5BF9\u8BDD\u53EF\u5728 DSH \u4F1A\u8BDD\u5217\u8868\u4E2D\u5355\u72EC\u7BA1\u7406\u3002" }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-page-controls", children: [
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", className: "meeting-danger", disabled: !!busy, onClick: clearRecordings, children: "\u786E\u8BA4\u6E05\u7A7A" }),
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", disabled: !!busy, onClick: () => setConfirmClear([]), children: "\u53D6\u6D88" })
            ] })
          ] }),
          archiveNotice && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "meeting-feedback", role: "status", children: archiveNotice }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-archive-list", children: [
            config && filtered.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-empty", children: [
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "meeting-wave-mark", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon, { name: date ? "calendar" : "wave", size: 26 }) }),
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("strong", { children: date ? "\u8FD9\u4E00\u5929\u6CA1\u6709\u5F55\u97F3" : "\u8FD8\u6CA1\u6709\u5F55\u97F3" }),
              date ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", onClick: () => filterDay(""), children: "\u67E5\u770B\u5168\u90E8\u5F55\u97F3" }) : /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { children: "\u65B0\u5EFA\u4F1A\u8BAE\u4F1A\u8BDD\u5F00\u59CB\u5F55\u97F3\uFF0C\u6216\u4E0A\u4F20\u5DF2\u6709\u97F3\u9891\u3002" })
            ] }),
            filtered.map((record, index) => /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { children: [
              (index === 0 || filtered[index - 1].day !== record.day) && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h3", { children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("time", { dateTime: record.day, title: record.day, children: dayText(record.day) }) }),
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(ArchiveRecording, { record, openRecording, busy: !!busy, action, children: archiveSettings && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
                "input",
                {
                  type: "checkbox",
                  "aria-label": `\u9009\u62E9 ${recordingTitle(record)}`,
                  disabled: !canClear(record) || !!busy || !!confirmClear.length,
                  checked: checked.includes(record.id),
                  onChange: (event) => {
                    const next = event.target.checked;
                    setMarked((entries) => next ? [...entries, record.id] : entries.filter((id) => id !== record.id));
                  }
                }
              ) })
            ] }, record.id))
          ] })
        ] })
      ] }),
      !config && !error && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "meeting-feedback", role: "status", children: "\u6B63\u5728\u52A0\u8F7D\u4F1A\u8BAE\u8BBE\u7F6E\u2026" }),
      config && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("aside", { className: "meeting-sidebar", ref: settings, tabIndex: -1, "aria-label": "\u5F55\u97F3\u548C\u8BF4\u8BDD\u4EBA\u8BBE\u7F6E", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("section", { className: "meeting-page-card meeting-settings-card", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("h2", { className: "meeting-section-title", children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon, { name: "sliders", size: 19 }),
            "\u5F55\u97F3\u8BBE\u7F6E"
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("label", { className: "meeting-field meeting-setting", children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { children: "\u5F55\u97F3\u5904\u7406" }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("select", { value: config.speakerOnly ? "speakers" : "transcript", disabled: !!busy, onChange: (event) => {
              const speakerOnly = event.target.value === "speakers";
              void action("\u6B63\u5728\u4FDD\u5B58\u8BBE\u7F6E", () => meetingApi.settings({ speakerOnly }));
            }, children: [
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("option", { value: "transcript", children: "\u533A\u5206\u8BF4\u8BDD\u4EBA\u5E76\u8F6C\u5199" }),
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("option", { value: "speakers", children: "\u4EC5\u533A\u5206\u8BF4\u8BDD\u4EBA" })
            ] })
          ] }),
          !config.speakerOnly && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-setting", children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-page-row", children: [
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h3", { children: "\u5B9E\u65F6\u8F6C\u5199" }),
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("input", { type: "checkbox", role: "switch", "aria-label": "\u5B9E\u65F6\u8F6C\u5199", checked: config.live, disabled: !!busy, onChange: (event) => {
                const live = event.target.checked;
                void action("\u6B63\u5728\u4FDD\u5B58\u8BBE\u7F6E", () => meetingApi.settings({ live }));
              } })
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("p", { children: [
              "\u5F00\u542F\u540E\u6BCF 30 \u79D2\u989D\u5916\u8C03\u7528\u4E00\u6B21 ",
              asrName(config),
              " \u751F\u6210\u9884\u89C8\u3002\u505C\u5F55\u540E\u6309\u8BF4\u8BDD\u4EBA\u751F\u6210\u6700\u7EC8\u7A3F\u3002"
            ] })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-setting", children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-page-row", children: [
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h3", { children: "\u672C\u5730\u8BF4\u8BDD\u4EBA\u6A21\u578B" }),
              config.modelsReady && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "meeting-status", "data-status": "ready", children: "\u6A21\u578B\u5DF2\u5C31\u7EEA" })
            ] }),
            !config.modelsReady && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(import_jsx_runtime3.Fragment, { children: [
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { role: "status", children: config.modelDownloadStatus ?? "\u9996\u6B21\u4F7F\u7528\u9700\u4E0B\u8F7D\u7EA6 47 MB\u3002\u5B98\u65B9\u6E90\u8BBF\u95EE\u5931\u8D25\u65F6\u4F1A\u81EA\u52A8\u5207\u6362\u5230\u955C\u50CF\u3002" }),
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", disabled: !!busy || !!config.modelDownloadStatus, onClick: () => {
                void action("\u6B63\u5728\u4E0B\u8F7D\u6A21\u578B", meetingApi.models);
              }, children: "\u51C6\u5907\u6A21\u578B" })
            ] })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("label", { className: "meeting-field meeting-setting", children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { children: "\u9884\u8BA1\u8BF4\u8BDD\u4EBA\u6570" }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("select", { value: config.speakerCount, disabled: !!busy, onChange: (event) => {
              const speakerCount = Number(event.target.value);
              void action("\u6B63\u5728\u4FDD\u5B58\u8BBE\u7F6E", () => meetingApi.settings({ speakerCount }));
            }, children: [
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("option", { value: 0, children: "\u81EA\u52A8\u8BC6\u522B" }),
              Array.from({ length: MAX_SPEAKERS_HINT }, (_, index) => /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("option", { value: index + 1, children: [
                index + 1,
                " \u4EBA"
              ] }, index + 1))
            ] })
          ] })
        ] }),
        (config.reportModel !== void 0 || config.asr) && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("section", { className: "meeting-page-card meeting-settings-card", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("h2", { className: "meeting-section-title", children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon, { name: "model", size: 19 }),
            "\u6A21\u578B\u4E0E\u670D\u52A1"
          ] }),
          config.reportModel !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(SummaryModelSetting, { selected: config.reportModel, busy: !!busy, action }),
          config.asr && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(AsrSetting, { saved: config.asr, busy: !!busy, action }, JSON.stringify(config.asr))
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("section", { className: "meeting-page-card meeting-settings-card", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("h2", { className: "meeting-section-title", children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon, { name: "people", size: 19 }),
            "\u8BF4\u8BDD\u4EBA\u58F0\u7EB9"
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-setting", children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { children: "\u5728\u5F55\u97F3\u8BE6\u60C5\u4E2D\u4FDD\u5B58\u59D3\u540D\u548C\u58F0\u7EB9\uFF0C\u4E0B\u6B21\u53EF\u81EA\u52A8\u8BC6\u522B\u3002" }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("details", { className: "meeting-enroll", children: [
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("summary", { children: "\u7528\u5355\u4EBA\u97F3\u9891\u6DFB\u52A0\u58F0\u7EB9" }),
              /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("form", { onSubmit: enroll, children: [
                /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("input", { name: "name", "aria-label": "\u8BF4\u8BDD\u4EBA\u59D3\u540D", placeholder: "\u8BF4\u8BDD\u4EBA\u59D3\u540D", required: true, maxLength: 60 }),
                /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("input", { name: "sample", "aria-label": "\u8BF4\u8BDD\u4EBA\u97F3\u9891\u6837\u672C", type: "file", accept: "audio/*", required: true }),
                /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { disabled: !!busy, type: "submit", children: "\u4FDD\u5B58\u58F0\u7EB9" })
              ] })
            ] }),
            config.profiles.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("ul", { className: "meeting-profiles", children: config.profiles.map((profile, index) => /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("li", { children: [
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(SpeakerMark, { name: profile.name, index }),
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { children: profile.name }),
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
                "button",
                {
                  type: "button",
                  disabled: !!busy,
                  "aria-label": `\u79FB\u9664 ${profile.name} \u7684\u58F0\u7EB9`,
                  onClick: () => {
                    void action("\u6B63\u5728\u79FB\u9664\u58F0\u7EB9", () => meetingApi.removeProfile(profile.id));
                  },
                  children: "\u79FB\u9664"
                }
              )
            ] }, profile.id)) })
          ] })
        ] })
      ] })
    ] })
  ] }) });
}
function CapturePanel({ sessionId, recorder, workspaces, workspaceId, openArchives, cite }) {
  const catalog = (0, import_react3.useSyncExternalStore)((listener) => workspaces.subscribe(listener), () => workspaces.getSnapshot());
  const current = (0, import_react3.useSyncExternalStore)(recorder.subscribe, recorder.snapshot);
  const [open, setOpen] = (0, import_react3.useState)(false);
  const [notice, setNotice] = (0, import_react3.useState)("");
  const [config, setConfig] = (0, import_react3.useState)();
  (0, import_react3.useEffect)(() => {
    if (!open) return;
    const controller = new AbortController();
    setConfig(void 0);
    void meetingApi.config(controller.signal).then((next) => {
      if (!controller.signal.aborted) setConfig(next);
    }).catch(() => {
    });
    return () => controller.abort();
  }, [open]);
  const capture = current?.sessionId === sessionId ? current : void 0;
  const record = useRecording(capture?.id);
  if (!catalog.items.some((row) => row.workspaceId === workspaceId && row.sessionIds.includes(sessionId))) return null;
  const active = current !== void 0 && current.phase !== "finished" && current.phase !== "failed";
  const recording = capture?.phase === "recording" || capture?.phase === "stopping";
  const text = record?.transcript.length ? transcriptText(record) : record?.preview.map((line) => `[${timeLabel(line.start)}] ${line.text || line.error || ""}`).join("\n\n") ?? "";
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(import_jsx_runtime3.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("button", { className: "meeting-toggle", type: "button", "aria-expanded": open, onClick: () => setOpen(!open), children: [
      recording ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "meeting-indicator", "aria-hidden": "true" }) : /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon, { name: "mic" }),
      "\u5F55\u97F3\u8F6C\u5199",
      recording && ` \xB7 ${timeLabel(capture.elapsed)}`
    ] }),
    open && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("section", { className: "meeting-card", "aria-label": "\u4F1A\u8BAE\u5F55\u97F3", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-toolbar", children: [
        !active && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("button", { className: "meeting-primary", type: "button", onClick: () => {
          setNotice("");
          void recorder.start(sessionId);
        }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon, { name: "mic" }),
          "\u5F00\u59CB\u5F55\u97F3"
        ] }),
        capture?.phase === "starting" && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", onClick: () => recorder.cancel(), children: "\u53D6\u6D88" }),
        recording && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
          "button",
          {
            className: "meeting-stop",
            type: "button",
            disabled: capture.phase === "stopping",
            onClick: () => recorder.stop(),
            children: "\u505C\u6B62\u5F55\u97F3"
          }
        ),
        capture?.phase === "upload-error" && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", onClick: () => recorder.retrySave(), children: "\u91CD\u8BD5\u4FDD\u5B58" }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("button", { type: "button", onClick: openArchives, children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon, { name: "archive" }),
          "\u5F55\u97F3\u6863\u6848"
        ] })
      ] }),
      !capture && active && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { children: "\u6B64\u7A97\u53E3\u5DF2\u6709\u4E00\u4E2A\u4F1A\u8BAE\u5F55\u97F3\u3002" }),
      !capture && !active && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("p", { className: "meeting-helper", children: [
        "\u5F55\u97F3\u6BCF 30 \u79D2\u4FDD\u5B58\u5230\u5DE5\u4F5C\u533A\u3002",
        config ? config.speakerOnly ? "\u5F53\u524D\u4EC5\u5728\u672C\u5730\u533A\u5206\u8BF4\u8BDD\u4EBA\u3002" : `\u5F53\u524D\u4F7F\u7528 ${asrName(config)} \u8F6C\u5199\u3002` : "\u53EF\u5728 Meeting-Anywhere \u8BBE\u7F6E\u5F55\u97F3\u5904\u7406\u6A21\u5F0F\u3002"
      ] }),
      capture && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { role: "status", children: capture.phase === "starting" ? "\u6B63\u5728\u51C6\u5907\u9EA6\u514B\u98CE" : capture.phase === "recording" ? capture.speakerOnly ? "\u5F55\u97F3\u4E2D \xB7 \u4EC5\u533A\u5206\u8BF4\u8BDD\u4EBA" : capture.live ? "\u5F55\u97F3\u4E2D \xB7 \u5B9E\u65F6\u9884\u89C8\u5DF2\u5F00\u542F" : "\u5F55\u97F3\u4E2D \xB7 \u505C\u6B62\u540E\u8F6C\u5199" : capture.phase === "stopping" ? "\u6B63\u5728\u4FDD\u5B58\u5C3E\u6BB5" : record?.progress ?? (record ? recordingStatus(record) : "\u5F55\u97F3\u5DF2\u63D0\u4EA4") }),
      recording && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(LiveSpeakerProgress, { record }),
      capture?.pending ? /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("p", { children: [
        capture.pending,
        " \u6BB5\u7B49\u5F85\u4FDD\u5B58"
      ] }) : null,
      (capture?.error || record?.error) && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "meeting-issue", role: "alert", children: capture?.error ?? record?.error }),
      record?.speakerWarning && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { className: "meeting-issue", children: record.speakerWarning }),
      capture?.notice && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { children: capture.notice }),
      record?.audio.length ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "meeting-toolbar", children: record.audio.map((name, index) => /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("a", { href: route("file", { id: record.id, name }), children: record.audio.length === 1 ? "\u4E0B\u8F7D\u5F55\u97F3" : `\u4E0B\u8F7D\u5F55\u97F3 ${index + 1}` }, name)) }) : null,
      text && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(import_jsx_runtime3.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("textarea", { "aria-label": "\u8F6C\u5199\u7A3F", readOnly: true, value: text }),
        record?.transcript.length ? /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "meeting-toolbar", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", onClick: () => {
            void navigator.clipboard.writeText(text).then(() => setNotice("\u5DF2\u590D\u5236\u8F6C\u5199\u7A3F\u3002"), () => setNotice("\u53EF\u9009\u4E2D\u6587\u672C\u540E\u624B\u52A8\u590D\u5236\u3002"));
          }, children: "\u590D\u5236\u8F6C\u5199\u7A3F" }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", onClick: () => setNotice(cite(text, recordingTitle(record)) ? "\u5DF2\u5F15\u7528\u5230\u5F53\u524D\u8349\u7A3F\u3002" : "\u5F53\u524D\u8349\u7A3F\u6682\u4E0D\u53EF\u7F16\u8F91\u3002"), children: "\u5F15\u7528\u5230\u8349\u7A3F" }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("a", { href: route("file", { id: record.id, name: "transcript.txt" }), children: "\u4E0B\u8F7D\u6587\u672C" })
        ] }) : null
      ] }),
      notice && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("p", { role: "status", children: notice })
    ] })
  ] });
}
function MeetingIcon({ size = 16 }) {
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(Icon, { name: "wave", size });
}
function apply(ctx) {
  const recorder = new MeetingRecorder();
  const workspaces = ctx.get("workspaces").list;
  const navigation = ctx.get("uiWorkspace");
  let workspaceId = "";
  const configLifetime = new AbortController();
  let pendingConfig;
  function resolveWorkspace() {
    if (workspaceId) return Promise.resolve(workspaceId);
    pendingConfig ??= meetingApi.config(configLifetime.signal).then((config) => {
      workspaceId = config.workspaceId;
      return workspaceId;
    }).finally(() => {
      pendingConfig = void 0;
    });
    return pendingConfig;
  }
  ctx.effect(() => {
    const style = document.createElement("style");
    style.textContent = panelStyle;
    document.head.append(style);
    return () => {
      configLifetime.abort();
      recorder.dispose();
      style.remove();
    };
  });
  ctx.slots.inject("main", () => ctx.slots.register({
    name: "main",
    key: PANEL_ID,
    inject: () => ({
      recorder,
      newSession: (id) => navigation.startSession(id),
      openSession: (id) => navigation.openSession(id)
    })
  }, MeetingManagement));
  ctx.slots.inject("sidebar.panellist", () => ctx.slots.register({
    name: "sidebar.panellist",
    id: PANEL_ID,
    order: 20,
    label: WORKSPACE_NAME
  }, MeetingIcon));
  function citeIn(sessionId) {
    return (text, title = "\u4F1A\u8BAE\u8F6C\u5199") => {
      const scope = ctx.sessions.scope(sessionId);
      const input = scope?.get("conversation")?.input;
      if (!scope || !input) return false;
      const sessionInput = input.for(scope);
      const body = text.length > 240 ? text.slice(0, 240).trimEnd() + "\u2026" : text;
      return sessionInput.insertQuote(text, { label: title, title, body });
    };
  }
  ctx.slots.inject("conversation.input.dock", () => ctx.slots.register({
    name: "conversation.input.dock",
    id: "dsh-meeting-anywhere-reference",
    order: 100,
    label: "\u4F1A\u8BAE\u8F6C\u5199",
    inject: (sessionId) => ({
      recorder,
      sessionId,
      workspaceId,
      workspaces,
      openArchives: () => ctx.layout.selectPanel(PANEL_ID),
      cite: citeIn(sessionId)
    })
  }, function MeetingDock(props) {
    const [id, setId] = (0, import_react3.useState)(props.workspaceId);
    (0, import_react3.useEffect)(() => {
      if (id) return;
      let disposed = false;
      let timer;
      function load() {
        void resolveWorkspace().then((value) => {
          if (!disposed) setId(value);
        }, () => {
          if (!disposed && !configLifetime.signal.aborted) timer = setTimeout(load, 2e3);
        });
      }
      load();
      return () => {
        disposed = true;
        clearTimeout(timer);
      };
    }, [id]);
    return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "dsh-meeting-anywhere-panel", children: [
      id && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(CapturePanel, { ...props, workspaceId: id }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(TranscriptPicker, { cite: props.cite })
    ] });
  }));
}
return module.exports; } });
