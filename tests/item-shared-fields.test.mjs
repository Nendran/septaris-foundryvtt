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

globalThis.foundry = {
  data: {
    fields: {
      HTMLField: MockHTMLField,
      NumberField: MockNumberField,
      BooleanField: MockBooleanField,
    },
  },
};

const {
  defineSharedSchema,
  definePhysicalItemSchema,
  defineEquipableItemSchema,
} = await import("../scripts/data/item/shared-fields.js");

describe("Item — Schéma commun", () => {
  it("contient uniquement la description", () => {
    const schema = defineSharedSchema();

    assert.deepEqual(Object.keys(schema), ["description"]);
  });

  it("utilise un HTMLField pour la description", () => {
    const schema = defineSharedSchema();

    assert.ok(schema.description instanceof MockHTMLField);
  });

  it("définit correctement les contraintes de description", () => {
    const schema = defineSharedSchema();

    assert.deepEqual(schema.description.options, {
      required: true,
      nullable: false,
      initial: "",
    });
  });
});

describe("Item — Schéma physique", () => {
  it("contient les champs communs et physiques", () => {
    const schema = definePhysicalItemSchema();

    assert.deepEqual(Object.keys(schema).sort(), [
      "description",
      "quantity",
      "weight",
    ]);
  });

  it("conserve la définition commune de description", () => {
    const shared = defineSharedSchema();
    const physical = definePhysicalItemSchema();

    assert.ok(physical.description instanceof MockHTMLField);

    assert.deepEqual(physical.description.options, shared.description.options);
  });

  it("utilise un NumberField pour le poids", () => {
    const schema = definePhysicalItemSchema();

    assert.ok(schema.weight instanceof MockNumberField);
  });

  it("autorise un poids décimal positif ou nul", () => {
    const schema = definePhysicalItemSchema();

    assert.deepEqual(schema.weight.options, {
      required: true,
      nullable: false,
      integer: false,
      min: 0,
      initial: 0,
    });
  });

  it("utilise un NumberField pour la quantité", () => {
    const schema = definePhysicalItemSchema();

    assert.ok(schema.quantity instanceof MockNumberField);
  });

  it("autorise une quantité entière positive ou nulle", () => {
    const schema = definePhysicalItemSchema();

    assert.deepEqual(schema.quantity.options, {
      required: true,
      nullable: false,
      integer: true,
      min: 0,
      initial: 1,
    });
  });

  it("autorise les consommables épuisés", () => {
    const schema = definePhysicalItemSchema();

    assert.equal(schema.quantity.options.min, 0);
  });

  it("ne possède pas de champ equipped", () => {
    const schema = definePhysicalItemSchema();

    assert.ok(!Object.hasOwn(schema, "equipped"));
  });
});

describe("Item — Schéma équipable", () => {
  it("contient les champs physiques et équipables", () => {
    const schema = defineEquipableItemSchema();

    assert.deepEqual(Object.keys(schema).sort(), [
      "description",
      "equipped",
      "quantity",
      "weight",
    ]);
  });

  it("conserve les définitions du schéma physique", () => {
    const physical = definePhysicalItemSchema();
    const equipable = defineEquipableItemSchema();

    for (const key of Object.keys(physical)) {
      assert.equal(equipable[key].constructor, physical[key].constructor);

      assert.deepEqual(equipable[key].options, physical[key].options);
    }
  });

  it("utilise un BooleanField pour equipped", () => {
    const schema = defineEquipableItemSchema();

    assert.ok(schema.equipped instanceof MockBooleanField);
  });

  it("crée les objets non équipés par défaut", () => {
    const schema = defineEquipableItemSchema();

    assert.deepEqual(schema.equipped.options, {
      required: true,
      nullable: false,
      initial: false,
    });
  });
});

describe("Item — Indépendance des schémas", () => {
  const schemas = {
    commun: defineSharedSchema,
    physique: definePhysicalItemSchema,
    équipable: defineEquipableItemSchema,
  };

  for (const [name, defineSchema] of Object.entries(schemas)) {
    it(`crée une nouvelle instance du schéma ${name}`, () => {
      const first = defineSchema();
      const second = defineSchema();

      assert.notStrictEqual(first, second);
      assert.deepEqual(first, second);
    });

    it(`crée de nouveaux champs pour le schéma ${name}`, () => {
      const first = defineSchema();
      const second = defineSchema();

      for (const key of Object.keys(first)) {
        assert.notStrictEqual(
          first[key],
          second[key],
          `Le champ ${key} est partagé entre deux schémas`,
        );
      }
    });
  }

  it("ne partage aucun champ entre les familles de schémas", () => {
    const shared = defineSharedSchema();
    const physical = definePhysicalItemSchema();
    const equipable = defineEquipableItemSchema();

    assert.notStrictEqual(shared.description, physical.description);

    assert.notStrictEqual(physical.description, equipable.description);

    assert.notStrictEqual(shared.description, equipable.description);

    assert.notStrictEqual(physical.weight, equipable.weight);
    assert.notStrictEqual(physical.quantity, equipable.quantity);
  });
});
