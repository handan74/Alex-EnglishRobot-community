// English IPA includes modifier letters and Greek theta. Allow the symbols,
// never exempt a whole /.../ or [...] span from the language check.
const ipaExtras = /[ˈˌːˑʰʲʷ˞ˡⁿθ]/gu;
// The model prompt handles languages that also use the Latin alphabet.
export function hasNonLatinText(text) {
  return /(?!\p{Script=Latin})\p{L}/u.test(text.replace(ipaExtras, ""));
}

export const englishFallback = "I had trouble putting that into English. Could you send it again?";
