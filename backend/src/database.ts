import { createClient, type Session, type SupabaseClient, type User } from '@supabase/supabase-js'
import type { ResultadoAnalise } from './analise.js'

export type EstadoSupabase = 'nao-configurado' | 'configurado' | 'incompleto'
export type ItemHistorico = { texto: string; resultado: ResultadoAnalise }
export type Conta = { id: string; email: string; nome: string; role: 'user' | 'admin' }
export type ContaAdmin = Conta & { ativa: boolean; criadaEm: string; ultimoAcesso: string | null }
export type EstadoPublicacao = 'draft' | 'published'
export type PublicacaoEditorial = {
  id: string
  titulo: string
  resumo: string
  categoria: string
  imagem: string | null
  urlFonte: string
  nomeFonte: string
  estado: EstadoPublicacao
  destacada: boolean
  publicadaEm: string | null
}

let client: SupabaseClient | undefined

export function estadoSupabase(): EstadoSupabase {
  const url = process.env.SUPABASE_URL?.trim() ?? ''
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? ''
  if (!url && !key) return 'nao-configurado'
  if (!url || !key) return 'incompleto'
  try {
    const parsed = new URL(url)
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) return 'incompleto'
  } catch {
    return 'incompleto'
  }
  return 'configurado'
}

function getClient(): SupabaseClient | undefined {
  const state = estadoSupabase()
  if (state === 'nao-configurado') return undefined
  if (state === 'incompleto') {
    throw new Error('A configuração do Supabase está incompleta. Define SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no backend/.env.')
  }
  if (!client) {
    client = createClient(
      process.env.SUPABASE_URL!.trim(),
      process.env.SUPABASE_SERVICE_ROLE_KEY!.trim(),
      { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }
    )
  }
  return client
}

function urlAplicacao(): string {
  const valor = process.env.APP_BASE_URL?.trim() || 'http://127.0.0.1:5173'
  try {
    const url = new URL(valor)
    if (url.username || url.password
      || (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname))) {
      throw new Error('APP_BASE_URL deve usar HTTPS, exceto em localhost.')
    }
    return `${url.origin}/`
  } catch (error) {
    throw new Error(error instanceof Error ? error.message : 'APP_BASE_URL inválido.')
  }
}

function novoClienteAuth(flowType: 'implicit' | 'pkce' = 'implicit'): SupabaseClient {
  if (estadoSupabase() !== 'configurado') {
    throw new Error('O Supabase Auth não está configurado.')
  }
  return createClient(
    process.env.SUPABASE_URL!.trim(),
    process.env.SUPABASE_SERVICE_ROLE_KEY!.trim(),
    { auth: { flowType, persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }
  )
}

async function contaDoUtilizador(utilizador: User): Promise<Conta> {
  const supabase = getClient()
  if (!supabase) throw new Error('O Supabase ainda não está configurado.')
  const { data: perfil, error } = await supabase
    .from('profiles')
    .select('display_name, role')
    .eq('id', utilizador.id)
    .single()

  if (error) throw new Error(`Não foi possível carregar o perfil da conta: ${error.message}`)
  if (!utilizador.email || typeof perfil.display_name !== 'string'
    || !['user', 'admin'].includes(perfil.role)) {
    throw new Error('O perfil da conta tem dados inválidos.')
  }
  return {
    id: utilizador.id,
    email: utilizador.email,
    nome: perfil.display_name,
    role: perfil.role
  }
}

export async function registarConta(input: {
  email: string
  password: string
  nome: string
}): Promise<{ conta: Conta | null; session: Session | null }> {
  const supabase = novoClienteAuth()
  const { data, error } = await supabase.auth.signUp({
    email: input.email,
    password: input.password,
    options: { data: { display_name: input.nome } }
  })
  if (error) throw new Error(error.message)
  if (!data.user) throw new Error('O Supabase não devolveu a conta criada.')
  return {
    conta: data.session ? await contaDoUtilizador(data.user) : null,
    session: data.session
  }
}

export async function iniciarSessao(input: {
  email: string
  password: string
}): Promise<{ conta: Conta; session: Session }> {
  const supabase = novoClienteAuth()
  const { data, error } = await supabase.auth.signInWithPassword(input)
  if (error) throw new Error(error.message)
  if (!data.user || !data.session) throw new Error('A conta precisa de confirmar o endereço de correio eletrónico.')
  return {
    conta: await contaDoUtilizador(data.user),
    session: data.session
  }
}

export async function obterConta(accessToken: string): Promise<Conta> {
  const supabase = novoClienteAuth()
  const { data, error } = await supabase.auth.getUser(accessToken)
  if (error) throw error
  if (!data.user) throw new Error('A sessão não corresponde a uma conta válida.')
  return contaDoUtilizador(data.user)
}

export async function renovarSessao(refreshToken: string): Promise<Session | null> {
  const supabase = novoClienteAuth()
  const { data, error } = await supabase.auth.refreshSession({ refresh_token: refreshToken })
  if (error) throw error
  return data.session
}

export async function terminarSessao(accessToken: string, refreshToken: string): Promise<void> {
  const supabase = novoClienteAuth()
  const { error: sessionError } = await supabase.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken
  })
  if (sessionError) throw sessionError
  const { error } = await supabase.auth.signOut()
  if (error) throw error
}

export async function solicitarRecuperacaoPassword(email: string): Promise<void> {
  const supabase = novoClienteAuth('implicit')
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: urlAplicacao() })
  if (error) throw error
}

export async function validarCodigoRecuperacao(email: string, token: string): Promise<{ conta: Conta; session: Session }> {
  const supabase = novoClienteAuth('implicit')
  const { data, error } = await supabase.auth.verifyOtp({ email, token, type: 'recovery' })
  if (error) throw error
  if (!data.user || !data.session) throw new Error('O código não criou uma sessão de recuperação válida.')
  return {
    conta: await contaDoUtilizador(data.user),
    session: data.session
  }
}

export async function validarTokensCallback(input: {
  accessToken: string
  refreshToken: string
}): Promise<{ conta: Conta; session: Session }> {
  const supabase = novoClienteAuth('implicit')
  const { data, error } = await supabase.auth.setSession({
    access_token: input.accessToken,
    refresh_token: input.refreshToken
  })
  if (error) throw error
  if (!data.user || !data.session) throw new Error('O link de e-mail não criou uma sessão válida.')
  return {
    conta: await contaDoUtilizador(data.user),
    session: data.session
  }
}

export async function atualizarPassword(utilizadorId: string, password: string): Promise<void> {
  const supabase = novoClienteAuth()
  const { error } = await supabase.auth.admin.updateUserById(utilizadorId, { password })
  if (error) throw error
}

export async function guardarAnalise(item: {
  visitanteId?: string
  utilizadorId?: string
  texto: string
  resultado: ResultadoAnalise
}): Promise<void> {
  const supabase = getClient()
  if (!supabase) throw new Error('O Supabase ainda não está configurado.')
  if (Boolean(item.visitanteId) === Boolean(item.utilizadorId)) {
    throw new Error('A análise deve pertencer a um visitante ou a uma conta.')
  }

  const { error } = await supabase.from('analysis_records').insert({
    visitor_id: item.visitanteId ?? null,
    user_id: item.utilizadorId ?? null,
    source_text: item.texto,
    result: item.resultado
  })
  if (error) throw new Error(`O Supabase não guardou a análise: ${error.message}`)
}

function isResultadoAnalise(value: unknown): value is ResultadoAnalise {
  if (!value || typeof value !== 'object') return false
  const item = value as Record<string, unknown>
  return typeof item.titulo === 'string'
    && typeof item.categoria === 'string'
    && ['confiavel', 'duvidoso', 'potencialmente-falso', 'inconclusivo'].includes(String(item.estado))
    && typeof item.confianca === 'number'
    && typeof item.explicacao === 'string'
    && Array.isArray(item.evidencias)
    && typeof item.analisadoEm === 'string'
}

export async function listarAnalises(proprietario: { visitanteId?: string; utilizadorId?: string }): Promise<ItemHistorico[]> {
  const supabase = getClient()
  if (!supabase) throw new Error('O Supabase ainda não está configurado.')
  if (Boolean(proprietario.visitanteId) === Boolean(proprietario.utilizadorId)) {
    throw new Error('É necessário indicar um único proprietário para o histórico.')
  }

  let query = supabase
    .from('analysis_records')
    .select('source_text, result')
    .order('created_at', { ascending: false })
    .limit(30)
  query = proprietario.utilizadorId
    ? query.eq('user_id', proprietario.utilizadorId)
    : query.eq('visitor_id', proprietario.visitanteId!)
  const { data, error } = await query

  if (error) throw new Error(`O Supabase não conseguiu ler o histórico: ${error.message}`)
  if (!Array.isArray(data)) throw new Error('O Supabase devolveu um histórico inválido.')

  return data.map((record: { source_text: unknown; result: unknown }) => {
    if (typeof record.source_text !== 'string' || !isResultadoAnalise(record.result)) {
      throw new Error('O Supabase devolveu uma análise num formato inesperado.')
    }
    return { texto: record.source_text, resultado: record.result }
  })
}

export async function apagarAnalises(proprietario: { visitanteId?: string; utilizadorId?: string }): Promise<void> {
  const supabase = getClient()
  if (!supabase) throw new Error('O Supabase ainda não está configurado.')
  if (Boolean(proprietario.visitanteId) === Boolean(proprietario.utilizadorId)) {
    throw new Error('É necessário indicar um único proprietário para apagar o histórico.')
  }

  let query = supabase
    .from('analysis_records')
    .delete()
  query = proprietario.utilizadorId
    ? query.eq('user_id', proprietario.utilizadorId)
    : query.eq('visitor_id', proprietario.visitanteId!)
  const { error } = await query
  if (error) throw new Error(`O Supabase não apagou o histórico: ${error.message}`)
}

export async function estatisticasAdmin(): Promise<{
  utilizadores: number
  analises: number
  noticiasPublicadas: number
}> {
  const supabase = getClient()
  if (!supabase) throw new Error('O Supabase ainda não está configurado.')
  const [utilizadores, analises, noticias] = await Promise.all([
    supabase.from('profiles').select('id', { count: 'exact', head: true }),
    supabase.from('analysis_records').select('id', { count: 'exact', head: true }),
    supabase.from('editorial_posts').select('id', { count: 'exact', head: true }).eq('status', 'published')
  ])
  for (const resultado of [utilizadores, analises, noticias]) {
    if (resultado.error) throw new Error(`Não foi possível carregar as estatísticas: ${resultado.error.message}`)
  }
  return {
    utilizadores: utilizadores.count ?? 0,
    analises: analises.count ?? 0,
    noticiasPublicadas: noticias.count ?? 0
  }
}

export async function listarContasAdmin(): Promise<ContaAdmin[]> {
  const supabase = getClient()
  if (!supabase) throw new Error('O Supabase ainda não está configurado.')
  const [{ data: perfis, error: erroPerfis }, { data: utilizadores, error: erroUtilizadores }] = await Promise.all([
    supabase.from('profiles').select('id, display_name, role').order('created_at', { ascending: false }),
    supabase.auth.admin.listUsers({ page: 1, perPage: 1000 })
  ])
  if (erroPerfis) throw new Error(`Não foi possível carregar os perfis: ${erroPerfis.message}`)
  if (erroUtilizadores) throw new Error(`Não foi possível carregar as contas: ${erroUtilizadores.message}`)

  const utilizadoresPorId = new Map(utilizadores.users.map(utilizador => [utilizador.id, utilizador]))
  return perfis.flatMap(perfil => {
    const utilizador = utilizadoresPorId.get(perfil.id)
    if (!utilizador?.email || !['user', 'admin'].includes(perfil.role)) return []
    return [{
      id: perfil.id,
      email: utilizador.email,
      nome: perfil.display_name,
      role: perfil.role as Conta['role'],
      ativa: !utilizador.banned_until || Date.parse(utilizador.banned_until) <= Date.now(),
      criadaEm: utilizador.created_at,
      ultimoAcesso: utilizador.last_sign_in_at ?? null
    }]
  })
}

export async function atualizarRoleAdmin(id: string, role: Conta['role']): Promise<void> {
  const supabase = getClient()
  if (!supabase) throw new Error('O Supabase ainda não está configurado.')
  const { error } = await supabase.from('profiles').update({ role }).eq('id', id)
  if (error) throw new Error(`Não foi possível atualizar a função da conta: ${error.message}`)
}

export async function atualizarEstadoContaAdmin(id: string, ativa: boolean): Promise<void> {
  const supabase = getClient()
  if (!supabase) throw new Error('O Supabase ainda não está configurado.')
  const { error } = await supabase.auth.admin.updateUserById(id, {
    ban_duration: ativa ? 'none' : '876000h'
  })
  if (error) throw new Error(`Não foi possível atualizar o estado da conta: ${error.message}`)
}

function mapearPublicacao(record: Record<string, unknown>): PublicacaoEditorial {
  if (typeof record.id !== 'string'
    || typeof record.title !== 'string'
    || typeof record.summary !== 'string'
    || typeof record.category !== 'string'
    || (record.image_url !== null && typeof record.image_url !== 'string')
    || typeof record.source_url !== 'string'
    || typeof record.source_name !== 'string'
    || !['draft', 'published'].includes(String(record.status))
    || typeof record.featured !== 'boolean'
    || (record.published_at !== null && typeof record.published_at !== 'string')) {
    throw new Error('O Supabase devolveu uma publicação editorial num formato inválido.')
  }
  return {
    id: record.id,
    titulo: record.title,
    resumo: record.summary,
    categoria: record.category,
    imagem: record.image_url,
    urlFonte: record.source_url,
    nomeFonte: record.source_name,
    estado: record.status as EstadoPublicacao,
    destacada: record.featured,
    publicadaEm: record.published_at
  }
}

export async function listarPublicacoesAdmin(): Promise<PublicacaoEditorial[]> {
  const supabase = getClient()
  if (!supabase) throw new Error('O Supabase ainda não está configurado.')
  const { data, error } = await supabase
    .from('editorial_posts')
    .select('id, title, summary, category, image_url, source_url, source_name, status, featured, published_at')
    .order('created_at', { ascending: false })
    .limit(200)
  if (error) throw new Error(`Não foi possível carregar as publicações editoriais: ${error.message}`)
  if (!Array.isArray(data)) throw new Error('O Supabase devolveu publicações num formato inválido.')
  return data.map((record: Record<string, unknown>) => mapearPublicacao(record))
}

export async function listarPublicacoesPublicadas(): Promise<PublicacaoEditorial[]> {
  const supabase = getClient()
  if (!supabase) return []
  const { data, error } = await supabase
    .from('editorial_posts')
    .select('id, title, summary, category, image_url, source_url, source_name, status, featured, published_at')
    .eq('status', 'published')
    .order('featured', { ascending: false })
    .order('published_at', { ascending: false })
    .limit(80)
  if (error) throw new Error(`Não foi possível carregar as notícias editoriais: ${error.message}`)
  if (!Array.isArray(data)) throw new Error('O Supabase devolveu notícias editoriais num formato inválido.')
  return data.map((record: Record<string, unknown>) => mapearPublicacao(record))
}

export async function guardarPublicacaoAdmin(input: {
  titulo: string
  resumo: string
  categoria: string
  imagem: string | null
  urlFonte: string
  nomeFonte: string
  estado: EstadoPublicacao
  destacada: boolean
  utilizadorId: string
}): Promise<void> {
  const supabase = getClient()
  if (!supabase) throw new Error('O Supabase ainda não está configurado.')
  const publicadaEm = input.estado === 'published' ? new Date().toISOString() : null
  const { error } = await supabase.from('editorial_posts').insert({
    title: input.titulo,
    summary: input.resumo,
    category: input.categoria,
    image_url: input.imagem,
    source_url: input.urlFonte,
    source_name: input.nomeFonte,
    status: input.estado,
    featured: input.destacada,
    published_at: publicadaEm,
    created_by: input.utilizadorId
  })
  if (error) throw new Error(`Não foi possível guardar a publicação: ${error.message}`)
}

export async function atualizarPublicacaoAdmin(id: string, input: {
  titulo: string
  resumo: string
  categoria: string
  imagem: string | null
  urlFonte: string
  nomeFonte: string
  estado: EstadoPublicacao
  destacada: boolean
}): Promise<void> {
  const supabase = getClient()
  if (!supabase) throw new Error('O Supabase ainda não está configurado.')
  const { error } = await supabase.from('editorial_posts').update({
    title: input.titulo,
    summary: input.resumo,
    category: input.categoria,
    image_url: input.imagem,
    source_url: input.urlFonte,
    source_name: input.nomeFonte,
    status: input.estado,
    featured: input.destacada,
    published_at: input.estado === 'published' ? new Date().toISOString() : null,
    updated_at: new Date().toISOString()
  }).eq('id', id)
  if (error) throw new Error(`Não foi possível atualizar a publicação: ${error.message}`)
}

export async function apagarPublicacaoAdmin(id: string): Promise<void> {
  const supabase = getClient()
  if (!supabase) throw new Error('O Supabase ainda não está configurado.')
  const { error } = await supabase.from('editorial_posts').delete().eq('id', id)
  if (error) throw new Error(`Não foi possível apagar a publicação: ${error.message}`)
}
