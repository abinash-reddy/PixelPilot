"use client";

import { createContext, useContext, type ReactNode } from "react";
import { ImageIcon, MapPin, Navigation, TriangleAlert } from "lucide-react";
import { hashPrompt } from "@/lib/hash";
import type { ActionSpec, ComponentSpec, ComponentType, ItemSpec } from "@/lib/schemas/components";
import { Icon } from "./icons";

// ── Render context ───────────────────────────────────────────────────────────
export interface AssetView {
  status: "pending" | "ready" | "failed" | "loading";
  url?: string;
}

export interface RenderContextValue {
  mode: "hifi" | "wireframe";
  /** Keyed by hashPrompt(imagePrompt). */
  assets: Record<string, AssetView>;
}

export const RenderContext = createContext<RenderContextValue>({ mode: "hifi", assets: {} });

type Props = { spec: ComponentSpec };
const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");
const pick = <T extends string>(value: string | undefined, allowed: readonly T[], fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback;

// ── Primitives ───────────────────────────────────────────────────────────────
export function Picture({ prompt, ratio, className, round }: { prompt?: string; ratio?: string; className?: string; round?: boolean }) {
  const { mode, assets } = useContext(RenderContext);
  const asset = prompt ? assets[hashPrompt(prompt)] : undefined;
  const style = ratio ? { aspectRatio: ratio } : undefined;
  const classes = cx("pp-picture", round && "pp-picture--round", className);

  if (mode === "wireframe") {
    return <div className={cx(classes, "pp-picture--wire")} style={style} role="img" aria-label={prompt ? `Image: ${prompt}` : "Image"} />;
  }
  if (asset?.status === "ready" && asset.url) {
    return (
      <div className={classes} style={style}>
        <img src={asset.url} alt={prompt ?? ""} loading="lazy" draggable={false} />
      </div>
    );
  }
  const state = asset?.status ?? "pending";
  return (
    <div className={cx(classes, "pp-picture--placeholder", state === "loading" && "pp-picture--loading")} style={style} role="img" aria-label={prompt ? `Image pending: ${prompt}` : "Image pending"} title={prompt}>
      {!round && (
        <span className="pp-picture__label">
          {state === "failed" ? <TriangleAlert size={13} aria-hidden /> : <ImageIcon size={13} aria-hidden />}
          {state === "loading" ? "Generating" : state === "failed" ? "Image failed" : "Image pending"}
        </span>
      )}
    </div>
  );
}

function Button({ action, block }: { action: ActionSpec; block?: boolean }) {
  return (
    <span className={cx("pp-btn", `pp-btn--${action.variant ?? "secondary"}`, block && "pp-btn--block")} role="button" data-target={action.target}>
      <Icon name={action.icon} size={16} />
      <span>{action.label}</span>
    </span>
  );
}

function Actions({ actions, block, className }: { actions?: ActionSpec[]; block?: boolean; className?: string }) {
  if (!actions?.length) return null;
  return (
    <div className={cx("pp-actions", block && "pp-actions--block", className)}>
      {actions.map((action, index) => (
        <Button key={`${action.label}-${index}`} action={action} block={block} />
      ))}
    </div>
  );
}

function Heading({ spec, level = "lg" }: { spec: Pick<ComponentSpec, "title" | "subtitle">; level?: "md" | "lg" | "xl" }) {
  if (!spec.title && !spec.subtitle) return null;
  return (
    <div className="pp-heading">
      {spec.title && <div className={cx("pp-h", `pp-h--${level}`)}>{spec.title}</div>}
      {spec.subtitle && <div className="pp-sub">{spec.subtitle}</div>}
    </div>
  );
}

function Stars({ value }: { value: number }) {
  return (
    <span className="pp-rating" aria-label={`Rated ${value} out of 5`}>
      <Icon name="star" size={12} />
      {value.toFixed(1)}
    </span>
  );
}

// ── Navigation ───────────────────────────────────────────────────────────────
function Header({ spec }: Props) {
  return (
    <div className="pp-header">
      {spec.icon && (
        <span className="pp-iconbtn">
          <Icon name={spec.icon} size={20} />
        </span>
      )}
      <div className="pp-header__titles">
        {spec.subtitle && <div className="pp-header__eyebrow">{spec.subtitle}</div>}
        <div className="pp-header__title">{spec.title ?? spec.label}</div>
      </div>
      <div className="pp-header__actions">
        {spec.actions?.slice(0, 3).map((action, index) =>
          action.icon ? (
            <span key={index} className="pp-iconbtn" role="button" aria-label={action.label}>
              <Icon name={action.icon} size={20} />
            </span>
          ) : (
            <span key={index} className="pp-link">{action.label}</span>
          ),
        )}
      </div>
    </div>
  );
}

function Navbar({ spec }: Props) {
  return (
    <div className="pp-navbar">
      <div className="pp-brand">
        <span className="pp-brand__mark" />
        {spec.title ?? spec.label}
      </div>
      <nav className="pp-navbar__links">
        {spec.items?.slice(0, 6).map((item, index) => (
          <span key={index} className={cx("pp-navlink", item.active && "is-active")}>{item.title}</span>
        ))}
      </nav>
      <Actions actions={spec.actions?.slice(0, 2)} className="pp-navbar__actions" />
      <span className="pp-iconbtn pp-navbar__menu"><Icon name="menu" size={20} /></span>
    </div>
  );
}

function Sidebar({ spec }: Props) {
  return (
    <aside className="pp-sidebar">
      <div className="pp-brand">
        <span className="pp-brand__mark" />
        <span className="pp-sidebar__label">{spec.title ?? spec.label}</span>
      </div>
      <nav className="pp-sidebar__nav">
        {spec.items?.map((item, index) => (
          <span key={index} className={cx("pp-sidelink", item.active && "is-active")}>
            <Icon name={item.icon ?? "grid"} size={17} />
            <span className="pp-sidebar__label">{item.title}</span>
            {item.badge && <span className="pp-badge pp-sidebar__label">{item.badge}</span>}
          </span>
        ))}
      </nav>
      {spec.subtitle && <div className="pp-sidebar__foot pp-sidebar__label">{spec.subtitle}</div>}
    </aside>
  );
}

function BottomNav({ spec }: Props) {
  const items = spec.items?.slice(0, 5) ?? [];
  const activeIndex = Math.max(0, items.findIndex((i) => i.active));
  return (
    <nav className="pp-bottomnav">
      {items.map((item, index) => (
        <span key={index} className={cx("pp-bottomnav__item", index === activeIndex && "is-active")}>
          <Icon name={item.icon ?? "grid"} size={21} />
          <span>{item.title}</span>
        </span>
      ))}
    </nav>
  );
}

function Footer({ spec }: Props) {
  return (
    <footer className="pp-footer">
      <div>
        <div className="pp-brand"><span className="pp-brand__mark" />{spec.title}</div>
        {spec.text && <p className="pp-sub">{spec.text}</p>}
      </div>
      <div className="pp-footer__links">
        {spec.items?.map((item, index) => <span key={index} className="pp-navlink">{item.title}</span>)}
      </div>
    </footer>
  );
}

// ── Content ──────────────────────────────────────────────────────────────────
function Hero({ spec }: Props) {
  const variant = pick(spec.variant, ["centered", "split", "cover"] as const, spec.imagePrompt ? "split" : "centered");
  return (
    <section className={cx("pp-hero", `pp-hero--${variant}`)}>
      {variant === "cover" && spec.imagePrompt && <Picture prompt={spec.imagePrompt} className="pp-hero__cover" />}
      <div className="pp-hero__copy">
        {spec.label && <div className="pp-eyebrow">{spec.label}</div>}
        <div className="pp-h pp-h--display">{spec.title}</div>
        {(spec.subtitle || spec.text) && <p className="pp-lead">{spec.subtitle ?? spec.text}</p>}
        <Actions actions={spec.actions} />
      </div>
      {variant !== "cover" && spec.imagePrompt && <Picture prompt={spec.imagePrompt} ratio={variant === "split" ? "4 / 3" : "16 / 9"} className="pp-hero__media" />}
    </section>
  );
}

function Text({ spec }: Props) {
  const variant = pick(spec.variant, ["heading", "body", "caption", "eyebrow"] as const, spec.text ? "body" : "heading");
  return (
    <div className={cx("pp-text", `pp-text--${variant}`)}>
      {spec.label && <div className="pp-eyebrow">{spec.label}</div>}
      {spec.title && <div className={cx("pp-h", variant === "heading" ? "pp-h--xl" : "pp-h--md")}>{spec.title}</div>}
      {spec.subtitle && <div className="pp-sub">{spec.subtitle}</div>}
      {spec.text && <p>{spec.text}</p>}
    </div>
  );
}

function SingleButton({ spec }: Props) {
  return <Button block action={{ label: spec.label ?? spec.title ?? "Continue", variant: pick(spec.variant, ["primary", "secondary", "ghost", "destructive"] as const, "primary"), icon: spec.icon }} />;
}

function ButtonGroup({ spec }: Props) {
  return <Actions actions={spec.actions} />;
}

function Card({ spec }: Props) {
  const variant = ["elevated", "outline", "filled"].includes(spec.variant ?? "") ? spec.variant : undefined;
  return (
    <article className={cx("pp-card", variant && `pp-card--${variant}`)}>
      {spec.imagePrompt && <Picture prompt={spec.imagePrompt} ratio="16 / 9" className="pp-card__media" />}
      <div className="pp-card__body">
        {spec.label && <div className="pp-eyebrow">{spec.label}</div>}
        <div className="pp-card__row">
          {spec.icon && <span className="pp-iconchip"><Icon name={spec.icon} size={18} /></span>}
          <Heading spec={spec} level="md" />
          {spec.value && <div className="pp-card__value">{spec.value}</div>}
        </div>
        {spec.text && <p className="pp-copy">{spec.text}</p>}
        {spec.items && spec.items.length > 0 && (
          <dl className="pp-kv">
            {spec.items.map((item, index) => (
              <div key={index}>
                <dt>{item.title}</dt>
                <dd>{item.value ?? item.price ?? item.meta ?? item.subtitle}</dd>
              </div>
            ))}
          </dl>
        )}
        <Actions actions={spec.actions} />
      </div>
    </article>
  );
}

function ListRow({ item, media }: { item: ItemSpec; media: boolean }) {
  return (
    <div className="pp-row">
      {item.imagePrompt ? (
        <Picture prompt={item.imagePrompt} ratio="1 / 1" className={cx("pp-row__thumb", media && "pp-row__thumb--lg")} />
      ) : item.icon ? (
        <span className="pp-iconchip"><Icon name={item.icon} size={18} /></span>
      ) : null}
      <div className="pp-row__main">
        <div className="pp-row__title">
          {item.title}
          {item.badge && <span className="pp-badge">{item.badge}</span>}
        </div>
        {item.subtitle && <div className="pp-row__sub">{item.subtitle}</div>}
        {item.rating !== undefined && <Stars value={item.rating} />}
      </div>
      <div className="pp-row__end">
        {(item.value || item.price) && <div className="pp-row__value">{item.price ?? item.value}</div>}
        {item.meta && <div className="pp-row__meta">{item.meta}</div>}
      </div>
    </div>
  );
}

function List({ spec }: Props) {
  const variant = pick(spec.variant, ["plain", "cards", "media"] as const, "plain");
  return (
    <section className="pp-section">
      <SectionHead spec={spec} />
      <div className={cx("pp-list", `pp-list--${variant}`)}>
        {spec.items?.map((item, index) => <ListRow key={index} item={item} media={variant === "media"} />)}
      </div>
    </section>
  );
}

function SectionHead({ spec }: Props) {
  if (!spec.title && !spec.subtitle) return null;
  return (
    <div className="pp-sectionhead">
      <Heading spec={spec} level="md" />
      {spec.actions?.[0] && <span className="pp-link">{spec.actions[0].label}</span>}
    </div>
  );
}

function ProductGrid({ spec }: Props) {
  const variant = pick(spec.variant, ["two", "three", "four", "scroll"] as const, "two");
  return (
    <section className="pp-section">
      <SectionHead spec={spec} />
      <div className={cx("pp-grid", `pp-grid--${variant}`)}>
        {spec.items?.map((item, index) => (
          <div key={index} className="pp-tile">
            <div className="pp-tile__media">
              <Picture prompt={item.imagePrompt ?? item.title} ratio="1 / 1" />
              {item.badge && <span className="pp-badge pp-badge--float">{item.badge}</span>}
            </div>
            <div className="pp-tile__title">{item.title}</div>
            {item.subtitle && <div className="pp-row__sub">{item.subtitle}</div>}
            <div className="pp-tile__foot">
              {(item.price || item.value) && <span className="pp-tile__price">{item.price ?? item.value}</span>}
              {item.rating !== undefined && <Stars value={item.rating} />}
              {item.meta && <span className="pp-row__meta">{item.meta}</span>}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function Field({ label, placeholder, inputType, value, options }: { label?: string; placeholder?: string; inputType?: string; value?: string; options?: string[] }) {
  if (inputType === "checkbox" || inputType === "toggle") {
    return (
      <div className="pp-check">
        <span className={cx(inputType === "toggle" ? "pp-toggle" : "pp-checkbox", value && value !== "false" && "is-on")} />
        <span>{label}</span>
      </div>
    );
  }
  return (
    <div className="pp-field">
      {label && <span className="pp-field__label">{label}</span>}
      <div className={cx("pp-input", inputType === "textarea" && "pp-input--area")}>
        <span className={value ? "pp-input__value" : "pp-input__placeholder"}>
          {value ? (inputType === "password" ? "•".repeat(Math.min(10, value.length)) : value) : (placeholder ?? options?.[0] ?? "")}
        </span>
        {inputType === "select" && <Icon name="filter" size={15} />}
        {inputType === "date" && <Icon name="calendar" size={15} />}
        {inputType === "password" && <Icon name="eye" size={15} />}
      </div>
    </div>
  );
}

function Form({ spec }: Props) {
  return (
    <section className="pp-form">
      <Heading spec={spec} level="lg" />
      {spec.fields?.map((field, index) => <Field key={index} {...field} />)}
      {spec.text && <p className="pp-caption">{spec.text}</p>}
      <Actions actions={spec.actions} block />
    </section>
  );
}

function Input({ spec }: Props) {
  return <Field label={spec.label ?? spec.title} placeholder={spec.placeholder} inputType={pick(spec.variant, ["text", "password", "email"] as const, "text")} value={spec.value} />;
}

function SearchBar({ spec }: Props) {
  return (
    <div className="pp-search">
      <div className="pp-input pp-input--search">
        <Icon name="search" size={17} />
        <span className="pp-input__placeholder">{spec.placeholder ?? spec.label ?? "Search"}</span>
        {spec.icon && <Icon name={spec.icon} size={17} />}
      </div>
      {spec.items && spec.items.length > 0 && <ChipRow items={spec.items} />}
    </div>
  );
}

function ChipRow({ items }: { items: ItemSpec[] }) {
  return (
    <div className="pp-chips">
      {items.map((item, index) => (
        <span key={index} className={cx("pp-chip", item.active && "is-active")}>
          <Icon name={item.icon} size={14} />
          {item.title}
        </span>
      ))}
    </div>
  );
}

function Chips({ spec }: Props) {
  return (
    <section className="pp-section">
      <SectionHead spec={spec} />
      <ChipRow items={spec.items ?? []} />
    </section>
  );
}

function Table({ spec }: Props) {
  const columns = spec.columns ?? [];
  return (
    <section className="pp-panel">
      <SectionHead spec={spec} />
      <div className="pp-tablewrap">
        <table className="pp-table">
          <thead>
            <tr>{columns.map((column, index) => <th key={index}>{column}</th>)}</tr>
          </thead>
          <tbody>
            {spec.rows?.map((row, r) => (
              <tr key={r}>
                {columns.map((_, c) => <td key={c}>{row[c] ?? ""}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const SERIES_COLORS = ["var(--pp-primary)", "var(--pp-accent)", "var(--pp-secondary)", "var(--pp-muted)"];

function Chart({ spec }: Props) {
  const type = spec.chartType ?? "bar";
  const series = (spec.series ?? []).filter((s) => s.values.length > 0);
  const W = 320;
  const H = 140;
  let body: ReactNode = null;

  if (!series.length) {
    body = <div className="pp-chart__empty">No data</div>;
  } else if (type === "donut") {
    const values = series.length > 1 ? series.map((s) => s.values.reduce((a, b) => a + Math.abs(b), 0)) : series[0].values.map(Math.abs);
    const labels = series.length > 1 ? series.map((s) => s.label) : series[0].values.map((_, i) => spec.xLabels?.[i] ?? `Segment ${i + 1}`);
    const total = values.reduce((a, b) => a + b, 0) || 1;
    const R = 42;
    const C = 2 * Math.PI * R;
    const offsets = values.map((_, i) => values.slice(0, i).reduce((a, b) => a + b, 0));
    body = (
      <div className="pp-donut">
        <svg viewBox="0 0 120 120" role="img" aria-label={spec.title ?? "Donut chart"}>
          {values.map((value, i) => (
            <circle
              key={i} cx="60" cy="60" r={R} fill="none" strokeWidth="16"
              stroke={SERIES_COLORS[i % SERIES_COLORS.length]} opacity={1 - Math.floor(i / SERIES_COLORS.length) * 0.35}
              strokeDasharray={`${Math.max(0, (value / total) * C - 2)} ${C}`}
              strokeDashoffset={-(offsets[i] / total) * C}
              transform="rotate(-90 60 60)"
            />
          ))}
        </svg>
        <ul className="pp-legend pp-legend--stack">
          {labels.map((label, i) => (
            <li key={i}>
              <i style={{ background: SERIES_COLORS[i % SERIES_COLORS.length] }} />
              {label}
              <b>{Math.round((values[i] / total) * 100)}%</b>
            </li>
          ))}
        </ul>
      </div>
    );
  } else {
    const all = series.flatMap((s) => s.values);
    const max = Math.max(...all, 0);
    const min = Math.min(...all, 0);
    const range = max - min || 1;
    const count = Math.max(...series.map((s) => s.values.length));
    const y = (value: number) => H - 6 - ((value - min) / range) * (H - 16);
    const gridlines = [0.25, 0.5, 0.75, 1].map((f) => <line key={f} x1="0" x2={W} y1={H - 6 - f * (H - 16)} y2={H - 6 - f * (H - 16)} className="pp-chart__grid" />);

    if (type === "bar") {
      const slot = W / count;
      const barWidth = Math.max(2, (slot * 0.68) / series.length);
      body = (
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={spec.title ?? "Bar chart"}>
          {gridlines}
          {series.map((s, si) =>
            s.values.map((value, i) => {
              const top = y(Math.max(value, 0));
              const bottom = y(Math.min(value, 0));
              return (
                <rect
                  key={`${si}-${i}`} x={i * slot + slot * 0.16 + si * barWidth} y={top} width={barWidth - 1.5}
                  height={Math.max(1.5, bottom - top)} rx="2" fill={SERIES_COLORS[si % SERIES_COLORS.length]}
                />
              );
            }),
          )}
        </svg>
      );
    } else {
      const x = (i: number, length: number) => (length <= 1 ? W / 2 : (i / (length - 1)) * W);
      body = (
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={spec.title ?? "Line chart"}>
          {gridlines}
          {series.map((s, si) => {
            const points = s.values.map((value, i) => `${x(i, s.values.length).toFixed(1)},${y(value).toFixed(1)}`).join(" ");
            return (
              <g key={si}>
                {type === "area" && <polygon points={`0,${H - 6} ${points} ${W},${H - 6}`} fill={SERIES_COLORS[si % SERIES_COLORS.length]} opacity="0.16" />}
                <polyline points={points} fill="none" stroke={SERIES_COLORS[si % SERIES_COLORS.length]} strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              </g>
            );
          })}
        </svg>
      );
    }
  }

  return (
    <section className="pp-panel pp-chart">
      <div className="pp-sectionhead">
        <Heading spec={spec} level="md" />
        {spec.value && <div className="pp-card__value">{spec.value}</div>}
      </div>
      <div className="pp-chart__plot">{body}</div>
      {type !== "donut" && spec.xLabels && spec.xLabels.length > 0 && (
        <div className="pp-chart__axis">{spec.xLabels.map((label, index) => <span key={index}>{label}</span>)}</div>
      )}
      {type !== "donut" && series.length > 1 && (
        <ul className="pp-legend">
          {series.map((s, i) => (
            <li key={i}><i style={{ background: SERIES_COLORS[i % SERIES_COLORS.length] }} />{s.label}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Stats({ spec }: Props) {
  return (
    <section className="pp-section">
      <SectionHead spec={spec} />
      <div className="pp-stats">
        {spec.items?.map((item, index) => {
          const delta = item.meta ?? item.badge;
          const negative = delta ? /^\s*[-−▼↓]/.test(delta) : false;
          return (
            <div key={index} className="pp-stat">
              <div className="pp-stat__label">
                <Icon name={item.icon} size={15} />
                {item.title}
              </div>
              <div className="pp-stat__value">{item.value ?? item.price ?? "—"}</div>
              {delta && <div className={cx("pp-stat__delta", negative && "is-negative")}>{delta}</div>}
              {item.subtitle && <div className="pp-row__sub">{item.subtitle}</div>}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Modal({ spec }: Props) {
  return (
    <div className="pp-modal">
      <div className="pp-modal__dialog" role="dialog" aria-label={spec.title}>
        {spec.icon && <span className="pp-iconchip pp-iconchip--lg"><Icon name={spec.icon} size={22} /></span>}
        <Heading spec={spec} level="lg" />
        {spec.text && <p className="pp-copy">{spec.text}</p>}
        {spec.fields?.map((field, index) => <Field key={index} {...field} />)}
        <Actions actions={spec.actions} block />
      </div>
    </div>
  );
}

function Tabs({ spec }: Props) {
  const items = spec.items ?? [];
  const active = Math.min(spec.activeIndex ?? Math.max(0, items.findIndex((i) => i.active)), Math.max(0, items.length - 1));
  return (
    <div className={cx("pp-tabs", spec.variant === "underline" && "pp-tabs--underline")} role="tablist">
      {items.map((item, index) => (
        <span key={index} role="tab" aria-selected={index === active} className={cx("pp-tab", index === active && "is-active")}>{item.title}</span>
      ))}
    </div>
  );
}

function Image({ spec }: Props) {
  const ratio = { wide: "16 / 9", square: "1 / 1", tall: "3 / 4" }[pick(spec.variant, ["wide", "square", "tall"] as const, "wide")];
  return (
    <figure className="pp-figure">
      <Picture prompt={spec.imagePrompt ?? spec.title ?? "Image"} ratio={ratio} />
      {spec.title && <figcaption className="pp-caption">{spec.title}</figcaption>}
    </figure>
  );
}

function Progress({ spec }: Props) {
  const steps = spec.items ?? [];
  const asSteps = spec.variant === "steps" || (steps.length > 0 && spec.progress === undefined);
  if (asSteps) {
    const current = Math.max(0, steps.findIndex((s) => s.active));
    return (
      <section className="pp-section">
        <SectionHead spec={spec} />
        <ol className="pp-steps">
          {steps.map((step, index) => (
            <li key={index} className={cx("pp-step", index < current && "is-done", index === current && "is-active")}>
              <span className="pp-step__dot">{index < current ? <Icon name="check" size={12} /> : index + 1}</span>
              <div>
                <div className="pp-row__title">{step.title}</div>
                {(step.subtitle || step.meta) && <div className="pp-row__sub">{step.subtitle ?? step.meta}</div>}
              </div>
            </li>
          ))}
        </ol>
      </section>
    );
  }
  const value = Math.round(spec.progress ?? 0);
  return (
    <section className="pp-section">
      <div className="pp-sectionhead">
        <Heading spec={spec} level="md" />
        <div className="pp-row__value">{spec.value ?? `${value}%`}</div>
      </div>
      <div className="pp-bar" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
        <span style={{ width: `${value}%` }} />
      </div>
    </section>
  );
}

function Profile({ spec }: Props) {
  return (
    <section className="pp-profile">
      <Picture prompt={spec.imagePrompt ?? `Portrait of ${spec.title ?? "user"}`} ratio="1 / 1" round className="pp-avatar" />
      <div className="pp-profile__main">
        <div className="pp-h pp-h--lg">{spec.title}</div>
        {spec.subtitle && <div className="pp-sub">{spec.subtitle}</div>}
      </div>
      {spec.items && spec.items.length > 0 && (
        <div className="pp-profile__stats">
          {spec.items.slice(0, 4).map((item, index) => (
            <div key={index}>
              <b>{item.value ?? item.meta ?? "—"}</b>
              <span>{item.title}</span>
            </div>
          ))}
        </div>
      )}
      <Actions actions={spec.actions} />
    </section>
  );
}

function Banner({ spec }: Props) {
  return (
    <div className="pp-banner">
      {spec.icon && <span className="pp-iconchip"><Icon name={spec.icon} size={18} /></span>}
      <div className="pp-banner__copy">
        {spec.title && <div className="pp-row__title">{spec.title}</div>}
        {(spec.text || spec.subtitle) && <div className="pp-row__sub">{spec.text ?? spec.subtitle}</div>}
      </div>
      {spec.value && <div className="pp-card__value">{spec.value}</div>}
      <Actions actions={spec.actions?.slice(0, 1)} />
    </div>
  );
}

function MapBlock({ spec }: Props) {
  return (
    <div className="pp-map" role="img" aria-label={spec.title ?? "Map"}>
      <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" aria-hidden>
        <path d="M-10 130 C 60 110, 90 150, 150 120 S 260 60, 330 80" className="pp-map__road" />
        <path d="M40 -10 C 60 50, 120 60, 130 190" className="pp-map__road" />
        <path d="M230 -10 C 220 60, 260 110, 250 190" className="pp-map__road" />
        <path d="M70 128 C 110 140, 140 122, 170 108 S 225 78, 246 70" className="pp-map__route" />
        <circle cx="70" cy="128" r="5" className="pp-map__origin" />
      </svg>
      <span className="pp-map__pin" style={{ left: "77%", top: "39%" }}><MapPin size={22} aria-hidden /></span>
      <span className="pp-map__you"><Navigation size={12} aria-hidden /></span>
      {(spec.title || spec.subtitle) && (
        <div className="pp-map__card">
          <div className="pp-row__title">{spec.title}</div>
          {spec.subtitle && <div className="pp-row__sub">{spec.subtitle}</div>}
        </div>
      )}
    </div>
  );
}

function Divider({ spec }: Props) {
  return <div className="pp-divider">{(spec.label || spec.title) && <span>{spec.label ?? spec.title}</span>}</div>;
}

function EmptyState({ spec }: Props) {
  return (
    <section className="pp-empty">
      {spec.imagePrompt ? (
        <Picture prompt={spec.imagePrompt} ratio="4 / 3" className="pp-empty__media" />
      ) : (
        <span className="pp-iconchip pp-iconchip--xl"><Icon name={spec.icon ?? "sparkles"} size={30} /></span>
      )}
      <div className="pp-h pp-h--xl">{spec.title}</div>
      {(spec.text || spec.subtitle) && <p className="pp-lead">{spec.text ?? spec.subtitle}</p>}
      <Actions actions={spec.actions} block />
    </section>
  );
}

/** Rendered for any component type the registry does not know. Never throws, never executes model output. */
export function Unsupported({ spec }: Props) {
  return (
    <div className="pp-unsupported" role="note">
      <TriangleAlert size={16} aria-hidden />
      <div>
        <b>Unsupported component “{spec.type}”</b>
        <span>{spec.title ?? spec.label ?? spec.text ?? "This block could not be rendered. Regenerate the screen or remove it."}</span>
      </div>
    </div>
  );
}

// ── Registry ─────────────────────────────────────────────────────────────────
export type Region = "top" | "side" | "bottom" | "footer" | "body";

export interface RegistryEntry {
  component: (props: Props) => ReactNode;
  region: Region;
  /** Components that paint their own surface handle `tone` themselves. */
  ownSurface?: boolean;
}

export const REGISTRY: Record<ComponentType, RegistryEntry> = {
  header: { component: Header, region: "top", ownSurface: true },
  navbar: { component: Navbar, region: "top", ownSurface: true },
  sidebar: { component: Sidebar, region: "side", ownSurface: true },
  bottomNav: { component: BottomNav, region: "bottom", ownSurface: true },
  footer: { component: Footer, region: "footer", ownSurface: true },
  hero: { component: Hero, region: "body", ownSurface: true },
  text: { component: Text, region: "body" },
  button: { component: SingleButton, region: "body" },
  buttonGroup: { component: ButtonGroup, region: "body" },
  card: { component: Card, region: "body", ownSurface: true },
  list: { component: List, region: "body" },
  productGrid: { component: ProductGrid, region: "body" },
  form: { component: Form, region: "body" },
  input: { component: Input, region: "body" },
  searchBar: { component: SearchBar, region: "body" },
  table: { component: Table, region: "body", ownSurface: true },
  chart: { component: Chart, region: "body", ownSurface: true },
  stats: { component: Stats, region: "body" },
  modal: { component: Modal, region: "body", ownSurface: true },
  tabs: { component: Tabs, region: "body" },
  image: { component: Image, region: "body" },
  progress: { component: Progress, region: "body" },
  chips: { component: Chips, region: "body" },
  profile: { component: Profile, region: "body" },
  banner: { component: Banner, region: "body", ownSurface: true },
  map: { component: MapBlock, region: "body", ownSurface: true },
  divider: { component: Divider, region: "body" },
  emptyState: { component: EmptyState, region: "body" },
};
