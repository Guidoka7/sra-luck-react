'use strict';
module.exports = function validateAst(root) {
  const pending = [{node:root,depth:0}];
  const seen = new Set();
  while (pending.length) {
    const {node,depth} = pending.pop();
    if (!node || typeof node !== 'object') continue;
    if (depth > 64 || seen.has(node) || seen.size >= 100000) throw new SyntaxError('Brace AST exceeds security limits');
    seen.add(node);
    if (Array.isArray(node.nodes)) for (const child of node.nodes) pending.push({node:child,depth:depth+1});
  }
};
