const test=require('node:test');
const assert=require('node:assert/strict');
const braces=require('../vendor/braces-hardened');
test('normal brace patterns remain compatible',()=>{
  assert.deepEqual(braces.expand('a/{b,c}/{1..3}'),['a/b/1','a/b/2','a/b/3','a/c/1','a/c/2','a/c/3']);
  assert.equal(braces.compile('a/{b,c}/d'),'a/(b|c)/d');
});
test('deep nested strings fail with a controlled error before stack exhaustion',()=>{
  for(const opening of ['{','(']) {
    const closing=opening==='{'?'}':')';
    const pattern=opening.repeat(12000)+'a,b'+closing.repeat(12000);
    for(const method of ['parse','compile','expand','stringify']) assert.throws(()=>braces[method](pattern),{name:'SyntaxError'});
  }
});
test('caller-supplied deep and cyclic ASTs are rejected iteratively',()=>{
  let tree={type:'text',value:'a'};
  for(let i=0;i<1000;i++)tree={type:'brace',nodes:[tree]};
  const cycle={type:'brace',nodes:[]};cycle.nodes.push(cycle);
  for(const ast of [tree,cycle])for(const method of ['compile','expand','stringify'])assert.throws(()=>braces[method](ast),{name:'SyntaxError'});
});
test('installed dependency resolves to the reviewed local fork',()=>{
  const {createRequire}=require('node:module');
  const fromTailwind=createRequire(require.resolve('tailwindcss'));
  assert.equal(fromTailwind('braces/package.json').name,'@sra-luck/braces-hardened');
});
