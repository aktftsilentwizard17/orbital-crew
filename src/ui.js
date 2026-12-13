// Menu screens, controls sheet and in-flight help overlay.
const $ = (id) => document.getElementById(id);
const K = (t, c = '') => `<span class="key ${c}">${t}</span>`;
const OR = '<span class="or">or</span>';

import { ROLES, ROLE_IDS } from './roles.js';

export const CONTROL_GROUPS = [
  { title: 'FLY', rows: [
    [K('W') + OR + K('&uarr;'), 'Thrust forward'],
    [K('S') + OR + K('&darr;'), 'Reverse'],
    [K('A') + K('D') + OR + K('&larr;') + K('&rarr;'), 'Strafe left / right'],
    [K('Space', 'w') + K('C'), 'Up / down'],
    [K('Shift', 'w'), 'Boost (hold while thrusting)'],
    [K('X'), 'Brake'],
  ] },
  { title: 'AIM & STEER', rows: [
    [K('Mouse', 'w') + OR + K('Touchpad', 'w'), 'Look and steer'],
    [K('I') + K('K'), 'Pitch up / down (no mouse needed)'],
    [K('J') + K('L'), 'Turn left / right (no mouse needed)'],
    [K('Q') + K('E') + OR + K('U') + K('O'), 'Roll'],
  ] },
  { title: 'WEAPONS', rows: [
    [K('Left click', 'w') + OR + K('F'), 'Fire laser (watch the heat bar)'],
  ] },
  { title: 'SYSTEMS', rows: [
    [K('Z'), 'Flight assist on / off'],
    [K('R'), 'Engineer only: hold to repair a crewmate'],
    [K('H'), 'Show / hide this help'],
    [K('T'), 'Chat with your crew (multiplayer)'],
    [K('1') + K('2') + K('3') + K('4'), 'Quick call-outs to your crew'],
    [K('M'), 'Mute music'],
    [K('Esc', 'w'), 'Pause menu'],
  ] },
];

const MANUAL_ROWS = [
  [K('W', 's') + K('A', 's') + K('S', 's') + K('D', 's'), 'Thrust &amp; strafe'],
  [K('&uarr;', 's') + K('&larr;', 's') + K('&darr;', 's') + K('&rarr;', 's'), 'Same, with arrow keys'],
  [K('Mouse', 'w s'), 'Steer (or touchpad)'],
  [K('I', 's') + K('J', 's') + K('K', 's') + K('L', 's'), 'Steer with the keyboard'],
  [K('Click', 'w s') + OR + K('F', 's'), 'Fire laser'],
  [K('Shift', 'w s') + K('X', 's'), 'Boost / brake'],
  [K('Z', 's') + K('H', 's') + K('Esc', 's'), 'Assist / help / pause'],
];

const ICONS = { cargo: '&#128230;', ore: '&#9935;&#65039;', rescue: '&#128738;&#65039;', defense: '&#128737;&#65039;', lift: '&#127959;&#65039;', repair: '&#128295;', boss: '&#128126;', free: '&#129517;' };
const TIPS = [
  'Flight assist (Z) damps your drift. Turn it off for pure orbital physics and slingshot around planets.',
  'Docking at the station refuels and repairs you for free. Fuel is not infinite!',
  'Boost (Shift) burns fuel five times faster. Use it for the long hauls.',
  "Can't use the touchpad while holding keys? Steer with I J K L.",
  'Big asteroids drop more ore. Small ones drop faster.',
  'Brake (X) kills your speed, handy for rescue capsule docking.',
  'You can change ship colour in the Hangar. Your crewmates will see it.',
  'Pebble, the ship AI, gets serious during critical missions. Mostly.',
  'Co-op missions (Heavy Lift, Station Repair, Mothership) are way better with friends and different roles.',
  'Engineer? Hold R next to a damaged crewmate to repair their hull and refuel them.',
  'A Hauler counts as two ships when towing a heavy crate.',
];

export function createUI({ missions, profile, ship, cb }) {
  let current = 'home';
  let mode = 'home'; // home | paused
  const screens = ['home', 'missions', 'hangar', 'controls', 'settings', 'result', 'lobby'];

  const rows = (list) => list.map(([k, d]) => `<div class="crow"><div class="keys">${k}</div><div class="desc">${d}</div></div>`).join('');

  $('manual-body').innerHTML = rows(MANUAL_ROWS);
  $('controls-sheet').innerHTML = CONTROL_GROUPS.map((g) => `<div class="csec"><h3>${g.title}</h3>${rows(g.rows)}</div>`).join('')
    + `<div class="csec"><h3>TOUCHPAD TIPS</h3><div class="note">Some laptops ignore the touchpad while you are holding keys. If your ship will not turn while you thrust, steer with <b>I J K L</b> (or the mouse), or in Windows open <i>Settings &rarr; Bluetooth &amp; devices &rarr; Touchpad</i> and set the touchpad delay to <b>No delay</b>. You can also raise the sensitivity in Settings.</div></div>`;
  const hg = (g) => `<div class="hgrp"><h3>${g.title}</h3>${rows(g.rows)}</div>`;
  $('help').innerHTML = '<h4>HOW TO FLY</h4>'
    + `<div class="hcol">${hg(CONTROL_GROUPS[0])}${hg(CONTROL_GROUPS[1])}</div>`
    + `<div class="hcol">${hg(CONTROL_GROUPS[2])}${hg(CONTROL_GROUPS[3])}</div>`;

  function show(name) {
    current = name;
    for (const s of screens) $('screen-' + s).classList.toggle('hidden', s !== name);
    if (name === 'missions') buildMissions();
    $('ui').classList.remove('hidden');
  }
  function hide() { $('ui').classList.add('hidden'); }

  function buildMissions() {
    const list = $('missions');
    list.innerHTML = '';
    for (const m of missions) {
      const best = localStorage.getItem('oc_best_' + m.id);
      const card = document.createElement('button');
      card.className = 'card ' + m.id;
      card.innerHTML = `<div class="ico">${ICONS[m.id] || '&#128640;'}</div><h3>${m.title}</h3><p>${m.blurb}</p>
        <div class="meta"><span class="tag${m.coop ? ' coop' : ''}">${m.tag.toUpperCase()}</span>${best ? `<span class="best">BEST ${best}</span>` : '<span></span>'}</div>`;
      card.onclick = () => cb.start(m);
      list.appendChild(card);
    }
  }

  function buildHangar() {
    const sw = $('swatches');
    sw.innerHTML = '';
    ['#3ba7ff', '#ff5470', '#5dffb0', '#ffb347', '#c78bff', '#f2f2f2', '#ff8a3d', '#2fe0d0'].forEach((c) => {
      const b = document.createElement('button');
      b.className = 'sw' + (c === profile.color ? ' sel' : '');
      b.style.background = c; b.style.color = c;
      b.onclick = () => {
        profile.color = c; localStorage.setItem('oc_color', c);
        ship.setColor(c);
        [...sw.children].forEach((x) => x.classList.toggle('sel', x === b));
        cb.profileChanged?.();
      };
      sw.appendChild(b);
    });
    $('callsign').value = profile.callsign;
    $('callsign').oninput = (e) => {
      profile.callsign = e.target.value.trim() || 'Rookie';
      localStorage.setItem('oc_callsign', profile.callsign);
      cb.profileChanged?.();
    };
  }

  function buildRoles() {
    const box = $('roles');
    box.innerHTML = ROLE_IDS.map((id) => {
      const r = ROLES[id];
      return `<button class="role${profile.role === id ? ' sel' : ''}" data-role="${id}" style="--rc:${r.color}"><div class="ri">${r.icon}</div><div class="rn">${r.name.toUpperCase()}</div><div class="rb">${r.blurb}</div><ul>${r.perks.map((p) => `<li>${p}</li>`).join('')}</ul></button>`;
    }).join('');
    box.querySelectorAll('[data-role]').forEach((b) => {
      b.onclick = () => {
        profile.role = b.dataset.role; localStorage.setItem('oc_role', profile.role);
        box.querySelectorAll('[data-role]').forEach((x) => x.classList.toggle('sel', x === b));
        cb.profileChanged?.();
      };
    });
  }

  function buildSettings() {
    $('volume').value = profile.volume;
    $('volume').oninput = (e) => { profile.volume = Number(e.target.value); localStorage.setItem('oc_volume', profile.volume); cb.settings(); };
    $('sens').value = Math.round(profile.sens * 100);
    $('sens').oninput = (e) => { profile.sens = Number(e.target.value) / 100; localStorage.setItem('oc_sens', profile.sens); cb.settings(); };
    $('invert').checked = profile.invertY;
    $('invert').onchange = (e) => { profile.invertY = e.target.checked; localStorage.setItem('oc_invert', profile.invertY ? '1' : '0'); cb.settings(); };
    $('fx').checked = profile.fx;
    $('fx').onchange = (e) => { profile.fx = e.target.checked; localStorage.setItem('oc_fx', profile.fx ? '1' : '0'); cb.settings(); };
    $('scale').value = String(profile.scale);
    $('scale').onchange = (e) => { profile.scale = Number(e.target.value); localStorage.setItem('oc_scale', profile.scale); cb.settings(); };
  }

  // navigation
  document.querySelectorAll('[data-go]').forEach((b) => {
    b.addEventListener('click', () => {
      const go = b.dataset.go;
      if (go === 'home') open(mode);
      else show(go);
    });
  });
  $('btn-play').onclick = () => show('missions');
  $('btn-resume').onclick = () => cb.resume();
  $('btn-quit').onclick = () => cb.quit();
  $('btn-friends').onclick = () => cb.friends?.();
  $('btn-share').onclick = () => cb.share?.();
  $('res-share').onclick = () => cb.share?.(true);
  $('res-again').onclick = () => cb.again();

  let tipI = Math.floor(Math.random() * TIPS.length);
  const tick = () => { $('ticker').innerHTML = `<b>TIP</b>${TIPS[tipI++ % TIPS.length]}`; };
  tick();
  setInterval(tick, 7000);

  function open(m = 'home') {
    mode = m;
    $('paused-tag').classList.toggle('hidden', m !== 'paused');
    $('btn-resume').classList.toggle('hidden', m !== 'paused');
    $('btn-quit').classList.toggle('hidden', m !== 'paused');
    $('screen-home').classList.toggle('paused', m === 'paused');
    $('btn-play').textContent = m === 'paused' ? 'MISSIONS' : 'PLAY';
    buildHangar(); buildRoles(); buildSettings();
    show('home');
  }

  function setAwards(list) {
    $('res-awards').innerHTML = list && list.length
      ? '<div class="aw-title">CREW HIGHLIGHTS</div>' + list.map((a) => `<div class="aw${a.me ? ' me' : ''}"><div class="ai">${a.icon}</div><div><b>${a.title}</b><span class="who">${String(a.who).replace(/[<>&]/g, '')}</span><div class="ab">${a.blurb}</div></div></div>`).join('')
      : '';
  }

  function showResult({ success, title, rank, lines, awards }) {
    setAwards(awards);
    $('res-title').textContent = title;
    $('res-title').style.color = success ? 'var(--good)' : 'var(--bad)';
    $('res-rank').textContent = success ? rank : '✖';
    document.querySelector('.result').classList.toggle('fail', !success);
    $('res-lines').innerHTML = lines.join('<br>');
    show('result');
  }

  // in-flight help
  function toggleHelp(force) {
    const h = $('help');
    h.classList.remove('flash');
    h.classList.toggle('hidden', force === undefined ? !h.classList.contains('hidden') : !force);
  }
  function flashHelp() {
    const h = $('help');
    h.classList.remove('hidden', 'flash');
    void h.offsetWidth;
    h.classList.add('flash');
    clearTimeout(flashHelp.t);
    flashHelp.t = setTimeout(() => { if (h.classList.contains('flash')) h.classList.add('hidden'); h.classList.remove('flash'); }, 4200);
  }

  buildHangar(); buildRoles(); buildSettings();
  return { open, show, hide, showResult, setAwards, buildRoles, toggleHelp, flashHelp, get mode() { return mode; }, get current() { return current; } };
}
