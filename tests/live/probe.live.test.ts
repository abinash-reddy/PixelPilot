import { describe, expect, it } from "vitest";
import "../helpers/supabase"; // loads .env.local
import { getGeminiConfig } from "@/lib/env";
import { GeminiService } from "@/lib/gemini/service";
import { GroqTransport } from "@/lib/gemini/groq-transport";
import { GoogleGenAITransport } from "@/lib/gemini/transport";

const config = getGeminiConfig();
const textKey = config.textProvider === "groq" ? config.groqApiKey : config.apiKey;
const live = describe.skipIf(!textKey);

live(`live probe (${config.textProvider} · ${config.textModel})`, () => {
  const gemini = new GeminiService(config.textProvider === "groq" ? new GroqTransport(config.groqApiKey) : new GoogleGenAITransport(config.apiKey), config);

  it("analyses a prompt, plans UX, builds tokens and one screen at both fidelities", async () => {
    const t0 = Date.now();
    const requirements = await gemini.analyzeRequirements("Design a habit tracker mobile app with a today view, habit detail with streak chart, and a settings screen.");
    console.log("analyze", Date.now() - t0, "ms →", requirements.projectName, requirements.platform, requirements.appType);
    const uxPlan = await gemini.planUx(requirements);
    console.log("ux-plan →", uxPlan.sitemap.map((s) => s.slug).join(", "), "| nav:", uxPlan.navigation.pattern);
    const tokens = await gemini.generateDesignSystem(requirements, uxPlan);
    console.log("tokens →", tokens.name, tokens.colors.primary, tokens.typography.headingFont, "/", tokens.typography.bodyFont);
    const wireframe = await gemini.generateWireframe({ requirements, uxPlan, node: uxPlan.sitemap[0] });
    console.log("wireframe →", wireframe.components.map((c) => c.type).join(", "));
    const hifi = await gemini.generateHiFi({ requirements, uxPlan, tokens, wireframe });
    console.log("hifi →", hifi.components.map((c) => c.type).join(", "), "| total", Date.now() - t0, "ms");
    expect(uxPlan.sitemap.length).toBeGreaterThanOrEqual(3);
    expect(hifi.components.length).toBeGreaterThan(2);
  }, 600_000);
});
