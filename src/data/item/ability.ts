import type { ModelPropsFromSchema } from "@client/data/fields.mjs";
import { defineSharedSchema } from "./shared-fields";
import { AbilityActivation, ActionTypes } from "./types";

const fields = foundry.data.fields;

function defineAbilitySchema() {
  const sharedSchema = defineSharedSchema();

  return {
    ...sharedSchema,
    requirements: new fields.HTMLField<string, string, true, false, true>({
      required: true,
      nullable: false,
      initial: "",
    }),
    cost: new fields.NumberField<number, number, true, true, true>({
      required: true,
      nullable: true,
      initial: null,
      min: 0,
    }),
    activation: new fields.StringField<string, string, true, false, true>({
      required: true,
      nullable: false,
      initial: AbilityActivation.PASSIVE,
      choices: Object.values(AbilityActivation),
    }),
    actionType: new fields.StringField<string, string, true, false, true>({
      required: true,
      nullable: false,
      initial: ActionTypes.NONE,
      choices: Object.values(ActionTypes),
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

export type AbilitySchema = ReturnType<typeof defineAbilitySchema>;

type AbilityProps = ModelPropsFromSchema<AbilitySchema>;

export class AbilityData extends foundry.abstract.TypeDataModel<
  ItemParent,
  AbilitySchema
> {
  declare description: AbilityProps["description"];
  declare requirements: AbilityProps["requirements"];
  declare cost: AbilityProps["cost"];
  declare activation: AbilityProps["activation"];
  declare actionType: AbilityProps["actionType"];
  declare condition: AbilityProps["condition"];
  declare effect: AbilityProps["effect"];

  static override defineSchema = defineAbilitySchema;
}
