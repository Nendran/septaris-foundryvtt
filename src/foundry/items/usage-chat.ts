import { SYSTEM_PATH } from "../constants.js";

import { getDefaultRollMessageMode } from "../rolls/chat-message-modes.js";

export type ItemUsageTemplate = "consumable" | "ability" | "action";

export async function publishItemUsage(
  actor: foundry.documents.Actor,
  template: ItemUsageTemplate,
  data: Record<string, unknown>,
): Promise<void> {
  const content = await foundry.applications.handlebars.renderTemplate(
    `${SYSTEM_PATH}/templates/chat/${template}.hbs`,
    data,
  );

  const chatData = {
    speaker: ChatMessage.getSpeaker({
      actor,
      token: actor.token ?? undefined,
    }),

    content,

    style: CONST.CHAT_MESSAGE_STYLES.OTHER,
  };

  ChatMessage.applyMode(chatData, getDefaultRollMessageMode());

  const message = await ChatMessage.create(chatData);

  if (!message) {
    throw new Error("SEPTARIS | Message d'utilisation non enregistré");
  }
}
