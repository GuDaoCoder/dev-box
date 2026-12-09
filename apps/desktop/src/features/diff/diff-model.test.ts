import { Chunk } from "@codemirror/merge";
import { Text } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import {
  comparisonConfig,
  decodeComparisonFile,
  DIFF_BYTE_LIMIT,
  DIFF_LINE_LIMIT,
  textLimitError,
  whitespaceDiff,
} from "./diff-model";

const chunks = (left: string, right: string, ignore = false, enabled = true) =>
  Chunk.build(
    Text.of(left.split("\n")),
    Text.of(right.split("\n")),
    comparisonConfig(enabled, ignore),
  );
const buffer = (...bytes: number[]) => new Uint8Array(bytes).buffer;

describe("文本对比模型", () => {
  it("正确识别相同文本、插入、删除、空文档以及末尾换行", () => {
    expect(chunks("中文😀", "中文😀")).toHaveLength(0);
    expect(chunks("", "new")).toHaveLength(1);
    expect(chunks("old", "")).toHaveLength(1);
    expect(chunks("", "")).toHaveLength(0);
    expect(chunks("line", "line\n")).toHaveLength(1);
  });

  it("保留多处差异，点击对比前不计算差异", () => {
    const a = "first\nkeep 1\nkeep 2\nkeep 3\nlast";
    const b = "changed\nkeep 1\nkeep 2\nkeep 3\nother";
    expect(chunks(a, b)).toHaveLength(2);
    expect(chunks(a, b, false, false)).toHaveLength(0);
  });

  it("忽略空格和 Tab，但仍比较换行和大小写", () => {
    expect(chunks(" a \t b\nc", "ab\n c", true)).toHaveLength(0);
    expect(chunks(" \t", "", true)).toHaveLength(0);
    expect(chunks("a\nb", "ab", true)).toHaveLength(1);
    expect(chunks("Ab", "ab", true)).toHaveLength(1);
    expect(chunks("a b", "ab")).toHaveLength(1);
  });

  it("忽略空白后仍映射到原文字符位置，支持中文和 emoji", () => {
    const a = " 中文 😀 a ";
    const b = "中文\t😀 b";
    const changes = whitespaceDiff(a, b);
    expect(changes).toHaveLength(1);
    expect(a.slice(changes[0]!.fromA, changes[0]!.toA)).toBe("a");
    expect(b.slice(changes[0]!.fromB, changes[0]!.toB)).toBe("b");
    for (const [left, right] of [
      ["", " a"],
      ["a ", ""],
      [" a b", "a c b"],
      ["a\nb", "ab"],
    ]) {
      for (const change of whitespaceDiff(left!, right!)) {
        expect(change.fromA).toBeGreaterThanOrEqual(0);
        expect(change.toA).toBeLessThanOrEqual(left!.length);
        expect(change.toA).toBeGreaterThanOrEqual(change.fromA);
        expect(change.fromB).toBeGreaterThanOrEqual(0);
        expect(change.toB).toBeLessThanOrEqual(right!.length);
        expect(change.toB).toBeGreaterThanOrEqual(change.fromB);
      }
    }
  });

  it("读取 UTF-8、BOM、GBK 并统一换行", () => {
    expect(decodeComparisonFile(new TextEncoder().encode("中文\r\na\rb").buffer)).toEqual({
      text: "中文\na\nb",
      encoding: "UTF-8",
    });
    expect(decodeComparisonFile(buffer(0xef, 0xbb, 0xbf, 0x61))).toEqual({
      text: "a",
      encoding: "UTF-8 BOM",
    });
    expect(decodeComparisonFile(buffer(0xd6, 0xd0, 0xce, 0xc4))).toEqual({
      text: "中文",
      encoding: "GBK",
    });
    expect(decodeComparisonFile(buffer(0xff, 0xfe, 0x2d, 0x4e))).toEqual({
      text: "中",
      encoding: "UTF-16 LE",
    });
    expect(decodeComparisonFile(buffer(0xfe, 0xff, 0x4e, 0x2d))).toEqual({
      text: "中",
      encoding: "UTF-16 BE",
    });
  });

  it("拒绝二进制、损坏的编码和超限内容", () => {
    expect(() => decodeComparisonFile(buffer(0, 1, 2))).toThrow("BINARY_FILE");
    expect(() => decodeComparisonFile(buffer(0xff, 0xfe, 0x61))).toThrow("INVALID_ENCODING");
    expect(() => decodeComparisonFile(buffer(0xef, 0xbb, 0xbf, 0xff))).toThrow("INVALID_ENCODING");
    expect(() => decodeComparisonFile(new ArrayBuffer(DIFF_BYTE_LIMIT + 1))).toThrow("TOO_LARGE");
    expect(textLimitError("a".repeat(DIFF_BYTE_LIMIT))).toBeNull();
    expect(textLimitError("中".repeat(Math.ceil(DIFF_BYTE_LIMIT / 3)))).toBe("TOO_LARGE");
    expect(textLimitError("\n".repeat(DIFF_LINE_LIMIT - 1))).toBeNull();
    expect(textLimitError("\n".repeat(DIFF_LINE_LIMIT))).toBe("TOO_MANY_LINES");
  });
});
