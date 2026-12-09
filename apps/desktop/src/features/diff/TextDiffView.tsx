import { useCallback, useEffect, useRef, useState } from "react";
import { historyField } from "@codemirror/commands";
import { syntaxHighlighting } from "@codemirror/language";
import { MergeView } from "@codemirror/merge";
import { Compartment, EditorState, type Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { basicSetup } from "codemirror";
import { ArrowDown, ArrowUp, FileDiff, FolderOpen } from "lucide-react";
import { useTranslation } from "react-i18next";

import { ActionButton, Button, CopyButton } from "@devbox/ui";
import { codeHighlight } from "../editor/highlight";
import { languageFor } from "../editor/languages";
import { ToolActionBar, ToolHeader } from "../tools/BuiltinTools";
import {
  comparisonConfig,
  decodeComparisonFile,
  DIFF_BYTE_LIMIT,
  textLimitError,
} from "./diff-model";
import "./TextDiffView.css";

type Side = "a" | "b";
type Source = { text: string; name: string; encoding: string };
const emptySource = (): Source => ({ text: "", name: "", encoding: "" });

export function TextDiffView() {
  const { t } = useTranslation();
  const [sources, setSources] = useState({ a: emptySource(), b: emptySource() });
  const sourcesRef = useRef(sources);
  const [compared, setCompared] = useState(false);
  const [ignoreWhitespace, setIgnoreWhitespace] = useState(false);
  const [wrap, setWrap] = useState(true);
  const wrapRef = useRef(wrap);
  wrapRef.current = wrap;
  const [syncScroll, setSyncScroll] = useState(true);
  const syncRef = useRef(syncScroll);
  syncRef.current = syncScroll;
  const [summary, setSummary] = useState({ total: 0, precise: true });
  const [current, setCurrent] = useState(-1);
  const currentRef = useRef(-1);
  const [errors, setErrors] = useState({ a: "", b: "" });
  const [loading, setLoading] = useState({ a: false, b: false });
  const host = useRef<HTMLDivElement>(null);
  const fileInputs = useRef<Partial<Record<Side, HTMLInputElement | null>>>({});
  const viewRef = useRef<MergeView | null>(null);
  const savedStates = useRef<Partial<Record<Side, EditorState>>>({});
  const wrapCompartments = useRef({ a: new Compartment(), b: new Compartment() });
  const languageCompartments = useRef({ a: new Compartment(), b: new Compartment() });
  const loadVersions = useRef({ a: 0, b: 0 });

  const refreshSummary = useCallback(() => {
    const merge = viewRef.current;
    if (!merge) return;
    setSummary({
      total: merge.chunks.length,
      precise: merge.chunks.every((chunk) => chunk.precise),
    });
  }, []);

  const goTo = useCallback((index: number) => {
    const merge = viewRef.current;
    const chunk = merge?.chunks[index];
    if (!merge || !chunk) return;
    currentRef.current = index;
    setCurrent(index);
    for (const side of ["a", "b"] as const) {
      const view = merge[side];
      const position = Math.min(side === "a" ? chunk.fromA : chunk.fromB, view.state.doc.length);
      view.dispatch({ selection: { anchor: position }, scrollIntoView: true });
    }
  }, []);

  useEffect(() => {
    if (!host.current) return;
    let alive = true;
    const extensions = (side: Side): Extension[] => {
      const cached = savedStates.current[side];
      return [
        basicSetup,
        ...(cached ? [historyField.init(() => cached.field(historyField))] : []),
        syntaxHighlighting(codeHighlight),
        wrapCompartments.current[side].of(wrapRef.current ? EditorView.lineWrapping : []),
        languageCompartments.current[side].of([]),
        EditorView.contentAttributes.of({
          "aria-label": side === "a" ? "a" : "b",
          "aria-multiline": "true",
          role: "textbox",
          spellcheck: "false",
        }),
        EditorState.transactionFilter.of((transaction) => {
          if (!transaction.docChanged) return transaction;
          const error = textLimitError(transaction.newDoc.toString());
          if (!error) return transaction;
          queueMicrotask(() => {
            if (alive) setErrors((previous) => ({ ...previous, [side]: error }));
          });
          return [];
        }),
        EditorView.updateListener.of((update) => {
          if (!update.docChanged) return;
          // 用户继续编辑时取消待完成读取，避免迟到的文件内容覆盖新输入。
          if (
            update.transactions.some((transaction) =>
              ["input", "delete", "undo", "redo"].some((event) => transaction.isUserEvent(event)),
            )
          ) {
            loadVersions.current[side]++;
            setLoading((previous) => ({ ...previous, [side]: false }));
          }
          const next = {
            ...sourcesRef.current,
            [side]: { ...sourcesRef.current[side], text: update.state.doc.toString() },
          };
          sourcesRef.current = next;
          setSources(next);
          currentRef.current = -1;
          setCurrent(-1);
          setErrors((previous) => ({ ...previous, [side]: "" }));
          queueMicrotask(() => {
            if (alive) refreshSummary();
          });
        }),
      ];
    };
    const merge = new MergeView({
      a: {
        doc: sourcesRef.current.a.text,
        selection: savedStates.current.a?.selection,
        extensions: extensions("a"),
      },
      b: {
        doc: sourcesRef.current.b.text,
        selection: savedStates.current.b?.selection,
        extensions: extensions("b"),
      },
      parent: host.current,
      diffConfig: comparisonConfig(compared, ignoreWhitespace),
      highlightChanges: true,
      gutter: true,
    });
    viewRef.current = merge;
    refreshSummary();
    currentRef.current = -1;
    setCurrent(-1);
    if (compared && merge.chunks.length) goTo(0);
    const synchronize = (side: Side) => {
      if (!syncRef.current) return;
      const target = merge[side === "a" ? "b" : "a"].scrollDOM;
      const top = merge[side].scrollDOM.scrollTop;
      if (Math.abs(target.scrollTop - top) > 1) target.scrollTop = top;
    };
    const scrollA = () => synchronize("a");
    const scrollB = () => synchronize("b");
    merge.a.scrollDOM.addEventListener("scroll", scrollA);
    merge.b.scrollDOM.addEventListener("scroll", scrollB);
    const states = savedStates.current;
    return () => {
      alive = false;
      states.a = merge.a.state;
      states.b = merge.b.state;
      merge.a.scrollDOM.removeEventListener("scroll", scrollA);
      merge.b.scrollDOM.removeEventListener("scroll", scrollB);
      if (viewRef.current === merge) viewRef.current = null;
      merge.destroy();
    };
  }, [compared, ignoreWhitespace, refreshSummary, goTo]);

  useEffect(() => {
    const merge = viewRef.current;
    if (!merge) return;
    for (const side of ["a", "b"] as const) {
      merge[side].dispatch({
        effects: wrapCompartments.current[side].reconfigure(wrap ? EditorView.lineWrapping : []),
      });
      merge[side].contentDOM.setAttribute(
        "aria-label",
        t(side === "a" ? "diff.left" : "diff.right"),
      );
    }
  }, [wrap, compared, ignoreWhitespace, t]);

  useEffect(() => {
    const merge = viewRef.current;
    if (!merge) return;
    let alive = true;
    for (const side of ["a", "b"] as const) {
      const language = languageFor(sourcesRef.current[side].name);
      if (!language) {
        merge[side].dispatch({ effects: languageCompartments.current[side].reconfigure([]) });
      } else {
        void language
          .load()
          .then((support) => {
            if (alive)
              merge[side].dispatch({
                effects: languageCompartments.current[side].reconfigure(support),
              });
          })
          .catch(() => {});
      }
    }
    return () => {
      alive = false;
    };
  }, [sources.a.name, sources.b.name, compared, ignoreWhitespace]);

  useEffect(() => {
    const versions = loadVersions.current;
    return () => {
      versions.a++;
      versions.b++;
    };
  }, []);

  async function loadFile(side: Side, file: File | undefined) {
    if (!file) return;
    const version = ++loadVersions.current[side];
    setLoading((previous) => ({ ...previous, [side]: true }));
    try {
      if (file.size > DIFF_BYTE_LIMIT) throw new Error("TOO_LARGE");
      const decoded = decodeComparisonFile(await file.arrayBuffer());
      if (version !== loadVersions.current[side]) return;
      const next = {
        ...sourcesRef.current,
        [side]: { text: decoded.text, name: file.name, encoding: decoded.encoding },
      };
      sourcesRef.current = next;
      setSources(next);
      const editor = viewRef.current?.[side];
      editor?.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: decoded.text } });
      setErrors((previous) => ({ ...previous, [side]: "" }));
    } catch (error) {
      if (version === loadVersions.current[side])
        setErrors((previous) => ({
          ...previous,
          [side]: error instanceof Error ? error.message : "READ_FAILED",
        }));
    } finally {
      if (version === loadVersions.current[side])
        setLoading((previous) => ({ ...previous, [side]: false }));
    }
  }

  function replaceSources(next: typeof sources) {
    for (const side of ["a", "b"] as const) loadVersions.current[side]++;
    setLoading({ a: false, b: false });
    sourcesRef.current = next;
    setSources(next);
    for (const side of ["a", "b"] as const) {
      const editor = viewRef.current?.[side];
      editor?.dispatch({
        changes: { from: 0, to: editor.state.doc.length, insert: next[side].text },
      });
    }
    setErrors({ a: "", b: "" });
  }

  function navigate(direction: number) {
    const total = viewRef.current?.chunks.length ?? 0;
    if (!total) return;
    goTo(
      currentRef.current < 0
        ? direction > 0
          ? 0
          : total - 1
        : (currentRef.current + direction + total) % total,
    );
  }

  return (
    <section className="devbox-page devbox-page--fluid tool-page tool-page--editor diff-page">
      <ToolHeader title={t("diff.title")} />
      <ToolActionBar
        actions={
          <>
            <Button
              icon={<FileDiff size={14} />}
              variant="primary"
              disabled={loading.a || loading.b || !(sources.a.text || sources.b.text)}
              onClick={() => {
                setCompared(true);
                if (compared) goTo(0);
              }}
            >
              {t("diff.compare")}
            </Button>
            <ActionButton
              action="swap"
              disabled={loading.a || loading.b}
              onClick={() => replaceSources({ a: sourcesRef.current.b, b: sourcesRef.current.a })}
            >
              {t("actions.swap")}
            </ActionButton>
            <Button
              icon={<ArrowUp size={14} />}
              disabled={!compared || !summary.total}
              onClick={() => navigate(-1)}
            >
              {t("diff.previous")}
            </Button>
            <Button
              icon={<ArrowDown size={14} />}
              disabled={!compared || !summary.total}
              onClick={() => navigate(1)}
            >
              {t("diff.next")}
            </Button>
            <ActionButton
              action="clear"
              onClick={() => {
                replaceSources({ a: emptySource(), b: emptySource() });
                setCompared(false);
              }}
            >
              {t("actions.clear")}
            </ActionButton>
          </>
        }
        options={
          <>
            <label>
              <input
                checked={ignoreWhitespace}
                onChange={(event) => setIgnoreWhitespace(event.target.checked)}
                type="checkbox"
              />
              {t("diff.ignoreWhitespace")}
            </label>
            <label>
              <input
                checked={syncScroll}
                onChange={(event) => setSyncScroll(event.target.checked)}
                type="checkbox"
              />
              {t("diff.syncScroll")}
            </label>
            <label>
              <input
                checked={wrap}
                onChange={(event) => setWrap(event.target.checked)}
                type="checkbox"
              />
              {t("editor.wrap")}
            </label>
          </>
        }
      />
      <div className="diff-workarea">
        <div className="diff-headings">
          {(["a", "b"] as const).map((side) => (
            <div className="tool-editor-heading" key={side}>
              <div className="diff-source-title">
                <strong>{t(side === "a" ? "diff.left" : "diff.right")}</strong>
                {sources[side].name ? (
                  <small title={sources[side].name}>{sources[side].name}</small>
                ) : null}
              </div>
              <div className="diff-source-actions">
                <input
                  hidden
                  type="file"
                  data-side={side}
                  ref={(element) => {
                    fileInputs.current[side] = element;
                  }}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    void loadFile(side, file);
                  }}
                />
                <Button
                  variant="ghost"
                  icon={<FolderOpen size={14} />}
                  aria-label={t(side === "a" ? "diff.openLeft" : "diff.openRight")}
                  disabled={loading[side]}
                  onClick={() => fileInputs.current[side]?.click()}
                >
                  {loading[side] ? t("editor.loading") : t("diff.openFile")}
                </Button>
                <CopyButton
                  label={t("actions.copy")}
                  copiedLabel={t("actions.copied")}
                  value={sources[side].text}
                />
              </div>
            </div>
          ))}
        </div>
        {errors.a || errors.b ? (
          <div className="diff-errors" role="alert">
            {(["a", "b"] as const).map((side) => (
              <span key={side}>
                {errors[side]
                  ? t(`diff.errors.${errors[side]}`, { defaultValue: t("diff.errors.READ_FAILED") })
                  : ""}
              </span>
            ))}
          </div>
        ) : null}
        <div className="diff-code-host" ref={host} />
        <footer className="diff-status">
          <span className="diff-summary" role="status">
            {compared
              ? summary.total
                ? current < 0
                  ? t("diff.differenceCount", { total: summary.total })
                  : t("diff.differences", { current: current + 1, total: summary.total })
                : t("diff.identical")
              : ""}
            {compared && !summary.precise ? ` · ${t("diff.simplified")}` : ""}
          </span>
          <span>
            {t("diff.left")} {new TextEncoder().encode(sources.a.text).byteLength.toLocaleString()}{" "}
            B{sources.a.encoding ? ` · ${sources.a.encoding}` : ""}
          </span>
          <span>
            {t("diff.right")} {new TextEncoder().encode(sources.b.text).byteLength.toLocaleString()}{" "}
            B{sources.b.encoding ? ` · ${sources.b.encoding}` : ""}
          </span>
        </footer>
      </div>
    </section>
  );
}
