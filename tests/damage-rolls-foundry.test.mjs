import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createMockWeapon,
  installAttackRollFixtures,
} from "./helpers/attack-roll-fixtures.mjs";

// Doubles Foundry minimaux, sur le modèle de attack-rolls-foundry.test.mjs.
// Chaque fichier node:test est isolé dans son propre processus.
const notifications = [];
const messages = [];
const rendered = [];
const dice = [];
const evaluated = [];
const remoteRequests = [];
const directUpdates = [];
let dialogResult;

globalThis.game = {
  user: { id: "damage-tester", targets: new Set() },
  i18n: { localize: (key) => key },
  settings: { get: () => "public" },
  users: {
    activeGM: {
      id: "gm-test",
      active: true,
      async query(queryName, request, options) {
        remoteRequests.push({ queryName, request, options });
        assert.equal(queryName, "septaris.applyDamage");
        const message = messages.find(
          (item) => item.uuid === request.messageUuid,
        );
        assert.ok(message, "Le message transmis au MJ doit exister");
        const targetActor = game.user.targets.values().next().value?.actor;
        assert.ok(targetActor, "Une attaque doit avoir un défenseur");
        const damage = rendered.at(-1).data.damage;
        targetActor.system.health.value = Math.max(
          0,
          targetActor.system.health.value - damage,
        );
        return {
          applied: damage > 0,
          alreadyApplied: false,
          damage,
          remainingHealth: targetActor.system.health.value,
        };
      },
    },
  },
};
globalThis.CONFIG = {
  ChatMessage: {
    modes: { public: { label: "Public" }, gmroll: { label: "GM" } },
  },
};
globalThis.ui = {
  notifications: {
    error(key) {
      notifications.push(key);
    },
    warn(key) {
      notifications.push(key);
    },
  },
};
globalThis.foundry = {
  abstract: { TypeDataModel: class {} },
  data: { fields: {} },
  applications: {
    api: {
      ApplicationV2: class {},
      HandlebarsApplicationMixin: (Base) => Base,
    },
    handlebars: {
      async renderTemplate(path, data) {
        rendered.push({ path, data });
        return "<div>Carte simulée</div>";
      },
    },
  },
};
const attackFixtures = installAttackRollFixtures();
globalThis.CONST = { CHAT_MESSAGE_STYLES: { OTHER: 0 } };
globalThis.ChatMessage = {
  getSpeaker: ({ actor }) => ({ alias: actor.name }),
  applyMode(data, mode) {
    data._mode = mode;
  },
  async create(data) {
    const message = {
      ...data,
      uuid: `ChatMessage.test-${messages.length + 1}`,
    };
    messages.push(message);
    return message;
  },
};
globalThis.Roll = class MockRoll {
  constructor(formula, data) {
    this.formula = formula;
    this.data = data;
  }

  async evaluate() {
    if (dice.length === 0) {
      throw new Error(`Aucun résultat simulé pour ${this.formula}`);
    }
    this.total = dice.shift();
    evaluated.push(this);
    return this;
  }

  toJSON() {
    return { formula: this.formula, total: this.total };
  }
};

const { CharacterData } = await import("../scripts/data/actor/character.js");
const { NPCData } = await import("../scripts/data/actor/npc.js");
const { SeptarisRollDialog } = await import(
  "../scripts/sheets/dialogs/roll-dialog.js"
);
const { roll } = await import("../scripts/foundry/rolls/rolls.js");

SeptarisRollDialog.prototype.waitForResult = async function () {
  return attackFixtures.completeResult(dialogResult, this.rollConfig);
};

function options(overrides = {}) {
  return {
    characteristic: "strength",
    skill: "handtohand",
    narration: 0,
    bonus: 0,
    difficulty: 10,
    mode: "normal",
    messageMode: "public",
    ...overrides,
  };
}

function createCharacter(name = "PJ", weaponDamage = 0) {
  const system = new CharacterData();
  system.defenseAdjustment = 0;
  system.characteristics = {
    strength: 14,
    dexterity: 14,
    constitution: 12,
  };
  system.characteristicsModifiers = {
    strength: 2,
    dexterity: 2,
    constitution: 1,
  };
  system.skills = { handtohand: 2 };
  system.featDice = 10;
  system.health = { value: 15, max: 15 };
  const actor = {
    name,
    img: "pj.png",
    uuid: `Actor.${name}`,
    system,
    async update(data) {
      directUpdates.push({ actor: this, data });
      if ("system.health.value" in data) {
        this.system.health.value = data["system.health.value"];
      }
      return this;
    },
  };
  system.parent = actor;
  attackFixtures.registerActor(actor, weaponDamage);
  return { actor, system };
}

function createNPC(name = "PNJ", defense = 12, weaponDamage = 0) {
  const system = new NPCData();
  system.baseDefense = defense;
  system.defenseAdjustment = 0;
  system.characteristicsModifiers = { strength: 1, dexterity: 0 };
  system.skills = { handtohand: 1 };
  system.health = { value: 10, max: 10 };
  const actor = {
    name,
    img: "pnj.png",
    uuid: `Actor.${name}`,
    system,
    async update(data) {
      directUpdates.push({ actor: this, data });
      if ("system.health.value" in data) {
        this.system.health.value = data["system.health.value"];
      }
      return this;
    },
  };
  system.parent = actor;
  attackFixtures.registerActor(actor, weaponDamage);
  return { actor, system };
}

function prepare({ targets = [], totals = [], response = options() } = {}) {
  game.user.targets = new Set(
    targets.map((actor) => attackFixtures.target(actor)),
  );
  dice.splice(0, dice.length, ...totals);
  messages.length = 0;
  rendered.length = 0;
  evaluated.length = 0;
  notifications.length = 0;
  remoteRequests.length = 0;
  directUpdates.length = 0;
  dialogResult = response;
}

function card() {
  assert.equal(rendered.length, 1, "un seul rendu du chat attendu");
  assert.equal(messages.length, 1, "un seul message de chat attendu");
  return rendered[0].data;
}

describe("Étape 2.2 — dégâts dans les jets Foundry", () => {
  it("ajoute les dégâts d'arme à la marge d'une attaque réussie", async () => {
    const pj = createCharacter("Guerrier", 3);
    const enemy = createNPC("Cible", 12);
    prepare({ targets: [enemy.actor], totals: [16, 2] });
    await roll(pj.system, true, "attack");
    assert.equal(card().damage, 7);
    assert.equal(card().marginLabel, 4);
    assert.equal(card().finalMarginLabel, 4);
  });

  it("utilise la marge doublée par une prouesse et non la marge brute", async () => {
    const pj = createCharacter("Guerrier", 3);
    prepare({ targets: [createNPC("Cible", 12).actor], totals: [16, 10] });
    await roll(pj.system, true, "attack");
    assert.equal(card().marginLabel, 4);
    assert.equal(card().finalMarginLabel, 8);
    assert.equal(card().damage, 11);
    assert.equal(evaluated.length, 2);
  });

  it("une prouesse sauve un échec et conserve les dégâts fixes", async () => {
    const pj = createCharacter("Guerrier", 3);
    prepare({ targets: [createNPC("Cible", 12).actor], totals: [9, 10] });
    await roll(pj.system, true, "attack");
    assert.equal(card().marginLabel, -3);
    assert.equal(card().finalMarginLabel, 0);
    assert.equal(card().outcomeClass, "roll-card__outcome--success");
    assert.equal(card().damage, 3);
  });

  it("une attaque échouée ne produit aucun dégât malgré l'arme", async () => {
    const pj = createCharacter("Guerrier", 3);
    prepare({ targets: [createNPC("Cible", 12).actor], totals: [9, 2] });
    await roll(pj.system, true, "attack");
    assert.equal(card().outcomeClass, "roll-card__outcome--failure");
    assert.equal(card().damage, 0);
  });

  it("une réussite limite applique les dégâts fixes de l'arme", async () => {
    const pj = createCharacter("Guerrier", 3);
    prepare({ targets: [createNPC("Cible", 12).actor], totals: [12, 1] });
    await roll(pj.system, true, "attack");
    assert.equal(card().finalMarginLabel, 0);
    assert.equal(card().damage, 3);
  });

  it("une arme neutre laisse uniquement les dégâts de marge", async () => {
    const pj = createCharacter("Guerrier");
    prepare({ targets: [createNPC("Cible", 12).actor], totals: [16, 1] });
    await roll(pj.system, true, "attack");
    assert.equal(card().damage, 4);
  });

  it("un PNJ utilise ses dégâts fixes sans lancer de prouesse", async () => {
    const attacker = createNPC("Orque", 12, 4);
    const defender = createCharacter("Cible"); // Défense 8 + 2 + 1 = 11.
    prepare({ targets: [defender.actor], totals: [16] });
    await roll(attacker.system, false, "attack");
    assert.equal(card().difficulty, 11);
    assert.equal(card().damage, 9);
    assert.equal(evaluated.length, 1);
  });

  it("un jet générique ne calcule pas de dégâts même en cas de réussite", async () => {
    const pj = createCharacter("Guerrier", 4);
    prepare({ totals: [17], response: options({ difficulty: 12 }) });
    await roll(pj.system, false, "default");
    assert.equal(card().rollType, "default");
    assert.equal(card().damage, 0);
    assert.equal(notifications.length, 0);
    assert.equal(remoteRequests.length, 0);
    assert.equal(directUpdates.length, 0);
  });

  it("applique les dégâts exactement une fois par la requête au MJ", async () => {
    const pj = createCharacter("Guerrier", 3);
    const defender = createNPC("Cible", 12);
    prepare({ targets: [defender.actor], totals: [18, 2] });
    await roll(pj.system, true, "attack");
    assert.equal(card().damage, 9);
    assert.equal(defender.system.health.value, 1);
    assert.equal(remoteRequests.length, 1);
    assert.equal(
      directUpdates.length,
      0,
      "Pas de mise à jour directe côté joueur",
    );
    assert.equal(remoteRequests[0].request.messageUuid, messages[0].uuid);
    assert.equal(
      messages[0].flags.septaris.attack.targetTokenUuid,
      "Scene.test.Token.Cible",
    );
  });

  it("une attaque qui manque ne modifie pas les PV et n'envoie aucune requête", async () => {
    const pj = createCharacter("Guerrier", 3);
    const defender = createNPC("Cible", 12);
    prepare({ targets: [defender.actor], totals: [9, 2] });
    await roll(pj.system, true, "attack");
    assert.equal(card().damage, 0);
    assert.equal(defender.system.health.value, 10);
    assert.equal(remoteRequests.length, 0);
    assert.equal(directUpdates.length, 0);
  });

  it("une attaque avec zéro dégât n'envoie pas de requête", async () => {
    const pj = createCharacter("Guerrier", 0);
    const defender = createNPC("Cible", 12);
    prepare({ targets: [defender.actor], totals: [12, 1] });
    await roll(pj.system, true, "attack");
    assert.equal(card().damage, 0);
    assert.equal(defender.system.health.value, 10);
    assert.equal(remoteRequests.length, 0);
    assert.equal(directUpdates.length, 0);
  });
});

describe("Jets d'attaque — Défense équipée", () => {
  it("utilise la défense finale du PNJ", async () => {
    const attacker = createCharacter("Guerrier", 3);

    const defender = createNPC("Cible", 12);

    defender.actor.items = {
      contents: [
        {
          type: "armor",

          system: {
            quantity: 1,
            equipped: true,
            defenseBonus: 2,
          },
        },
      ],
    };

    defender.system.defenseAdjustment = 1;

    prepare({
      targets: [defender.actor],
      totals: [18, 2],
    });

    await roll(attacker.system, true, "attack");

    assert.equal(card().difficulty, 15);
    assert.equal(card().marginLabel, 3);
    assert.equal(card().damage, 6);

    assert.equal(messages[0].flags.septaris.attack.targetDefense, 15);
  });

  it("utilise la défense finale d'un PJ", async () => {
    const attacker = createNPC("Orque", 12, 3);

    const defender = createCharacter("Guerrier");

    defender.actor.items = {
      contents: [
        {
          type: "armor",

          system: {
            quantity: 1,
            equipped: true,
            defenseBonus: 2,
          },
        },
      ],
    };

    prepare({
      targets: [defender.actor],
      totals: [17],
    });

    await roll(attacker.system, false, "attack");

    // Base 11 + protection 2 = 13.
    assert.equal(card().difficulty, 13);
    assert.equal(card().damage, 7);

    assert.equal(messages[0].flags.septaris.attack.targetDefense, 13);
  });

  it("ignore les protections non équipées", async () => {
    const attacker = createCharacter("Guerrier", 3);

    const defender = createNPC("Cible", 12);

    defender.actor.items = {
      contents: [
        {
          type: "armor",

          system: {
            quantity: 1,
            equipped: false,
            defenseBonus: 5,
          },
        },
      ],
    };

    prepare({
      targets: [defender.actor],
      totals: [16, 2],
    });

    await roll(attacker.system, true, "attack");

    assert.equal(card().difficulty, 12);
    assert.equal(card().damage, 7);
  });

  it("refuse une attaque contre une défense invalide", async () => {
    const attacker = createCharacter("Guerrier");

    const defender = createNPC("Cible", Number.NaN);

    prepare({
      targets: [defender.actor],
      totals: [16, 2],
    });

    await roll(attacker.system, true, "attack");

    assert.deepEqual(messages, []);
    assert.deepEqual(evaluated, []);
    assert.deepEqual(remoteRequests, []);

    assert.ok(notifications.includes("SEPTARIS.Roll.InvalidDefense"));
  });

  it("avertit explicitement lorsque le MJ refuse les dégâts pour une défense modifiée", async () => {
    const attacker = createCharacter("Guerrier", 3);

    const defender = createNPC("Cible", 12);

    prepare({
      targets: [defender.actor],
      totals: [18, 2],
    });

    const gm = game.users.activeGM;
    const originalQuery = gm.query;

    let queryCount = 0;

    gm.query = async () => {
      queryCount++;

      return {
        applied: false,
        alreadyApplied: false,
        damage: 0,
        remainingHealth: 10,
        reason: "defenseChanged",
      };
    };

    try {
      await roll(attacker.system, true, "attack");
    } finally {
      gm.query = originalQuery;
    }

    assert.equal(queryCount, 1);

    assert.equal(defender.system.health.value, 10);

    assert.ok(notifications.includes("SEPTARIS.Roll.DefenseChanged"));

    // Le résultat annoncé du jet est conservé.
    assert.equal(card().damage, 9);
  });
});

function addAttackWeapon(
  actor,
  {
    id = "second-weapon",
    damage = 4,
    weaponType = "manufactured",
    equipped = true,
  } = {},
) {
  const weapon = createMockWeapon(actor, damage);

  weapon.id = id;
  weapon.uuid = `${actor.uuid}.Item.${id}`;

  weapon.system.weaponType = weaponType;
  weapon.system.equipped = equipped;

  actor.items.contents.push(weapon);

  return weapon;
}

async function withDialogMutation(mutate, operation) {
  const original = SeptarisRollDialog.prototype.waitForResult;

  SeptarisRollDialog.prototype.waitForResult = async function () {
    const result = await original.call(this);

    mutate(this.rollConfig, result);

    return result;
  };

  try {
    return await operation();
  } finally {
    SeptarisRollDialog.prototype.waitForResult = original;
  }
}

describe("Attaques — Sélection des armes", () => {
  it("utilise précisément l'arme sélectionnée", async () => {
    const attacker = createCharacter("Guerrier", 3);
    const defender = createNPC("Cible", 12);

    const weapon = addAttackWeapon(attacker.actor, { damage: 5 });

    prepare({
      targets: [defender.actor],
      totals: [16, 2],

      response: options({
        weaponSelection: weapon.uuid,
      }),
    });

    await roll(attacker.system, true, "attack");

    assert.equal(card().weaponDamage, 5);
    assert.equal(card().damage, 9);

    assert.equal(messages[0].flags.septaris.attack.weaponUuid, weapon.uuid);
  });

  it("impose une sélection explicite avec plusieurs armes", async () => {
    const attacker = createCharacter("Guerrier", 3);
    const defender = createNPC("Cible", 12);

    addAttackWeapon(attacker.actor);

    prepare({
      targets: [defender.actor],
      totals: [16, 2],
    });

    await roll(attacker.system, true, "attack");

    assert.deepEqual(messages, []);
    assert.deepEqual(evaluated, []);

    assert.ok(notifications.includes("SEPTARIS.Attack.SelectWeapon"));
  });

  it("permet les mains nues même avec une arme équipée", async () => {
    const attacker = createCharacter("Guerrier", 4);
    const defender = createNPC("Cible", 12);

    prepare({
      targets: [defender.actor],
      totals: [16, 2],

      response: options({
        weaponSelection: "unarmed",
      }),
    });

    await roll(attacker.system, true, "attack");

    assert.equal(card().weaponDamage, 0);
    assert.equal(card().damage, 4);

    const metadata = messages[0].flags.septaris.attack;

    assert.equal(metadata.weaponUuid, null);
    assert.equal(metadata.weaponType, null);
    assert.equal(metadata.weaponDamage, 0);
  });

  it("utilise une arme naturelle", async () => {
    const attacker = createCharacter("Créature");
    const defender = createNPC("Cible", 12);

    const claws = addAttackWeapon(attacker.actor, {
      damage: 3,
      weaponType: "natural",
      equipped: false,
    });

    prepare({
      targets: [defender.actor],
      totals: [16, 2],
    });

    await roll(attacker.system, true, "attack");

    assert.equal(card().damage, 7);

    const metadata = messages[0].flags.septaris.attack;

    assert.equal(metadata.weaponUuid, claws.uuid);
    assert.equal(metadata.weaponType, "natural");
  });

  it("refuse une arme non équipée", async () => {
    const attacker = createCharacter("Guerrier");
    const defender = createNPC("Cible", 12);

    const weapon = addAttackWeapon(attacker.actor, {
      equipped: false,
    });

    prepare({
      targets: [defender.actor],
      totals: [16, 2],

      response: options({
        weaponSelection: weapon.uuid,
      }),
    });

    await roll(attacker.system, true, "attack");

    assert.deepEqual(messages, []);
    assert.deepEqual(evaluated, []);

    assert.ok(notifications.includes("SEPTARIS.Attack.WeaponUnavailable"));
  });

  it("refuse une arme appartenant à un autre acteur", async () => {
    const attacker = createCharacter("Guerrier");
    const other = createCharacter("Autre", 5);
    const defender = createNPC("Cible", 12);

    const weapon = other.actor.items.contents[0];

    prepare({
      targets: [defender.actor],
      totals: [16, 2],

      response: options({
        weaponSelection: weapon.uuid,
      }),
    });

    await roll(attacker.system, true, "attack");

    assert.deepEqual(messages, []);
    assert.deepEqual(evaluated, []);

    assert.ok(notifications.includes("SEPTARIS.Attack.WeaponUnavailable"));
  });
});

describe("Attaques — Arme verrouillée", () => {
  it("présélectionne et verrouille l'arme demandée", async () => {
    const attacker = createCharacter("Guerrier", 3);
    const defender = createNPC("Cible", 12);

    const weapon = addAttackWeapon(attacker.actor, { damage: 5 });

    prepare({
      targets: [defender.actor],
      totals: [16, 2],
    });

    await withDialogMutation(
      (config) => {
        assert.equal(config.attack.weaponLocked, true);

        assert.equal(config.attack.selectedWeapon, weapon.uuid);
      },

      () =>
        roll(attacker.system, true, "attack", {
          weaponUuid: weapon.uuid,
        }),
    );

    assert.equal(card().damage, 9);
  });

  it("verrouille une attaque à mains nues", async () => {
    const attacker = createCharacter("Guerrier", 3);
    const defender = createNPC("Cible", 12);

    prepare({
      targets: [defender.actor],
      totals: [16, 2],
    });

    await roll(attacker.system, true, "attack", { weaponUuid: null });

    assert.equal(card().weaponDamage, 0);
    assert.equal(card().damage, 4);
  });

  it("refuse le remplacement d'une arme verrouillée", async () => {
    const attacker = createCharacter("Guerrier", 3);
    const defender = createNPC("Cible", 12);

    const weapon = addAttackWeapon(attacker.actor);

    prepare({
      targets: [defender.actor],
      totals: [16, 2],

      response: options({
        weaponSelection: "unarmed",
      }),
    });

    await roll(attacker.system, true, "attack", {
      weaponUuid: weapon.uuid,
    });

    assert.deepEqual(messages, []);
    assert.deepEqual(evaluated, []);

    assert.ok(notifications.includes("SEPTARIS.Attack.WeaponUnavailable"));
  });

  it("refuse immédiatement une arme verrouillée inconnue", async () => {
    const attacker = createCharacter("Guerrier");
    const defender = createNPC("Cible", 12);

    prepare({
      targets: [defender.actor],
      totals: [16, 2],
    });

    await roll(attacker.system, true, "attack", {
      weaponUuid: "Actor.unknown.Item.weapon",
    });

    assert.deepEqual(messages, []);
    assert.deepEqual(evaluated, []);

    assert.ok(notifications.includes("SEPTARIS.Attack.WeaponUnavailable"));
  });
});

describe("Attaques — Modificateurs de dégâts", () => {
  for (const [damageBonus, expected] of [
    [3, 10],
    [0, 7],
    [-2, 5],
    [-10, 0],
  ]) {
    it(`applique un modificateur de ${damageBonus}`, async () => {
      const attacker = createCharacter("Guerrier", 3);
      const defender = createNPC("Cible", 12);

      prepare({
        targets: [defender.actor],
        totals: [16, 2],

        response: options({
          damageBonus,
        }),
      });

      await roll(attacker.system, true, "attack");

      assert.equal(card().damageBonus, damageBonus);
      assert.equal(card().damage, expected);

      const metadata = messages[0].flags.septaris.attack;

      assert.equal(metadata.damageBonus, damageBonus);
      assert.equal(metadata.expectedDamage, expected);

      assert.equal(remoteRequests.length, expected > 0 ? 1 : 0);
    });
  }

  it("ne double ni les dégâts fixes ni le bonus lors d'une Prouesse", async () => {
    const attacker = createCharacter("Guerrier", 3);
    const defender = createNPC("Cible", 12);

    prepare({
      targets: [defender.actor],
      totals: [16, 10],

      response: options({
        damageBonus: 2,
      }),
    });

    await roll(attacker.system, true, "attack");

    // (4 × 2) + 3 + 2 = 13.
    assert.equal(card().finalMarginLabel, 8);
    assert.equal(card().damage, 13);
  });

  it("conserve le bonus de dégâts lors d'une réussite limite", async () => {
    const attacker = createCharacter("Guerrier", 3);
    const defender = createNPC("Cible", 12);

    prepare({
      targets: [defender.actor],
      totals: [12, 2],

      response: options({
        damageBonus: 2,
      }),
    });

    await roll(attacker.system, true, "attack");

    assert.equal(card().finalMarginLabel, 0);
    assert.equal(card().damage, 5);
  });

  it("ignore les dégâts fixes et le bonus sur un échec", async () => {
    const attacker = createCharacter("Guerrier", 3);
    const defender = createNPC("Cible", 12);

    prepare({
      targets: [defender.actor],
      totals: [10, 2],

      response: options({
        damageBonus: 10,
      }),
    });

    await roll(attacker.system, true, "attack");

    assert.equal(card().damage, 0);
    assert.equal(card().attackSuccess, false);
    assert.deepEqual(remoteRequests, []);
  });

  for (const damageBonus of [
    0.5,
    "3",
    null,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.MAX_SAFE_INTEGER + 1,
  ]) {
    it(`refuse un bonus de dégâts invalide : ${damageBonus}`, async () => {
      const attacker = createCharacter("Guerrier", 3);
      const defender = createNPC("Cible", 12);

      prepare({
        targets: [defender.actor],
        totals: [16, 2],

        response: options({
          damageBonus,
        }),
      });

      await roll(attacker.system, true, "attack");

      assert.deepEqual(evaluated, []);
      assert.deepEqual(messages, []);

      assert.ok(notifications.includes("SEPTARIS.Attack.InvalidDamageBonus"));
    });
  }
});

describe("Attaques — Revalidation après le dialogue", () => {
  for (const [label, mutate] of [
    [
      "déséquipement",
      (actor) => {
        actor.items.contents[0].system.equipped = false;
      },
    ],
    [
      "suppression",
      (actor) => {
        actor.items.contents.length = 0;
      },
    ],
  ]) {
    it(`refuse une arme après ${label}`, async () => {
      const attacker = createCharacter("Guerrier", 3);
      const defender = createNPC("Cible", 12);

      prepare({
        targets: [defender.actor],
        totals: [16, 2],
      });

      await withDialogMutation(
        () => mutate(attacker.actor),

        () => roll(attacker.system, true, "attack"),
      );

      assert.deepEqual(evaluated, []);
      assert.deepEqual(messages, []);

      assert.ok(notifications.includes("SEPTARIS.Attack.WeaponUnavailable"));
    });
  }

  it("relit les dégâts fixes avant de lancer les dés", async () => {
    const attacker = createCharacter("Guerrier", 3);
    const defender = createNPC("Cible", 12);

    prepare({
      targets: [defender.actor],
      totals: [16, 2],
    });

    await withDialogMutation(
      () => {
        attacker.actor.items.contents[0].system.damage = 5;
      },

      () => roll(attacker.system, true, "attack"),
    );

    assert.equal(card().weaponDamage, 5);
    assert.equal(card().damage, 9);
  });

  it("relit la défense de la cible", async () => {
    const attacker = createCharacter("Guerrier", 3);
    const defender = createNPC("Cible", 12);

    prepare({
      targets: [defender.actor],
      totals: [16, 2],
    });

    await withDialogMutation(
      () => {
        defender.system.baseDefense = 14;
      },

      () => roll(attacker.system, true, "attack"),
    );

    assert.equal(card().difficulty, 14);
    assert.equal(card().damage, 5);

    assert.equal(messages[0].flags.septaris.attack.targetDefense, 14);
  });

  it("refuse une perte de permission après ouverture du dialogue", async () => {
    const attacker = createCharacter("Guerrier", 3);
    const defender = createNPC("Cible", 12);

    prepare({
      targets: [defender.actor],
      totals: [16, 2],
    });

    await withDialogMutation(
      () => {
        attacker.actor.isOwner = false;
      },

      () => roll(attacker.system, true, "attack"),
    );

    assert.deepEqual(evaluated, []);
    assert.deepEqual(messages, []);

    assert.ok(notifications.includes("SEPTARIS.Attack.Permission"));
  });

  it("refuse un remplacement de l'acteur du token", async () => {
    const attacker = createCharacter("Guerrier", 3);
    const defender = createNPC("Cible", 12);
    const other = createNPC("Autre", 12);

    prepare({
      targets: [defender.actor],
      totals: [16, 2],
    });

    await withDialogMutation(
      () => {
        const target = game.user.targets.values().next().value;

        target.document.actor = other.actor;
      },

      () => roll(attacker.system, true, "attack"),
    );

    assert.deepEqual(evaluated, []);
    assert.deepEqual(messages, []);

    assert.ok(notifications.includes("SEPTARIS.Roll.InvalidTargets"));
  });

  it("refuse une défense devenue invalide", async () => {
    const attacker = createCharacter("Guerrier", 3);
    const defender = createNPC("Cible", 12);

    prepare({
      targets: [defender.actor],
      totals: [16, 2],
    });

    await withDialogMutation(
      () => {
        defender.system.baseDefense = Number.NaN;
      },

      () => roll(attacker.system, true, "attack"),
    );

    assert.deepEqual(evaluated, []);
    assert.deepEqual(messages, []);

    assert.ok(notifications.includes("SEPTARIS.Roll.InvalidDefense"));
  });
});

describe("Attaques — Métadonnées produites", () => {
  it("enregistre toutes les données nécessaires au MJ", async () => {
    const attacker = createCharacter("Guerrier", 3);
    const defender = createNPC("Cible", 12);

    const weapon = attacker.actor.items.contents[0];

    prepare({
      targets: [defender.actor],
      totals: [16, 10],

      response: options({
        damageBonus: 2,
      }),
    });

    await roll(attacker.system, true, "attack");

    assert.deepEqual(messages[0].flags.septaris.attack, {
      kind: "attack",

      attackerUuid: attacker.actor.uuid,
      targetTokenUuid: "Scene.test.Token.Cible",
      targetActorUuid: defender.actor.uuid,

      targetDefense: 12,

      weaponUuid: weapon.uuid,
      weaponDamage: 3,
      weaponType: "manufactured",

      damageBonus: 2,

      featDie: 10,

      expectedDamage: 13,
    });

    assert.equal(messages.length, 1);
    assert.equal(messages[0].rolls.length, 2);
  });

  it("refuse un dé de Prouesse invalide", async () => {
    const attacker = createCharacter("Guerrier", 3);
    const defender = createNPC("Cible", 12);

    attacker.system.featDice = 12;

    prepare({
      targets: [defender.actor],
      totals: [16, 2],
    });

    await roll(attacker.system, true, "attack");

    assert.deepEqual(evaluated, []);
    assert.deepEqual(messages, []);

    assert.ok(notifications.includes("SEPTARIS.Attack.InvalidFeatDie"));
  });

  it("refuse des dégâts hors de la plage des entiers sûrs", async () => {
    const attacker = createCharacter("Guerrier", 3);
    const defender = createNPC("Cible", 12);

    prepare({
      targets: [defender.actor],
      totals: [16, 2],

      response: options({
        damageBonus: Number.MAX_SAFE_INTEGER,
      }),
    });

    await roll(attacker.system, true, "attack");

    assert.deepEqual(messages, []);
    assert.deepEqual(remoteRequests, []);

    assert.ok(notifications.includes("SEPTARIS.Attack.InvalidDamage"));
  });
});

describe("Attaques — Notifications des refus du MJ", () => {
  for (const reason of [
    "targetChanged",
    "weaponUnavailable",
    "weaponChanged",
    "featChanged",
    "damageMismatch",
  ]) {
    it(`affiche le motif ${reason}`, async () => {
      const attacker = createCharacter("Guerrier", 3);
      const defender = createNPC("Cible", 12);

      prepare({
        targets: [defender.actor],
        totals: [16, 2],
      });

      const gm = game.users.activeGM;
      const originalQuery = gm.query;

      gm.query = async () => ({
        applied: false,
        alreadyApplied: false,
        damage: 0,
        remainingHealth: 10,
        reason,
      });

      try {
        await roll(attacker.system, true, "attack");
      } finally {
        gm.query = originalQuery;
      }

      assert.equal(messages.length, 1);
      assert.equal(card().damage, 7);

      assert.ok(notifications.includes(`SEPTARIS.Attack.Refused.${reason}`));

      assert.equal(defender.system.health.value, 10);
    });
  }
});
