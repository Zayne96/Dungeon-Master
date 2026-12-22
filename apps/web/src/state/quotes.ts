/** Straight quotes from a book or a model, turned the way print turns them. */
export const curly = (text: string): string =>
  text
    .replace(/(^|[\s([{—–-])"/g, "$1“")
    .replace(/"/g, "”")
    .replace(/(^|[\s([{“—–])'/g, "$1‘")
    .replace(/'/g, "’");
