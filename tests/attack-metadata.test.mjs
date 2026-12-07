import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  ATTACK_REFUSAL_REASONS,
  isAttackFeatDie,
  isAttackMetadata,
  isAttackRefusalReason,
} from "../scripts/foundry/combat/attack-metadata.js";

function createMetadata(overrides = {}) {
  return {
    kind: "attack",

    attackerUuid: "Actor.attacker",
    targetTokenUuid: "Scene.test.Token.target",
    targetActorUuid: "Actor.defender",

    targetDefense: 12,

    weaponUuid: "Actor.attacker.Item.weapon",
    weaponDamage: 3,
    weaponType: "manufactured",

    damageBonus: 0,
    featDie: 10,

    expectedDamage: 7,

    ...overrides,
  };
}

describe("Attaque — Métadonnées", () => {
  it("accepte une attaque complète", () => {
    assert.equal(isAttackMetadata(createMetadata()), true);
  });

  it("accepte une arme naturelle", () => {
    assert.equal(
      isAttackMetadata(
        createMetadata({
          weaponType: "natural",
        }),
      ),
      true,
    );
  });

  it("accepte une attaque à mains nues", () => {
    assert.equal(
      isAttackMetadata(
        createMetadata({
          weaponUuid: null,
          weaponType: null,
          weaponDamage: 0,
        }),
      ),
      true,
    );
  });

  it("accepte une attaque sans Prouesse", () => {
    assert.equal(isAttackMetadata(createMetadata({ featDie: null })), true);
  });

  it("accepte un malus de dégâts", () => {
    assert.equal(isAttackMetadata(createMetadata({ damageBonus: -3 })), true);
  });

  it("accepte une défense et des dégâts nuls", () => {
    assert.equal(
      isAttackMetadata(
        createMetadata({
          targetDefense: 0,
          weaponDamage: 0,
          expectedDamage: 0,
        }),
      ),
      true,
    );
  });

  for (const value of [null, undefined, "", 42, true, [], {}]) {
    it(`refuse des métadonnées invalides : ${String(value)}`, () => {
      assert.equal(isAttackMetadata(value), false);
    });
  }

  it("refuse un type de message différent d'une attaque", () => {
    assert.equal(isAttackMetadata(createMetadata({ kind: "default" })), false);
  });

  for (const field of Object.keys(createMetadata())) {
    it(`exige la propriété ${field}`, () => {
      const metadata = createMetadata();

      delete metadata[field];

      assert.equal(isAttackMetadata(metadata), false);
    });
  }
});

describe("Attaque — Identifiants documentaires", () => {
  for (const field of ["attackerUuid", "targetTokenUuid", "targetActorUuid"]) {
    it(`refuse un identifiant ${field} invalide`, () => {
      for (const value of ["", "   ", null, 123, undefined]) {
        assert.equal(
          isAttackMetadata(
            createMetadata({
              [field]: value,
            }),
          ),
          false,
        );
      }
    });
  }

  it("refuse une référence d'arme vide", () => {
    assert.equal(isAttackMetadata(createMetadata({ weaponUuid: "" })), false);
  });

  it("refuse une catégorie inconnue", () => {
    assert.equal(
      isAttackMetadata(
        createMetadata({
          weaponType: "unknown",
        }),
      ),
      false,
    );
  });

  it("refuse une arme référencée sans catégorie", () => {
    assert.equal(
      isAttackMetadata(
        createMetadata({
          weaponType: null,
        }),
      ),
      false,
    );
  });

  it("refuse des dégâts fixes non nuls à mains nues", () => {
    assert.equal(
      isAttackMetadata(
        createMetadata({
          weaponUuid: null,
          weaponType: null,
          weaponDamage: 3,
        }),
      ),
      false,
    );
  });

  it("refuse une catégorie d'arme à mains nues", () => {
    assert.equal(
      isAttackMetadata(
        createMetadata({
          weaponUuid: null,
          weaponType: "natural",
          weaponDamage: 0,
        }),
      ),
      false,
    );
  });
});

describe("Attaque — Validité numérique", () => {
  for (const field of ["targetDefense", "weaponDamage", "expectedDamage"]) {
    it(`refuse les valeurs invalides de ${field}`, () => {
      for (const value of [
        -1,
        0.5,
        "3",
        null,
        Number.NaN,
        Number.POSITIVE_INFINITY,
        Number.MAX_SAFE_INTEGER + 1,
      ]) {
        assert.equal(
          isAttackMetadata(
            createMetadata({
              [field]: value,
            }),
          ),
          false,
        );
      }
    });
  }

  it("refuse un bonus de dégâts non entier", () => {
    for (const damageBonus of [
      0.5,
      -0.5,
      "3",
      null,
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ]) {
      assert.equal(isAttackMetadata(createMetadata({ damageBonus })), false);
    }
  });
});

describe("Attaque — Dés de Prouesse", () => {
  for (const featDie of [6, 8, 10]) {
    it(`accepte un D${featDie}`, () => {
      assert.equal(isAttackFeatDie(featDie), true);

      assert.equal(isAttackMetadata(createMetadata({ featDie })), true);
    });
  }

  for (const featDie of [0, 4, 7, 12, 20, "10", undefined, Number.NaN]) {
    it(`refuse un dé invalide : ${featDie}`, () => {
      assert.equal(isAttackFeatDie(featDie), false);

      assert.equal(isAttackMetadata(createMetadata({ featDie })), false);
    });
  }
});

describe("Attaque — Motifs de refus", () => {
  it("déclare les six motifs attendus", () => {
    assert.deepEqual(ATTACK_REFUSAL_REASONS, [
      "defenseChanged",
      "targetChanged",
      "weaponUnavailable",
      "weaponChanged",
      "featChanged",
      "damageMismatch",
    ]);
  });

  for (const reason of ATTACK_REFUSAL_REASONS) {
    it(`reconnaît le motif ${reason}`, () => {
      assert.equal(isAttackRefusalReason(reason), true);
    });
  }

  it("refuse les motifs inconnus", () => {
    for (const reason of ["", "unknown", null, undefined, 1]) {
      assert.equal(isAttackRefusalReason(reason), false);
    }
  });
});
