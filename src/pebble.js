// Pebble, the ship AI. Reacts to what YOUR ship does. Jokes when things are calm, goes terse in critical moments.
const L = {
  firstKill: {
    fun: ['First kill! I will remember this fondly. Possibly in a poem.', 'Drone down. It had a family. A very small, angry family.'],
    serious: ['Hostile down. Keep moving.', 'Confirmed kill. More inbound.'],
  },
  lowHull: {
    fun: ["Hull's at 30%. I'd call that 'rustic'.", "That noise? That's your hull. It's begging."],
    serious: ['Hull critical. Disengage or get repaired.', 'Structural damage severe. Find an engineer or the station.'],
  },
  death: {
    fun: ['Well. That happened. Respawning you with only mild judgement.', 'Ship exploded. Pilot embarrassed. Standard Tuesday.'],
    serious: ['Ship lost. Redeploying.', 'You are down. Respawning, get back in it.'],
  },
  rocks: {
    fun: ["Another rock bites the dust. They're basically free money with attitude.", 'You and asteroids. A love story. Mostly violent.'],
    serious: ['Debris cleared.'],
  },
  repair: {
    fun: ['Repair beam online. I felt that in my circuits. Pleasantly.', 'You are healing a friend. Aww. Do not tell the drones.'],
    serious: ['Repairs in progress. Hold position.', 'Hull integrity rising. Keep the beam steady.'],
  },
  healed: {
    fun: ['Ahh, fresh hull. Smells like duct tape and hope.', 'Thank you, engineer. I was feeling squishy.'],
    serious: ['Repairs received. Back to it.'],
  },
  dock: {
    fun: ['Docked. Refuelling and repairing. Free, which is my favourite price.', 'Home sweet station. Smells like burnt coffee.'],
    serious: ['Docked. Be quick, they are not waiting.'],
  },
  idle: {
    fun: ['Fun fact: space is mostly empty. You are doing great.', 'I am not saying we are lost. I am saying the stars look unfamiliar.', 'If you hum a tune, I promise not to judge. Much.'],
    serious: ['Stay sharp.'],
  },
  crew: {
    fun: ['Crew member aboard. Statistically this is 40% more fun.'],
    serious: ['New pilot in the field. Good. We need guns.'],
  },
  lift: {
    fun: ['The crate is moving! All of us pulling the same way. How wholesome.'],
    serious: ['Load is moving. Keep formation.'],
  },
};
const pick = (a) => a[Math.floor(Math.random() * a.length)];

export function createPebble({ say, tension }) {
  let cooldown = 0, quiet = 0, last = '';
  const seen = new Set();
  return {
    reset() { cooldown = 6; quiet = 0; last = ''; seen.clear(); },
    // `once` = only the first time this mission
    note(kind, { once = false, force = false } = {}) {
      if (once && seen.has(kind)) return;
      if (cooldown > 0 && !force) return;
      const set = L[kind];
      if (!set) return;
      const tone = tension() > 0.55 ? 'serious' : 'fun';
      let line = pick(set[tone]);
      if (line === last) line = pick(set[tone]);
      last = line;
      seen.add(kind);
      cooldown = force ? Math.max(cooldown, 6) : 14;
      quiet = 0;
      say('PEBBLE', line);
    },
    update(dt, active) {
      cooldown = Math.max(0, cooldown - dt);
      quiet += dt;
      if (active && quiet > 60 && cooldown <= 0) this.note('idle');
    },
    bump() { quiet = 0; },
  };
}
