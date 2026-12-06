import { ItemTypes } from "../../data/item/types.js";
import {
  type EquipmentSource,
  isEquipmentStateValid,
  readItemSystem,
} from "./equipment.js";

export function calculateArmorDefenseBonus(
  items: Iterable<EquipmentSource>,
): number {
  let total = 0;

  for (const item of items) {
    if (item.type !== ItemTypes.ARMOR) {
      continue;
    }

    const system = readItemSystem(item.system);

    if (system.equipped !== true) {
      continue;
    }

    if (!isEquipmentStateValid(item)) {
      continue;
    }

    const bonus = system.defenseBonus;

    if (
      typeof bonus !== "number" ||
      !Number.isSafeInteger(bonus) ||
      bonus < 0
    ) {
      continue;
    }

    total += bonus;
  }

  return total;
}
