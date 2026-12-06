import type { ModelPropsFromSchema } from "@client/data/fields.mjs";
import { definePhysicalItemSchema } from "./shared-fields";
import { ActionTypes } from "./types";

const fields = foundry.data.fields;

function defineConsumableSchema() {
  const sharedSchema = definePhysicalItemSchema();

  return {
    ...sharedSchema,
    effect: new fields.HTMLField<string, string, true, false, true>({
      required: true,
      nullable: false,
      initial: "",
    }),
    actionType: new fields.StringField<string, string, true, false, true>({
      required: true,
      nullable: false,
      initial: ActionTypes.NONE,
      choices: Object.values(ActionTypes),
    }),
  };
}

type ItemParent = InstanceType<typeof Item.implementation>;

export type ConsumableSchema = ReturnType<typeof defineConsumableSchema>;

type ConsumableProps = ModelPropsFromSchema<ConsumableSchema>;

export class ConsumableData extends foundry.abstract.TypeDataModel<
  ItemParent,
  ConsumableSchema
> {
  declare description: ConsumableProps["description"];
  declare weight: ConsumableProps["weight"];
  declare quantity: ConsumableProps["quantity"];
  declare effect: ConsumableProps["effect"];

  static override defineSchema = defineConsumableSchema;
}
