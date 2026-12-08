/**
 * What to send when someone picks an answer to Scout's question. Most answers finish the sentence they already said
 * ("sunscreen ads" + "Under ₹500"); "Restore revision 2" is a whole command, and only works when sent by itself.
 */
export function answerWith(said: string, option: string): string {
  return /^restore revision \d+$/i.test(option) ? option : `${said} ${option}`.trim();
}
