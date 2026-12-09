import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { EditorView } from "@codemirror/view";
import { Transaction } from "@codemirror/state";
import { undo } from "@codemirror/commands";
import { beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { TextDiffView } from "./TextDiffView";

function editor(side: "Left" | "Right") {
  return EditorView.findFromDOM(screen.getByRole("textbox", { name: side }))!;
}
function input(side: "Left" | "Right", text: string) {
  act(() => {
    const view = editor(side);
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
  });
}
function choose(side: "a" | "b", name: string, bytes: Uint8Array) {
  const file = new File([bytes.buffer as ArrayBuffer], name);
  Object.defineProperty(file, "arrayBuffer", { value: vi.fn().mockResolvedValue(bytes.buffer) });
  fireEvent.change(document.querySelector(`input[data-side="${side}"]`)!, {
    target: { files: [file] },
  });
}

describe("TextDiffView", () => {
  beforeEach(async () => {
    Range.prototype.getClientRects = () => [new DOMRect(0, 0, 1, 16)] as unknown as DOMRectList;
    Range.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 1, 16);
    await i18n.changeLanguage("en-US");
  });

  it("初始为空，手动对比后可循环定位，并在编辑后更新差异", async () => {
    render(<TextDiffView />);
    expect(editor("Left").state.doc.toString()).toBe("");
    expect(editor("Right").state.doc.toString()).toBe("");
    expect(screen.getByRole("button", { name: "Compare" })).toBeDisabled();
    const left = "first\nkeep 1\nkeep 2\nkeep 3\nlast";
    input("Left", left);
    input("Right", "changed\nkeep 1\nkeep 2\nkeep 3\nother");
    expect(document.querySelector(".cm-changedText")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Compare" }));
    expect(await screen.findByText("1 / 2 differences")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("2 / 2 differences")).toBeVisible();
    expect(editor("Left").state.selection.main.head).toBe(left.lastIndexOf("last"));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("1 / 2 differences")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(screen.getByText("2 / 2 differences")).toBeVisible();
    input("Right", left);
    expect(await screen.findByText("No differences")).toBeVisible();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  });

  it("忽略空白不修改原文，切换选项保留撤销记录和换行设置", async () => {
    render(<TextDiffView />);
    input("Left", "a b");
    input("Right", "ab");
    fireEvent.click(screen.getByRole("button", { name: "Compare" }));
    expect(await screen.findByText("1 / 1 differences")).toBeVisible();
    fireEvent.click(screen.getByRole("checkbox", { name: "Ignore Whitespace" }));
    expect(await screen.findByText("No differences")).toBeVisible();
    expect(editor("Left").state.doc.toString()).toBe("a b");
    fireEvent.click(screen.getByRole("checkbox", { name: "Ignore Whitespace" }));
    expect(await screen.findByText("1 / 1 differences")).toBeVisible();
    act(() => {
      undo(editor("Right"));
    });
    expect(editor("Right").state.doc.toString()).toBe("");
    fireEvent.click(screen.getByRole("checkbox", { name: "Word Wrap" }));
    expect(document.querySelector(".cm-lineWrapping")).toBeNull();
  });

  it("加载文件、拒绝二进制并保留输入，支持交换与清空", async () => {
    render(<TextDiffView />);
    choose("a", "left.json", new TextEncoder().encode("{\r\n}\r\n"));
    await waitFor(() => expect(editor("Left").state.doc.toString()).toBe("{\n}\n"));
    expect(screen.getByText("left.json")).toBeVisible();
    input("Right", "original");
    choose("b", "binary.bin", new Uint8Array([0, 1]));
    expect(await screen.findByRole("alert")).toHaveTextContent("Binary files are not supported");
    expect(editor("Right").state.doc.toString()).toBe("original");
    fireEvent.click(screen.getByRole("button", { name: "Swap" }));
    expect(editor("Left").state.doc.toString()).toBe("original");
    expect(editor("Right").state.doc.toString()).toBe("{\n}\n");
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(editor("Left").state.doc.toString()).toBe("");
    expect(editor("Right").state.doc.toString()).toBe("");
    expect(screen.queryByText("left.json")).toBeNull();
    expect(screen.getByRole("button", { name: "Compare" })).toBeDisabled();
  });

  it("清空时取消未完成的文件读取，不让旧结果回填", async () => {
    render(<TextDiffView />);
    let resolve!: (buffer: ArrayBuffer) => void;
    const file = new File(["late"], "late.txt");
    Object.defineProperty(file, "arrayBuffer", {
      value: () =>
        new Promise<ArrayBuffer>((done) => {
          resolve = done;
        }),
    });
    fireEvent.change(document.querySelector('input[data-side="a"]')!, {
      target: { files: [file] },
    });
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    await act(async () => {
      resolve(new TextEncoder().encode("late").buffer);
      await Promise.resolve();
    });
    expect(editor("Left").state.doc.toString()).toBe("");
    expect(screen.queryByText("late.txt")).toBeNull();
  });

  it("文件读取期间的用户编辑优先，不被迟到的文件覆盖", async () => {
    render(<TextDiffView />);
    let resolve!: (buffer: ArrayBuffer) => void;
    const file = new File(["late"], "late.txt");
    Object.defineProperty(file, "arrayBuffer", {
      value: () =>
        new Promise<ArrayBuffer>((done) => {
          resolve = done;
        }),
    });
    fireEvent.change(document.querySelector('input[data-side="a"]')!, {
      target: { files: [file] },
    });
    act(() =>
      editor("Left").dispatch({
        changes: { from: 0, insert: "my text" },
        annotations: Transaction.userEvent.of("input.paste"),
      }),
    );
    await act(async () => {
      resolve(new TextEncoder().encode("late").buffer);
      await Promise.resolve();
    });
    expect(editor("Left").state.doc.toString()).toBe("my text");
    expect(screen.queryByText("late.txt")).toBeNull();
    expect(screen.getByRole("button", { name: "Select left file" })).toBeEnabled();
  });
});
