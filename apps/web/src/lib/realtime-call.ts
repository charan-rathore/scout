/**
 * The logic of one live Talk to Scout call (VOICE-RT), with no browser APIs so it can be tested by feeding it server events.
 * The model hears the owner, decides when they have finished and answers in their language; this side only runs the tools it
 * calls (research through Scout's own API), hands the results back, and decides when the call is over:
 * - after a research result has been said in full, the call ends and the owner lands on the research;
 * - after Scout says goodbye (end_conversation), the call ends;
 * - the owner can talk over Scout at any time, and a pending landing waits for the next finished reply.
 */
import type { InvestigationView } from "@scout/contracts";
import { spokenNextStep, spokenSummary } from "./voice-text";

export type CallPhase = "connecting" | "listening" | "thinking" | "speaking" | "working";
export interface CallView {
  phase: CallPhase;
  /** What the owner is saying or just said, as a caption. */
  heard: string;
  /** What Scout is saying, as it says it. */
  said: string;
  error?: string;
}
/** `no-mic`: the microphone could not be opened. `blocked`: a call that started by itself was refused mic or sound. */
export type EndReason = "owner" | "done" | "landed" | "error" | "no-mic" | "blocked";

export interface ToolResult {
  /** Facts for the model to say, sent as the function's output. */
  output: Record<string, unknown>;
  /** Called once Scout has finished saying the result: closes the call and shows the owner the page. */
  land?: () => void;
  /** This acted on what the owner said, so the same sentence can't move them again. */
  spent?: boolean;
}

export interface CallHandlers {
  onView: (v: CallView) => void;
  /** `asked`: the owner has said something since Scout was last given news that no tool has moved them on yet. */
  onTool: (name: string, args: Record<string, unknown>, asked: boolean) => Promise<ToolResult>;
  /** The owner's finished sentence, for shop memory. */
  onHeard?: (text: string) => void;
  onEnd: (reason: EndReason, error?: string) => void;
}

type ServerEvent = { type: string; [k: string]: unknown };
type FunctionCall = { type: "function_call"; call_id: string; name: string; arguments?: string };
type Timers = { set: (fn: () => void, ms: number) => unknown; clear: (t: unknown) => void };

/** Errors the API sends during normal turn-taking that the owner never needs to see. */
const QUIET_ERRORS = new Set(["response_cancel_not_active", "conversation_already_has_active_response", "input_audio_buffer_commit_empty"]);

export class CallBrain {
  view: CallView = { phase: "connecting", heard: "", said: "" };
  private land?: () => void;
  /** A landing waits for one finished reply after the tool output, so the result is said before the page shows. */
  private landReady = false;
  private ending = false;
  private ended = false;
  private playing = false;
  private responding = false;
  /** The owner's turns so far, and how many of them have been answered by news or acted on. */
  private spoke = 0;
  private spent = 0;
  private queued: Array<{ text: string; land?: () => void }> = [];
  private quietTimer: unknown;

  constructor(
    private readonly send: (event: object) => void,
    private readonly h: CallHandlers,
    private readonly timers: Timers = { set: (fn, ms) => setTimeout(fn, ms), clear: (t) => clearTimeout(t as ReturnType<typeof setTimeout>) },
  ) {}

  get over() { return this.ended; }

  /** The data channel is open: the owner can speak. */
  opened() { this.set({ phase: "listening" }); }

  /** Ends the call from this side (the owner tapped End, or something failed). */
  end(reason: EndReason, error?: string) {
    if (this.ended) return;
    this.ended = true;
    this.timers.clear(this.quietTimer);
    this.h.onEnd(reason, error);
  }

  /**
   * Tells Scout something that happened outside a tool call (a research that finished after the tool returned), so it says it
   * now. Waits for any reply in progress to finish first.
   */
  tell(text: string, land?: () => void) {
    if (this.ended) return;
    if (this.responding) return void this.queued.push({ text, land });
    if (land) this.land = land;
    this.spent = this.spoke;
    this.send({ type: "conversation.item.create", item: { type: "message", role: "system", content: [{ type: "input_text", text }] } });
    this.send({ type: "response.create" });
    this.responding = true; // until response.created/done confirm it
  }

  async handle(e: ServerEvent) {
    if (this.ended) return;
    switch (e.type) {
      case "input_audio_buffer.speech_started":
        // The owner is talking (over Scout too): a waiting landing holds until the next finished reply, even when the reply
        // they cut off had already finished generating and only its playback is being cleared.
        this.timers.clear(this.quietTimer);
        this.landReady = false;
        this.spoke += 1;
        return this.set({ phase: "listening", heard: "" });
      case "input_audio_buffer.speech_stopped":
        return this.set({ phase: "thinking" });
      case "conversation.item.input_audio_transcription.delta":
        return this.set({ heard: this.view.heard + String(e.delta ?? "") });
      case "conversation.item.input_audio_transcription.completed": {
        const text = String(e.transcript ?? "").trim();
        if (text) this.h.onHeard?.(text);
        return this.set({ heard: text });
      }
      case "response.created":
        this.responding = true;
        return this.set({ phase: this.view.phase === "working" ? "working" : "thinking", said: "" });
      case "response.output_audio_transcript.delta":
      case "response.audio_transcript.delta":
        return this.set({ phase: "speaking", said: this.view.said + String(e.delta ?? "") });
      case "output_audio_buffer.started":
        this.playing = true;
        this.timers.clear(this.quietTimer);
        return this.set({ phase: "speaking" });
      case "output_audio_buffer.stopped":
      case "output_audio_buffer.cleared":
        this.playing = false;
        return this.afterSpeech();
      case "response.done":
        return this.done(e.response as { status?: string; output?: Array<{ type: string }> } | undefined);
      case "error": {
        const err = (e.error ?? {}) as { code?: string; message?: string };
        if (err.code && QUIET_ERRORS.has(err.code)) return;
        if (err.code === "session_expired") return this.end("error", "The call timed out. Tap Scout to start again.");
        return this.set({ error: err.message ?? "Something went wrong in the call." });
      }
    }
  }

  private async done(response?: { status?: string; output?: Array<{ type: string }> }) {
    this.responding = false;
    const calls = (response?.output ?? []).filter((o): o is FunctionCall => o.type === "function_call");
    if (calls.some((c) => c.name === "end_conversation")) this.ending = true;
    const work = calls.filter((c) => c.name !== "end_conversation");
    if (work.length) {
      this.set({ phase: "working" });
      for (const c of work) {
        let result: ToolResult;
        try {
          const turn = this.spoke;
          result = await this.h.onTool(c.name, parseArgs(c.arguments), turn > this.spent);
          if (result.spent) this.spent = turn;
        } catch (err) {
          result = { output: { error: (err as Error).message || "That didn't work." } };
        }
        if (this.ended) return;
        if (result.land) this.land = result.land;
        this.send({ type: "conversation.item.create", item: { type: "function_call_output", call_id: c.call_id, output: JSON.stringify(result.output) } });
      }
      this.landReady = false;
      this.send({ type: "response.create" });
      this.responding = true;
      return;
    }
    if (response?.status === "completed" && this.land) this.landReady = true;
    const next = this.queued.shift();
    if (next) return this.tell(next.text, next.land);
    if (!this.playing) {
      // Audio may still be about to start; give it a moment before treating the reply as finished.
      this.timers.clear(this.quietTimer);
      this.quietTimer = this.timers.set(() => { if (!this.playing) this.afterSpeech(); }, 700);
    }
  }

  private afterSpeech() {
    if (this.ended || this.responding) return;
    if (this.ending) return this.end("done");
    if (this.landReady && this.land) {
      const land = this.land;
      this.land = undefined;
      this.landReady = false;
      this.end("landed");
      land();
      return;
    }
    if (this.view.phase !== "working") this.set({ phase: "listening" });
  }

  private set(patch: Partial<CallView>) {
    this.view = { ...this.view, ...patch };
    this.h.onView(this.view);
  }
}

const parseArgs = (raw?: string): Record<string, unknown> => {
  try {
    const v = JSON.parse(raw || "{}") as unknown;
    return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

/**
 * The language Scout should say a tool's result in, from the owner's last caption. Results are written in English, and the model
 * tends to answer in the language it last read; the captions write Hindi in Devanagari and English in English letters.
 */
export const replyLanguage = (ownerSaid: string): "Hindi" | "English" | undefined =>
  !ownerSaid.trim() ? undefined : /[\u0900-\u097F]/.test(ownerSaid) ? "Hindi" : "English";

/**
 * What a finished (or stopped) research gives Scout to say. Only text Scout itself writes from counts (the same plain summary the
 * spoken read-out used) and flags: no insight, ad, advertiser or post text, because those come from providers and this goes to a
 * model that can call tools (AGENTS.md: keep untrusted provider content outside tool-calling contexts). The finding stays on screen.
 */
export function researchFacts(view: InvestigationView, replay: boolean): Record<string, unknown> {
  const found = view.evidence.filter((e) => e.applicability !== "excluded").length;
  return {
    status: view.run?.status ?? "completed",
    summary: spokenSummary(view, "en-IN", { replay }),
    found_nothing: found === 0,
    create_storyboard_button_on_screen: spokenNextStep(view, "en-IN") !== undefined,
    ...(replay ? { recorded_sample_data: true } : {}),
  };
}
