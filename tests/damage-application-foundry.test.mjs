import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { installDamageFoundry } from "./helpers/foundry-damage.mjs";

const fixture = installDamageFoundry();
const { CharacterData } = await import("../scripts/data/actor/character.js");
const { NPCData } = await import("../scripts/data/actor/npc.js");
const { applyDamageFromAttack } = await import(
  "../scripts/foundry/combat/damage-application.js"
);

beforeEach(() => {
  game.user = fixture.gm;
});

function scenario({
  attackerModel = CharacterData,
  defenderModel = NPCData,
  weaponDamage = 3,
  health = 10,
  defense = 12,
  total = 16,
  feat = null,
  author = fixture.player,
  owned = true,
  damageBonus = 0,
} = {}) {
  const attacker = fixture.actor(attackerModel, { weaponDamage, owned });
  const defender = fixture.actor(defenderModel, { health, defense });
  const target = fixture.token(defender);
  const message = fixture.message({
    attacker,
    target,
    total,
    feat,
    author,
    damageBonus,
  });
  return {
    attacker,
    defender,
    target,
    message,
    request: { messageUuid: message.uuid },
  };
}

describe("Étape 2.3 — application autorisée des dégâts", () => {
  it("recalcule les dégâts et persiste PV + historique", async () => {
    const { request, defender, message } = scenario();
    const result = await applyDamageFromAttack(request, fixture.player);
    assert.deepEqual(result, {
      applied: true,
      alreadyApplied: false,
      damage: 7,
      remainingHealth: 3,
    });
    assert.equal(defender.system.health.value, 3);
    assert.equal(defender.updateCalls.length, 1);
    assert.deepEqual(defender.updateCalls[0], {
      "system.health.value": 3,
      "flags.septaris.appliedDamageAttacks": [message.uuid],
    });
  });

  it("clamp les PV à zéro sans dégâts négatifs", async () => {
    const { request, defender } = scenario({ health: 4 });
    const result = await applyDamageFromAttack(request, fixture.player);
    assert.equal(result.damage, 7);
    assert.equal(result.remainingHealth, 0);
    assert.equal(defender.system.health.value, 0);
  });

  it("double la marge positive pour une Prouesse PJ", async () => {
    const { request, defender } = scenario({ health: 20, feat: 10 });
    const result = await applyDamageFromAttack(request, fixture.player);
    assert.equal(result.damage, 11);
    assert.equal(defender.system.health.value, 9);
  });

  it("transforme un échec en réussite limite grâce à une Prouesse", async () => {
    const { request, defender } = scenario({ total: 9, feat: 10 });
    const result = await applyDamageFromAttack(request, fixture.player);
    assert.equal(result.damage, 3);
    assert.equal(defender.system.health.value, 7);
  });

  it("n'applique rien si l'attaque échoue sans Prouesse", async () => {
    const { request, defender } = scenario({ total: 8 });
    const result = await applyDamageFromAttack(request, fixture.player);
    assert.deepEqual(result, {
      applied: false,
      alreadyApplied: false,
      damage: 0,
      remainingHealth: 10,
    });
    assert.equal(defender.updateCalls.length, 0);
  });

  it("n'applique rien sur une réussite limite sans dégâts fixes", async () => {
    const { request, defender } = scenario({ total: 12, weaponDamage: 0 });
    const result = await applyDamageFromAttack(request, fixture.player);
    assert.equal(result.damage, 0);
    assert.equal(result.applied, false);
    assert.equal(defender.updateCalls.length, 0);
  });

  it("autorise un PNJ à attaquer un PJ avec sa Défense calculée", async () => {
    const { request, defender } = scenario({
      attackerModel: NPCData,
      defenderModel: CharacterData,
      health: 15,
      total: 16,
      author: fixture.gm,
    });
    const result = await applyDamageFromAttack(request, fixture.gm);
    // Défense PJ = 8 + 2 DEX + 1 CON = 11 ; marge 5 + arme 3.
    assert.equal(result.damage, 8);
    assert.equal(defender.system.health.value, 7);
  });

  it("refuse un dé de Prouesse enregistré pour un PNJ", async () => {
    const { request, defender } = scenario({
      attackerModel: NPCData,
      total: 16,
      feat: 10,
      author: fixture.gm,
    });

    const result = await applyDamageFromAttack(request, fixture.gm);

    assert.deepEqual(result, {
      applied: false,
      alreadyApplied: false,
      damage: 0,
      remainingHealth: 10,
      reason: "featChanged",
    });

    assert.deepEqual(defender.updateCalls, []);
  });

  it("ne réapplique jamais deux fois le même message", async () => {
    const { request, defender } = scenario();
    await applyDamageFromAttack(request, fixture.player);
    const repeated = await applyDamageFromAttack(request, fixture.player);
    assert.deepEqual(repeated, {
      applied: false,
      alreadyApplied: true,
      damage: 0,
      remainingHealth: 3,
    });
    assert.equal(defender.updateCalls.length, 1);
  });

  it("sérialise deux demandes simultanées portant sur la même attaque", async () => {
    const { request, defender } = scenario();
    const results = await Promise.all([
      applyDamageFromAttack(request, fixture.player),
      applyDamageFromAttack(request, fixture.player),
    ]);
    assert.equal(results.filter((item) => item.applied).length, 1);
    assert.equal(results.filter((item) => item.alreadyApplied).length, 1);
    assert.equal(defender.updateCalls.length, 1);
    assert.equal(defender.system.health.value, 3);
  });

  it("déduit deux attaques distinctes à partir des PV actualisés", async () => {
    const { attacker, defender, target, request } = scenario({ health: 20 });
    const second = fixture.message({ attacker, target, total: 16 });
    const results = await Promise.all([
      applyDamageFromAttack(request, fixture.player),
      applyDamageFromAttack({ messageUuid: second.uuid }, fixture.player),
    ]);
    assert.deepEqual(
      results.map((result) => result.remainingHealth),
      [13, 6],
    );
    assert.equal(defender.updateCalls.length, 2);
    assert.equal(defender.system.health.value, 6);
  });

  it("modifie uniquement l'acteur synthétique du token ciblé", async () => {
    const attacker = fixture.actor(CharacterData);
    const base = fixture.actor(NPCData, { health: 10 });
    const syntheticA = fixture.actor(NPCData, { health: 10 });
    const syntheticB = fixture.actor(NPCData, { health: 10 });
    const tokenA = fixture.token(syntheticA);
    fixture.token(syntheticB);
    const message = fixture.message({ attacker, target: tokenA });
    const result = await applyDamageFromAttack(
      { messageUuid: message.uuid },
      fixture.player,
    );
    assert.equal(result.remainingHealth, 3);
    assert.equal(syntheticA.system.health.value, 3);
    assert.equal(syntheticB.system.health.value, 10);
    assert.equal(base.system.health.value, 10);
    assert.equal(base.updateCalls.length, 0);
  });

  it("limite l'historique conservé aux 100 derniers identifiants", async () => {
    const { request, defender } = scenario();
    defender.flags.set(
      "septaris.appliedDamageAttacks",
      Array.from({ length: 100 }, (_, i) => `ChatMessage.old${i}`),
    );
    await applyDamageFromAttack(request, fixture.player);
    const history = defender.getFlag("septaris", "appliedDamageAttacks");
    assert.equal(history.length, 100);
    assert.equal(history[0], "ChatMessage.old1");
    assert.equal(history.at(-1), request.messageUuid);
  });
});

describe("Étape 2.3 — validations et permissions côté MJ", () => {
  it("refuse toute exécution sur une session non MJ", async () => {
    const { request } = scenario();
    game.user = fixture.player;
    await assert.rejects(
      applyDamageFromAttack(request, fixture.player),
      /réservée au MJ/,
    );
  });

  it("refuse les demandes sans émetteur authentifié", async () => {
    const { request } = scenario();
    await assert.rejects(
      applyDamageFromAttack(request, null),
      /Émetteur non identifié/,
    );
  });

  for (const uuid of [null, "Actor.fake", "", 42]) {
    it(`rejette une référence de message invalide : ${String(uuid)}`, async () => {
      await assert.rejects(
        applyDamageFromAttack({ messageUuid: uuid }, fixture.player),
        /Référence d'attaque invalide/,
      );
    });
  }

  it("refuse un message inexistant", async () => {
    await assert.rejects(
      applyDamageFromAttack(
        { messageUuid: "ChatMessage.introuvable" },
        fixture.player,
      ),
      /Message d'attaque introuvable/,
    );
  });

  it("refuse une requête d'un utilisateur différent de l'auteur du jet", async () => {
    const { request } = scenario();
    await assert.rejects(
      applyDamageFromAttack(request, fixture.stranger),
      /Auteur de l'attaque invalide/,
    );
  });

  it("refuse les métadonnées incomplètes", async () => {
    const { request, message } = scenario();
    message.metadata = { kind: "attack", attackerUuid: "Actor.incomplet" };
    await assert.rejects(
      applyDamageFromAttack(request, fixture.player),
      /Métadonnées d'attaque invalides/,
    );
  });

  it("refuse une cible inexistante", async () => {
    const { request, message } = scenario();
    message.metadata.targetTokenUuid = "Scene.test.Token.unknown";
    await assert.rejects(
      applyDamageFromAttack(request, fixture.player),
      /Token ciblé introuvable/,
    );
  });

  it("refuse les modèles d'attaquant non Septaris", async () => {
    const { request, attacker } = scenario();
    attacker.system = {};
    await assert.rejects(
      applyDamageFromAttack(request, fixture.player),
      /Modèle d'attaquant invalide/,
    );
  });

  it("refuse les modèles de défenseur non Septaris", async () => {
    const { request, defender } = scenario();
    defender.system = {};
    await assert.rejects(
      applyDamageFromAttack(request, fixture.player),
      /Modèle de défenseur invalide/,
    );
  });

  it("refuse un joueur non propriétaire de l'attaquant", async () => {
    const { request, defender } = scenario({ owned: false });
    await assert.rejects(
      applyDamageFromAttack(request, fixture.player),
      /Attaquant non autorisé/,
    );
    assert.equal(defender.updateCalls.length, 0);
  });

  it("autorise le MJ à attaquer même sans propriété de l'acteur", async () => {
    const { request } = scenario({ owned: false, author: fixture.gm });
    const result = await applyDamageFromAttack(request, fixture.gm);
    assert.equal(result.applied, true);
  });

  it("refuse un acteur annoncé différent de l'auteur de l'attaque", async () => {
    const { request, message } = scenario();
    message.speakerActor = fixture.actor(CharacterData);
    await assert.rejects(
      applyDamageFromAttack(request, fixture.player),
      /Attaquant différent du jet enregistré/,
    );
  });

  it("refuse un message sans jet", async () => {
    const { request, message } = scenario();
    message.rolls = [];
    await assert.rejects(
      applyDamageFromAttack(request, fixture.player),
      /Aucun jet d'attaque enregistré/,
    );
  });

  for (const rolls of [
    [{ total: "16" }],
    [{ total: Infinity }],
    ["{json invalide"],
  ]) {
    it(`refuse un jet corrompu : ${JSON.stringify(rolls)}`, async () => {
      const { request, message } = scenario();
      message.rolls = rolls;
      await assert.rejects(applyDamageFromAttack(request, fixture.player));
    });
  }

  it("ne touche pas aux PV si Actor.update échoue", async () => {
    const { request, defender } = scenario();
    defender.updateError = new Error("Échec de stockage");
    await assert.rejects(
      applyDamageFromAttack(request, fixture.player),
      /Échec de stockage/,
    );
    assert.equal(defender.system.health.value, 10);
    assert.equal(
      defender.getFlag("septaris", "appliedDamageAttacks"),
      undefined,
    );
  });

  it("refuse un faux Actor sur la cible", async () => {
    const { request, target } = scenario();
    target.actor = { uuid: "Actor.faux", system: { health: { value: 10 } } };
    await assert.rejects(
      applyDamageFromAttack(request, fixture.player),
      /Défenseur introuvable/,
    );
  });
});

describe("Dégâts — Cohérence de la défense", () => {
  it("refuse les dégâts si la défense a augmenté", async () => {
    const { request, defender } = scenario();

    defender.system.baseDefense += 2;

    const result = await applyDamageFromAttack(request, fixture.player);

    assert.deepEqual(result, {
      applied: false,
      alreadyApplied: false,
      damage: 0,
      remainingHealth: 10,
      reason: "defenseChanged",
    });

    assert.deepEqual(defender.updateCalls, []);

    assert.equal(defender.system.health.value, 10);

    assert.equal(
      defender.getFlag("septaris", "appliedDamageAttacks"),
      undefined,
    );
  });

  it("refuse les dégâts si la défense a diminué", async () => {
    const { request, defender } = scenario();

    defender.system.baseDefense -= 2;

    const result = await applyDamageFromAttack(request, fixture.player);

    assert.equal(result.reason, "defenseChanged");

    assert.equal(result.applied, false);
    assert.deepEqual(defender.updateCalls, []);
  });

  it("détecte une modification des caractéristiques d'un PJ", async () => {
    const { request, defender } = scenario({
      defenderModel: CharacterData,
    });

    defender.system.characteristics.dexterity = 18;

    const result = await applyDamageFromAttack(request, fixture.player);

    assert.equal(result.reason, "defenseChanged");

    assert.deepEqual(defender.updateCalls, []);
  });

  it("détecte l'équipement d'une protection après le jet", async () => {
    const { request, defender } = scenario();

    defender.items.contents.push({
      type: "armor",

      system: {
        quantity: 1,
        equipped: true,
        defenseBonus: 2,
      },
    });

    assert.equal(defender.system.defense, 14);

    const result = await applyDamageFromAttack(request, fixture.player);

    assert.equal(result.reason, "defenseChanged");

    assert.deepEqual(defender.updateCalls, []);
  });

  it("détecte une modification de l'ajustement manuel", async () => {
    const { request, defender } = scenario();

    defender.system.defenseAdjustment = 1;

    const result = await applyDamageFromAttack(request, fixture.player);

    assert.equal(result.reason, "defenseChanged");

    assert.deepEqual(defender.updateCalls, []);
  });

  it("autorise une modification qui ne change pas la défense finale", async () => {
    const { request, defender } = scenario();

    defender.items.contents.push({
      type: "weapon",

      system: {
        weaponType: "manufactured",
        quantity: 1,
        equipped: true,
      },
    });

    const result = await applyDamageFromAttack(request, fixture.player);

    assert.equal(result.applied, true);
    assert.equal(result.damage, 7);
    assert.equal(result.remainingHealth, 3);
  });

  it("utilise la défense incluant les protections équipées", async () => {
    const attacker = fixture.actor(CharacterData, { weaponDamage: 3 });

    const defender = fixture.actor(NPCData, {
      defense: 12,
      health: 20,
    });

    defender.items.contents.push({
      type: "armor",

      system: {
        quantity: 1,
        equipped: true,
        defenseBonus: 2,
      },
    });

    const target = fixture.token(defender);

    const message = fixture.message({
      attacker,
      target,
      total: 18,
    });

    assert.equal(message.metadata.targetDefense, 14);

    const result = await applyDamageFromAttack(
      { messageUuid: message.uuid },
      fixture.player,
    );

    // 18 - 14 + 3 = 7 dégâts.
    assert.equal(result.applied, true);
    assert.equal(result.damage, 7);
    assert.equal(result.remainingHealth, 13);
  });

  it("préserve l'idempotence même si la défense change ensuite", async () => {
    const { request, defender } = scenario();

    const first = await applyDamageFromAttack(request, fixture.player);

    assert.equal(first.applied, true);

    defender.system.baseDefense += 5;

    const second = await applyDamageFromAttack(request, fixture.player);

    assert.deepEqual(second, {
      applied: false,
      alreadyApplied: true,
      damage: 0,
      remainingHealth: 3,
    });

    assert.equal(defender.updateCalls.length, 1);
  });

  it("refuse les anciennes métadonnées sans défense", async () => {
    const { request, message, defender } = scenario();

    delete message.metadata.targetDefense;

    await assert.rejects(
      applyDamageFromAttack(request, fixture.player),
      /Métadonnées d'attaque invalides/,
    );

    assert.deepEqual(defender.updateCalls, []);
  });

  for (const invalidDefense of [
    -1,
    0.5,
    "12",
    null,
    Number.NaN,
    Number.POSITIVE_INFINITY,
  ]) {
    it(`refuse une défense enregistrée invalide : ${invalidDefense}`, async () => {
      const { request, message, defender } = scenario();

      message.metadata.targetDefense = invalidDefense;

      await assert.rejects(
        applyDamageFromAttack(request, fixture.player),
        /Métadonnées d'attaque invalides/,
      );

      assert.deepEqual(defender.updateCalls, []);
    });
  }

  it("refuse une défense courante invalide", async () => {
    const { request, defender } = scenario();

    defender.system.baseDefense = Number.NaN;

    await assert.rejects(
      applyDamageFromAttack(request, fixture.player),
      /Défense de la cible invalide/,
    );

    assert.deepEqual(defender.updateCalls, []);
  });
});

async function assertDamageRefused(context, reason) {
  const { request, defender } = context;

  const health = defender.system.health.value;

  const result = await applyDamageFromAttack(request, fixture.player);

  assert.deepEqual(result, {
    applied: false,
    alreadyApplied: false,
    damage: 0,
    remainingHealth: health,
    reason,
  });

  assert.equal(defender.system.health.value, health);

  assert.deepEqual(defender.updateCalls, []);

  assert.equal(defender.getFlag("septaris", "appliedDamageAttacks"), undefined);
}

describe("Dégâts MJ — Cohérence de l'arme", () => {
  it("refuse une arme supprimée", async () => {
    const context = scenario();

    context.attacker.items.contents.length = 0;

    await assertDamageRefused(context, "weaponUnavailable");
  });

  it("refuse une arme manufacturée déséquipée", async () => {
    const context = scenario();

    context.attacker.items.contents[0].system.equipped = false;

    await assertDamageRefused(context, "weaponUnavailable");
  });

  it("refuse une arme transférée", async () => {
    const context = scenario();

    const weapon = context.attacker.items.contents[0];

    weapon.parent = fixture.actor(CharacterData);

    await assertDamageRefused(context, "weaponUnavailable");
  });

  it("refuse les références d'armes inconnues", async () => {
    const context = scenario();

    context.message.metadata.weaponUuid = "Actor.unknown.Item.weapon";

    await assertDamageRefused(context, "weaponUnavailable");
  });

  it("refuse une arme appartenant à un autre acteur", async () => {
    const context = scenario();

    const other = fixture.actor(CharacterData);

    context.message.metadata.weaponUuid = other.items.contents[0].uuid;

    await assertDamageRefused(context, "weaponUnavailable");
  });

  it("refuse une augmentation des dégâts fixes après le jet", async () => {
    const context = scenario();

    context.attacker.items.contents[0].system.damage = 5;

    await assertDamageRefused(context, "weaponChanged");
  });

  it("refuse une diminution des dégâts fixes après le jet", async () => {
    const context = scenario();

    context.attacker.items.contents[0].system.damage = 1;

    await assertDamageRefused(context, "weaponChanged");
  });

  it("refuse une modification des dégâts fixes dans les métadonnées", async () => {
    const context = scenario();

    context.message.metadata.weaponDamage = 10;
    context.message.metadata.expectedDamage = 14;

    await assertDamageRefused(context, "weaponChanged");
  });

  it("refuse un changement de catégorie d'arme", async () => {
    const context = scenario();

    const weapon = context.attacker.items.contents[0];

    weapon.system.weaponType = "natural";
    weapon.system.equipped = false;

    await assertDamageRefused(context, "weaponChanged");
  });

  it("autorise les modifications descriptives", async () => {
    const { attacker, request, defender } = scenario();

    const weapon = attacker.items.contents[0];

    weapon.name = "Nouvelle épée";
    weapon.img = "nouvelle-image.png";
    weapon.system.weight = 10;
    weapon.system.properties = "Description modifiée";

    const result = await applyDamageFromAttack(request, fixture.player);

    assert.equal(result.applied, true);
    assert.equal(result.damage, 7);
    assert.equal(defender.system.health.value, 3);
  });

  it("utilise une arme naturelle non équipée", async () => {
    const attacker = fixture.actor(CharacterData);
    const defender = fixture.actor(NPCData);

    const weapon = attacker.items.contents[0];

    weapon.system.weaponType = "natural";
    weapon.system.equipped = false;

    const target = fixture.token(defender);

    const message = fixture.message({
      attacker,
      target,
      total: 16,
    });

    const result = await applyDamageFromAttack(
      { messageUuid: message.uuid },
      fixture.player,
    );

    assert.equal(result.applied, true);
    assert.equal(result.damage, 7);
  });

  it("applique une attaque à mains nues", async () => {
    const { request, message } = scenario({
      weaponDamage: 0,
    });

    assert.equal(message.metadata.weaponUuid, null);

    const result = await applyDamageFromAttack(request, fixture.player);

    assert.equal(result.applied, true);
    assert.equal(result.damage, 4);
    assert.equal(result.remainingHealth, 6);
  });
});

describe("Dégâts MJ — Bonus et cohérence numérique", () => {
  for (const [damageBonus, expected] of [
    [2, 9],
    [-2, 5],
    [-10, 0],
  ]) {
    it(`applique un modificateur de ${damageBonus}`, async () => {
      const { request, defender } = scenario({ damageBonus });

      const result = await applyDamageFromAttack(request, fixture.player);

      assert.equal(result.damage, expected);
      assert.equal(result.applied, expected > 0);

      assert.equal(defender.system.health.value, 10 - expected);
    });
  }

  it("double uniquement la marge lors d'une Prouesse", async () => {
    const { request } = scenario({
      health: 20,
      feat: 10,
      damageBonus: 2,
    });

    const result = await applyDamageFromAttack(request, fixture.player);

    assert.equal(result.damage, 13);
    assert.equal(result.remainingHealth, 7);
  });

  it("refuse des dégâts annoncés différents du recalcul", async () => {
    const context = scenario();

    context.message.metadata.expectedDamage = 50;

    await assertDamageRefused(context, "damageMismatch");
  });

  it("refuse un bonus modifié sans mise à jour des dégâts annoncés", async () => {
    const context = scenario();

    context.message.metadata.damageBonus = 4;

    await assertDamageRefused(context, "damageMismatch");
  });

  it("refuse un bonus fractionnaire dans les métadonnées", async () => {
    const { request, message, defender } = scenario();

    message.metadata.damageBonus = 1.5;

    await assert.rejects(
      applyDamageFromAttack(request, fixture.player),
      /Métadonnées d'attaque invalides/,
    );

    assert.deepEqual(defender.updateCalls, []);
  });

  it("refuse un total de dé fractionnaire", async () => {
    const { request, message, defender } = scenario();

    message.rolls[0] = {
      total: 16.5,
      formula: "1d20",
    };

    await assert.rejects(
      applyDamageFromAttack(request, fixture.player),
      /Résultat de dé invalide/,
    );

    assert.deepEqual(defender.updateCalls, []);
  });
});

describe("Dégâts MJ — Cohérence de la Prouesse", () => {
  it("refuse une modification du dé de Prouesse", async () => {
    const context = scenario({
      feat: 10,
    });

    context.attacker.system.featDice = 8;

    await assertDamageRefused(context, "featChanged");
  });

  it("refuse un dé de Prouesse manquant", async () => {
    const context = scenario({
      feat: 10,
    });

    context.message.rolls.pop();

    await assertDamageRefused(context, "featChanged");
  });

  it("refuse un dé supplémentaire non déclaré", async () => {
    const context = scenario();

    context.message.rolls.push({
      total: 10,
      formula: "1d10",
    });

    await assertDamageRefused(context, "featChanged");
  });

  for (const formula of [undefined, "1d8", "2d10", "1d10+1"]) {
    it(`refuse une formule de Prouesse incohérente : ${formula}`, async () => {
      const context = scenario({
        feat: 10,
      });

      context.message.rolls[1] = {
        total: 10,
        formula,
      };

      await assertDamageRefused(context, "featChanged");
    });
  }

  for (const total of [-1, 0, 11]) {
    it(`refuse un résultat de Prouesse hors limites : ${total}`, async () => {
      const context = scenario({
        feat: 10,
      });

      context.message.rolls[1] = {
        total,
        formula: "1d10",
      };

      await assertDamageRefused(context, "featChanged");
    });
  }

  it("accepte une formule équivalente normalisée", async () => {
    const { request, message } = scenario({
      feat: 10,
      health: 20,
    });

    message.rolls[1] = {
      total: 10,
      formula: " 1D10 ",
    };

    const result = await applyDamageFromAttack(request, fixture.player);

    assert.equal(result.applied, true);
    assert.equal(result.damage, 11);
  });

  it("refuse une Prouesse déclarée pour un PNJ", async () => {
    const context = scenario({
      attackerModel: NPCData,
      feat: 10,
    });

    context.message.metadata.featDie = 10;

    await assertDamageRefused(context, "featChanged");
  });
});

describe("Dégâts MJ — Identité et intégrité des documents", () => {
  it("refuse un token associé à un nouvel acteur", async () => {
    const context = scenario();

    const replacement = fixture.actor(NPCData);

    context.target.actor = replacement;

    await assertDamageRefused(context, "targetChanged");

    assert.equal(replacement.system.health.value, 10);

    assert.deepEqual(replacement.updateCalls, []);
  });

  it("refuse une identité de défenseur modifiée dans les métadonnées", async () => {
    const context = scenario();

    context.message.metadata.targetActorUuid = "Actor.other";

    await assertDamageRefused(context, "targetChanged");
  });

  it("préserve l'idempotence après suppression de l'arme", async () => {
    const { attacker, defender, request } = scenario();

    const first = await applyDamageFromAttack(request, fixture.player);

    assert.equal(first.applied, true);

    attacker.items.contents.length = 0;

    const second = await applyDamageFromAttack(request, fixture.player);

    assert.deepEqual(second, {
      applied: false,
      alreadyApplied: true,
      damage: 0,
      remainingHealth: 3,
    });

    assert.equal(defender.updateCalls.length, 1);
  });

  it("signale une mise à jour documentaire annulée", async () => {
    const { request, defender } = scenario();

    defender.update = async () => undefined;

    await assert.rejects(
      applyDamageFromAttack(request, fixture.player),
      /Mise à jour des dégâts refusée/,
    );

    assert.equal(defender.system.health.value, 10);

    assert.equal(
      defender.getFlag("septaris", "appliedDamageAttacks"),
      undefined,
    );
  });
});
