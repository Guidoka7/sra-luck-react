import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

const requestedMs = Number(process.env.DEV_SYNC_INTERVAL_MS ?? 10000);
const intervalMs = Number.isFinite(requestedMs) ? Math.max(5000, requestedMs) : 10000;
const expectedBranch = (process.env.DEV_SYNC_BRANCH ?? "").trim();
const cwd = process.cwd();
const git = process.platform === "win32" ? "git.exe" : "git";
let stopping = false;
let syncing = false;
let lastWarning = "";

function run(command, args, options = {}) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, {
      cwd,
      stdio: options.silent ? ["ignore", "pipe", "pipe"] : "inherit",
      shell: false,
      windowsHide: false,
    });
    let stdout = "";
    let stderr = "";
    if (options.silent) {
      child.stdout.on("data", (chunk) => (stdout += chunk));
      child.stderr.on("data", (chunk) => (stderr += chunk));
    }
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolvePromise({ stdout, stderr });
      else reject(new Error(command + " " + args.join(" ") + " terminou com código " + code + ".\n" + stderr));
    });
  });
}

function warnOnce(message) {
  if (lastWarning === message) return;
  lastWarning = message;
  console.warn("[dev-sync] " + message);
}

async function syncOnce() {
  if (stopping || syncing) return;
  syncing = true;
  try {
    const { stdout: branchOutput } = await run(git, ["branch", "--show-current"], { silent: true });
    const branch = branchOutput.trim();
    if (!branch) {
      warnOnce("Git em detached HEAD; atualizações pausadas para preservar os arquivos.");
      return;
    }
    if (expectedBranch && branch !== expectedBranch) {
      warnOnce('Branch atual "' + branch + '" não corresponde à Preview "' + expectedBranch + '". Não houve atualização.');
      return;
    }
    const { stdout: status } = await run(git, ["status", "--porcelain"], { silent: true });
    if (status.trim()) {
      warnOnce("Alterações locais detectadas; sincronização pausada para não sobrescrever seu trabalho.");
      return;
    }
    // Buscar exclusivamente a branch aberta. Nunca mesclar "main" na branch de Preview.
    await run(git, ["fetch", "--quiet", "--no-tags", "origin", branch], { silent: true });
    const { stdout: localOutput } = await run(git, ["rev-parse", "HEAD"], { silent: true });
    const { stdout: remoteOutput } = await run(git, ["rev-parse", "FETCH_HEAD"], { silent: true });
    const local = localOutput.trim();
    const remote = remoteOutput.trim();
    if (local === remote) {
      lastWarning = "";
      return;
    }
    // Fast-forward não descarta commits nem alterações locais.
    await run(git, ["merge", "--ff-only", "FETCH_HEAD"], { silent: true });
    lastWarning = "";
    console.log("\n[dev-sync] Branch \"" + branch + "\" atualizada (" + remote.slice(0, 8) + "). O Vite vai atualizar o navegador.\n");
  } catch (error) {
    warnOnce("Sincronização adiada (sem modificar seu trabalho): " + (error instanceof Error ? error.message : String(error)));
  } finally {
    syncing = false;
  }
}

// Windows + Node: invocar Vite diretamente evita problemas com spawn npm.cmd.
const viteCli = resolve(cwd, "node_modules", "vite", "bin", "vite.js");
if (!existsSync(viteCli)) {
  console.error("[dev-sync] Dependências ausentes. Execute npm ci antes de iniciar o Preview.");
  process.exit(1);
}
const vite = spawn(process.execPath, [viteCli], {
  cwd,
  stdio: "inherit",
  shell: false,
  windowsHide: false,
});
vite.on("error", (error) => {
  console.error("[dev-sync] Não foi possível iniciar o Vite:", error);
  stopping = true;
  process.exit(1);
});
vite.on("exit", (code, signal) => {
  stopping = true;
  process.exit(code ?? (signal ? 1 : 0));
});
console.log("[dev-sync] Preview local iniciando. Branch autorizada: " + (expectedBranch || "branch local atual") + ". Verificação a cada " + intervalMs / 1000 + "s.");
const timer = setInterval(syncOnce, intervalMs);
await syncOnce();

function stop(signal) {
  if (stopping) return;
  stopping = true;
  clearInterval(timer);
  if (!vite.killed) vite.kill(signal);
}
process.on("SIGINT", () => stop("SIGINT"));
process.on("SIGTERM", () => stop("SIGTERM"));
