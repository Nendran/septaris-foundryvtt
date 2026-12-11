import type { ActionUsage } from "../../rules/item/action.js";

import { readItemSystem } from "../../rules/item/equipment.js";

type SeptarisItem = InstanceType<typeof Item.implementation>;

export interface ActionDetails {
  condition: string;
  effect: string;
}

export interface ActionUsageDetails extends ActionDetails {
  name: string;
  img: string;
  actionType: string;
  resolution: string;
}

export async function prepareActionDetails(
  item: SeptarisItem,
  secrets: boolean,
): Promise<ActionDetails> {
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

  return {
    condition,
    effect,
  };
}

export async function prepareActionUsage(
  item: SeptarisItem,
  usage: ActionUsage,
): Promise<ActionUsageDetails> {
  const details = await prepareActionDetails(item, false);

  return {
    name: item.name,
    img: item.img ?? "icons/svg/item-bag.svg",

    actionType: `SEPTARIS.Item.ActionType.${usage.actionType}`,

    resolution: `SEPTARIS.Item.Resolution.${usage.resolution}`,

    ...details,
  };
}
