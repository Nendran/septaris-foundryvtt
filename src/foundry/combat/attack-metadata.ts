import { type WeaponType, WeaponTypes } from "../../data/item/types.js";
import {
  isValidDamageBonus,
  isValidWeaponDamage,
  UNARMED_DAMAGE,
} from "../../rules/item/weapon.js";

export type AttackFeatDie = 6 | 8 | 10;

export interface AttackMetadata {
  kind: "attack";

  attackerUuid: string;
  targetTokenUuid: string;
  targetActorUuid: string;

  targetDefense: number;

  weaponUuid: string | null;
  weaponDamage: number;
  weaponType: WeaponType | null;

  damageBonus: number;

  featDie: AttackFeatDie | null;

  expectedDamage: number;
}

export const ATTACK_REFUSAL_REASONS = [
  "defenseChanged",
  "targetChanged",
  "weaponUnavailable",
  "weaponChanged",
  "featChanged",
  "damageMismatch",
] as const;

export type AttackRefusalReason = (typeof ATTACK_REFUSAL_REASONS)[number];

export function isAttackRefusalReason(
  value: unknown,
): value is AttackRefusalReason {
  return ATTACK_REFUSAL_REASONS.some((reason) => reason === value);
}

export function isAttackFeatDie(value: unknown): value is AttackFeatDie {
  return value === 6 || value === 8 || value === 10;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function isAttackMetadata(value: unknown): value is AttackMetadata {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const data = value as Record<string, unknown>;

  if (
    data.kind !== "attack" ||
    !isNonEmptyString(data.attackerUuid) ||
    !isNonEmptyString(data.targetTokenUuid) ||
    !isNonEmptyString(data.targetActorUuid)
  ) {
    return false;
  }

  if (
    !isValidWeaponDamage(data.targetDefense) ||
    !isValidWeaponDamage(data.weaponDamage) ||
    !isValidWeaponDamage(data.expectedDamage) ||
    !isValidDamageBonus(data.damageBonus)
  ) {
    return false;
  }

  if (data.featDie !== null && !isAttackFeatDie(data.featDie)) {
    return false;
  }

  if (data.weaponUuid === null) {
    return data.weaponType === null && data.weaponDamage === UNARMED_DAMAGE;
  }

  return (
    isNonEmptyString(data.weaponUuid) &&
    (data.weaponType === WeaponTypes.MANUFACTURED ||
      data.weaponType === WeaponTypes.NATURAL)
  );
}
