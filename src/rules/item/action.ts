import {
  type ActionResolution,
  ActionResolutions,
  type ActionType,
  ActionTypes,
  ItemTypes,
} from "../../data/item/types.js";

import { type EquipmentSource, readItemSystem } from "./equipment.js";

export interface ActionUsage {
  actionType: ActionType;
  resolution: ActionResolution;
}

export function getActionUsage(item: EquipmentSource): ActionUsage | null {
  if (item.type !== ItemTypes.ACTION) {
    return null;
  }

  const system = readItemSystem(item.system);

  const actionType = Object.values(ActionTypes).find(
    (value) => value === system.actionType,
  );

  const resolution = Object.values(ActionResolutions).find(
    (value) => value === system.resolution,
  );

  if (actionType === undefined || resolution === undefined) {
    return null;
  }

  return {
    actionType,
    resolution,
  };
}

export function canUseAction(item: EquipmentSource): boolean {
  return getActionUsage(item) !== null;
}
