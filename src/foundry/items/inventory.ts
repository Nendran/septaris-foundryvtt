import {
  AbilityActivations,
  ActionTypes,
  type ItemType,
  ItemTypes,
  WeaponTypes,
} from "../../data/item/types.js";
import {
  canActivateAbility,
  isActivatableAbility,
} from "../../rules/item/ability.js";
import { canUseAction } from "../../rules/item/action.js";
import { canUseConsumable } from "../../rules/item/consumable.js";
import { getEquipmentState } from "../../rules/item/equipment.js";
import { isWeaponAvailable } from "../../rules/item/weapon.js";

export interface InventoryItemSource {
  id: string;
  name: string;
  img: string;
  type: string;
  sort: number;
  system: Record<string, unknown>;
}

export interface ItemGroupDefinition {
  id: string;
  label: string;
  type: ItemType;
  initialSystem: Record<string, string>;
}

export interface ItemDetail {
  label: string;
  value: string | number;
  localized: boolean;
}

export interface InventoryItemRow {
  id: string;
  name: string;
  img: string;
  type: string;
  physical: boolean;
  quantity: number;
  weight: number;
  totalWeight: number;
  equipable: boolean;
  equipped: boolean;
  details: ItemDetail[];
  canToggleEquipment: boolean;
  equipmentBlocked: boolean;
  canAttack: boolean;
  isConsumable: boolean;
  canUseConsumable: boolean;
  isActivatableAbility: boolean;
  canActivateAbility: boolean;
  isAction: boolean;
  canUseAction: boolean;
}

export interface ItemGroup extends ItemGroupDefinition {
  items: InventoryItemRow[];
}

export interface ActorInventory {
  inventoryGroups: ItemGroup[];
  abilityGroups: ItemGroup[];
  actionGroups: ItemGroup[];
  totalWeight: number;
  itemCount: number;
}

// --------------------------------------------------
// Définition des groupes
// --------------------------------------------------

const INVENTORY_GROUPS: ItemGroupDefinition[] = [
  {
    id: "weapons",
    label: "SEPTARIS.Inventory.Weapons",
    type: ItemTypes.WEAPON,
    initialSystem: {
      weaponType: WeaponTypes.MANUFACTURED,
    },
  },
  {
    id: "armors",
    label: "SEPTARIS.Inventory.Armors",
    type: ItemTypes.ARMOR,
    initialSystem: {},
  },
  {
    id: "equipment",
    label: "SEPTARIS.Inventory.Equipment",
    type: ItemTypes.EQUIPMENT,
    initialSystem: {},
  },
  {
    id: "consumables",
    label: "SEPTARIS.Inventory.Consumables",
    type: ItemTypes.CONSUMABLE,
    initialSystem: {},
  },
];

const ABILITY_GROUPS: ItemGroupDefinition[] = [
  {
    id: "passiveAbilities",
    label: "SEPTARIS.Inventory.PassiveAbilities",
    type: ItemTypes.ABILITY,
    initialSystem: {
      activation: AbilityActivations.PASSIVE,
    },
  },
  {
    id: "activeAbilities",
    label: "SEPTARIS.Inventory.ActiveAbilities",
    type: ItemTypes.ABILITY,
    initialSystem: {
      activation: AbilityActivations.ACTIVE,
    },
  },
  {
    id: "reactionAbilities",
    label: "SEPTARIS.Inventory.ReactionAbilities",
    type: ItemTypes.ABILITY,
    initialSystem: {
      activation: AbilityActivations.REACTION,
    },
  },
];

const ACTION_GROUPS: ItemGroupDefinition[] = [
  ...[
    ActionTypes.MAJOR,
    ActionTypes.MINOR,
    ActionTypes.MOVEMENT,
    ActionTypes.REACTION,
    ActionTypes.NONE,
  ].map((actionType) => ({
    id: `actions-${actionType}`,
    label: `SEPTARIS.Inventory.ActionGroup.${actionType}`,
    type: ItemTypes.ACTION,
    initialSystem: {
      actionType,
    },
  })),
  {
    id: "naturalWeapons",
    label: "SEPTARIS.Inventory.NaturalWeapons",
    type: ItemTypes.WEAPON,
    initialSystem: {
      weaponType: WeaponTypes.NATURAL,
    },
  },
];

// --------------------------------------------------
// Identification
// --------------------------------------------------

export function isSupportedItemType(type: string): type is ItemType {
  return Object.values(ItemTypes).some((value) => value === type);
}

export function getItemGroup(id: string): ItemGroupDefinition | undefined {
  return [...INVENTORY_GROUPS, ...ABILITY_GROUPS, ...ACTION_GROUPS].find(
    (group) => group.id === id,
  );
}

function matchesGroup(
  item: InventoryItemSource,
  group: ItemGroupDefinition,
): boolean {
  return (
    item.type === group.type &&
    Object.entries(group.initialSystem).every(
      ([key, value]) => item.system[key] === value,
    )
  );
}

// --------------------------------------------------
// Préparation des propriétés
// --------------------------------------------------

function getNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, value)
    : fallback;
}

function numberDetail(label: string, value: unknown): ItemDetail {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return {
      label,
      value: "SEPTARIS.Item.Unspecified",
      localized: true,
    };
  }

  return {
    label,
    value,
    localized: false,
  };
}

function choiceDetail(
  label: string,
  prefix: string,
  value: unknown,
): ItemDetail {
  return {
    label,
    value:
      typeof value === "string"
        ? `${prefix}.${value}`
        : "SEPTARIS.Item.Unspecified",
    localized: true,
  };
}

function prepareDetails(item: InventoryItemSource): ItemDetail[] {
  const { system } = item;

  switch (item.type) {
    case ItemTypes.WEAPON:
      return [
        numberDetail("SEPTARIS.Item.Field.Damage", system.damage),
        choiceDetail(
          "SEPTARIS.Item.Field.AttackType",
          "SEPTARIS.Item.AttackType",
          system.attackType,
        ),
      ];

    case ItemTypes.ARMOR:
      return [
        numberDetail("SEPTARIS.Item.Field.DefenseBonus", system.defenseBonus),
        choiceDetail(
          "SEPTARIS.Item.Field.ArmorType",
          "SEPTARIS.Item.ArmorType",
          system.armorType,
        ),
      ];

    case ItemTypes.CONSUMABLE:
      return [
        choiceDetail(
          "SEPTARIS.Item.Field.ActionType",
          "SEPTARIS.Item.ActionType",
          system.actionType,
        ),
      ];

    case ItemTypes.ABILITY:
      return [
        numberDetail("SEPTARIS.Item.Field.Cost", system.cost),
        choiceDetail(
          "SEPTARIS.Item.Field.ActionType",
          "SEPTARIS.Item.ActionType",
          system.actionType,
        ),
      ];

    case ItemTypes.ACTION:
      return [
        choiceDetail(
          "SEPTARIS.Item.Field.Resolution",
          "SEPTARIS.Item.Resolution",
          system.resolution,
        ),
      ];

    default:
      return [];
  }
}

// --------------------------------------------------
// Préparation des lignes
// --------------------------------------------------

function prepareItemRow(
  item: InventoryItemSource,
  physical: boolean,
): InventoryItemRow {
  const quantity = physical ? getNumber(item.system.quantity, 1) : 0;

  const weight = physical ? getNumber(item.system.weight) : 0;

  const equipmentState = getEquipmentState(item);

  return {
    id: item.id,
    name: item.name,
    img: item.img,
    type: item.type,

    physical,
    quantity,
    weight,
    totalWeight: quantity * weight,

    ...equipmentState,

    canAttack: isWeaponAvailable(item),

    isConsumable: item.type === ItemTypes.CONSUMABLE,
    canUseConsumable: canUseConsumable(item),

    details: prepareDetails(item),

    isActivatableAbility: isActivatableAbility(item),
    canActivateAbility: canActivateAbility(item),

    isAction: item.type === ItemTypes.ACTION,
    canUseAction: canUseAction(item),
  };
}

// --------------------------------------------------
// Construction des groupes
// --------------------------------------------------

function prepareGroups(
  items: readonly InventoryItemSource[],
  definitions: readonly ItemGroupDefinition[],
  physical: boolean,
): ItemGroup[] {
  return definitions.map((definition) => ({
    ...definition,

    items: items
      .filter((item) => matchesGroup(item, definition))
      .map((item) => prepareItemRow(item, physical)),
  }));
}

// --------------------------------------------------
// Inventaire complet
// --------------------------------------------------

export function prepareInventory(
  items: readonly InventoryItemSource[],
): ActorInventory {
  const sortedItems = [...items].sort(
    (first, second) =>
      first.sort - second.sort || first.name.localeCompare(second.name),
  );

  const inventoryGroups = prepareGroups(sortedItems, INVENTORY_GROUPS, true);

  const abilityGroups = prepareGroups(sortedItems, ABILITY_GROUPS, false);

  const actionGroups = prepareGroups(sortedItems, ACTION_GROUPS, false);

  const physicalItems = inventoryGroups.flatMap((group) => group.items);

  const totalWeight = physicalItems.reduce(
    (total, item) => total + item.totalWeight,
    0,
  );

  return {
    inventoryGroups,
    abilityGroups,
    actionGroups,
    totalWeight,
    itemCount: physicalItems.length,
  };
}
