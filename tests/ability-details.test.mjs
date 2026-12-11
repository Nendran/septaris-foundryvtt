import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { prepareAbilityDetails } from "../scripts/foundry/items/abilities.js";

const enrichCalls = [];

globalThis.foundry = {
  applications: {
    ux: {
      TextEditor: {
        async enrichHTML(value, options) {
          enrichCalls.push({
            value,
            options,
          });

          return `<enriched>${value}</enriched>`;
        },
      },
    },
  },
};

function createAbility(system = {}) {
  enrichCalls.length = 0;

  return {
    type: "ability",

    toObject() {
      return {
        system: structuredClone(system),
      };
    },
  };
}

describe("Aptitudes — Préparation des informations", () => {
  it("enrichit les conditions et les effets", async () => {
    const item = createAbility({
      condition: "<p>Condition.</p>",
      effect: "<p>Effet.</p>",
    });

    const details = await prepareAbilityDetails(item, true);

    assert.equal(details.condition, "<enriched><p>Condition.</p></enriched>");

    assert.equal(details.effect, "<enriched><p>Effet.</p></enriched>");

    assert.equal(enrichCalls.length, 2);

    for (const call of enrichCalls) {
      assert.equal(call.options.secrets, true);
      assert.equal(call.options.relativeTo, item);
    }
  });

  it("demande l'exclusion des secrets pour le chat", async () => {
    const item = createAbility({
      condition: "<p>Condition.</p>",
      effect: "<p>Effet.</p>",
    });

    await prepareAbilityDetails(item, false);

    assert.equal(enrichCalls.length, 2);

    for (const call of enrichCalls) {
      assert.equal(call.options.secrets, false);
    }
  });

  it("prépare toutes les propriétés d'utilisation", async () => {
    const fields = [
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
    ];

    const item = createAbility(
      Object.fromEntries(fields.map(([field]) => [field, `Valeur ${field}`])),
    );

    const details = await prepareAbilityDetails(item, true);

    assert.deepEqual(
      details.properties,
      fields.map(([field, label]) => ({
        label: `SEPTARIS.Item.Field.${label}`,
        value: `Valeur ${field}`,
      })),
    );
  });

  it("ignore les propriétés non renseignées", async () => {
    const item = createAbility({
      trigger: "",
      usageCost: "   ",
      frequency: null,
      target: undefined,
      effectRange: 5,
      duration: "Un cycle",
    });

    const details = await prepareAbilityDetails(item, true);

    assert.deepEqual(details.properties, [
      {
        label: "SEPTARIS.Item.Field.Duration",
        value: "Un cycle",
      },
    ]);
  });

  it("exclut les propriétés d'acquisition", async () => {
    const item = createAbility({
      description: "Description",
      requirements: "Prérequis",
      unlockCondition: "Déblocage",
      cost: 8,
      visibility: "private",
      rarity: "rare",
    });

    const details = await prepareAbilityDetails(item, true);

    assert.deepEqual(details.properties, []);
  });

  it("gère les champs HTML absents ou invalides", async () => {
    const item = createAbility({
      condition: null,
      effect: 5,
    });

    const details = await prepareAbilityDetails(item, false);

    assert.equal(details.condition, "<enriched></enriched>");

    assert.equal(details.effect, "<enriched></enriched>");
  });

  it("conserve les retours à la ligne", async () => {
    const item = createAbility({
      trigger: "Première ligne\nSeconde ligne",
    });

    const details = await prepareAbilityDetails(item, true);

    assert.equal(details.properties[0].value, "Première ligne\nSeconde ligne");
  });
});
