// Confere o histórico de migrations aplicado num banco Supabase contra os arquivos SQL do repositório.
//
// 1. No SQL Editor do projeto (ou via psql), rode a consulta de supabase/historico-aplicado/README.md
//    e salve o resultado como JSON: [{ "version", "name", "md5", "norm_md5" }, ...].
// 2. node scripts/conferir-migrations.mjs caminho/do/historico.json
//
// Para cada migration aplicada o relatório diz se existe no repositório um arquivo com o mesmo texto
// ("identico"), com o mesmo SQL e apenas comentários/espaços diferentes ("so_formatacao"), ou nenhum
// arquivo equivalente ("sem_equivalente"). A normalização é a mesma da consulta: linhas sem espaços
// nas pontas, sem linhas vazias e sem linhas de comentário iniciadas por "--".
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const arquivoHistorico = process.argv[2];
if (!arquivoHistorico) {
  console.error("Uso: node scripts/conferir-migrations.mjs historico.json");
  process.exit(1);
}

const md5 = (texto) => createHash("md5").update(texto).digest("hex");
const normalizar = (texto) => texto.split("\n").map((linha) => linha.replace(/^[ \t\r]+|[ \t\r]+$/g, "")).filter((linha) => linha && !linha.startsWith("--")).join("\n");

function arquivosSql(pasta) {
  return readdirSync(pasta).flatMap((nome) => {
    const caminho = join(pasta, nome);
    if (statSync(caminho).isDirectory()) return ["rollback", "tests"].includes(nome) ? [] : arquivosSql(caminho);
    return nome.endsWith(".sql") ? [caminho] : [];
  });
}

const porTexto = new Map();
const porSql = new Map();
for (const caminho of arquivosSql("supabase")) {
  const texto = readFileSync(caminho, "utf8");
  const local = relative(".", caminho);
  for (const variante of [texto, texto.replace(/\n+$/, "")]) if (!porTexto.has(md5(variante))) porTexto.set(md5(variante), local);
  if (!porSql.has(md5(normalizar(texto)))) porSql.set(md5(normalizar(texto)), local);
}

const historico = JSON.parse(readFileSync(arquivoHistorico, "utf8"));
const contagem = { identico: 0, so_formatacao: 0, sem_equivalente: 0 };
for (const { version, name, md5: hash, norm_md5: hashSql } of historico) {
  const situacao = porTexto.has(hash) ? "identico" : porSql.has(hashSql) ? "so_formatacao" : "sem_equivalente";
  contagem[situacao] += 1;
  const arquivo = porTexto.get(hash) ?? porSql.get(hashSql) ?? "-";
  console.log(`${situacao.padEnd(16)} ${version} ${name.padEnd(55)} ${arquivo}`);
}
console.log(`\n${historico.length} aplicadas: ${contagem.identico} idênticas, ${contagem.so_formatacao} só com formatação diferente, ${contagem.sem_equivalente} sem arquivo equivalente.`);
process.exitCode = contagem.sem_equivalente ? 2 : 0;
