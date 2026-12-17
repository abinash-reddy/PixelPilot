import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { REGISTRY } from "@/components/renderer/components";
import { ScreenRenderer } from "@/components/renderer/ScreenRenderer";
import { WIREFRAME_TOKENS, googleFontsHrefs, tokensToCssVars } from "@/components/renderer/tokens";
import { collectImages } from "@/components/studio/useStudio";
import { EXAMPLES } from "@/lib/examples";
import { hashPrompt } from "@/lib/hash";
import { COMPONENT_TYPES, type ComponentSpec } from "@/lib/schemas/components";
import type { ScreenSpec } from "@/lib/schemas/design";

afterEach(cleanup);

const tokens = EXAMPLES[0].tokens;
const screenOf = (components: Partial<ComponentSpec>[], platform: "mobile" | "desktop" = "mobile"): ScreenSpec => ({
  slug: "test", name: "Test", screenType: "generic",
  viewport: { platform, width: platform === "mobile" ? 390 : 1440, height: 844 },
  layout: { structure: "stack" },
  components: components as ComponentSpec[],
});

/** A component spec with every optional field populated, to exercise each renderer fully. */
const full = (type: string): Partial<ComponentSpec> => ({
  id: `c-${type}`, type, title: `${type} title`, subtitle: "Subtitle", text: "Body text", label: "Label", placeholder: "Placeholder", value: "42",
  icon: "star", imagePrompt: `Image for ${type}`, progress: 60, activeIndex: 1,
  items: [{ title: "Item one", subtitle: "Sub", meta: "+4%", value: "10", price: "$5", rating: 4.5, badge: "New", icon: "home", active: true, imagePrompt: "Item image" }, { title: "Item two" }],
  actions: [{ label: "Primary action", variant: "primary", icon: "plus" }, { label: "Secondary action", variant: "ghost" }],
  fields: [{ label: "Email", inputType: "email", placeholder: "you@example.com" }, { label: "Remember me", inputType: "toggle", value: "true" }, { label: "Notes", inputType: "textarea" }],
  columns: ["Name", "Plan"], rows: [["Ada", "Pro"], ["Lin"]],
  series: [{ label: "A", values: [1, 5, 3, 8] }, { label: "B", values: [2, 2, 4, 6] }], xLabels: ["Q1", "Q2", "Q3", "Q4"],
});

describe("component registry", () => {
  it("has a real component for every type the model may produce", () => {
    expect(Object.keys(REGISTRY).sort()).toEqual([...COMPONENT_TYPES].sort());
  });

  it.each(COMPONENT_TYPES)("renders %s with real DOM", (type) => {
    const { container } = render(<ScreenRenderer spec={screenOf([full(type)])} tokens={tokens} />);
    const node = container.querySelector(`[data-node-id="c-${type}"]`);
    expect(node, "wrapper node").not.toBeNull();
    expect(node!.children.length).toBeGreaterThan(0);
    expect(container.querySelector(".pp-unsupported")).toBeNull();
  });

  it.each(["line", "bar", "area", "donut"] as const)("draws a %s chart as SVG from the generated data", (chartType) => {
    const { container } = render(<ScreenRenderer spec={screenOf([{ ...full("chart"), chartType }])} tokens={tokens} />);
    const svg = container.querySelector(".pp-chart svg");
    expect(svg).not.toBeNull();
    expect(svg!.querySelectorAll(chartType === "bar" ? "rect" : chartType === "donut" ? "circle" : "polyline").length).toBeGreaterThan(0);
  });

  it("survives sparse and degenerate specs", () => {
    const sparse = COMPONENT_TYPES.map((type) => ({ id: `s-${type}`, type }));
    expect(() => render(<ScreenRenderer spec={screenOf(sparse)} tokens={tokens} />)).not.toThrow();
    expect(() => render(<ScreenRenderer spec={screenOf([{ id: "c", type: "chart", series: [{ label: "x", values: [0] }] }, { id: "t", type: "table", columns: [], rows: [["orphan"]] }])} tokens={tokens} />)).not.toThrow();
  });
});

describe("ScreenRenderer", () => {
  it("renders every example screen, in both fidelities", () => {
    for (const example of EXAMPLES) {
      for (const screen of example.screens) {
        for (const mode of ["hifi", "wireframe"] as const) {
          const { container, unmount } = render(<ScreenRenderer spec={screen} tokens={example.tokens} mode={mode} />);
          const root = container.querySelector(".pp-screen") as HTMLElement;
          expect(root.dataset.mode).toBe(mode);
          expect(container.querySelectorAll(".pp-node")).toHaveLength(screen.components.length);
          expect(container.querySelector(".pp-unsupported"), `${example.id}/${screen.slug}`).toBeNull();
          unmount();
        }
      }
    }
  });

  it("renders text, buttons and navigation as real elements with the generated content", () => {
    const { getByText, container } = render(<ScreenRenderer spec={EXAMPLES[0].screens[0]} tokens={tokens} />);
    expect(getByText("Popular near you")).toBeTruthy();
    expect(getByText("Lumen Ramen Bar")).toBeTruthy();
    expect(getByText("Free delivery this week")).toBeTruthy();
    expect(container.querySelector(".pp-bottomnav")!.textContent).toContain("Orders");
    expect(container.querySelectorAll('[role="button"]').length).toBeGreaterThan(0);
    expect(container.querySelector("canvas")).toBeNull(); // nothing is a flattened bitmap
  });

  it("places navigation components in their regions regardless of order", () => {
    const { container } = render(
      <ScreenRenderer spec={screenOf([{ id: "b", type: "bottomNav", items: [{ title: "Home" }] }, { id: "t", type: "text", title: "Body" }, { id: "s", type: "sidebar", title: "App" }, { id: "h", type: "header", title: "Top" }], "desktop")} tokens={tokens} />,
    );
    const root = container.querySelector(".pp-screen")!;
    expect((root.children[0] as HTMLElement).dataset.type).toBe("sidebar");
    const main = root.querySelector(".pp-main")!;
    expect((main.children[0] as HTMLElement).dataset.type).toBe("header");
    expect(main.querySelector(".pp-body")!.children).toHaveLength(1);
    expect((main.lastElementChild as HTMLElement).dataset.type).toBe("bottomNav");
  });

  it("applies the project's design tokens as CSS variables and style flags", () => {
    const { container } = render(<ScreenRenderer spec={EXAMPLES[1].screens[0]} tokens={EXAMPLES[1].tokens} />);
    const root = container.querySelector(".pp-screen") as HTMLElement;
    expect(root.style.getPropertyValue("--pp-primary")).toBe("#22392C");
    expect(root.style.getPropertyValue("--pp-font-heading")).toContain("Fraunces");
    expect(root.dataset.button).toBe("solid");
    expect(root.dataset.buttonCase).toBe("upper");
    expect(root.dataset.input).toBe("underline");
    expect(root.style.width).toBe("1440px");
  });

  it("gives two screens of one project identical tokens, and different projects different ones", () => {
    const vars = (spec: ScreenSpec, t: typeof tokens) => {
      const { container, unmount } = render(<ScreenRenderer spec={spec} tokens={t} />);
      const style = (container.querySelector(".pp-screen") as HTMLElement).style;
      const out = Object.fromEntries(Array.from({ length: style.length }, (_, i) => style.item(i)).filter((p) => p.startsWith("--pp-")).map((p) => [p, style.getPropertyValue(p)]));
      unmount();
      return out;
    };
    const a = vars(EXAMPLES[0].screens[0], EXAMPLES[0].tokens);
    const b = vars(EXAMPLES[0].screens[2], EXAMPLES[0].tokens);
    const other = vars(EXAMPLES[2].screens[0], EXAMPLES[2].tokens);
    expect(Object.keys(a).length).toBeGreaterThan(30);
    expect(a).toEqual(b);
    expect(a["--pp-primary"]).not.toBe(other["--pp-primary"]);
    expect(a["--pp-font-heading"]).not.toBe(other["--pp-font-heading"]);
  });

  it("uses neutral wireframe tokens and no imagery in wireframe mode", () => {
    const { container } = render(<ScreenRenderer spec={EXAMPLES[0].screens[1]} tokens={tokens} mode="wireframe" assets={{ [hashPrompt("anything")]: { status: "ready", url: "/x.png" } }} />);
    const root = container.querySelector(".pp-screen") as HTMLElement;
    expect(root.style.getPropertyValue("--pp-primary")).toBe(WIREFRAME_TOKENS.colors.primary);
    expect(container.querySelectorAll("img")).toHaveLength(0);
    expect(container.querySelectorAll(".pp-picture--wire").length).toBeGreaterThan(0);
  });

  it("honours the device-preview width override", () => {
    const { container } = render(<ScreenRenderer spec={EXAMPLES[2].screens[0]} tokens={EXAMPLES[2].tokens} width={390} minHeight={844} />);
    const root = container.querySelector(".pp-screen") as HTMLElement;
    expect(root.style.width).toBe("390px");
    expect(root.style.minHeight).toBe("844px");
  });

  it("shows a safe fallback for unsupported component types and logs them once", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const onUnsupported = vi.fn();
    const spec = screenOf([{ id: "ok", type: "text", title: "Fine" }, { id: "weird", type: "hologram", title: "Projected title" }]);
    const { container, getByText, rerender } = render(<ScreenRenderer spec={spec} tokens={tokens} onUnsupported={onUnsupported} />);
    expect(getByText("Fine")).toBeTruthy();
    const fallback = container.querySelector(".pp-unsupported")!;
    expect(fallback.textContent).toContain("hologram");
    expect(fallback.textContent).toContain("Projected title");
    rerender(<ScreenRenderer spec={{ ...spec }} tokens={tokens} onUnsupported={onUnsupported} />);
    expect(onUnsupported).toHaveBeenCalledTimes(1);
    expect(onUnsupported).toHaveBeenCalledWith("hologram", "weird");
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('unsupported component type "hologram"'));
    warn.mockRestore();
  });

  it("never executes or injects model-generated markup", () => {
    const payload = '<img src=x onerror="window.__pwned = 1"><script>window.__pwned = 1</script>';
    const spec = screenOf([
      { id: "a", type: "text", title: payload, text: payload },
      { id: "b", type: "card", title: payload, items: [{ title: payload, value: payload }], actions: [{ label: payload, target: "javascript:alert(1)" }] },
      { id: "c", type: "table", columns: [payload], rows: [[payload]] },
      { id: "d", type: payload, title: payload },
    ]);
    const { container } = render(<ScreenRenderer spec={spec} tokens={tokens} />);
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img[src='x']")).toBeNull();
    expect(container.querySelector("[onerror]")).toBeNull();
    expect(container.querySelector("a[href^='javascript']")).toBeNull();
    expect(container.textContent).toContain("<script>window.__pwned = 1</script>"); // shown as text
    expect((window as unknown as { __pwned?: number }).__pwned).toBeUndefined();
  });

  it("marks the selected component and reports clicks", () => {
    const onSelect = vi.fn();
    const { container } = render(<ScreenRenderer spec={EXAMPLES[0].screens[0]} tokens={tokens} selectedId="promo" onSelectComponent={onSelect} />);
    expect(container.querySelectorAll(".pp-node.is-selected")).toHaveLength(1);
    (container.querySelector('[data-node-id="search"]') as HTMLElement).click();
    expect(onSelect).toHaveBeenCalledWith("search");
  });
});

describe("image slots", () => {
  const spec = EXAMPLES[0].screens[0];
  const prompt = spec.components.find((c) => c.id === "nearby")!.items![0].imagePrompt!;

  it("shows a labelled placeholder while an image is pending, loading or failed", () => {
    const { container, rerender } = render(<ScreenRenderer spec={spec} tokens={tokens} />);
    expect(container.querySelectorAll("img")).toHaveLength(0);
    expect(container.querySelector(".pp-picture--placeholder")!.getAttribute("aria-label")).toContain("Image pending");
    rerender(<ScreenRenderer spec={spec} tokens={tokens} assets={{ [hashPrompt(prompt)]: { status: "loading" } }} />);
    expect(container.querySelector(".pp-picture--loading")).not.toBeNull();
    rerender(<ScreenRenderer spec={spec} tokens={tokens} assets={{ [hashPrompt(prompt)]: { status: "failed" } }} />);
    expect(container.querySelector(".pp-picture--placeholder")).not.toBeNull();
  });

  it("renders the stored asset once it is ready, only in the slot that asked for it", () => {
    const { container } = render(<ScreenRenderer spec={spec} tokens={tokens} assets={{ [hashPrompt(prompt)]: { status: "ready", url: "/api/assets/abc" } }} />);
    const images = container.querySelectorAll("img");
    expect(images).toHaveLength(1);
    expect(images[0].getAttribute("src")).toBe("/api/assets/abc");
    expect(images[0].getAttribute("alt")).toBe(prompt);
  });

  it("collects each distinct image a screen needs, with a slot-appropriate aspect ratio", () => {
    const slots = collectImages(EXAMPLES[0].screens[1]);
    expect(slots.map((s) => s.aspectRatio)).toEqual(["16:9", "1:1", "1:1", "1:1"]);
    expect(new Set(slots.map((s) => hashPrompt(s.prompt))).size).toBe(slots.length);
    expect(collectImages(null)).toEqual([]);
    // Every slot the renderer draws is discoverable, so "generate images" can never miss one.
    for (const example of EXAMPLES) {
      for (const screen of example.screens) {
        const { container, unmount } = render(<ScreenRenderer spec={screen} tokens={example.tokens} />);
        const drawn = new Set([...container.querySelectorAll(".pp-picture")].map((el) => el.getAttribute("title")).filter(Boolean));
        expect(new Set(collectImages(screen).map((s) => s.prompt)), `${example.id}/${screen.slug}`).toEqual(drawn);
        unmount();
      }
    }
  });
});

describe("design tokens → CSS", () => {
  it("derives a complete, deterministic variable set", () => {
    const vars = tokensToCssVars(tokens);
    expect(vars["--pp-primary"]).toBe("#C2410C");
    expect(vars["--pp-fs-md"]).toBe("15.00px");
    expect(parseFloat(vars["--pp-fs-lg"])).toBeCloseTo(15 * 1.22, 1);
    expect(vars["--pp-r-control"]).toBe("999px");
    expect(vars["--pp-s4"]).toBe("16px");
    expect(tokensToCssVars(tokens)).toEqual(vars);
    expect(Object.values(vars).every((v) => typeof v === "string" && v.length > 0)).toBe(true);
  });

  it("scales spacing with density", () => {
    const compact = tokensToCssVars({ ...tokens, spacing: { unit: 4, density: "compact" } });
    const spacious = tokensToCssVars({ ...tokens, spacing: { unit: 4, density: "spacious" } });
    expect(parseFloat(compact["--pp-s4"])).toBeLessThan(parseFloat(spacious["--pp-s4"]));
  });

  it("builds one font URL per family and omits weights for single-weight fonts", () => {
    const hrefs = googleFontsHrefs(["Sora", "DM Sans", "Sora", "Instrument Serif"]);
    expect(hrefs).toHaveLength(3);
    expect(hrefs[1]).toContain("family=DM+Sans:wght@400;500;600;700");
    expect(hrefs[2]).toBe("https://fonts.googleapis.com/css2?family=Instrument+Serif&display=swap");
  });
});
