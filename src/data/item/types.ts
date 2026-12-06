export const ItemTypes = {
  ABILITY: "ability",
  ACTION: "action",
  CONSUMABLE: "consumable",
  EQUIPMENT: "equipment",
  WEAPON: "weapon",
  ARMOR: "armor",
} as const;

export const PhysicalItemTypes = {
  CONSUMABLE: "consumable",
  EQUIPMENT: "equipment",
  WEAPON: "weapon",
  ARMOR: "armor",
} as const;

export const CapabilityItemTypes = {
  ABILITY: "ability",
  ACTION: "action",
} as const;

export const WeaponTypes = {
  MANUFACTURED: "manufactured",
  NATURAL: "natural",
} as const;

export const AttackTypes = {
  MELEE: "melee",
  RANGED: "ranged",
  BOTH: "both",
} as const;

export const Handedness = {
  ONE_HANDED: "one-handed",
  TWO_HANDED: "two-handed",
  EITHER: "either",
} as const;

export const ArmorTypes = {
  ARMOR: "armor",
  SHIELD: "shield",
  OTHER: "other",
} as const;

export const AbilityActivation = {
  PASSIVE: "passive",
  ACTIVE: "active",
} as const;

export const ActionResolution = {
  NONE: "none",
  TEST: "test",
  ATTACK: "attack",
} as const;

export const ActionTypes = {
  NONE: "none",
  MAJOR: "major",
  MINOR: "minor",
  REACTION: "reaction",
  MOVEMENT: "movement",
} as const;
