import { describe, expect, it } from "vitest";
import { doValorCalendario, formatarDataDigitada, paraValorCalendario } from "./CampoDataNascimento";

describe("data de nascimento: digitar ou escolher no calendário", () => {
  it("mantém a máscara DD/MM/AAAA ao digitar", () => {
    expect(formatarDataDigitada("1")).toBe("1");
    expect(formatarDataDigitada("1203")).toBe("12/03");
    expect(formatarDataDigitada("12031990")).toBe("12/03/1990");
    expect(formatarDataDigitada("12/03/19901")).toBe("12/03/1990");
  });

  it("converte entre o campo e o calendário nativo", () => {
    expect(paraValorCalendario("12/03/1990")).toBe("1990-03-12");
    expect(paraValorCalendario("12/03")).toBe("");
    expect(doValorCalendario("1990-03-12")).toBe("12/03/1990");
    expect(doValorCalendario("")).toBe("");
  });
});


describe("login claro não herda inputs escuros do tema global", () => {
  it("marca somente os campos visíveis CPF e nascimento com o tema claro", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const root = process.cwd();
    const login = fs.readFileSync(path.join(root, "src/pages/LoginPage.tsx"), "utf8");
    const nascimento = fs.readFileSync(path.join(root, "src/components/cliente/CampoDataNascimento.tsx"), "utf8");
    expect(login).toContain('className="sl-login-light-input');
    expect(nascimento).toContain('className="sl-login-light-input');
    expect(nascimento).toContain('aria-label="Escolher a data no calendário"');
  });

  it("mantém os inputs brancos quando html.dark está presente", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const root = process.cwd();
    const css = fs.readFileSync(path.join(root, "src/app/globals.css"), "utf8");
    const imports = fs.readFileSync(path.join(root, "src/main.tsx"), "utf8");
    expect(css).toContain("@tailwind base;");
    expect(css).toContain("@layer base");
    expect(css).toContain("html.dark .client-app .sl-login-light-input");
    expect(css).toContain('html[data-tema-cliente="escuro"] .client-app .sl-login-light-input');
    expect(css).toContain("background: #ffffff !important;");
    expect(css).toContain("color: #2e2422 !important;");
    expect(css).toContain("color-scheme: light !important;");
    expect(css).toContain(".sl-login-light-input:-webkit-autofill");
    expect(imports).toContain('import "./app/globals.css";');
  });
});
