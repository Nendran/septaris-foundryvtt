import type { ModelPropsFromSchema } from "@common/data/fields.mjs";
import { definePhysicalItemSchema } from "./shared-fields.js";
import { type ActionType, ActionTypes } from "./types.js";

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
    actionType: new fields.StringField<ActionType, string, true, false, true>({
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
  declare actionType: ConsumableProps["actionType"];

  static override defineSchema = defineConsumableSchema;
}
