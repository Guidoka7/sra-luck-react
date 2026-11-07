/** Client login capabilities: observable contract, NOT a credential/configuration API.
 * Never claim PIN, biometric or region enrollments work until server + app QA.
 * No client/customer personal data, secrets, tokens or operational admin state.
 */
export const CLIENT_LOGIN_CONTRACT_VERSION = 1;
export type CapabilityStatus = "available" | "not_implemented";
export function clientLoginCapabilities() {
 return {
  contractVersion:CLIENT_LOGIN_CONTRACT_VERSION,
  authentication:{
   cpf:{status:"available" as CapabilityStatus,required:true,canDisable:false,reason:"Login existente usa CPF validado com data de nascimento e sessão protegida."},
   dataNascimento:{status:"available" as CapabilityStatus,required:true,canDisable:false,reason:"A segunda informação continua obrigatória; CPF isolado não autentica com segurança."},
   pin:{status:"not_implemented" as CapabilityStatus,required:false,canEnable:false,reason:"Requer inscrição, hash/limitação por tentativa, recuperação e autenticação no Worker."},
   passkeyBiometrics:{status:"not_implemented" as CapabilityStatus,required:false,canEnable:false,reason:"Requer WebAuthn/passkey com prova de posse, origem autorizada e autenticação servidor."},
  },
  registration:{
   firstAccessEnrollment:{status:"not_implemented" as CapabilityStatus,reason:"O cadastro inicial de cliente hoje ocorre no sistema e não é autoinscrição."},
   ufCidade:{status:"not_implemented" as CapabilityStatus,canEnable:false,reason:"Requer persistência validada de UF/município e tela de primeiro acesso no app."},
  },
  compatibility:{app:'Sra. Luck Cliente',environment:'server-code',backendEnforcesCapabilities:true,
   safeDefault:'cpf_plus_birth_only'},
  actions:{changeLoginOptions:false,readDiagnostics:true},
 } as const;
}
export function clientLoginCapabilitiesApi(request:Request):Response|null{
 const url=new URL(request.url);
 if(url.pathname!=="/api/cliente/login-capabilities")return null;
 if(request.method!=="GET")return new Response(JSON.stringify({erro:"Método não permitido."}),{
  status:405,headers:{"Content-Type":"application/json","Cache-Control":"no-store","Allow":"GET"}});
 return new Response(JSON.stringify(clientLoginCapabilities()),{
  status:200,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
}
