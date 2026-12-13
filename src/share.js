// Share feature: a share sheet (WhatsApp, Instagram story, X, Reddit, copy, native share) plus a
// generated 1080x1920 "story card" built from a real screenshot of the game.
import { ROLES } from './roles.js';

const CANON = 'https://aktftsilentwizard17.github.io/orbital-crew/';
const $ = (id) => document.getElementById(id);

export function baseUrl() {
  const h = location.hostname;
  if (h === 'localhost' || h === '127.0.0.1' || h === '') return CANON;
  return location.origin + location.pathname.replace(/index\.html$/, '');
}
const shortUrl = (u) => u.replace(/^https?:\/\//, '').replace(/\/$/, '');

function cover(x, img, w, h, dx = 0, dy = 0) {
  const s = Math.max(w / img.width, h / img.height);
  const iw = img.width * s, ih = img.height * s;
  x.drawImage(img, dx + (w - iw) / 2, dy + (h - ih) / 2, iw, ih);
}
function rrect(x, px, py, w, h, r) {
  x.beginPath(); x.moveTo(px + r, py); x.arcTo(px + w, py, px + w, py + h, r); x.arcTo(px + w, py + h, px, py + h, r);
  x.arcTo(px, py + h, px, py, r); x.arcTo(px, py, px + w, py, r); x.closePath();
}
function spaced(x, text, cx, y, spacing) {
  x.letterSpacing = spacing + 'px';
  x.fillText(text, cx + spacing / 2, y);
  x.letterSpacing = '0px';
}

// d = { score, rank, title, role, room }
export function renderCard(shot, kind, d, url) {
  const story = kind === 'story';
  const W = story ? 1080 : 1200, H = story ? 1920 : 630;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  x.fillStyle = '#02030a'; x.fillRect(0, 0, W, H);
  if (shot) cover(x, shot, W, H);
  x.textAlign = 'center'; x.textBaseline = 'alphabetic';

  if (story) {
    let g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgba(2,3,10,.92)'); g.addColorStop(0.3, 'rgba(2,3,10,.35)'); g.addColorStop(0.55, 'rgba(2,3,10,.15)'); g.addColorStop(0.8, 'rgba(2,3,10,.82)'); g.addColorStop(1, 'rgba(2,3,10,.97)');
    x.fillStyle = g; x.fillRect(0, 0, W, H);

    // logo
    x.save(); x.translate(W / 2, 0); x.transform(1, 0, -0.14, 1, 0, 0);
    x.font = '900 150px Orbitron, sans-serif'; x.fillStyle = '#0d2260'; spaced(x, 'ORBITAL', 0, 292, 6);
    x.fillStyle = '#1b3f9c'; spaced(x, 'ORBITAL', 0, 286, 6);
    x.shadowColor = 'rgba(70,217,255,.8)'; x.shadowBlur = 40; x.fillStyle = '#fff'; spaced(x, 'ORBITAL', 0, 280, 6); x.shadowBlur = 0;
    x.font = '900 215px Orbitron, sans-serif';
    g = x.createLinearGradient(0, 300, 0, 480); g.addColorStop(0, '#fff2a8'); g.addColorStop(0.55, '#ffb21f'); g.addColorStop(1, '#ff6a00');
    x.fillStyle = '#5a2400'; spaced(x, 'CREW', 0, 490, 8);
    x.shadowColor = 'rgba(255,150,30,.6)'; x.shadowBlur = 40; x.fillStyle = g; x.strokeStyle = '#7a3500'; x.lineWidth = 5;
    x.strokeText('CREW', 4, 480); spaced(x, 'CREW', 0, 480, 8); x.shadowBlur = 0;
    x.restore();
    x.font = '700 34px Orbitron, sans-serif'; x.fillStyle = '#46d9ff'; x.shadowColor = 'rgba(70,217,255,.9)'; x.shadowBlur = 18;
    spaced(x, 'CO-OP SPACE MISSIONS', W / 2, 570, 10); x.shadowBlur = 0;

    if (d.score) {
      rrect(x, 120, 1000, W - 240, 470, 40); x.fillStyle = 'rgba(6,12,26,.72)'; x.fill(); x.strokeStyle = 'rgba(95,216,255,.5)'; x.lineWidth = 3; x.stroke();
      x.fillStyle = '#9fc6dc'; x.font = '800 36px Orbitron, sans-serif'; spaced(x, (d.title || 'MISSION').toUpperCase(), W / 2, 1066, 6);
      g = x.createLinearGradient(0, 1090, 0, 1330); g.addColorStop(0, '#fff2a8'); g.addColorStop(1, '#ff9d00');
      x.font = '900 300px Orbitron, sans-serif'; x.shadowColor = 'rgba(255,170,0,.7)'; x.shadowBlur = 50; x.fillStyle = g; x.fillText(d.rank || 'S', W / 2, 1330); x.shadowBlur = 0;
      x.fillStyle = '#fff'; x.font = '900 64px Orbitron, sans-serif'; x.fillText(`SCORE ${d.score}`, W / 2, 1410);
      x.fillStyle = '#ffd45c'; x.font = '700 38px Rajdhani, sans-serif';
      const r = ROLES[d.role]; x.fillText(`Can you beat it?${r && r.id !== 'none' ? '   ·   ' + r.name + ' pilot' : ''}`, W / 2, 1454);
    } else if (d.room) {
      rrect(x, 120, 1030, W - 240, 380, 40); x.fillStyle = 'rgba(6,12,26,.72)'; x.fill(); x.strokeStyle = 'rgba(93,255,176,.6)'; x.lineWidth = 3; x.stroke();
      x.fillStyle = '#5dffb0'; x.font = '800 40px Orbitron, sans-serif'; spaced(x, 'JOIN MY CREW', W / 2, 1110, 8);
      x.fillStyle = '#ffb347'; x.font = '900 190px Orbitron, sans-serif'; x.shadowColor = 'rgba(255,180,60,.7)'; x.shadowBlur = 40; spaced(x, d.room, W / 2, 1300, 24); x.shadowBlur = 0;
      x.fillStyle = '#cfe8f7'; x.font = '700 40px Rajdhani, sans-serif'; x.fillText('Room code. Open the link, hit JOIN.', W / 2, 1370);
    } else {
      const lines = ['\u{1F680}  8 missions, 4 pilot roles', '\u{1F465}  Fly with up to 3 friends', '\u{1F310}  Free in your browser. No download.'];
      lines.forEach((t, i) => {
        rrect(x, 150, 1040 + i * 140, W - 300, 110, 28); x.fillStyle = 'rgba(6,12,26,.72)'; x.fill(); x.strokeStyle = 'rgba(95,216,255,.45)'; x.lineWidth = 2; x.stroke();
        x.fillStyle = '#fff'; x.font = '800 44px Rajdhani, sans-serif'; x.fillText(t, W / 2, 1112 + i * 140);
      });
    }

    // call to action
    x.save(); x.translate(W / 2, 0); x.transform(1, 0, -0.1, 1, 0, 0);
    rrect(x, -330, 1575, 660, 150, 40);
    g = x.createLinearGradient(0, 1575, 0, 1725); g.addColorStop(0, '#ffe85f'); g.addColorStop(1, '#ffb000'); x.fillStyle = g;
    x.shadowColor = 'rgba(255,170,0,.7)'; x.shadowBlur = 40; x.fill(); x.shadowBlur = 0;
    x.fillStyle = '#3a2200'; x.font = '900 78px Orbitron, sans-serif'; spaced(x, 'PLAY FREE', 0, 1676, 4);
    x.restore();
    x.fillStyle = '#e4f4ff'; x.font = '800 40px Rajdhani, sans-serif'; x.fillText(shortUrl(url), W / 2, 1796);
    x.fillStyle = '#7f9fb3'; x.font = '700 28px Orbitron, sans-serif'; spaced(x, 'DESIGNED BY ARNAV K', W / 2, 1860, 6);
  } else {
    // 1200x630 link-preview card
    let g = x.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, 'rgba(2,3,10,.95)'); g.addColorStop(0.5, 'rgba(2,3,10,.6)'); g.addColorStop(1, 'rgba(2,3,10,.05)');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.textAlign = 'left';
    x.save(); x.translate(70, 0); x.transform(1, 0, -0.14, 1, 0, 0);
    x.font = '900 100px Orbitron, sans-serif'; x.fillStyle = '#1b3f9c'; x.letterSpacing = '5px'; x.fillText('ORBITAL', 0, 196);
    x.shadowColor = 'rgba(70,217,255,.8)'; x.shadowBlur = 30; x.fillStyle = '#fff'; x.fillText('ORBITAL', 0, 190); x.shadowBlur = 0;
    x.font = '900 150px Orbitron, sans-serif';
    g = x.createLinearGradient(0, 210, 0, 340); g.addColorStop(0, '#fff2a8'); g.addColorStop(0.55, '#ffb21f'); g.addColorStop(1, '#ff6a00');
    x.letterSpacing = '6px'; x.fillStyle = '#5a2400'; x.fillText('CREW', 0, 348);
    x.shadowColor = 'rgba(255,150,30,.6)'; x.shadowBlur = 30; x.fillStyle = g; x.strokeStyle = '#7a3500'; x.lineWidth = 4; x.strokeText('CREW', 3, 340); x.fillText('CREW', 0, 340); x.shadowBlur = 0;
    x.restore(); x.letterSpacing = '0px';
    x.fillStyle = '#46d9ff'; x.font = '700 28px Orbitron, sans-serif'; x.letterSpacing = '7px'; x.fillText('CO-OP SPACE MISSIONS', 78, 408); x.letterSpacing = '0px';
    x.fillStyle = '#e4f4ff'; x.font = '700 38px Rajdhani, sans-serif';
    x.fillText('Fly with up to 3 friends. Free in your browser.', 78, 470);
    x.save(); x.transform(1, 0, -0.1, 1, 0, 0);
    rrect(x, 90, 510, 330, 80, 22);
    g = x.createLinearGradient(0, 510, 0, 590); g.addColorStop(0, '#ffe85f'); g.addColorStop(1, '#ffb000'); x.fillStyle = g; x.fill();
    x.fillStyle = '#3a2200'; x.font = '900 40px Orbitron, sans-serif'; x.textAlign = 'center'; x.fillText('PLAY FREE', 255, 564);
    x.restore();
  }
  return c;
}

export function createShare({ capture, getProfile }) {
  let box = null, data = {}, card = null;

  function build() {
    box = document.createElement('div');
    box.id = 'share'; box.className = 'hidden';
    box.innerHTML = `<div class="sh-box">
      <button class="sh-x" id="sh-close" aria-label="Close">&#10005;</button>
      <h2>SPREAD THE WORD</h2>
      <div class="sh-grid">
        <div class="sh-preview"><canvas id="sh-canvas"></canvas><div class="sh-cap">Your story card. Save it, post it, flex it.</div></div>
        <div class="sh-actions">
          <label class="lbl">MESSAGE</label>
          <textarea id="sh-text" rows="4" maxlength="240"></textarea>
          <div class="sh-btns">
            <button class="sh wa" data-p="wa"><span>&#128172;</span> WhatsApp</button>
            <button class="sh ig" data-p="ig"><span>&#128248;</span> Instagram Story</button>
            <button class="sh tw" data-p="tw"><span>&#120143;</span> X / Twitter</button>
            <button class="sh rd" data-p="rd"><span>&#128125;</span> Reddit</button>
            <button class="sh cp" data-p="cp"><span>&#128279;</span> Copy link</button>
            <button class="sh dl" data-p="dl"><span>&#11015;&#65039;</span> Save image</button>
            <button class="sh nt" data-p="nt" id="sh-native"><span>&#8943;</span> More&hellip;</button>
          </div>
          <div class="sh-hint" id="sh-hint"></div>
        </div>
      </div>
      <div id="sh-toast"></div>
    </div>`;
    document.body.appendChild(box);
    box.addEventListener('click', (e) => { if (e.target === box || e.target.id === 'sh-close') close(); });
    box.querySelectorAll('[data-p]').forEach((b) => { b.onclick = () => act(b.dataset.p); });
    addEventListener('keydown', (e) => { if (e.code === 'Escape' && !box.classList.contains('hidden')) close(); });
    if (!navigator.share) $('sh-native').style.display = 'none';
  }

  const link = (ref) => {
    const u = new URL(baseUrl());
    if (data.room) u.searchParams.set('room', data.room);
    u.searchParams.set('ref', ref);
    return u.toString();
  };
  function defaultText() {
    if (data.room) return `Join my crew in Orbital Crew! Free co-op space missions in your browser. Room code ${data.room}.`;
    if (data.score) return `I just got Rank ${data.rank} (${data.score} pts) on ${data.title} in Orbital Crew. Think you can beat it? Free, in your browser.`;
    return 'Orbital Crew: co-op space missions that run right in your browser. Fly solo or with up to 3 friends. Free, no download.';
  }
  const message = () => ($('sh-text').value.trim() || defaultText());
  function toast(t) { const el = $('sh-toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 3800); }
  const openWin = (u) => window.open(u, '_blank', 'noopener,noreferrer');
  async function copy(t) { try { await navigator.clipboard.writeText(t); return true; } catch { return false; } }
  const blob = () => new Promise((res) => $('sh-canvas').toBlob(res, 'image/png'));

  function download() {
    const a = document.createElement('a');
    a.download = 'orbital-crew-story.png'; a.href = $('sh-canvas').toDataURL('image/png');
    document.body.appendChild(a); a.click(); a.remove();
  }
  async function shareFile(text) {
    try {
      const b = await blob();
      const file = new File([b], 'orbital-crew-story.png', { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], text, title: 'Orbital Crew' }); return true; }
    } catch (e) { if (e && e.name === 'AbortError') return true; }
    return false;
  }

  async function act(p) {
    const msg = message();
    if (p === 'wa') openWin(`https://wa.me/?text=${encodeURIComponent(msg + ' ' + link('whatsapp'))}`);
    else if (p === 'tw') openWin(`https://twitter.com/intent/tweet?text=${encodeURIComponent(msg)}&url=${encodeURIComponent(link('x'))}&hashtags=OrbitalCrew,indiegame,browsergame`);
    else if (p === 'rd') openWin(`https://www.reddit.com/submit?url=${encodeURIComponent(link('reddit'))}&title=${encodeURIComponent(data.score ? `Rank ${data.rank} on ${data.title} in Orbital Crew, a free co-op space game I found in my browser` : 'Orbital Crew: free 3D co-op space missions in the browser (up to 4 players)')}`);
    else if (p === 'cp') toast((await copy(link('copy'))) ? 'Link copied!' : 'Could not copy. Select the message and copy it.');
    else if (p === 'dl') { download(); toast('Image saved. Post it anywhere!'); }
    else if (p === 'nt') {
      if (!(await shareFile(msg + ' ' + link('share')))) { try { await navigator.share({ title: 'Orbital Crew', text: msg, url: link('share') }); } catch { /* cancelled */ } }
    } else if (p === 'ig') {
      await copy(link('instagram'));
      if (await shareFile(msg)) { toast('Pick Instagram, then Stories. Your link is copied for the link sticker.'); return; }
      download();
      toast('Story image saved & link copied. Open Instagram, add the image to your story, then paste the link in a Link sticker.');
    }
  }

  async function open(d = {}) {
    data = d;
    if (!box) build();
    try { await document.fonts.load('900 80px Orbitron'); await document.fonts.load('700 30px Rajdhani'); } catch { /* fonts optional */ }
    const shot = capture ? capture() : null;
    card = renderCard(shot, 'story', { ...d, role: d.role ?? getProfile().role }, baseUrl());
    const cv = $('sh-canvas'); cv.width = card.width; cv.height = card.height;
    cv.getContext('2d').drawImage(card, 0, 0);
    $('sh-text').value = defaultText();
    $('sh-hint').textContent = d.room ? 'Friends who open the link land straight on the JOIN screen with your code filled in.' : 'Instagram has no share button for websites, so we hand you a ready-made story image plus the link for the link sticker.';
    box.classList.remove('hidden');
    document.exitPointerLock?.();
  }
  function close() { box?.classList.add('hidden'); }

  // debug: ?card=og|story paints the card full-window (used to produce assets/og.png)
  function debugCard(kind) {
    if (kind === 'modal') { open({ score: 940, rank: 'S', title: 'Mothership', role: 'gunner' }); return; }
    const c = renderCard(capture(), kind, kind === 'story' ? { score: 940, rank: 'S', title: 'Mothership', role: 'gunner' } : {}, baseUrl());
    c.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:999';
    document.body.appendChild(c);
  }

  return { open, close, debugCard, renderCard };
}
