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

  _attachPartListeners() {}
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

    fields: [
      "cost",
      "visibility",
      "rarity",
      "unlockCondition",
      "activation",
      "actionType",
      "trigger",
      "usageCost",
      "frequency",
      "target",
      "effectRange",
      "area",
      "duration",
      "specialResolution",
      "marginInteraction",
      "stackingExceptions",
    ],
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
      activation: ["passive", "active", "reaction"],

      visibility: ["unspecified", "public", "private"],

      rarity: ["unspecified", "common", "rare", "epic", "unique"],

      abilityActionType: ["none"],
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

describe("Item — Changement de catégorie d'arme", () => {
  for (const [previous, next] of [
    ["manufactured", "natural"],
    ["natural", "manufactured"],
  ]) {
    it(`réinitialise l'équipement lors du passage de ${previous} vers ${next}`, () => {
      const { sheet } = createSheet("weapon", {
        weaponType: previous,
        equipped: previous === "manufactured",
      });

      const formData = new Map([["system.weaponType", next]]);

      const result = sheet._prepareSubmitData({}, createForm(), formData);

      assert.equal(result["system.weaponType"], next);

      assert.equal(result["system.equipped"], false);
    });
  }

  it("conserve l'équipement si la catégorie est inchangée", () => {
    const { sheet } = createSheet("weapon", {
      weaponType: "manufactured",
      equipped: true,
    });

    const formData = new Map([
      ["system.weaponType", "manufactured"],
      ["system.damage", 5],
    ]);

    const result = sheet._prepareSubmitData({}, createForm(), formData);

    assert.ok(!Object.hasOwn(result, "system.equipped"));
  });

  it("ignore une catégorie absente ou inconnue", () => {
    const { sheet } = createSheet("weapon", {
      weaponType: "manufactured",
      equipped: true,
    });

    for (const formData of [
      new Map(),
      new Map([["system.weaponType", "invalid"]]),
    ]) {
      const result = sheet._prepareSubmitData({}, createForm(), formData);

      assert.ok(!Object.hasOwn(result, "system.equipped"));
    }
  });
});

// --------------------------------------------------
// Mocks complémentaires
// --------------------------------------------------

class MockEquipmentActor {
  constructor(item, isOwner = true) {
    this.uuid = "Actor.test";
    this.isOwner = isOwner;

    this.items = new Map([[item.id, item]]);
  }
}

globalThis.foundry.documents = {
  Actor: MockEquipmentActor,
};

const equipmentNotifications = [];

globalThis.ui = {
  notifications: {
    warn(message, options) {
      equipmentNotifications.push({
        message,
        options,
      });
    },

    error(message, options) {
      equipmentNotifications.push({
        message,
        options,
      });
    },
  },
};

function createEmbeddedSheet({
  type = "equipment",
  system = {
    quantity: 1,
    equipped: false,
  },
  editable = true,
  isOwner = true,
} = {}) {
  equipmentNotifications.length = 0;

  const { sheet, item } = createSheet(type, system, {
    editable,
    isOwner,
  });

  item.id = "item-test";
  item.uuid = `Actor.test.Item.${item.id}`;

  item.parent = new MockEquipmentActor(item, isOwner);

  const updates = [];

  item.update = async (data) => {
    updates.push(structuredClone(data));

    system.equipped = data["system.equipped"];

    return item;
  };

  return {
    sheet,
    item,
    system,
    updates,
  };
}

function attachEquipmentButton(sheet) {
  const listeners = new Map();

  const button = {
    disabled: false,

    addEventListener(type, callback) {
      listeners.set(type, callback);
    },
  };

  const htmlElement = {
    querySelector(selector) {
      assert.equal(selector, "[data-item-equipment-toggle]");

      return button;
    },
  };

  sheet._attachPartListeners("form", htmlElement, {});

  return {
    button,

    async click() {
      await listeners.get("click")?.({
        preventDefault() {},
      });
    },
  };
}

// --------------------------------------------------
// Équipement depuis une fiche Item
// --------------------------------------------------

describe("Item — Commandes d'équipement", () => {
  it("affiche les commandes d'un Item intégré équipable", async () => {
    const { sheet } = createEmbeddedSheet();

    const context = await sheet._prepareContext({});

    assert.equal(context.equipment.show, true);

    assert.equal(context.equipment.canManage, true);

    assert.equal(context.equipment.canToggleEquipment, true);
  });

  it("masque les commandes d'un Item mondial", async () => {
    const { sheet } = createSheet("equipment", {
      quantity: 1,
      equipped: false,
    });

    const context = await sheet._prepareContext({});

    assert.equal(context.equipment.show, false);
  });

  it("masque les commandes d'une arme naturelle", async () => {
    const { sheet } = createEmbeddedSheet({
      type: "weapon",

      system: {
        weaponType: "natural",
        quantity: 1,
        equipped: false,
      },
    });

    const context = await sheet._prepareContext({});

    assert.equal(context.equipment.show, false);
  });

  it("équipe puis déséquipe l'Item", async () => {
    const { sheet, system, updates } = createEmbeddedSheet();

    const control = attachEquipmentButton(sheet);

    await control.click();

    assert.equal(system.equipped, true);
    assert.equal(control.button.disabled, false);

    await control.click();

    assert.equal(system.equipped, false);

    assert.deepEqual(updates, [
      { "system.equipped": true },
      { "system.equipped": false },
    ]);
  });

  it("ignore un bouton désactivé", async () => {
    const { sheet, updates } = createEmbeddedSheet();

    const control = attachEquipmentButton(sheet);

    control.button.disabled = true;

    await control.click();

    assert.deepEqual(updates, []);
  });

  it("interdit les modifications en lecture seule", async () => {
    const { sheet, updates } = createEmbeddedSheet({
      editable: false,
    });

    await attachEquipmentButton(sheet).click();

    assert.deepEqual(updates, []);
  });

  it("refuse les équipements empilés", async () => {
    const { sheet, updates } = createEmbeddedSheet({
      system: {
        quantity: 3,
        equipped: false,
      },
    });

    const control = attachEquipmentButton(sheet);

    await control.click();

    assert.deepEqual(updates, []);

    assert.equal(
      equipmentNotifications[0].message,
      "SEPTARIS.Equipment.Error.invalidQuantity",
    );

    assert.equal(control.button.disabled, false);
  });

  it("réactive le bouton après une exception", async () => {
    const { sheet, item } = createEmbeddedSheet();

    item.update = async () => {
      throw new Error("Échec simulé");
    };

    const control = attachEquipmentButton(sheet);

    const originalConsoleError = console.error;

    try {
      console.error = () => {};

      await control.click();
    } finally {
      console.error = originalConsoleError;
    }

    assert.equal(control.button.disabled, false);

    assert.equal(
      equipmentNotifications[0].message,
      "SEPTARIS.Inventory.OperationFailed",
    );
  });

  it("ignore un rendu sans bouton d'équipement", () => {
    const { sheet } = createSheet("ability");

    assert.doesNotThrow(() => {
      sheet._attachPartListeners(
        "form",
        {
          querySelector: () => null,
        },
        {},
      );
    });
  });

  it("ignore les parties autres que le formulaire", () => {
    const { sheet } = createSheet("equipment");

    assert.doesNotThrow(() => {
      sheet._attachPartListeners("other", {}, {});
    });
  });
});

// --------------------------------------------------
// Contrats des templates
// --------------------------------------------------

describe("Item — Templates d'équipement", () => {
  it("utilise le template commun pour les trois types équipables", () => {
    for (const name of ["weapon", "armor", "equipment"]) {
      const template = readTemplate(name);

      assert.match(template, /equipment-state\.hbs/);

      assert.doesNotMatch(template, /name=["']system\.equipped["']/);
    }
  });

  it("respecte les états et permissions d'équipement", () => {
    const template = readTemplate("equipment-state");

    assert.match(template, /\{\{#if equipment\.show\}\}/);

    assert.match(template, /\{\{#if equipment\.canManage\}\}/);

    assert.match(template, /\{\{#unless equipment\.canToggleEquipment\}\}/);

    assert.match(template, /data-item-equipment-toggle/);
  });

  it("dispose des traductions des restrictions", () => {
    for (const reason of [
      "unsupported",
      "naturalWeapon",
      "invalidQuantity",
      "notEmbedded",
      "permission",
      "updateRejected",
    ]) {
      const key = `SEPTARIS.Equipment.Error.${reason}`;

      assert.ok(
        Object.hasOwn(translations, key),
        `Traduction manquante : ${key}`,
      );

      assert.ok(translations[key].trim().length > 0);
    }
  });
});

describe("Item — Configuration des aptitudes", () => {
  for (const [activation, expected] of [
    ["passive", ["none"]],
    ["active", ["none", "major", "minor", "movement"]],
    ["reaction", ["reaction"]],
  ]) {
    it(`prépare les ressources compatibles avec ${activation}`, async () => {
      const { sheet } = createSheet("ability", {
        activation,
      });

      const context = await sheet._prepareContext({});

      assert.deepEqual(
        Object.keys(context.choices.abilityActionType),
        expected,
      );
    });
  }

  for (const [activation, actionType, expected] of [
    ["passive", "major", "none"],
    ["reaction", "minor", "reaction"],
    ["active", "reaction", "none"],
    ["active", "major", "major"],
    ["active", "minor", "minor"],
    ["active", "movement", "movement"],
  ]) {
    it(`normalise ${activation} avec ${actionType}`, () => {
      const { sheet } = createSheet("ability");

      const formData = new Map([
        ["system.activation", activation],
        ["system.actionType", actionType],
        ["system.cost", 8],
        ["system.usageCost", "Une ressource de test"],
      ]);

      const result = sheet._prepareSubmitData({}, createForm(), formData);

      assert.equal(result["system.activation"], activation);
      assert.equal(result["system.actionType"], expected);

      assert.equal(result["system.cost"], 8);

      assert.equal(result["system.usageCost"], "Une ressource de test");
    });
  }
});
