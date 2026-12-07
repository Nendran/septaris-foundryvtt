import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  getWeaponRestriction,
  isValidDamageBonus,
  isValidWeaponDamage,
  isWeaponAvailable,
  UNARMED_DAMAGE,
} from "../scripts/rules/item/weapon.js";

function createWeapon(overrides = {}) {
  return {
    type: "weapon",

    system: {
      weaponType: "manufactured",
      attackType: "melee",
      quantity: 1,
      equipped: true,
      damage: 3,
      ...overrides,
    },
  };
}

describe("Armes — Disponibilité", () => {
  it("autorise une arme manufacturée équipée", () => {
    const weapon = createWeapon();

    assert.equal(getWeaponRestriction(weapon), null);
    assert.equal(isWeaponAvailable(weapon), true);
  });

  it("refuse une arme manufacturée non équipée", () => {
    const weapon = createWeapon({
      equipped: false,
    });

    assert.equal(getWeaponRestriction(weapon), "notEquipped");

    assert.equal(isWeaponAvailable(weapon), false);
  });

  it("autorise une arme naturelle non équipée", () => {
    const weapon = createWeapon({
      weaponType: "natural",
      equipped: false,
    });

    assert.equal(getWeaponRestriction(weapon), null);
    assert.equal(isWeaponAvailable(weapon), true);
  });

  it("refuse une arme naturelle équipée", () => {
    const weapon = createWeapon({
      weaponType: "natural",
      equipped: true,
    });

    assert.equal(getWeaponRestriction(weapon), "invalidWeaponState");
  });

  it("autorise une arme dont les dégâts fixes sont nuls", () => {
    assert.equal(isWeaponAvailable(createWeapon({ damage: 0 })), true);
  });

  for (const type of [
    "armor",
    "equipment",
    "consumable",
    "ability",
    "action",
    "unknown",
  ]) {
    it(`refuse un Item de type ${type}`, () => {
      assert.equal(
        getWeaponRestriction({
          ...createWeapon(),
          type,
        }),
        "notWeapon",
      );
    });
  }

  for (const weaponType of [undefined, null, "", "unknown"]) {
    it(`refuse une catégorie invalide : ${weaponType}`, () => {
      assert.equal(
        getWeaponRestriction(createWeapon({ weaponType })),
        "invalidWeaponType",
      );
    });
  }

  for (const quantity of [0, 2, -1, 1.5, "1", null, undefined]) {
    it(`refuse une quantité invalide : ${quantity}`, () => {
      assert.equal(
        getWeaponRestriction(createWeapon({ quantity })),
        "invalidWeaponState",
      );
    });
  }

  it("refuse des données système absentes", () => {
    assert.equal(
      getWeaponRestriction({
        type: "weapon",
        system: null,
      }),
      "invalidWeaponType",
    );
  });

  it("ne modifie pas les données de l'arme", () => {
    const weapon = createWeapon();
    const snapshot = structuredClone(weapon);

    getWeaponRestriction(weapon);

    assert.deepEqual(weapon, snapshot);
  });
});

describe("Armes — Validité des dégâts fixes", () => {
  for (const damage of [0, 1, 5, 100, Number.MAX_SAFE_INTEGER]) {
    it(`accepte des dégâts fixes de ${damage}`, () => {
      assert.equal(isValidWeaponDamage(damage), true);

      assert.equal(isWeaponAvailable(createWeapon({ damage })), true);
    });
  }

  for (const damage of [
    -1,
    0.5,
    "3",
    null,
    undefined,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.MAX_SAFE_INTEGER + 1,
  ]) {
    it(`refuse des dégâts fixes invalides : ${damage}`, () => {
      assert.equal(isValidWeaponDamage(damage), false);

      assert.equal(
        getWeaponRestriction(createWeapon({ damage })),
        "invalidWeaponDamage",
      );
    });
  }

  it("définit les dégâts fixes à mains nues à zéro", () => {
    assert.equal(UNARMED_DAMAGE, 0);
  });
});

describe("Armes — Bonus et malus de dégâts", () => {
  for (const bonus of [
    -10,
    -1,
    0,
    1,
    10,
    Number.MIN_SAFE_INTEGER,
    Number.MAX_SAFE_INTEGER,
  ]) {
    it(`accepte le modificateur ${bonus}`, () => {
      assert.equal(isValidDamageBonus(bonus), true);
    });
  }

  for (const bonus of [
    0.5,
    -0.5,
    "2",
    null,
    undefined,
    true,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.MAX_SAFE_INTEGER + 1,
    Number.MIN_SAFE_INTEGER - 1,
  ]) {
    it(`refuse le modificateur ${bonus}`, () => {
      assert.equal(isValidDamageBonus(bonus), false);
    });
  }
});
