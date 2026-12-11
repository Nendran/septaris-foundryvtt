import type {
  ModelPropsFromSchema,
  SourceFromSchema,
} from "@common/data/fields.mjs";

import { defineSharedSchema } from "./shared-fields.js";

import {
  type AbilityActivation,
  AbilityActivations,
  AbilityRarities,
  type AbilityRarity,
  AbilityVisibilities,
  type AbilityVisibility,
  type ActionType,
  ActionTypes,
  getAbilityActionTypes,
  normalizeAbilityActionType,
} from "./types.js";

const fields = foundry.data.fields;

function defineDescriptiveField() {
  return new fields.StringField<string, string, true, false, true>({
    required: true,
    nullable: false,
    initial: "",
  });
}

function defineAbilitySchema() {
  const sharedSchema = defineSharedSchema();

  return {
    ...sharedSchema,

    // ------------------------------------------------
    // Identité et acquisition
    // ------------------------------------------------

    requirements: new fields.HTMLField<string, string, true, false, true>({
      required: true,
      nullable: false,
      initial: "",
    }),

    unlockCondition: defineDescriptiveField(),

    cost: new fields.NumberField<number, number, true, true, true>({
      required: true,
      nullable: true,
      initial: null,
      integer: true,
      min: 0,
    }),

    visibility: new fields.StringField<
      AbilityVisibility,
      string,
      true,
      false,
      true
    >({
      required: true,
      nullable: false,
      initial: AbilityVisibilities.UNSPECIFIED,
      choices: Object.values(AbilityVisibilities),
    }),

    rarity: new fields.StringField<AbilityRarity, string, true, false, true>({
      required: true,
      nullable: false,
      initial: AbilityRarities.UNSPECIFIED,
      choices: Object.values(AbilityRarities),
    }),

    // ------------------------------------------------
    // Fonctionnement
    // ------------------------------------------------

    activation: new fields.StringField<
      AbilityActivation,
      string,
      true,
      false,
      true
    >({
      required: true,
      nullable: false,
      initial: AbilityActivations.PASSIVE,
      choices: Object.values(AbilityActivations),
    }),

    actionType: new fields.StringField<ActionType, string, true, false, true>({
      required: true,
      nullable: false,
      initial: ActionTypes.NONE,
      choices: Object.values(ActionTypes),
    }),

    trigger: defineDescriptiveField(),

    usageCost: defineDescriptiveField(),

    frequency: defineDescriptiveField(),

    condition: new fields.HTMLField<string, string, true, false, true>({
      required: true,
      nullable: false,
      initial: "",
    }),

    // ------------------------------------------------
    // Effets
    // ------------------------------------------------

    effect: new fields.HTMLField<string, string, true, false, true>({
      required: true,
      nullable: false,
      initial: "",
    }),

    target: defineDescriptiveField(),

    effectRange: defineDescriptiveField(),

    area: defineDescriptiveField(),

    duration: defineDescriptiveField(),

    specialResolution: defineDescriptiveField(),

    marginInteraction: defineDescriptiveField(),

    stackingExceptions: defineDescriptiveField(),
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
  declare unlockCondition: AbilityProps["unlockCondition"];
  declare cost: AbilityProps["cost"];
  declare visibility: AbilityProps["visibility"];
  declare rarity: AbilityProps["rarity"];

  declare activation: AbilityProps["activation"];
  declare actionType: AbilityProps["actionType"];
  declare trigger: AbilityProps["trigger"];
  declare usageCost: AbilityProps["usageCost"];
  declare frequency: AbilityProps["frequency"];
  declare condition: AbilityProps["condition"];

  declare effect: AbilityProps["effect"];
  declare target: AbilityProps["target"];
  declare effectRange: AbilityProps["effectRange"];
  declare area: AbilityProps["area"];
  declare duration: AbilityProps["duration"];
  declare specialResolution: AbilityProps["specialResolution"];
  declare marginInteraction: AbilityProps["marginInteraction"];
  declare stackingExceptions: AbilityProps["stackingExceptions"];

  static override defineSchema = defineAbilitySchema;

  // ------------------------------------------------
  // Migration des anciennes aptitudes
  // ------------------------------------------------

  static override migrateData(
    ...args: Parameters<typeof foundry.abstract.TypeDataModel.migrateData>
  ): Record<string, unknown> {
    // biome-ignore lint/complexity/noThisInStatic: Preserve Foundry parent migration.
    const source = super.migrateData(...args) as Record<string, unknown>;

    if (
      source.activation === AbilityActivations.ACTIVE &&
      source.actionType === ActionTypes.REACTION
    ) {
      source.activation = AbilityActivations.REACTION;
    }

    if (
      source.activation === AbilityActivations.PASSIVE ||
      source.activation === AbilityActivations.REACTION ||
      (source.activation === AbilityActivations.ACTIVE &&
        Object.hasOwn(source, "actionType"))
    ) {
      source.actionType = normalizeAbilityActionType(
        source.activation,
        source.actionType,
      );
    }

    return source;
  }

  // ------------------------------------------------
  // Validation conjointe
  // ------------------------------------------------

  static override validateJoint(data: SourceFromSchema<AbilitySchema>): void {
    // biome-ignore lint/complexity/noThisInStatic: Preserve Foundry parent validation.
    super.validateJoint(data);

    const allowed = getAbilityActionTypes(data.activation);

    if (!allowed.includes(data.actionType)) {
      throw new Error(
        "SEPTARIS | Ressource d'action incompatible avec le mode de l'aptitude.",
      );
    }
  }
}
