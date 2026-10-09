const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const Module=require('node:module');
const ts=require('typescript');
function loadTs(file) {
  const filename=path.resolve(__dirname,'../src/lib',file);
  const source=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const loaded=new Module(filename,module);loaded.paths=module.paths;loaded._compile(source,filename);return loaded.exports;
}
process.env.CLIENTE_SESSION_SECRET=crypto.randomBytes(32).toString('hex');
const session=loadTs('session.ts');
const signed=payload=>{const encoded=Buffer.from(JSON.stringify(payload)).toString('base64url');return encoded+'.'+crypto.createHmac('sha256',process.env.CLIENTE_SESSION_SECRET).update(encoded).digest('base64url');};
test('client session accepts a valid signature and rejects altered segments',async()=>{
  const token=await session.criarTokenSessao('test-client');
  assert.equal((await session.verificarTokenSessao(token)).clienteId,'test-client');
  assert.equal(await session.verificarTokenSessao(token+'.extra'),null);
  assert.equal(await session.verificarTokenSessao(token.slice(0,-1)+'!'),null);
  assert.equal(await session.verificarTokenSessao('x'.repeat(9000)),null);
});
test('client session rejects future, missing, invalid and expired timestamps',async()=>{
  const now=Date.now();
  for(const claims of [{iat:undefined},{iat:now+600000},{iat:'today'},{iat:0},{iat:now-31*86400000},{clienteId:123}])assert.equal(await session.verificarTokenSessao(signed({clienteId:'test-client',iat:now,...claims})),null);
});
if(fs.existsSync(path.resolve(__dirname,'../src/lib/request-security.ts'))) {
  const security=loadTs('request-security.ts');
  test('push allowlist rejects internal destinations, credentials and lookalike hosts',()=>{
    for(const url of ['https://127.0.0.1/test','http://fcm.googleapis.com/test','https://fcm.googleapis.com.evil.example/test','https://user:pass@fcm.googleapis.com/test','https://fcm.googleapis.com:444/test'])assert.equal(security.allowedPushEndpoint(url),false);
    for(const url of ['https://fcm.googleapis.com/test','https://web.push.apple.com/test','https://updates.push.services.mozilla.com/test'])assert.equal(security.allowedPushEndpoint(url),true);
  });
  test('streamed body limits ignore forged content length',async()=>{
    const req=new Request('https://example.invalid',{method:'POST',headers:{'Content-Length':'1'},body:JSON.stringify({data:'x'.repeat(20000)})});
    await assert.rejects(security.readLimitedJson(req),/BODY_LIMIT/);
    assert.deepEqual(await security.readLimitedJson(new Request('https://example.invalid',{method:'POST',body:'{"ok":true}'})),{ok:true});
  });
  test('login quotas use stable domain-separated identifiers without raw CPF',async()=>{
    const secret=crypto.randomBytes(32).toString('hex');
    const first=await security.loginRateKey(secret,'cpf','12345678900');
    assert.match(first,/^[a-f0-9]{64}$/);
    assert.equal(first,await security.loginRateKey(secret,'cpf','12345678900'));
    assert.notEqual(first,await security.loginRateKey(secret,'ip','12345678900'));
  });
}
