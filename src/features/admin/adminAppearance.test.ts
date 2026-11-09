import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_ADMIN_PALETTE, variaveisShellAdmin } from "./adminAppearance";

const css = (arquivo: string) => readFileSync(resolve(__dirname, "../..", arquivo), "utf8");

describe("SL-15: paleta do painel ligada ao shell real", () => {
  it("paleta padrão não define nenhuma variável: o shell usa os valores aprovados", () => {
    expect(Object.values(variaveisShellAdmin(DEFAULT_ADMIN_PALETTE)).every((v) => v === null)).toBe(true);
  });

  it("cor principal personalizada gera tons derivados e mantém texto claro em fundo escuro", () => {
    const v = variaveisShellAdmin({ ...DEFAULT_ADMIN_PALETTE, primary: "#1e3a8a" });
    expect(v["--sl-zip-primary"]).toBe("#1E3A8A");
    expect(v["--sl-zip-primary-light"]).toMatch(/^#[0-9A-F]{6}$/);
    expect(v["--sl-zip-primary-dark"]).toMatch(/^#[0-9A-F]{6}$/);
    expect(v["--sl-zip-on-accent"]).toBeNull();
    expect(v["--sl-zip-accent"]).toBeNull();
  });

  it("cor principal clara troca o texto dos botões para escuro (contraste)", () => {
    expect(variaveisShellAdmin({ ...DEFAULT_ADMIN_PALETTE, primary: "#F5D76E" })["--sl-zip-on-accent"]).toBe("#2B1B1D");
  });

  it("secundária e destaque personalizados viram variáveis próprias", () => {
    const v = variaveisShellAdmin({ ...DEFAULT_ADMIN_PALETTE, accent: "#336699", highlight: "#AA5500" });
    expect(v["--sl-zip-accent"]).toBe("#336699");
    expect(v["--sl-zip-highlight"]).toBe("#AA5500");
    expect(v["--sl-zip-primary"]).toBeNull();
  });

  it("o shell lê as variáveis com os valores originais como fallback, só no tema claro", () => {
    const zip = css("styles/admin-zip.css");
    const claro = zip.slice(zip.indexOf(".zip-admin {"), zip.indexOf(".dark .zip-admin {"));
    expect(claro).toContain("--bg: var(--sl-zip-primary, #7A2632);");
    expect(claro).toContain("--rose: var(--sl-zip-accent, #AD686B);");
    expect(claro).toContain("--gold: var(--sl-zip-highlight, #C9A15A);");
    expect(claro).toContain("--on-accent: var(--sl-zip-on-accent, #FFFDFC);");
    const escuro = zip.slice(zip.indexOf(".dark .zip-admin {"), zip.indexOf("}", zip.indexOf(".dark .zip-admin {")));
    expect(escuro).not.toContain("--sl-zip-");
    expect(zip).toContain('html:not(.dark)[data-sra-admin="true"] .v46 {');
  });
});
