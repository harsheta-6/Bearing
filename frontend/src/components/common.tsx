import { useEffect, useRef } from "react";
import type { ComponentProps, ReactNode } from "react";
import type { InferenceOutput, Stage } from "../api/types";
import { stages, titleCase } from "../display";

export function Wordmark() {
  return <a className="wordmark" href="#/" aria-label="Bearing welcome">
    <svg width="39" height="39" viewBox="0 0 56 56" aria-hidden="true">
      <circle cx="28" cy="28" r="26" fill="var(--color-berry)" />
      <path d="m28 28 13-16" stroke="white" strokeWidth="5" strokeLinecap="round" />
      <circle cx="28" cy="28" r="5" fill="white" />
    </svg>
    <span>bearing</span>
  </a>;
}

type Glyph = "chevron" | "plus" | "calendar" | "file" | "text" | "check" | "info";

export function Icon({ name }: { name: Glyph }) {
  const paths: Record<Glyph, ReactNode> = {
    chevron: <path d="m6 9 6 6 6-6" />,
    plus: <path d="M12 5v14M5 12h14" />,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4m10-4v4M3 10h18m-13 5h2m4 0h2" /></>,
    file: <path d="M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9m-7-6v6h7m-7-6 7 6M8 13h8m-8 4h8" />,
    text: <path d="M4 5h16M4 10h16M4 15h10M4 20h12" />,
    check: <path d="m5 12 4 4L19 6" />,
    info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5m0-8v.01" /></>,
  };
  return <svg className="icon" viewBox="0 0 24 24" width="24" height="24" fill="none"
    stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {paths[name]}
  </svg>;
}

type ButtonVariant = "primary" | "secondary" | "quiet";

export function Button({ variant = "primary", className = "", ...props }:
  ComponentProps<"button"> & { variant?: ButtonVariant }) {
  return <button type="button" className={`button button--${variant} ${className}`} {...props} />;
}

export function ButtonLink({ variant = "primary", className = "", ...props }:
  ComponentProps<"a"> & { variant?: ButtonVariant }) {
  return <a className={`button button--${variant} ${className}`} {...props} />;
}

export function Disclosure({ title, children, className = "" }: {
  title: ReactNode; children: ReactNode; className?: string;
}) {
  return <details className={`disclosure ${className}`}>
    <summary>{title}<Icon name="chevron" /></summary>
    <div className="disclosure-body">{children}</div>
  </details>;
}

export function Message({ children, kind = "info" }: { children: ReactNode; kind?: "info" | "error" | "success" }) {
  return <div className={`message message--${kind}`} role={kind === "error" ? "alert" : "status"}>
    <Icon name={kind === "success" ? "check" : "info"} />
    <div>{children}</div>
  </div>;
}

export function ScreenStatus({ children, loading = false }: { children: ReactNode; loading?: boolean }) {
  return <section className="screen-status" role={loading ? "status" : undefined}>
    {loading && <svg viewBox="0 0 48 48" width="36" height="36" aria-hidden="true">
      <path d="M5 37a19 19 0 0 1 38 0M24 36l9-18" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      <circle cx="24" cy="36" r="4" fill="currentColor" />
    </svg>}
    {children}
  </section>;
}

export function DemoLabel() {
  return <p className="demo-label"><strong>Invented example</strong><span>Pending clinical review</span></p>;
}

export function StageShape({ stage }: { stage: Stage }) {
  return <span className={`stage-shape stage-shape--${stage}`} aria-hidden="true" />;
}

export function StageChip({ stage }: { stage: Stage }) {
  return <span className={`stage-chip field--${stage}`}><StageShape stage={stage} />{stages[stage]}</span>;
}

let animatedNeedle = false;

export function Dial({ confidence, decorative = false }: {
  confidence: InferenceOutput["confidence"]; decorative?: boolean;
}) {
  const needle = useRef<SVGGElement>(null);
  const angle = 20;
  const width = confidence === "low" ? 99 : confidence === "medium" ? 44 : 16;
  const endpoint = (degrees: number) => {
    const radians = (degrees - 90) * Math.PI / 180;
    return `${120 + 100 * Math.cos(radians)} ${120 + 100 * Math.sin(radians)}`;
  };
  const wedge = confidence ? `M120 120 L${endpoint(angle - width / 2)} A100 100 0 0 1 ${endpoint(angle + width / 2)} Z` : "";
  useEffect(() => {
    if (!confidence || decorative || animatedNeedle || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    animatedNeedle = true;
    needle.current?.classList.add("dial-needle--enter");
  }, [confidence, decorative]);
  return <svg className={`dial${confidence ? "" : " dial--neutral"}`} viewBox="0 0 240 140"
    role={decorative ? undefined : "img"} aria-hidden={decorative || undefined}
    aria-label={decorative ? undefined : confidence ? `${titleCase(confidence)} confidence, shown qualitatively` : "No stage estimate"}>
    {confidence && <path d={wedge} fill="var(--color-petal)" />}
    <path d="M20 120 A100 100 0 0 1 220 120" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
    {confidence
      ? <g ref={needle} className="dial-needle">
          <path d="m120 22 9 98h-18z" fill="currentColor" />
          <circle cx="120" cy="120" r="9" fill="currentColor" />
        </g>
      : <circle cx="120" cy="120" r="6" fill="currentColor" />}
  </svg>;
}
