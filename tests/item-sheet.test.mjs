import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

// --------------------------------------------------
// Mocks FoundryVTT
// --------------------------------------------------

class MockItemSheetV2 {
  async _prepareContext() {
    return {
      nativeContext: true,
    };
  }

  _prepareSubmitData(_event, _form, formData) {
    return Object.fromEntries(formData);
  }
}

class MockHTMLInputElement {
  constructor(value, disabled = false) {
    this.value = value;
    this.disabled = disabled;
  }
}

globalThis.HTMLInputElement = MockHTMLInputElement;

const enrichCalls = [];

globalThis.foundry = {
  applications: {
    api: {
      HandlebarsApplicationMixin: (Base) => Base,
    },

    sheets: {
      ItemSheetV2: MockItemSheetV2,
    },

    ux: {
      TextEditor: {
        async enrichHTML(value, options) {
          enrichCalls.push({
            value,
            options,
          });

          return `<enriched>${value}</enriched>`;
        },
      },
    },
  },
};

const { SeptarisItemSheet } = await import("../scripts/sheets/item-sheet.js");

const manifest = JSON.parse(
  readFileSync(new URL("../system.json", import.meta.url), "utf8"),
);

const translations = JSON.parse(
  readFileSync(new URL("../lang/fr.json", import.meta.url), "utf8"),
);

const templatePath = "systems/septaris/templates/items";

// --------------------------------------------------
// Contrats des fiches
// --------------------------------------------------

const contracts = {
  weapon: {
    label: "TYPES.Item.weapon",
    htmlFields: ["description", "properties"],
    fields: [
      "weaponType",
      "attackType",
      "damage",
      "range",
      "handedness",
      "weight",
    ],
  },

  armor: {
    label: "TYPES.Item.armor",
    htmlFields: ["description", "properties"],
    fields: ["armorType", "defenseBonus", "weight"],
  },

  equipment: {
    label: "TYPES.Item.equipment",
    htmlFields: ["description"],
    fields: ["quantity", "weight"],
  },

  consumable: {
    label: "TYPES.Item.consumable",
    htmlFields: ["description", "effect"],
    fields: ["quantity", "weight", "actionType"],
  },

  ability: {
    label: "TYPES.Item.ability",
    htmlFields: ["description", "requirements", "condition", "effect"],
    fields: ["cost", "activation", "actionType"],
  },

  action: {
    label: "TYPES.Item.action",
    htmlFields: ["description", "condition", "effect"],
    fields: ["actionType", "resolution"],
  },
};

// --------------------------------------------------
// Helpers
// --------------------------------------------------

function createSheet(
  type,
  system = {},
  { editable = true, isOwner = true } = {},
) {
  const sheet = new SeptarisItemSheet();

  const item = {
    type,
    name: "Item de test",
    img: "icons/svg/item-bag.svg",
    uuid: "Item.test",
    isOwner,

    toObject() {
      return {
        system: structuredClone(system),
      };
    },
  };

  sheet.document = item;
  sheet.isEditable = editable;

  return { sheet, item };
}

function readTemplate(name) {
  return readFileSync(
    new URL(`../templates/items/${name}.hbs`, import.meta.url),
    "utf8",
  );
}

function createForm(inputs = {}) {
  return {
    elements: {
      namedItem(name) {
        return inputs[name] ?? null;
      },
    },
  };
}

// --------------------------------------------------
// Configuration générale
// --------------------------------------------------

describe("Item — Configuration de la fiche", () => {
  it("hérite de ItemSheetV2", () => {
    assert.ok(SeptarisItemSheet.prototype instanceof MockItemSheetV2);
  });

  it("utilise un formulaire avec sauvegarde automatique", () => {
    const options = SeptarisItemSheet.DEFAULT_OPTIONS;

    assert.equal(options.tag, "form");
    assert.equal(options.form.submitOnChange, true);
    assert.equal(options.form.closeOnSubmit, false);
    assert.equal(options.window.resizable, true);
    assert.ok(options.classes.includes("septaris-item"));
  });

  it("charge tous les templates nécessaires", () => {
    const part = SeptarisItemSheet.PARTS.form;

    assert.equal(part.template, `${templatePath}/item-sheet.hbs`);

    const expected = [
      `${templatePath}/item-header.hbs`,
      `${templatePath}/item-rich-text.hbs`,
      `${templatePath}/equipment-state.hbs`,
      ...Object.keys(contracts).map((type) => `${templatePath}/${type}.hbs`),
    ];

    assert.deepEqual([...part.templates].sort(), expected.sort());

    for (const name of [
      "item-sheet",
      "item-header",
      "item-rich-text",
      "equipment-state",
      ...Object.keys(contracts),
    ]) {
      assert.ok(readTemplate(name).length > 0);
    }
  });

  it("déclare la feuille de style dans le manifeste", () => {
    assert.ok(manifest.styles.includes("styles/item-sheet.css"));
  });
});

// --------------------------------------------------
// Tests des six types d'Item
// --------------------------------------------------

for (const [type, contract] of Object.entries(contracts)) {
  describe(`Item — Fiche ${type}`, () => {
    it("prépare le contexte et sélectionne le bon template", async () => {
      const system = {
        description: "Description de test",
      };

      const { sheet, item } = createSheet(type, system);

      const context = await sheet._prepareContext({});

      assert.equal(context.nativeContext, true);
      assert.equal(context.item, item);
      assert.deepEqual(context.system, system);
      assert.equal(context.itemType, type);
      assert.equal(context.editable, true);

      assert.equal(context.bodyTemplate, `${templatePath}/${type}.hbs`);

      assert.equal(context.typeLabel, contract.label);

      assert.equal(context.typeLabel, manifest.documentTypes.Item[type].label);

      assert.ok(Object.hasOwn(translations, context.typeLabel));
    });

    it("enrichit exactement les champs HTML du manifeste", async () => {
      const system = Object.fromEntries(
        contract.htmlFields.map((field) => [field, `<p>${field}</p>`]),
      );

      const { sheet, item } = createSheet(type, system);

      enrichCalls.length = 0;

      const context = await sheet._prepareContext({});

      assert.deepEqual(
        Object.keys(context.enriched).sort(),
        [...contract.htmlFields].sort(),
      );

      assert.deepEqual(
        Object.keys(context.enriched).sort(),
        [...manifest.documentTypes.Item[type].htmlFields].sort(),
      );

      for (const field of contract.htmlFields) {
        assert.equal(
          context.enriched[field],
          `<enriched>${system[field]}</enriched>`,
        );
      }

      assert.equal(enrichCalls.length, contract.htmlFields.length);

      for (const call of enrichCalls) {
        assert.equal(call.options.secrets, true);
        assert.equal(call.options.relativeTo, item);
      }
    });

    it("respecte la consultation sans droit de modification", async () => {
      const { sheet } = createSheet(
        type,
        {},
        {
          editable: false,
          isOwner: false,
        },
      );

      enrichCalls.length = 0;

      const context = await sheet._prepareContext({});

      assert.equal(context.editable, false);

      assert.equal(enrichCalls.length, contract.htmlFields.length);

      for (const call of enrichCalls) {
        assert.equal(call.options.secrets, false);
      }
    });

    it("contient exactement les champs attendus dans le template", () => {
      const template = readTemplate(type);

      const fields = [...template.matchAll(/\bname="system\.([^"]+)"/g)].map(
        (match) => match[1],
      );

      const htmlFields = [
        ...template.matchAll(/\bfieldName="system\.([^"]+)"/g),
      ].map((match) => match[1]);

      assert.deepEqual(fields.sort(), [...contract.fields].sort());

      assert.deepEqual(htmlFields.sort(), [...contract.htmlFields].sort());
    });
  });
}

// --------------------------------------------------
// Préparation des données
// --------------------------------------------------

describe("Item — Contexte de rendu", () => {
  it("refuse un type d'Item inconnu", async () => {
    const { sheet } = createSheet("unknown");

    await assert.rejects(
      () => sheet._prepareContext({}),
      /Type d'Item non supporté/,
    );
  });

  it("utilise une chaîne vide pour les champs HTML absents", async () => {
    const { sheet } = createSheet("ability");

    const context = await sheet._prepareContext({});

    for (const field of contracts.ability.htmlFields) {
      assert.equal(context.enriched[field], "<enriched></enriched>");
    }
  });

  it("conserve le nombre de mains égal à zéro", async () => {
    const { sheet } = createSheet("weapon", {
      handedness: 0,
    });

    const context = await sheet._prepareContext({});

    assert.equal(context.selectedHandedness, "0");
  });

  it("construit toutes les listes de choix attendues", async () => {
    const { sheet } = createSheet("weapon");

    const context = await sheet._prepareContext({});

    const expected = {
      weaponType: ["manufactured", "natural"],
      attackType: ["melee", "ranged", "both"],
      handedness: ["0", "1", "2"],
      armorType: ["armor", "shield", "other"],
      activation: ["passive", "active"],
      actionType: ["none", "major", "minor", "movement", "reaction"],
      resolution: ["none", "test", "attack"],
    };

    for (const [name, values] of Object.entries(expected)) {
      assert.deepEqual(
        Object.keys(context.choices[name]).sort(),
        [...values].sort(),
      );
    }
  });

  it("dispose d'une traduction pour chaque choix", async () => {
    const { sheet } = createSheet("weapon");

    const context = await sheet._prepareContext({});

    for (const choices of Object.values(context.choices)) {
      for (const key of Object.values(choices)) {
        assert.ok(
          Object.hasOwn(translations, key),
          `Traduction manquante : ${key}`,
        );

        assert.ok(translations[key].trim().length > 0);
      }
    }
  });
});

// --------------------------------------------------
// Soumission des formulaires
// --------------------------------------------------

describe("Item — Valeurs numériques nullables", () => {
  for (const [type, field] of [
    ["weapon", "system.range"],
    ["ability", "system.cost"],
  ]) {
    it(`convertit un champ ${field} vide en null`, () => {
      const { sheet } = createSheet(type);

      const form = createForm({
        [field]: new MockHTMLInputElement(""),
      });

      const formData = new Map([
        [field, ""],
        ["name", "Item de test"],
      ]);

      const result = sheet._prepareSubmitData({}, form, formData);

      assert.equal(result[field], null);
      assert.equal(result.name, "Item de test");
    });

    it(`conserve la valeur zéro pour ${field}`, () => {
      const { sheet } = createSheet(type);

      const form = createForm({
        [field]: new MockHTMLInputElement("0"),
      });

      const formData = new Map([[field, 0]]);

      const result = sheet._prepareSubmitData({}, form, formData);

      assert.equal(result[field], 0);
    });

    it(`conserve une valeur positive pour ${field}`, () => {
      const { sheet } = createSheet(type);

      const value = type === "weapon" ? 1.5 : 8;

      const form = createForm({
        [field]: new MockHTMLInputElement(String(value)),
      });

      const formData = new Map([[field, value]]);

      const result = sheet._prepareSubmitData({}, form, formData);

      assert.equal(result[field], value);
    });

    it(`ignore le champ ${field} lorsqu'il est désactivé`, () => {
      const { sheet } = createSheet(type);

      const form = createForm({
        [field]: new MockHTMLInputElement("", true),
      });

      const formData = new Map();

      const result = sheet._prepareSubmitData({}, form, formData);

      assert.ok(!Object.hasOwn(result, field));
    });
  }

  it("ne crée pas de champs absents du formulaire", () => {
    const { sheet } = createSheet("equipment");

    const formData = new Map([
      ["system.quantity", 2],
      ["system.weight", 1.5],
    ]);

    const result = sheet._prepareSubmitData({}, createForm(), formData);

    assert.deepEqual(result, {
      "system.quantity": 2,
      "system.weight": 1.5,
    });
  });

  it("ignore les éléments qui ne sont pas des inputs", () => {
    const { sheet } = createSheet("weapon");

    const form = createForm({
      "system.range": {
        value: "",
      },
    });

    const result = sheet._prepareSubmitData({}, form, new Map());

    assert.ok(!Object.hasOwn(result, "system.range"));
  });
});

// --------------------------------------------------
// Templates communs et permissions
// --------------------------------------------------

describe("Item — Templates communs", () => {
  it("assemble l'en-tête et le corps dynamique", () => {
    const template = readTemplate("item-sheet");

    assert.ok(template.includes("item-header.hbs"));
    assert.ok(template.includes("bodyTemplate"));
    assert.ok(!template.includes("<form"));
  });

  it("désactive les propriétés en lecture seule", () => {
    const template = readTemplate("item-sheet");

    assert.ok(template.includes("{{#unless editable}}disabled{{/unless}}"));
  });

  it("permet de modifier le nom et l'image", () => {
    const template = readTemplate("item-header");

    assert.ok(template.includes('name="name"'));
    assert.ok(template.includes('data-edit="img"'));
    assert.ok(template.includes('data-action="editImage"'));
  });

  it("utilise ProseMirror uniquement en mode éditable", () => {
    const template = readTemplate("item-rich-text");

    assert.match(
      template,
      /\{\{#if editable\}\}[\s\S]*<prose-mirror[\s\S]*\{\{else\}\}[\s\S]*\{\{\{enriched\}\}\}/,
    );

    assert.ok(template.includes('name="{{fieldName}}"'));
    assert.ok(template.includes('value="{{value}}"'));
  });
});
