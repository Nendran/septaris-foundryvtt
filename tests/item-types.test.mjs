import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import {
  AbilityActivations,
  AbilityRarities,
  AbilityVisibilities,
  ActionResolutions,
  ActionTypes,
  ArmorTypes,
  AttackTypes,
  CapabilityItemTypes,
  getAbilityActionTypes,
  Handedness,
  ItemTypes,
  normalizeAbilityActionType,
  PhysicalItemTypes,
  WeaponTypes,
} from "../scripts/data/item/types.js";
import { SeptarisResourceTypes } from "../scripts/rules/conflit/types.js";

const manifest = JSON.parse(
  readFileSync(new URL("../system.json", import.meta.url), "utf8"),
);

const translations = JSON.parse(
  readFileSync(new URL("../lang/fr.json", import.meta.url), "utf8"),
);

describe("Item — Types et familles", () => {
  it("définit exactement six types d'Item", () => {
    assert.deepEqual(Object.values(ItemTypes).sort(), [
      "ability",
      "action",
      "armor",
      "consumable",
      "equipment",
      "weapon",
    ]);
  });

  it("définit exactement quatre types physiques", () => {
    assert.deepEqual(Object.values(PhysicalItemTypes).sort(), [
      "armor",
      "consumable",
      "equipment",
      "weapon",
    ]);
  });

  it("définit exactement deux types de capacités", () => {
    assert.deepEqual(Object.values(CapabilityItemTypes).sort(), [
      "ability",
      "action",
    ]);
  });

  it("ne partage aucun type entre les deux familles", () => {
    const physical = Object.values(PhysicalItemTypes);
    const capabilities = Object.values(CapabilityItemTypes);

    for (const type of physical) {
      assert.ok(!capabilities.includes(type));
    }
  });

  it("regroupe toutes les familles dans ItemTypes", () => {
    assert.deepEqual(ItemTypes, {
      ...PhysicalItemTypes,
      ...CapabilityItemTypes,
    });
  });
});

describe("Item — Armes", () => {
  it("définit les types d'armes autorisés", () => {
    assert.deepEqual(WeaponTypes, {
      MANUFACTURED: "manufactured",
      NATURAL: "natural",
    });
  });

  it("définit les types d'attaques autorisés", () => {
    assert.deepEqual(AttackTypes, {
      MELEE: "melee",
      RANGED: "ranged",
      BOTH: "both",
    });
  });

  it("autorise zéro, une ou deux mains", () => {
    assert.deepEqual(Handedness, {
      NO_HANDED: 0,
      ONE_HANDED: 1,
      TWO_HANDED: 2,
    });
  });
});

describe("Item — Protections", () => {
  it("définit les types de protections autorisés", () => {
    assert.deepEqual(ArmorTypes, {
      ARMOR: "armor",
      SHIELD: "shield",
      OTHER: "other",
    });
  });
});

describe("Item — Aptitudes", () => {
  it("définit les modes d'activation autorisés", () => {
    assert.deepEqual(AbilityActivations, {
      PASSIVE: "passive",
      ACTIVE: "active",
      REACTION: "reaction",
    });
  });

  it("définit les niveaux de visibilité", () => {
    assert.deepEqual(AbilityVisibilities, {
      UNSPECIFIED: "unspecified",
      PUBLIC: "public",
      PRIVATE: "private",
    });
  });

  it("définit les niveaux de rareté", () => {
    assert.deepEqual(AbilityRarities, {
      UNSPECIFIED: "unspecified",
      COMMON: "common",
      RARE: "rare",
      EPIC: "epic",
      UNIQUE: "unique",
    });
  });

  it("associe les ressources aux modes d'activation", () => {
    assert.deepEqual(getAbilityActionTypes("passive"), ["none"]);

    assert.deepEqual(getAbilityActionTypes("active"), [
      "none",
      "major",
      "minor",
      "movement",
    ]);

    assert.deepEqual(getAbilityActionTypes("reaction"), ["reaction"]);
  });

  it("normalise les ressources incompatibles", () => {
    assert.equal(normalizeAbilityActionType("passive", "major"), "none");

    assert.equal(normalizeAbilityActionType("reaction", "minor"), "reaction");

    assert.equal(normalizeAbilityActionType("active", "reaction"), "none");
  });

  it("conserve une ressource compatible", () => {
    for (const actionType of ["major", "minor", "movement"]) {
      assert.equal(
        normalizeAbilityActionType("active", actionType),
        actionType,
      );
    }
  });
});

describe("Item — Actions", () => {
  it("définit les modes de résolution autorisés", () => {
    assert.deepEqual(ActionResolutions, {
      NONE: "none",
      TEST: "test",
      ATTACK: "attack",
    });
  });

  it("conserve les quatre ressources de conflit", () => {
    assert.deepEqual(SeptarisResourceTypes, {
      MAJOR: "major",
      MINOR: "minor",
      MOVEMENT: "movement",
      REACTION: "reaction",
    });
  });

  it("réutilise les ressources de conflit", () => {
    for (const [key, value] of Object.entries(SeptarisResourceTypes)) {
      assert.equal(ActionTypes[key], value);
    }
  });

  it("ajoute uniquement le type none", () => {
    assert.deepEqual(ActionTypes, {
      NONE: "none",
      ...SeptarisResourceTypes,
    });
  });

  it("ne considère pas none comme une ressource de conflit", () => {
    assert.ok(!Object.values(SeptarisResourceTypes).includes("none"));
  });
});

describe("Item — Manifeste FoundryVTT", () => {
  const declaredItems = manifest.documentTypes.Item;

  const expectedHtmlFields = {
    weapon: ["description", "properties"],
    armor: ["description", "properties"],
    equipment: ["description"],
    consumable: ["description", "effect"],
    ability: ["description", "requirements", "condition", "effect"],
    action: ["description", "condition", "effect"],
  };

  it("déclare exactement les types connus du moteur", () => {
    assert.deepEqual(
      Object.keys(declaredItems).sort(),
      Object.values(ItemTypes).sort(),
    );
  });

  for (const [type, htmlFields] of Object.entries(expectedHtmlFields)) {
    it(`déclare correctement les champs HTML de ${type}`, () => {
      assert.deepEqual(
        [...declaredItems[type].htmlFields].sort(),
        [...htmlFields].sort(),
      );
    });
  }

  for (const [type, label] of Object.entries({
    weapon: "Arme",
    armor: "Protection",
    equipment: "Équipement",
    consumable: "Consommable",
    ability: "Aptitude",
    action: "Action",
  })) {
    it(`dispose d'une traduction correcte pour ${type}`, () => {
      const translationKey = declaredItems[type].label;

      assert.equal(typeof translationKey, "string");
      assert.ok(Object.hasOwn(translations, translationKey));
      assert.equal(translations[translationKey], label);
    });
  }
});
