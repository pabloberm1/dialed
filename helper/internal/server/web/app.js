// Dialed Helper's own page: setup, the plugged-in watch, approvals, and Safari's handoff.
'use strict';
const $ = (id) => document.getElementById(id);
const api = async (path, opts = {}) => {
  const r = await fetch(path, { ...opts, headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) } });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(body.message || r.statusText), { body, status: r.status });
  return body;
};
const post = (path, body) => api(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== undefined && v !== false) e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return e;
};
const fmtBytes = (n) => n >= 1 << 30 ? (n / (1 << 30)).toFixed(1) + ' GB' : n >= 1 << 20 ? Math.round(n / (1 << 20)) + ' MB' : Math.round(n / 1024) + ' KB';
const SOURCE = { helper: 'installed by Dialed Helper', sdkmanager: "from Garmin's SDK Manager", system: 'already on this computer', env: 'from your settings' };

let status = null;
let setupJob = null;
let setupSnap = null;

async function refresh() {
  try {
    status = await api('/api/status');
  } catch (e) {
    $('summary').textContent = 'Not responding. Is Dialed Helper still open?';
    return;
  }
  render();
  const id = status.setupJob;
  if (id && id !== setupJob) setupJob = id;
  if (setupJob) {
    try { setupSnap = await api('/api/jobs/' + setupJob); } catch { setupSnap = null; }
    renderSetup();
  }
}

function render() {
  const s = status;
  $('version').textContent = 'v' + s.version;
  $('license-link').href = s.licenseUrl;
  $('license-link').target = '_blank';
  $('license-link').rel = 'noreferrer';
  const st = s.setup, w = s.watch;
  const ready = st.ready && (!w.connected || !w.supported || st.devices.includes(w.id));
  $('summary').textContent = !st.ready ? 'Finish setup below, then install faces from Dialed in one click.'
    : !ready ? `One step left: get the ${w.name} files from Garmin (below).`
    : w.connected && w.problem ? w.problem.title
      : w.connected ? `${w.short} connected. Install faces from Dialed.`
        : 'Ready. Plug in your watch, then use “Install on my watch” in Dialed.';

  // watch
  const ico = document.querySelector('.watch-ico');
  ico.className = 'watch-ico' + (w.connected ? (w.problem ? ' warn' : ' on') : '');
  $('watch-title').textContent = w.connected ? (w.problem ? w.problem.title : `${w.short} connected`) : 'No watch plugged in';
  $('watch-text').textContent = w.connected
    ? (w.problem ? w.problem.fix : [w.name, w.freeBytes ? fmtBytes(w.freeBytes) + ' free' : '', !w.supported ? "Dialed doesn't support this watch yet" : ''].filter(Boolean).join(' · '))
    : 'Plug your watch in with its Garmin cable, straight into the computer.';

  // pending approvals
  $('pending').hidden = !(s.pending && s.pending.length);
  $('pending-list').replaceChildren(...(s.pending || []).map((p) => el('div', { class: 'pend' },
    el('div', { class: 'grow' }, el('strong', {}, p.site), el('p', {}, 'wants to install faces on your watch. Check Dialed shows the same code.')),
    el('span', { class: 'code' }, p.code),
    el('button', { class: 'btn', onclick: () => post(`/api/pair/${p.id}/deny`).then(refresh) }, 'Don’t Allow'),
    el('button', { class: 'btn primary', onclick: () => post(`/api/pair/${p.id}/approve`).then(refresh) }, 'Allow'))));

  // sites
  const sites = s.sites || [];
  $('sites').replaceChildren(...(sites.length ? sites.map((o) => el('div', { class: 'site' },
    el('span', { class: 'grow' }, o.replace(/^https?:\/\//, '')),
    el('button', { class: 'btn small', onclick: () => post('/api/sites/forget', { origin: o }).then(refresh) }, 'Remove'))) : [el('p', { class: 'note' }, 'None yet. Dialed asks the first time you install from it.')]));

  $('autostart').checked = !!s.autoStart;
  renderSetup();
}

function renderSetup() {
  if (!status) return;
  const st = status.setup, w = status.watch;
  const steps = setupSnap && !setupSnap.finished ? setupSnap.steps : null;
  const want = w.connected && w.supported ? w.id : '';
  const wantName = w.connected && w.supported ? w.name : 'your watch';
  const items = [
    { id: 'java', title: 'Java runtime', ok: st.java.ok, detail: st.java.ok ? `Java ${st.java.version}, ${SOURCE[st.java.source] || ''}` : 'Downloaded for you (Eclipse Temurin, free)' },
    { id: 'sdk', title: 'Garmin Connect IQ SDK', ok: st.sdk.ok, detail: st.sdk.ok ? `SDK ${st.sdk.version}, ${SOURCE[st.sdk.source] || ''}` : "Downloaded for you from Garmin, once you accept Garmin's license" },
    { id: 'key', title: 'Developer key', ok: st.key.ok, detail: st.key.ok ? 'Made, kept in the helper’s folder' : 'Made for you; it signs your faces' },
    { id: 'device', title: 'Your watch’s files', ok: want ? st.devices.includes(want) : st.devices.length > 0,
      detail: want ? (st.devices.includes(want) ? `${wantName} ready` : `Needed for the ${wantName}: one sign-in with Garmin`)
        : st.devices.length ? `${st.devices.length} watch${st.devices.length > 1 ? 'es' : ''} ready` : 'Plug in your watch to see which files it needs' },
  ];
  $('checklist').replaceChildren(...items.map((it) => {
    const live = steps && steps.find((x) => x.id === it.id);
    const state = live && live.state !== 'pending' ? live.state : it.ok ? 'done' : 'todo';
    const detail = live && live.detail && live.state !== 'pending' ? live.detail : it.detail;
    return el('li', {},
      el('span', { class: 'dot ' + state }, state === 'done' || state === 'skipped' ? '✓' : state === 'failed' ? '!' : state === 'needs_user' ? '•' : ''),
      el('div', { class: 'li-text' }, el('div', {}, it.title), el('div', { class: 'li-detail' }, detail),
        live && live.state === 'running' && live.progress ? el('div', { class: 'bar' }, el('i', { style: `width:${Math.round(live.progress * 100)}%` })) : null));
  }));
  const allOk = items.every((i) => i.ok);
  const running = setupSnap && !setupSnap.finished;
  const needLicense = !st.licenseAccepted && !st.sdk.ok;
  const needDevice = st.ready && !items[3].ok && (want || (setupSnap && setupSnap.problem && setupSnap.problem.code === 'device_files'));
  $('license').hidden = !needLicense;
  $('device-guide').hidden = !needDevice;
  $('guide-device').textContent = wantName === 'your watch' ? 'your watch' : wantName;
  $('setup-go').hidden = allOk || (st.ready && needDevice);
  $('setup-go').disabled = running || (needLicense && !$('license-box').checked);
  $('setup-go').textContent = running ? 'Setting up…' : 'Set up';
  $('sdkm-go').hidden = !needDevice;
  $('sdkm-go').classList.toggle('primary', needDevice);
  const p = setupSnap && setupSnap.finished && setupSnap.state === 'failed' ? setupSnap.problem : null;
  $('setup-note').textContent = allOk ? 'All set. You won’t need this page again unless something changes.'
    : p ? `${p.title}. ${p.fix}` : 'Once, about 5 minutes. Dialed Helper does each step it can by itself.';
}

$('license-box').addEventListener('change', renderSetup);
$('setup-go').addEventListener('click', async () => {
  const st = status.setup;
  const body = { acceptLicense: !st.licenseAccepted && $('license-box').checked };
  try {
    const r = await post('/api/setup', body);
    setupJob = r.job;
    setupSnap = null;
  } catch (e) { $('setup-note').textContent = e.message; }
  refresh();
});
$('sdkm-go').addEventListener('click', async () => {
  $('sdkm-go').disabled = true;
  $('sdkm-go').textContent = 'Opening Garmin’s SDK Manager…';
  try { await post('/api/sdkmanager/open'); } catch (e) { $('setup-note').textContent = e.message; }
  $('sdkm-go').disabled = false;
  $('sdkm-go').textContent = 'Open Garmin’s SDK Manager';
});
$('watch-refresh').addEventListener('click', () => post('/api/watch/refresh').then(refresh, refresh));
$('autostart').addEventListener('change', (e) => post('/api/autostart', { enabled: e.target.checked }).then(refresh, refresh));
$('open-data').addEventListener('click', () => post('/api/open', { what: 'data' }));
$('open-dialed').addEventListener('click', () => post('/api/open', { what: 'dialed' }));

// ---------- handoff: Dialed in Safari opens this page and sends the face by postMessage ----------
const handoff = new URLSearchParams(location.search).has('handoff') || location.pathname === '/handoff';
let offer = null;

function setHero(state, title, text) {
  $('handoff').hidden = false;
  $('handoff-ring').className = 'ring' + (state === 'busy' ? ' spin' : state === 'ok' ? ' ok' : state === 'bad' ? ' bad' : '');
  $('handoff-title').textContent = title;
  $('handoff-text').textContent = text;
}
const tell = (msg) => { try { window.opener && offer && window.opener.postMessage({ type: 'dialed-helper:progress', ...msg }, offer.origin); } catch { /* opener gone */ } };

function startHandoff() {
  setHero('busy', 'Waiting for Dialed…', 'Keep the Dialed tab open; it’s sending your face.');
  window.addEventListener('message', (ev) => {
    const d = ev.data;
    if (!d || d.type !== 'dialed-helper:install' || !(d.zip instanceof ArrayBuffer)) return;
    if (!status || !(status.origins || []).includes(ev.origin) && !/^https?:\/\/(localhost|127\.0\.0\.1):\d+$/.test(ev.origin)) return;
    offer = { origin: ev.origin, zip: d.zip, name: String(d.name || 'your face').slice(0, 80), device: /^[a-z0-9_]{2,40}$/.test(d.device || '') ? d.device : '' };
    showOffer();
  });
  if (window.opener) window.opener.postMessage({ type: 'dialed-helper:ready', version: status && status.version }, '*');
  else setHero('bad', 'Open this from Dialed', 'In Dialed, choose Export › Install on my watch.');
}

function showOffer() {
  const w = status.watch;
  const site = offer.origin.replace(/^https?:\/\//, '');
  setHero('', `Install “${offer.name}”?`, w.connected && !w.problem ? `From ${site}, onto your ${w.short}.` : w.connected ? w.problem.fix : `From ${site}. Plug in your watch first.`);
  // The person's click in this page is the approval: a site can send a face, never install it.
  $('handoff-actions').replaceChildren(el('button', { class: 'btn primary', onclick: install, disabled: !status.setup.ready }, 'Install on my watch'));
  $('handoff-steps').replaceChildren();
}

async function install() {
  $('handoff-actions').replaceChildren();
  setHero('busy', 'Installing…', '');
  tell({ state: 'running' });
  let r;
  try {
    const q = offer.device ? '?device=' + offer.device : '';
    r = await fetch('/api/install' + q, { method: 'POST', headers: { 'Content-Type': 'application/zip' }, body: offer.zip }).then((x) => x.json());
  } catch (e) { setHero('bad', 'Couldn’t start', e.message); return; }
  if (!r.job) { setHero('bad', 'Couldn’t start', r.message || 'Try again.'); return; }
  for (;;) {
    await new Promise((res) => setTimeout(res, 400));
    const j = await api('/api/jobs/' + r.job);
    $('handoff-steps').replaceChildren(...j.steps.map((s) => el('li', {}, el('span', { class: 'dot ' + s.state }, s.state === 'done' ? '✓' : s.state === 'failed' ? '!' : ''), el('div', { class: 'li-text' }, s.title, el('div', { class: 'li-detail' }, s.detail || '')))));
    tell({ state: j.state, job: j });
    if (!j.finished) continue;
    if (j.state === 'done') {
      setHero('ok', 'On your watch', `On the watch: hold UP › Watch Face › pick “${j.result.name}”. You can close this window.`);
    } else {
      setHero('bad', j.problem.title, j.problem.fix);
      $('handoff-actions').replaceChildren(el('button', { class: 'btn', onclick: () => { refresh().then(showOffer); } }, 'Try again'));
      if (j.problem.log) $('handoff-steps').after(el('pre', { class: 'log' }, j.problem.log));
    }
    return;
  }
}

refresh().then(() => { if (handoff) startHandoff(); });
setInterval(refresh, 2000);
