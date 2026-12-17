"use client";

import { ArrowDown, ArrowUp, Plus, RefreshCw, Trash2, Wand2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client-api";
import { contrast } from "@/lib/color";
import { hashPrompt } from "@/lib/hash";
import { ACTION_VARIANTS, COMPONENT_GUIDE, TONES, isSupportedType, type ActionSpec, type ComponentSpec, type ComponentType, type ItemSpec } from "@/lib/schemas/components";
import { FONT_FAMILIES, type DesignTokens } from "@/lib/schemas/design";
import type { DesignSystemRecord, ScreenRecord } from "@/lib/types";
import { EmptyHint, IconButton, PanelTabs, RangeField, Section, SelectField, SmallButton, TextField, Toggle, cx, timeAgo } from "./ui";
import { collectImages, type Studio } from "./useStudio";

type Tab = "properties" | "design" | "review";

const VARIANTS: Partial<Record<ComponentType, string[]>> = {
  hero: ["centered", "split", "cover"],
  text: ["heading", "body", "caption", "eyebrow"],
  button: ["primary", "secondary", "ghost"],
  card: ["elevated", "outline", "filled"],
  list: ["plain", "cards", "media"],
  productGrid: ["two", "three", "four", "scroll"],
  input: ["text", "password", "email"],
  image: ["wide", "square", "tall"],
  progress: ["bar", "steps"],
  tabs: ["pills", "underline"],
};

/** Which scalar fields each component type actually renders. */
const TEXT_FIELDS: Record<ComponentType, (keyof ComponentSpec)[]> = {
  header: ["title", "subtitle"], navbar: ["title"], sidebar: ["title", "subtitle"], bottomNav: [], footer: ["title", "text"],
  hero: ["label", "title", "subtitle"], text: ["label", "title", "subtitle", "text"], button: ["label"], buttonGroup: [],
  card: ["label", "title", "subtitle", "text", "value"], list: ["title", "subtitle"], productGrid: ["title", "subtitle"],
  form: ["title", "subtitle", "text"], input: ["label", "placeholder", "value"], searchBar: ["placeholder"], table: ["title", "subtitle"],
  chart: ["title", "subtitle", "value"], stats: ["title"], modal: ["title", "subtitle", "text"], tabs: [], image: ["title"],
  progress: ["title", "value"], chips: ["title"], profile: ["title", "subtitle"], banner: ["title", "text", "value"],
  map: ["title", "subtitle"], divider: ["label"], emptyState: ["title", "text"],
};

const FIELD_LABEL: Record<string, string> = { title: "Title", subtitle: "Subtitle", text: "Body text", label: "Label", placeholder: "Placeholder", value: "Value" };

export function RightPanel({ studio, tab, onTab }: { studio: Studio; tab: Tab; onTab: (tab: Tab) => void }) {
  const issues = studio.project.critique?.issues.length;
  return (
    <aside className="flex h-full w-[304px] flex-none flex-col border-l border-line bg-panel" aria-label="Inspector">
      <PanelTabs
        label="Inspector"
        value={tab}
        onChange={onTab}
        tabs={[{ value: "properties", label: "Properties" }, { value: "design", label: "Design system" }, { value: "review", label: "Review", badge: issues || undefined }]}
      />
      <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto">
        {tab === "properties" && <PropertiesTab studio={studio} />}
        {tab === "design" && <DesignTab studio={studio} />}
        {tab === "review" && <ReviewTab studio={studio} />}
      </div>
    </aside>
  );
}

// ── Properties ───────────────────────────────────────────────────────────────
function PropertiesTab({ studio }: { studio: Studio }) {
  const screen = studio.screens.find((s) => s.id === studio.selectedScreenId);
  if (!screen) return <EmptyHint title="Nothing selected">Select a screen on the canvas, then click any component to edit it.</EmptyHint>;
  if (!screen.spec) return <EmptyHint title={screen.name}>This screen has not been rendered in high fidelity yet.</EmptyHint>;
  const component = screen.spec.components.find((c) => c.id === studio.selectedComponentId);
  return component ? <ComponentEditor studio={studio} screen={screen} component={component} /> : <ScreenInspector studio={studio} screen={screen} />;
}

function ScreenInspector({ studio, screen }: { studio: Studio; screen: ScreenRecord }) {
  const spec = screen.spec!;
  const [instruction, setInstruction] = useState("");
  const busy = Boolean(studio.run?.active);
  return (
    <>
      <Section title="Screen">
        <div className="space-y-3">
          <TextField label="Name" value={spec.name} onChange={(value) => studio.renameScreen(screen.id, value)} />
          <dl className="space-y-1.5 text-[12.5px]">
            <div className="flex justify-between"><dt className="text-faint">Type</dt><dd className="text-fg">{spec.screenType}</dd></div>
            <div className="flex justify-between"><dt className="text-faint">Viewport</dt><dd className="font-mono text-[11.5px] text-fg">{spec.viewport.width} × {spec.viewport.height}</dd></div>
            <div className="flex justify-between"><dt className="text-faint">Layout</dt><dd className="text-fg">{spec.layout.structure}</dd></div>
          </dl>
          {spec.purpose && <p className="text-[12.5px] leading-relaxed text-muted">{spec.purpose}</p>}
        </div>
      </Section>

      <Section title={`Layers · ${spec.components.length}`}>
        <ol className="-mx-2">
          {spec.components.map((component) => (
            <li key={component.id}>
              <button type="button" onClick={() => studio.selectComponent(screen.id, component.id)} className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-raised">
                <span className={cx("w-[84px] flex-none truncate font-mono text-[10.5px]", isSupportedType(component.type) ? "text-faint" : "text-warn")}>{component.type}</span>
                <span className="min-w-0 flex-1 truncate text-[12.5px] text-fg">{component.title ?? component.label ?? component.placeholder ?? component.text ?? "—"}</span>
              </button>
            </li>
          ))}
        </ol>
      </Section>

      <Section title="Regenerate with AI">
        <label htmlFor="regen-direction" className="mb-1 block text-[11.5px] text-muted">Direction (optional)</label>
        <textarea
          id="regen-direction" value={instruction} onChange={(e) => setInstruction(e.target.value)} rows={2} maxLength={600}
          placeholder="e.g. lead with a map instead of a list"
          className="w-full resize-none rounded-md border border-line bg-ink px-2.5 py-2 text-[13px] leading-snug outline-none placeholder:text-faint focus:border-sky/70"
        />
        <SmallButton className="mt-2 w-full" disabled={busy} onClick={() => { studio.regenerate(screen.id, instruction.trim() || undefined); setInstruction(""); }}>
          <RefreshCw size={13} aria-hidden /> Regenerate this screen
        </SmallButton>
        <p className="mt-2 text-[11.5px] leading-relaxed text-faint">Rebuilds the wireframe and the high-fidelity design. The current version stays in History.</p>
      </Section>
    </>
  );
}

function ComponentEditor({ studio, screen, component }: { studio: Studio; screen: ScreenRecord; component: ComponentSpec }) {
  const supported = isSupportedType(component.type);
  const fields = supported ? TEXT_FIELDS[component.type as ComponentType] : (["title", "text"] as (keyof ComponentSpec)[]);
  const variants = supported ? VARIANTS[component.type as ComponentType] : undefined;
  const index = screen.spec!.components.findIndex((c) => c.id === component.id);
  const update = (patch: Partial<ComponentSpec>, key?: string) => studio.updateComponent(screen.id, component.id, patch, key);
  const images = useMemo(() => collectImages(screen.spec).filter((slot) => slot.componentId === component.id), [screen.spec, component.id]);

  const setItem = (itemIndex: number, patch: Partial<ItemSpec>, key: string) =>
    update({ items: component.items?.map((item, i) => (i === itemIndex ? { ...item, ...patch } : item)) }, `item-${itemIndex}-${key}`);
  const setAction = (actionIndex: number, patch: Partial<ActionSpec>, key: string) =>
    update({ actions: component.actions?.map((action, i) => (i === actionIndex ? { ...action, ...patch } : action)) }, `action-${actionIndex}-${key}`);

  return (
    <>
      <div className="flex items-center gap-1 border-b border-line-soft px-4 py-2.5">
        <div className="min-w-0 flex-1">
          <div className="font-mono text-[11px] text-sky">{component.type}</div>
          <div className="truncate font-mono text-[10px] text-faint">#{component.id}</div>
        </div>
        <IconButton label="Move up" disabled={index <= 0} onClick={() => studio.moveComponent(screen.id, component.id, -1)}><ArrowUp size={14} /></IconButton>
        <IconButton label="Move down" disabled={index >= screen.spec!.components.length - 1} onClick={() => studio.moveComponent(screen.id, component.id, 1)}><ArrowDown size={14} /></IconButton>
        <IconButton label="Delete component" onClick={() => studio.removeComponent(screen.id, component.id)}><Trash2 size={14} /></IconButton>
        <IconButton label="Deselect" onClick={() => studio.selectComponent(screen.id, null)}><X size={14} /></IconButton>
      </div>

      {!supported && (
        <div role="note" className="mx-4 mt-3 rounded-lg border border-warn/30 bg-warn/10 p-3 text-[12px] leading-relaxed text-fg">
          “{component.type}” is not a supported component, so a safe placeholder is shown. Delete it or regenerate the screen.
        </div>
      )}
      {supported && <p className="px-4 pt-3 text-[11.5px] leading-relaxed text-faint">{COMPONENT_GUIDE[component.type as ComponentType].split(". ")[0]}.</p>}

      {fields.length > 0 && (
        <Section title="Content">
          <div className="space-y-3">
            {fields.map((field) => (
              <TextField
                key={field}
                label={FIELD_LABEL[field] ?? field}
                multiline={field === "text"}
                value={String(component[field] ?? "")}
                onChange={(value) => update({ [field]: value || undefined } as Partial<ComponentSpec>, field)}
              />
            ))}
          </div>
        </Section>
      )}

      <Section title="Appearance">
        <div className="space-y-3">
          {variants && (
            <SelectField label="Variant" value={component.variant && variants.includes(component.variant) ? component.variant : ""} onChange={(value) => update({ variant: value || undefined })} options={[{ value: "", label: "Default" }, ...variants.map((v) => ({ value: v, label: v }))]} />
          )}
          <SelectField label="Tone" value={component.tone ?? "default"} onChange={(value) => update({ tone: value })} options={TONES} />
          {screen.spec!.viewport.platform !== "mobile" && !["header", "navbar", "sidebar", "bottomNav", "footer"].includes(component.type) && (
            <RangeField label="Width (columns of 12)" value={component.span ?? 12} min={3} max={12} onChange={(value) => update({ span: value }, "span")} />
          )}
          {component.type === "progress" && component.progress !== undefined && (
            <RangeField label="Progress" value={component.progress} min={0} max={100} suffix="%" onChange={(value) => update({ progress: value }, "progress")} />
          )}
        </div>
      </Section>

      {component.items && (
        <Section
          title={`Items · ${component.items.length}`}
          action={
            <IconButton label="Add item" className="h-6 w-6" disabled={component.items.length >= 16} onClick={() => update({ items: [...(component.items ?? []), { title: "New item" }] })}>
              <Plus size={13} />
            </IconButton>
          }
        >
          <ul className="space-y-2">
            {component.items.map((item, itemIndex) => (
              <li key={itemIndex} className="rounded-lg border border-line-soft bg-ink/60 p-2">
                <div className="flex items-center gap-1.5">
                  <input aria-label={`Item ${itemIndex + 1} title`} value={item.title} onChange={(e) => setItem(itemIndex, { title: e.target.value }, "title")} className="h-7 min-w-0 flex-1 rounded border border-transparent bg-transparent px-1.5 text-[12.5px] text-fg outline-none hover:border-line focus:border-sky/70" />
                  <IconButton label={`Remove item ${itemIndex + 1}`} className="h-6 w-6" onClick={() => update({ items: component.items?.filter((_, i) => i !== itemIndex) })}><X size={12} /></IconButton>
                </div>
                {(item.subtitle !== undefined || item.price !== undefined || item.value !== undefined || item.meta !== undefined) && (
                  <div className="mt-1 grid grid-cols-[1fr_auto] gap-1.5">
                    <input aria-label={`Item ${itemIndex + 1} subtitle`} value={item.subtitle ?? ""} placeholder="Subtitle" onChange={(e) => setItem(itemIndex, { subtitle: e.target.value || undefined }, "subtitle")} className="h-6 min-w-0 rounded border border-transparent bg-transparent px-1.5 text-[11.5px] text-muted outline-none placeholder:text-faint hover:border-line focus:border-sky/70" />
                    <input
                      aria-label={`Item ${itemIndex + 1} value`}
                      value={item.price ?? item.value ?? item.meta ?? ""}
                      placeholder="Value"
                      onChange={(e) => setItem(itemIndex, item.price !== undefined ? { price: e.target.value } : item.value !== undefined ? { value: e.target.value } : { meta: e.target.value }, "value")}
                      className="h-6 w-20 rounded border border-transparent bg-transparent px-1.5 text-right font-mono text-[11px] text-muted outline-none placeholder:text-faint hover:border-line focus:border-sky/70"
                    />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {component.actions && component.actions.length > 0 && (
        <Section title="Actions">
          <ul className="space-y-2">
            {component.actions.map((action, actionIndex) => (
              <li key={actionIndex} className="grid grid-cols-[1fr_104px] gap-1.5">
                <input aria-label={`Action ${actionIndex + 1} label`} value={action.label} onChange={(e) => setAction(actionIndex, { label: e.target.value }, "label")} className="h-8 min-w-0 rounded-md border border-line bg-ink px-2.5 text-[12.5px] outline-none focus:border-sky/70" />
                <select aria-label={`Action ${actionIndex + 1} style`} value={action.variant ?? "secondary"} onChange={(e) => setAction(actionIndex, { variant: e.target.value as ActionSpec["variant"] }, "variant")} className="h-8 rounded-md border border-line bg-ink px-2 text-[12px] text-muted outline-none focus:border-sky/70">
                  {ACTION_VARIANTS.map((variant) => <option key={variant} value={variant}>{variant}</option>)}
                </select>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {component.fields && component.fields.length > 0 && (
        <Section title="Form fields">
          <ul className="space-y-2">
            {component.fields.map((field, fieldIndex) => (
              <li key={fieldIndex} className="flex items-center gap-1.5">
                <input
                  aria-label={`Field ${fieldIndex + 1} label`} value={field.label}
                  onChange={(e) => update({ fields: component.fields?.map((f, i) => (i === fieldIndex ? { ...f, label: e.target.value } : f)) }, `field-${fieldIndex}`)}
                  className="h-8 min-w-0 flex-1 rounded-md border border-line bg-ink px-2.5 text-[12.5px] outline-none focus:border-sky/70"
                />
                <span className="w-16 flex-none font-mono text-[10.5px] text-faint">{field.inputType ?? "text"}</span>
                <IconButton label={`Remove field ${fieldIndex + 1}`} className="h-6 w-6" onClick={() => update({ fields: component.fields?.filter((_, i) => i !== fieldIndex) })}><X size={12} /></IconButton>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {images.length > 0 && (
        <Section title="Images">
          <ul className="space-y-3">
            {images.map((slot) => {
              const key = hashPrompt(slot.prompt);
              const view = studio.assetViews[key];
              const loading = studio.loadingImages.has(key);
              return (
                <li key={key} className="flex gap-3">
                  <div className="h-12 w-12 flex-none overflow-hidden rounded-md bg-raised ring-1 ring-line">
                    {view?.status === "ready" && view.url ? <img src={view.url} alt="" className="h-full w-full object-cover" /> : <div className={cx("h-full w-full", loading && "animate-pulse bg-hover")} />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-[11.5px] leading-snug text-muted" title={slot.prompt}>{slot.prompt}</p>
                    <div className="mt-1.5 flex items-center gap-2">
                      <SmallButton disabled={loading} onClick={() => void studio.generateImage(slot, view?.status === "ready")}>
                        {loading ? "Generating…" : view?.status === "ready" ? "Regenerate" : view?.status === "failed" ? "Retry" : "Generate"}
                      </SmallButton>
                      <span className={cx("font-mono text-[10px]", view?.status === "failed" ? "text-bad" : "text-faint")}>
                        {view?.status === "ready" ? "ready" : view?.status === "failed" ? "failed" : "pending"} · {slot.aspectRatio}
                      </span>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </Section>
      )}
    </>
  );
}

// ── Design system ────────────────────────────────────────────────────────────
const COLOR_GROUPS: { title: string; keys: (keyof DesignTokens["colors"])[] }[] = [
  { title: "Brand", keys: ["primary", "onPrimary", "secondary", "onSecondary", "accent"] },
  { title: "Surfaces", keys: ["background", "surface", "surfaceAlt", "border"] },
  { title: "Text", keys: ["text", "textMuted"] },
  { title: "Status", keys: ["success", "warning", "danger"] },
];

const HEX = /^#[0-9a-fA-F]{6}$/;

function ColorRow({ name, value, onChange }: { name: string; value: string; onChange: (value: string) => void }) {
  const [draft, setDraft] = useState(value);
  const [synced, setSynced] = useState(value);
  if (synced !== value) {
    // The token changed elsewhere (undo, AI refinement, colour picker): adopt it.
    setSynced(value);
    setDraft(value);
  }
  return (
    <div className="flex items-center gap-2.5">
      <input type="color" aria-label={`${name} colour`} value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} className="h-7 w-7 flex-none cursor-pointer overflow-hidden rounded-md ring-1 ring-line" />
      <span className="min-w-0 flex-1 truncate text-[12.5px] text-muted">{name}</span>
      <input
        aria-label={`${name} hex value`}
        value={draft}
        maxLength={7}
        spellCheck={false}
        onChange={(e) => {
          const next = e.target.value.trim();
          setDraft(next);
          if (HEX.test(next)) onChange(next.toUpperCase());
        }}
        onBlur={() => setDraft(value)}
        className={cx("h-7 w-[76px] rounded-md border bg-ink px-2 font-mono text-[11px] uppercase outline-none focus:border-sky/70", HEX.test(draft) ? "border-line text-fg" : "border-bad/60 text-bad")}
      />
    </div>
  );
}

function ContrastBadge({ label, fg, bg, target = 4.5 }: { label: string; fg: string; bg: string; target?: number }) {
  const ratio = contrast(fg, bg);
  const pass = ratio >= target;
  return (
    <div className="flex items-center justify-between gap-2 text-[12px]">
      <span className="flex items-center gap-2 text-muted">
        <span className="grid h-5 w-7 place-items-center rounded text-[10px] font-semibold ring-1 ring-line" style={{ background: bg, color: fg }}>Aa</span>
        {label}
      </span>
      <span className={cx("font-mono text-[11px]", pass ? "text-ok" : "text-bad")}>{ratio.toFixed(1)}:1 {pass ? "AA" : "fails AA"}</span>
    </div>
  );
}

function DesignTab({ studio }: { studio: Studio }) {
  const { designSystem, updateTokens, projectId } = studio;
  const [versions, setVersions] = useState<DesignSystemRecord[]>([]);
  const currentVersion = designSystem?.version;
  const saved = studio.saveState;

  useEffect(() => {
    if (!designSystem) return;
    let cancelled = false;
    api<{ versions: DesignSystemRecord[] }>(`/api/projects/${projectId}/design-system`)
      .then((result) => !cancelled && setVersions(result.versions))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [projectId, currentVersion, saved === "saved", Boolean(designSystem)]); // eslint-disable-line react-hooks/exhaustive-deps -- refresh after saves

  if (!designSystem) return <EmptyHint title="No design system yet">Colours, type and component styles are generated in stage three.</EmptyHint>;
  const t = designSystem.tokens;
  const set = <K extends keyof DesignTokens>(group: K, patch: Partial<DesignTokens[K]>, key: string) =>
    updateTokens((tokens) => ({ ...tokens, [group]: { ...(tokens[group] as object), ...patch } }), key);

  return (
    <>
      <Section title={t.name}>
        <p className="text-[12.5px] leading-relaxed text-muted">{t.rationale}</p>
        <p className="mt-2 font-mono text-[10.5px] text-faint">v{designSystem.version} · changes apply to every screen</p>
      </Section>

      <Section title="Colour">
        <div className="space-y-4">
          {COLOR_GROUPS.map((group) => (
            <div key={group.title}>
              <div className="mb-2 text-[11px] text-faint">{group.title}</div>
              <div className="space-y-2">
                {group.keys.map((key) => (
                  <ColorRow key={key} name={key} value={t.colors[key]} onChange={(value) => set("colors", { [key]: value }, `color-${key}`)} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Contrast">
        <div className="space-y-2">
          <ContrastBadge label="Text on background" fg={t.colors.text} bg={t.colors.background} />
          <ContrastBadge label="Text on surface" fg={t.colors.text} bg={t.colors.surface} />
          <ContrastBadge label="Muted on background" fg={t.colors.textMuted} bg={t.colors.background} />
          <ContrastBadge label="On primary" fg={t.colors.onPrimary} bg={t.colors.primary} />
        </div>
      </Section>

      <Section title="Typography">
        <div className="space-y-3">
          <SelectField label="Heading font" value={t.typography.headingFont} onChange={(value) => set("typography", { headingFont: value }, "heading-font")} options={FONT_FAMILIES} />
          <SelectField label="Body font" value={t.typography.bodyFont} onChange={(value) => set("typography", { bodyFont: value }, "body-font")} options={FONT_FAMILIES} />
          <RangeField label="Base size" value={t.typography.baseSize} min={12} max={20} step={0.5} suffix="px" onChange={(value) => set("typography", { baseSize: value }, "base")} />
          <RangeField label="Scale ratio" value={t.typography.scale} min={1.05} max={1.6} step={0.01} onChange={(value) => set("typography", { scale: value }, "scale")} />
          <RangeField label="Heading weight" value={t.typography.headingWeight} min={400} max={900} step={100} onChange={(value) => set("typography", { headingWeight: value }, "hw")} />
          <RangeField label="Line height" value={t.typography.lineHeight} min={1.1} max={2} step={0.05} onChange={(value) => set("typography", { lineHeight: value }, "lh")} />
        </div>
      </Section>

      <Section title="Shape and spacing">
        <div className="space-y-3">
          <RangeField label="Radius — small" value={t.radii.sm} min={0} max={32} suffix="px" onChange={(value) => set("radii", { sm: value }, "r-sm")} />
          <RangeField label="Radius — medium" value={t.radii.md} min={0} max={40} suffix="px" onChange={(value) => set("radii", { md: value }, "r-md")} />
          <RangeField label="Radius — large" value={t.radii.lg} min={0} max={56} suffix="px" onChange={(value) => set("radii", { lg: value }, "r-lg")} />
          <Toggle label="Pill-shaped controls" checked={t.radii.pill} onChange={(value) => set("radii", { pill: value }, "pill")} />
          <RangeField label="Spacing unit" value={t.spacing.unit} min={2} max={12} step={0.5} suffix="px" onChange={(value) => set("spacing", { unit: value }, "unit")} />
          <SelectField label="Density" value={t.spacing.density} onChange={(value) => set("spacing", { density: value }, "density")} options={["compact", "comfortable", "spacious"] as const} />
          <SelectField label="Shadows" value={t.shadows.style} onChange={(value) => set("shadows", { style: value }, "shadow")} options={["none", "soft", "crisp", "dramatic"] as const} />
        </div>
      </Section>

      <Section title="Component styles">
        <div className="space-y-3">
          <SelectField label="Buttons" value={t.components.button.style} onChange={(value) => set("components", { button: { ...t.components.button, style: value } }, "btn")} options={["solid", "soft", "outline"] as const} />
          <Toggle label="Uppercase button labels" checked={t.components.button.uppercase} onChange={(value) => set("components", { button: { ...t.components.button, uppercase: value } }, "btn-case")} />
          <SelectField label="Inputs" value={t.components.input.style} onChange={(value) => set("components", { input: { style: value } }, "input")} options={["outline", "filled", "underline"] as const} />
          <SelectField label="Cards" value={t.components.card.style} onChange={(value) => set("components", { card: { style: value } }, "card")} options={["elevated", "outline", "filled"] as const} />
          <SelectField label="Navigation" value={t.components.navigation.style} onChange={(value) => set("components", { navigation: { style: value } }, "nav")} options={["solid", "surface", "floating"] as const} />
        </div>
      </Section>

      {versions.length > 1 && (
        <Section title="Design system versions">
          <ol className="space-y-2">
            {versions.map((version) => (
              <li key={version.id} className="flex items-center gap-2.5">
                <span className="flex flex-none gap-0.5">
                  {[version.tokens.colors.primary, version.tokens.colors.accent, version.tokens.colors.background].map((color, i) => (
                    <i key={i} className="h-4 w-2.5 first:rounded-l last:rounded-r" style={{ background: color }} />
                  ))}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] text-fg">v{version.version} · {version.label ?? "Saved"}</span>
                  <span className="block font-mono text-[10.5px] text-faint">{timeAgo(version.createdAt)}</span>
                </span>
                {version.isCurrent ? <span className="font-mono text-[10.5px] text-ok">current</span> : <SmallButton onClick={() => studio.restoreDesignSystem(version)}>Restore</SmallButton>}
              </li>
            ))}
          </ol>
        </Section>
      )}
    </>
  );
}

// ── Review ───────────────────────────────────────────────────────────────────
const SEVERITY = { high: "text-bad border-bad/40", medium: "text-warn border-warn/40", low: "text-muted border-line" } as const;

function ReviewTab({ studio }: { studio: Studio }) {
  const critique = studio.project.critique;
  const busy = Boolean(studio.run?.active);
  const ready = studio.screens.some((s) => s.spec);

  if (!critique) {
    return (
      <>
        <EmptyHint title="No review yet">The design critic checks consistency, gaps, readability, accessibility and navigation.</EmptyHint>
        <div className="px-4"><SmallButton className="w-full" disabled={busy || !ready} onClick={studio.critique}>Run design review</SmallButton></div>
      </>
    );
  }

  return (
    <>
      <Section title="Design critic" action={<SmallButton disabled={busy} onClick={studio.critique}><RefreshCw size={12} aria-hidden /> Re-run</SmallButton>}>
        <div className="flex items-end gap-3">
          <span className="font-display text-[3.4rem] leading-[0.8] text-fg">{Math.round(critique.score)}</span>
          <span className="pb-1 font-mono text-[11px] text-faint">/ 100</span>
        </div>
        <p className="mt-3 text-[12.5px] leading-relaxed text-muted">{critique.summary}</p>
      </Section>

      {critique.strengths.length > 0 && (
        <Section title="Strengths">
          <ul className="space-y-1.5 text-[12.5px] leading-snug text-muted">
            {critique.strengths.map((item) => <li key={item} className="flex gap-2"><span className="text-ok">+</span>{item}</li>)}
          </ul>
        </Section>
      )}

      <Section title={`Issues · ${critique.issues.length}`}>
        {critique.issues.length === 0 ? (
          <p className="text-[12.5px] text-faint">The critic found nothing to fix.</p>
        ) : (
          <ul className="space-y-3">
            {critique.issues.map((issue, index) => {
              const target = studio.screens.find((s) => s.slug === issue.screen);
              return (
                <li key={index} className="rounded-lg border border-line-soft bg-ink/60 p-3">
                  <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.1em]">
                    <span className={cx("rounded border px-1.5 py-0.5", SEVERITY[issue.severity])}>{issue.severity}</span>
                    <span className="text-faint">{issue.category}</span>
                    {target ? (
                      <button type="button" onClick={() => studio.selectScreen(target.id)} className="ml-auto truncate normal-case tracking-normal text-sky hover:underline">{target.name}</button>
                    ) : (
                      <span className="ml-auto normal-case tracking-normal text-faint">{issue.screen || "all screens"}</span>
                    )}
                  </div>
                  <p className="mt-2 text-[12.5px] leading-snug text-fg">{issue.problem}</p>
                  <p className="mt-1 text-[12.5px] leading-snug text-muted">{issue.suggestion}</p>
                  <SmallButton className="mt-2.5" disabled={busy} onClick={() => studio.refine(issue.suggestion, target?.id)}>
                    <Wand2 size={12} aria-hidden /> Apply fix
                  </SmallButton>
                </li>
              );
            })}
          </ul>
        )}
      </Section>
    </>
  );
}
