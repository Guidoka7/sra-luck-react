import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { formatarCpf } from "@/lib/cpf";
import { calcularEncargosAtraso } from "@/lib/financeiro/encargos";
import { hojeSaoPaulo } from "@/lib/dataCivil";
import { desmascararMoeda, mascararMoedaInput, percentualNecessario } from "@/lib/utils";
import type { Boleto, Carne, Cliente, ImportacaoBoleto, LogAlteracao, NovaVenda, QuantidadeParcelas, StatusContratoCliente } from "@/types/database";
import { STATUS_CONTRATO_LABEL, TAXA_ADMINISTRATIVA_PADRAO } from "@/types/database";
import { financeiroApi } from "@/features/financeiro/financeiroApi";
import { dataNascimentoValida } from "../../../worker/app-access";
import { municipiosDoEstado } from "@/features/marketing/marketing-state-city-data";
import { chaveLocalizacao, REGIOES_ADMINISTRATIVAS_DF } from "@/lib/localizacaoBrasil";
const moedaNumero = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Estado e ações reais do cadastro da cliente (Perfil + Financeiro).
 * Implementação única usada pelo drawer compartilhado da cliente
 * (Clientes, Financeiro e Central de acompanhamento).
 * Perfil e Financeiro compartilham estado (ex.: salvar o perfil também envia
 * carta de crédito/taxa), por isso ficam no mesmo hook.
 */
export function useClienteCadastro(cliente: Cliente | null, { onSalvo, onClose, preCadastro = null }: { onSalvo: (cliente?: Cliente) => void; onClose: () => void; preCadastro?: NovaVenda | null }) {
  const editando = Boolean(cliente);

  const [nome, setNome] = useState(cliente?.nome_completo ?? preCadastro?.nome_completo ?? "");
  const [cpf, setCpf] = useState(cliente ? formatarCpf(cliente.cpf) : preCadastro?.cpf ? formatarCpf(preCadastro.cpf) : "");
  const [nascimento, setNascimento] = useState(cliente?.data_nascimento ?? "");
  const fechamentoInicial = cliente?.data_fechamento_contrato ?? preCadastro?.data_fechamento_contrato ?? "";
  const origemDataFechamento = cliente?.origem_data_fechamento ?? preCadastro?.origem_data_fechamento ?? null;
  const [dataFechamento,setDataFechamento]=useState(fechamentoInicial);
  const [dataFechamentoSalva,setDataFechamentoSalva]=useState(cliente?.data_fechamento_contrato??"");
  useEffect(() => {
    setDataFechamento(fechamentoInicial);
    setDataFechamentoSalva(cliente?.data_fechamento_contrato ?? "");
  }, [cliente?.id, cliente?.data_fechamento_contrato, preCadastro?.id, fechamentoInicial]);
  const [telefone, setTelefone] = useState(cliente?.telefone ?? preCadastro?.telefone ?? "");
  const [email, setEmail] = useState(cliente?.email ?? preCadastro?.email ?? "");
  const [procedimento, setProcedimento] = useState(cliente?.procedimento ?? "");
  const [observacoes, setObservacoes] = useState(cliente?.observacoes_internas ?? "");
  const [banco, setBanco] = useState(cliente?.banco ?? preCadastro?.banco_local ?? "");
  const [origemVenda, setOrigemVenda] = useState(cliente?.origem_venda ?? preCadastro?.origem_venda ?? "");
  const [consultora, setConsultora] = useState(cliente?.consultora ?? preCadastro?.vendedora_responsavel ?? "");
  const [ufOrigem, setUfOrigem] = useState(cliente?.uf_origem ?? "");
  const [cidadeOrigem, setCidadeOrigem] = useState(cliente?.cidade_origem ?? "");
  const [municipioIbge, setMunicipioIbge] = useState(cliente?.municipio_ibge ?? "");
  const [regiaoOrigem, setRegiaoOrigem] = useState(cliente?.regiao_origem ?? "");
  const modalidadeInicial = cliente?.modalidade_venda ?? preCadastro?.tipo_venda ?? "";
  const [modalidadeVenda, setModalidadeVenda] = useState(
    /^(online|presencial)$/i.test(modalidadeInicial) ? modalidadeInicial.toLowerCase() : ""
  );

  const [acessoLiberado, setAcessoLiberado] = useState(Boolean(cliente?.acesso_app_liberado));
  const [acessoLiberadoEm, setAcessoLiberadoEm] = useState<string | null>(cliente?.acesso_app_liberado_em ?? null);
  const [liberandoAcesso, setLiberandoAcesso] = useState(false);
  const [alterandoParcela, setAlterandoParcela] = useState(false);
  const [salvandoPerfil, setSalvandoPerfil] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const [confirmarExclusao, setConfirmarExclusao] = useState(false);
  const [baixaAlvo, setBaixaAlvo] = useState<Boleto | null>(null);
  const [baixaData, setBaixaData] = useState(() => hojeSaoPaulo());
  const [baixaJuros, setBaixaJuros] = useState("0");
  const [baixaMulta, setBaixaMulta] = useState("0");
  const [baixaForma, setBaixaForma] = useState("pix");
  const [baixaBanco, setBaixaBanco] = useState("");
  const [baixaObs, setBaixaObs] = useState("");
  const [baixaArquivo, setBaixaArquivo] = useState<File | null>(null);
  const [salvandoBaixa, setSalvandoBaixa] = useState(false);

  const [statusContrato, setStatusContrato] = useState<StatusContratoCliente>(cliente?.status_contrato ?? "ativo");
  const [statusMenuAberto, setStatusMenuAberto] = useState(false);
  const [suspensoDesde, setSuspensoDesde] = useState(cliente?.suspenso_desde ?? "");
  const [suspensoAte, setSuspensoAte] = useState(cliente?.suspenso_ate ?? "");
  const [suspensaoMotivo, setSuspensaoMotivo] = useState(cliente?.suspensao_motivo ?? "");
  const [salvandoStatus, setSalvandoStatus] = useState(false);
  const [historico, setHistorico] = useState<LogAlteracao[]>([]);
  const [historicoAberto, setHistoricoAberto] = useState(false);

  const quantidadeInicial = (cliente?.quantidade_parcelas ?? preCadastro?.quantidade_parcelas ?? 12) as QuantidadeParcelas;
  const taxaInformadaInicial = Number(cliente?.taxa_administrativa_percentual ?? preCadastro?.taxa_administrativa ?? 0);
  const taxaInicial = taxaInformadaInicial > 0 ? taxaInformadaInicial : (TAXA_ADMINISTRATIVA_PADRAO[quantidadeInicial] ?? 0);
  const valorInicial = Number(cliente?.valor_contrato ?? preCadastro?.valor_contrato ?? 0);
  const [carta, setCarta] = useState(valorInicial > 0 ? moedaNumero(valorInicial) : "");
  const [quantidade, setQuantidade] = useState<QuantidadeParcelas>(quantidadeInicial);
  const [taxa, setTaxa] = useState(String(taxaInicial).replace(".", ","));
  const [total, setTotal] = useState(() => valorInicial > 0 ? moedaNumero(valorInicial * (1 + Number(taxaInicial) / 100)) : "");
  const [parcela, setParcela] = useState(preCadastro?.valor_parcela ? moedaNumero(Number(preCadastro.valor_parcela)) : "");
  const [parcelaManual, setParcelaManual] = useState(false);
  const [vencimento, setVencimento] = useState("");
  const [planoOriginal,setPlanoOriginal]=useState<{carta:number;inicio:string;quantidade:number;valorParcela:number;faixas?:{quantidade:number;valorMinimo:number;valorMaximo:number}[]}|null>(null);
  const [boletosHistoricos,setBoletosHistoricos]=useState<Boleto[]>([]);
  const [cicloFinanceiro,setCicloFinanceiro]=useState<{credito_anterior:number;total_bruto:number;versao:number;resultado?:{faixasConfiguradas?:{quantidade:number;valor:number|null}[];faixas?:{quantidade:number;primeira:number;ultima:number;valorMinimo:number;valorMaximo:number}[]}}|null>(null);
  const [boletos, setBoletos] = useState<Boleto[]>([]);
  const [carregandoFin, setCarregandoFin] = useState(Boolean(cliente));
  const [salvandoFin, setSalvandoFin] = useState(false);
  const [mostrarTodas, setMostrarTodas] = useState(false);
  const [carnes, setCarnes] = useState<Carne[]>([]);
  const [importacoes, setImportacoes] = useState<ImportacaoBoleto[]>([]);
  const [novoCarneBanco, setNovoCarneBanco] = useState("");
  const [novoCarneIdentificador, setNovoCarneIdentificador] = useState("");
  const [novoCarneData, setNovoCarneData] = useState("");
  const [novoCarneQuantidade, setNovoCarneQuantidade] = useState<number>(quantidadeInicial);
  const [criandoCarne, setCriandoCarne] = useState(false);
  const [importando, setImportando] = useState(false);
  const [validando, setValidando] = useState(false);

  const cartaNumero = Number(desmascararMoeda(carta)) || 0;
  const taxaNumero = Number(taxa.replace(",", ".")) || 0;
  const totalNumero = Number(desmascararMoeda(total)) || 0;
  const parcelaNumero = Number(desmascararMoeda(parcela)) || 0;
  const totalAutomatico = cartaNumero * (1 + taxaNumero / 100);
  const parcelaAutomatica = quantidade ? totalAutomatico / quantidade : 0;


  // A taxa padrão já existe por quantidade de parcelas. No formulário ela é
  // apenas uma sugestão: entra automaticamente, mas continua totalmente editável.
  // Carta, taxa ou quantidade alteradas recalculam a sugestão da parcela; se a
  // operação digitar outro valor de parcela depois disso, o valor manual é mantido.
  function atualizarCarta(valor: string) {
    setCarta(mascararMoedaInput(valor));
  }
  function atualizarTaxa(valor: string) {
    setTaxa(valor);
    const n = Number(valor.replace(",", ".")) || 0;
    const t = cartaNumero * (1 + n / 100);
    setTotal(cartaNumero > 0 ? moedaNumero(t) : "");
    setParcelaManual(false);
    setParcela(cartaNumero > 0 && quantidade ? moedaNumero(t / quantidade) : "");
  }
  function atualizarQuantidade(valor: string) {
    setQuantidade(Number(valor));
  }
  function atualizarParcela(valor: string) { setParcelaManual(true); setParcela(mascararMoedaInput(valor)); }

  async function carregarBoletos() { if (!cliente?.id) { setBoletos([]); setParcelaManual(false); setCarregandoFin(false); return; } setCarregandoFin(true); try { const r = await fetch(`/api/admin/clientes/${cliente.id}/boletos`, { cache: "no-store" }); const d = await r.json(); if (!r.ok) throw new Error(d.erro ?? "Não foi possível carregar os boletos."); const lista = d.boletos ?? []; setBoletos(lista); setPlanoOriginal(d.planoOriginal??null); setBoletosHistoricos(d.boletosHistoricos??[]);setCicloFinanceiro(d.ciclo??null); const qtdCarregada = Number(lista[0]?.total_parcelas ?? d.cliente?.quantidade_parcelas ?? quantidadeInicial) as QuantidadeParcelas; const taxaCarregada = Number(d.cliente?.taxa_administrativa_percentual ?? 0); const taxaEfetiva = taxaCarregada > 0 ? taxaCarregada : (TAXA_ADMINISTRATIVA_PADRAO[qtdCarregada] ?? 0); const cartaCarregada = Number(d.cliente?.valor_contrato ?? 0); if (d.cliente?.valor_contrato != null) setCarta(moedaNumero(cartaCarregada)); setTaxa(String(taxaEfetiva).replace(".", ",")); if (qtdCarregada) setQuantidade(qtdCarregada); if (d.cliente?.valor_total_plano != null) setTotal(moedaNumero(Number(d.cliente.valor_total_plano))); else if (d.cliente?.custo_total != null && taxaCarregada > 0) setTotal(moedaNumero(Number(d.cliente.custo_total))); else if (cartaCarregada > 0) setTotal(moedaNumero(cartaCarregada * (1 + taxaEfetiva / 100))); const primeiraAjustavel = lista.find((b: Boleto) => b.status !== "pago" && b.status !== "pendente_confirmacao"); if (primeiraAjustavel?.valor) { setParcela(moedaNumero(Number(primeiraAjustavel.valor))); setParcelaManual(true); } else if (lista.length > 0 && cartaCarregada > 0 && qtdCarregada) { setParcela(moedaNumero((cartaCarregada * (1 + taxaEfetiva / 100)) / qtdCarregada)); setParcelaManual(false); } else setParcelaManual(false); } catch (e) { toast.error(e instanceof Error ? e.message : "Erro ao carregar parcelas."); } finally { setCarregandoFin(false); } }
  useEffect(() => { void carregarBoletos(); }, [cliente?.id]);

  async function carregarPerfilExtra() {
    if (!cliente?.id) return;
    try {
      const [rCarnes, rImportacoes, rHistorico] = await Promise.all([
        fetch(`/api/admin/clientes/${cliente.id}/carnes`, { cache: "no-store" }),
        fetch(`/api/admin/clientes/${cliente.id}/importacoes-boletos`, { cache: "no-store" }),
        fetch(`/api/admin/clientes/${cliente.id}/historico`, { cache: "no-store" }),
      ]);
      const [dCarnes, dImportacoes, dHistorico] = await Promise.all([rCarnes.json(), rImportacoes.json(), rHistorico.json()]);
      setCarnes(dCarnes.carnes ?? []);
      setImportacoes(dImportacoes.importacoes ?? []);
      setHistorico(dHistorico.historico ?? []);
    } catch { /* seções auxiliares — não bloqueiam o restante do drawer */ }
  }
  useEffect(() => { void carregarPerfilExtra(); }, [cliente?.id]);

  async function salvarPerfil(e: FormEvent) {
    e.preventDefault();
    if (!nome || !nascimento) return toast.error("Preencha nome e data de nascimento.");
    if (!dataNascimentoValida(nascimento)) return toast.error("Informe uma data de nascimento válida.");
    const cpfLimpo = cpf.replace(/\D/g, "");
    if (!editando && cpfLimpo.length !== 11) return toast.error("Informe um CPF válido para concluir o cadastro.");
    if (ufOrigem || cidadeOrigem) {
      if (!ufOrigem || !cidadeOrigem) return toast.error("Selecione UF e cidade para definir a localização.");
      const municipio = municipiosDoEstado(ufOrigem).find(m => chaveLocalizacao(m.nome) === chaveLocalizacao(cidadeOrigem));
      if (!municipio) return toast.error("Selecione uma cidade válida para a UF informada.");
      if (ufOrigem === "DF" && regiaoOrigem && !REGIOES_ADMINISTRATIVAS_DF.some(r=>chaveLocalizacao(r)===chaveLocalizacao(regiaoOrigem)))
        return toast.error("Selecione uma Região Administrativa válida do DF.");
    }
    if(dataFechamento&&!dataNascimentoValida(dataFechamento))return toast.error("Informe uma data de fechamento válida, sem data futura.");
    setSalvandoPerfil(true);
    try {
      const origemCrm = Boolean(preCadastro && !editando);
      const url = editando
        ? `/api/admin/clientes/${cliente!.id}`
        : origemCrm
          ? `/api/admin/novas-vendas/${encodeURIComponent(preCadastro!.id)}/cadastrar`
          : "/api/admin/clientes";
      const r = await fetch(url, {
        method: editando ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nomeCompleto: nome,
          cpf,
          dataNascimento: nascimento,
          ...(dataFechamento!==(cliente?.data_fechamento_contrato??"")?{dataFechamentoContrato:dataFechamento||null}:{}),
          telefone,
          email,
          procedimento,
          consultora: consultora.trim() || null,
          ...(banco !== (cliente?.banco ?? preCadastro?.banco_local ?? "") ? { banco: banco.trim() || null } : {}),
          ...(origemVenda !== (cliente?.origem_venda ?? preCadastro?.origem_venda ?? "") ? { origemVenda: origemVenda.trim() || null } : {}),
          observacoes,
          // Ao editar, preserve valores existentes quando nenhum campo geográfico foi mudado.
          ...(editando ? {
            ...(ufOrigem !== (cliente?.uf_origem ?? "") ? { ufOrigem } : {}),
            ...(cidadeOrigem !== (cliente?.cidade_origem ?? "") ? { cidadeOrigem } : {}),
            ...(municipioIbge !== (cliente?.municipio_ibge ?? "") ? { municipioIbge } : {}),
            ...(regiaoOrigem !== (cliente?.regiao_origem ?? "") ? { regiaoOrigem } : {}),
            ...(modalidadeVenda !== (cliente?.modalidade_venda ?? "") ? { modalidadeVenda } : {}),
          } : { ufOrigem, cidadeOrigem, municipioIbge, regiaoOrigem, modalidadeVenda }),
          valorContrato: cartaNumero || undefined,
          taxaAdministrativaPercentual: taxaNumero || undefined,
          quantidadeParcelas: quantidade || undefined,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.erro ?? "Não foi possível salvar.");
      if(d.cliente){setDataFechamento(d.cliente.data_fechamento_contrato??"");setDataFechamentoSalva(d.cliente.data_fechamento_contrato??"");}
      toast.success(editando ? "Perfil atualizado." : origemCrm ? "Pré-cadastro concluído. Cliente vinculada ao CRM." : "Cliente cadastrada. Configure o financeiro na aba Financeiro.");
      if (typeof window !== "undefined") window.dispatchEvent(new Event("sra-luck:localizacao-atualizada"));
      onSalvo(d.cliente ?? undefined);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao salvar.");
    } finally {
      setSalvandoPerfil(false);
    }
  }

  async function aplicarStatusContrato(novo: StatusContratoCliente) {
    if (!cliente?.id) { setStatusContrato(novo); setStatusMenuAberto(false); return; }
    setStatusContrato(novo);
    setStatusMenuAberto(false);
    if (novo === statusContrato) return;
    setSalvandoStatus(true);
    try {
      const r = await fetch(`/api/admin/clientes/${cliente.id}/status-contrato`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: novo, suspensoDesde: suspensoDesde || undefined, suspensoAte: suspensoAte || undefined, motivo: suspensaoMotivo || undefined }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.erro ?? "Não foi possível alterar o status do contrato.");
      toast.success(`Status do contrato alterado para ${STATUS_CONTRATO_LABEL[novo]}.`);
      void carregarPerfilExtra();
      onSalvo();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao alterar status.");
      setStatusContrato(cliente.status_contrato ?? "ativo");
    } finally {
      setSalvandoStatus(false);
    }
  }

  async function gerarOuAjustarParcelas(renegociarParaParcelas?: number, confirmacao?: {assinatura:string;idempotencia:string}, faixasParcelas?: {quantidade:number;valor:number|null}[]) {
    if (!cliente?.id) return false;
    const quantidadeEfetiva = faixasParcelas?.reduce((s,f)=>s+f.quantidade,0) ?? renegociarParaParcelas ?? quantidade;
    if (!Number.isInteger(quantidadeEfetiva) || quantidadeEfetiva < 1 || quantidadeEfetiva > 240) {
      toast.error("Informe um número inteiro de 1 a 240 parcelas."); return false;
    }
    if (cartaNumero <= 0) { toast.error("Informe a carta de crédito."); return false; }
    if (!faixasParcelas && parcelaNumero <= 0) { toast.error("Informe o valor da parcela."); return false; }
    setSalvandoFin(true);
    try {
      const jaTemFinanceiro = boletos.length > 0;
      const url = `/api/admin/clientes/${cliente.id}/boletos`;
      const body = { planoManual:true,valorContrato:cartaNumero,quantidadeParcelas:quantidadeEfetiva,valorParcela:parcelaNumero,
        valorTotalPlano:totalNumero,primeiroVencimento:vencimento,...confirmacao,
        ...(jaTemFinanceiro?{renegociarParaParcelas:quantidadeEfetiva}:{}),...(faixasParcelas?{faixasParcelas}:{}) };
      if (!jaTemFinanceiro && !vencimento) { toast.error("Informe o 1º vencimento para gerar as parcelas."); return false; }
      const r = await fetch(url, { method: jaTemFinanceiro ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.erro ?? "Não foi possível salvar o plano financeiro.");
      setBoletos(d.boletos ?? []);
      if(d.boletosHistoricos)setBoletosHistoricos(d.boletosHistoricos);
      if("ciclo" in d)setCicloFinanceiro(d.ciclo);
      if (d.plano?.quantidadeParcelas) setQuantidade(Number(d.plano.quantidadeParcelas));
      setParcelaManual(true);
      toast.success(jaTemFinanceiro ? "Parcelamento atualizado." : "Financeiro criado.");
      void carregarBoletos();
      void carregarPerfilExtra();
      onSalvo();
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao salvar plano financeiro.");
      return false;
    } finally {
      setSalvandoFin(false);
    }
  }

  async function excluirCliente() { if (!cliente?.id) return; setExcluindo(true); try { const r = await fetch(`/api/admin/clientes/${cliente.id}`, { method: "DELETE" }); const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.erro ?? "Não foi possível excluir o perfil da cliente."); toast.success(d.arquivado ? "Perfil removido das áreas operacionais. O histórico foi preservado." : "Perfil da cliente excluído com sucesso."); setConfirmarExclusao(false); onSalvo(); onClose(); } catch (e) { toast.error(e instanceof Error ? e.message : "Erro ao excluir o perfil."); } finally { setExcluindo(false); } }

  async function criarCarne(e: FormEvent) {
    e.preventDefault();
    if (!cliente?.id) return false;
    if (!novoCarneBanco || !novoCarneIdentificador || !novoCarneData) {
      toast.error("Preencha instituição, identificador e data do carnê.");
      return false;
    }
    setCriandoCarne(true);
    try {
      const r = await fetch(`/api/admin/clientes/${cliente.id}/carnes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          instituicaoFinanceira: novoCarneBanco,
          identificadorExterno: novoCarneIdentificador,
          dataGeracao: novoCarneData,
          quantidadeParcelas: novoCarneQuantidade || quantidade,
          valorParcela: parcelaNumero,
          valorTotal: totalNumero,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.erro ?? "Não foi possível registrar o carnê.");
      toast.success(`Carnê de ${d.carne?.quantidade_parcelas ?? novoCarneQuantidade ?? quantidade} parcelas registrado.`);
      setNovoCarneBanco("");
      setNovoCarneIdentificador("");
      setNovoCarneData("");
      setNovoCarneQuantidade(quantidade);
      await carregarPerfilExtra();
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao registrar carnê.");
      return false;
    } finally {
      setCriandoCarne(false);
    }
  }

  async function editarCarne(carneId: string) {
    if (!cliente?.id) return false;
    if (!novoCarneBanco || !novoCarneIdentificador || !novoCarneData) {
      toast.error("Preencha instituição, identificador e data do carnê.");
      return false;
    }
    setCriandoCarne(true);
    try {
      const r = await fetch(`/api/admin/clientes/${cliente.id}/carnes/${encodeURIComponent(carneId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          instituicaoFinanceira: novoCarneBanco,
          identificadorExterno: novoCarneIdentificador,
          dataGeracao: novoCarneData,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.erro ?? "Não foi possível atualizar o carnê.");
      toast.success("Carnê atualizado.");
      setNovoCarneBanco("");
      setNovoCarneIdentificador("");
      setNovoCarneData("");
      setNovoCarneQuantidade(quantidade);
      await carregarPerfilExtra();
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao atualizar carnê.");
      return false;
    } finally {
      setCriandoCarne(false);
    }
  }

  async function excluirCarne(carneId: string) {
    if (!cliente?.id) return false;
    setCriandoCarne(true);
    try {
      const r = await fetch(`/api/admin/clientes/${cliente.id}/carnes/${encodeURIComponent(carneId)}`, { method: "DELETE" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.erro ?? "Não foi possível excluir o carnê.");
      toast.success("Carnê excluído.");
      await carregarPerfilExtra();
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao excluir carnê.");
      return false;
    } finally {
      setCriandoCarne(false);
    }
  }

  async function importarCarne(arquivo: File, instituicaoFinanceira: string, carneId?: string) {
    if (!cliente?.id) return;
    setImportando(true);
    try {
      const form = new FormData();
      form.set("arquivo", arquivo);
      form.set("instituicaoFinanceira", instituicaoFinanceira);
      if (carneId) form.set("carneId", carneId);
      const r = await fetch(`/api/admin/clientes/${cliente.id}/importacoes-boletos`, { method: "POST", body: form });
      const d = await r.json();
      if (!r.ok) throw new Error(d.erro ?? "Não foi possível importar o carnê.");
      const revisar = (d.importacoes ?? []).filter((i: ImportacaoBoleto) => i.status_vinculacao === "revisar").length;
      toast.success(`${(d.importacoes ?? []).length} página(s) importada(s)${revisar ? ` · ${revisar} precisam de revisão manual` : " para confirmação"}.`);
      void carregarPerfilExtra();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao importar carnê.");
    } finally {
      setImportando(false);
    }
  }

  async function vincularImportacao(importacao: ImportacaoBoleto) {
    if (!importacao.boleto_sugerido_id) return toast.error("Sem sugestão automática — selecione a parcela manualmente no carnê.");
    try {
      const r = await fetch(`/api/admin/importacoes-boletos/${importacao.id}/vincular`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ boletoId: importacao.boleto_sugerido_id }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.erro ?? "Não foi possível vincular.");
      toast.success("Página vinculada.");
      void carregarPerfilExtra();
      void carregarBoletos();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao vincular.");
    }
  }
  async function ignorarImportacao(importacaoId: string) {
    try {
      const r = await fetch(`/api/admin/importacoes-boletos/${importacaoId}/ignorar`, { method: "POST" });
      if (!r.ok) throw new Error("Não foi possível ignorar esta página.");
      void carregarPerfilExtra();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao ignorar.");
    }
  }

  const visiveis = mostrarTodas ? boletos : boletos.slice(0, 8);
  const pagas = boletos.filter((b) => b.status === "pago").length;
  const pendentesRevisao = importacoes.filter((i) => i.status_vinculacao !== "vinculado" && i.status_vinculacao !== "ignorado");
  const proximaLiberacao = boletos.find((b) => b.status !== "pago");
  const aguardandoConferencia = boletos.find((b) => b.status === "pendente_confirmacao");

  async function confirmarPagamento(alvo: Boleto | null = aguardandoConferencia ?? null) {
    if (!alvo) return false;
    setValidando(true);
    try {
      await financeiroApi.validar(alvo.id, "confirmar", "");
      toast.success("Pagamento confirmado.");
      await carregarBoletos();
      void carregarPerfilExtra();
      onSalvo();
      return true;
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível confirmar o pagamento."); return false; }
    finally { setValidando(false); }
  }
  /** Rejeição exige motivo (validado também no servidor). */
  async function rejeitarComprovante(motivo: string, alvo: Boleto | null = aguardandoConferencia ?? null) {
    if (!alvo) return false;
    if (!motivo.trim()) { toast.error("Informe o motivo da rejeição."); return false; }
    setValidando(true);
    try {
      await financeiroApi.validar(alvo.id, "rejeitar", motivo.trim());
      toast.success("Comprovante rejeitado. Parcela voltou para aberto.");
      await carregarBoletos();
      void carregarPerfilExtra();
      onSalvo();
      return true;
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível rejeitar o comprovante."); return false; }
    finally { setValidando(false); }
  }

  /** Editar/suspender/reabrir/excluir parcela — `/api/admin/financeiro/recebiveis/:id`. */
  async function alterarParcela(alvo: Boleto, payload: { acao: "editar" | "suspender" | "reabrir" | "excluir"; valor?: number; dataVencimento?: string; observacoes?: string }, sucesso: string) {
    if (alterandoParcela) return false;
    setAlterandoParcela(true);
    try {
      await financeiroApi.alterar(alvo.id, payload);
      toast.success(sucesso);
      await carregarBoletos();
      void carregarPerfilExtra();
      onSalvo();
      return true;
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível alterar a parcela."); return false; }
    finally { setAlterandoParcela(false); }
  }
  async function anexarComprovante(alvo: Boleto, arquivo: File) {
    if (alterandoParcela) return false;
    setAlterandoParcela(true);
    try {
      await financeiroApi.anexarComprovante(alvo.id, arquivo);
      toast.success("Comprovante anexado.");
      await carregarBoletos();
      void carregarPerfilExtra();
      onSalvo();
      return true;
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível anexar o comprovante."); return false; }
    finally { setAlterandoParcela(false); }
  }
  /** Link assinado de curta duração (o storage é privado). */
  const comprovanteHref = (alvo: Boleto) => `/api/admin/boletos/${encodeURIComponent(alvo.id)}/comprovante`;

  /** Liberação do acesso ao app — regra e requisitos validados no servidor. */
  async function liberarAcessoApp() {
    if (!cliente?.id || acessoLiberado || liberandoAcesso) return;
    setLiberandoAcesso(true);
    try {
      const r = await fetch(`/api/admin/clientes/${encodeURIComponent(cliente.id)}/liberar-acesso-app`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.erro ?? "Não foi possível liberar o acesso ao aplicativo.");
      setAcessoLiberado(Boolean(d.cliente?.acesso_app_liberado ?? true));
      setAcessoLiberadoEm(d.cliente?.acesso_app_liberado_em ?? null);
      toast.success(d.jaLiberado ? "O acesso ao aplicativo já estava liberado." : "Acesso ao aplicativo liberado.");
      void carregarPerfilExtra();
      onSalvo();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível liberar o acesso ao aplicativo."); }
    finally { setLiberandoAcesso(false); }
  }

  // Cálculo sugerido; os campos de juros e multa continuam editáveis.
  function alterarBaixaData(data: string, alvo: Boleto | null = baixaAlvo) {
    setBaixaData(data);
    if (!alvo || !data) {
      setBaixaJuros("0"); setBaixaMulta("0");
      return;
    }
    try {
      const encargos = calcularEncargosAtraso(Number(alvo.valor), alvo.data_vencimento, data);
      setBaixaJuros(encargos.juros.toFixed(2));
      setBaixaMulta(encargos.multa.toFixed(2));
    } catch {
      setBaixaJuros("0"); setBaixaMulta("0");
    }
  }
  function abrirBaixaManual(b: Boleto) {
    setBaixaAlvo(b);
    alterarBaixaData(hojeSaoPaulo(), b);
    setBaixaForma("pix"); setBaixaBanco(banco || cliente?.banco || "");
    setBaixaObs(""); setBaixaArquivo(null);
  }
  async function confirmarBaixaManual() {
    if (!baixaAlvo) return;
    setSalvandoBaixa(true);
    try {
      if (baixaArquivo) await financeiroApi.anexarComprovante(baixaAlvo.id, baixaArquivo);
      await financeiroApi.baixa(baixaAlvo.id, { dataPagamento: baixaData, juros: Number(baixaJuros) || 0, multa: Number(baixaMulta) || 0, formaPagamento: baixaForma, instituicaoConta: baixaBanco, observacao: baixaObs });
      toast.success("Baixa manual registrada.");
      setBaixaAlvo(null);
      await carregarBoletos();
      void carregarPerfilExtra();
      onSalvo();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível registrar a baixa."); }
    finally { setSalvandoBaixa(false); }
  }

  const hojeIso = new Date().toISOString().slice(0, 10);
  const vencidas = boletos.filter((b) => b.status !== "pago" && b.data_vencimento && b.data_vencimento < hojeIso).length;
  const situacao = statusContrato === "cancelado" ? "Contrato cancelado" : vencidas > 0 ? "Em atraso" : "Em dia";
  const situacaoKind = statusContrato === "cancelado" ? "neutral" as const : vencidas > 0 ? "bad" as const : "ok" as const;
  const totalParcelasReal = boletos.length || cliente?.quantidade_parcelas || 0;
  const percentualMeta = percentualNecessario(totalParcelasReal || undefined);
  const metaParcelas = totalParcelasReal ? Math.ceil((totalParcelasReal * percentualMeta) / 100) : 0;
  const elegivel = totalParcelasReal > 0 && pagas >= metaParcelas;
  const statusKind = statusContrato === "ativo" ? "ok" as const : statusContrato === "suspenso" ? "warn" as const : "bad" as const;

  return {
    cliente, preCadastro, editando, dataFechamento,setDataFechamento,dataFechamentoSalva,origemDataFechamento,
    banco, setBanco, origemVenda, setOrigemVenda, consultora, setConsultora, ufOrigem, setUfOrigem, cidadeOrigem, setCidadeOrigem, municipioIbge, setMunicipioIbge, regiaoOrigem, setRegiaoOrigem, modalidadeVenda, setModalidadeVenda, acessoLiberado, acessoLiberadoEm, liberandoAcesso, liberarAcessoApp,
    alterandoParcela, alterarParcela, anexarComprovante, comprovanteHref, carregarPerfilExtra,
    nome, setNome, cpf, setCpf, nascimento, setNascimento, telefone, setTelefone, email, setEmail, procedimento, setProcedimento, observacoes, setObservacoes,
    salvandoPerfil, salvarPerfil,
    excluindo, confirmarExclusao, setConfirmarExclusao, excluirCliente,
    statusContrato, statusMenuAberto, setStatusMenuAberto, suspensoDesde, setSuspensoDesde, suspensoAte, setSuspensoAte, suspensaoMotivo, setSuspensaoMotivo, salvandoStatus, aplicarStatusContrato, statusKind,
    historico, historicoAberto, setHistoricoAberto,
    carta, cartaNumero, parcelaNumero, total, totalNumero, setTotal, atualizarTotal:(valor:string)=>setTotal(mascararMoedaInput(valor)), taxaNumero, atualizarCarta, taxa, atualizarTaxa, quantidade, atualizarQuantidade, parcela, atualizarParcela, vencimento, setVencimento,
    boletos, boletosHistoricos, planoOriginal, cicloFinanceiro, visiveis, pagas, mostrarTodas, setMostrarTodas, carregandoFin, salvandoFin, gerarOuAjustarParcelas, carregarBoletos,
    carnes, importacoes, pendentesRevisao, novoCarneBanco, setNovoCarneBanco, novoCarneIdentificador, setNovoCarneIdentificador, novoCarneData, setNovoCarneData, novoCarneQuantidade, setNovoCarneQuantidade, criandoCarne, criarCarne, editarCarne, excluirCarne, importando, importarCarne, vincularImportacao, ignorarImportacao,
    proximaLiberacao, aguardandoConferencia, validando, confirmarPagamento, rejeitarComprovante,
    baixaAlvo, setBaixaAlvo, baixaData, setBaixaData, alterarBaixaData, baixaJuros, setBaixaJuros, baixaMulta, setBaixaMulta, baixaForma, setBaixaForma, baixaBanco, setBaixaBanco, baixaObs, setBaixaObs, baixaArquivo, setBaixaArquivo, salvandoBaixa, abrirBaixaManual, confirmarBaixaManual,
    vencidas, situacao, situacaoKind, totalParcelasReal, percentualMeta, metaParcelas, elegivel,
  };
}

export type ClienteCadastro = ReturnType<typeof useClienteCadastro>;
