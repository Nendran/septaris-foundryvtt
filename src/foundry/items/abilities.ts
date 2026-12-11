import { readItemSystem } from "../../rules/item/equipment.js";

type SeptarisItem = InstanceType<typeof Item.implementation>;

const ABILITY_DETAIL_FIELDS = [
  ["trigger", "Trigger"],
  ["usageCost", "UsageCost"],
  ["frequency", "Frequency"],
  ["target", "Target"],
  ["effectRange", "EffectRange"],
  ["area", "Area"],
  ["duration", "Duration"],
  ["specialResolution", "SpecialResolution"],
  ["marginInteraction", "MarginInteraction"],
  ["stackingExceptions", "StackingExceptions"],
] as const;

export interface AbilityDetail {
  label: string;
  value: string;
}

export interface AbilityDetails {
  condition: string;
  effect: string;
  properties: AbilityDetail[];
}

export async function prepareAbilityDetails(
  item: SeptarisItem,
  secrets: boolean,
): Promise<AbilityDetails> {
  const system = readItemSystem(item.toObject().system);

  const enrich = async (value: unknown) =>
    foundry.applications.ux.TextEditor.enrichHTML(
      typeof value === "string" ? value : "",
      {
        secrets,
        relativeTo: item,
      },
    );

  const [condition, effect] = await Promise.all([
    enrich(system.condition),
    enrich(system.effect),
  ]);

  const properties: AbilityDetail[] = [];

  for (const [field, label] of ABILITY_DETAIL_FIELDS) {
    const value = system[field];

    if (typeof value !== "string" || value.trim() === "") {
      continue;
    }

    properties.push({
      label: `SEPTARIS.Item.Field.${label}`,
      value,
    });
  }

  return {
    condition,
    effect,
    properties,
  };
}
