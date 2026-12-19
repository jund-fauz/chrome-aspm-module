// ASPM Bridge: connects to the Apps Script Project Manager app on localhost and
// runs Apps Script functions by driving the script.google.com editor UI.

const PORT = 47821; // must match PORT in src/bridge.rs
const EDITOR_URL = (id) => `https://script.google.com/home/projects/${id}/edit`;
const SCRIPT_ID_IN_URL = /script\.google\.com\/.*?(?:projects|d)\/([A-Za-z0-9_-]{30,})/;
const RUN_TIMEOUT_MS = 7 * 60 * 1000; // Apps Script stops executions after 6 minutes
// The app, the WebStorm plugin and this extension ship separately; see notes/compatibility.md.
// Each has a private (build) version, bumped on every change and used for comparisons, and a
// public version, the one its store shows. Warnings about a store build name public versions.

// Set by package.ps1 in the Chrome Web Store zip, whose manifest carries the public version.
// In a local (unpacked) build both stay null and the manifest holds the private version.
const BUILD = { version: null, publicVersion: null };
const VERSION = BUILD.version || chrome.runtime.getManifest().version;

// Oldest app this extension works with (the first that answers "hello" with "welcome"), and the
// first Microsoft Store release with it.
const MIN_APP = { version: '2.8.0', publicVersion: '2.5.0' };

let ws = null;
let lastFocus = 0;
let appInfo = null; // the app's "welcome" ({ appVersion, appPublicVersion, minExtensionVersion, ... }), null for apps before 2.8.0
const busyTabs = new Set();
const runs = new Map(); // run id -> { scriptId, tabId, stop } for runs in progress

// ---- connection --------------------------------------------------------------

function send(obj) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
}

// ---- version check -----------------------------------------------------------

/** True when `version` is older than `min` ("1.9.9" < "1.10.0"); a missing version counts as older. */
function isOlder(version, min) {
  if (!version) return true;
  const parts = (v) => String(v).trim().replace(/^v/i, '').split('.').map((p) => parseInt(p, 10) || 0);
  const a = parts(version), b = parts(min);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) < (b[i] || 0);
  }
  return false;
}

/** The connected app's version as the user should read it: its Store version in a Store build. */
function appVersionText() {
  return appInfo ? appInfo.appPublicVersion || appInfo.appVersion || null : null;
}

/** What needs updating for the connected app, or null when both sides are new enough. */
function versionWarning() {
  if (!ws || ws.readyState !== WebSocket.OPEN) return null;
  if (appInfo && appInfo.minExtensionVersion && isOlder(VERSION, appInfo.minExtensionVersion)) {
    // A Chrome Web Store build names Web Store versions
    const have = BUILD.publicVersion || VERSION;
    const need = BUILD.publicVersion ? appInfo.minExtensionPublicVersion || 'the latest release' : appInfo.minExtensionVersion;
    return { update: 'extension', text: `This extension (${have}) is older than ASPM ${appVersionText()} needs (${need}). Update it in chrome://extensions.` };
  }
  if (isOlder(appInfo && appInfo.appVersion, MIN_APP.version)) {
    // A Store build of the app, or one too old to say (most likely from the Store): Store versions
    const fromStore = !appInfo || !appInfo.appVersion || !!appInfo.appPublicVersion;
    const have = appVersionText() || 'an older version';
    const need = fromStore ? MIN_APP.publicVersion || 'the latest release' : MIN_APP.version;
    return { update: 'app', text: `The ASPM app (${have}) is older than this extension needs (${need}). Update ASPM from the Microsoft Store.` };
  }
  return null;
}

function setBadge(connected) {
  const warn = connected && versionWarning();
  chrome.action.setBadgeText({ text: connected ? (warn ? '!' : 'ON') : '' });
  chrome.action.setBadgeBackgroundColor({ color: warn ? '#e67e22' : '#2ecc71' });
}

let probing = false;

async function connect() {
  if (probing || (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING))) return;
  // Chrome lists every failed WebSocket on chrome://extensions as an error, so first
  // check with a plain request (a failed fetch can be caught quietly) that the app is up.
  probing = true;
  try {
    await fetch(`http://127.0.0.1:${PORT}/`, { mode: 'no-cors', cache: 'no-store' });
  } catch {
    setTimeout(connect, 3000); // the alarm below takes over if the worker goes to sleep
    return;
  } finally {
    probing = false;
  }

  const sock = new WebSocket(`ws://127.0.0.1:${PORT}`);
  ws = sock;
  sock.onopen = async () => {
    appInfo = null;
    setBadge(true);
    // Apps before 2.8.0 never answer "hello"; flag them once the answer would have arrived
    setTimeout(() => { if (ws === sock) setBadge(true); }, 3000);
    send({ type: 'hello', version: VERSION, publicVersion: BUILD.publicVersion, scriptIds: await openScriptIds(), focusedAt: lastFocus });
  };
  sock.onmessage = (event) => {
    let msg;
    try { msg = JSON.parse(event.data); } catch { return; }
    if (msg.type === 'ping') send({ type: 'pong' });
    if (msg.type === 'welcome') { appInfo = msg; setBadge(true); }
    if (msg.type === 'run') runRequest(msg);
    if (msg.type === 'stop') stopRequest(msg);
    if (msg.type === 'refresh') refreshTabs(msg.scriptId);
  };
  sock.onclose = () => {
    if (ws === sock) ws = null;
    setBadge(false);
    setTimeout(connect, 3000); // the alarm below takes over if the worker goes to sleep
  };
}

// The app may start after Chrome; the alarm wakes the service worker to retry.
chrome.alarms.create('aspm-reconnect', { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener(connect);
chrome.runtime.onStartup.addListener(connect);
chrome.runtime.onInstalled.addListener(connect);
connect();

// ---- tell the app which projects are open and which Chrome was used last ----

async function openScriptIds() {
  const tabs = await chrome.tabs.query({ url: 'https://script.google.com/*' });
  return [...new Set(tabs.map((t) => (t.url || '').match(SCRIPT_ID_IN_URL)?.[1]).filter(Boolean))];
}

let reportTimer = null;
function reportTabs() {
  connect();
  clearTimeout(reportTimer);
  reportTimer = setTimeout(async () => send({ type: 'tabs', scriptIds: await openScriptIds(), focusedAt: lastFocus }), 300);
}
chrome.tabs.onUpdated.addListener((id, info) => { if (info.url || info.status === 'complete') reportTabs(); });
chrome.tabs.onRemoved.addListener(reportTabs);
chrome.windows.onFocusChanged.addListener((windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) return;
  lastFocus = Date.now();
  connect();
  send({ type: 'focus', at: lastFocus });
});

// ---- popup + progress from the editor page -----------------------------------

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'status') {
    sendResponse({ connected: !!ws && ws.readyState === WebSocket.OPEN, port: PORT, appVersion: appVersionText(), warning: versionWarning() });
  } else if (msg.type === 'reconnect') {
    connect();
    sendResponse({});
  } else if (msg.type === 'progress' && sender.tab) {
    if (msg.stage === 'needs_attention' || msg.stage === 'needs_file') {
      // Bring the tab to the front so the user sees the permission dialog
      chrome.tabs.update(sender.tab.id, { active: true });
      chrome.windows.update(sender.tab.windowId, { focused: true, drawAttention: true });
    }
    send(msg);
  }
});

// ---- reload editor tabs after a push --------------------------------------------

async function scriptTabs(scriptId) {
  return (await chrome.tabs.query({ url: 'https://script.google.com/*' }))
    .filter((t) => (t.url || '').match(SCRIPT_ID_IN_URL)?.[1] === scriptId);
}

// Pushed code only shows up in an open editor after a reload. Tabs in the middle of
// a run are left alone; runRequest reloads them itself before running.
async function refreshTabs(scriptId) {
  const tabs = (await scriptTabs(scriptId)).filter((t) => !busyTabs.has(t.id));
  await Promise.all(tabs.map((t) => chrome.tabs.reload(t.id).catch(() => {})));
  send({ type: 'refreshed', scriptId, count: tabs.length });
}

// ---- running a function -------------------------------------------------------

function waitForLoad(tabId, trigger, timeoutMs = 60000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      done();
      reject(new Error('The editor tab did not finish loading (is a "Leave site?" prompt open?)'));
    }, timeoutMs);
    const listener = (id, info) => { if (id === tabId && info.status === 'complete') { done(); resolve(); } };
    const done = () => { clearTimeout(timer); chrome.tabs.onUpdated.removeListener(listener); };
    chrome.tabs.onUpdated.addListener(listener);
    if (trigger) {
      trigger().catch((e) => { done(); reject(e); });
    } else {
      chrome.tabs.get(tabId).then((t) => { if (t.status === 'complete') { done(); resolve(); } });
    }
  });
}

async function runRequest({ id, scriptId, functionName, fileHint, reload = true }) {
  const progress = (stage, extra = {}) => send({ type: 'progress', id, stage, ...extra });
  const finish = (status, extra = {}) => send({ type: 'result', id, status, ...extra });
  const run = { scriptId, tabId: null, stop: false };
  runs.set(id, run);
  const stopped = () => finish('stopped', { message: 'Stopped before the function started' });
  let tabId = null;
  try {
    const tabs = await scriptTabs(scriptId);
    let tab = tabs.find((t) => !busyTabs.has(t.id));
    if (tabs.length && !tab) return finish('busy', { message: 'Another function is still running in that tab' });

    if (!tab) {
      tab = await chrome.tabs.create({ url: EDITOR_URL(scriptId), active: true });
      busyTabs.add(run.tabId = tabId = tab.id);
      progress('tab_opened');
      await waitForLoad(tab.id);
    } else {
      busyTabs.add(run.tabId = tabId = tab.id);
      await chrome.tabs.update(tab.id, { active: true });
      if (reload) {
        // Pushed code only shows up after a reload. Running a stale editor would also
        // save that stale code back over the push, so reload by default.
        progress('reloading');
        await waitForLoad(tab.id, () => chrome.tabs.reload(tab.id));
      } else {
        await waitForLoad(tab.id);
      }
    }

    if (run.stop) return stopped();
    const [injection] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: runInEditor,
      args: [{ id, functionName, fileHint: fileHint || '', timeoutMs: RUN_TIMEOUT_MS }],
    });
    const result = injection?.result || { status: 'error', message: 'No result from the editor page' };
    finish(result.status, result);
  } catch (e) {
    finish('error', { message: String(e?.message || e) });
  } finally {
    runs.delete(id);
    if (tabId !== null) busyTabs.delete(tabId);
  }
}

// ---- stopping a function ------------------------------------------------------

// Stops the run `id` if this Chrome has it; otherwise (e.g. a run started before the app or
// the extension restarted, or by hand) presses Stop in every editor tab of `scriptId`.
async function stopRequest({ id, scriptId }) {
  const reply = (status, message) => send({ type: 'stop_result', id: id || '', scriptId, status, message });
  try {
    const run = id ? runs.get(id) : null;
    if (run) {
      run.stop = true;
      if (run.tabId === null) return reply('stopping', 'Stopping before the function starts');
    }
    const tabIds = run ? [run.tabId] : (await scriptTabs(scriptId)).map((t) => t.id);
    if (!tabIds.length) return reply('not_running', 'No editor tab of this project is open in Chrome');

    const results = await Promise.all(tabIds.map((tabId) => chrome.scripting
      .executeScript({ target: { tabId }, func: stopInEditor, args: [{ id: id || '' }] })
      .then(([r]) => r?.result || 'error', () => 'error')));
    if (results.includes('clicked')) return reply('stopping', 'Pressed Stop in the editor');
    if (results.includes('pending')) return reply('stopping', 'Stopping before the function starts');
    if (run && results.includes('no_button')) return reply('error', 'The function is running but the editor shows no Stop button');
    if (results.includes('no_button')) return reply('not_running', 'No function is running in the open editor tab');
    reply('error', 'Could not reach the editor tab');
  } catch (e) {
    reply('error', String(e?.message || e));
  }
}

// Injected into the editor page; shares its globals with runInEditor (same isolated world).
// Returns 'clicked', 'pending' (the run has not pressed Run yet) or 'no_button'.
function stopInEditor({ id }) {
  const STOP_WORDS = /^(stop|stop execution|hentikan|berhenti|hentikan eksekusi|detener|arrêter|stoppen|parar|interrompi)$/i;
  const visible = (el) => !!(el && el.offsetParent);
  const enabled = (el) => !el.disabled && el.getAttribute('aria-disabled') !== 'true';
  const label = (el) => [el.getAttribute('aria-label'), el.getAttribute('data-tooltip'), el.innerText]
    .map((t) => (t || '').trim()).filter(Boolean);
  const inDialog = (el) => !!el.closest('[role="dialog"], [role="alertdialog"]');
  const isStop = (el) => visible(el) && enabled(el) && !inDialog(el) && label(el).some((t) => STOP_WORDS.test(t));
  const press = (el) => {
    const r = el.getBoundingClientRect();
    const init = { bubbles: true, cancelable: true, view: window, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
      el.dispatchEvent(new (type.startsWith('pointer') ? PointerEvent : MouseEvent)(type, init));
    }
  };

  // Tell a run still selecting its function not to press Run
  const requests = (self.__aspmStop = self.__aspmStop || {});
  if (id) requests[id] = requests[id] || 'requested';

  // Look in the toolbar that holds Run first, then anywhere on the page
  const buttons = (root) => [...root.querySelectorAll('button, [role="button"]')];
  let scope = document.querySelector('button[jsname="XvjrTb"]');
  for (let i = 0; scope && i < 4; i++) scope = scope.parentElement;
  const stop = (scope && buttons(scope).find(isStop)) || buttons(document).find(isStop);
  if (!stop) return id && !(self.__aspmStarted || {})[id] ? 'pending' : 'no_button';
  press(stop);
  if (id) requests[id] = 'clicked';
  return 'clicked';
}

// Injected into the editor page. Must be self-contained (no outer variables).
// Selectors use jsname attributes, which stay the same in every UI language.
async function runInEditor({ id, functionName, fileHint, timeoutMs }) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const progress = (stage, extra = {}) => chrome.runtime.sendMessage({ type: 'progress', id, stage, ...extra }).catch(() => {});
  const visible = (el) => !!(el && el.offsetParent);
  const waitFor = async (fn, ms, step = 200) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const value = fn();
      if (value) return value;
      await sleep(step);
    }
    return null;
  };
  // The editor ignores a bare .click(); it needs the full pointer/mouse sequence.
  const press = (el) => {
    const r = el.getBoundingClientRect();
    const init = { bubbles: true, cancelable: true, view: window, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
      el.dispatchEvent(new (type.startsWith('pointer') ? PointerEvent : MouseEvent)(type, init));
    }
  };

  const fileList = () => document.querySelector('[role="listbox"][jsname="wIVhvb"]') || document.querySelector('[role="listbox"][aria-label="Project files"]');
  const fnTrigger = () => document.querySelector('button[jsname="ZxTFFc"]')
    || document.querySelector('[role="listbox"][jsname="ZxTFFc"]')
    || document.querySelector('[role="listbox"][aria-label="Select function to run"]');
  const fnMenu = () => fnTrigger()?.closest('[jsname="oWScMd"]')?.querySelector('[role="menu"]')
    || [...document.querySelectorAll('ul[role="menu"][jsname="rymPhb"]')].find((m) => m.querySelector('[role="menuitemradio"][data-value]'))
    || document.querySelector('[role="listbox"][jsname="ZxTFFc"]')
    || document.querySelector('[role="listbox"][aria-label="Select function to run"]');
  const runButton = () => document.querySelector('button[jsname="XvjrTb"]');
  const logList = () => document.querySelector('[jsname="ikTLpc"]');

  const fileOptions = () => [...(fileList()?.querySelectorAll('[role="option"]') || [])];
  const fileName = (opt) => opt.innerText.trim().split('\n')[0];
  const fnOptions = () => [...(fnMenu()?.querySelectorAll('[role="menuitemradio"], [role="option"]') || [])];
  const selectedFn = () => fnMenu()?.querySelector('[role="menuitemradio"][aria-checked="true"], [role="option"][aria-selected="true"]')?.getAttribute('data-value')
    || fnTrigger()?.querySelector('[jsname="V67aGc"]')?.innerText?.trim();
  const readLogs = () => [...(logList()?.querySelectorAll('[role="listitem"]') || [])].map((row) => {
    const [time = '', level = '', ...rest] = row.innerText.split('\t');
    return { time: time.trim(), level: level.trim(), message: rest.join('\t').trim() };
  });
  const isError = (row) => /error|kesalahan|galat/i.test(row.level);
  const dialogs = () => [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].filter(visible);
  // Set by stopInEditor: 'requested' (don't start) or 'clicked' (Stop was pressed)
  const stopState = () => (self.__aspmStop || {})[id];
  const notStarted = { status: 'stopped', message: 'Stopped before the function started' };

  // The function dropdown is missing while the open file has no functions, so don't wait for it
  if (!(await waitFor(() => fileOptions().length && runButton(), 45000))) {
    return { status: 'editor_not_loaded', message: 'The Apps Script editor did not load. Is this Chrome signed in to the Google account that owns the script?' };
  }

  // 1. Open the file that defines the function (the toolbar only lists the open file's functions)
  progress('selecting');
  const gsFiles = fileOptions().map(fileName).filter((n) => n.endsWith('.gs'));
  const isHint = (n) => n.replace(/\.gs$/, '') === fileHint;
  const order = [...gsFiles.filter(isHint), ...gsFiles.filter((n) => !isHint(n))];
  let found = false;
  const hasFn = () => fnOptions().some((o) => o.getAttribute('data-value') === functionName);
  // aria-selected stays false for every file until one is clicked after the page loads
  const openFile = async (name) => {
    const opt = () => fileOptions().find((o) => fileName(o) === name);
    const selected = () => opt()?.getAttribute('aria-selected') === 'true';
    if (!opt()) return false;
    if (selected()) return true;
    opt().scrollIntoView({ block: 'nearest' });
    await sleep(100);
    press(opt());
    return !!(await waitFor(selected, 5000));
  };
  for (const name of order) {
    if (stopState()) return notStarted;
    if (!(await openFile(name))) continue;
    if (await waitFor(hasFn, isHint(name) ? 8000 : 2500)) {
      found = true;
      break;
    }
  }
  if (!found) {
    // Last resort: let the user open the file; keep watching instead of giving up
    const where = fileHint ? `${fileHint}.gs` : 'the file that defines it';
    progress('needs_file', { message: `Could not open the file automatically. Open ${where} in the editor tab to run ${functionName}().` });
    found = !!(await waitFor(() => stopState() || hasFn(), 120000, 500));
    if (stopState()) return notStarted;
  }
  if (!found) {
    return { status: 'function_not_found', message: `"${functionName}" was not found in ${order.join(', ') || 'any .gs file'}` };
  }

  // 2. Pick it in the function dropdown (open it by pressing the trigger, then press the target)
  if (selectedFn() !== functionName) {
    if (fnTrigger()?.getAttribute('aria-expanded') !== 'true') {
      const trigger = fnTrigger();
      const shown = trigger?.getAttribute('role') === 'listbox'
        ? (trigger.querySelector('[role="option"][aria-selected="true"]') || trigger)
        : trigger;
      if (shown) press(shown);
      await waitFor(() => fnTrigger()?.getAttribute('aria-expanded') === 'true', 3000);
    }
    const target = await waitFor(() => {
      const opt = fnOptions().find((o) => o.getAttribute('data-value') === functionName);
      return visible(opt) ? opt : null;
    }, 3000);
    if (target) press(target);
    await waitFor(() => selectedFn() === functionName, 3000);
  }
  if (selectedFn() !== functionName) {
    return { status: 'error', message: `Could not select "${functionName}" in the toolbar` };
  }

  // 3. Run and watch the execution log
  if (stopState()) return notStarted;
  const before = readLogs();
  const dialogsBefore = new Set(dialogs());
  const announced = new Set();
  (self.__aspmStarted = self.__aspmStarted || {})[id] = true;
  press(runButton());
  progress('started');

  const start = Date.now();
  let enabledSince = null;
  let stoppedAt = null;
  while (Date.now() - start < timeoutMs) {
    await sleep(500);

    // After Stop was pressed, wait briefly for the log to close the execution, then report it
    if (stopState() === 'clicked') {
      stoppedAt = stoppedAt ?? Date.now();
      const rows = readLogs();
      const kept = rows.length >= before.length && before.every((b, i) => JSON.stringify(b) === JSON.stringify(rows[i]));
      const fresh = kept ? rows.slice(before.length) : rows;
      const closed = fresh.length >= 2 && fresh[fresh.length - 1].level === fresh[0].level;
      if (closed || Date.now() - stoppedAt > 15000) return { status: 'stopped', logs: fresh };
      continue;
    }

    // Authorization / permission dialogs need the user: tell the app, then keep waiting
    for (const dialog of dialogs()) {
      if (dialogsBefore.has(dialog) || announced.has(dialog)) continue;
      announced.add(dialog);
      progress('needs_attention', { message: dialog.innerText.trim().replace(/\s+/g, ' ').slice(0, 300) });
    }

    const rows = readLogs();
    // If the panel kept the previous run, only look at what was added
    const kept = rows.length >= before.length && before.every((b, i) => JSON.stringify(b) === JSON.stringify(rows[i]));
    const fresh = kept ? rows.slice(before.length) : rows;

    // The run ends with a notice at the same level as the "Execution started" notice
    if (fresh.length >= 2 && fresh[fresh.length - 1].level === fresh[0].level) {
      await sleep(300);
      const finalRows = kept ? readLogs().slice(before.length) : readLogs();
      return { status: finalRows.some(isError) ? 'error' : 'completed', logs: finalRows };
    }

    // Fallback (e.g. an error with no closing notice): Run stays enabled after logs appeared
    enabledSince = runButton() && !runButton().disabled ? (enabledSince ?? Date.now()) : null;
    if (fresh.length && enabledSince && Date.now() - enabledSince > 8000 && !dialogs().some((d) => !dialogsBefore.has(d))) {
      return { status: fresh.some(isError) ? 'error' : 'finished', logs: fresh };
    }
  }
  return { status: 'timeout', logs: readLogs() };
}
