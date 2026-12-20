// A text that may name a poker hand: drawn short, with the ranks as on the cards ("Pair of A", "Two Pair (A, 8)");
// read out in full ("Pair of aces"). Owner, 2026-12-17 (foundations §8.3). Models and the server keep the full words.
import type { ReactNode } from "react";
import { shortHandText } from "@vegas/engine";

const RANK = "(?:10|[2-9JQKA])";
const BRACKETS = new RegExp(` \\(${RANK}(?:, ${RANK})?\\)`, "g");

export function HandText({ text }: { readonly text: string }) {
  const short = shortHandText(text);
  if (short === text) return <>{text}</>;
  return (
    <>
      {/* The ranks never part from the name: no line break before or inside the brackets. */}
      <span aria-hidden="true">{short.replace(BRACKETS, (b) => b.replace(/ /g, "\u00a0"))}</span>
      <span className="sr-only">{text}</span>
    </>
  );
}

/** For slots that take either a plain text or ready-made content. */
export function handNode(node: ReactNode): ReactNode {
  return typeof node === "string" ? <HandText text={node} /> : node;
}
