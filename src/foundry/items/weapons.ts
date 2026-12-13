import {
  type AttackType,
  AttackTypes,
  type WeaponType,
  WeaponTypes,
} from "../../data/item/types.js";
import { readItemSystem } from "../../rules/item/equipment.js";
import {
  isValidWeaponDamage,
  isWeaponAvailable,
  UNARMED_DAMAGE,
} from "../../rules/item/weapon.js";
import { SYSTEM_PATH } from "../constants.js";

export const UNARMED_SELECTION = "unarmed";

export interface WeaponOption {
  selection: string;
  weaponUuid: string | null;
  weaponType: WeaponType | null;

  name: string;
  img: string;
  damage: number;

  attackType: AttackType;
  range: number | null;
  hasRange: boolean;
}

export function createUnarmedOption(): WeaponOption {
  return {
    selection: UNARMED_SELECTION,
    weaponUuid: null,
    weaponType: null,

    name: game.i18n.localize("SEPTARIS.Attack.Unarmed"),

    img: `${SYSTEM_PATH}/assets/icons/unarmed.webp`,
    damage: UNARMED_DAMAGE,

    attackType: AttackTypes.MELEE,
    range: null,
    hasRange: false,
  };
}

type ActorItem = foundry.documents.Actor["items"]["contents"][number];

function prepareWeaponOption(item: ActorItem): WeaponOption | null {
  if (!item.uuid) {
    return null;
  }

  const system = readItemSystem(item.system);

  if (!isWeaponAvailable(item)) {
    return null;
  }

  const weaponType = system.weaponType;
  const damage = system.damage;

  if (
    (weaponType !== WeaponTypes.MANUFACTURED &&
      weaponType !== WeaponTypes.NATURAL) ||
    !isValidWeaponDamage(damage)
  ) {
    return null;
  }

  const attackType = system.attackType;

  if (
    attackType !== AttackTypes.MELEE &&
    attackType !== AttackTypes.RANGED &&
    attackType !== AttackTypes.BOTH
  ) {
    return null;
  }

  const range =
    typeof system.range === "number" &&
    Number.isFinite(system.range) &&
    system.range >= 0
      ? system.range
      : null;

  return {
    selection: item.uuid,
    weaponUuid: item.uuid,
    weaponType,

    name: item.name,
    img: item.img ?? "icons/svg/sword.svg",
    damage,

    attackType,
    range,
    hasRange: range !== null,
  };
}

export function getAvailableWeapons(
  actor: foundry.documents.Actor,
): WeaponOption[] {
  const weapons: WeaponOption[] = [];

  const items = [...(actor.items?.contents ?? [])].sort(
    (first, second) =>
      first.sort - second.sort || first.name.localeCompare(second.name),
  );

  for (const item of items) {
    if (!item.id || !item.uuid || item.parent?.uuid !== actor.uuid) {
      continue;
    }

    const weapon = prepareWeaponOption(item);

    if (weapon) {
      weapons.push(weapon);
    }
  }

  weapons.push(createUnarmedOption());

  return weapons;
}

export function resolveAttackWeapon(
  actor: foundry.documents.Actor,
  weaponUuid: string | null,
): WeaponOption | null {
  if (weaponUuid === null) {
    return createUnarmedOption();
  }

  if (!weaponUuid) {
    return null;
  }

  const item = actor.items?.contents.find(
    (candidate) => candidate.uuid === weaponUuid,
  );

  if (!item || item.parent?.uuid !== actor.uuid) {
    return null;
  }

  return prepareWeaponOption(item);
}

export function getInitialWeaponSelection(
  weapons: readonly WeaponOption[],
): string {
  const available = weapons.filter((weapon) => weapon.weaponUuid !== null);

  if (available.length === 0) {
    return UNARMED_SELECTION;
  }

  if (available.length === 1) {
    return available[0].selection;
  }

  // Plusieurs armes : choix explicite obligatoire.
  return "";
}

export function weaponSelectionToUuid(selection: string): string | null {
  return selection === UNARMED_SELECTION ? null : selection;
}
