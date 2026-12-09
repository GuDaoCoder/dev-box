import { lazy } from "react";

// 差异组件只在首次打开文本对比时加载。
export const LazyTextDiffView = lazy(() =>
  import("./TextDiffView").then((module) => ({ default: module.TextDiffView })),
);
