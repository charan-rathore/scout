/* Setup when the workspace has no profile yet: which shop is it? A name and area is looked up; links are read as given. */
import { useRef, useState, type ClipboardEvent, type FormEvent } from "react";
import { isMapsLink, linksFromText } from "../lib/onboarding-intent";
import { MapsHelp } from "./Onboarding";
import { lookUpShop, SayBubble, ShopMatch, type ShopFound } from "./SetupParts";

export function ShopStart({ busy, replay, saved, error, create, sample }: {
  busy: boolean;
  replay: boolean;
  /** The link the workspace was made with, to try again from. */
  saved?: string;
  /** Why the shop couldn't be read. */
  error: string;
  create: (link: string, mapsLink?: string) => void;
  sample: () => void;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [match, setMatch] = useState<ShopFound>();
  const [finding, setFinding] = useState(false);
  const [wrong, setWrong] = useState("");
  const field = (name: string) => form.current?.querySelector<HTMLInputElement>(`input[name="${name}"]`);

  /** Share text, or both links at once: each goes to its own box. */
  function paste(event: ClipboardEvent<HTMLInputElement>) {
    const found = linksFromText(event.clipboardData.getData("text"));
    const here = event.currentTarget.name;
    if (!found.maps && (here === "maps" || !found.website)) return;
    event.preventDefault();
    if (found.website) field("website")!.value = found.website;
    if (found.maps) field("maps")!.value = found.maps;
    setMatch(undefined);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || finding) return;
    const site = field("website")!.value.trim();
    const maps = field("maps")!.value.trim();
    const name = field("shop")?.value.trim() ?? "";
    setWrong("");
    if (maps && !isMapsLink(maps)) { setWrong("That isn’t a Google Maps link. Check it, or leave it empty."); return; }
    if (site) { create(site, maps || (match ? match.mapsUrl : undefined)); return; }
    if (maps || match) { create(maps || match!.mapsUrl); return; }
    if (replay || name.length < 3) { setWrong(replay ? "Paste a link, or use the sample shop." : "Type your shop’s name and area, or paste a link."); return; }
    setFinding(true);
    try { setMatch(await lookUpShop(name)); } catch (e) { setWrong((e as Error).message); } finally { setFinding(false); }
  }

  /** The server couldn't open a link: try the rest without it. */
  function withoutLink() {
    field("maps")!.value = "";
    form.current?.requestSubmit();
  }

  const problem = wrong || error;
  return (
    <div className="shop-panel">
      <SayBubble>{problem ? "That didn’t work. Check the link, or just give me the shop’s name." : "Say your shop name, or type it. I will read the rest."}</SayBubble>
      <h1>Which shop is yours?</h1>
      <form ref={form} className="account-form" onSubmit={(event) => void submit(event)} noValidate onInput={() => { setMatch(undefined); setWrong(""); }}>
        <fieldset disabled={busy}>
          {!replay && <label className="creative-field">Shop name and area
            <input name="shop" maxLength={100} autoComplete="organization" placeholder="Masala & Co., Indiranagar" />
          </label>}
          <label className="creative-field"><span>Google Maps link <small>(optional)</small></span>
            <input name="maps" inputMode="url" maxLength={500} placeholder="maps.app.goo.gl/…" defaultValue={saved && isMapsLink(saved) ? saved : undefined}
              aria-invalid={problem ? true : undefined} aria-describedby={problem ? "shop-error" : undefined} onPaste={paste} />
          </label>
          {problem ? <p className="shop-bad" id="shop-error" role="alert">{problem}</p> : <p className="shop-why">Brings your real reviews.</p>}
          {!replay && <MapsHelp />}
          <label className="creative-field"><span>Website <small>(optional)</small></span>
            <input name="website" inputMode="url" maxLength={500} placeholder="your-business.com" defaultValue={saved && !isMapsLink(saved) ? saved : undefined} onPaste={paste} />
          </label>
          {match && <ShopMatch shop={match} />}
          <div className="shop-actions">
            <button className="btn btn-primary" disabled={busy || finding}>
              {finding ? "Finding your shop…" : match ? "Yes, this is my shop" : error ? "Try again" : "Let Scout read it"}
            </button>
            {match && <button type="button" className="text-link" onClick={() => setMatch(undefined)}>Not my shop</button>}
            {error && <button type="button" className="text-link" onClick={withoutLink}>Continue without the link</button>}
            {replay && <button type="button" className="text-link" onClick={sample}>Use the sample shop</button>}
          </div>
        </fieldset>
      </form>
    </div>
  );
}
