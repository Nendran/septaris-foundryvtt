import {
  type EquipmentRestriction,
  getEquipmentRestriction,
  getEquipmentState,
  isEquipableItem,
  isNaturalWeapon,
  readItemSystem,
} from "../../rules/item/equipment.js";

type SeptarisItem = InstanceType<typeof Item.implementation>;

export type EquipmentFailureReason =
  | EquipmentRestriction
  | "notEmbedded"
  | "permission"
  | "updateRejected";

export type EquipmentResult =
  | {
      ok: true;
      equipped: boolean;
    }
  | {
      ok: false;
      reason: EquipmentFailureReason;
    };

// --------------------------------------------------
// Identification du document
// --------------------------------------------------

function getOwningActor(item: SeptarisItem) {
  const parent = item.parent;

  if (!parent || !(parent instanceof foundry.documents.Actor)) {
    return undefined;
  }

  return parent;
}

export function isEmbeddedActorItem(item: SeptarisItem): boolean {
  return getOwningActor(item) !== undefined;
}

export function canManageEquipment(item: SeptarisItem): boolean {
  const actor = getOwningActor(item);

  if (!actor || !item.id) return false;

  if (!actor.isOwner || !item.isOwner) {
    return false;
  }

  const embeddedItem = actor.items.get(item.id);

  return embeddedItem?.uuid === item.uuid;
}

function readEquipmentSource(item: SeptarisItem) {
  return {
    type: item.type,
    system: item.toObject().system,
  };
}

// --------------------------------------------------
// Contexte d'affichage
// --------------------------------------------------

export function prepareItemEquipment(item: SeptarisItem, editable: boolean) {
  const source = readEquipmentSource(item);

  return {
    ...getEquipmentState(source),

    show: isEmbeddedActorItem(item) && isEquipableItem(source),

    canManage: editable && canManageEquipment(item),
  };
}

// --------------------------------------------------
// Modification
// --------------------------------------------------

export async function setItemEquipped(
  item: SeptarisItem,
  equipped: boolean,
): Promise<EquipmentResult> {
  if (!isEmbeddedActorItem(item)) {
    return {
      ok: false,
      reason: "notEmbedded",
    };
  }

  if (!canManageEquipment(item)) {
    return {
      ok: false,
      reason: "permission",
    };
  }

  const source = readEquipmentSource(item);

  if (isNaturalWeapon(source)) {
    return {
      ok: false,
      reason: "naturalWeapon",
    };
  }

  if (!isEquipableItem(source)) {
    return {
      ok: false,
      reason: "unsupported",
    };
  }

  if (equipped) {
    const restriction = getEquipmentRestriction(source);

    if (restriction) {
      return {
        ok: false,
        reason: restriction,
      };
    }
  }

  const system = readItemSystem(source.system);

  if (system.equipped === equipped) {
    return {
      ok: true,
      equipped,
    };
  }

  const updated = await item.update({
    "system.equipped": equipped,
  });

  if (!updated) {
    return {
      ok: false,
      reason: "updateRejected",
    };
  }

  return {
    ok: true,
    equipped,
  };
}

export async function toggleItemEquipment(
  item: SeptarisItem,
): Promise<EquipmentResult> {
  const system = readItemSystem(item.toObject().system);

  return setItemEquipped(item, system.equipped !== true);
}

// --------------------------------------------------
// Notifications
// --------------------------------------------------

export function notifyEquipmentFailure(reason: EquipmentFailureReason): void {
  ui.notifications.warn(`SEPTARIS.Equipment.Error.${reason}`, {
    localize: true,
  });
}

// --------------------------------------------------
// Validation documentaire
// --------------------------------------------------

export function registerEquipmentHooks(): void {
  Hooks.on("preCreateItem", (document) => {
    if (!(document instanceof Item.implementation)) {
      return;
    }

    const system = readItemSystem(document.toObject().system);

    // Un Item mondial ou de compendium est un
    // modèle d'objet, pas une possession équipée.
    if (!isEmbeddedActorItem(document) && system.equipped === true) {
      notifyEquipmentFailure("notEmbedded");

      return false;
    }
  });

  Hooks.on("preUpdateItem", (document, changed) => {
    if (!(document instanceof Item.implementation)) {
      return;
    }

    if (isEmbeddedActorItem(document)) {
      return;
    }

    const changes = changed as Record<string, unknown>;

    const systemChanges = readItemSystem(changes.system);

    const equipped = Object.hasOwn(changes, "system.equipped")
      ? changes["system.equipped"]
      : systemChanges.equipped;

    if (equipped === true) {
      notifyEquipmentFailure("notEmbedded");

      return false;
    }
  });
}
