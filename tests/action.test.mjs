import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { canUseAction, getActionUsage } from "../scripts/rules/item/action.js";

function createAction(system = {}) {
  return {
    type: "action",
    system: {
      actionType: "major",
      resolution: "none",
      ...system,
    },
  };
}

describe("Actions — Configuration", () => {
  for (const actionType of ["none", "major", "minor", "movement", "reaction"]) {
    for (const resolution of ["none", "test", "attack"]) {
      it(`accepte ${actionType}/${resolution}`, () => {
        const item = createAction({
          actionType,
          resolution,
        });

        assert.deepEqual(getActionUsage(item), {
          actionType,
          resolution,
        });

        assert.equal(canUseAction(item), true);
      });
    }
  }

  for (const value of ["unknown", "", null, undefined, 1]) {
    it(`refuse une ressource invalide : ${value}`, () => {
      const item = createAction({
        actionType: value,
      });

      assert.equal(getActionUsage(item), null);
      assert.equal(canUseAction(item), false);
    });

    it(`refuse une résolution invalide : ${value}`, () => {
      const item = createAction({
        resolution: value,
      });

      assert.equal(getActionUsage(item), null);
      assert.equal(canUseAction(item), false);
    });
  }

  for (const type of [
    "weapon",
    "armor",
    "equipment",
    "consumable",
    "ability",
    "unknown",
  ]) {
    it(`refuse un Item de type ${type}`, () => {
      const item = {
        ...createAction(),
        type,
      };

      assert.equal(getActionUsage(item), null);
      assert.equal(canUseAction(item), false);
    });
  }

  it("refuse des données système invalides", () => {
    for (const system of [null, undefined, {}, "", 1]) {
      const item = {
        type: "action",
        system,
      };

      assert.equal(getActionUsage(item), null);
      assert.equal(canUseAction(item), false);
    }
  });

  it("ne modifie pas les données sources", () => {
    const item = createAction({
      condition: "<p>Condition.</p>",
      effect: "<p>Effet.</p>",
    });

    const original = structuredClone(item);

    getActionUsage(item);
    canUseAction(item);

    assert.deepEqual(item, original);
  });
});
