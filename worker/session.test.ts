import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ADMIN_MAX_AGE_SECONDS,
  criarTokenAdmin,
  criarTokenSessao,
  setAdminSessionCookie,
  setSessionCookie,
  verificarTokenAdmin,
  verificarTokenSessao,
} from "./session";

const SEGREDO = "segredo-de-teste-com-entropia-suficiente";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("sessões assinadas do Worker", () => {
  it("aceita token válido e rejeita token adulterado ou com segmento extra", async () => {
    const token = await criarTokenSessao("cliente-123", SEGREDO);
    expect((await verificarTokenSessao(token, SEGREDO))?.clienteId).toBe("cliente-123");
    expect(await verificarTokenSessao(token + "x", SEGREDO)).toBeNull();
    expect(await verificarTokenSessao(token + ".extra", SEGREDO)).toBeNull();
  });

  it("rejeita token expirado", async () => {
    const inicio = 1_800_000_000_000;
    vi.spyOn(Date, "now").mockReturnValue(inicio);
    const token = await criarTokenAdmin("admin-123", SEGREDO);
    vi.spyOn(Date, "now").mockReturnValue(inicio + (ADMIN_MAX_AGE_SECONDS + 1) * 1000);
    expect(await verificarTokenAdmin(token, SEGREDO)).toBeNull();
  });

  it("rejeita iat excessivamente no futuro", async () => {
    const agora = 1_800_000_000_000;
    vi.spyOn(Date, "now").mockReturnValue(agora + 10 * 60 * 1000);
    const token = await criarTokenSessao("cliente-123", SEGREDO);
    vi.spyOn(Date, "now").mockReturnValue(agora);
    expect(await verificarTokenSessao(token, SEGREDO)).toBeNull();
  });

  it("mantém cookies HttpOnly, Secure em HTTPS e escopo administrativo restrito", () => {
    expect(setSessionCookie("abc", true)).toContain("HttpOnly");
    expect(setSessionCookie("abc", true)).toContain("Secure");
    expect(setSessionCookie("abc", true)).toContain("SameSite=Lax");
    expect(setAdminSessionCookie("abc", true)).toContain("Path=/api/admin");
    expect(setAdminSessionCookie("abc", true)).toContain("HttpOnly");
  });
});

import { chaveSessao, criarTokenStaff, verificarTokenStaff } from "./session";

describe("limites e separação das sessões", () => {
  it("rejeita adulteração e segmentos extras também para admin e equipe", async () => {
    const admin = await criarTokenAdmin("admin-test", SEGREDO);
    const staff = await criarTokenStaff("staff-test", "auth-test", "sdr", SEGREDO);
    expect(await verificarTokenAdmin(`${admin}.extra`, SEGREDO)).toBeNull();
    expect(await verificarTokenStaff(`${staff}.extra`, SEGREDO)).toBeNull();
    expect(await verificarTokenStaff(`${staff}x`, SEGREDO)).toBeNull();
    expect(await verificarTokenAdmin(staff, SEGREDO)).toBeNull();
    expect(await verificarTokenSessao(admin, SEGREDO)).toBeNull();
  });
  it("rejeita token grande antes de processá-lo", async () => {
    expect(await verificarTokenSessao("a".repeat(8193), SEGREDO)).toBeNull();
  });
  it("rejeita payload assinado sem iat", async () => {
    expect(await verificarTokenSessao(await assinarCom(await chaveSessao(SEGREDO, "cliente"), { clienteId: "client-test" }), SEGREDO)).toBeNull();
  });
});

async function assinarCom(chave: Uint8Array<ArrayBuffer>, payload: Record<string, unknown>) {
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const key = await crypto.subtle.importKey("raw", chave, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return `${encoded}.${Buffer.from(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(encoded))).toString("base64url")}`;
}

describe("chave própria por público", () => {
  const todosOsCampos = { clienteId: "c-1", adminId: "a-1", staffId: "s-1", authUserId: "u-1", role: "sdr", iat: Date.now() };

  it("um token só vale no público cuja chave o assinou, mesmo com os campos dos outros", async () => {
    const doCliente = await assinarCom(await chaveSessao(SEGREDO, "cliente"), todosOsCampos);
    expect((await verificarTokenSessao(doCliente, SEGREDO))?.clienteId).toBe("c-1");
    expect(await verificarTokenAdmin(doCliente, SEGREDO)).toBeNull();
    expect(await verificarTokenStaff(doCliente, SEGREDO)).toBeNull();

    const doAdmin = await assinarCom(await chaveSessao(SEGREDO, "admin"), todosOsCampos);
    expect((await verificarTokenAdmin(doAdmin, SEGREDO))?.adminId).toBe("a-1");
    expect(await verificarTokenSessao(doAdmin, SEGREDO)).toBeNull();
    expect(await verificarTokenStaff(doAdmin, SEGREDO)).toBeNull();
  });

  it("recusa o que foi assinado com o segredo bruto, como o state do OAuth e as sessões antigas", async () => {
    const bruto = new TextEncoder().encode(SEGREDO);
    expect(await verificarTokenAdmin(await assinarCom(bruto, { adminId: "a-1", iat: Date.now(), exp: Date.now() + 60_000 }), SEGREDO)).toBeNull();
    expect(await verificarTokenSessao(await assinarCom(bruto, { clienteId: "c-1", iat: Date.now() }), SEGREDO)).toBeNull();
  });

  it("deriva chaves diferentes para cada público e para segredos diferentes", async () => {
    const hex = async (s: string, p: "cliente" | "admin" | "equipe") => Buffer.from(await chaveSessao(s, p)).toString("hex");
    const chaves = await Promise.all([hex(SEGREDO, "cliente"), hex(SEGREDO, "admin"), hex(SEGREDO, "equipe"), hex(`${SEGREDO}-outro`, "admin")]);
    expect(new Set(chaves).size).toBe(4);
    expect(chaves).not.toContain(Buffer.from(SEGREDO).toString("hex"));
  });
});
