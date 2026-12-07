import { ItemTypes, WeaponTypes } from "../../data/item/types.js";
import {
  type EquipmentSource,
  isEquipmentStateValid,
  readItemSystem,
} from "./equipment.js";

export const UNARMED_DAMAGE = 0;

export type WeaponRestriction =
  | "notWeapon"
  | "invalidWeaponType"
  | "invalidWeaponState"
  | "notEquipped"
  | "invalidWeaponDamage";

export function isValidWeaponDamage(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function isValidDamageBonus(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value);
}

export function getWeaponRestriction(
  item: EquipmentSource,
): WeaponRestriction | null {
  if (item.type !== ItemTypes.WEAPON) {
    return "notWeapon";
  }

  const system = readItemSystem(item.system);

  if (
    system.weaponType !== WeaponTypes.MANUFACTURED &&
    system.weaponType !== WeaponTypes.NATURAL
  ) {
    return "invalidWeaponType";
  }

  if (system.quantity !== 1 || !isEquipmentStateValid(item)) {
    return "invalidWeaponState";
  }

  if (
    system.weaponType === WeaponTypes.MANUFACTURED &&
    system.equipped !== true
  ) {
    return "notEquipped";
  }

  if (!isValidWeaponDamage(system.damage)) {
    return "invalidWeaponDamage";
  }

  return null;
}

export function isWeaponAvailable(item: EquipmentSource): boolean {
  return getWeaponRestriction(item) === null;
}
