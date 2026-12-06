import type {
  ModelPropsFromSchema,
  SourceFromSchema,
} from "@common/data/fields.mjs";
import { isEquipmentStateValid } from "../../rules/item/equipment.js";
import { defineEquipableItemSchema } from "./shared-fields.js";
import {
  type AttackType,
  AttackTypes,
  Handedness,
  type HandednessType,
  ItemTypes,
  type WeaponType,
  WeaponTypes,
} from "./types.js";

const fields = foundry.data.fields;

function defineWeaponSchema() {
  const sharedSchema = defineEquipableItemSchema();

  return {
    ...sharedSchema,
    quantity: new fields.NumberField<number, number, true, false, true>({
      required: true,
      nullable: false,
      integer: true,
      min: 1,
      max: 1,
      initial: 1,
    }),
    damage: new fields.NumberField<number, number, true, false, true>({
      required: true,
      nullable: false,
      integer: true,
      min: 0,
      initial: 0,
    }),
    weaponType: new fields.StringField<WeaponType, string, true, false, true>({
      required: true,
      nullable: false,
      initial: WeaponTypes.MANUFACTURED,
      choices: Object.values(WeaponTypes),
    }),
    attackType: new fields.StringField<AttackType, string, true, false, true>({
      required: true,
      nullable: false,
      initial: AttackTypes.MELEE,
      choices: Object.values(AttackTypes),
    }),
    range: new fields.NumberField<number, number, true, true, true>({
      required: true,
      nullable: true,
      initial: null,
      min: 0,
    }),
    handedness: new fields.NumberField<
      HandednessType,
      number,
      true,
      false,
      true
    >({
      required: true,
      nullable: false,
      initial: Handedness.ONE_HANDED,
      choices: Object.values(Handedness),
    }),
    properties: new fields.HTMLField<string, string, true, false, true>({
      required: true,
      nullable: false,
      initial: "",
    }),
  };
}

type ItemParent = InstanceType<typeof Item.implementation>;

export type WeaponSchema = ReturnType<typeof defineWeaponSchema>;

type WeaponProps = ModelPropsFromSchema<WeaponSchema>;

export class WeaponData extends foundry.abstract.TypeDataModel<
  ItemParent,
  WeaponSchema
> {
  declare description: WeaponProps["description"];
  declare weight: WeaponProps["weight"];
  declare quantity: WeaponProps["quantity"];
  declare equipped: WeaponProps["equipped"];
  declare damage: WeaponProps["damage"];
  declare weaponType: WeaponProps["weaponType"];
  declare attackType: WeaponProps["attackType"];
  declare range: WeaponProps["range"];
  declare handedness: WeaponProps["handedness"];
  declare properties: WeaponProps["properties"];

  static override defineSchema = defineWeaponSchema;

  static override validateJoint(data: SourceFromSchema<WeaponSchema>): void {
    // biome-ignore lint/complexity/noThisInStatic: Preserve Foundry parent validation.
    super.validateJoint(data);

    if (
      !isEquipmentStateValid({
        type: ItemTypes.WEAPON,
        system: data,
      })
    ) {
      throw new Error(
        "SEPTARIS | Une arme naturelle ne peut pas être équipée.",
      );
    }
  }
}
