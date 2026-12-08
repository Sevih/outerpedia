/** Accès au PERSONAL GIFT des héros (`data/generated/personal-gift.json`) — guide Heroes Growth. */
import type { PersonalGiftFile } from '@contracts';
import personalGiftData from '@data/generated/personal-gift.json';

const PERSONAL_GIFT = personalGiftData as unknown as PersonalGiftFile;

export function getPersonalGift(): PersonalGiftFile {
  return PERSONAL_GIFT;
}
