import { Bilingual } from "../lib/Bilingual";
import { useEffect, useRef, useState, type RefObject } from "react";
import type { StreetReport } from "@scout/contracts";
import { speakSmart, stopSpeaking } from "../lib/voice";
import { Bird } from "./Bird";
import { answerFor, type Answer, type CardId } from "./ask-answer";
import "../styles/ask-scout.css";

/**
 * Point and ask: the owner selects any words on the answer (or just taps a card), a "Scout se poochho" bubble appears
 * beside it, and Scout answers out loud while highlighting the marks he means: a rival's bar and its dot on the street,
 * a phrase, a site. Answers come from the report (ask-answer.ts), found by stable card ids, never by reading pixels.
 */
export function AskScout({ root, report, moveSpoken, showTip = true }: { root: RefObject<HTMLElement | null>; report: StreetReport; moveSpoken?: string; showTip?: boolean }) {
  const [bubble, setBubble] = useState<{ x: number; y: number; card?: CardId; text: string } | null>(null);
  const [answer, setAnswer] = useState<(Answer & { x: number; y: number }) | null>(null);
  const lit = useRef<Element[]>([]);

  const clearLit = () => {
    lit.current.forEach((el) => el.classList.remove("is-pointed"));
    lit.current = [];
  };

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const cardOf = (n: Node | null) => (n instanceof Element ? n : n?.parentElement)?.closest<HTMLElement>("[data-ask-card]");
    const fromSelection = () => {
      const sel = window.getSelection();
      const text = sel?.toString().trim() ?? "";
      if (!sel || !text || sel.rangeCount === 0 || !el.contains(sel.anchorNode)) return false;
      const r = sel.getRangeAt(0).getBoundingClientRect();
      setBubble({ x: r.left + r.width / 2, y: r.top, card: cardOf(sel.anchorNode)?.dataset.askCard as CardId | undefined, text: text.slice(0, 120) });
      return true;
    };
    const onUp = (e: MouseEvent | TouchEvent) => {
      // Let the selection settle first; a plain tap on a card asks about the card.
      setTimeout(() => {
        if (fromSelection()) return;
        const target = e.target as Element | null;
        if (target?.closest("a, button, input, .ask-bubble, .ask-answer")) return;
        const card = cardOf(target);
        if (!card) return setBubble(null);
        const p = "changedTouches" in e ? e.changedTouches[0]! : (e as MouseEvent);
        const key = target?.closest<HTMLElement | SVGElement>("[data-ask-key]")?.dataset.askKey ?? "";
        setBubble({ x: p.clientX, y: p.clientY, card: card.dataset.askCard as CardId, text: key });
      }, 10);
    };
    el.addEventListener("mouseup", onUp);
    el.addEventListener("touchend", onUp);
    const onScroll = () => { setBubble(null); setAnswer(null); };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("mouseup", onUp);
      el.removeEventListener("touchend", onUp);
      window.removeEventListener("scroll", onScroll);
    };
  }, [root]);

  useEffect(() => () => { clearLit(); stopSpeaking(); }, []);

  const ask = () => {
    if (!bubble || !root.current) return;
    const a = answerFor(report, bubble.card, bubble.text, moveSpoken);
    clearLit();
    const marks = a.keys.flatMap((k) => [...root.current!.querySelectorAll(`[data-ask-key="${CSS.escape(k)}"]`)]);
    const card = bubble.card ? root.current.querySelector(`[data-ask-card="${bubble.card}"]`) : null;
    lit.current = [...marks, ...(card && !marks.length ? [card] : [])];
    lit.current.forEach((m) => m.classList.add("is-pointed"));
    setAnswer({ ...a, x: bubble.x, y: bubble.y });
    setBubble(null);
    window.getSelection()?.removeAllRanges();
    void speakSmart(a.say, "hi-IN", true).catch(() => undefined);
  };
  const close = () => { setAnswer(null); clearLit(); stopSpeaking(); };

  const place = (x: number, y: number) => ({ left: Math.max(12, Math.min(window.innerWidth - 12, x)), top: Math.max(76, y) });
  return (
    <>
      {bubble && (
        <button type="button" className="ask-bubble" style={place(bubble.x, bubble.y - 10)} onMouseDown={(e) => e.preventDefault()} onClick={ask}>
          <Bird size={26} tile={false} /> Ask Scout
        </button>
      )}
      {answer && (
        <div className="ask-answer" role="dialog" aria-label="Scout's answer" style={place(answer.x, answer.y + 16)}>
          <Bird size={34} tile={false} pose="stand" />
          <p lang="hi">{answer.say}</p>
          <button type="button" onClick={close} aria-label="Close">×</button>
        </div>
      )}
      {showTip && <p className="ask-tip"><Bilingual en="Something unclear? Select any word or tap a card, and ask Scout." hi="कुछ समझ न आए? कोई भी शब्द चुनिए या कार्ड पर टैप कीजिए, और Scout से पूछिए।" /></p>}
    </>
  );
}
