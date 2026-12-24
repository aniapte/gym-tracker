'use strict';
// Gym Tracker: vanilla JS, no build step. All data lives in this browser (localStorage, one JSON blob).
(function () {
  const VERSION = '1.0.0';
  const APP_SRC = ((document.currentScript && document.currentScript.src) || 'unknown').split('/').pop();   // e.g. app.js?v=bd6883
  // First 6 characters of the GitHub commit this page was built from (see version.js).
  const BUILD = /^[0-9a-f]{6}$/.test(window.GT_COMMIT || '') ? window.GT_COMMIT : 'local';
  const BUILD_FULL = /^[0-9a-f]{40}$/.test(window.GT_COMMIT_FULL || '') ? window.GT_COMMIT_FULL : '';
  const COMMITS_URL = 'https://github.com/aniapte/gym-tracker/commits/' + (BUILD_FULL || 'main');
  const KEY = 'gymtracker.data.v1';
  const UIKEY = 'gymtracker.ui.v1';
  const THEMEKEY = 'gymtracker.theme';
  const EXPKEY = 'gymtracker.lastExport';
  const DEFAULT_LINK = 'https://www.google.com/search?q=site%3Aexrx.net+{name}';
  const STEPS = [0.5, 1, 2, 5];   // weight step choices (kg) for the - and + buttons
  const DEFAULT_STEP = 2;
  const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  // ---------- small helpers ----------
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, '0');
  const dstr = dt => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
  const today = () => dstr(new Date());
  const pd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(pd(s).getTime());
  const fmtDay = s => { const d = pd(s); return `${DOW[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}`; };
  const fmtDayShort = s => { const d = pd(s); return `${DOW[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]}`; };
  const fw = w => String(Math.round(w * 100) / 100);
  const num = v => parseFloat(String(v).replace(',', '.'));
  const safeUrl = u => (/^https?:\/\//i.test(u) ? u : '#');
  const ls = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } };

  // ---------- data ----------
  const defaults = () => ({ v: 1, settings: { step: DEFAULT_STEP, reps: [5, 8, 10, 12], link: DEFAULT_LINK }, exercises: [], sets: [] });
  let loadWarn = '';

  function normalize(d) {
    const out = defaults();
    d = d && typeof d === 'object' ? d : {};
    const s = d.settings || {};
    if (STEPS.includes(Number(s.step))) out.settings.step = Number(s.step);   // older saves with 2.5 fall back to the default
    if (Array.isArray(s.reps)) {
      const reps = s.reps.map(Number).filter(n => Number.isInteger(n) && n > 0 && n < 1000).slice(0, 8);
      if (reps.length) out.settings.reps = reps;
    }
    if (typeof s.link === 'string' && /^https?:\/\//i.test(s.link.trim())) out.settings.link = s.link.trim();
    out.exercises = (Array.isArray(d.exercises) ? d.exercises : [])
      .filter(e => e && e.id && e.name)
      .map(e => ({ id: String(e.id), name: String(e.name), url: e.url ? String(e.url) : '', archived: !!e.archived, created: Number(e.created) || 0 }));
    const ids = new Set(out.exercises.map(e => e.id));
    out.sets = (Array.isArray(d.sets) ? d.sets : [])
      .filter(x => x && x.id && ids.has(String(x.ex)) && isDate(String(x.d)) && isFinite(Number(x.w)) && Number(x.w) >= 0 && Number(x.r) > 0)
      .map(x => ({ id: String(x.id), ex: String(x.ex), d: String(x.d), t: Number(x.t) || 0, w: Number(x.w), r: Math.round(Number(x.r)), n: x.n ? String(x.n) : '' }));
    return out;
  }

  function load() {
    let raw;
    try { raw = localStorage.getItem(KEY); } catch (e) { loadWarn = 'Browser storage is blocked, so nothing can be saved.'; return defaults(); }
    if (!raw) return defaults();
    try { return normalize(JSON.parse(raw)); } catch (e) {
      lsSet(KEY + '.corrupt', raw);
      loadWarn = 'Saved data could not be read. A copy is kept in this browser under gymtracker.data.v1.corrupt.';
      return defaults();
    }
  }

  let data = load();
  let ui = Object.assign({ tab: 'log', sel: '' }, (() => { try { return JSON.parse(ls(UIKEY)) || {}; } catch (e) { return {}; } })());
  if (!['log', 'hist', 'ex', 'data'].includes(ui.tab)) ui.tab = 'log';
  let curW = null;       // working weight for the selected exercise
  let hq = '';           // history filter text
  let hmax = 30;         // history days shown (lazy: "Show older" adds more)
  let openDays = null;   // history days expanded (null = only the latest)
  let deferredInstall = null;

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(data)); return true; } catch (e) { toast('Save failed: browser storage is full or blocked'); return false; }
  }
  const persistUi = () => lsSet(UIKEY, JSON.stringify({ tab: ui.tab, sel: ui.sel }));

  const exMap = () => new Map(data.exercises.map(e => [e.id, e]));
  const byTime = (a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.t - b.t);
  const setsOf = id => data.sets.filter(s => s.ex === id).sort(byTime);
  const linkFor = e => (e.url || data.settings.link).replace('{name}', encodeURIComponent(e.name));

  function recentEx(n) {
    const m = exMap(), seen = new Set(), out = [];
    for (const s of [...data.sets].sort(byTime).reverse()) {
      if (seen.has(s.ex)) continue;
      seen.add(s.ex);
      const e = m.get(s.ex);
      if (e && !e.archived) out.push(e);
      if (out.length >= n) return out;
    }
    for (const e of data.exercises) {
      if (out.length >= n) break;
      if (!e.archived && !seen.has(e.id)) { seen.add(e.id); out.push(e); }
    }
    return out;
  }
  function lastSession(id) {
    const ss = setsOf(id).filter(s => s.d !== today());
    if (!ss.length) return null;
    const d = ss[ss.length - 1].d;
    return { d, sets: ss.filter(s => s.d === d) };
  }
  function lastWeight(id) { const ss = setsOf(id); return ss.length ? ss[ss.length - 1].w : null; }
  function groupW(sets) {
    const g = [];
    for (const s of sets) {
      const l = g[g.length - 1];
      if (l && l.w === s.w) { l.r.push(s.r); l.ids.push(s.id); } else g.push({ w: s.w, r: [s.r], ids: [s.id] });
    }
    return g;
  }
  const groupTxt = sets => groupW(sets).map(g => `${fw(g.w)}\u00d7${g.r.join('\u00b7')}`).join('  ');

  // ---------- toast + modal ----------
  let toastTimer = null;
  function toast(msg, undoFn) {
    $('#tmsg').textContent = msg;
    const u = $('#tundo');
    u.hidden = !undoFn;
    u.onclick = undoFn ? () => { hideToast(); undoFn(); } : null;
    $('#toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, undoFn ? 6000 : 3000);
  }
  function hideToast() { $('#toast').hidden = true; }

  function modal(title, body, actions) {
    closeModal();
    const o = document.createElement('div');
    o.className = 'ov'; o.id = 'modal';
    o.innerHTML = `<div class="dlg" role="dialog" aria-modal="true"><div class="dt">${esc(title)}</div><div class="db">${body}</div><div class="da"></div></div>`;
    const da = $('.da', o);
    actions.forEach(a => {
      const b = document.createElement('button');
      b.className = 'btn ' + (a.cls || '');
      b.textContent = a.label;
      b.addEventListener('click', () => { if (a.fn && a.fn(o, b) === false) return; closeModal(); });
      da.appendChild(b);
    });
    o.addEventListener('click', ev => { if (ev.target === o) closeModal(); });
    document.body.appendChild(o);
    const f = $('input', o);
    if (f) { f.focus(); if (f.select) f.select(); }
    return o;
  }
  function closeModal() { const o = $('#modal'); if (o) o.remove(); }

  // ---------- rendering ----------
  const view = $('#view');

  function render() {
    ui.tab = ['log', 'hist', 'ex', 'data'].includes(ui.tab) ? ui.tab : 'log';
    $$('nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === ui.tab));
    $('#today').textContent = fmtDay(today());
    ({ log: rLog, hist: rHist, ex: rEx, data: rData })[ui.tab]();
    renderBanner();
    persistUi();
  }

  function renderBanner() {
    const el = $('#banner');
    let msg = '';
    if (loadWarn) msg = loadWarn;
    else if (data.sets.length) {
      const last = Number(ls(EXPKEY)) || 0;
      const days = last ? Math.floor((Date.now() - last) / 864e5) : null;
      if (days === null) msg = 'Not backed up yet. Tap here, then Share file.';
      else if (days >= 7) msg = `Last backup ${days} days ago. Tap here to back up.`;
    }
    el.hidden = !msg;
    el.textContent = msg;
  }

  function rLog() {
    const sel = exMap().get(ui.sel);
    if (ui.sel && (!sel || sel.archived)) ui.sel = '';
    let h = `<div class="srch"><input id="exq" type="text" placeholder="Exercise: type to find or add" autocomplete="off" autocapitalize="words" enterkeyhint="done"><button class="ib" data-act="exq-clear" aria-label="Clear">\u2715</button></div><div id="matches"></div>`;
    h += `<div class="chips">${recentEx(8).map(e => `<button class="chip${e.id === ui.sel ? ' sel' : ''}" data-act="pick" data-id="${e.id}">${esc(e.name)}</button>`).join('')}</div>`;
    if (!data.exercises.some(e => !e.archived)) h += `<div class="empty">No exercises yet.<br>Type a name above, then tap + Add.</div>`;
    const cur = ui.sel ? exMap().get(ui.sel) : null;
    if (cur) h += panel(cur);
    h += todaySummary();
    view.innerHTML = h;
  }

  function panel(e) {
    const ss = setsOf(e.id), td = ss.filter(s => s.d === today()), ls0 = lastSession(e.id);
    if (curW == null) curW = lastWeight(e.id);
    if (curW == null) curW = 20;
    const rw = [];
    for (const s of [...ss].reverse()) { if (!rw.includes(s.w)) rw.push(s.w); if (rw.length >= 4) break; }
    let h = `<div class="card"><div class="hd"><b class="mono">${esc(e.name)}</b><a class="lnk" href="${esc(safeUrl(linkFor(e)))}" target="_blank" rel="noopener">info \u2197</a></div>`;
    h += ls0 ? `<div class="mut">Last ${fmtDayShort(ls0.d)}: <span class="mono">${esc(groupTxt(ls0.sets))}</span></div>` : `<div class="mut">No earlier sessions</div>`;
    h += `<div class="wrow"><button class="step" data-act="wdec" aria-label="Lower weight">\u2212</button><input id="w" class="mono" inputmode="decimal" value="${fw(curW)}" aria-label="Weight in kg"><span class="mut">kg</span><button class="step" data-act="winc" aria-label="Raise weight">+</button></div>`;
    if (rw.length) h += `<div class="chips">${rw.map(w => `<button class="chip sm mono" data-act="setw" data-w="${w}">${fw(w)}</button>`).join('')}</div>`;
    h += `<div class="lbl">Tap reps to log a set</div><div class="reps">${data.settings.reps.map(r => `<button class="rep" data-act="rep" data-r="${r}">${r}</button>`).join('')}<button class="rep alt" data-act="repx">other</button></div>`;
    if (td.length) h += `<div class="lbl">Today</div><div class="tl">${td.map((s, i) => `<button class="chip set mono" data-act="editset" data-id="${s.id}"><span class="mut">${i + 1}</span> ${fw(s.w)}\u00d7${s.r}</button>`).join('')}</div>`;
    return h + '</div>';
  }

  function todaySummary() {
    const t = today(), m = exMap();
    const ts = data.sets.filter(s => s.d === t).sort(byTime);
    let h = `<div class="sec">${fmtDay(t)}${ts.length ? ` \u00b7 ${ts.length} sets` : ''}</div>`;
    if (!ts.length) return h + '<div class="mut pad">Nothing logged today</div>';
    const by = new Map();
    for (const s of ts) { if (!by.has(s.ex)) by.set(s.ex, []); by.get(s.ex).push(s); }
    for (const [id, ss] of by) {
      const e = m.get(id);
      h += `<div class="line"><button class="lk" data-act="pick" data-id="${id}">${esc(e ? e.name : '?')}</button><span class="mono mut">${esc(groupTxt(ss))}</span></div>`;
    }
    return h;
  }

  function showMatches() {
    const input = $('#exq'), box = $('#matches');
    if (!input || !box) return;
    const q = input.value.trim().replace(/\s+/g, ' '), ql = q.toLowerCase();
    if (!q) { box.innerHTML = ''; return; }
    const ms = data.exercises.filter(e => e.name.toLowerCase().includes(ql))
      .sort((a, b) => (a.archived - b.archived) || a.name.localeCompare(b.name)).slice(0, 8);
    const exact = data.exercises.some(e => e.name.toLowerCase() === ql);
    box.innerHTML = ms.map(e => `<button class="mrow" data-act="pick" data-id="${e.id}">${esc(e.name)}${e.archived ? ' <span class="mut">(removed, tap to restore)</span>' : ''}</button>`).join('')
      + (exact ? '' : `<button class="mrow add" data-act="addex" data-name="${esc(q)}">+ Add \u201c${esc(q)}\u201d</button>`);
  }

  function rHist() {
    const keep = document.activeElement && document.activeElement.id === 'hq';
    const m = exMap(), q = hq.trim().toLowerCase();
    let ss = data.sets;
    if (q) ss = ss.filter(s => { const e = m.get(s.ex); return (e && e.name.toLowerCase().includes(q)) || s.n.toLowerCase().includes(q); });
    const days = [...new Set(ss.map(s => s.d))].sort().reverse();
    if (openDays === null) openDays = new Set(days.slice(0, 1));
    let h = `<div class="srch"><input id="hq" type="text" placeholder="Filter by exercise or note (Esc clears)" value="${esc(hq)}" autocomplete="off"><button class="ib" data-act="hq-clear" aria-label="Clear">\u2715</button></div>`;
    h += `<div class="mut pad">${ss.length} sets \u00b7 ${days.length} days</div>`;
    if (!days.length) h += `<div class="empty">${data.sets.length ? 'No match.' : 'No sets logged yet.'}</div>`;
    days.slice(0, hmax).forEach(d => {
      const ds = ss.filter(s => s.d === d).sort(byTime);
      const open = q ? true : openDays.has(d);
      const exCount = new Set(ds.map(s => s.ex)).size;
      h += `<button class="dh" data-act="day" data-d="${d}"><span class="d">${fmtDay(d)}</span><span class="c">${ds.length} sets \u00b7 ${exCount} ex</span><span class="mut">${open ? '\u25be' : '\u25b8'}</span></button>`;
      if (open) {
        const by = new Map();
        for (const s of ds) { if (!by.has(s.ex)) by.set(s.ex, []); by.get(s.ex).push(s); }
        h += '<div class="dbody">';
        for (const [id, xs] of by) {
          const e = m.get(id);
          h += `<div class="line"><button class="lk" data-act="pick" data-id="${id}">${esc(e ? e.name : '?')}</button><span class="sets">`
            + groupW(xs).map(g => `<span class="wg"><b class="mono">${fw(g.w)}\u00d7</b>${g.r.map((r, j) => `<button class="chip set mono" data-act="editset" data-id="${g.ids[j]}">${r}</button>`).join('')}</span>`).join('')
            + '</span></div>';
        }
        h += '</div>';
      }
    });
    if (days.length > hmax) h += `<button class="btn" style="width:100%;margin-top:6px" data-act="older">Show older (${days.length - hmax} more days)</button>`;
    view.innerHTML = h;
    if (keep) { const i = $('#hq'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
  }

  function rEx() {
    const cnt = new Map();
    data.sets.forEach(s => cnt.set(s.ex, (cnt.get(s.ex) || 0) + 1));
    const act = data.exercises.filter(e => !e.archived).sort((a, b) => a.name.localeCompare(b.name));
    const arc = data.exercises.filter(e => e.archived).sort((a, b) => a.name.localeCompare(b.name));
    let h = `<div class="srch"><input id="newex" type="text" placeholder="New exercise name" autocomplete="off" autocapitalize="words" enterkeyhint="done"><button class="btn pri" data-act="addex2">Add</button></div>`;
    h += `<div class="mut pad">\u201cinfo \u2197\u201d opens each exercise\u2019s link. Default link set in Data \u2192 Settings.</div>`;
    h += act.length ? act.map(e => `<div class="line ex"><span class="exn mono">${esc(e.name)}</span><span class="mut">${cnt.get(e.id) || 0} sets</span><a class="lnk" href="${esc(safeUrl(linkFor(e)))}" target="_blank" rel="noopener">info \u2197</a><button class="ib" data-act="exedit" data-id="${e.id}" aria-label="Edit">\u270e</button><button class="ib" data-act="exrm" data-id="${e.id}" aria-label="Remove">\u2715</button></div>`).join('') : '<div class="empty">No exercises yet.</div>';
    if (arc.length) {
      h += '<div class="sec">Removed (history kept)</div>';
      h += arc.map(e => `<div class="line ex"><span class="exn mono mut">${esc(e.name)}</span><span class="mut">${cnt.get(e.id) || 0} sets</span><button class="btn" data-act="exrestore" data-id="${e.id}">Restore</button></div>`).join('');
    }
    view.innerHTML = h;
  }

  function rData() {
    const bytes = new Blob([JSON.stringify(data)]).size;
    const last = Number(ls(EXPKEY)) || 0;
    const ago = last ? `${fmtDay(dstr(new Date(last)))} (${Math.floor((Date.now() - last) / 864e5)} d ago)` : 'never';
    const st = data.settings;
    let h = '<div class="sec">Backup and sharing</div>';
    h += `<div class="grid"><button class="btn pri" data-act="share">Share file\u2026</button><button class="btn" data-act="dljson">Download JSON</button><button class="btn" data-act="dlcsv">Download CSV</button><button class="btn" data-act="import">Import file\u2026</button></div><input type="file" id="file" hidden>`;
    h += `<div class="mut pad">${data.sets.length} sets \u00b7 ${data.exercises.length} exercises \u00b7 ${(bytes / 1024).toFixed(1)} KB \u00b7 last backup: ${esc(ago)}</div><div class="mut pad" id="persist"></div>`;
    if (deferredInstall) h += `<button class="btn" data-act="install" style="margin:4px 0">Install app on this device</button>`;
    h += `<button class="btn" data-act="update" style="margin:4px 0">Check for update</button>`;
    h += '<div class="sec">Settings (saved as you change them)</div>';
    h += `<label class="fld">Weight step (kg)<select id="s-step">${STEPS.map(v => `<option value="${v}"${v === st.step ? ' selected' : ''}>${v}</option>`).join('')}</select></label>`;
    h += `<label class="fld">Rep buttons (numbers, comma separated)<input id="s-reps" type="text" inputmode="numeric" value="${esc(st.reps.join(', '))}"></label>`;
    h += `<label class="fld">Default info link ({name} becomes the exercise name)<input id="s-link" type="url" value="${esc(st.link)}"></label>`;
    h += '<div class="sec">Danger</div><button class="btn dng" data-act="erase">Erase all data\u2026</button>';
    h += `<div class="mut pad">Gym Tracker v${VERSION} \u00b7 build <a class="mono" href="${COMMITS_URL}" target="_blank" rel="noopener">${BUILD}</a>. Data lives only in this browser. Use Share file to keep a copy (for example in WhatsApp).</div>`;
    view.innerHTML = h;
    if (navigator.storage && navigator.storage.persisted) {
      navigator.storage.persisted().then(p => {
        const el = $('#persist');
        if (el) el.textContent = p ? 'Storage: protected (the browser will not clear it on its own).' : 'Storage: not protected. Install to the home screen and back up often.';
      }).catch(() => {});
    }
  }

  // ---------- actions ----------
  function readW() { const el = $('#w'); const v = num(el ? el.value : curW); return isFinite(v) && v >= 0 ? v : null; }

  function pick(id) {
    const e = exMap().get(id);
    if (!e) return;
    if (e.archived) { e.archived = false; save(); }
    ui.sel = id; ui.tab = 'log'; curW = lastWeight(id);
    render();
    window.scrollTo(0, 0);
  }

  function addExercise(name) {
    name = name.trim().replace(/\s+/g, ' ');
    if (!name) return null;
    let e = data.exercises.find(x => x.name.toLowerCase() === name.toLowerCase());
    if (!e) {
      e = { id: uid(), name, url: '', archived: false, created: Date.now() };
      data.exercises.push(e);
      if (!save()) { data.exercises.pop(); return null; }
    }
    return e;
  }

  function logSet(r) {
    const e = exMap().get(ui.sel);
    if (!e) return;
    const w = readW();
    if (w == null) { toast('Enter a weight first'); return; }
    const s = { id: uid(), ex: e.id, d: today(), t: Date.now(), w, r, n: '' };
    data.sets.push(s);
    if (!save()) { data.sets.pop(); return; }
    curW = w;
    const n = data.sets.filter(x => x.ex === e.id && x.d === s.d).length;
    if (navigator.vibrate) navigator.vibrate(25);
    render();
    toast(`${e.name}, set ${n}: ${fw(w)} kg \u00d7 ${r}`, () => { data.sets = data.sets.filter(x => x.id !== s.id); save(); render(); });
  }

  function askReps() {
    modal('Reps', '<input id="m-r" type="text" inputmode="numeric" placeholder="e.g. 6">', [
      { label: 'Log set', cls: 'pri', fn: o => { const r = parseInt($('#m-r', o).value, 10); if (!(r > 0 && r < 1000)) { toast('Enter reps as a number'); return false; } setTimeout(() => logSet(r), 0); } },
      { label: 'Cancel' },
    ]);
  }

  function editSet(id) {
    const s = data.sets.find(x => x.id === id);
    if (!s) return;
    const e = exMap().get(s.ex);
    let armed = false;
    modal(e ? e.name : 'Set',
      `<label class="fld">Weight (kg)<input id="m-w" type="text" inputmode="decimal" value="${fw(s.w)}"></label>`
      + `<label class="fld">Reps<input id="m-r" type="text" inputmode="numeric" value="${s.r}"></label>`
      + `<label class="fld">Date<input id="m-d" type="date" value="${s.d}"></label>`
      + `<label class="fld">Note<input id="m-n" type="text" value="${esc(s.n)}"></label>`, [
        { label: 'Save', cls: 'pri', fn: o => {
          const w = num($('#m-w', o).value), r = parseInt($('#m-r', o).value, 10), d = $('#m-d', o).value;
          if (!(w >= 0) || !(r > 0) || !isDate(d)) { toast('Check weight, reps and date'); return false; }
          s.w = w; s.r = r; s.d = d; s.n = $('#m-n', o).value.trim();
          save(); render();
        } },
        { label: 'Delete', cls: 'dng', fn: (o, b) => {
          if (!armed) { armed = true; b.textContent = 'Sure?'; return false; }
          data.sets = data.sets.filter(x => x.id !== id); save(); render();
        } },
        { label: 'Cancel' },
      ]);
  }

  function editExercise(id) {
    const e = exMap().get(id);
    if (!e) return;
    modal('Edit exercise',
      `<label class="fld">Name<input id="m-name" type="text" value="${esc(e.name)}"></label>`
      + `<label class="fld">Info link (blank = default)<input id="m-url" type="url" value="${esc(e.url)}" placeholder="https://\u2026"></label>`, [
        { label: 'Save', cls: 'pri', fn: o => {
          const name = $('#m-name', o).value.trim().replace(/\s+/g, ' '), url = $('#m-url', o).value.trim();
          if (!name) { toast('Name cannot be empty'); return false; }
          if (data.exercises.some(x => x.id !== e.id && x.name.toLowerCase() === name.toLowerCase())) { toast('Another exercise has that name'); return false; }
          if (url && !/^https?:\/\//i.test(url)) { toast('Link must start with http:// or https://'); return false; }
          e.name = name; e.url = url; save(); render();
        } },
        { label: 'Cancel' },
      ]);
  }

  function removeExercise(id) {
    const e = exMap().get(id);
    if (!e) return;
    const n = data.sets.filter(s => s.ex === id).length;
    if (n) {
      modal('Remove exercise', `<p>Hide \u201c${esc(e.name)}\u201d from your lists? Its ${n} logged sets stay in History, and you can restore it later.</p>`, [
        { label: 'Hide', cls: 'pri', fn: () => { e.archived = true; if (ui.sel === id) ui.sel = ''; save(); render(); } },
        { label: 'Cancel' },
      ]);
    } else {
      modal('Delete exercise', `<p>Delete \u201c${esc(e.name)}\u201d? It has no logged sets.</p>`, [
        { label: 'Delete', cls: 'dng', fn: () => { data.exercises = data.exercises.filter(x => x.id !== id); if (ui.sel === id) ui.sel = ''; save(); render(); } },
        { label: 'Cancel' },
      ]);
    }
  }

  // ---------- export / import ----------
  const exportObj = () => ({ app: 'gym-tracker', v: 1, exportedAt: new Date().toISOString(), settings: data.settings, exercises: data.exercises, sets: [...data.sets].sort(byTime) });
  const fileName = ext => `gym-tracker-${today()}.${ext}`;
  const markExported = () => { lsSet(EXPKEY, String(Date.now())); renderBanner(); if (ui.tab === 'data') rData(); };

  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  function toCsv() {
    const m = exMap(), cnt = new Map();
    const rows = [['date', 'day', 'exercise', 'set', 'weight_kg', 'reps', 'note']];
    [...data.sets].sort(byTime).forEach(s => {
      const k = s.d + '|' + s.ex;
      cnt.set(k, (cnt.get(k) || 0) + 1);
      const e = m.get(s.ex);
      rows.push([s.d, DOW[pd(s.d).getDay()], e ? e.name : '', cnt.get(k), fw(s.w), s.r, s.n]);
    });
    return '\ufeff' + rows.map(r => r.map(c => (/[",\r\n]/.test(String(c)) ? '"' + String(c).replace(/"/g, '""') + '"' : c)).join(',')).join('\r\n') + '\r\n';
  }

  async function share() {
    const text = JSON.stringify(exportObj(), null, 1);
    // Android Chrome refuses to share application/json files ("Permission denied", seen on the
    // real phone), but accepts plain text. So share the same JSON as a .txt file. Import reads
    // either. Only ONE attempt is made: a failed share() uses up the tap's permission, so a
    // second attempt would always fail with "must be handling a user gesture".
    const tries = [new File([text], fileName('json') + '.txt', { type: 'text/plain' })];
    // Debug lines: shown in a dialog if sharing does not work, so the reason is visible.
    const dbg = [
      'build: ' + BUILD,
      'app.js address: ' + APP_SRC,
      'secure context: ' + window.isSecureContext,
      'navigator.share: ' + (typeof navigator.share),
      'navigator.canShare: ' + (typeof navigator.canShare),
      'installed app: ' + (matchMedia('(display-mode: standalone)').matches),
      'user agent: ' + navigator.userAgent,
    ];
    try {
      for (const f of tries) {
        let can = 'n/a';
        try { can = navigator.canShare ? String(navigator.canShare({ files: [f] })) : 'no canShare'; } catch (e) { can = 'threw ' + e.name + ': ' + e.message; }
        dbg.push('canShare(' + f.name.split('.').slice(1).join('.') + ', ' + f.type + '): ' + can);
        if (can === 'true') {
          try {
            await navigator.share({ files: [f], title: 'Gym Tracker backup' });
            markExported(); toast('Shared');
            return;
          } catch (e) {
            if (e && e.name === 'AbortError') return;   // you closed the share sheet
            dbg.push('share() failed: ' + (e && e.name) + ': ' + (e && e.message));
          }
        }
      }
    } catch (e) { dbg.push('unexpected: ' + (e && e.name) + ': ' + (e && e.message)); }
    download(new Blob([text], { type: 'application/json' }), fileName('json'));
    markExported(); toast('File downloaded instead');
    const report = dbg.join('\n');
    modal('Sharing did not work', `<p>The file was downloaded instead. This is the reason:</p><pre class="mono dbg">${esc(report)}</pre>`, [
      { label: 'Copy report', fn: () => { try { navigator.clipboard.writeText(report); toast('Report copied'); } catch (e) { toast('Copy failed'); } return false; } },
      { label: 'Close', cls: 'pri' },
    ]);
  }

  // Merge incoming data into cur. Same set id = same set (skipped). Exercises match by id, then by name.
  function mergeData(cur, incRaw) {
    const inc = normalize(incRaw);
    const byId = new Map(cur.exercises.map(e => [e.id, e]));
    const byName = new Map(cur.exercises.map(e => [e.name.toLowerCase(), e]));
    const idMap = new Map();
    let newEx = 0;
    for (const e of inc.exercises) {
      let t = byId.get(e.id) || byName.get(e.name.toLowerCase());
      if (!t) { t = Object.assign({}, e); cur.exercises.push(t); byId.set(t.id, t); byName.set(t.name.toLowerCase(), t); newEx++; }
      idMap.set(e.id, t.id);
    }
    const have = new Set(cur.sets.map(s => s.id));
    let added = 0, skipped = 0;
    for (const s of inc.sets) {
      if (have.has(s.id)) { skipped++; continue; }
      cur.sets.push(Object.assign({}, s, { ex: idMap.get(s.ex) }));
      have.add(s.id); added++;
    }
    return { added, skipped, newEx };
  }

  async function doImport(file) {
    let inc;
    try { inc = JSON.parse(await file.text()); } catch (e) { toast('That file is not a Gym Tracker backup'); return; }
    if (!inc || !Array.isArray(inc.sets) || !Array.isArray(inc.exercises)) { toast('That file is not a Gym Tracker backup'); return; }
    const clone = normalize(JSON.parse(JSON.stringify(data)));
    const r = mergeData(clone, inc);
    modal('Import', `<p>${r.added} new sets and ${r.newEx} new exercises will be added.<br>${r.skipped} sets are already here and will be skipped.<br>Nothing is deleted.</p>`, [
      { label: r.added || r.newEx ? 'Add' : 'OK', cls: 'pri', fn: () => { if (r.added || r.newEx) { data = clone; save(); render(); toast('Import done'); } } },
      { label: 'Cancel' },
    ]);
  }

  // ---------- events ----------
  function exqSubmit() {
    const input = $('#exq');
    if (!input) return;
    const q = input.value.trim().replace(/\s+/g, ' '), ql = q.toLowerCase();
    if (!q) return;
    const exact = data.exercises.find(e => e.name.toLowerCase() === ql);
    const first = exact || data.exercises.find(e => e.name.toLowerCase().includes(ql));
    const e = first || addExercise(q);
    if (e) pick(e.id);
  }

  document.addEventListener('click', ev => {
    const nb = ev.target.closest('nav [data-tab]');
    if (nb) { ui.tab = nb.dataset.tab; render(); window.scrollTo(0, 0); return; }
    const t = ev.target.closest('[data-act]');
    if (!t) return;
    const a = t.dataset.act, id = t.dataset.id;
    switch (a) {
      case 'theme': setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); break;
      case 'gotodata': ui.tab = 'data'; render(); break;
      case 'pick': pick(id); break;
      case 'addex': { const e = addExercise(t.dataset.name); if (e) pick(e.id); break; }
      case 'exq-clear': { const i = $('#exq'); if (i) { i.value = ''; showMatches(); i.focus(); } break; }
      case 'wdec': case 'winc': {
        const st = data.settings.step, w = readW() != null ? readW() : (curW || 0);
        curW = Math.max(0, Math.round((w + (a === 'winc' ? st : -st)) * 100) / 100);
        $('#w').value = fw(curW);
        break;
      }
      case 'setw': curW = Number(t.dataset.w); $('#w').value = fw(curW); break;
      case 'rep': logSet(Number(t.dataset.r)); break;
      case 'repx': askReps(); break;
      case 'editset': editSet(id); break;
      case 'day': { const d = t.dataset.d; if (openDays.has(d)) openDays.delete(d); else openDays.add(d); rHist(); break; }
      case 'older': hmax += 30; rHist(); break;
      case 'hq-clear': hq = ''; hmax = 30; rHist(); break;
      case 'addex2': { const i = $('#newex'); const e = i && addExercise(i.value); if (e) { i.value = ''; render(); toast(`Added ${e.name}`); } break; }
      case 'exedit': editExercise(id); break;
      case 'exrm': removeExercise(id); break;
      case 'exrestore': { const e = exMap().get(id); if (e) { e.archived = false; save(); render(); } break; }
      case 'share': share(); break;
      case 'dljson': download(new Blob([JSON.stringify(exportObj(), null, 1)], { type: 'application/json' }), fileName('json')); markExported(); break;
      case 'dlcsv': download(new Blob([toCsv()], { type: 'text/csv' }), fileName('csv')); toast('CSV downloaded'); break;
      case 'import': { const f = $('#file'); if (f) { f.value = ''; f.click(); } break; }
      case 'install': if (deferredInstall) { deferredInstall.prompt(); deferredInstall = null; } break;
      case 'update': checkUpdate(true); break;
      case 'erase':
        modal('Erase all data', '<p>This deletes every exercise and set stored in this browser. It cannot be undone. Share a backup file first if you may want it back.</p>', [
          { label: 'Erase all', cls: 'dng', fn: () => { data = defaults(); ui.sel = ''; curW = null; save(); render(); toast('All data erased'); } },
          { label: 'Cancel' },
        ]);
        break;
    }
  });

  document.addEventListener('input', ev => {
    const id = ev.target.id;
    if (id === 'exq') showMatches();
    else if (id === 'w') { const v = num(ev.target.value); if (isFinite(v) && v >= 0) curW = v; }
    else if (id === 'hq') { hq = ev.target.value; hmax = 30; rHist(); }
  });

  document.addEventListener('change', ev => {
    const id = ev.target.id;
    if (id === 'file' && ev.target.files && ev.target.files[0]) { doImport(ev.target.files[0]); return; }
    if (id === 's-step') { data.settings.step = STEPS.includes(Number(ev.target.value)) ? Number(ev.target.value) : DEFAULT_STEP; save(); }
    else if (id === 's-reps') {
      const reps = ev.target.value.split(/[\s,;]+/).map(Number).filter(n => Number.isInteger(n) && n > 0 && n < 1000).slice(0, 8);
      if (!reps.length) { toast('Use numbers like 5, 8, 10, 12'); ev.target.value = data.settings.reps.join(', '); return; }
      data.settings.reps = reps; ev.target.value = reps.join(', '); save(); toast('Rep buttons saved');
    } else if (id === 's-link') {
      const v = ev.target.value.trim();
      if (!/^https?:\/\//i.test(v)) { toast('Link must start with http:// or https://'); ev.target.value = data.settings.link; return; }
      data.settings.link = v; save(); toast('Default link saved');
    }
  });

  document.addEventListener('keydown', ev => {
    if (ev.key === 'Escape') {
      if ($('#modal')) { closeModal(); return; }
      const id = ev.target && ev.target.id;
      if (id === 'hq' || (ui.tab === 'hist' && hq)) { hq = ''; hmax = 30; rHist(); return; }
      if (id === 'exq') { ev.target.value = ''; showMatches(); }
    } else if (ev.key === 'Enter') {
      const id = ev.target && ev.target.id;
      if ($('#modal') && ev.target.tagName === 'INPUT') { const b = $('#modal .btn.pri, #modal .btn'); if (b) b.click(); ev.preventDefault(); }
      else if (id === 'exq') exqSubmit();
      else if (id === 'newex') { const b = $('[data-act=addex2]'); if (b) b.click(); }
    }
  });

  function setTheme(t) {
    document.documentElement.dataset.theme = t;
    lsSet(THEMEKEY, t);
    const m = $('meta[name=theme-color]');
    if (m) m.setAttribute('content', t === 'dark' ? '#1e1e1e' : '#f3f3f3');
  }

  // ---------- updates ----------
  // The server's version.js says which commit is live. If it differs from the build this page
  // runs, reload once (data is saved on every action, so nothing is lost). A reload is tried
  // only once per target commit, so a stuck cache can never cause a reload loop.
  let lastCheck = 0;
  async function checkUpdate(manual) {
    if (!/^https?:$/.test(location.protocol)) { if (manual) toast('Not available here'); return; }
    if (!manual && Date.now() - lastCheck < 60000) return;
    lastCheck = Date.now();
    try {
      if (manual) toast('Checking\u2026');
      if ('serviceWorker' in navigator) { const reg = await navigator.serviceWorker.getRegistration(); if (reg) await reg.update().catch(() => {}); }
      const txt = await (await fetch('version.js', { cache: 'no-store' })).text();
      const m = /GT_COMMIT\s*=\s*"([0-9a-f]{6})"/.exec(txt);
      if (!m) { if (manual) toast('Cannot read the live version'); return; }
      if (m[1] === BUILD) { if (manual) toast('Up to date (build ' + BUILD + ')'); return; }
      if (sessionStorage.getItem('gt.reloadedFor') === m[1]) { if (manual) toast('New build ' + m[1] + ' is live but this page is stale. Close the app fully and reopen.'); return; }
      sessionStorage.setItem('gt.reloadedFor', m[1]);
      toast('Updating to build ' + m[1] + '\u2026');
      setTimeout(() => location.reload(), 600);
    } catch (e) { if (manual) toast('Check failed. Are you offline?'); }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkUpdate(false); });
  // A new service worker taking over means new files: reload once (not on the very first install).
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    const hadController = !!navigator.serviceWorker.controller;
    let swReloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !swReloaded) { swReloaded = true; location.reload(); } });
  }

  window.addEventListener('beforeinstallprompt', ev => { ev.preventDefault(); deferredInstall = ev; if (ui.tab === 'data') rData(); });

  // ---------- start ----------
  setTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');   // light is the default
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
  window.__gt = { normalize, mergeData, toCsv, get data() { return data; } };   // used by tests
  render();
  checkUpdate(false);
})();
