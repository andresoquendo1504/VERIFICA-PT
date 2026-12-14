import { config } from 'dotenv'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import express from 'express'
import { categorias } from './categorias.js'
import { obterNoticias } from './noticias.js'
import { analisarConteudo } from './analise.js'
import { enviarEmailBoasVindas } from './email.js'
import {
  apagarAnalises,
  apagarPublicacaoAdmin,
  atualizarPublicacaoAdmin,
  atualizarPassword,
  atualizarEstadoContaAdmin,
  atualizarRoleAdmin,
  estadoSupabase,
  estatisticasAdmin,
  guardarPublicacaoAdmin,
  guardarAnalise,
  iniciarSessao,
  listarAnalises,
  listarContasAdmin,
  listarPublicacoesAdmin,
  listarPublicacoesPublicadas,
  obterConta,
  renovarSessao,
  registarConta,
  solicitarRecuperacaoPassword,
  terminarSessao,
  validarCodigoRecuperacao,
  validarTokensCallback,
  type Conta,
  type EstadoPublicacao
} from './database.js'

const envPath = resolve(process.cwd(), process.cwd().endsWith('backend') ? '.env' : 'backend/.env')
if (existsSync(envPath)) config({ path: envPath })

const app = express()
const port = Number(process.env.PORT ?? 3001)

app.disable('x-powered-by')
app.use(express.json({ limit: '1mb' }))

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, servico: 'VERIFICA.PT API', supabase: estadoSupabase() })
})

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const cookieOptions = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
  path: '/'
}

function cookieValor(req: express.Request, nome: string): string | undefined {
  const prefixo = `${nome}=`
  const item = req.headers.cookie?.split(';').map(valor => valor.trim()).find(valor => valor.startsWith(prefixo))
  if (!item) return undefined
  try {
    return decodeURIComponent(item.slice(prefixo.length))
  } catch {
    return undefined
  }
}

function definirCookiesSessao(res: express.Response, accessToken: string, refreshToken: string, expiraEm?: number) {
  res.cookie('verifica_access', accessToken, {
    ...cookieOptions,
    maxAge: Math.max(60_000, (expiraEm ?? 3600) * 1000)
  })
  res.cookie('verifica_refresh', refreshToken, { ...cookieOptions, maxAge: 30 * 24 * 60 * 60 * 1000 })
}

function limparCookiesSessao(res: express.Response) {
  res.clearCookie('verifica_access', cookieOptions)
  res.clearCookie('verifica_refresh', cookieOptions)
}

function statusErro(error: unknown): number | undefined {
  if (!error || typeof error !== 'object' || !('status' in error)) return undefined
  return typeof error.status === 'number' ? error.status : undefined
}

async function contaAtual(req: express.Request, res: express.Response): Promise<Conta | null> {
  const accessToken = cookieValor(req, 'verifica_access')
  const refreshToken = cookieValor(req, 'verifica_refresh')

  if (accessToken) {
    try {
      return await obterConta(accessToken)
    } catch (error) {
      if (![400, 401].includes(statusErro(error) ?? 0)) throw error
    }
  }

  if (refreshToken) {
    try {
      const session = await renovarSessao(refreshToken)
      if (session) {
        definirCookiesSessao(res, session.access_token, session.refresh_token, session.expires_in)
        return await obterConta(session.access_token)
      }
    } catch (error) {
      if (![400, 401].includes(statusErro(error) ?? 0)) throw error
    }
  }

  limparCookiesSessao(res)
  return null
}

async function exigirAdmin(req: express.Request, res: express.Response): Promise<Conta | null> {
  const conta = await contaAtual(req, res)
  if (!conta) {
    res.status(401).json({ erro: 'Inicia sessão para aceder a esta área.' })
    return null
  }
  if (conta.role !== 'admin') {
    res.status(403).json({ erro: 'Esta ação exige permissões de administrador.' })
    return null
  }
  return conta
}

type DadosPublicacao = {
  titulo: string
  resumo: string
  categoria: typeof categorias[number]
  imagem: string | null
  urlFonte: string
  nomeFonte: string
  estado: EstadoPublicacao
  destacada: boolean
}

function urlHttps(valor: unknown, obrigatoria: boolean): string | null | undefined {
  if (typeof valor !== 'string' || !valor.trim()) return obrigatoria ? undefined : null
  try {
    const url = new URL(valor.trim())
    if (url.protocol !== 'https:' || url.username || url.password) return undefined
    return url.href
  } catch {
    return undefined
  }
}

function dadosPublicacao(value: unknown): DadosPublicacao | undefined {
  if (!value || typeof value !== 'object') return undefined
  const body = value as Record<string, unknown>
  const titulo = typeof body.titulo === 'string' ? body.titulo.trim() : ''
  const resumo = typeof body.resumo === 'string' ? body.resumo.trim() : ''
  const categoria = typeof body.categoria === 'string' && (categorias as readonly string[]).includes(body.categoria)
    ? body.categoria as typeof categorias[number]
    : undefined
  const imagem = urlHttps(body.imagem, false)
  const urlFonte = urlHttps(body.urlFonte, true)
  const nomeFonte = typeof body.nomeFonte === 'string' ? body.nomeFonte.trim() : ''
  const estado = body.estado === 'draft' || body.estado === 'published' ? body.estado : undefined
  if (titulo.length < 5 || titulo.length > 180 || resumo.length < 1 || resumo.length > 2000
    || !categoria || imagem === undefined || !urlFonte || nomeFonte.length < 2 || nomeFonte.length > 100
    || !estado || typeof body.destacada !== 'boolean') return undefined
  return { titulo, resumo, categoria, imagem, urlFonte, nomeFonte, estado, destacada: body.destacada }
}

app.get('/api/auth/me', async (req, res) => {
  try {
    res.json({ utilizador: await contaAtual(req, res) })
  } catch (error) {
    console.error('Falha ao validar a sessão:', error)
    res.status(503).json({ erro: 'Não foi possível validar a sessão neste momento.' })
  }
})

app.post('/api/auth/register', async (req, res) => {
  const nome = typeof req.body?.nome === 'string' ? req.body.nome.trim() : ''
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
  const password = typeof req.body?.password === 'string' ? req.body.password : ''
  if (nome.length < 2 || nome.length > 80 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8) {
    res.status(400).json({ erro: 'Indica nome, e-mail válido e uma palavra-passe com pelo menos 8 caracteres.' })
    return
  }
  try {
    const resultado = await registarConta({ nome, email, password })
    if (!resultado.session || !resultado.conta) {
      res.status(409).json({
        erro: 'Não foi possível iniciar sessão com esta conta. Se já tens uma conta, inicia sessão ou recupera a palavra-passe.'
      })
      return
    }
    definirCookiesSessao(
      res,
      resultado.session.access_token,
      resultado.session.refresh_token,
      resultado.session.expires_in
    )
    let avisoEmail: string | undefined
    try {
      await enviarEmailBoasVindas(email)
    } catch (error) {
      console.error('Falha ao enviar o e-mail de criação de conta:', error)
      avisoEmail = 'A conta foi criada e a sessão iniciada, mas não foi possível enviar o e-mail de boas-vindas. Verifica a configuração SMTP do backend.'
    }
    res.status(201).json({ utilizador: resultado.conta, avisoEmail })
  } catch (error) {
    console.error('Falha ao registar conta:', error)
    res.status(statusErro(error) === 400 ? 400 : 503).json({
      erro: error instanceof Error ? error.message : 'Não foi possível criar a conta.'
    })
  }
})

app.post('/api/auth/login', async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
  const password = typeof req.body?.password === 'string' ? req.body.password : ''
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password) {
    res.status(400).json({ erro: 'Indica o e-mail e a palavra-passe.' })
    return
  }
  try {
    const resultado = await iniciarSessao({ email, password })
    definirCookiesSessao(
      res,
      resultado.session.access_token,
      resultado.session.refresh_token,
      resultado.session.expires_in
    )
    res.json({ utilizador: resultado.conta })
  } catch (error) {
    console.error('Falha ao iniciar sessão:', error)
    res.status(statusErro(error) === 400 || statusErro(error) === 401 ? 401 : 503).json({
      erro: statusErro(error) === 400 || statusErro(error) === 401
        ? 'E-mail ou palavra-passe incorretos.'
        : 'Não foi possível iniciar sessão neste momento.'
    })
  }
})

app.post('/api/auth/forgot-password', async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ erro: 'Indica um endereço de e-mail válido.' })
    return
  }
  try {
    await solicitarRecuperacaoPassword(email)
    res.json({ enviado: true, mensagem: 'Se a conta existir, será enviado um código de recuperação para esse endereço.' })
  } catch (error) {
    console.error('Falha ao solicitar recuperação de palavra-passe:', error)
    res.status(503).json({ erro: 'Não foi possível enviar o e-mail de recuperação neste momento.' })
  }
})

app.post('/api/auth/verify-recovery', async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
  const codigo = typeof req.body?.codigo === 'string' ? req.body.codigo.trim() : ''
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\d{6,10}$/.test(codigo)) {
    res.status(400).json({ erro: 'Indica o e-mail e o código de recuperação recebido.' })
    return
  }
  try {
    const resultado = await validarCodigoRecuperacao(email, codigo)
    definirCookiesSessao(
      res,
      resultado.session.access_token,
      resultado.session.refresh_token,
      resultado.session.expires_in
    )
    res.json({ utilizador: resultado.conta })
  } catch (error) {
    console.error('Falha ao validar o código de recuperação:', error)
    const status = statusErro(error)
    if ([400, 401, 403].includes(status ?? 0)) {
      res.status(401).json({ erro: 'O código é inválido ou expirou. Solicita um código novo.' })
    } else if (status === 429) {
      res.status(429).json({ erro: 'Foram feitos demasiados pedidos. Aguarda alguns minutos e tenta novamente.' })
    } else {
      res.status(503).json({ erro: 'Não foi possível validar o código neste momento.' })
    }
  }
})

app.post('/api/auth/callback', async (req, res) => {
  const accessToken = typeof req.body?.accessToken === 'string' ? req.body.accessToken : ''
  const refreshToken = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : ''
  const tipo = req.body?.tipo
  if (!accessToken || accessToken.length > 5000 || !refreshToken || refreshToken.length > 5000
    || !['recovery', 'signup'].includes(tipo)) {
    res.status(400).json({ erro: 'O link de confirmação é inválido ou está incompleto.' })
    return
  }
  try {
    const resultado = await validarTokensCallback({ accessToken, refreshToken })
    definirCookiesSessao(
      res,
      resultado.session.access_token,
      resultado.session.refresh_token,
      resultado.session.expires_in
    )
    res.json({ utilizador: resultado.conta, tipo })
  } catch (error) {
    console.error('Falha ao validar o link enviado por e-mail:', error)
    res.status(401).json({ erro: 'O link expirou ou já foi utilizado. Solicita um novo.' })
  }
})

app.post('/api/auth/update-password', async (req, res) => {
  const password = typeof req.body?.password === 'string' ? req.body.password : ''
  if (password.length < 8 || password.length > 128) {
    res.status(400).json({ erro: 'A palavra-passe deve ter entre 8 e 128 caracteres.' })
    return
  }
  try {
    const conta = await contaAtual(req, res)
    if (!conta) {
      res.status(401).json({ erro: 'A sessão de recuperação expirou. Solicita um novo e-mail.' })
      return
    }
    await atualizarPassword(conta.id, password)
    const resultado = await iniciarSessao({ email: conta.email, password })
    definirCookiesSessao(
      res,
      resultado.session.access_token,
      resultado.session.refresh_token,
      resultado.session.expires_in
    )
    res.json({ atualizada: true, utilizador: resultado.conta })
  } catch (error) {
    console.error('Falha ao atualizar palavra-passe:', error)
    res.status(503).json({ erro: 'Não foi possível atualizar a palavra-passe neste momento.' })
  }
})

app.post('/api/auth/logout', async (req, res) => {
  const accessToken = cookieValor(req, 'verifica_access')
  const refreshToken = cookieValor(req, 'verifica_refresh')
  limparCookiesSessao(res)
  if (accessToken && refreshToken) {
    try {
      await terminarSessao(accessToken, refreshToken)
    } catch (error) {
      console.error('Falha ao revogar a sessão no Supabase:', error)
      res.status(503).json({ erro: 'Sessão removida deste navegador, mas não foi possível revogá-la no Supabase.' })
      return
    }
  }
  res.json({ terminado: true })
})

app.get('/api/admin/overview', async (req, res) => {
  try {
    if (!await exigirAdmin(req, res)) return
    res.json(await estatisticasAdmin())
  } catch (error) {
    console.error('Falha ao carregar o painel administrativo:', error)
    res.status(503).json({ erro: 'Não foi possível carregar as estatísticas administrativas.' })
  }
})

app.get('/api/admin/users', async (req, res) => {
  try {
    if (!await exigirAdmin(req, res)) return
    res.json({ utilizadores: await listarContasAdmin() })
  } catch (error) {
    console.error('Falha ao carregar contas para administração:', error)
    res.status(503).json({ erro: 'Não foi possível carregar as contas.' })
  }
})

app.patch('/api/admin/users/:id', async (req, res) => {
  try {
    const admin = await exigirAdmin(req, res)
    if (!admin) return
    const id = req.params.id
    if (!uuidPattern.test(id) || id === admin.id) {
      res.status(400).json({ erro: 'Identificador inválido ou ação não permitida na própria conta.' })
      return
    }
    const alteraRole = req.body?.role === 'user' || req.body?.role === 'admin'
    const alteraEstado = typeof req.body?.ativa === 'boolean'
    if (alteraRole === alteraEstado) {
      res.status(400).json({ erro: 'Indica apenas a nova função ou o estado da conta.' })
      return
    }
    const contas = await listarContasAdmin()
    const alvo = contas.find(conta => conta.id === id)
    if (!alvo) {
      res.status(404).json({ erro: 'Conta não encontrada.' })
      return
    }
    if (alteraRole) {
      if (alvo.role === 'admin' && req.body.role === 'user'
        && contas.filter(conta => conta.role === 'admin' && conta.ativa).length <= 1) {
        res.status(409).json({ erro: 'Não é possível remover o último administrador ativo.' })
        return
      }
      await atualizarRoleAdmin(id, req.body.role)
    } else {
      if (alvo.role === 'admin' && req.body.ativa === false
        && contas.filter(conta => conta.role === 'admin' && conta.ativa).length <= 1) {
        res.status(409).json({ erro: 'Não é possível desativar o último administrador ativo.' })
        return
      }
      await atualizarEstadoContaAdmin(id, req.body.ativa)
    }
    res.json({ atualizado: true })
  } catch (error) {
    console.error('Falha ao atualizar conta administrativa:', error)
    res.status(503).json({ erro: 'Não foi possível atualizar a conta.' })
  }
})

app.get('/api/admin/posts', async (req, res) => {
  try {
    if (!await exigirAdmin(req, res)) return
    res.json({ publicacoes: await listarPublicacoesAdmin() })
  } catch (error) {
    console.error('Falha ao carregar publicações administrativas:', error)
    res.status(503).json({ erro: 'Não foi possível carregar as publicações editoriais.' })
  }
})

app.post('/api/admin/posts', async (req, res) => {
  try {
    const admin = await exigirAdmin(req, res)
    if (!admin) return
    const dados = dadosPublicacao(req.body)
    if (!dados) {
      res.status(400).json({ erro: 'Confirma os campos da notícia e utiliza ligações HTTPS.' })
      return
    }
    await guardarPublicacaoAdmin({ ...dados, utilizadorId: admin.id })
    res.status(201).json({ criada: true })
  } catch (error) {
    console.error('Falha ao criar publicação editorial:', error)
    res.status(503).json({ erro: 'Não foi possível criar a publicação editorial.' })
  }
})

app.patch('/api/admin/posts/:id', async (req, res) => {
  try {
    if (!await exigirAdmin(req, res)) return
    if (!uuidPattern.test(req.params.id)) {
      res.status(400).json({ erro: 'Identificador de publicação inválido.' })
      return
    }
    const dados = dadosPublicacao(req.body)
    if (!dados) {
      res.status(400).json({ erro: 'Confirma os campos da notícia e utiliza ligações HTTPS.' })
      return
    }
    await atualizarPublicacaoAdmin(req.params.id, dados)
    res.json({ atualizada: true })
  } catch (error) {
    console.error('Falha ao atualizar publicação editorial:', error)
    res.status(503).json({ erro: 'Não foi possível atualizar a publicação editorial.' })
  }
})

app.delete('/api/admin/posts/:id', async (req, res) => {
  try {
    if (!await exigirAdmin(req, res)) return
    if (!uuidPattern.test(req.params.id)) {
      res.status(400).json({ erro: 'Identificador de publicação inválido.' })
      return
    }
    await apagarPublicacaoAdmin(req.params.id)
    res.json({ apagada: true })
  } catch (error) {
    console.error('Falha ao apagar publicação editorial:', error)
    res.status(503).json({ erro: 'Não foi possível apagar a publicação editorial.' })
  }
})

app.get('/api/historico/:visitanteId', async (req, res) => {
  const visitanteId = req.params.visitanteId
  try {
    const supabase = estadoSupabase()
    if (supabase !== 'configurado') {
      res.json({ supabase, historico: [] })
      return
    }
    const conta = await contaAtual(req, res)
    if (conta) {
      res.json({ supabase, historico: await listarAnalises({ utilizadorId: conta.id }) })
      return
    }
    if (!uuidPattern.test(visitanteId)) {
      res.status(400).json({ erro: 'Identificador de visitante inválido.' })
      return
    }
    res.json({ supabase, historico: await listarAnalises({ visitanteId }) })
  } catch (error) {
    console.error('Falha ao carregar histórico do Supabase:', error)
    res.status(503).json({ erro: 'Não foi possível carregar o histórico do Supabase.' })
  }
})

app.delete('/api/historico/:visitanteId', async (req, res) => {
  const visitanteId = req.params.visitanteId
  try {
    const supabase = estadoSupabase()
    if (supabase !== 'configurado') {
      res.json({ supabase, apagado: false })
      return
    }
    const conta = await contaAtual(req, res)
    if (conta) {
      await apagarAnalises({ utilizadorId: conta.id })
      res.json({ supabase, apagado: true })
      return
    }
    if (!uuidPattern.test(visitanteId)) {
      res.status(400).json({ erro: 'Identificador de visitante inválido.' })
      return
    }
    await apagarAnalises({ visitanteId })
    res.json({ supabase, apagado: true })
  } catch (error) {
    console.error('Falha ao apagar histórico do Supabase:', error)
    res.status(503).json({ erro: 'Não foi possível apagar o histórico do Supabase.' })
  }
})

app.get('/api/categorias', (_req, res) => {
  res.json({ categorias })
})

app.post('/api/analisar', async (req, res) => {
  const texto = typeof req.body?.texto === 'string' ? req.body.texto.trim() : ''
  if (texto.length < 5 || texto.length > 10000) {
    res.status(400).json({ erro: 'Introduz um conteúdo com 5 a 10000 caracteres.' })
    return
  }
  const visitanteId = typeof req.body?.visitanteId === 'string' ? req.body.visitanteId : ''
  let conta: Conta | null
  try {
    conta = await contaAtual(req, res)
  } catch (error) {
    console.error('Falha ao validar a conta antes da análise:', error)
    res.status(503).json({ erro: 'Não foi possível validar a sessão antes da análise.' })
    return
  }
  let supabase: ReturnType<typeof estadoSupabase>
  try {
    supabase = estadoSupabase()
  } catch {
    res.status(503).json({ erro: 'A configuração do Supabase está incompleta. Verifica backend/.env.' })
    return
  }
  if (supabase === 'configurado' && !conta && !uuidPattern.test(visitanteId)) {
    res.status(400).json({ erro: 'É necessário um identificador de visitante válido para guardar no Supabase.' })
    return
  }

  try {
    const noticias = await obterNoticias()
    const resultado = await analisarConteudo(texto, noticias)
    let persistencia: { estado: string; mensagem?: string } = {
      estado: 'local',
      mensagem: 'Supabase não configurado; a análise fica guardada apenas neste navegador.'
    }
    if (supabase === 'configurado') {
      try {
        await guardarAnalise({
          visitanteId: conta ? undefined : visitanteId,
          utilizadorId: conta?.id,
          texto,
          resultado
        })
        persistencia = { estado: 'guardada' }
      } catch (error) {
        console.error('Falha ao guardar análise no Supabase:', error)
        persistencia = {
          estado: 'erro',
          mensagem: 'A análise foi concluída, mas não foi possível guardá-la no Supabase.'
        }
      }
    }
    res.json({ resultado, persistencia })
  } catch (error) {
    console.error('Falha ao analisar conteúdo:', error)
    const mensagem = error instanceof Error ? error.message : 'Erro inesperado durante a análise.'
    const status = mensagem.startsWith('Ollama') || mensagem.startsWith('OLLAMA_') ? 503 : 502
    res.status(status).json({ erro: mensagem })
  }
})

app.get('/api/portal', async (_req, res) => {
  try {
    const noticiasFeed = await obterNoticias()
    const publicacoes = estadoSupabase() === 'configurado'
      ? await listarPublicacoesPublicadas()
      : []
    const editoriais = publicacoes.map(publicacao => ({
      titulo: publicacao.titulo,
      url: publicacao.urlFonte,
      imagem: publicacao.imagem ?? undefined,
      fonte: publicacao.nomeFonte,
      data: publicacao.publicadaEm ?? new Date().toISOString(),
      resumo: publicacao.resumo,
      categoria: publicacao.categoria as typeof categorias[number],
      destacada: publicacao.destacada
    }))
    const unicas = new Map<string, typeof noticiasFeed[number] & { destacada?: boolean }>()
    for (const noticia of [...editoriais, ...noticiasFeed]) {
      if (!unicas.has(noticia.url)) unicas.set(noticia.url, noticia)
    }
    const noticias = [...unicas.values()]
      .sort((a, b) => Number(Boolean(b.destacada)) - Number(Boolean(a.destacada)) || b.data.localeCompare(a.data))
      .slice(0, 80)
    res.setHeader('Cache-Control', 'public, max-age=300')
    res.json({ noticias, atualizado: new Date().toISOString() })
  } catch (error) {
    console.error('Falha ao carregar os feeds do portal:', error)
    res.status(502).json({ erro: 'Não foi possível carregar as notícias das fontes neste momento.' })
  }
})

const frontendDist = resolve(process.cwd(), 'frontend/dist')
if (existsSync(resolve(frontendDist, 'index.html'))) {
  app.use(express.static(frontendDist))
}

app.use((error: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (res.headersSent) {
    next(error)
    return
  }
  const type = typeof error === 'object' && error !== null && 'type' in error
    ? error.type
    : undefined
  if (type === 'entity.parse.failed') {
    res.status(400).json({ erro: 'O pedido tem JSON inválido.' })
    return
  }
  if (type === 'entity.too.large') {
    res.status(413).json({ erro: 'O pedido excede o tamanho permitido.' })
    return
  }
  console.error('Erro inesperado na API:', error)
  res.status(500).json({ erro: 'Ocorreu um erro interno na API.' })
})

app.listen(port, process.env.HOST ?? '127.0.0.1', () => {
  console.log(`VERIFICA.PT API disponível em http://${process.env.HOST ?? '127.0.0.1'}:${port}`)
})
