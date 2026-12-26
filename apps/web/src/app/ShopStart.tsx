/* Setup when the workspace has no profile yet: which shop is it? A name and area is looked up; links are read as given. */
import { useRef, useState, type ClipboardEvent, type FormEvent } from "react";
import { failedBox, isMapsLink, linksFromText, NOT_A_MAPS_LINK } from "../lib/onboarding-intent";
import { MapsHelp } from "./Onboarding";
import { lookUpShop, SayBubble, ShopMatch, type ShopFound } from "./SetupParts";

export function ShopStart({ busy, replay, saved, error, cause, create, sample }: {
  busy: boolean;
  replay: boolean;
  /** The link the workspace was made with, to try again from. */
  saved?: string;
  /** Why the shop couldn't be read. */
  error: string;
  /** What was thrown, to tell a link that couldn't be read from a lost connection. */
  cause: unknown;
  create: (link: string, mapsLink?: string) => void;
  sample: () => void;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [match, setMatch] = useState<ShopFound>();
  const [finding, setFinding] = useState(false);
  /** Counts edits, so a lookup answered after one is thrown away. */
  const edits = useRef(0);
  const unmatch = () => { edits.current += 1; setMatch(undefined); };
  const [wrong, setWrong] = useState("");
  /** The links of the last try, so a failure can be pinned on one. `listing`: the Maps one came from the name, not the box. */
  const [sent, setSent] = useState(() => ({ website: saved && !isMapsLink(saved) ? saved : "", maps: saved && isMapsLink(saved) ? saved : "", listing: false }));
  /** A newer try that never reached the server makes its last answer old news. */
  const [dismissed, setDismissed] = useState(false);
  const field = (name: string) => form.current?.querySelector<HTMLInputElement>(`input[name="${name}"]`);

  /** Share text, or both links at once: each goes to its own box. */
  function paste(event: ClipboardEvent<HTMLInputElement>) {
    const found = linksFromText(event.clipboardData.getData("text"));
    const here = event.currentTarget.name;
    if (!found.maps && (here === "maps" || !found.website)) return;
    event.preventDefault();
    if (found.website) field("website")!.value = found.website;
    if (found.maps) field("maps")!.value = found.maps;
    unmatch();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || finding) return;
    const site = field("website")!.value.trim();
    const maps = field("maps")!.value.trim();
    const name = field("shop")?.value.trim() ?? "";
    setWrong("");
    setDismissed(true);
    const listing = !maps && match ? match.mapsUrl : "";
    setSent({ website: site, maps: maps || listing, listing: Boolean(listing) });
    const read = (link: string, mapsLink?: string) => { setDismissed(false); create(link, mapsLink); };
    if (maps && !isMapsLink(maps)) { setWrong(NOT_A_MAPS_LINK); return; }
    if (site) { read(site, maps || listing || undefined); return; }
    if (maps || listing) { read(maps || listing); return; }
    if (replay || name.length < 3) { setWrong(replay ? "Paste a link, or use the sample shop." : "Type your shop’s name and area, or paste a link."); return; }
    setFinding(true);
    const asked = edits.current;
    try {
      const found = await lookUpShop(name);
      if (asked === edits.current) setMatch(found);
    } catch (e) {
      if (asked === edits.current) setWrong((e as Error).message);
    } finally {
      setFinding(false);
    }
  }

  /** The server couldn't open a link: try the rest without it. */
  function withoutLink() {
    field(failed!)!.value = "";
    form.current?.requestSubmit();
  }

  const refusal = dismissed ? "" : error;
  const problem = wrong || refusal;
  const blamed = refusal ? failedBox(cause, sent.website, sent.maps) : undefined;
  // A listing found by name is in no box, so there is nothing of the owner's to mark or empty.
  const failed = blamed === "maps" && sent.listing ? undefined : blamed;
  /** The box the message is about. None for a lost connection, a server fault or a missing name. */
  const bad = wrong ? (wrong === NOT_A_MAPS_LINK ? "maps" : undefined) : failed;
  const note = <p className="shop-bad" id="shop-error" role="alert">{problem}</p>;
  return (
    <div className="shop-panel">
      <SayBubble>{problem ? bad ? "That didn’t work. Check the link, or just give me the shop’s name." : "That didn’t work. See what happened below." : replay ? "Paste your shop’s link, or use the sample shop." : "Type your shop’s name, or paste a link. I will read the rest."}</SayBubble>
      <h1>Which shop is yours?</h1>
      <form ref={form} className="account-form" onSubmit={(event) => void submit(event)} noValidate onInput={() => { unmatch(); setWrong(""); }}>
        <fieldset disabled={busy}>
          {!replay && <label className="creative-field">Shop name and area
            <input name="shop" maxLength={100} autoComplete="organization" placeholder="Masala & Co., Indiranagar" />
          </label>}
          <label className="creative-field"><span>Google Maps link <small>(optional)</small></span>
            <input name="maps" inputMode="url" maxLength={500} placeholder="maps.app.goo.gl/…" defaultValue={saved && isMapsLink(saved) ? saved : undefined}
              aria-invalid={bad === "maps" || undefined} aria-describedby={bad === "maps" ? "shop-error" : undefined} onPaste={paste} />
          </label>
          {bad === "maps" ? note : <p className="shop-why">Brings your real reviews.</p>}
          {!replay && <MapsHelp />}
          <label className="creative-field"><span>Website <small>(optional)</small></span>
            <input name="website" inputMode="url" maxLength={500} placeholder="your-business.com" defaultValue={saved && !isMapsLink(saved) ? saved : undefined}
              aria-invalid={bad === "website" || undefined} aria-describedby={bad === "website" ? "shop-error" : undefined} onPaste={paste} />
          </label>
          {bad === "website" && note}
          {match && <ShopMatch shop={match} />}
          {problem && !bad && note}
          <div className="shop-actions">
            <button className="btn btn-primary" disabled={busy || finding}>
              {finding ? "Finding your shop…" : match ? "Yes, this is my shop" : refusal ? "Try again" : "Let Scout read it"}
            </button>
            {match && <button type="button" className="text-link" onClick={() => setMatch(undefined)}>Not my shop</button>}
            {failed && <button type="button" className="text-link" onClick={withoutLink}>Continue without the link</button>}
            {replay && <button type="button" className="text-link" onClick={() => { setDismissed(false); sample(); }}>Use the sample shop</button>}
          </div>
        </fieldset>
      </form>
    </div>
  );
}
