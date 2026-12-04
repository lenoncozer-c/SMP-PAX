import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SECRET_KEY")!;
const BOOTSTRAP_SHA256 = Deno.env.get("SMP_BOOTSTRAP_SHA256") ?? "";
const APP_ORIGINS = new Set([
  "https://smp-pax-oficial.netlify.app",
  "https://smp-pax.vercel.app",
  "https://smp-pax-oficial.vercel.app",
  "http://localhost:4173",
  "http://127.0.0.1:4173",
]);
const sb = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
});

type Profile = {
  auth_user_id: string;
  app_user_id: string;
  login: string;
  full_name: string;
  role: "admin" | "user" | "gestor_projetos";
  active: boolean;
  permissions: Record<string, unknown>;
};

function cors(req: Request): HeadersInit {
  const origin = req.headers.get("origin") ?? "";
  let vercelOrigin = false;
  try {
    const originUrl = new URL(origin);
    vercelOrigin = originUrl.protocol === "https:" && (
      originUrl.hostname === "smp-pax.vercel.app" ||
      /^smp-pax-oficial-[a-z0-9-]+-lenon2\.vercel\.app$/i.test(originUrl.hostname)
    );
  } catch { /* Unparseable or opaque origins are not allowed. */ }
  const allowedOrigin = APP_ORIGINS.has(origin) || vercelOrigin;
  return {
    "Access-Control-Allow-Origin": allowedOrigin ? origin : "https://smp-pax-oficial.netlify.app",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
}

function json(req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors(req), "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function fail(req: Request, status: number, message: string): Response {
  return json(req, { error: message }, status);
}

function normalizeLogin(value: unknown): string {
  const login = String(value ?? "").trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(login)) throw new Error("Use um usuário de 3 a 32 caracteres, sem espaços.");
  return login;
}

function authEmail(login: string): string {
  return `${login}@smp-pax.internal`;
}

function appProfile(row: Profile) {
  return {
    id: row.app_user_id,
    nome: row.full_name,
    login: row.login,
    papel: row.role,
    ativo: row.active,
    permissoes: row.permissions ?? {},
  };
}

function has(profile: Profile, permission: string): boolean {
  return profile.role === "admin" || profile.permissions?.[permission] === true;
}

function isAdmin(profile: Profile): boolean {
  return profile.role === "admin" && profile.active;
}

async function requestProfile(req: Request): Promise<{ profile: Profile; userId: string } | null> {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data: userData, error: userError } = await sb.auth.getUser(token);
  if (userError || !userData.user) return null;
  const { data: profile, error } = await sb.from("smp_profiles").select("*").eq("auth_user_id", userData.user.id).maybeSingle();
  if (error || !profile || !profile.active) return null;
  return { profile: profile as Profile, userId: userData.user.id };
}

function emptyData(): Record<string, any> {
  return {
    clientes: [], familias: [], graxas: [], kaizenSugestoes: [], kaizenProjetos: [],
    atividades: [], kaizenSeq: 0, kaizenSugestaoSeq: 0, usuarios: [],
    kaizenDepartamentos: ["Produção", "Manutenção", "Qualidade", "Logística", "Laboratório", "PCP", "Comercial", "Administrativo", "Recursos Humanos", "Segurança do Trabalho", "Outro"],
    projetosGestao: [], plantasProjetos: [], auditoriaProjetos: [], projetoGestaoSeq: 0,
    procedures: {
      departments: [
        { id: "dep0", name: "Qualidade" }, { id: "dep1", name: "Produção" },
        { id: "dep2", name: "Recursos Humanos" }, { id: "dep3", name: "Logística" },
        { id: "dep4", name: "Manutenção" }, { id: "dep5", name: "Comercial" },
        { id: "dep6", name: "Financeiro" }, { id: "dep7", name: "Segurança do Trabalho" },
      ],
      types: [{ id: "procedure", name: "Procedimentos" }, { id: "form", name: "Formulários" }],
      documents: [],
    },
    auditorias5s: { setores: [], checklists: [], auditorias: [] },
    amostrasLaboratorio: {
      catalogos: {
        clientes: [], produtos: [], operadores: [], analistas: [], reatores: [],
        analises: [{ id: "lab-default-pnt", nome: "PNT", padrao: true }, { id: "lab-default-pt", nome: "PT", padrao: true }],
      },
      amostras: [],
      excluidos: [],
    },
  };
}

function visibleData(source: Record<string, any>, profile: Profile, allProfiles: Profile[]) {
  const admin = isAdmin(profile), permissions = profile.permissions ?? {};
  const projectManager = profile.role === "gestor_projetos" && profile.active;
  const out = emptyData();
  if (admin || has(profile, "clientes")) out.clientes = source.clientes ?? [];
  if (admin || has(profile, "familias")) out.familias = source.familias ?? [];
  if (admin || has(profile, "graxas")) out.graxas = source.graxas ?? [];
  if (admin || has(profile, "gestaoPessoas") || has(profile, "calendario")) out.atividades = source.atividades ?? [];
  if (admin || has(profile, "kaizenSugerir") || has(profile, "kaizenAvaliar")) {
    const suggestions = source.kaizenSugestoes ?? [];
    out.kaizenSugestoes = admin || has(profile, "kaizenAvaliar")
      ? suggestions
      : suggestions.filter((item: any) => (item.autorId ?? item.criadoPor ?? item.solicitanteId) === profile.app_user_id);
  }
  if (admin || has(profile, "kaizenProjetos")) {
    const projects = source.kaizenProjetos ?? [];
    out.kaizenProjetos = admin ? projects : projects.filter((item: any) => item.liderId === profile.app_user_id);
  }
  if (admin) out.kaizenSeq = source.kaizenSeq ?? 0;
  if (admin || has(profile, "kaizenSugerir") || has(profile, "kaizenAvaliar")) {
    out.kaizenDepartamentos = source.kaizenDepartamentos ?? [];
    out.kaizenSugestaoSeq = source.kaizenSugestaoSeq ?? 0;
  }
  out.usuarios = admin ? allProfiles.map(appProfile) : [appProfile(profile)];
  if (admin || has(profile, "procedimentos") || has(profile, "procedimentosGerenciar")) {
    const procedures = source.procedures ?? out.procedures;
    const allowedDepartments = Array.isArray(permissions.procedimentosDepartamentos)
      ? permissions.procedimentosDepartamentos
      : (admin ? procedures.departments.map((row: any) => row.id) : []);
    const allowedDocuments = Array.isArray(permissions.procedimentosDocumentos)
      ? permissions.procedimentosDocumentos
      : [];
    out.procedures = {
      departments: admin ? procedures.departments : procedures.departments.filter((row: any) => allowedDepartments.includes(row.id)),
      types: admin || has(profile, "procedimentosGerenciar") ? procedures.types : [],
      documents: admin || has(profile, "procedimentosGerenciar")
        ? procedures.documents
        : procedures.documents.filter((row: any) => allowedDepartments.includes(row.department) && allowedDocuments.includes(row.id)),
    };
  }
  if (admin || ["s5sCadastros", "s5sAuditoria", "s5sDashboard", "s5sAdminAuditorias", "s5sRelatorios"].some(key => has(profile, key))) {
    out.auditorias5s = source.auditorias5s ?? out.auditorias5s;
  }
  const canSeeAllProjects = admin || has(profile, "gestaoProjetos") || (projectManager && has(profile, "projetosPainel"));
  if (canSeeAllProjects || has(profile, "projetosPainel")) {
    const projects = source.projetosGestao ?? [];
    out.projetosGestao = canSeeAllProjects ? projects : projects.filter((item: any) => item.liderId === profile.app_user_id);
    out.plantasProjetos = source.plantasProjetos ?? [];
    out.projetoGestaoSeq = source.projetoGestaoSeq ?? 0;
  } else if (has(profile, "projetosCadastros")) {
    out.plantasProjetos = source.plantasProjetos ?? [];
  }
  if (admin || projectManager || has(profile, "gestaoProjetos") || has(profile, "projetosAuditoria")) {
    const audits = source.auditoriaProjetos ?? [];
    const visibleProjectIds = new Set((out.projetosGestao ?? []).map((item: any) => String(item.id)));
    out.auditoriaProjetos = canSeeAllProjects || has(profile, "gestaoProjetos") || has(profile, "projetosAuditoria")
      ? audits
      : audits.filter((item: any) => !item.projetoId || visibleProjectIds.has(String(item.projetoId)));
  }
  const amostrasScreens = ["amostrasNova", "amostrasFila", "amostrasResultado", "amostrasPainel", "amostrasCadastros", "amostrasDashboard", "amostrasCanceladas"];
  if (admin || amostrasScreens.some(key => has(profile, key))) {
    const lab = source.amostrasLaboratorio ?? out.amostrasLaboratorio;
    const records = Array.isArray(lab.amostras) ? lab.amostras : [];
    const canSeeAll = admin || has(profile, "amostrasDashboard") || has(profile, "amostrasCadastros");
    const visible = new Map<string, any>();
    const add = (items: any[]) => items.forEach(item => visible.set(String(item.id), item));
    if (canSeeAll) add(records);
    else {
      if (has(profile, "amostrasFila") || has(profile, "amostrasResultado")) {
        add(records.filter((item: any) => ["aguardando", "em processo"].includes(item.status)));
      }
      if (has(profile, "amostrasPainel")) {
        add(records.filter((item: any) => ["liberado", "em processo", "reprovado"].includes(item.status)));
      }
      if (has(profile, "amostrasCanceladas")) {
        add(records.filter((item: any) => item.status === "cancelado"));
      }
      if (has(profile, "amostrasNova") && !has(profile, "amostrasFila") && !has(profile, "amostrasResultado") && !has(profile, "amostrasPainel")) {
        const recent = records.slice().sort((a: any, b: any) => String(b.criadoEm ?? "").localeCompare(String(a.criadoEm ?? ""))).slice(0, 8);
        add(recent.map((item: any) => ({ ...item, resultados: {} })));
      }
    }
    const canSeeDeleted = admin || has(profile, "amostrasCanceladas") || has(profile, "amostrasDashboard");
    out.amostrasLaboratorio = {
      catalogos: lab.catalogos ?? out.amostrasLaboratorio.catalogos,
      amostras: [...visible.values()],
      excluidos: canSeeDeleted && Array.isArray(lab.excluidos) ? lab.excluidos : [],
    };
  }
  return out;
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

function canEditItem(profile: Profile, key: string, oldRow: any, nextRow: any): boolean {
  if (isAdmin(profile)) return true;
  if (key === "clientes") return has(profile, "clientes");
  if (key === "familias") return has(profile, "familias");
  if (key === "graxas") return has(profile, "graxas");
  if (key === "atividades") return has(profile, "gestaoPessoas") || has(profile, "calendario");
  if (key === "kaizenSugestoes") {
    if (has(profile, "kaizenAvaliar")) return true;
    if (!has(profile, "kaizenSugerir")) return false;
    const owner = oldRow?.autorId ?? oldRow?.criadoPor ?? oldRow?.solicitanteId;
    if (oldRow) {
      if (owner !== profile.app_user_id || !nextRow) return false;
      return ["status", "avaliacao", "avaliadorId", "avaliadoPor", "motivoReprovacao"].every(key => same(oldRow[key], nextRow[key]));
    }
    if (nextRow) {
      nextRow.autorId = profile.app_user_id;
      return true;
    }
    return false;
  }
  if (key === "kaizenProjetos") return has(profile, "kaizenProjetos") && (oldRow?.liderId === profile.app_user_id || nextRow?.liderId === profile.app_user_id);
  if (key === "projetosGestao") {
    if (!has(profile, "projetosPainel")) return false;
    if (oldRow && !nextRow) return false;
    if (profile.role === "gestor_projetos") return true;
    if (oldRow) return oldRow.liderId === profile.app_user_id && !!nextRow && nextRow.liderId === oldRow.liderId;
    if (nextRow) {
      nextRow.liderId = profile.app_user_id;
      nextRow.criadoPorId = profile.app_user_id;
      nextRow.lider = profile.full_name;
      nextRow.criadoPor = profile.full_name;
      return true;
    }
    return false;
  }
  if (key === "plantasProjetos") return has(profile, "projetosCadastros");
  if (key === "auditoriaProjetos") {
    if (oldRow) return false;
    if (!has(profile, "projetosAuditoria") && !has(profile, "projetosPainel")) return false;
    if (profile.role === "gestor_projetos" && has(profile, "projetosPainel")) return true;
    const projectId = String(nextRow?.projetoId ?? oldRow?.projetoId ?? "");
    return !projectId || has(profile, "projetosCadastros") || has(profile, "projetosPainel");
  }
  if (key === "documents" || key === "departments" || key === "types") return has(profile, "procedimentosGerenciar");
  if (key === "s5sSetores" || key === "s5sChecklists") return has(profile, "s5sCadastros");
  if (key === "s5sAuditorias") {
    if (oldRow) return has(profile, "s5sAdminAuditorias");
    return has(profile, "s5sAuditoria");
  }
  if (key === "amostrasCatalogos") return has(profile, "amostrasCadastros");
  if (key === "amostras") {
    if (!oldRow) return has(profile, "amostrasNova");
    if (!nextRow) return has(profile, "amostrasDashboard");
    if (has(profile, "amostrasDashboard")) return true;
    if (!has(profile, "amostrasFila") && !has(profile, "amostrasResultado")) return false;
    const immutable = ["id", "op", "clienteId", "produtoId", "operadorId", "reatorId", "criadoEm"];
    return immutable.every(field => same(oldRow[field], nextRow[field]));
  }
  if (key === "amostrasExcluidos") return has(profile, "amostrasDashboard");
  return false;
}

function mergeArray(original: any[], base: any[], next: any[], key: string, profile: Profile): any[] {
  const result = Array.isArray(original) ? structuredClone(original) : [];
  const baseRows = Array.isArray(base) ? base : [], nextRows = Array.isArray(next) ? next : [];
  const baseById = new Map(baseRows.map(row => [String(row?.id), row]));
  const nextById = new Map(nextRows.map(row => [String(row?.id), row]));
  const resultById = new Map(result.map((row, i) => [String(row?.id), i]));
  for (const [id, before] of baseById) {
    const after = nextById.get(id);
    if (same(before, after)) continue;
    const originalIndex = resultById.get(id);
    const oldRow = originalIndex === undefined ? before : result[originalIndex];
    if (!canEditItem(profile, key, oldRow, after)) throw new Error("Sem permissão para alterar este registro.");
    if (after === undefined) {
      if (originalIndex !== undefined) result.splice(originalIndex, 1);
    } else if (originalIndex !== undefined) result[originalIndex] = after;
  }
  for (const [id, after] of nextById) {
    if (baseById.has(id)) continue;
    if (!canEditItem(profile, key, null, after)) throw new Error("Sem permissão para criar este registro.");
    result.push(after);
  }
  return result;
}

function mergeProcedures(original: any, base: any, next: any, profile: Profile) {
  const out = structuredClone(original ?? { departments: [], types: [], documents: [] });
  const allowed = isAdmin(profile) || has(profile, "procedimentosGerenciar");
  for (const key of ["departments", "types", "documents"]) {
    const before = base?.[key] ?? [], after = next?.[key] ?? [];
    if (!same(before, after)) {
      if (!allowed) throw new Error("Somente administradores ou gestores de procedimentos podem alterar cadastros.");
      out[key] = mergeArray(out[key], before, after, key, profile);
    }
  }
  return out;
}

function mergeS5(original: any, base: any, next: any, profile: Profile) {
  const out = structuredClone(original ?? { setores: [], checklists: [], auditorias: [] });
  const s5 = (key: "setores" | "checklists" | "auditorias", permissionKey: string) => {
    const before = base?.[key] ?? [], after = next?.[key] ?? [];
    if (!same(before, after)) out[key] = mergeArray(out[key], before, after, permissionKey, profile);
  };
  s5("setores", "s5Setores");
  s5("checklists", "s5Checklists");
  s5("auditorias", "s5Auditorias");
  return out;
}

function mergeAmostras(original: any, base: any, next: any, profile: Profile) {
  const defaults = emptyData().amostrasLaboratorio;
  const out = structuredClone(original ?? defaults);
  const beforeCatalogs = base?.catalogos ?? defaults.catalogos;
  const nextCatalogs = next?.catalogos ?? beforeCatalogs;
  out.catalogos ??= structuredClone(defaults.catalogos);
  for (const key of ["clientes", "produtos", "operadores", "analistas", "reatores", "analises"]) {
    const before = beforeCatalogs[key] ?? [], after = nextCatalogs[key] ?? [];
    if (!same(before, after)) out.catalogos[key] = mergeArray(out.catalogos[key] ?? [], before, after, "amostrasCatalogos", profile);
  }
  if (!same(base?.amostras ?? [], next?.amostras ?? [])) {
    out.amostras = mergeArray(out.amostras ?? [], base?.amostras ?? [], next?.amostras ?? [], "amostras", profile);
  }
  if (!same(base?.excluidos ?? [], next?.excluidos ?? [])) {
    out.excluidos = mergeArray(out.excluidos ?? [], base?.excluidos ?? [], next?.excluidos ?? [], "amostrasExcluidos", profile);
  }
  validateAmostras(out);
  return out;
}

function validateProjectModule(data: Record<string, any>) {
  const plants = data.plantasProjetos ?? [], projects = data.projetosGestao ?? [], audits = data.auditoriaProjetos ?? [];
  if (!Array.isArray(plants) || !Array.isArray(projects) || !Array.isArray(audits)) throw new Error("Dados do módulo Projetos inválidos.");
  const plantIds = new Set<string>(), plantNames = new Set<string>(), plantCodes = new Set<string>();
  for (const plant of plants) {
    const id = String(plant?.id ?? "").trim(), name = String(plant?.nome ?? "").trim();
    const code = String(plant?.codigo ?? "").trim().toUpperCase();
    if (!id || !name || !/^[A-Z0-9-]{1,12}$/.test(code) || plantIds.has(id) || plantNames.has(name.toLocaleLowerCase("pt-BR")) || plantCodes.has(code)) {
      throw new Error("Revise os cadastros de plantas: nome e código devem ser válidos e únicos.");
    }
    plantIds.add(id); plantNames.add(name.toLocaleLowerCase("pt-BR")); plantCodes.add(code);
  }
  const projectIds = new Set<string>(), codes = new Set<string>(), capexCodes = new Set<string>();
  for (const project of projects) {
    const id = String(project?.id ?? "").trim(), name = String(project?.nome ?? "").trim();
    const plantId = String(project?.plantaId ?? ""), code = String(project?.codigo ?? "").trim().toUpperCase();
    const capexCode = String(project?.capexCodigo ?? "").trim().toUpperCase();
    const capex = Number(project?.capexInicial), leader = String(project?.liderId ?? "").trim();
    if (!id || !name || !leader || !plantIds.has(plantId) || !code || !capexCode || !Number.isFinite(capex) || capex <= 0 || projectIds.has(id) || codes.has(code) || capexCodes.has(capexCode)) {
      throw new Error("Projeto inválido: nome, líder, planta, código CAPEX e valor liberado são obrigatórios e únicos.");
    }
    projectIds.add(id); codes.add(code); capexCodes.add(capexCode);
    for (const additional of project.adicionais ?? []) {
      if (!String(additional?.motivo ?? "").trim() || !Number.isFinite(Number(additional?.valor)) || Number(additional.valor) <= 0) throw new Error("Adicional de CAPEX precisa de valor e justificativa.");
    }
    for (const cost of project.custos ?? []) {
      if (!String(cost?.id ?? "").trim() || !["orcamento", "pedido", "nf"].includes(String(cost?.tipo)) || !String(cost?.descricao ?? "").trim() || !String(cost?.fornecedor ?? "").trim() || !Number.isFinite(Number(cost?.valor)) || Number(cost.valor) <= 0) {
        throw new Error("Revise os custos: tipo, descrição, fornecedor e valor são obrigatórios.");
      }
      if (["pedido", "nf"].includes(String(cost.tipo)) && !String(cost.documento ?? "").trim()) {
        throw new Error(cost.tipo === "pedido" ? "Informe o número do pedido." : "Informe o número da NF.");
      }
    }
  }
  const categories = new Set(["movimentacao", "inclusao", "edicao", "exclusao"]);
  const auditIds = new Set<string>();
  for (const audit of audits) {
    const id = String(audit?.id ?? "");
    if (!id || auditIds.has(id) || !categories.has(String(audit?.categoria)) || !String(audit?.acao ?? "").trim() || !String(audit?.usuarioId ?? "").trim()) {
      throw new Error("Registro de auditoria de projetos inválido.");
    }
    auditIds.add(id);
  }
}

function validateAmostras(lab: any) {
  const catalog = lab?.catalogos ?? {};
  const lists = ["clientes", "produtos", "operadores", "analistas", "reatores", "analises"];
  for (const key of lists) {
    const rows = catalog[key];
    if (!Array.isArray(rows)) throw new Error("Cadastros do módulo Amostras inválidos.");
    const ids = new Set<string>(), names = new Set<string>();
    for (const row of rows) {
      const id = String(row?.id ?? "").trim(), name = String(row?.nome ?? "").trim();
      if (!id || !name || name.length > 100 || ids.has(id)) throw new Error("Revise os cadastros do módulo Amostras.");
      ids.add(id);
      const normalized = key === "produtos"
        ? `${name.toLocaleLowerCase("pt-BR")}::${String(row.clienteId ?? "")}`
        : name.toLocaleLowerCase("pt-BR");
      if (names.has(normalized)) throw new Error("Não é permitido repetir nomes no mesmo cadastro.");
      names.add(normalized);
    }
  }
  const analysisNames = new Set((catalog.analises ?? []).map((row: any) => String(row.nome).trim().toLocaleUpperCase("pt-BR")));
  if (!analysisNames.has("PNT") || !analysisNames.has("PT")) throw new Error("PNT e PT são análises padrão obrigatórias do sistema.");
  const byId = (key: string) => new Map((catalog[key] ?? []).map((row: any) => [String(row.id), row]));
  const customers = byId("clientes"), products = byId("produtos"), operators = byId("operadores"), analysts = byId("analistas"), reactors = byId("reatores"), analyses = byId("analises");
  for (const product of catalog.produtos ?? []) if (!customers.has(String(product.clienteId ?? ""))) throw new Error("Cada produto deve estar vinculado a um cliente cadastrado.");
  if (!Array.isArray(lab.amostras) || !Array.isArray(lab.excluidos)) throw new Error("Histórico do módulo Amostras inválido.");
  const allowedStatuses = new Set(["aguardando", "em processo", "liberado", "reprovado", "cancelado"]);
  const seenIds = new Set<string>();
  for (const sample of lab.amostras) {
    const id = String(sample?.id ?? "");
    if (!id || seenIds.has(id) || !String(sample.op ?? "").trim() || String(sample.op).length > 80) throw new Error("Informe uma OP válida e única para cada amostra.");
    seenIds.add(id);
    if (!customers.has(String(sample.clienteId ?? "")) || !operators.has(String(sample.operadorId ?? "")) || !reactors.has(String(sample.reatorId ?? ""))) throw new Error("A amostra precisa ter cliente, operador e reator cadastrados.");
    const product = products.get(String(sample.produtoId ?? "")) as any;
    if (!product || product.clienteId !== sample.clienteId) throw new Error("Selecione um produto vinculado ao cliente da amostra.");
    if (!allowedStatuses.has(String(sample.status))) throw new Error("Status de amostra inválido.");
    if (!Array.isArray(sample.analisesIds) || sample.analisesIds.some((analysisId: unknown) => !analyses.has(String(analysisId)))) throw new Error("Amostras devem referenciar tipos de análise cadastrados.");
    if (sample.analistaId && !analysts.has(String(sample.analistaId))) throw new Error("Analista não encontrado no cadastro.");
    if (!sample.resultados || typeof sample.resultados !== "object" || Array.isArray(sample.resultados)) throw new Error("Resultados de análise inválidos.");
    for (const [analysisId, value] of Object.entries(sample.resultados)) {
      if (!analyses.has(String(analysisId)) || typeof value !== "string" || value.length > 2000) throw new Error("Resultado inválido ou associado a uma análise não cadastrada.");
    }
    if (sample.status === "cancelado" && !String(sample.cancelamento?.motivo ?? "").trim()) throw new Error("Informe o motivo obrigatório do cancelamento.");
  }
}

function mergeState(original: Record<string, any>, next: Record<string, any>, profile: Profile, allProfiles: Profile[]) {
  const base = visibleData(original, profile, allProfiles), merged = structuredClone(original);
  for (const key of ["clientes", "familias", "graxas", "atividades", "kaizenSugestoes", "kaizenProjetos"]) {
    if (!same(base[key], next?.[key])) merged[key] = mergeArray(original[key] ?? [], base[key] ?? [], next?.[key] ?? [], key, profile);
  }
  for (const key of ["projetosGestao", "plantasProjetos", "auditoriaProjetos"]) {
    if (!same(base[key] ?? [], next?.[key] ?? [])) {
      if (key === "projetosGestao") {
        const priorIds = new Set((base[key] ?? []).map((row: any) => String(row.id)));
        const originalById = new Map((original.projetosGestao ?? []).map((row: any) => [String(row.id), row]));
        const nextSequenceByPlant = new Map<string, number>();
        for (const existingProject of original.projetosGestao ?? []) {
          const existingPlant = (original.plantasProjetos ?? []).find((row: any) => String(row.id) === String(existingProject.plantaId));
          if (!existingPlant) continue;
          const prefix = `${String(existingPlant.codigo).toUpperCase()}/`;
          const current = String(existingProject.codigo ?? "");
          const suffix = current.startsWith(prefix) ? Number(current.slice(prefix.length)) : 0;
          nextSequenceByPlant.set(String(existingPlant.id), Math.max(nextSequenceByPlant.get(String(existingPlant.id)) ?? 0, Number.isFinite(suffix) ? suffix : 0));
        }
        for (const project of next?.[key] ?? []) {
          const originalProject = originalById.get(String(project.id)) as any;
          if (priorIds.has(String(project.id))) {
            const priorCosts = new Map((originalProject?.custos ?? []).map((cost: any) => [String(cost.id), cost]));
            for (const cost of project.custos ?? []) {
              const prior = priorCosts.get(String(cost.id)) as any;
              if (prior?.tipo === "orcamento" && cost.tipo === "pedido" && !String(cost.documento ?? "").trim()) throw new Error("Informe o número do pedido antes de converter o orçamento.");
              if (prior?.tipo === "pedido" && cost.tipo === "nf" && !String(cost.documento ?? "").trim()) throw new Error("Informe o número da NF antes de converter o pedido.");
            }
            continue;
          }
          const plant = (original.plantasProjetos ?? []).find((row: any) => String(row.id) === String(project.plantaId));
          if (!plant) throw new Error("Selecione uma planta cadastrada para o projeto.");
          const prefix = `${String(plant.codigo).toUpperCase()}/`;
          const nextSequence = (nextSequenceByPlant.get(String(plant.id)) ?? 0) + 1;
          nextSequenceByPlant.set(String(plant.id), nextSequence);
          project.codigo = prefix + String(nextSequence).padStart(4, "0");
          project.liderId = profile.app_user_id;
          project.criadoPorId = profile.app_user_id;
          project.lider = profile.full_name;
          project.criadoPor = profile.full_name;
        }
      }
      if (key === "auditoriaProjetos" && !isAdmin(profile)) {
        const beforeRows = new Map((base[key] ?? []).map((row: any) => [String(row.id), row]));
        const projects = new Map((original.projetosGestao ?? []).map((row: any) => [String(row.id), row]));
        for (const row of next?.[key] ?? []) {
          if (same(beforeRows.get(String(row.id)), row)) continue;
          const projectId = String(row.projetoId ?? "");
          const project = projects.get(projectId) as any;
          const manager = profile.role === "gestor_projetos" && has(profile, "projetosPainel");
          if (projectId && !manager && project?.liderId !== profile.app_user_id) throw new Error("Sem permissão para registrar movimentações neste projeto.");
          if (!projectId && !has(profile, "projetosCadastros")) throw new Error("Sem permissão para registrar movimentações de cadastros.");
        }
      }
      const rows = mergeArray(original[key] ?? [], base[key] ?? [], next?.[key] ?? [], key, profile);
      if (key === "auditoriaProjetos") {
        const beforeIds = new Set((original[key] ?? []).map((row: any) => String(row.id)));
        for (const row of rows) if (!beforeIds.has(String(row.id))) {
          row.usuarioId = profile.app_user_id;
          row.usuarioNome = profile.full_name;
          row.dataHora = new Date().toISOString();
        }
      }
      merged[key] = rows;
    }
  }
  for (const key of ["kaizenDepartamentos", "kaizenSugestaoSeq", "projetoGestaoSeq"]) {
    if (!same(base[key] ?? (Array.isArray(original[key]) ? [] : 0), next?.[key] ?? (Array.isArray(original[key]) ? [] : 0))) {
      if (!isAdmin(profile)) throw new Error("Somente administradores podem alterar configurações sequenciais do sistema.");
      merged[key] = next[key];
    }
  }
  validateProjectModule(merged);
  if (!same(base.procedures, next?.procedures)) merged.procedures = mergeProcedures(original.procedures, base.procedures, next.procedures, profile);
  if (!same(base.auditorias5s, next?.auditorias5s)) merged.auditorias5s = mergeS5(original.auditorias5s, base.auditorias5s, next.auditorias5s, profile);
  if (!same(base.amostrasLaboratorio, next?.amostrasLaboratorio)) {
    merged.amostrasLaboratorio = mergeAmostras(original.amostrasLaboratorio, base.amostrasLaboratorio, next?.amostrasLaboratorio, profile);
  }
  if (!same(base.kaizenSeq, next?.kaizenSeq)) {
    if (!isAdmin(profile)) throw new Error("Somente administradores podem alterar a sequência de projetos.");
    merged.kaizenSeq = Number(next.kaizenSeq) || 0;
  }
  if (!same(base.usuarios, next?.usuarios)) throw new Error("Use a administração de usuários para alterar contas.");
  return merged;
}

async function readState() {
  const { data, error } = await sb.from("smp_state").select("data,version").eq("id", 1).single();
  if (error) throw error;
  return data as { data: Record<string, any>; version: number };
}

async function listProfiles(): Promise<Profile[]> {
  const { data, error } = await sb.from("smp_profiles").select("*").order("created_at");
  if (error) throw error;
  return (data ?? []) as Profile[];
}

async function bootstrap(req: Request, body: any): Promise<Response> {
  const token = String(body?.activationCode ?? "");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const received = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  if (!BOOTSTRAP_SHA256 || received.length !== BOOTSTRAP_SHA256.length) return fail(req, 403, "Código de ativação inválido.");
  let diff = 0;
  for (let i = 0; i < BOOTSTRAP_SHA256.length; i++) diff |= received.charCodeAt(i) ^ BOOTSTRAP_SHA256.charCodeAt(i);
  if (diff !== 0) return fail(req, 403, "Código de ativação inválido.");
  const { error: claimError } = await sb.from("smp_bootstrap_claim").insert({ id: 1 });
  if (claimError) return fail(req, 409, "A configuração inicial já foi iniciada ou concluída.");
  const { count, error: countError } = await sb.from("smp_profiles").select("auth_user_id", { count: "exact", head: true });
  if (countError) { await sb.from("smp_bootstrap_claim").delete().eq("id", 1); return fail(req, 500, "Não foi possível verificar a configuração inicial."); }
  if ((count ?? 0) > 0) { await sb.from("smp_bootstrap_claim").delete().eq("id", 1); return fail(req, 409, "O administrador inicial já foi configurado."); }
  let login: string;
  try { login = normalizeLogin(body?.login); } catch (error) { await sb.from("smp_bootstrap_claim").delete().eq("id", 1); return fail(req, 422, (error as Error).message); }
  const name = String(body?.name ?? "").trim().slice(0, 120), password = String(body?.password ?? "");
  if (!name || password.length < 12 || password.length > 128) { await sb.from("smp_bootstrap_claim").delete().eq("id", 1); return fail(req, 422, "Informe o nome e uma senha de pelo menos 12 caracteres."); }
  const { data: created, error: createError } = await sb.auth.admin.createUser({
    email: authEmail(login), password, email_confirm: true, user_metadata: { app: "smp-pax-oficial" },
  });
  if (createError || !created.user) { await sb.from("smp_bootstrap_claim").delete().eq("id", 1); return fail(req, 409, createError?.message ?? "Não foi possível criar a conta."); }
  const profile: Profile = {
    auth_user_id: created.user.id, app_user_id: "user_" + crypto.randomUUID(),
    login, full_name: name, role: "admin", active: true, permissions: {},
  };
  const { error: profileError } = await sb.from("smp_profiles").insert(profile);
  if (profileError) {
    await sb.auth.admin.deleteUser(created.user.id);
    await sb.from("smp_bootstrap_claim").delete().eq("id", 1);
    return fail(req, 500, "Não foi possível concluir a configuração inicial.");
  }
  await sb.from("smp_bootstrap_claim").update({ claimed_by: created.user.id }).eq("id", 1);
  await sb.from("smp_state").update({ updated_by: created.user.id, updated_at: new Date().toISOString() }).eq("id", 1);
  await sb.from("smp_audit_log").insert({ actor: created.user.id, action: "bootstrap_admin", subject: profile.app_user_id });
  return json(req, { ok: true, login });
}

async function handleUserAction(req: Request, action: string, body: any, admin: Profile, authUserId: string): Promise<Response> {
  if (!isAdmin(admin)) return fail(req, 403, "Somente administradores podem gerenciar usuários.");
  if (action === "users-list") {
    const profiles = await listProfiles();
    return json(req, { users: profiles.map(appProfile) });
  }
  let login: string;
  try { login = normalizeLogin(body?.login); } catch (error) { return fail(req, 422, (error as Error).message); }
  const existing = await sb.from("smp_profiles").select("*").eq("app_user_id", String(body?.id ?? "")).maybeSingle();
  if (existing.error) return fail(req, 500, "Não foi possível localizar o usuário.");
  const old = existing.data as Profile | null;
  const name = String(body?.nome ?? "").trim().slice(0, 120);
  const role: Profile["role"] = body?.papel === "admin" ? "admin" : body?.papel === "gestor_projetos" ? "gestor_projetos" : "user";
  const permissions = body?.permissoes && typeof body.permissoes === "object" ? body.permissoes : {};
  const password = String(body?.senha ?? "");
  if (!name) return fail(req, 422, "Informe o nome do usuário.");
  const duplicate = await sb.from("smp_profiles").select("auth_user_id").eq("login", login).neq("app_user_id", old?.app_user_id ?? "").maybeSingle();
  if (duplicate.data) return fail(req, 409, "Este usuário já existe.");
  if (!old && password.length < 12) return fail(req, 422, "Use uma senha com pelo menos 12 caracteres.");
  if (password && password.length < 12) return fail(req, 422, "Use uma senha com pelo menos 12 caracteres.");
  if (!old) {
    const { data, error } = await sb.auth.admin.createUser({ email: authEmail(login), password, email_confirm: true, user_metadata: { app: "smp-pax-oficial" } });
    if (error || !data.user) return fail(req, 409, error?.message ?? "Não foi possível criar o usuário.");
    const profile: Profile = { auth_user_id: data.user.id, app_user_id: "user_" + crypto.randomUUID(), login, full_name: name, role, active: true, permissions };
    const { error: insertError } = await sb.from("smp_profiles").insert(profile);
    if (insertError) { await sb.auth.admin.deleteUser(data.user.id); return fail(req, 500, "Não foi possível salvar as permissões do usuário."); }
    await sb.from("smp_audit_log").insert({ actor: authUserId, action: "user_created", subject: profile.app_user_id });
  } else {
    if (old.auth_user_id === authUserId && old.role === "admin" && role !== "admin") return fail(req, 409, "Não é possível rebaixar a própria conta.");
    if (old.role === "admin" && role !== "admin") {
      const { count } = await sb.from("smp_profiles").select("auth_user_id", { count: "exact", head: true }).eq("role", "admin").eq("active", true);
      if ((count ?? 0) <= 1) return fail(req, 409, "Mantenha ao menos um administrador.");
    }
    const update: Record<string, unknown> = { login, full_name: name, role, active: body?.ativo !== false, permissions, updated_at: new Date().toISOString() };
    if (login !== old.login || password) {
      const { error } = await sb.auth.admin.updateUserById(old.auth_user_id, {
        ...(login !== old.login ? { email: authEmail(login) } : {}),
        ...(password ? { password } : {}),
        ...(login !== old.login ? { email_confirm: true } : {}),
      });
      if (error) return fail(req, 409, error.message);
    } else if (password) {
      const { error } = await sb.auth.admin.updateUserById(old.auth_user_id, { password });
      if (error) return fail(req, 409, error.message);
    }
    const { error } = await sb.from("smp_profiles").update(update).eq("auth_user_id", old.auth_user_id);
    if (error) return fail(req, 500, "Não foi possível atualizar o usuário.");
    await sb.from("smp_audit_log").insert({ actor: authUserId, action: "user_updated", subject: old.app_user_id });
  }
  const profiles = await listProfiles();
  const { data: stateRow } = await sb.from("smp_state").select("data").eq("id", 1).single();
  const newState = { ...(stateRow?.data ?? emptyData()), usuarios: profiles.map(appProfile) };
  await sb.from("smp_state").update({ data: newState, version: (await readState()).version + 1, updated_by: authUserId, updated_at: new Date().toISOString() }).eq("id", 1);
  return json(req, { users: profiles.map(appProfile) });
}

async function cancelProjectCost(req: Request, body: any, profile: Profile, userId: string): Promise<Response> {
  const projectId = String(body?.projectId ?? "").trim();
  const costId = String(body?.costId ?? "").trim();
  const password = String(body?.password ?? "");
  if (!projectId || !costId || !password) return fail(req, 422, "Informe a senha e selecione o custo.");
  if (!has(profile, "projetosPainel")) return fail(req, 403, "Sem permissão para cancelar custos de projetos.");

  const { data: auth, error: authError } = await sb.auth.signInWithPassword({
    email: authEmail(profile.login),
    password,
  });
  if (authError || auth.user?.id !== userId) return fail(req, 403, "Senha incorreta. Confira a senha da sua conta.");

  const state = await readState();
  const projects = structuredClone(state.data.projetosGestao ?? []);
  const project = projects.find((row: any) => String(row.id) === projectId);
  if (!project) return fail(req, 404, "Projeto não encontrado.");
  const manager = profile.role === "gestor_projetos";
  if (!isAdmin(profile) && !manager && project.liderId !== profile.app_user_id) {
    return fail(req, 403, "Somente o líder do projeto, um gestor ou o administrador pode cancelar este custo.");
  }
  const cost = (project.custos ?? []).find((row: any) => String(row.id) === costId);
  if (!cost) return fail(req, 404, "Custo não encontrado.");
  if (cost.status === "cancelado") return fail(req, 409, "Este custo já está cancelado.");

  const now = new Date().toISOString();
  cost.status = "cancelado";
  cost.canceladoEm = now;
  cost.canceladoPor = profile.full_name;
  const audit = {
    id: "pg-audit-" + crypto.randomUUID(),
    projetoId: project.id,
    projetoCodigo: project.codigo,
    projetoNome: project.nome,
    categoria: "exclusao",
    acao: "Cancelamento de custo",
    detalhes: `${String(cost.descricao ?? "Custo")} · ${String(cost.tipo ?? "")} · ${String(cost.valor ?? "")}`,
    usuarioId: profile.app_user_id,
    usuarioNome: profile.full_name,
    dataHora: now,
  };
  const merged = { ...state.data, projetosGestao: projects, auditoriaProjetos: [...(state.data.auditoriaProjetos ?? []), audit] };
  try { validateProjectModule(merged); }
  catch (error) { return fail(req, 422, (error as Error).message); }

  const { data: updated, error } = await sb.from("smp_state")
    .update({ data: merged, version: state.version + 1, updated_by: userId, updated_at: now })
    .eq("id", 1).eq("version", state.version).select("version").maybeSingle();
  if (error) return fail(req, 500, "Não foi possível salvar o cancelamento.");
  if (!updated) return fail(req, 409, "Os dados foram alterados por outro usuário. Atualize a tela e tente novamente.");
  await sb.from("smp_audit_log").insert({ actor: userId, action: "project_cost_cancelled", subject: costId, details: { projectId } });
  return json(req, { data: visibleData(merged, profile, await listProfiles()), version: updated.version, user: appProfile(profile) });
}

async function main(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });
  const url = new URL(req.url), action = url.searchParams.get("action") ?? "";
  if (req.method !== "POST") return fail(req, 405, "Método não permitido.");
  let body: any;
  try {
    const length = Number(req.headers.get("content-length") ?? 0);
    if (length > 18 * 1024 * 1024) return fail(req, 413, "A solicitação excede o limite permitido.");
    body = await req.json();
  } catch { return fail(req, 400, "Corpo JSON inválido."); }
  if (action === "bootstrap-status") {
    const [profiles, claim] = await Promise.all([
      sb.from("smp_profiles").select("auth_user_id", { count: "exact", head: true }),
      sb.from("smp_bootstrap_claim").select("id").eq("id", 1).maybeSingle(),
    ]);
    if (profiles.error || claim.error) return fail(req, 500, "Não foi possível verificar a configuração inicial.");
    return json(req, { required: (profiles.count ?? 0) === 0 && !claim.data });
  }
  if (action === "bootstrap") return await bootstrap(req, body);
  const identity = await requestProfile(req);
  if (!identity) return fail(req, 401, "Sessão inválida ou expirada.");
  const { profile, userId } = identity;
  if (action === "state-load") {
    const [row, profiles] = await Promise.all([readState(), listProfiles()]);
    return json(req, { data: visibleData(row.data, profile, profiles), version: row.version, user: appProfile(profile) });
  }
  if (action === "project-cost-cancel") return await cancelProjectCost(req, body, profile, userId);
  if (action === "state-save") {
    const [row, profiles] = await Promise.all([readState(), listProfiles()]);
    if (Number(body?.version) !== row.version) return fail(req, 409, "Os dados foram alterados por outro usuário. Atualize a tela e tente novamente.");
    let merged: Record<string, any>;
    try { merged = mergeState(row.data, body?.data ?? {}, profile, profiles); }
    catch (error) { return fail(req, 403, (error as Error).message); }
    const { data: updated, error } = await sb.from("smp_state")
      .update({ data: merged, version: row.version + 1, updated_by: userId, updated_at: new Date().toISOString() })
      .eq("id", 1).eq("version", row.version).select("version").maybeSingle();
    if (error) return fail(req, 500, "Não foi possível salvar no servidor.");
    if (!updated) return fail(req, 409, "Os dados foram alterados por outro usuário. Atualize a tela e tente novamente.");
    await sb.from("smp_audit_log").insert({ actor: userId, action: "state_saved", details: { version: updated.version } });
    return json(req, { data: visibleData(merged, profile, profiles), version: updated.version });
  }
  if (action === "users-list" || action === "user-save") return await handleUserAction(req, action, body, profile, userId);
  if (action === "user-delete") {
    if (!isAdmin(profile)) return fail(req, 403, "Somente administradores podem gerenciar usuários.");
    const target = await sb.from("smp_profiles").select("*").eq("app_user_id", String(body?.id ?? "")).maybeSingle();
    if (!target.data) return fail(req, 404, "Usuário não encontrado.");
    if (target.data.auth_user_id === userId) return fail(req, 409, "Não é possível excluir a própria conta.");
    const stateBeforeDelete = await readState();
    if ([...(stateBeforeDelete.data.kaizenProjetos ?? []), ...(stateBeforeDelete.data.projetosGestao ?? [])].some((project: any) => project.liderId === target.data.app_user_id)) {
      return fail(req, 409, "Transfira os projetos liderados por este usuário antes de removê-lo.");
    }
    const { count } = await sb.from("smp_profiles").select("auth_user_id", { count: "exact", head: true }).eq("role", "admin").eq("active", true);
    if (target.data.role === "admin" && (count ?? 0) <= 1) return fail(req, 409, "Mantenha ao menos um administrador.");
    const { error: profileError } = await sb.from("smp_profiles").delete().eq("auth_user_id", target.data.auth_user_id);
    if (profileError) return fail(req, 500, "Não foi possível remover o perfil.");
    const { error } = await sb.auth.admin.deleteUser(target.data.auth_user_id);
    if (error) return fail(req, 500, "Perfil removido; a conta de acesso requer limpeza administrativa.");
    await sb.from("smp_audit_log").insert({ actor: userId, action: "user_deleted", subject: target.data.app_user_id });
    return json(req, { ok: true });
  }
  return fail(req, 404, "Ação não encontrada.");
}

Deno.serve(async req => {
  try { return await main(req); }
  catch (error) {
    console.error("smp-api error", error);
    return json(req, { error: "Erro interno ao processar a solicitação." }, 500);
  }
});
