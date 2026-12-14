import { useLayoutEffect, useRef } from "react";
import { summarize, type Interval } from "../cycleStrip";
import { dateLabel } from "../display";
import { ButtonLink } from "./common";

const baseline = 192;
const month = new Intl.DateTimeFormat("en", { month: "short" });

export function CycleStrip({ intervals, age, example = false, actions = true }: {
  intervals: Interval[]; age: number; example?: boolean; actions?: boolean;
}) {
  const { bars, band, takeaway, needsReview } = summarize(intervals, age, example);
  const rail = useRef<HTMLDivElement>(null);
  const newest = bars.at(-1)?.start;
  useLayoutEffect(() => {
    const element = rail.current;
    if (!element) return;
    const showLatest = () => { element.scrollLeft = element.scrollWidth; };
    showLatest();
    const observer = new ResizeObserver(showLatest);
    observer.observe(element);
    return () => observer.disconnect();
  }, [newest, bars.length]);

  if (!bars.length) return example
    ? <p className="next-step">This example has no completed cycles to compare yet.</p>
    : <section className="strip-empty">
        <h2>Start with the dates you remember</h2>
        <p>You can paste a few dates or add just one.</p>
        {actions && <ButtonLink href="#/local/add/text">Add your last few periods</ButtonLink>}
      </section>;

  const peak = bars.reduce((max, bar) => Math.max(max, bar.days ?? 0), band[1] + 4);
  const scale = 154 / peak;
  const statuses = {
    pending: "unconfirmed gap", approximate: "approximate, based on a remembered start",
    unknown: "unknown gap, excluded", open: "open, waiting for the next start", confirmed: "confirmed",
  };
  const descriptions = bars.map(bar => {
    const reason = bar.comparison ? `, ${bar.comparison} than usual` : bar.outside ? `, ${bar.outside} than the shaded range` : "";
    return `${dateLabel(bar.start)}: ${bar.days === null ? "" : bar.days + " days, "}${statuses[bar.status]}${reason}`;
  });

  return <section className="cycle-strip" aria-label={example ? "Invented cycle history" : "Your cycle history"}>
    <div className="strip-header">
      <h2>{example ? "Example cycles" : "Your cycles"}</h2>
      <div className="strip-band-key">Typical range · {band[0]}–{band[1]} days</div>
    </div>
    <div className="strip-rail" ref={rail} role="region" tabIndex={0}
      aria-label="Cycle lengths in days, oldest to newest. Scroll horizontally for more dates.">
      <div className="strip-plot" aria-hidden="true" style={{ minWidth: bars.length * 68 }}>
        <div className="strip-band" style={{ top: baseline - band[1] * scale, height: (band[1] - band[0]) * scale }} />
        {bars.map((bar, index) => {
          const start = new Date(bar.start + "T12:00:00");
          const height = bar.days === null ? 14 : Math.max(2, bar.days * scale);
          const y = baseline - height;
          const flag = bar.comparison || bar.outside;
          const label = bar.status === "open" ? "Open" : bar.status === "approximate" ? `≈${bar.days}`
            : bar.status !== "confirmed" ? `${bar.days}?`
            : `${bar.days}${flag ? flag === "longer" ? " ↑" : " ↓" : ""}`;
          return <svg key={bar.start} width="68" height="246" className="strip-bar" focusable="false">
            <title>{descriptions[index]}</title>
            <text x="50%" y={y - 10} fontWeight="750">{label}</text>
            <rect x="50%" transform="translate(-18 0)" y={y} width="36" height={height} rx="4"
              className={bar.status === "open" ? "strip-open" : bar.status !== "confirmed" ? "strip-dashed"
                : flag ? "strip-outside" : "strip-logged"} />
            <text x="50%" y={baseline + 23} fontWeight="650">{start.getDate()} {month.format(start)}</text>
            <text x="50%" y={baseline + 41} fontSize="13">{start.getFullYear()}</text>
          </svg>;
        })}
      </div>
    </div>
    <ol className="sr-only" aria-label="Cycle lengths by start date">
      {descriptions.map((description, index) => <li key={bars[index].start}>{description}</li>)}
    </ol>
    <p className="strip-takeaway">{takeaway}</p>
    <div className="strip-key metadata">
      <span><i className="strip-logged" />Logged</span>
      <span><i className="strip-outside" />↑ Longer · ↓ Shorter than usual or outside the band</span>
      {bars.some(b => b.status !== "confirmed" && b.status !== "open") &&
        <span><i className="strip-dashed" />? Gap · ≈ Approximate</span>}
      {!example && <span>Open · Waiting for the next start</span>}
    </div>
    <p className="metadata">The shaded band is illustrative and awaiting clinical review.</p>
    {actions && !example && (needsReview
      ? <ButtonLink href="#/local/timeline" onClick={event => {
        const target = document.getElementById("possible-missing-period");
        if (target) { event.preventDefault(); target.focus(); target.scrollIntoView(); }
      }}>Review a possible missing period</ButtonLink>
      : <ButtonLink href="#/local/add/text">Add a period date</ButtonLink>)}
  </section>;
}
