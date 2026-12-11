import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  prepareActionDetails,
  prepareActionUsage,
} from "../scripts/foundry/items/actions.js";

const enrichCalls = [];

globalThis.foundry = {
  applications: {
    ux: {
      TextEditor: {
        async enrichHTML(value, options) {
          enrichCalls.push({ value, options });

          return `<enriched>${value}</enriched>`;
        },
      },
    },
  },
};

function createAction(system = {}, options = {}) {
  enrichCalls.length = 0;

  return {
    type: "action",
    name: "Action de test",
    img: null,

    toObject() {
      return {
        system: structuredClone(system),
      };
    },

    ...options,
  };
}

describe("Actions — Informations d'utilisation", () => {
  for (const secrets of [true, false]) {
    it(`enrichit les textes avec secrets=${secrets}`, async () => {
      const item = createAction({
        condition: "<p>Condition.</p>",
        effect: "<p>Effet.</p>",
      });

      const details = await prepareActionDetails(item, secrets);

      assert.deepEqual(details, {
        condition: "<enriched><p>Condition.</p></enriched>",
        effect: "<enriched><p>Effet.</p></enriched>",
      });

      assert.equal(enrichCalls.length, 2);

      for (const call of enrichCalls) {
        assert.equal(call.options.secrets, secrets);
        assert.equal(call.options.relativeTo, item);
      }
    });
  }

  it("gère les textes absents ou invalides", async () => {
    const item = createAction({
      condition: null,
      effect: 5,
    });

    assert.deepEqual(await prepareActionDetails(item, false), {
      condition: "<enriched></enriched>",
      effect: "<enriched></enriched>",
    });
  });

  for (const resolution of ["none", "test", "attack"]) {
    it(`prépare la publication du mode ${resolution}`, async () => {
      const item = createAction({
        condition: "<p>Condition.</p>",
        effect: "<p>Effet.</p>",
        description: "Description narrative",
      });

      const details = await prepareActionUsage(item, {
        actionType: "major",
        resolution,
      });

      assert.deepEqual(details, {
        name: "Action de test",
        img: "icons/svg/item-bag.svg",

        actionType: "SEPTARIS.Item.ActionType.major",
        resolution: `SEPTARIS.Item.Resolution.${resolution}`,

        condition: "<enriched><p>Condition.</p></enriched>",
        effect: "<enriched><p>Effet.</p></enriched>",
      });

      for (const call of enrichCalls) {
        assert.equal(call.options.secrets, false);
      }
    });
  }

  it("conserve l'image de l'action", async () => {
    const item = createAction({}, { img: "icons/svg/sword.svg" });

    const details = await prepareActionUsage(item, {
      actionType: "reaction",
      resolution: "attack",
    });

    assert.equal(details.img, "icons/svg/sword.svg");
  });
});
