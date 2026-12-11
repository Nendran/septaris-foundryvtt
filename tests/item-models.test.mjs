import assert from "node:assert/strict";
import { describe, it } from "node:test";

class MockField {
  constructor(options = {}) {
    this.options = options;
  }
}

class MockHTMLField extends MockField {}
class MockNumberField extends MockField {}
class MockBooleanField extends MockField {}
class MockStringField extends MockField {}
// biome-ignore lint/complexity/noStaticOnlyClass: Mock of Foundry's TypeDataModel inheritance.
class MockTypeDataModel {
  static validateJoint() {}

  static migrateData(source) {
    return source;
  }
}
globalThis.foundry = {
  abstract: {
    TypeDataModel: MockTypeDataModel,
  },
  data: {
    fields: {
      HTMLField: MockHTMLField,
      NumberField: MockNumberField,
      BooleanField: MockBooleanField,
      StringField: MockStringField,
    },
  },
};

const { WeaponData } = await import("../scripts/data/item/weapon.js");
const { ArmorData } = await import("../scripts/data/item/armor.js");
const { EquipmentData } = await import("../scripts/data/item/equipment.js");
const { ConsumableData } = await import("../scripts/data/item/consumable.js");
const { AbilityData } = await import("../scripts/data/item/ability.js");
const { ActionData } = await import("../scripts/data/item/action.js");

// --------------------------------------------------
// Définition des champs attendus
// --------------------------------------------------

function htmlField() {
  return {
    field: MockHTMLField,
    options: {
      required: true,
      nullable: false,
      initial: "",
    },
  };
}

function numberField(options) {
  return {
    field: MockNumberField,
    options: {
      required: true,
      nullable: false,
      ...options,
    },
  };
}

function booleanField(initial) {
  return {
    field: MockBooleanField,
    options: {
      required: true,
      nullable: false,
      initial,
    },
  };
}

function stringField(initial, choices) {
  return {
    field: MockStringField,
    options: {
      required: true,
      nullable: false,
      initial,
      choices,
    },
  };
}

function descriptiveField() {
  return {
    field: MockStringField,
    options: {
      required: true,
      nullable: false,
      initial: "",
    },
  };
}

const actionTypes = ["none", "major", "minor", "movement", "reaction"];

const sharedFields = {
  description: htmlField(),
};

const physicalFields = {
  ...sharedFields,

  weight: numberField({
    integer: false,
    min: 0,
    initial: 0,
  }),

  quantity: numberField({
    integer: true,
    min: 0,
    initial: 1,
  }),
};

const equipableFields = {
  ...physicalFields,
  equipped: booleanField(false),
};

const fixedQuantity = numberField({
  integer: true,
  min: 1,
  max: 1,
  initial: 1,
});

// --------------------------------------------------
// Contrats des six modèles
// --------------------------------------------------

const models = [
  {
    name: "WeaponData",
    model: WeaponData,
    fields: {
      ...equipableFields,

      quantity: fixedQuantity,

      damage: numberField({
        integer: true,
        min: 0,
        initial: 0,
      }),

      weaponType: stringField("manufactured", ["manufactured", "natural"]),

      attackType: stringField("melee", ["melee", "ranged", "both"]),

      range: numberField({
        nullable: true,
        min: 0,
        initial: null,
      }),

      handedness: numberField({
        initial: 1,
        choices: [0, 1, 2],
      }),

      properties: htmlField(),
    },
  },

  {
    name: "ArmorData",
    model: ArmorData,
    fields: {
      ...equipableFields,

      quantity: fixedQuantity,

      defenseBonus: numberField({
        integer: true,
        min: 0,
        initial: 0,
      }),

      armorType: stringField("armor", ["armor", "shield", "other"]),

      properties: htmlField(),
    },
  },

  {
    name: "EquipmentData",
    model: EquipmentData,
    fields: {
      ...equipableFields,
    },
  },

  {
    name: "ConsumableData",
    model: ConsumableData,
    fields: {
      ...physicalFields,

      effect: htmlField(),

      actionType: stringField("none", actionTypes),
    },
  },

  {
    name: "AbilityData",
    model: AbilityData,
    fields: {
      ...sharedFields,

      requirements: htmlField(),
      unlockCondition: descriptiveField(),

      cost: numberField({
        nullable: true,
        integer: true,
        min: 0,
        initial: null,
      }),

      visibility: stringField("unspecified", [
        "unspecified",
        "public",
        "private",
      ]),

      rarity: stringField("unspecified", [
        "unspecified",
        "common",
        "rare",
        "epic",
        "unique",
      ]),

      activation: stringField("passive", ["passive", "active", "reaction"]),

      actionType: stringField("none", actionTypes),

      trigger: descriptiveField(),
      usageCost: descriptiveField(),
      frequency: descriptiveField(),

      condition: htmlField(),
      effect: htmlField(),

      target: descriptiveField(),
      effectRange: descriptiveField(),
      area: descriptiveField(),
      duration: descriptiveField(),
      specialResolution: descriptiveField(),
      marginInteraction: descriptiveField(),
      stackingExceptions: descriptiveField(),
    },
  },

  {
    name: "ActionData",
    model: ActionData,
    fields: {
      ...sharedFields,

      actionType: stringField("major", actionTypes),

      resolution: stringField("none", ["none", "test", "attack"]),

      condition: htmlField(),

      effect: htmlField(),
    },
  },
];

// --------------------------------------------------
// Tests paramétrés
// --------------------------------------------------

for (const { name, model, fields } of models) {
  describe(`Item — ${name}`, () => {
    it("hérite de TypeDataModel", () => {
      assert.ok(model.prototype instanceof MockTypeDataModel);
    });

    it("contient exactement les champs attendus", () => {
      const schema = model.defineSchema();

      assert.deepEqual(Object.keys(schema).sort(), Object.keys(fields).sort());
    });

    for (const [key, expected] of Object.entries(fields)) {
      it(`configure correctement le champ ${key}`, () => {
        const schema = model.defineSchema();
        const field = schema[key];

        assert.ok(
          field instanceof expected.field,
          `Type de champ incorrect pour ${key}`,
        );

        for (const [option, value] of Object.entries(expected.options)) {
          if (option === "choices") {
            assert.deepEqual(
              [...field.options.choices].sort(),
              [...value].sort(),
              `Choix incorrects pour ${key}`,
            );

            continue;
          }

          assert.deepEqual(
            field.options[option],
            value,
            `Option ${option} incorrecte pour ${key}`,
          );
        }
      });
    }

    it("crée des schémas et des champs indépendants", () => {
      const first = model.defineSchema();
      const second = model.defineSchema();

      assert.notStrictEqual(first, second);

      assert.deepEqual(first, second);

      for (const key of Object.keys(first)) {
        assert.notStrictEqual(
          first[key],
          second[key],
          `Le champ ${key} est partagé entre deux schémas`,
        );
      }
    });
  });
}

// --------------------------------------------------
// Contraintes particulières
// --------------------------------------------------

describe("Item — Contraintes intermodèles", () => {
  it("impose une quantité fixe aux armes et protections", () => {
    for (const model of [WeaponData, ArmorData]) {
      const { quantity } = model.defineSchema();

      assert.equal(quantity.options.min, 1);
      assert.equal(quantity.options.max, 1);
      assert.equal(quantity.options.initial, 1);
    }
  });

  it("autorise une quantité nulle aux équipements et consommables", () => {
    for (const model of [EquipmentData, ConsumableData]) {
      const { quantity } = model.defineSchema();

      assert.equal(quantity.options.min, 0);
      assert.equal(quantity.options.max, undefined);
    }
  });

  it("réserve equipped aux objets équipables", () => {
    for (const model of [WeaponData, ArmorData, EquipmentData]) {
      assert.ok(Object.hasOwn(model.defineSchema(), "equipped"));
    }

    for (const model of [ConsumableData, AbilityData, ActionData]) {
      assert.ok(!Object.hasOwn(model.defineSchema(), "equipped"));
    }
  });

  it("ne donne pas de poids ni de quantité aux capacités", () => {
    for (const model of [AbilityData, ActionData]) {
      const schema = model.defineSchema();

      assert.ok(!Object.hasOwn(schema, "weight"));
      assert.ok(!Object.hasOwn(schema, "quantity"));
    }
  });

  it("autorise une portée non renseignée", () => {
    const { range } = WeaponData.defineSchema();

    assert.equal(range.options.nullable, true);
    assert.equal(range.options.initial, null);
  });

  it("ne contraint pas la portée à un entier", () => {
    const { range } = WeaponData.defineSchema();

    assert.notEqual(range.options.integer, true);
  });

  it("distingue un coût d'aptitude non renseigné d'un coût nul", () => {
    const { cost } = AbilityData.defineSchema();

    assert.equal(cost.options.nullable, true);
    assert.equal(cost.options.initial, null);
    assert.equal(cost.options.min, 0);
  });

  it("attribue une action majeure par défaut uniquement aux actions", () => {
    assert.equal(ActionData.defineSchema().actionType.options.initial, "major");

    assert.equal(
      ConsumableData.defineSchema().actionType.options.initial,
      "none",
    );

    assert.equal(AbilityData.defineSchema().actionType.options.initial, "none");
  });

  it("ne partage pas les champs entre différents modèles", () => {
    const schemas = models.map(({ model }) => model.defineSchema());

    const descriptions = schemas.map((schema) => schema.description);

    assert.equal(new Set(descriptions).size, models.length);
  });
});

describe("Item — Validation conjointe de l'équipement", () => {
  it("accepte un équipement individuel équipé", () => {
    assert.doesNotThrow(() => {
      EquipmentData.validateJoint({
        quantity: 1,
        equipped: true,
      });
    });
  });

  it("refuse un équipement empilé équipé", () => {
    assert.throws(() => {
      EquipmentData.validateJoint({
        quantity: 3,
        equipped: true,
      });
    }, /quantité égale à 1/);
  });

  it("refuse un équipement épuisé équipé", () => {
    assert.throws(() => {
      EquipmentData.validateJoint({
        quantity: 0,
        equipped: true,
      });
    }, /quantité égale à 1/);
  });

  it("accepte les quantités multiples non équipées", () => {
    assert.doesNotThrow(() => {
      EquipmentData.validateJoint({
        quantity: 3,
        equipped: false,
      });
    });
  });

  it("accepte un équipement épuisé non équipé", () => {
    assert.doesNotThrow(() => {
      EquipmentData.validateJoint({
        quantity: 0,
        equipped: false,
      });
    });
  });

  it("accepte une arme manufacturée équipée", () => {
    assert.doesNotThrow(() => {
      WeaponData.validateJoint({
        weaponType: "manufactured",
        quantity: 1,
        equipped: true,
      });
    });
  });

  it("accepte une arme manufacturée non équipée", () => {
    assert.doesNotThrow(() => {
      WeaponData.validateJoint({
        weaponType: "manufactured",
        quantity: 1,
        equipped: false,
      });
    });
  });

  it("refuse une arme naturelle équipée", () => {
    assert.throws(() => {
      WeaponData.validateJoint({
        weaponType: "natural",
        quantity: 1,
        equipped: true,
      });
    }, /arme naturelle/);
  });

  it("accepte une arme naturelle non équipée", () => {
    assert.doesNotThrow(() => {
      WeaponData.validateJoint({
        weaponType: "natural",
        quantity: 1,
        equipped: false,
      });
    });
  });
});

describe("Item — Migration des aptitudes", () => {
  it("convertit une ancienne aptitude de réaction", () => {
    const source = {
      activation: "active",
      actionType: "reaction",
      cost: 8,
      condition: "<p>Condition.</p>",
      effect: "<p>Effet.</p>",
    };

    const migrated = AbilityData.migrateData(source);

    assert.deepEqual(migrated, {
      activation: "reaction",
      actionType: "reaction",
      cost: 8,
      condition: "<p>Condition.</p>",
      effect: "<p>Effet.</p>",
    });
  });

  it("conserve une aptitude active compatible", () => {
    const source = {
      activation: "active",
      actionType: "major",
      cost: 12,
    };

    const original = structuredClone(source);

    assert.deepEqual(AbilityData.migrateData(source), original);
  });

  it("neutralise une ressource d'action sur une aptitude passive", () => {
    const migrated = AbilityData.migrateData({
      activation: "passive",
      actionType: "minor",
    });

    assert.equal(migrated.actionType, "none");
  });

  it("associe la réaction au nouveau mode réaction", () => {
    const migrated = AbilityData.migrateData({
      activation: "reaction",
    });

    assert.equal(migrated.actionType, "reaction");
  });

  it("ne transforme pas deux fois une aptitude migrée", () => {
    const source = {
      activation: "active",
      actionType: "reaction",
    };

    const first = AbilityData.migrateData(source);
    const expected = structuredClone(first);

    const second = AbilityData.migrateData(first);

    assert.deepEqual(second, expected);
  });
});

describe("Item — Cohérence des aptitudes", () => {
  for (const [activation, actionType] of [
    ["passive", "none"],
    ["active", "none"],
    ["active", "major"],
    ["active", "minor"],
    ["active", "movement"],
    ["reaction", "reaction"],
  ]) {
    it(`accepte ${activation} avec ${actionType}`, () => {
      assert.doesNotThrow(() => {
        AbilityData.validateJoint({
          activation,
          actionType,
        });
      });
    });
  }

  for (const [activation, actionType] of [
    ["passive", "major"],
    ["passive", "minor"],
    ["passive", "movement"],
    ["passive", "reaction"],
    ["active", "reaction"],
    ["reaction", "none"],
    ["reaction", "major"],
  ]) {
    it(`refuse ${activation} avec ${actionType}`, () => {
      assert.throws(() => {
        AbilityData.validateJoint({
          activation,
          actionType,
        });
      }, /Ressource d'action incompatible/);
    });
  }
});
