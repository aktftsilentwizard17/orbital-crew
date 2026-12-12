// Per-mission crew stats and the silly end-of-mission awards.
export const KEYS = ['shots', 'hits', 'rocks', 'ore', 'healed', 'taken', 'deaths', 'nodes'];

const AWARDS = [
  { key: 'hits', icon: '&#127919;', title: 'Sharpshooter', blurb: (v) => `${v} laser hit${v === 1 ? '' : 's'} on hostiles`, min: 3 },
  { key: 'healed', icon: '&#129657;', title: 'Field Medic', blurb: (v) => `${v} hull and fuel patched up`, min: 10 },
  { key: 'nodes', icon: '&#128295;', title: 'Duct Tape Hero', blurb: (v) => `${v}% of repairs done by hand`, min: 10 },
  { key: 'rocks', icon: '&#9935;&#65039;', title: 'Rock Breaker', blurb: (v) => `${v} asteroid${v === 1 ? '' : 's'} had a very bad day`, min: 3 },
  { key: 'ore', icon: '&#128142;', title: 'Ore Baron', blurb: (v) => `${v} chunks of ore scooped`, min: 3 },
  { key: 'shots', icon: '&#128165;', title: 'Trigger Happy', blurb: (v) => `${v} laser shots. Pew.`, min: 25 },
  { key: 'taken', icon: '&#129689;', title: 'Bullet Sponge', blurb: (v) => `${v} damage absorbed. Ow.`, min: 20 },
  { key: 'deaths', icon: '&#128128;', title: 'Crash Test Pilot', blurb: (v) => `exploded ${v} time${v === 1 ? '' : 's'}. Bravely.`, min: 1 },
];

export function createStats() {
  const me = Object.fromEntries(KEYS.map((k) => [k, 0]));
  const others = new Map();     // net id -> { name, s: {key: n} }
  return {
    me,
    reset() { for (const k of KEYS) me[k] = 0; others.clear(); },
    add(k, n = 1) { if (k in me) me[k] += n; },
    pack() { return KEYS.map((k) => Math.round(me[k])); },
    receive(id, name, arr) {
      if (!Array.isArray(arr)) return;
      const s = {}; KEYS.forEach((k, i) => { s[k] = Number(arr[i]) || 0; });
      others.set(id, { name, s });
    },
    forget(id) { others.delete(id); },
    // crew = [{ name, s }]; always includes this player
    crew(myName) { return [{ name: myName, s: { ...me }, me: true }, ...[...others.values()]]; },
    awards(myName) {
      const crew = this.crew(myName);
      const solo = crew.length === 1;
      const out = [];
      for (const a of AWARDS) {
        let best = null;
        for (const c of crew) if (c.s[a.key] >= a.min && (!best || c.s[a.key] > best.s[a.key])) best = c;
        if (best) out.push({ icon: a.icon, title: a.title, who: solo ? 'You' : best.name, blurb: a.blurb(Math.round(best.s[a.key])), me: !!best.me });
      }
      return out.slice(0, 4);
    },
  };
}
