import type { ModelPropsFromSchema } from "@client/data/fields.mjs";
import { defineEquipableItemSchema } from "./shared-fields";

function defineEquipmentSchema() {
  const sharedSchema = defineEquipableItemSchema();

  return {
    ...sharedSchema,
  };
}

type ItemParent = InstanceType<typeof Item.implementation>;

export type EquipmentSchema = ReturnType<typeof defineEquipmentSchema>;

type EquipmentProps = ModelPropsFromSchema<EquipmentSchema>;

export class EquipmentData extends foundry.abstract.TypeDataModel<
  ItemParent,
  EquipmentSchema
> {
  declare description: EquipmentProps["description"];
  declare weight: EquipmentProps["weight"];
  declare quantity: EquipmentProps["quantity"];
  declare equipped: EquipmentProps["equipped"];

  static override defineSchema = defineEquipmentSchema;
}
