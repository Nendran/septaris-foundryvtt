import { ItemTypes, WeaponTypes } from "../../data/item/types.js";

export interface EquipmentSource {
  type: string;
  system: unknown;
}

export type EquipmentRestriction =
  | "unsupported"
  | "naturalWeapon"
  | "invalidQuantity";

export interface EquipmentState {
  equipable: boolean;
  equipped: boolean;
  canToggleEquipment: boolean;
  equipmentBlocked: boolean;
}

export function readItemSystem(system: unknown): Record<string, unknown> {
  if (typeof system !== "object" || system === null) {
    return {};
  }

  return system as Record<string, unknown>;
}

export function isNaturalWeapon(item: EquipmentSource): boolean {
  const system = readItemSystem(item.system);

  return (
    item.type === ItemTypes.WEAPON && system.weaponType === WeaponTypes.NATURAL
  );
}

export function isEquipableItem(item: EquipmentSource): boolean {
  const system = readItemSystem(item.system);

  switch (item.type) {
    case ItemTypes.WEAPON:
      return system.weaponType === WeaponTypes.MANUFACTURED;

    case ItemTypes.ARMOR:
    case ItemTypes.EQUIPMENT:
      return true;

    default:
      return false;
  }
}

export function getEquipmentRestriction(
  item: EquipmentSource,
): EquipmentRestriction | null {
  if (isNaturalWeapon(item)) {
    return "naturalWeapon";
  }

  if (!isEquipableItem(item)) {
    return "unsupported";
  }

  const system = readItemSystem(item.system);

  if (system.quantity !== 1) {
    return "invalidQuantity";
  }

  return null;
}

export function isEquipmentStateValid(item: EquipmentSource): boolean {
  const system = readItemSystem(item.system);

  if (system.equipped !== true) {
    return true;
  }

  return getEquipmentRestriction(item) === null;
}

export function getEquipmentState(item: EquipmentSource): EquipmentState {
  const system = readItemSystem(item.system);

  const equipable = isEquipableItem(item);

  const equipped = equipable && system.equipped === true;

  const canEquip = getEquipmentRestriction(item) === null;

  return {
    equipable,
    equipped,

    // Le déséquipement reste possible même si
    // un exemplaire est dans un état incohérent.
    canToggleEquipment: equipable && (equipped || canEquip),

    equipmentBlocked: equipable && !equipped && !canEquip,
  };
}
