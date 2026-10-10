import {describe,it,expect} from "vitest";
import {clientLoginCapabilities,clientLoginCapabilitiesApi} from "./client-login-capabilities";
describe("cliente login capability handshake",()=>{
 it("não habilita CPF isolado, PIN, passkey ou localização prematuramente",()=>{
  const c=clientLoginCapabilities();
  expect(c.contractVersion).toBe(1);
  expect(c.authentication.cpf.status).toBe("available");
  expect(c.authentication.dataNascimento.required).toBe(true);
  expect(c.authentication.cpf.canDisable).toBe(false);
  expect(c.authentication.pin.status).toBe("not_implemented");
  expect(c.authentication.passkeyBiometrics.status).toBe("not_implemented");
  expect(c.registration.ufCidade.status).toBe("not_implemented");
  expect(c.actions.changeLoginOptions).toBe(false);
 });
 it("somente GET /api/cliente/login-capabilities expõe informação não sensível",async()=>{
  const get=clientLoginCapabilitiesApi(new Request("https://example.test/api/cliente/login-capabilities"));
  expect(get?.status).toBe(200);
  expect(get?.headers.get("Cache-Control")).toBe("no-store");
  const body=await get?.json() as ReturnType<typeof clientLoginCapabilities>;
  expect(body.authentication.pin.canEnable).toBe(false);
  expect(JSON.stringify(body)).not.toMatch(/service_role|private_key|password|cpfNumero|customerId/i);
  const post=clientLoginCapabilitiesApi(new Request("https://example.test/api/cliente/login-capabilities",{method:"POST"}));
  expect(post?.status).toBe(405);
  const unrelated=clientLoginCapabilitiesApi(new Request("https://example.test/api/cliente/session"));
  expect(unrelated).toBeNull();
 });
});
