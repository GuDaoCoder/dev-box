import { expect, test } from "@playwright/test";
import { Buffer } from "node:buffer";

test("文本对比：双栏编辑、高亮、跳转、忽略空白以及切换 Tab 保留内容", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Text Diff", exact: true }).click();
  const left = page.getByRole("textbox", { name: "Left", exact: true });
  const right = page.getByRole("textbox", { name: "Right", exact: true });
  await expect(left).toHaveText("");
  await expect(right).toHaveText("");
  await expect(page.getByRole("button", { name: "Compare", exact: true })).toBeDisabled();
  await left.fill("first\nkeep 1\nkeep 2\nkeep 3\nlast");
  await right.fill("changed\nkeep 1\nkeep 2\nkeep 3\nother");
  await expect(page.locator(".cm-changedText")).toHaveCount(0);
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await expect(page.locator(".diff-summary")).toHaveText("1 / 2 differences");
  await expect(page.locator(".cm-changedText").first()).toBeVisible();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.locator(".diff-summary")).toHaveText("2 / 2 differences");
  await page.getByRole("button", { name: "Previous", exact: true }).click();
  await expect(page.locator(".diff-summary")).toHaveText("1 / 2 differences");
  // 模拟编辑器的全选粘贴，避免浏览器 fill 将行对齐占位控件当作换行。
  await left.click();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.insertText("a b");
  await right.click();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.insertText("ab");
  await page.getByRole("checkbox", { name: "Ignore Whitespace", exact: true }).check();
  await expect(page.locator(".diff-summary")).toHaveText("No differences");
  await expect(left).toHaveText("a b");
  await page.getByRole("tab", { name: "JSON Tool", exact: true }).click();
  await page.getByRole("tab", { name: "Text Diff", exact: true }).click();
  await expect(left).toHaveText("a b");
  await page.getByRole("button", { name: "Swap", exact: true }).click();
  await expect(left).toHaveText("ab");
  await expect(right).toHaveText("a b");
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(left).toHaveText("");
  await expect(right).toHaveText("");
});

test("文本对比：选择文件并按格式高亮，拒绝二进制而不清空文本", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Text Diff", exact: true }).click();
  const left = page.getByRole("textbox", { name: "Left", exact: true });
  await page.locator('input[data-side="a"]').setInputFiles({
    name: "left.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"name":"中文","ok":true}\r\n'),
  });
  await expect(page.locator(".diff-source-title").first()).toContainText("left.json");
  await expect(left).toContainText('"name"');
  await expect
    .poll(async () =>
      left
        .locator(".cm-line span")
        .evaluateAll((nodes) =>
          nodes.some(
            (node) => getComputedStyle(node).color !== getComputedStyle(node.parentElement!).color,
          ),
        ),
    )
    .toBe(true);
  await page.locator('input[data-side="a"]').setInputFiles({
    name: "binary.bin",
    mimeType: "application/octet-stream",
    buffer: Buffer.from([0, 1, 2]),
  });
  await expect(page.getByRole("alert")).toContainText("Binary files are not supported");
  await expect(left).toContainText('"name"');
  await expect(page.locator(".diff-source-title").first()).toContainText("left.json");
  await expect(
    page.locator(".diff-source-actions").first().getByRole("button", { name: "Copy", exact: true }),
  ).toBeEnabled();
});

test("文本对比：宽窄窗口占满剩余高度，内部滚动可同步和关闭", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await page.getByRole("button", { name: "Text Diff", exact: true }).click();
  const lines = Array.from({ length: 200 }, (_, index) => `line ${index} ${"x".repeat(100)}`).join(
    "\n",
  );
  await page.getByRole("textbox", { name: "Left", exact: true }).fill(lines);
  await page.getByRole("textbox", { name: "Right", exact: true }).fill(lines);
  await page.getByRole("checkbox", { name: "Word Wrap", exact: true }).uncheck();
  const scrollers = page.locator(".diff-code-host .cm-scroller");
  await expect(scrollers.first()).toHaveCSS("overflow-y", "auto");
  await scrollers.first().evaluate((element) => {
    element.scrollTop = 400;
  });
  await expect
    .poll(async () => scrollers.nth(1).evaluate((element) => element.scrollTop))
    .toBeGreaterThan(300);
  await page.getByRole("checkbox", { name: "Sync Scroll", exact: true }).uncheck();
  await scrollers.first().evaluate((element) => {
    element.scrollTop = 800;
  });
  await expect
    .poll(async () => scrollers.first().evaluate((element) => element.scrollTop))
    .toBeGreaterThan(700);
  expect(await scrollers.nth(1).evaluate((element) => element.scrollTop)).toBeLessThan(600);
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  for (const width of [1920, 1280, 900, 640]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const host = document.querySelector<HTMLElement>(".diff-code-host")!;
          const footer = document.querySelector<HTMLElement>(".diff-status")!;
          const page = document.querySelector<HTMLElement>(".diff-page")!;
          return {
            bodyOverflow:
              document.documentElement.scrollWidth > document.documentElement.clientWidth,
            height: host.clientHeight > 300,
            bottomGap:
              page.getBoundingClientRect().bottom - footer.getBoundingClientRect().bottom < 35,
            fullEditor:
              host.querySelector<HTMLElement>(".cm-editor")!.clientHeight >= host.clientHeight - 1,
          };
        }),
      )
      .toEqual({ bodyOverflow: false, height: true, bottomGap: true, fullEditor: true });
  }
});
