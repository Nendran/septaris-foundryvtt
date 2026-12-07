import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { calculateArmorDefenseBonus } from "../scripts/rules/item/armor.js";

// --------------------------------------------------
// Mocks des modèles Foundry
// --------------------------------------------------

class MockField {
  constructor(options = {}) {
    this.options = options;
  }
}

class MockTypeDataModel {
  prepareDerivedData() {}
}

globalThis.foundry = {
  abstract: {
    TypeDataModel: MockTypeDataModel,
  },

  data: {
    fields: {
      NumberField: MockField,
      SchemaField: MockField,
    },
  },
};

const { CharacterData } = await import("../scripts/data/actor/character.js");

const { NPCData } = await import("../scripts/data/actor/npc.js");

// --------------------------------------------------
// Helpers
// --------------------------------------------------

function createArmor(defenseBonus = 2, equipped = true, armorType = "armor") {
  return {
    type: "armor",

    system: {
      quantity: 1,
      defenseBonus,
      equipped,
      armorType,
    },
  };
}

function createActor(
  Model,
  {
    dexterity = 14,
    constitution = 12,
    baseDefense = 12,
    defenseAdjustment = 0,
    items = [],
  } = {},
) {
  const system = new Model();

  system.characteristics = {
    strength: 10,
    dexterity,
    constitution,
    intelligence: 10,
    instinct: 10,
    charisma: 10,
  };

  system.defenseAdjustment = defenseAdjustment;

  if (Model === NPCData) {
    system.baseDefense = baseDefense;
  }

  system.health = {
    value: 15,
    max: 15,
  };

  const updates = [];

  const actor = {
    system,

    items: {
      contents: items,
    },

    async update(data) {
      updates.push(data);
      return this;
    },
  };

  system.parent = actor;

  return {
    actor,
    system,
    updates,
  };
}

// --------------------------------------------------
// Calcul des protections
// --------------------------------------------------

describe("Protections — Calcul des bonus", () => {
  it("retourne zéro sans protection", () => {
    assert.equal(calculateArmorDefenseBonus([]), 0);
  });

  it("applique le bonus d'une protection équipée", () => {
    assert.equal(calculateArmorDefenseBonus([createArmor(3)]), 3);
  });

  it("ignore une protection non équipée", () => {
    assert.equal(calculateArmorDefenseBonus([createArmor(3, false)]), 0);
  });

  it("cumule les différents types de protections", () => {
    assert.equal(
      calculateArmorDefenseBonus([
        createArmor(2, true, "armor"),
        createArmor(1, true, "shield"),
        createArmor(1, true, "other"),
        createArmor(5, false, "armor"),
      ]),
      4,
    );
  });

  it("ignore les objets autres que les protections", () => {
    const items = [
      "weapon",
      "equipment",
      "consumable",
      "ability",
      "action",
    ].map((type) => ({
      type,

      system: {
        quantity: 1,
        equipped: true,
        defenseBonus: 10,
      },
    }));

    assert.equal(calculateArmorDefenseBonus(items), 0);
  });

  it("ignore les protections dont la quantité est invalide", () => {
    for (const quantity of [0, 2, -1, null]) {
      const armor = createArmor(3);

      armor.system.quantity = quantity;

      assert.equal(calculateArmorDefenseBonus([armor]), 0);
    }
  });

  it("ignore les bonus invalides", () => {
    for (const value of [
      -1,
      0.5,
      "2",
      null,
      undefined,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.MAX_SAFE_INTEGER + 1,
    ]) {
      const armor = createArmor();

      armor.system.defenseBonus = value;

      assert.equal(calculateArmorDefenseBonus([armor]), 0);
    }
  });

  it("accepte un bonus nul", () => {
    assert.equal(calculateArmorDefenseBonus([createArmor(0)]), 0);
  });

  it("ignore une protection sans données système", () => {
    assert.equal(
      calculateArmorDefenseBonus([
        { type: "armor", system: null },
        { type: "armor" },
      ]),
      0,
    );
  });

  it("accepte une collection itérable", () => {
    const items = new Set([createArmor(2), createArmor(3)]);

    assert.equal(calculateArmorDefenseBonus(items), 5);
  });

  it("ne modifie pas les données sources", () => {
    const items = [createArmor(2), createArmor(3, false)];

    const snapshot = structuredClone(items);

    calculateArmorDefenseBonus(items);

    assert.deepEqual(items, snapshot);
  });
});

// --------------------------------------------------
// Schémas d'acteurs
// --------------------------------------------------

describe("Défense — Schémas des acteurs", () => {
  it("déclare un ajustement manuel commun", () => {
    for (const Model of [CharacterData, NPCData]) {
      const schema = Model.defineSchema();

      assert.deepEqual(schema.defenseAdjustment.options, {
        required: true,
        nullable: false,
        integer: true,
        min: 0,
        initial: 0,
      });
    }
  });

  it("ne stocke aucune défense calculée", () => {
    for (const Model of [CharacterData, NPCData]) {
      const schema = Model.defineSchema();

      assert.ok(!Object.hasOwn(schema, "defense"));
      assert.ok(!Object.hasOwn(schema, "armorDefenseBonus"));
    }
  });

  it("supprime l'ancien bonus de défense des PJ", () => {
    const schema = CharacterData.defineSchema();

    assert.ok(!Object.hasOwn(schema, "defenseBonus"));
  });

  it("réserve la défense de base enregistrée aux PNJ", () => {
    assert.ok(!Object.hasOwn(CharacterData.defineSchema(), "baseDefense"));

    const schema = NPCData.defineSchema();

    assert.deepEqual(schema.baseDefense.options, {
      required: true,
      nullable: false,
      integer: true,
      min: 0,
      initial: 12,
    });
  });
});

// --------------------------------------------------
// Défense des PJ
// --------------------------------------------------

describe("Défense — Personnages joueurs", () => {
  it("conserve la formule intrinsèque", () => {
    const { system } = createActor(CharacterData);

    assert.equal(system.baseDefense, 11);
    assert.equal(system.armorDefenseBonus, 0);
    assert.equal(system.defense, 11);
  });

  it("prend en compte les caractéristiques minimales", () => {
    const { system } = createActor(CharacterData, {
      dexterity: 6,
      constitution: 6,
    });

    assert.equal(system.defense, 4);
  });

  it("prend en compte les caractéristiques maximales", () => {
    const { system } = createActor(CharacterData, {
      dexterity: 20,
      constitution: 20,
    });

    assert.equal(system.defense, 18);
  });

  it("cumule base, protections et ajustement", () => {
    const { system } = createActor(CharacterData, {
      defenseAdjustment: 2,

      items: [createArmor(2), createArmor(1, true, "shield")],
    });

    assert.equal(system.baseDefense, 11);
    assert.equal(system.armorDefenseBonus, 3);
    assert.equal(system.defense, 16);
  });

  it("recalcule la défense après modification des caractéristiques", () => {
    const { system } = createActor(CharacterData);

    system.characteristics.dexterity = 18;

    assert.equal(system.baseDefense, 13);
    assert.equal(system.defense, 13);

    system.characteristics.constitution = 16;

    assert.equal(system.baseDefense, 15);
    assert.equal(system.defense, 15);
  });
});

// --------------------------------------------------
// Défense des PNJ
// --------------------------------------------------

describe("Défense — Personnages non-joueurs", () => {
  it("utilise la défense de base configurée", () => {
    const { system } = createActor(NPCData, { baseDefense: 14 });

    assert.equal(system.baseDefense, 14);
    assert.equal(system.defense, 14);
  });

  it("accepte une défense de base nulle", () => {
    const { system } = createActor(NPCData, { baseDefense: 0 });

    assert.equal(system.defense, 0);
  });

  it("cumule base, protections et ajustement", () => {
    const { system } = createActor(NPCData, {
      baseDefense: 14,
      defenseAdjustment: 2,

      items: [createArmor(3), createArmor(1, true, "shield")],
    });

    assert.equal(system.armorDefenseBonus, 4);
    assert.equal(system.defense, 20);
  });

  it("reste indépendant des caractéristiques", () => {
    const { system } = createActor(NPCData, { baseDefense: 14 });

    system.characteristics.dexterity = 20;
    system.characteristics.constitution = 20;

    assert.equal(system.defense, 14);
  });

  it("réagit aux modifications de la défense de base", () => {
    const { system } = createActor(NPCData);

    system.baseDefense = 18;

    assert.equal(system.defense, 18);
  });
});

// --------------------------------------------------
// Actualisation et intégrité
// --------------------------------------------------

describe("Défense — Actualisation dynamique", () => {
  for (const Model of [CharacterData, NPCData]) {
    it(`réagit aux changements d'équipement pour ${Model.name}`, () => {
      const armor = createArmor(2, false);

      const { actor, system } = createActor(Model, { items: [armor] });

      const base = system.baseDefense;

      assert.equal(system.defense, base);

      armor.system.equipped = true;

      assert.equal(system.defense, base + 2);

      armor.system.defenseBonus = 4;

      assert.equal(system.defense, base + 4);

      armor.system.equipped = false;

      assert.equal(system.defense, base);

      armor.system.equipped = true;

      assert.equal(system.defense, base + 4);

      actor.items.contents.splice(0, 1);

      assert.equal(system.defense, base);
    });

    it(`ne cumule pas plusieurs fois les bonus pour ${Model.name}`, () => {
      const { system, updates } = createActor(Model, {
        defenseAdjustment: 1,
        items: [createArmor(3)],
      });

      const expected = system.baseDefense + 4;

      for (let index = 0; index < 5; index++) {
        system.prepareDerivedData();

        assert.equal(system.defense, expected);
      }

      assert.deepEqual(updates, []);
    });

    it(`recalcule l'ajustement pour ${Model.name}`, () => {
      const { system } = createActor(Model);

      const base = system.baseDefense;

      system.defenseAdjustment = 3;

      assert.equal(system.defense, base + 3);

      system.defenseAdjustment = 0;

      assert.equal(system.defense, base);
    });
  }

  it("conserve les protections de deux acteurs indépendantes", () => {
    const first = createActor(NPCData, {
      items: [createArmor(2)],
    });

    const second = createActor(NPCData, {
      items: [createArmor(2)],
    });

    first.actor.items.contents[0].system.equipped = false;

    assert.equal(first.system.defense, 12);
    assert.equal(second.system.defense, 14);
  });
});
