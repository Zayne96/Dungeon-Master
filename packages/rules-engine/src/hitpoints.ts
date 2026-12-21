export const DAMAGE_TYPES = [
  "acid",
  "bludgeoning",
  "cold",
  "fire",
  "force",
  "lightning",
  "necrotic",
  "piercing",
  "poison",
  "psychic",
  "radiant",
  "slashing",
  "thunder",
] as const;
export type DamageType = (typeof DAMAGE_TYPES)[number];

export interface HitPointState {
  current: number;
  max: number;
  temp: number;
  deathSaves: { successes: number; failures: number };
  stable: boolean;
  dead: boolean;
}

export interface Defenses {
  resistances?: DamageType[];
  vulnerabilities?: DamageType[];
  immunities?: DamageType[];
}

export function freshHitPoints(max: number): HitPointState {
  return {
    current: max,
    max,
    temp: 0,
    deathSaves: { successes: 0, failures: 0 },
    stable: false,
    dead: false,
  };
}

export function adjustDamage(amount: number, type: DamageType, d: Defenses = {}): number {
  if (d.immunities?.includes(type)) return 0;
  let out = amount;
  if (d.resistances?.includes(type)) out = Math.floor(out / 2);
  if (d.vulnerabilities?.includes(type)) out *= 2;
  return out;
}

/**
 * Applies damage: temp HP first, then real HP. Handles massive-damage instant
 * death and death-save failures when already at 0 (crits add two failures).
 */
export function applyDamage(
  hp: HitPointState,
  amount: number,
  opts: { type?: DamageType; defenses?: Defenses; critical?: boolean } = {},
): HitPointState {
  if (hp.dead) return hp;
  const dmg = opts.type ? adjustDamage(amount, opts.type, opts.defenses) : amount;
  if (dmg <= 0) return hp;
  const next: HitPointState = { ...hp, deathSaves: { ...hp.deathSaves } };
  const absorbed = Math.min(next.temp, dmg);
  next.temp -= absorbed;
  const rest = dmg - absorbed;
  if (rest === 0) return next;

  if (hp.current === 0) {
    next.stable = false;
    next.deathSaves.failures += opts.critical ? 2 : 1;
    if (rest >= hp.max) next.dead = true;
  } else {
    const overflow = rest - next.current;
    next.current = Math.max(0, next.current - rest);
    if (next.current === 0 && overflow >= hp.max) next.dead = true;
  }
  if (next.deathSaves.failures >= 3) next.dead = true;
  next.deathSaves.failures = Math.min(3, next.deathSaves.failures);
  return next;
}

export function heal(hp: HitPointState, amount: number): HitPointState {
  if (hp.dead || amount <= 0) return hp;
  return {
    ...hp,
    current: Math.min(hp.max, hp.current + amount),
    stable: false,
    deathSaves: { successes: 0, failures: 0 },
  };
}

/** Temporary HP don't stack: keep whichever is higher. */
export function grantTempHp(hp: HitPointState, amount: number): HitPointState {
  return { ...hp, temp: Math.max(hp.temp, amount) };
}

/** Death saving throw from a natural d20 result. */
export function deathSave(hp: HitPointState, natural: number): HitPointState {
  if (hp.dead || hp.stable || hp.current > 0) return hp;
  if (natural === 20) return heal(hp, 1);
  const ds = { ...hp.deathSaves };
  if (natural === 1) ds.failures += 2;
  else if (natural >= 10) ds.successes += 1;
  else ds.failures += 1;
  return {
    ...hp,
    deathSaves: { successes: Math.min(3, ds.successes), failures: Math.min(3, ds.failures) },
    stable: ds.successes >= 3,
    dead: ds.failures >= 3,
  };
}
