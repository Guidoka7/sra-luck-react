import { afterEach, describe, expect, it, vi } from "vitest";
import { isCapacitorNativeApp } from "./pwaInstall";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("isCapacitorNativeApp", () => {
  it("não trata o navegador normal como app nativo", () => {
    vi.stubGlobal("window", { navigator: {} });
    expect(isCapacitorNativeApp()).toBe(false);
  });

  it("reconhece a bridge oficial Capacitor", () => {
    vi.stubGlobal("window", {
      Capacitor: { isNativePlatform: () => true },
    });
    expect(isCapacitorNativeApp()).toBe(true);
  });

  it("não trata Capacitor em plataforma web como nativo", () => {
    vi.stubGlobal("window", {
      Capacitor: { isNativePlatform: () => false },
    });
    expect(isCapacitorNativeApp()).toBe(false);
  });

  it("reconhece marcador injetado somente pelo Android de QA", () => {
    vi.stubGlobal("window", { __sraLuckNativeApp: true });
    expect(isCapacitorNativeApp()).toBe(true);
  });

  it("não interpreta marcador falso como prova nativa", () => {
    vi.stubGlobal("window", { __sraLuckNativeApp: false });
    expect(isCapacitorNativeApp()).toBe(false);
  });
});
