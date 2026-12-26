import type { EvidenceView } from "@scout/contracts";
import { SourceMark } from "../landing/SourceMark";
import { findingSource } from "./finding-source";
import { APPLICABILITY, CLAIM } from "./ResearchFindings";

/** One receipt in full: the words, where and when they were read, live or replay, and the link to the source. */
export function ReceiptDetail({ item, backs }: { item: EvidenceView; backs?: string }) {
  const { mark, name, where } = findingSource(item);
  const a = item.attributes;
  return (
    <article className="receipt-detail">
      <p className="find-src">
        <SourceMark of={mark} />
        <span className="find-src-name">{name}{where ? ` · ${where}` : ""}</span>
        <span className={`badge badge-${APPLICABILITY[item.applicability].tone}`}>{APPLICABILITY[item.applicability].label}</span>
      </p>
      <h3>{item.title}</h3>
      {item.snippet && <p>{item.snippet}</p>}
      {item.note && <p className="find-note">{item.note}</p>}
      <dl>
        <div><dt>Kind</dt><dd>{CLAIM[item.claimType]}</dd></div>
        {a.brand && <div><dt>Brand</dt><dd>{a.brand}{a.brandOrigin && a.brandOrigin !== "unknown" ? `, ${a.brandOrigin}` : ""}</dd></div>}
        {a.priceInr ? <div><dt>Price</dt><dd className="num">₹{a.priceInr.toLocaleString("en-IN")}</dd></div> : null}
        {a.matchedTopics?.length ? <div><dt>Mentions</dt><dd>{a.matchedTopics.join(", ")}</dd></div> : null}
        {a.variants ? <div><dt>Variants</dt><dd>The same creative runs as {a.variants} ads from this advertiser; shown once.</dd></div> : null}
        <div><dt>Found by</dt><dd>{item.provenance.provider} using {item.provenance.endpoint}</dd></div>
        <div><dt>Retrieved</dt><dd className="num">{new Date(item.provenance.retrievedAt).toLocaleString("en-IN")}</dd></div>
        <div><dt>Mode</dt><dd>{item.provenance.mode === "live" ? "Live search" : "Recorded replay"}</dd></div>
      </dl>
      {backs && <p className="receipt-backs"><small>Backs this answer</small>{backs}</p>}
      <a className="text-link" href={item.url} target="_blank" rel="noreferrer">Open the source</a>
    </article>
  );
}
