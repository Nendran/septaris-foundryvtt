import { SeptarisResourceTypes } from "../../rules/conflit/types.js";

export const PhysicalItemTypes = {
  CONSUMABLE: "consumable",
  EQUIPMENT: "equipment",
  WEAPON: "weapon",
  ARMOR: "armor",
} as const;

export type PhysicalItemType =
  (typeof PhysicalItemTypes)[keyof typeof PhysicalItemTypes];

export const CapabilityItemTypes = {
  ABILITY: "ability",
  ACTION: "action",
} as const;

export type CapabilityItemType =
  (typeof CapabilityItemTypes)[keyof typeof CapabilityItemTypes];

export const ItemTypes = {
  ...PhysicalItemTypes,
  ...CapabilityItemTypes,
} as const;

export type ItemType = (typeof ItemTypes)[keyof typeof ItemTypes];

export const WeaponTypes = {
  MANUFACTURED: "manufactured",
  NATURAL: "natural",
} as const;

export type WeaponType = (typeof WeaponTypes)[keyof typeof WeaponTypes];

export const AttackTypes = {
  MELEE: "melee",
  RANGED: "ranged",
  BOTH: "both",
} as const;

export type AttackType = (typeof AttackTypes)[keyof typeof AttackTypes];

export const Handedness = {
  NO_HANDED: 0,
  ONE_HANDED: 1,
  TWO_HANDED: 2,
} as const;

export type HandednessType = (typeof Handedness)[keyof typeof Handedness];

export const ArmorTypes = {
  ARMOR: "armor",
  SHIELD: "shield",
  OTHER: "other",
} as const;

export type ArmorType = (typeof ArmorTypes)[keyof typeof ArmorTypes];

export const AbilityActivations = {
  PASSIVE: "passive",
  ACTIVE: "active",
} as const;

export type AbilityActivation =
  (typeof AbilityActivations)[keyof typeof AbilityActivations];

export const ActionResolutions = {
  NONE: "none",
  TEST: "test",
  ATTACK: "attack",
} as const;

export type ActionResolution =
  (typeof ActionResolutions)[keyof typeof ActionResolutions];

export const ActionTypes = {
  NONE: "none",
  ...SeptarisResourceTypes,
} as const;

export type ActionType = (typeof ActionTypes)[keyof typeof ActionTypes];
