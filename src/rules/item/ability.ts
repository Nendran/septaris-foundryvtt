import {
  AbilityActivations,
  type ActionType,
  ActionTypes,
  getAbilityActionTypes,
  ItemTypes,
} from "../../data/item/types.js";

import { type EquipmentSource, readItemSystem } from "./equipment.js";

export function isActivatableAbility(item: EquipmentSource): boolean {
  if (item.type !== ItemTypes.ABILITY) {
    return false;
  }

  const system = readItemSystem(item.system);

  return (
    system.activation === AbilityActivations.ACTIVE ||
    system.activation === AbilityActivations.REACTION
  );
}

export function getAbilityUsageAction(
  item: EquipmentSource,
): ActionType | null {
  if (!isActivatableAbility(item)) {
    return null;
  }

  const system = readItemSystem(item.system);

  return (
    getAbilityActionTypes(system.activation).find(
      (actionType) =>
        actionType !== ActionTypes.NONE && actionType === system.actionType,
    ) ?? null
  );
}

export function canActivateAbility(item: EquipmentSource): boolean {
  return getAbilityUsageAction(item) !== null;
}
