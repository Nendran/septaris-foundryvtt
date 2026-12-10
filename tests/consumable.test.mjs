import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  canUseConsumable,
  getConsumableQuantity,
} from "../scripts/rules/item/consumable.js";

function createConsumable(quantity = 1) {
  return {
    type: "consumable",
    system: {
      quantity,
    },
  };
}

describe("Consommables — Quantité", () => {
  for (const quantity of [0, 1, 2, 10, Number.MAX_SAFE_INTEGER]) {
    it(`accepte une quantité valide : ${quantity}`, () => {
      assert.equal(getConsumableQuantity(createConsumable(quantity)), quantity);
    });
  }

  for (const quantity of [
    -1,
    0.5,
    "1",
    null,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    Number.MAX_SAFE_INTEGER + 1,
  ]) {
    it(`refuse une quantité invalide : ${quantity}`, () => {
      assert.equal(getConsumableQuantity(createConsumable(quantity)), null);
    });
  }

  it("refuse une quantité absente", () => {
    assert.equal(
      getConsumableQuantity({
        type: "consumable",
        system: {},
      }),
      null,
    );
  });

  it("refuse des données système invalides", () => {
    for (const system of [null, undefined, "invalid", 1]) {
      assert.equal(
        getConsumableQuantity({
          type: "consumable",
          system,
        }),
        null,
      );
    }
  });

  for (const type of [
    "weapon",
    "armor",
    "equipment",
    "ability",
    "action",
    "unknown",
  ]) {
    it(`refuse un Item de type ${type}`, () => {
      assert.equal(
        getConsumableQuantity({
          type,
          system: { quantity: 1 },
        }),
        null,
      );
    });
  }
});

describe("Consommables — Disponibilité", () => {
  it("autorise un consommable disponible", () => {
    assert.equal(canUseConsumable(createConsumable(3)), true);
  });

  it("autorise le dernier exemplaire", () => {
    assert.equal(canUseConsumable(createConsumable(1)), true);
  });

  it("refuse un consommable épuisé", () => {
    assert.equal(canUseConsumable(createConsumable(0)), false);
  });

  it("refuse un consommable invalide", () => {
    assert.equal(canUseConsumable(createConsumable(-1)), false);
  });

  it("ne modifie pas les données sources", () => {
    const item = createConsumable(3);
    const original = structuredClone(item);

    getConsumableQuantity(item);
    canUseConsumable(item);

    assert.deepEqual(item, original);
  });
});
