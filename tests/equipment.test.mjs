import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  getEquipmentRestriction,
  getEquipmentState,
  isEquipableItem,
  isEquipmentStateValid,
  isNaturalWeapon,
  readItemSystem,
} from "../scripts/rules/item/equipment.js";

function createItem(type, system = {}) {
  return { type, system };
}

describe("Équipement — Identification", () => {
  for (const [type, system, expected] of [
    ["weapon", { weaponType: "manufactured" }, true],
    ["weapon", { weaponType: "natural" }, false],
    ["weapon", {}, false],
    ["armor", {}, true],
    ["equipment", {}, true],
    ["consumable", {}, false],
    ["ability", {}, false],
    ["action", {}, false],
    ["unknown", {}, false],
  ]) {
    it(`identifie le caractère équipable de ${type} ${JSON.stringify(system)}`, () => {
      assert.equal(isEquipableItem(createItem(type, system)), expected);
    });
  }

  it("identifie exclusivement les armes naturelles", () => {
    assert.equal(
      isNaturalWeapon(createItem("weapon", { weaponType: "natural" })),
      true,
    );

    assert.equal(
      isNaturalWeapon(
        createItem("weapon", {
          weaponType: "manufactured",
        }),
      ),
      false,
    );

    assert.equal(
      isNaturalWeapon(
        createItem("equipment", {
          weaponType: "natural",
        }),
      ),
      false,
    );
  });

  it("neutralise les données système non valides", () => {
    for (const value of [null, undefined, false, 1, "invalid"]) {
      assert.deepEqual(readItemSystem(value), {});
    }
  });

  it("conserve les données système valides", () => {
    const system = {
      quantity: 1,
      equipped: false,
    };

    assert.strictEqual(readItemSystem(system), system);
  });
});

describe("Équipement — Restrictions", () => {
  for (const [type, system] of [
    ["weapon", { weaponType: "manufactured" }],
    ["armor", {}],
    ["equipment", {}],
  ]) {
    it(`autorise un exemplaire individuel de ${type}`, () => {
      assert.equal(
        getEquipmentRestriction(
          createItem(type, {
            ...system,
            quantity: 1,
          }),
        ),
        null,
      );
    });

    it(`refuse une quantité invalide pour ${type}`, () => {
      for (const quantity of [
        0,
        2,
        10,
        -1,
        1.5,
        Number.NaN,
        Number.POSITIVE_INFINITY,
        "1",
        null,
        undefined,
      ]) {
        assert.equal(
          getEquipmentRestriction(
            createItem(type, {
              ...system,
              quantity,
            }),
          ),
          "invalidQuantity",
        );
      }
    });
  }

  it("refuse l'équipement d'une arme naturelle", () => {
    assert.equal(
      getEquipmentRestriction(
        createItem("weapon", {
          weaponType: "natural",
          quantity: 1,
        }),
      ),
      "naturalWeapon",
    );
  });

  it("refuse les types non équipables", () => {
    for (const type of ["consumable", "ability", "action", "unknown"]) {
      assert.equal(
        getEquipmentRestriction(createItem(type, { quantity: 1 })),
        "unsupported",
      );
    }
  });
});

describe("Équipement — Validation des états", () => {
  it("accepte un équipement individuel équipé", () => {
    assert.equal(
      isEquipmentStateValid(
        createItem("equipment", {
          quantity: 1,
          equipped: true,
        }),
      ),
      true,
    );
  });

  it("refuse un équipement empilé équipé", () => {
    assert.equal(
      isEquipmentStateValid(
        createItem("equipment", {
          quantity: 3,
          equipped: true,
        }),
      ),
      false,
    );
  });

  it("refuse un équipement épuisé équipé", () => {
    assert.equal(
      isEquipmentStateValid(
        createItem("equipment", {
          quantity: 0,
          equipped: true,
        }),
      ),
      false,
    );
  });

  it("accepte un équipement empilé non équipé", () => {
    assert.equal(
      isEquipmentStateValid(
        createItem("equipment", {
          quantity: 3,
          equipped: false,
        }),
      ),
      true,
    );
  });

  it("refuse une arme naturelle équipée", () => {
    assert.equal(
      isEquipmentStateValid(
        createItem("weapon", {
          weaponType: "natural",
          quantity: 1,
          equipped: true,
        }),
      ),
      false,
    );
  });

  it("accepte une arme naturelle non équipée", () => {
    assert.equal(
      isEquipmentStateValid(
        createItem("weapon", {
          weaponType: "natural",
          quantity: 1,
          equipped: false,
        }),
      ),
      true,
    );
  });

  it("refuse un état équipé pour un consommable", () => {
    assert.equal(
      isEquipmentStateValid(
        createItem("consumable", {
          quantity: 1,
          equipped: true,
        }),
      ),
      false,
    );
  });
});

describe("Équipement — États de présentation", () => {
  it("autorise l'équipement d'un exemplaire individuel", () => {
    assert.deepEqual(
      getEquipmentState(
        createItem("equipment", {
          quantity: 1,
          equipped: false,
        }),
      ),
      {
        equipable: true,
        equipped: false,
        canToggleEquipment: true,
        equipmentBlocked: false,
      },
    );
  });

  it("autorise le déséquipement", () => {
    assert.deepEqual(
      getEquipmentState(
        createItem("armor", {
          quantity: 1,
          equipped: true,
        }),
      ),
      {
        equipable: true,
        equipped: true,
        canToggleEquipment: true,
        equipmentBlocked: false,
      },
    );
  });

  it("bloque une pile d'équipements", () => {
    assert.deepEqual(
      getEquipmentState(
        createItem("equipment", {
          quantity: 5,
          equipped: false,
        }),
      ),
      {
        equipable: true,
        equipped: false,
        canToggleEquipment: false,
        equipmentBlocked: true,
      },
    );
  });

  it("autorise la sortie d'un état équipé incohérent", () => {
    assert.deepEqual(
      getEquipmentState(
        createItem("equipment", {
          quantity: 5,
          equipped: true,
        }),
      ),
      {
        equipable: true,
        equipped: true,
        canToggleEquipment: true,
        equipmentBlocked: false,
      },
    );
  });

  it("masque les commandes des armes naturelles", () => {
    assert.deepEqual(
      getEquipmentState(
        createItem("weapon", {
          weaponType: "natural",
          quantity: 1,
          equipped: true,
        }),
      ),
      {
        equipable: false,
        equipped: false,
        canToggleEquipment: false,
        equipmentBlocked: false,
      },
    );
  });

  it("masque les commandes des capacités et consommables", () => {
    for (const type of ["consumable", "ability", "action", "unknown"]) {
      assert.deepEqual(
        getEquipmentState(
          createItem(type, {
            quantity: 1,
            equipped: false,
          }),
        ),
        {
          equipable: false,
          equipped: false,
          canToggleEquipment: false,
          equipmentBlocked: false,
        },
      );
    }
  });
});
