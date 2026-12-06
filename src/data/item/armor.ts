import type { ModelPropsFromSchema } from "@common/data/fields.mjs";
import { defineEquipableItemSchema } from "./shared-fields.js";
import { type ArmorType, ArmorTypes } from "./types.js";

const fields = foundry.data.fields;

function defineArmorSchema() {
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
    defenseBonus: new fields.NumberField<number, number, true, false, true>({
      required: true,
      nullable: false,
      integer: true,
      min: 0,
      initial: 0,
    }),
    armorType: new fields.StringField<ArmorType, string, true, false, true>({
      required: true,
      nullable: false,
      initial: ArmorTypes.ARMOR,
      choices: Object.values(ArmorTypes),
    }),
    properties: new fields.HTMLField<string, string, true, false, true>({
      required: true,
      nullable: false,
      initial: "",
    }),
  };
}

type ItemParent = InstanceType<typeof Item.implementation>;

export type ArmorSchema = ReturnType<typeof defineArmorSchema>;

type ArmorProps = ModelPropsFromSchema<ArmorSchema>;

export class ArmorData extends foundry.abstract.TypeDataModel<
  ItemParent,
  ArmorSchema
> {
  declare description: ArmorProps["description"];
  declare weight: ArmorProps["weight"];
  declare quantity: ArmorProps["quantity"];
  declare equipped: ArmorProps["equipped"];
  declare defenseBonus: ArmorProps["defenseBonus"];
  declare armorType: ArmorProps["armorType"];
  declare properties: ArmorProps["properties"];

  static override defineSchema = defineArmorSchema;
}
