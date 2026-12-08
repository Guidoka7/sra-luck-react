import { describe, expect, it } from "vitest";
import { ambientePostHog, configPostHog, propriedadesPostHog, requisicaoPostHog, telaPostHog } from "./posthog";

describe("PostHog com coleta restrita", () => {
  it("classifica os domínios publicados da Juntoapp como produção e previews como homologação", () => {
    for (const host of ["sra-luck-react-ruby.vercel.app", "sra-luck-react-juntoapp.vercel.app", "sra-luck-react-git-main-juntoapp.vercel.app"]) expect(ambientePostHog(host)).toBe("producao");
    expect(ambientePostHog("sra-luck-react-preview-juntoapp.vercel.app")).toBe("homologacao");
    expect(ambientePostHog("localhost")).toBe("homologacao");
  });
  it("remove dados pessoais e propriedades automáticas antes do envio", () => {
    const props = propriedadesPostHog("sra_luck_tela_aberta", {
      tela: "admin_clientes", cpf: "12345678901", email: "cliente@example.com",
      nome: "Cliente", valor: 18000, $current_url: "https://app/cliente/123?token=abc",
      $referrer: "https://crm/cliente", $initial_referrer: "https://crm/cliente",
      distinct_id: "cliente@example.com", $set: { nome: "Cliente" },
      $device_id: "CPF-123", $session_id: "id-com-dados-pessoais",
    });
    expect(props).toEqual({
      sistema: "sra_luck", tela: "admin_clientes", $geoip_disable: true,
      $ip: "0.0.0.0", $process_person_profile: false,
    });
  });
  it("aceita apenas eventos e valores previamente definidos", () => {
    expect(propriedadesPostHog("$snapshot", {})).toBeNull();
    expect(propriedadesPostHog("$autocapture", {})).toBeNull();
    const props = propriedadesPostHog("sra_luck_falha_tecnica", {
      codigo: "CPF 12345678901", nivel: "error", status_http: 500,
      mensagem: "nome da cliente", stack: "url privada", tela: "cliente Maria",
    });
    expect(props).toMatchObject({ nivel: "error", status_http: 500 });
    expect(props).not.toHaveProperty("codigo");
    expect(props).not.toHaveProperty("mensagem");
    expect(props).not.toHaveProperty("stack");
    expect(props).not.toHaveProperty("tela");
  });
  it("normaliza telas sem enviar identificadores, query strings ou fragmentos", () => {
    expect(telaPostHog("/admin/clientes/123?cpf=123#documento")).toBe("admin_clientes");
    expect(telaPostHog("/admin/login")).toBe("admin_login");
    expect(telaPostHog("app:boletos")).toBe("cliente_boletos");
    expect(telaPostHog("app:Maria")).toBeNull();
    expect(telaPostHog("Momento especial: Maria")).toBeNull();
    expect(telaPostHog("/desconhecido/123")).toBeNull();
  });
  it("impede coleta automática, replay, perfis e scripts extras", () => {
    expect(configPostHog).toMatchObject({
      autocapture: false, capture_pageview: false, capture_pageleave: false,
      capture_exceptions: false, disable_session_recording: true,
      disable_external_dependency_loading: true, person_profiles: "never",
      persistence: "memory", ip: false, respect_dnt: true,
    });
  });
  it("mantém o token público exigido pela ingestão sem reintroduzir dados privados", () => {
    const evento = configPostHog.before_send!({
      event: "sra_luck_tela_aberta",
      properties: {
        token: "phx_nao_preservar",
        distinct_id: "12345678-1234-1234-1234-123456789abc",
        tela: "login", ambiente: "homologacao",
        cpf: "12345678901", $current_url: "https://app?cpf=123",
      },
    } as never) as { properties: Record<string, unknown> };
    expect(evento.properties.token).toMatch(/^phc_/);
    expect(evento.properties).not.toHaveProperty("cpf");
    expect(evento.properties).not.toHaveProperty("$current_url");
    expect(evento.properties.distinct_id).toBe("12345678-1234-1234-1234-123456789abc");
  });
  it("não deixa falha de ingestão gerar ciclo de erros no monitoramento", () => {
    expect(requisicaoPostHog("https://us.i.posthog.com/i/v0/e/")).toBe(true);
    expect(requisicaoPostHog("/api/cliente/agenda")).toBe(false);
    expect(requisicaoPostHog("https://us.i.posthog.com.evil.test/i")).toBe(false);
  });
});
