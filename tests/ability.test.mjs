import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  canActivateAbility,
  getAbilityUsageAction,
  isActivatableAbility,
} from "../scripts/rules/item/ability.js";

function createAbility(system = {}) {
  return {
    type: "ability",

    system: {
      activation: "active",
      actionType: "major",
      ...system,
    },
  };
}

describe("Aptitudes — Modes de fonctionnement", () => {
  for (const activation of ["active", "reaction"]) {
    it(`identifie le mode activable ${activation}`, () => {
      assert.equal(isActivatableAbility(createAbility({ activation })), true);
    });
  }

  for (const activation of ["passive", "unknown", "", null, undefined]) {
    it(`refuse le mode ${activation}`, () => {
      assert.equal(isActivatableAbility(createAbility({ activation })), false);
    });
  }

  for (const type of [
    "weapon",
    "armor",
    "equipment",
    "consumable",
    "action",
    "unknown",
  ]) {
    it(`refuse un Item de type ${type}`, () => {
      const item = {
        ...createAbility(),
        type,
      };

      assert.equal(isActivatableAbility(item), false);
      assert.equal(getAbilityUsageAction(item), null);
      assert.equal(canActivateAbility(item), false);
    });
  }
});

describe("Aptitudes — Ressources d'action", () => {
  const validActions = {
    passive: [],
    active: ["major", "minor", "movement"],
    reaction: ["reaction"],
  };

  for (const [activation, allowed] of Object.entries(validActions)) {
    for (const actionType of [
      "none",
      "major",
      "minor",
      "movement",
      "reaction",
      "unknown",
      "",
      null,
      undefined,
    ]) {
      it(`vérifie ${activation} avec ${actionType}`, () => {
        const item = createAbility({
          activation,
          actionType,
        });

        const valid = allowed.includes(actionType);

        assert.equal(getAbilityUsageAction(item), valid ? actionType : null);

        assert.equal(canActivateAbility(item), valid);
      });
    }
  }

  it("refuse des données système invalides", () => {
    for (const system of [null, undefined, {}, "invalid", 1]) {
      const item = {
        type: "ability",
        system,
      };

      assert.equal(isActivatableAbility(item), false);
      assert.equal(getAbilityUsageAction(item), null);
      assert.equal(canActivateAbility(item), false);
    }
  });

  it("ne tient pas compte du coût d'acquisition", () => {
    for (const cost of [null, 0, 4, 8, 20]) {
      assert.equal(canActivateAbility(createAbility({ cost })), true);
    }
  });

  it("ne modifie pas les données sources", () => {
    const item = createAbility({
      cost: 8,
      usageCost: "Une ressource de test",
      frequency: "Une fois par cycle",
    });

    const original = structuredClone(item);

    isActivatableAbility(item);
    getAbilityUsageAction(item);
    canActivateAbility(item);

    assert.deepEqual(item, original);
  });
});
