const test=require('node:test');
const assert=require('node:assert/strict');
const {assertPublicEnv}=require('./public-env-guard.cjs');
test('only reviewed public variables reach the browser',()=>{
  assert.doesNotThrow(()=>assertPublicEnv({VITE_SUPABASE_URL:'https://example.invalid',SUPABASE_SERVICE_ROLE_KEY:'server-only'}));
  assert.throws(()=>assertPublicEnv({VITE_SERVICE_ROLE_KEY:'private'}));
  assert.throws(()=>assertPublicEnv({NEXT_PUBLIC_SESSION_SECRET:'private'}));
  assert.throws(()=>assertPublicEnv({VITE_SUPABASE_ANON_KEY:'sb_secret_example'}));
});
test('legacy JWTs must have the public anon role',()=>{
  const make=role=>'eyJheader.'+Buffer.from(JSON.stringify({role})).toString('base64url')+'.signature';
  assert.doesNotThrow(()=>assertPublicEnv({VITE_SUPABASE_ANON_KEY:make('anon')}));
  assert.throws(()=>assertPublicEnv({VITE_SUPABASE_ANON_KEY:make('service_role')}));
  assert.throws(()=>assertPublicEnv({NEXT_PUBLIC_SUPABASE_ANON_KEY:make('authenticated')}));
});

test('Vercel public metadata is reviewed, authentication tokens stay private',()=>{
 assert.doesNotThrow(()=>assertPublicEnv({VITE_VERCEL_ENV:'preview',NEXT_PUBLIC_VERCEL_URL:'example.vercel.app'}));
 assert.throws(()=>assertPublicEnv({VITE_VERCEL_OIDC_TOKEN:'secret'}));
 assert.throws(()=>assertPublicEnv({NEXT_PUBLIC_VERCEL_AUTOMATION_BYPASS_SECRET:'secret'}));
});
