import type {
  ModelPropsFromSchema,
  SourceFromSchema,
} from "@common/data/fields.mjs";
import { isEquipmentStateValid } from "../../rules/item/equipment.js";
import { defineEquipableItemSchema } from "./shared-fields.js";
import { ItemTypes } from "./types.js";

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

  static override validateJoint(data: SourceFromSchema<EquipmentSchema>): void {
    // biome-ignore lint/complexity/noThisInStatic: Preserve Foundry parent validation.
    super.validateJoint(data);

    if (
      !isEquipmentStateValid({
        type: ItemTypes.EQUIPMENT,
        system: data,
      })
    ) {
      throw new Error(
        "SEPTARIS | Un équipement équipé doit avoir une quantité égale à 1.",
      );
    }
  }
}
