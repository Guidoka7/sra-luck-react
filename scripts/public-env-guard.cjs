const allowed = new Set([
  'VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY', 'VITE_GOOGLE_REVIEW_URL',
  'NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'NEXT_PUBLIC_GOOGLE_REVIEW_URL',
]);
for (const suffix of ["ENV","TARGET_ENV","URL","BRANCH_URL","PROJECT_PRODUCTION_URL","HASH_SALT","GIT_PROVIDER","GIT_REPO_SLUG","GIT_REPO_OWNER","GIT_REPO_ID","GIT_COMMIT_REF","GIT_COMMIT_SHA","GIT_COMMIT_MESSAGE","GIT_COMMIT_AUTHOR_LOGIN","GIT_COMMIT_AUTHOR_NAME","GIT_PULL_REQUEST_ID"]) { allowed.add('VITE_VERCEL_'+suffix); allowed.add('NEXT_PUBLIC_VERCEL_'+suffix); }
function assertPublicEnv(env) {
  for (const [name, value] of Object.entries(env)) {
    if (!name.startsWith('VITE_') && !name.startsWith('NEXT_PUBLIC_')) continue;
    if (!allowed.has(name)) throw new Error('Unreviewed browser environment variable: '+name);
    if (!value) continue;
    if (String(value).startsWith('sb_secret_')) throw new Error('Private Supabase key cannot be exposed: '+name);
    if (name.endsWith('SUPABASE_ANON_KEY') && String(value).startsWith('eyJ')) {
      let payload;
      try { payload = JSON.parse(Buffer.from(String(value).split('.')[1], 'base64url').toString()); } catch { throw new Error('Invalid public Supabase key: '+name); }
      if (payload.role !== 'anon') throw new Error('Privileged Supabase key cannot be exposed: '+name);
    }
  }
}
module.exports = { assertPublicEnv };
