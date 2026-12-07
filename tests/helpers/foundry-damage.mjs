/**
 * Doubles minimaux de Foundry VTT pour les tests réseau/dégâts Septaris.
 * Cette fixture doit être installée AVANT d'importer les modules compilés.
 * node --test isole chaque fichier .test.mjs dans son propre processus.
 */
import assert from "node:assert/strict";
import { createMockWeapon } from "./attack-roll-fixtures.mjs";

export class MockUser {
  constructor(id, isGM = false) {
    this.id = id;
    this.isGM = isGM;
    this.active = true;
  }
}

export class MockActor {
  constructor(uuid, system, { owned = true, health = 10 } = {}) {
    this.uuid = uuid;
    this.name = uuid;
    this.system = system;
    this.system.parent = this;
    this.system.health = { value: health, max: health };
    this.owned = owned;
    this.updateCalls = [];
    this.flags = new Map();
    this.updateError = null;
    this.items = {
      contents: [],
    };
  }

  testUserPermission(user, level) {
    assert.equal(level, "OWNER");
    return this.owned && Boolean(user?.id);
  }

  getFlag(scope, key) {
    return this.flags.get(`${scope}.${key}`);
  }

  async update(changes) {
    this.updateCalls.push(changes);
    if (this.updateError) throw this.updateError;
    if (Object.hasOwn(changes, "system.health.value")) {
      this.system.health.value = changes["system.health.value"];
    }
    if (Object.hasOwn(changes, "flags.septaris.appliedDamageAttacks")) {
      this.flags.set(
        "septaris.appliedDamageAttacks",
        structuredClone(changes["flags.septaris.appliedDamageAttacks"]),
      );
    }
    return this;
  }
}

export class MockTokenDocument {
  constructor(uuid, actor) {
    this.uuid = uuid;
    this.actor = actor;
  }
}

export class MockChatMessage {
  constructor(uuid, { author, attacker, rolls, metadata } = {}) {
    this.uuid = uuid;
    this.author = author;
    this.speakerActor = attacker;
    this.rolls = rolls ?? [{ total: 16 }];
    this.metadata = metadata;
  }

  getFlag(scope, key) {
    if (scope === "septaris" && key === "attack") return this.metadata;
    return undefined;
  }
}

export function installDamageFoundry() {
  const documents = new Map();
  const gm = new MockUser("gm", true);
  const player = new MockUser("player", false);
  const stranger = new MockUser("stranger", false);
  const users = new Map([gm, player, stranger].map((user) => [user.id, user]));
  let documentIndex = 0;

  globalThis.foundry = {
    abstract: { TypeDataModel: class {} },
    data: { fields: {} },
    documents: {
      Actor: MockActor,
      ChatMessage: MockChatMessage,
      TokenDocument: MockTokenDocument,
      User: MockUser,
    },
    utils: {
      async fromUuid(uuid) {
        return documents.get(uuid) ?? null;
      },
    },
  };
  globalThis.game = {
    user: gm,
    users: {
      get: (id) => users.get(id),
      activeGM: gm,
    },
    i18n: {
      localize: (key) => key,
    },
  };
  globalThis.CONFIG = { queries: {} };

  function add(document) {
    documents.set(document.uuid, document);
    return document;
  }

  function actor(Model, options = {}) {
    const system = new Model();

    system.characteristics = {
      dexterity: 14,
      constitution: 12,
    };

    system.defenseAdjustment = 0;

    if (Model.name === "NPCData") {
      system.baseDefense = options.defense ?? 12;
    }

    system.featDice = 10;

    const document = add(
      new MockActor(`Actor.test${++documentIndex}`, system, options),
    );

    const weaponDamage = options.weaponDamage ?? 3;

    if (weaponDamage > 0) {
      document.items.contents.push(createMockWeapon(document, weaponDamage));
    }

    return document;
  }

  function token(defender, uuid = `Scene.test.Token.token${++documentIndex}`) {
    return add(new MockTokenDocument(uuid, defender));
  }

  function message({
    attacker,
    target,
    author = player,
    total = 16,
    feat = null,
    damageBonus = 0,
    rolls,
    metadata,
  } = {}) {
    const featDie =
      attacker.system.constructor.name === "CharacterData" && feat !== null
        ? attacker.system.featDice
        : null;

    const weapon = attacker.items.contents.find(
      (item) => item.type === "weapon",
    );

    const weaponDamage = weapon?.system.damage ?? 0;

    const targetDefense = target.actor.system.defense;

    // Valeurs attendues calculées indépendamment
    // du moteur testé.
    const margin = total - targetDefense;

    const featSuccess = featDie !== null && feat === featDie;

    const finalMargin = featSuccess ? Math.max(0, margin * 2) : margin;

    const expectedDamage =
      finalMargin >= 0
        ? Math.max(0, finalMargin + weaponDamage + damageBonus)
        : 0;

    const serializedRolls = rolls ?? [
      JSON.stringify({
        total,
        formula: "1d20",
      }),

      ...(feat === null
        ? []
        : [
            JSON.stringify({
              total: feat,
              formula: `1d${attacker.system.featDice}`,
            }),
          ]),
    ];

    const attackMetadata = metadata ?? {
      kind: "attack",

      attackerUuid: attacker.uuid,
      targetTokenUuid: target.uuid,
      targetActorUuid: target.actor.uuid,

      targetDefense,

      weaponUuid: weapon?.uuid ?? null,

      weaponType: weapon?.system.weaponType ?? null,

      weaponDamage,
      damageBonus,

      featDie,

      expectedDamage,
    };

    return add(
      new MockChatMessage(`ChatMessage.test${++documentIndex}`, {
        author,
        attacker,

        rolls: serializedRolls,

        metadata: attackMetadata,
      }),
    );
  }

  return { gm, player, stranger, users, documents, actor, token, message };
}
