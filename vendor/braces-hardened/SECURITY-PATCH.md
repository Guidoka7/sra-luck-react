# Bounded braces fork

Based on braces 3.0.3 (MIT, original license retained), for GHSA-vfj7-8cjw-p6xm / CVE-2026-93687. Upstream has no patched release as of 2026-10-05: https://github.com/advisories/GHSA-vfj7-8cjw-p6xm

The parser rejects nesting deeper than 64 before it reaches recursive cleanup. Public compile, expand and stringify entrypoints also validate supplied ASTs iteratively, reject cycles and enforce depth/node budgets. Normal brace expansion is unchanged. Regression tests cover deep strings, caller-supplied trees, cycles and regular patterns. The package is explicitly a private local fork, not an invented upstream release. Review and retire this override when an official fix becomes available.
