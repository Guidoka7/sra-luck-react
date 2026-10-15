import { afterEach, describe, expect, it, vi } from "vitest";
import { aplicarTemaPainel } from "./temaPainel";

afterEach(() => vi.unstubAllGlobals());

describe("isolamento do tema da cliente", () => {
  it.each(["/login", "/agenda", "/app", "/cliente", "/agenda-legado"])("remove o tema herdado do painel em %s", (path) => {
    const toggle = vi.fn();
    const removeProperty = vi.fn();
    vi.stubGlobal("document", { documentElement: { classList: { toggle }, style: { removeProperty } } });
    aplicarTemaPainel("dark", path);
    expect(toggle).toHaveBeenCalledWith("dark", false);
    expect(removeProperty).toHaveBeenCalledWith("color-scheme");
  });

  it("restaura a preferência do painel ao voltar da cliente", () => {
    const toggle = vi.fn();
    const style = { removeProperty: vi.fn(), colorScheme: "" };
    vi.stubGlobal("document", { documentElement: { classList: { toggle }, style } });
    aplicarTemaPainel("dark", "/agenda");
    aplicarTemaPainel("dark", "/admin/visao-geral");
    expect(toggle).toHaveBeenLastCalledWith("dark", true);
    expect(style.colorScheme).toBe("dark");
    aplicarTemaPainel("light", "/admin/visao-geral");
    expect(toggle).toHaveBeenLastCalledWith("dark", false);
    expect(style.colorScheme).toBe("light");
  });
});
