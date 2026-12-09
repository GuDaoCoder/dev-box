import { Change, diff, type DiffConfig } from "@codemirror/merge";

export const DIFF_BYTE_LIMIT = 2 * 1024 * 1024;
export const DIFF_LINE_LIMIT = 20_000;
const diffBudget: DiffConfig = { scanLimit: 1000, timeout: 80 };

export function textLimitError(text: string): string | null {
  if (new TextEncoder().encode(text).byteLength > DIFF_BYTE_LIMIT) return "TOO_LARGE";
  let lines = 1;
  for (const character of text) {
    if (character === "\n" && ++lines > DIFF_LINE_LIMIT) return "TOO_MANY_LINES";
  }
  return null;
}

function withoutWhitespace(text: string) {
  const offsets: number[] = [];
  const characters: string[] = [];
  for (let index = 0; index < text.length; index++) {
    if (text[index] === " " || text[index] === "\t") continue;
    offsets.push(index);
    characters.push(text[index]!);
  }
  return { text: characters.join(""), offsets, length: text.length };
}

export function whitespaceDiff(left: string, right: string): readonly Change[] {
  const a = withoutWhitespace(left);
  const b = withoutWhitespace(right);
  const start = (source: typeof a, position: number) => source.offsets[position] ?? source.length;
  const end = (source: typeof a, from: number, to: number) =>
    to === from ? start(source, from) : (source.offsets[to - 1] ?? source.length - 1) + 1;
  // 仅在副本中忽略水平空白，再映射回原文坐标，不改写用户输入。
  return diff(a.text, b.text, diffBudget).map(
    (change) =>
      new Change(
        start(a, change.fromA),
        end(a, change.fromA, change.toA),
        start(b, change.fromB),
        end(b, change.fromB, change.toB),
      ),
  );
}

export function comparisonConfig(enabled: boolean, ignoreWhitespace: boolean): DiffConfig {
  if (!enabled) return { override: () => [] };
  return ignoreWhitespace ? { ...diffBudget, override: whitespaceDiff } : diffBudget;
}

export function decodeComparisonFile(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes.length > DIFF_BYTE_LIMIT) throw new Error("TOO_LARGE");
  let text: string;
  let encoding = "UTF-8";
  const decode = (label: string, offset = 0) =>
    new TextDecoder(label, { fatal: true }).decode(bytes.subarray(offset));
  try {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) {
      text = decode("utf-16le", 2);
      encoding = "UTF-16 LE";
    } else if (bytes[0] === 0xfe && bytes[1] === 0xff) {
      text = decode("utf-16be", 2);
      encoding = "UTF-16 BE";
    } else if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
      text = decode("utf-8", 3);
      encoding = "UTF-8 BOM";
    } else {
      try {
        text = decode("utf-8");
      } catch {
        text = decode("gbk");
        encoding = "GBK";
      }
    }
  } catch {
    throw new Error("INVALID_ENCODING");
  }
  if (/\p{Cc}/u.test(text.replace(/[\n\r\t]/g, ""))) throw new Error("BINARY_FILE");
  text = text.replace(/\r\n?/g, "\n");
  const error = textLimitError(text);
  if (error) throw new Error(error);
  return { text, encoding };
}
