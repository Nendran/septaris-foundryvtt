import { ItemTypes } from "../../data/item/types.js";
import { type EquipmentSource, readItemSystem } from "./equipment.js";

export function getConsumableQuantity(item: EquipmentSource): number | null {
  if (item.type !== ItemTypes.CONSUMABLE) {
    return null;
  }

  const system = readItemSystem(item.system);

  const quantity = system.quantity;

  if (
    typeof quantity !== "number" ||
    !Number.isSafeInteger(quantity) ||
    quantity < 0
  ) {
    return null;
  }

  return quantity;
}

export function canUseConsumable(item: EquipmentSource): boolean {
  const quantity = getConsumableQuantity(item);

  return quantity !== null && quantity > 0;
}
