/**
 * The built-in PDF fonts know the letters of western Europe only. Other
 * accents are dropped ("Nguyễn" becomes "Nguyen"), so a name never breaks a
 * document.
 */
// The letters of Windows-1252 that are not in Latin-1.
const EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";

const fits = (letter: string) => {
  const code = letter.codePointAt(0) ?? 0;
  return (
    letter === "\n" ||
    (code >= 0x20 && code <= 0x7e) ||
    (code >= 0xa0 && code <= 0xff) ||
    EXTRA.includes(letter)
  );
};

export const printable = (text: string): string =>
  [...text.normalize("NFC")]
    .map((letter) => {
      if (fits(letter)) return letter;
      if (/\s/.test(letter)) return " ";
      const base = letter
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .replace("đ", "d")
        .replace("Đ", "D");
      return [...base].every(fits) ? base : "?";
    })
    .join("");
