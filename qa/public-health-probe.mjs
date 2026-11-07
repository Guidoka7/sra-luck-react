#!/usr/bin/env node
/**
 * Non-invasive public health probe for the Sra. Luck production aliases.
 * Only GET requests; no tokens, no writes, no redirects, no response-body logs.
 * Uses fixed allow-listed URLs to prevent accidentally probing other environments.
 */
const targets = [
  { name: "React — app", url: "https://sra-luck-react-tan.vercel.app/", type: "html" },
  { name: "React — API", url: "https://sra-luck-react-tan.vercel.app/api/health", type: "json" },
  { name: "Dev Console — app", url: "https://sra-luck-dev-console-eight.vercel.app/", type: "html" },
  { name: "Dev Console — API", url: "https://sra-luck-dev-console-eight.vercel.app/api/dev-health", type: "json" },
];
const timeoutMs = 15000;
async function probe({name,url,type}) {
  try {
    const response = await fetch(url, {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
      headers: { "Accept": type === "json" ? "application/json" : "text/html" },
    });
    const contentType = response.headers.get("content-type") || "";
    let ok = response.status === 200 && contentType.includes(type === "json" ? "json" : "html");
    if (ok && type === "json") {
      try {
        const body = await response.json();
        if (!body || typeof body !== "object" || body.ok === false || body.healthy === false) ok = false;
      } catch { ok = false; }
    }
    const label = response.status === 401 || response.status === 403 ? "ACCESS_RESTRICTED" :
      response.status >= 300 && response.status < 400 ? "REDIRECT" : ok ? "OK" : "UNEXPECTED_RESPONSE";
    // No raw body/headers/URLs with query strings, no secrets or customer data.
    console.log(`${name}: ${label} HTTP ${response.status} ${contentType.split(";")[0]}`);
    return ok;
  } catch(error) {
    const nameOrType = error?.name === "TimeoutError" ? "TIMEOUT" : "NETWORK_ERROR";
    console.log(`${name}: ${nameOrType}`);
    return false;
  }
}
const results = await Promise.all(targets.map(probe));
const count = results.filter(Boolean).length;
console.log(`Public checks passed: ${count}/${results.length}. This does not validate login or business features.`);
if (count !== results.length) process.exitCode = 1;
