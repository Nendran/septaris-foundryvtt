import { CharacterData } from "../../data/actor/character.js";
import { NPCData } from "../../data/actor/npc.js";
import { calculateDamage } from "../../rules/conflit/damage.js";
import { isValidWeaponDamage } from "../../rules/item/weapon.js";
import { resolveAction } from "../../rules/resolution/resolution.js";
import { resolveAttackWeapon } from "../items/weapons.js";
import {
  type AttackRefusalReason,
  isAttackMetadata,
} from "./attack-metadata.js";

export interface DamageRequest {
  messageUuid: string;
}

export interface DamageResult {
  applied: boolean;
  alreadyApplied: boolean;
  damage: number;
  remainingHealth: number;

  reason?: AttackRefusalReason;
}

const SCOPE = "septaris";
const HISTORY_FLAG = "appliedDamageAttacks";
const HISTORY_LIMIT = 100;

// Sérialisation des mises à jour par acteur.
const pendingUpdates = new Map<string, Promise<void>>();

function readRollData(value: unknown): Record<string, unknown> {
  const data: unknown = typeof value === "string" ? JSON.parse(value) : value;

  if (typeof data !== "object" || data === null) {
    throw new Error("SEPTARIS | Jet invalide");
  }

  return data as Record<string, unknown>;
}

function readRollTotal(value: unknown): number {
  const data = readRollData(value);

  const total = data.total;

  if (typeof total !== "number" || !Number.isSafeInteger(total)) {
    throw new Error("SEPTARIS | Résultat de dé invalide");
  }

  return total;
}

function readRollFormula(value: unknown): string {
  const data = readRollData(value);

  if (typeof data.formula !== "string") {
    return "";
  }

  return data.formula.replace(/\s+/g, "").toLowerCase();
}

function refuseDamage(
  remainingHealth: number,
  reason: AttackRefusalReason,
): DamageResult {
  return {
    applied: false,
    alreadyApplied: false,
    damage: 0,
    remainingHealth,
    reason,
  };
}

async function serializeUpdate<T>(
  key: string,
  operation: () => Promise<T>,
): Promise<T> {
  const previous = pendingUpdates.get(key) ?? Promise.resolve();

  let release!: () => void;

  const current = new Promise<void>((resolve) => {
    release = resolve;
  });

  const tail = previous.then(() => current);
  pendingUpdates.set(key, tail);

  await previous;

  try {
    return await operation();
  } finally {
    release();

    if (pendingUpdates.get(key) === tail) {
      pendingUpdates.delete(key);
    }
  }
}

export async function applyDamageFromAttack(
  request: DamageRequest,
  sender: foundry.documents.User,
): Promise<DamageResult> {
  if (!game.user?.isGM) {
    throw new Error("SEPTARIS | Exécution réservée au MJ");
  }

  if (!sender?.id) {
    throw new Error("SEPTARIS | Émetteur non identifié");
  }

  if (
    typeof request?.messageUuid !== "string" ||
    !request.messageUuid.startsWith("ChatMessage.")
  ) {
    throw new Error("SEPTARIS | Référence d'attaque invalide");
  }

  const message = await foundry.utils.fromUuid(request.messageUuid);

  if (!(message instanceof foundry.documents.ChatMessage)) {
    throw new Error("SEPTARIS | Message d'attaque introuvable");
  }

  // Le message doit provenir de l'utilisateur qui demande l'application.
  if (message.author?.id !== sender.id) {
    throw new Error("SEPTARIS | Auteur de l'attaque invalide");
  }

  const metadata: unknown = message.getFlag(SCOPE, "attack");

  if (!isAttackMetadata(metadata)) {
    throw new Error("SEPTARIS | Métadonnées d'attaque invalides");
  }

  const attacker = await foundry.utils.fromUuid(metadata.attackerUuid);
  const targetToken = await foundry.utils.fromUuid(metadata.targetTokenUuid);

  if (!(attacker instanceof foundry.documents.Actor)) {
    throw new Error("SEPTARIS | Attaquant introuvable");
  }

  if (!(targetToken instanceof foundry.documents.TokenDocument)) {
    throw new Error("SEPTARIS | Token ciblé introuvable");
  }

  const defender = targetToken.actor;

  if (!(defender instanceof foundry.documents.Actor)) {
    throw new Error("SEPTARIS | Défenseur introuvable");
  }

  const attackerSystem = attacker.system;
  const defenderSystem = defender.system;

  if (
    !(attackerSystem instanceof CharacterData) &&
    !(attackerSystem instanceof NPCData)
  ) {
    throw new Error("SEPTARIS | Modèle d'attaquant invalide");
  }

  if (
    !(defenderSystem instanceof CharacterData) &&
    !(defenderSystem instanceof NPCData)
  ) {
    throw new Error("SEPTARIS | Modèle de défenseur invalide");
  }

  // Le demandeur doit pouvoir jouer cet attaquant.
  if (!sender.isGM && !attacker.testUserPermission(sender, "OWNER")) {
    throw new Error("SEPTARIS | Attaquant non autorisé");
  }

  // Vérification du personnage associé au message.
  if (message.speakerActor?.uuid !== attacker.uuid) {
    throw new Error("SEPTARIS | Attaquant différent du jet enregistré");
  }

  if (!Array.isArray(message.rolls) || message.rolls.length < 1) {
    throw new Error("SEPTARIS | Aucun jet d'attaque enregistré");
  }

  // Les informations de la cible sont relues sur la session MJ.
  return serializeUpdate(defender.uuid, async () => {
    const currentAttacker = await foundry.utils.fromUuid(metadata.attackerUuid);
    // ------------------------------------------------
    // Relecture de la cible après l'attente éventuelle
    // dans la file de traitement
    // ------------------------------------------------

    const currentTargetToken = await foundry.utils.fromUuid(
      metadata.targetTokenUuid,
    );

    if (
      !(currentTargetToken instanceof foundry.documents.TokenDocument) ||
      !(currentTargetToken.actor instanceof foundry.documents.Actor) ||
      currentTargetToken.actor.uuid !== metadata.targetActorUuid ||
      currentTargetToken.actor.uuid !== defender.uuid
    ) {
      return refuseDamage(defenderSystem.health.value, "targetChanged");
    }

    const currentDefender = currentTargetToken.actor;

    const currentDefenderSystem = currentDefender.system;

    if (
      !(currentDefenderSystem instanceof CharacterData) &&
      !(currentDefenderSystem instanceof NPCData)
    ) {
      throw new Error("SEPTARIS | Modèle de défenseur invalide");
    }

    const currentHealth = currentDefenderSystem.health.value;

    // ------------------------------------------------
    // Historique et idempotence
    // ------------------------------------------------

    const rawHistory: unknown = currentDefender.getFlag(SCOPE, HISTORY_FLAG);

    const history: string[] = Array.isArray(rawHistory)
      ? rawHistory.filter((value): value is string => typeof value === "string")
      : [];

    if (history.includes(request.messageUuid)) {
      return {
        applied: false,
        alreadyApplied: true,
        damage: 0,
        remainingHealth: currentHealth,
      };
    }

    // ------------------------------------------------
    // Relecture de l'attaquant et de ses permissions
    // ------------------------------------------------

    if (!(currentAttacker instanceof foundry.documents.Actor)) {
      throw new Error("SEPTARIS | Attaquant introuvable");
    }

    const currentAttackerSystem = currentAttacker.system;

    if (
      !(currentAttackerSystem instanceof CharacterData) &&
      !(currentAttackerSystem instanceof NPCData)
    ) {
      throw new Error("SEPTARIS | Modèle d'attaquant invalide");
    }

    if (!sender.isGM && !currentAttacker.testUserPermission(sender, "OWNER")) {
      throw new Error("SEPTARIS | Attaquant non autorisé");
    }

    // ------------------------------------------------
    // Vérification de la défense
    // ------------------------------------------------

    const currentDefense = currentDefenderSystem.defense;

    if (!isValidWeaponDamage(currentDefense)) {
      throw new Error("SEPTARIS | Défense de la cible invalide");
    }

    if (currentDefense !== metadata.targetDefense) {
      return refuseDamage(currentHealth, "defenseChanged");
    }

    // ------------------------------------------------
    // Vérification de l'arme
    // ------------------------------------------------

    const weapon = resolveAttackWeapon(currentAttacker, metadata.weaponUuid);

    if (!weapon) {
      return refuseDamage(currentHealth, "weaponUnavailable");
    }

    if (
      weapon.damage !== metadata.weaponDamage ||
      weapon.weaponType !== metadata.weaponType
    ) {
      return refuseDamage(currentHealth, "weaponChanged");
    }

    // ------------------------------------------------
    // Vérification du jet principal
    // ------------------------------------------------

    const total = readRollTotal(message.rolls[0]);

    // ------------------------------------------------
    // Vérification de la Prouesse
    // ------------------------------------------------

    let featSuccess = false;

    if (metadata.featDie === null) {
      // Une attaque sans Prouesse ne doit contenir
      // qu'un seul jet.
      if (message.rolls.length !== 1) {
        return refuseDamage(currentHealth, "featChanged");
      }
    } else {
      if (
        !(currentAttackerSystem instanceof CharacterData) ||
        currentAttackerSystem.featDice !== metadata.featDie ||
        message.rolls.length !== 2
      ) {
        return refuseDamage(currentHealth, "featChanged");
      }

      const featRoll = message.rolls[1];

      const featTotal = readRollTotal(featRoll);

      const featFormula = readRollFormula(featRoll);

      if (
        featFormula !== `1d${metadata.featDie}` ||
        featTotal < 1 ||
        featTotal > metadata.featDie
      ) {
        return refuseDamage(currentHealth, "featChanged");
      }

      featSuccess = featTotal === metadata.featDie;
    }

    // ------------------------------------------------
    // Recalcul de la résolution
    // ------------------------------------------------

    const resolution = resolveAction({
      total,
      target: currentDefense,
      featSuccess,
    });

    if (!Number.isSafeInteger(resolution.finalMargin)) {
      throw new Error("SEPTARIS | Marge d'attaque invalide");
    }

    // Les dégâts fixes proviennent de l'arme relue
    // sur la session du MJ.
    const damage = resolution.success
      ? calculateDamage(
          resolution.finalMargin,
          weapon.damage,
          metadata.damageBonus,
        )
      : 0;

    if (!isValidWeaponDamage(damage)) {
      throw new Error("SEPTARIS | Dégâts invalides");
    }

    // ------------------------------------------------
    // Cohérence avec les dégâts annoncés
    // ------------------------------------------------

    if (damage !== metadata.expectedDamage) {
      return refuseDamage(currentHealth, "damageMismatch");
    }

    if (damage === 0) {
      return {
        applied: false,
        alreadyApplied: false,
        damage: 0,
        remainingHealth: currentHealth,
      };
    }

    // ------------------------------------------------
    // Persistance
    // ------------------------------------------------

    const remainingHealth = Math.max(0, currentHealth - damage);

    const updated = await currentDefender.update({
      "system.health.value": remainingHealth,

      [`flags.${SCOPE}.${HISTORY_FLAG}`]: [
        ...history.slice(-(HISTORY_LIMIT - 1)),
        request.messageUuid,
      ],
    });

    if (!updated) {
      throw new Error("SEPTARIS | Mise à jour des dégâts refusée");
    }

    return {
      applied: true,
      alreadyApplied: false,
      damage,
      remainingHealth,
    };
  });
}
