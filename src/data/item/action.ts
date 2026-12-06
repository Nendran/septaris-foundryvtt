import type { ModelPropsFromSchema } from "@client/data/fields.mjs";
import { defineSharedSchema } from "./shared-fields";
import { ActionResolution, ActionTypes } from "./types";

const fields = foundry.data.fields;

function defineActionSchema() {
  const sharedSchema = defineSharedSchema();

  return {
    ...sharedSchema,
    actionType: new fields.StringField<string, string, true, false, true>({
      required: true,
      nullable: false,
      initial: ActionTypes.NONE,
      choices: Object.values(ActionTypes),
    }),
    resolution: new fields.StringField<string, string, true, false, true>({
      required: true,
      nullable: false,
      initial: ActionResolution.NONE,
      choices: Object.values(ActionResolution),
    }),
    condition: new fields.HTMLField<string, string, true, false, true>({
      required: true,
      nullable: false,
      initial: "",
    }),
    effect: new fields.HTMLField<string, string, true, false, true>({
      required: true,
      nullable: false,
      initial: "",
    }),
  };
}

type ItemParent = InstanceType<typeof Item.implementation>;

export type ActionSchema = ReturnType<typeof defineActionSchema>;

type ActionProps = ModelPropsFromSchema<ActionSchema>;

export class ActionData extends foundry.abstract.TypeDataModel<
  ItemParent,
  ActionSchema
> {
  declare description: ActionProps["description"];
  declare actionType: ActionProps["actionType"];
  declare resolution: ActionProps["resolution"];
  declare condition: ActionProps["condition"];
  declare effect: ActionProps["effect"];

  static override defineSchema = defineActionSchema;
}
