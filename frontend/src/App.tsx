import { useEffect, useMemo, useState, type FormEvent } from 'react'

type Pagina = 'verificar' | 'historico' | 'noticias' | 'sobre' | 'admin'

function paginaDaHash(): Pagina {
  const pagina = window.location.hash.slice(1)
  switch (pagina) {
    case 'verificar':
    case 'historico':
    case 'noticias':
    case 'sobre':
    case 'admin':
      return pagina
    default:
      return 'verificar'
  }
}

type Noticia = {
  titulo: string
  url: string
  imagem?: string
  fonte: string
  data: string
  resumo: string
  categoria: string
}

type ResultadoAnalise = {
  titulo: string
  categoria: string
  estado: 'confiavel' | 'duvidoso' | 'potencialmente-falso' | 'inconclusivo'
  confianca: number
  explicacao: string
  evidencias: Array<{ titulo: string; url: string; fonte: string; data: string; resumo?: string }>
  analisadoEm: string
}

type ItemHistorico = { texto: string; resultado: ResultadoAnalise }
type Persistencia = { estado: 'guardada' | 'local' | 'erro'; mensagem?: string }
type Utilizador = { id: string; email: string; nome: string; role: 'user' | 'admin' }
type ContaAdmin = Utilizador & { ativa: boolean; criadaEm: string; ultimoAcesso: string | null }
type EstatisticasAdmin = { utilizadores: number; analises: number; noticiasPublicadas: number }
type PublicacaoEditorial = {
  id: string
  titulo: string
  resumo: string
  categoria: string
  imagem: string | null
  urlFonte: string
  nomeFonte: string
  estado: 'draft' | 'published'
  destacada: boolean
  publicadaEm: string | null
}
type FormularioPublicacao = Omit<PublicacaoEditorial, 'id' | 'publicadaEm'>

const categorias = [
  'Todas', 'Portugal', 'Mundo', 'Política', 'Sociedade', 'Economia',
  'Desporto', 'Tecnologia', 'Saúde', 'Educação', 'Ciência', 'Ambiente',
  'Cultura', 'Transportes', 'Humor', 'Outros'
]

const chaveHistorico = 'verifica-pt-historico-v1'
const chaveVisitante = 'verifica-pt-visitante-v1'
const chaveHistoricoConta = (id: string) => `verifica-pt-historico-conta-${id}`
const chaveCallbackEmail = 'verifica-pt-callback-email-pendente'

const estadosAnalise: Record<ResultadoAnalise['estado'], string> = {
  confiavel: 'Confiável',
  duvidoso: 'Duvidoso',
  'potencialmente-falso': 'Potencialmente falso',
  inconclusivo: 'Inconclusivo'
}

function ImagemNoticia({ noticia }: { noticia: Noticia }) {
  const [indisponivel, setIndisponivel] = useState(!noticia.imagem)

  return (
    <div className="news-card-image">
      {noticia.imagem && !indisponivel
        ? <img
            className="news-card-photo"
            src={noticia.imagem}
            alt={noticia.titulo}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setIndisponivel(true)}
          />
        : <span className="image-unavailable">Imagem indisponível</span>}
      <span className="category-tag">{noticia.categoria}</span>
    </div>
  )
}

function isHistoricoValido(value: unknown): value is ItemHistorico[] {
  const estados = Object.keys(estadosAnalise)
  return Array.isArray(value) && value.every(item => {
    if (!item || typeof item !== 'object' || !('texto' in item) || !('resultado' in item)) return false
    const texto = item.texto
    const resultado = item.resultado
    if (typeof texto !== 'string' || !resultado || typeof resultado !== 'object') return false
    if (!('titulo' in resultado) || !('categoria' in resultado) || !('estado' in resultado)
      || !('confianca' in resultado) || !('explicacao' in resultado)
      || !('evidencias' in resultado) || !('analisadoEm' in resultado)) return false
    return typeof resultado.titulo === 'string'
      && typeof resultado.categoria === 'string'
      && typeof resultado.estado === 'string'
      && estados.includes(resultado.estado)
      && typeof resultado.confianca === 'number'
      && typeof resultado.explicacao === 'string'
      && Array.isArray(resultado.evidencias)
      && typeof resultado.analisadoEm === 'string'
  })
}

async function lerRespostaJson(response: Response): Promise<unknown> {
  const texto = await response.text()
  if (!texto.trim()) {
    throw new Error(response.ok
      ? 'O servidor devolveu uma resposta vazia.'
      : `O servidor devolveu uma resposta vazia (HTTP ${response.status}). Tenta novamente em instantes.`)
  }
  try {
    return JSON.parse(texto) as unknown
  } catch {
    throw new Error(`O servidor devolveu uma resposta inválida (HTTP ${response.status}).`)
  }
}

export default function App() {
  const [pagina, setPagina] = useState<Pagina>(() => paginaDaHash())
  const [noticias, setNoticias] = useState<Noticia[]>([])
  const [categoria, setCategoria] = useState('Todas')
  const [pesquisa, setPesquisa] = useState('')
  const [estado, setEstado] = useState<'loading' | 'ready' | 'error'>('loading')
  const [erro, setErro] = useState('')
  const [textoAnalise, setTextoAnalise] = useState('')
  const [aAnalisar, setAAnalisar] = useState(false)
  const [erroAnalise, setErroAnalise] = useState('')
  const [resultado, setResultado] = useState<ResultadoAnalise | null>(null)
  const [historico, setHistorico] = useState<ItemHistorico[]>([])
  const [erroHistorico, setErroHistorico] = useState('')
  const [mensagemPersistencia, setMensagemPersistencia] = useState('')
  const [visitanteId, setVisitanteId] = useState('')
  const [utilizador, setUtilizador] = useState<Utilizador | null>(null)
  const [authAberta, setAuthAberta] = useState(false)
  const [authModo, setAuthModo] = useState<'login' | 'registo' | 'recuperar' | 'verificar-codigo' | 'redefinir'>('login')
  const [authMensagem, setAuthMensagem] = useState('')
  const [authErro, setAuthErro] = useState('')
  const [authEmCurso, setAuthEmCurso] = useState(false)
  const [authCodigo, setAuthCodigo] = useState('')
  const [authNome, setAuthNome] = useState('')
  const [authEmail, setAuthEmail] = useState('')
  const [authPassword, setAuthPassword] = useState('')
  const [authPasswordConfirm, setAuthPasswordConfirm] = useState('')
  const [adminStats, setAdminStats] = useState<EstatisticasAdmin | null>(null)
  const [adminContas, setAdminContas] = useState<ContaAdmin[]>([])
  const [adminPublicacoes, setAdminPublicacoes] = useState<PublicacaoEditorial[]>([])
  const [adminErro, setAdminErro] = useState('')
  const [adminEmCurso, setAdminEmCurso] = useState(false)
  const [publicacaoErro, setPublicacaoErro] = useState('')
  const [publicacaoEmCurso, setPublicacaoEmCurso] = useState(false)
  const [publicacaoId, setPublicacaoId] = useState('')
  const [formularioPublicacao, setFormularioPublicacao] = useState<FormularioPublicacao>({
    titulo: '',
    resumo: '',
    categoria: 'Portugal',
    imagem: null,
    urlFonte: '',
    nomeFonte: '',
    estado: 'draft',
    destacada: false
  })

  useEffect(() => {
    const atualizarPagina = () => setPagina(paginaDaHash())
    window.addEventListener('hashchange', atualizarPagina)
    if (!window.location.hash) window.history.replaceState(null, '', '#verificar')
    return () => window.removeEventListener('hashchange', atualizarPagina)
  }, [])

  useEffect(() => {
    document.getElementById(pagina)?.scrollIntoView({ behavior: 'auto', block: 'start' })
  }, [pagina])

  useEffect(() => {
    if (pagina === 'admin' && utilizador?.role === 'admin') void abrirPainelAdmin()
  }, [pagina, utilizador?.id, utilizador?.role])

  async function carregarHistorico(idVisitante: string, conta: Utilizador | null) {
    const chave = conta ? chaveHistoricoConta(conta.id) : chaveHistorico
    let local: ItemHistorico[] = []
    try {
      const guardado = window.localStorage.getItem(chave)
      if (guardado) {
        const itens = JSON.parse(guardado) as unknown
        if (!isHistoricoValido(itens)) throw new Error('Formato de histórico inválido.')
        local = itens
      }
    } catch (error) {
      console.error('Não foi possível ler o histórico local:', error)
      setErroHistorico('O histórico local não pôde ser lido. Podes limpar os dados guardados neste navegador.')
    }

    try {
      const response = await fetch(`/api/historico/${idVisitante}`)
      const data = await response.json() as { supabase?: string; historico?: ItemHistorico[]; erro?: string }
      if (!response.ok) throw new Error(data.erro || 'Não foi possível consultar o histórico remoto.')
      if (data.supabase === 'configurado') {
        if (!isHistoricoValido(data.historico)) throw new Error('O Supabase devolveu um histórico num formato inválido.')
        const unicos = new Map<string, ItemHistorico>()
        for (const item of [...data.historico, ...local]) unicos.set(item.resultado.analisadoEm, item)
        const combinado = [...unicos.values()]
          .sort((a, b) => b.resultado.analisadoEm.localeCompare(a.resultado.analisadoEm))
          .slice(0, 30)
        setHistorico(combinado)
        setMensagemPersistencia(conta ? 'Histórico sincronizado com a tua conta.' : 'Histórico sincronizado com o Supabase.')
        try {
          window.localStorage.setItem(chave, JSON.stringify(combinado))
        } catch (error) {
          console.error('Não foi possível atualizar o histórico local:', error)
          setErroHistorico('O histórico está no Supabase, mas não pôde ser atualizado neste navegador.')
        }
      } else {
        setHistorico(local)
        setMensagemPersistencia(data.supabase === 'incompleto'
          ? 'A configuração do Supabase está incompleta. O histórico permanece neste navegador.'
          : 'Supabase ainda não configurado; o histórico permanece neste navegador.')
      }
    } catch (error) {
      console.error('Não foi possível sincronizar o histórico:', error)
      setHistorico(local)
      setMensagemPersistencia(error instanceof Error ? error.message : 'Não foi possível sincronizar o histórico remoto.')
    }
  }

  useEffect(() => {
    let active = true
    async function iniciar() {
      let id: string
      try {
        const guardado = window.localStorage.getItem(chaveVisitante)
        id = guardado && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(guardado)
          ? guardado
          : window.crypto.randomUUID()
        window.localStorage.setItem(chaveVisitante, id)
      } catch (error) {
        console.error('Não foi possível guardar o identificador local do visitante:', error)
        id = window.crypto.randomUUID()
      }
      if (!active) return
      setVisitanteId(id)
      if (window.sessionStorage.getItem(chaveCallbackEmail) === '1') return
      const callbackParams = new URLSearchParams(window.location.hash.slice(1))
      if (['recovery', 'signup'].includes(callbackParams.get('type') ?? '')
        && callbackParams.has('access_token') && callbackParams.has('refresh_token')) return
      try {
        const authResponse = await fetch('/api/auth/me')
        const authData = await authResponse.json() as { utilizador?: Utilizador | null; erro?: string }
        if (!authResponse.ok) throw new Error(authData.erro || 'Não foi possível verificar a sessão.')
        const conta = authData.utilizador ?? null
        if (!active) return
        setUtilizador(conta)
        await carregarHistorico(id, conta)
      } catch (error) {
        console.error('Não foi possível inicializar a conta e o histórico:', error)
        setMensagemPersistencia(error instanceof Error ? error.message : 'Não foi possível verificar a sessão.')
      }
    }
    void iniciar()
    return () => { active = false }
  }, [])

  useEffect(() => {
    const parametros = new URLSearchParams(window.location.hash.slice(1))
    const tipo = parametros.get('type')
    const accessToken = parametros.get('access_token')
    const refreshToken = parametros.get('refresh_token')
    const descricaoErro = parametros.get('error_description')
    if (descricaoErro) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`)
      setAuthModo('login')
      setAuthAberta(true)
      setAuthErro(descricaoErro.replace(/\+/g, ' '))
      return
    }
    if ((tipo === 'recovery' || tipo === 'signup') && accessToken && refreshToken) {
      window.sessionStorage.setItem(chaveCallbackEmail, '1')
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`)
      void (async () => {
        try {
          const response = await fetch('/api/auth/callback', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ tipo, accessToken, refreshToken })
          })
          const data = await response.json() as { utilizador?: Utilizador; tipo?: string; erro?: string }
          if (!response.ok) throw new Error(data.erro || 'Não foi possível validar o link do e-mail.')
          if (!data.utilizador) throw new Error('O servidor não devolveu a conta confirmada.')
          setUtilizador(data.utilizador)
          if (data.tipo === 'recovery') {
            setAuthModo('redefinir')
            setAuthMensagem('Link confirmado. Define uma nova palavra-passe.')
            setAuthAberta(true)
          } else {
            setMensagemPersistencia('E-mail confirmado. Sessão iniciada.')
          }
          const idVisitante = window.localStorage.getItem(chaveVisitante)
          if (idVisitante) await carregarHistorico(idVisitante, data.utilizador)
        } catch (error) {
          setAuthModo('login')
          setAuthAberta(true)
          setAuthErro(error instanceof Error ? error.message : 'O link de e-mail é inválido ou expirou.')
        } finally {
          window.sessionStorage.removeItem(chaveCallbackEmail)
        }
      })()
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/portal', { signal: controller.signal })
      .then(async response => {
        const data = await response.json() as { noticias?: Noticia[]; erro?: string }
        if (!response.ok) throw new Error(data.erro || 'Não foi possível carregar as notícias.')
        setNoticias(data.noticias ?? [])
        setEstado('ready')
      })
      .catch(error => {
        if (controller.signal.aborted) return
        setErro(error instanceof Error ? error.message : 'Erro inesperado ao carregar notícias.')
        setEstado('error')
      })
    return () => controller.abort()
  }, [])

  const filtradas = useMemo(() => {
    const termo = pesquisa.trim().toLocaleLowerCase('pt-PT')
    return noticias.filter(noticia =>
      (categoria === 'Todas' || noticia.categoria === categoria) &&
      (!termo || `${noticia.titulo} ${noticia.resumo} ${noticia.fonte}`.toLocaleLowerCase('pt-PT').includes(termo))
    )
  }, [noticias, categoria, pesquisa])

  async function analisar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const textoSubmetido = textoAnalise.trim()
    setAAnalisar(true)
    setErroAnalise('')
    setResultado(null)
    try {
      const response = await fetch('/api/analisar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ texto: textoSubmetido, visitanteId })
      })
      const data = await response.json() as { resultado?: ResultadoAnalise; erro?: string; persistencia?: Persistencia }
      if (!response.ok) throw new Error(data.erro || 'Não foi possível concluir a análise.')
      if (!data.resultado) throw new Error('A API não devolveu um resultado de análise.')
      setResultado(data.resultado)
      if (data.persistencia) {
        setMensagemPersistencia(data.persistencia.mensagem
          || (data.persistencia.estado === 'guardada' ? 'Análise guardada no Supabase.' : ''))
      }
      const novos = [{ texto: textoSubmetido, resultado: data.resultado }, ...historico].slice(0, 30)
      setHistorico(novos)
      try {
        window.localStorage.setItem(utilizador ? chaveHistoricoConta(utilizador.id) : chaveHistorico, JSON.stringify(novos))
        setErroHistorico('')
      } catch (error) {
        console.error('Não foi possível guardar o histórico local:', error)
        setErroHistorico('A análise terminou, mas não foi possível guardá-la no histórico deste navegador.')
      }
      setTextoAnalise('')
    } catch (error) {
      setErroAnalise(error instanceof Error ? error.message : 'Erro inesperado durante a análise.')
    } finally {
      setAAnalisar(false)
    }
  }

  async function submeterAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setAuthEmCurso(true)
    setAuthErro('')
    setAuthMensagem('')
    try {
      if (authModo === 'recuperar') {
        const response = await fetch('/api/auth/forgot-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: authEmail })
        })
        const data = await lerRespostaJson(response) as { mensagem?: string; erro?: string }
        if (!response.ok) throw new Error(data.erro || 'Não foi possível solicitar a recuperação.')
        setAuthModo('verificar-codigo')
        setAuthMensagem(data.mensagem || 'Se a conta existir, foi enviado um código de recuperação para esse endereço.')
        return
      }

      if (authModo === 'verificar-codigo') {
        const response = await fetch('/api/auth/verify-recovery', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: authEmail, codigo: authCodigo })
        })
        const data = await lerRespostaJson(response) as { utilizador?: Utilizador; erro?: string }
        if (!response.ok) throw new Error(data.erro || 'Não foi possível validar o código.')
        if (!data.utilizador) throw new Error('A API não devolveu a conta recuperada.')
        setUtilizador(data.utilizador)
        setAuthCodigo('')
        setAuthModo('redefinir')
        setAuthMensagem('Código validado. Define uma nova palavra-passe.')
        return
      }

      if (authModo === 'redefinir') {
        if (authPassword !== authPasswordConfirm) throw new Error('As palavras-passe não coincidem.')
        const response = await fetch('/api/auth/update-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password: authPassword })
        })
        const data = await lerRespostaJson(response) as { utilizador?: Utilizador; erro?: string }
        if (!response.ok) throw new Error(data.erro || 'Não foi possível atualizar a palavra-passe.')
        if (!data.utilizador) throw new Error('A palavra-passe foi atualizada, mas não foi possível renovar a sessão.')
        setUtilizador(data.utilizador)
        setAuthAberta(false)
        setAuthPassword('')
        setAuthPasswordConfirm('')
        setMensagemPersistencia('Palavra-passe atualizada com sucesso.')
        return
      }

      const registo = authModo === 'registo'
      const response = await fetch(`/api/auth/${registo ? 'register' : 'login'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: authEmail,
          password: authPassword,
          ...(registo ? { nome: authNome } : {})
        })
      })
      const data = await lerRespostaJson(response) as {
        utilizador?: Utilizador
        avisoEmail?: string
        erro?: string
      }
      if (!response.ok) throw new Error(data.erro || 'Não foi possível autenticar a conta.')
      if (!data.utilizador) throw new Error('A API não devolveu a conta autenticada.')
      setUtilizador(data.utilizador)
      setAuthAberta(false)
      setAuthPassword('')
      setAuthPasswordConfirm('')
      if (visitanteId) await carregarHistorico(visitanteId, data.utilizador)
      setMensagemPersistencia(registo
        ? data.avisoEmail || 'Conta criada e sessão iniciada. Enviámos um e-mail de boas-vindas.'
        : `Sessão iniciada como ${data.utilizador.nome}.`)
    } catch (error) {
      setAuthErro(error instanceof Error ? error.message : 'Erro inesperado ao autenticar.')
    } finally {
      setAuthEmCurso(false)
    }
  }

  async function sair() {
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST' })
      const data = await response.json() as { erro?: string }
      setUtilizador(null)
      setAdminStats(null)
      setAdminContas([])
      window.location.hash = '#verificar'
      if (visitanteId) await carregarHistorico(visitanteId, null)
      if (!response.ok) throw new Error(data.erro || 'Não foi possível terminar a sessão no servidor.')
      setMensagemPersistencia('Sessão terminada.')
    } catch (error) {
      console.error('Não foi possível terminar a sessão:', error)
      setAuthErro(error instanceof Error ? error.message : 'Não foi possível terminar a sessão.')
    }
  }

  async function abrirPainelAdmin() {
    setAdminStats(null)
    setAdminContas([])
    setAdminPublicacoes([])
    setAdminEmCurso(true)
    setAdminErro('')
    try {
      const [statsResponse, contasResponse, publicacoesResponse] = await Promise.all([
        fetch('/api/admin/overview'),
        fetch('/api/admin/users'),
        fetch('/api/admin/posts')
      ])
      const statsData = await statsResponse.json() as EstatisticasAdmin & { erro?: string }
      const contasData = await contasResponse.json() as { utilizadores?: ContaAdmin[]; erro?: string }
      const publicacoesData = await publicacoesResponse.json() as { publicacoes?: PublicacaoEditorial[]; erro?: string }
      if (!statsResponse.ok) throw new Error(statsData.erro || 'Não foi possível carregar as estatísticas.')
      if (!contasResponse.ok) throw new Error(contasData.erro || 'Não foi possível carregar os utilizadores.')
      if (!publicacoesResponse.ok) throw new Error(publicacoesData.erro || 'Não foi possível carregar as notícias editoriais.')
      setAdminStats(statsData)
      setAdminContas(contasData.utilizadores ?? [])
      setAdminPublicacoes(publicacoesData.publicacoes ?? [])
    } catch (error) {
      setAdminErro(error instanceof Error ? error.message : 'Erro inesperado ao abrir o painel.')
    } finally {
      setAdminEmCurso(false)
    }
  }

  async function alterarConta(conta: ContaAdmin, alteracao: { role: 'user' | 'admin' } | { ativa: boolean }) {
    const acao = 'role' in alteracao
      ? `${alteracao.role === 'admin' ? 'promover' : 'retirar permissões de administrador de'} ${conta.email}`
      : `${alteracao.ativa ? 'reativar' : 'desativar'} a conta ${conta.email}`
    if (!window.confirm(`Queres mesmo ${acao}?`)) return
    try {
      const response = await fetch(`/api/admin/users/${conta.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(alteracao)
      })
      const data = await response.json() as { erro?: string }
      if (!response.ok) throw new Error(data.erro || 'Não foi possível atualizar a conta.')
      await abrirPainelAdmin()
    } catch (error) {
      setAdminErro(error instanceof Error ? error.message : 'Erro ao atualizar a conta.')
    }
  }

  function editarPublicacao(publicacao: PublicacaoEditorial) {
    setPublicacaoId(publicacao.id)
    setFormularioPublicacao({
      titulo: publicacao.titulo,
      resumo: publicacao.resumo,
      categoria: publicacao.categoria,
      imagem: publicacao.imagem,
      urlFonte: publicacao.urlFonte,
      nomeFonte: publicacao.nomeFonte,
      estado: publicacao.estado,
      destacada: publicacao.destacada
    })
    setPublicacaoErro('')
  }

  function novaPublicacao() {
    setPublicacaoId('')
    setFormularioPublicacao({
      titulo: '',
      resumo: '',
      categoria: 'Portugal',
      imagem: null,
      urlFonte: '',
      nomeFonte: '',
      estado: 'draft',
      destacada: false
    })
    setPublicacaoErro('')
  }

  async function guardarPublicacao(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (formularioPublicacao.estado === 'published'
      && !window.confirm('Confirmas a revisão e publicação desta notícia?')) return
    setPublicacaoEmCurso(true)
    setPublicacaoErro('')
    try {
      const response = await fetch(`/api/admin/posts${publicacaoId ? `/${publicacaoId}` : ''}`, {
        method: publicacaoId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formularioPublicacao)
      })
      const data = await response.json() as { erro?: string }
      if (!response.ok) throw new Error(data.erro || 'Não foi possível guardar a notícia.')
      novaPublicacao()
      await abrirPainelAdmin()
    } catch (error) {
      setPublicacaoErro(error instanceof Error ? error.message : 'Erro inesperado ao guardar a notícia.')
    } finally {
      setPublicacaoEmCurso(false)
    }
  }

  async function eliminarPublicacao(publicacao: PublicacaoEditorial) {
    if (!window.confirm(`Queres mesmo eliminar "${publicacao.titulo}"?`)) return
    setPublicacaoErro('')
    try {
      const response = await fetch(`/api/admin/posts/${publicacao.id}`, { method: 'DELETE' })
      const data = await response.json() as { erro?: string }
      if (!response.ok) throw new Error(data.erro || 'Não foi possível eliminar a notícia.')
      if (publicacaoId === publicacao.id) novaPublicacao()
      await abrirPainelAdmin()
    } catch (error) {
      setPublicacaoErro(error instanceof Error ? error.message : 'Erro inesperado ao eliminar a notícia.')
    }
  }

  async function limparHistorico() {
    let remoteError = ''
    if (visitanteId) {
      try {
        const response = await fetch(`/api/historico/${visitanteId}`, { method: 'DELETE' })
        const data = await response.json() as { apagado?: boolean; erro?: string }
        if (!response.ok) throw new Error(data.erro || 'Não foi possível apagar o histórico remoto.')
        if (data.apagado) setMensagemPersistencia('Histórico apagado do Supabase e deste navegador.')
        else setMensagemPersistencia('Histórico local apagado. O Supabase ainda não está configurado.')
      } catch (error) {
        console.error('Não foi possível apagar o histórico remoto:', error)
        remoteError = 'O histórico deste navegador foi apagado, mas não foi possível apagar o histórico remoto.'
      }
    }
    try {
      window.localStorage.removeItem(utilizador ? chaveHistoricoConta(utilizador.id) : chaveHistorico)
      setHistorico([])
      setErroHistorico('')
      if (remoteError) setMensagemPersistencia(remoteError)
    } catch (error) {
      console.error('Não foi possível limpar o histórico local:', error)
      setErroHistorico('Não foi possível limpar o histórico guardado neste navegador.')
    }
  }

  return (
    <div className="app-shell">
      <header className="site-header">
        <a className="brand" href="#verificar" aria-label="VERIFICA.PT, página inicial">
          <span className="brand-mark">V</span>
          <span>VERIFICA<span className="brand-dot">.</span>PT</span>
        </a>
        <nav className="main-nav" aria-label="Navegação principal">
          <a className={pagina === 'verificar' ? 'active' : undefined} aria-current={pagina === 'verificar' ? 'page' : undefined} href="#verificar">Verificar</a>
          <a className={pagina === 'historico' ? 'active' : undefined} aria-current={pagina === 'historico' ? 'page' : undefined} href="#historico">Histórico</a>
          <a className={pagina === 'noticias' ? 'active' : undefined} aria-current={pagina === 'noticias' ? 'page' : undefined} href="#noticias">Notícias</a>
          <a className={pagina === 'sobre' ? 'active' : undefined} aria-current={pagina === 'sobre' ? 'page' : undefined} href="#sobre">Sobre</a>
        </nav>
        <div className="header-actions">
          {utilizador
            ? <>
                {utilizador.role === 'admin' && <button className="header-account-action" type="button" onClick={() => { window.location.hash = '#admin' }}>Admin</button>}
                <button className="header-account-action" type="button" onClick={() => void sair()}>Sair</button>
              </>
            : <button className="header-account-action" type="button" onClick={() => { setAuthModo('login'); setAuthMensagem(''); setAuthErro(''); setAuthAberta(true) }}>Entrar</button>}
        </div>
      </header>

      {authAberta && (
        <div className="auth-backdrop" onMouseDown={() => setAuthAberta(false)}>
          <section className="auth-dialog" role="dialog" aria-modal="true" aria-labelledby="auth-heading" onMouseDown={event => event.stopPropagation()}>
            <button className="auth-close" type="button" onClick={() => setAuthAberta(false)} aria-label="Fechar">×</button>
            <p className="eyebrow">{authModo === 'registo' ? 'CRIAR CONTA' : 'A TUA CONTA'}</p>
            <h2 id="auth-heading">
              {authModo === 'login' ? 'Iniciar sessão'
                : authModo === 'registo' ? 'Registar utilizador'
                  : authModo === 'recuperar' ? 'Recuperar palavra-passe'
                    : authModo === 'verificar-codigo' ? 'Introduzir código'
                      : 'Definir nova palavra-passe'}
            </h2>
            <form className="auth-form" onSubmit={submeterAuth}>
              {authModo === 'registo' && (
                <label>Nome
                  <input value={authNome} onChange={event => setAuthNome(event.target.value)} minLength={2} maxLength={80} required autoComplete="name" />
                </label>
              )}
              {authModo !== 'redefinir' && (
                <label>E-mail verdadeiro
                  <input type="email" value={authEmail} onChange={event => setAuthEmail(event.target.value)} required autoComplete="email" readOnly={authModo === 'verificar-codigo'} />
                </label>
              )}
              {authModo === 'verificar-codigo' && (
                <label>Código de recuperação
                  <input
                    type="text"
                    value={authCodigo}
                    onChange={event => setAuthCodigo(event.target.value)}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6,10}"
                    maxLength={10}
                    required
                  />
                </label>
              )}
              {(authModo === 'login' || authModo === 'registo' || authModo === 'redefinir') && (
                <label>{authModo === 'redefinir' ? 'Nova palavra-passe' : 'Palavra-passe'}
                  <input type="password" value={authPassword} onChange={event => setAuthPassword(event.target.value)} minLength={8} maxLength={128} required autoComplete={authModo === 'login' ? 'current-password' : 'new-password'} />
                </label>
              )}
              {authModo === 'redefinir' && (
                <label>Confirmar nova palavra-passe
                  <input type="password" value={authPasswordConfirm} onChange={event => setAuthPasswordConfirm(event.target.value)} minLength={8} maxLength={128} required autoComplete="new-password" />
                </label>
              )}
              {authErro && <p className="analysis-error" role="alert">{authErro}</p>}
              {authMensagem && <p className="storage-warning" role="status">{authMensagem}</p>}
              <button type="submit" disabled={authEmCurso}>
                {authEmCurso ? 'A aguardar…'
                  : authModo === 'login' ? 'Entrar'
                    : authModo === 'registo' ? 'Criar conta'
                      : authModo === 'recuperar' ? 'Enviar instruções'
                        : authModo === 'verificar-codigo' ? 'Validar código'
                          : 'Guardar nova palavra-passe'}
              </button>
            </form>
            {authModo === 'login' && (
              <p className="auth-forgot">
                <button type="button" onClick={() => { setAuthModo('recuperar'); setAuthMensagem(''); setAuthErro('') }}>Esqueci-me da palavra-passe</button>
              </p>
            )}
            {authModo === 'verificar-codigo' && (
              <p className="auth-forgot">
                <button type="button" onClick={() => {
                  setAuthModo('recuperar')
                  setAuthCodigo('')
                  setAuthMensagem('')
                  setAuthErro('')
                }}>Pedir um código novo</button>
              </p>
            )}
            <p className="auth-switch">
              {authModo === 'login' ? 'Ainda não tens conta?'
                : authModo === 'registo' ? 'Já tens uma conta?'
                  : 'Queres voltar?'}
              {' '}
              <button type="button" onClick={() => {
                setAuthModo(authModo === 'login' ? 'registo' : 'login')
                setAuthMensagem('')
                setAuthErro('')
              }}>
                {authModo === 'login' ? 'Regista-te' : 'Inicia sessão'}
              </button>
            </p>
          </section>
        </div>
      )}

      <main>
        {pagina === 'verificar' && (
          <>
        <section className="intro">
          <div className="intro-copy">
            <p className="eyebrow"><span className="live-dot" /> VERIFICAÇÃO EM PRIMEIRO LUGAR</p>
            <h1>Antes de partilhar,<br /><span>verifica.</span></h1>
            <p className="intro-description">Analisa uma afirmação e consulta as evidências disponíveis. Podes começar sem conta; o histórico fica associado à tua conta quando inicias sessão.</p>
          </div>
          <div className="intro-aside" aria-label="Princípio editorial">
            <span className="aside-icon">✓</span>
            <p>Fontes identificadas.<br />Afirmações verificáveis.<br /><strong>Incerteza assumida.</strong></p>
            <span className="aside-caption">O nosso princípio editorial</span>
          </div>
        </section>

        <section className="analysis-section" id="verificar">
          <div>
            <p className="eyebrow">VERIFICAÇÃO DE INFORMAÇÃO</p>
            <h2>O que queres<br />verificar?</h2>
            <p>Submete o texto para uma análise assistida. O resultado apresenta fontes relacionadas e assume quando não há evidências suficientes.</p>
            {utilizador && <p className="account-context">Sessão iniciada como <strong>{utilizador.nome}</strong>; esta análise ficará no histórico da tua conta.</p>}
          </div>
          <form className="analysis-form" onSubmit={analisar}>
            <label htmlFor="analysis-text">Texto da notícia ou afirmação</label>
            <textarea
              id="analysis-text"
              value={textoAnalise}
              onChange={event => setTextoAnalise(event.target.value)}
              disabled={aAnalisar}
              minLength={5}
              maxLength={10000}
              required
              placeholder="Cola aqui o texto que queres verificar…"
            />
            <div className="analysis-form-footer">
              <span>{textoAnalise.length}/10000 caracteres</span>
              <button type="submit" disabled={aAnalisar || !visitanteId || textoAnalise.trim().length < 5}>
                {aAnalisar ? 'A analisar…' : 'Verificar agora'}
              </button>
            </div>
          </form>
        </section>

        {erroAnalise && <p className="analysis-error" role="alert">{erroAnalise}</p>}
        {resultado && (
          <section className="analysis-result" aria-live="polite">
            <div className="result-heading">
              <div>
                <p className="eyebrow">RESULTADO DA VERIFICAÇÃO</p>
                <h2>{resultado.titulo}</h2>
              </div>
              <span className={`result-status status-${resultado.estado}`}>{estadosAnalise[resultado.estado]}</span>
            </div>
            <div className="result-meta">
              <span>{resultado.categoria}</span>
              <span>{resultado.confianca}% de confiança na avaliação</span>
              <time dateTime={resultado.analisadoEm}>{new Date(resultado.analisadoEm).toLocaleString('pt-PT')}</time>
            </div>
            <p className="result-caveat">A confiança não é uma probabilidade matemática. Sem evidência direta em pelo menos duas fontes independentes, o resultado permanece inconclusivo.</p>
            <p className="result-explanation">{resultado.explicacao}</p>
            {resultado.evidencias.length > 0 && (
              <div className="evidence-list">
                <h3>Publicações relacionadas encontradas</h3>
                {resultado.evidencias.map(item => (
                  <a key={item.url} href={item.url} target="_blank" rel="noopener noreferrer">
                    <strong>{item.titulo}</strong>
                    <span>{item.fonte} · {new Date(item.data).toLocaleDateString('pt-PT')} ↗</span>
                    {item.resumo && <span className="evidence-summary">{item.resumo}</span>}
                  </a>
                ))}
              </div>
            )}
          </section>
        )}
          </>
        )}

        {pagina === 'admin' && (utilizador?.role === 'admin' ? (
          <section className="admin-section" id="admin" aria-labelledby="admin-heading">
            <div className="admin-heading">
              <div><p className="eyebrow">ÁREA RESTRITA</p><h2 id="admin-heading">Painel de administração</h2></div>
              <button type="button" onClick={() => { window.location.hash = '#verificar' }}>Voltar à verificação</button>
            </div>
            {adminErro && <p className="analysis-error" role="alert">{adminErro}</p>}
            {adminEmCurso && <p className="feed-message" role="status">A carregar as funções administrativas…</p>}
            {adminStats && (
              <div className="admin-stats">
                <article><strong>{adminStats.utilizadores}</strong><span>Utilizadores</span></article>
                <article><strong>{adminStats.analises}</strong><span>Análises</span></article>
                <article><strong>{adminStats.noticiasPublicadas}</strong><span>Notícias publicadas</span></article>
              </div>
            )}
            <div className="admin-publications-heading">
              <h3>Notícias editoriais</h3>
              <button type="button" onClick={novaPublicacao}>Nova notícia</button>
            </div>
            <form className="editorial-form" onSubmit={guardarPublicacao}>
              <label>Título
                <input value={formularioPublicacao.titulo} onChange={event => setFormularioPublicacao({ ...formularioPublicacao, titulo: event.target.value })} minLength={5} maxLength={180} required />
              </label>
              <label>Resumo
                <textarea value={formularioPublicacao.resumo} onChange={event => setFormularioPublicacao({ ...formularioPublicacao, resumo: event.target.value })} maxLength={2000} rows={3} required />
              </label>
              <div className="editorial-form-row">
                <label>Categoria
                  <select value={formularioPublicacao.categoria} onChange={event => setFormularioPublicacao({ ...formularioPublicacao, categoria: event.target.value })}>
                    {categorias.filter(item => item !== 'Todas').map(item => <option key={item}>{item}</option>)}
                  </select>
                </label>
                <label>Estado
                  <select value={formularioPublicacao.estado} onChange={event => setFormularioPublicacao({ ...formularioPublicacao, estado: event.target.value as 'draft' | 'published' })}>
                    <option value="draft">Rascunho</option>
                    <option value="published">Publicada</option>
                  </select>
                </label>
              </div>
              <div className="editorial-form-row">
                <label>Nome da fonte
                  <input value={formularioPublicacao.nomeFonte} onChange={event => setFormularioPublicacao({ ...formularioPublicacao, nomeFonte: event.target.value })} minLength={2} maxLength={100} required />
                </label>
                <label>Ligação da fonte (HTTPS)
                  <input type="url" value={formularioPublicacao.urlFonte} onChange={event => setFormularioPublicacao({ ...formularioPublicacao, urlFonte: event.target.value })} required />
                </label>
              </div>
              <label>Ligação da imagem original (opcional)
                <input type="url" value={formularioPublicacao.imagem ?? ''} onChange={event => setFormularioPublicacao({ ...formularioPublicacao, imagem: event.target.value || null })} />
              </label>
              <label className="editorial-featured">
                <input type="checkbox" checked={formularioPublicacao.destacada} onChange={event => setFormularioPublicacao({ ...formularioPublicacao, destacada: event.target.checked })} />
                Destacar na página inicial
              </label>
              {publicacaoErro && <p className="analysis-error" role="alert">{publicacaoErro}</p>}
              <div className="editorial-form-actions">
                {publicacaoId && <button type="button" onClick={novaPublicacao}>Cancelar edição</button>}
                <button type="submit" disabled={publicacaoEmCurso}>{publicacaoEmCurso ? 'A guardar…' : publicacaoId ? 'Guardar alterações' : 'Guardar notícia'}</button>
              </div>
            </form>
            <div className="admin-post-list">
              {adminPublicacoes.map(publicacao => (
                <article key={publicacao.id} className="admin-post">
                  <div><strong>{publicacao.titulo}</strong><span>{publicacao.nomeFonte} · {publicacao.categoria}</span></div>
                  <span className={`post-state ${publicacao.estado}`}>{publicacao.estado === 'published' ? 'Publicada' : 'Rascunho'}</span>
                  {publicacao.destacada && <span className="post-featured">Destaque</span>}
                  <div className="admin-user-actions">
                    <button type="button" onClick={() => editarPublicacao(publicacao)}>Editar</button>
                    <button type="button" onClick={() => void eliminarPublicacao(publicacao)}>Eliminar</button>
                  </div>
                </article>
              ))}
              {adminPublicacoes.length === 0 && <p className="history-empty">Ainda não existem notícias editoriais.</p>}
            </div>
            <h3>Contas registadas</h3>
            {adminContas.length === 0 && <p className="feed-message">Ainda não há contas para gerir.</p>}
            <div className="admin-users">
              {adminContas.map(conta => (
                <article key={conta.id} className="admin-user">
                  <div><strong>{conta.nome}</strong><span>{conta.email}</span></div>
                  <span className={`admin-role ${conta.role}`}>{conta.role === 'admin' ? 'Administrador' : 'Utilizador'}</span>
                  <span className={conta.ativa ? 'account-active' : 'account-disabled'}>{conta.ativa ? 'Ativa' : 'Desativada'}</span>
                  {conta.id !== utilizador.id && (
                    <div className="admin-user-actions">
                      <button type="button" onClick={() => void alterarConta(conta, { role: conta.role === 'admin' ? 'user' : 'admin' })}>
                        {conta.role === 'admin' ? 'Tornar utilizador' : 'Promover a admin'}
                      </button>
                      <button type="button" onClick={() => void alterarConta(conta, { ativa: !conta.ativa })}>
                        {conta.ativa ? 'Desativar' : 'Reativar'}
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          </section>
        ) : (
          <section className="admin-section" id="admin" aria-labelledby="admin-heading">
            <p className="eyebrow">ÁREA RESTRITA</p>
            <h2 id="admin-heading">Painel de administração</h2>
            <p>{utilizador ? 'Esta conta não tem permissões de administrador.' : 'Inicia sessão com uma conta de administrador para aceder a esta área.'}</p>
            {!utilizador && <button className="header-account-action" type="button" onClick={() => { setAuthModo('login'); setAuthMensagem(''); setAuthErro(''); setAuthAberta(true) }}>Iniciar sessão</button>}
          </section>
        ))}

        {pagina === 'noticias' && <section className="news-section" id="noticias" aria-labelledby="news-heading">
          <div className="section-heading">
            <div>
              <p className="eyebrow">O QUE ESTÁ A ACONTECER</p>
              <h2 id="news-heading">Últimas notícias</h2>
            </div>
            <label className="search-box">
              <span aria-hidden="true">⌕</span>
              <input value={pesquisa} onChange={event => setPesquisa(event.target.value)} placeholder="Pesquisar notícias" aria-label="Pesquisar notícias" />
              <kbd>/</kbd>
            </label>
          </div>
          <p className="editorial-note">
            Estas são publicações das fontes identificadas, não uma verificação independente de cada afirmação.
            As imagens só são mostradas quando vêm associadas ao feed original da publicação.
          </p>

          <div className="category-list" aria-label="Filtrar por categoria">
            {categorias.map(item => (
              <button key={item} type="button" aria-pressed={categoria === item} onClick={() => setCategoria(item)}>
                {item}
              </button>
            ))}
          </div>

          {estado === 'loading' && <p className="feed-message" role="status">A carregar publicações das fontes editoriais…</p>}
          {estado === 'error' && (
            <div className="feed-message feed-error" role="alert">
              <strong>Não foi possível carregar as notícias.</strong>
              <span>{erro}</span>
              <button type="button" onClick={() => window.location.reload()}>Tentar novamente</button>
            </div>
          )}
          {estado === 'ready' && !filtradas.length && (
            <p className="feed-message">Não há notícias nesta seleção. As publicações são obtidas das fontes; não usamos artigos de demonstração.</p>
          )}

          <div className="news-grid">
            {filtradas.map((noticia, index) => (
              <article className={`news-card ${index === 0 && categoria === 'Todas' && !pesquisa ? 'news-card-lead' : ''}`} key={noticia.url}>
                <ImagemNoticia noticia={noticia} />
                <div className="news-card-body">
                  <p className="source-line">{noticia.fonte}<span>·</span><time dateTime={noticia.data}>{new Date(noticia.data).toLocaleDateString('pt-PT')}</time></p>
                  <h3><a href={noticia.url} target="_blank" rel="noopener noreferrer">{noticia.titulo}</a></h3>
                  {noticia.resumo && <p className="news-summary">{noticia.resumo}</p>}
                  <a className="read-link" href={noticia.url} target="_blank" rel="noopener noreferrer">Ler na fonte original <span aria-hidden="true">↗</span></a>
                </div>
              </article>
            ))}
          </div>
        </section>}

        {pagina === 'historico' && <section className="history-section" id="historico" aria-labelledby="history-heading">
          <div className="history-heading">
            <div><p className="eyebrow">NESTE NAVEGADOR</p><h2 id="history-heading">Histórico recente</h2></div>
            {(historico.length > 0 || erroHistorico) && <button type="button" onClick={limparHistorico}>Limpar histórico</button>}
          </div>
          {mensagemPersistencia && <p className="storage-warning" role="status">{mensagemPersistencia}</p>}
          {erroHistorico && <p className="storage-warning" role="status">{erroHistorico}</p>}
          {historico.length === 0
            ? <p className="history-empty">As análises que fizeres neste dispositivo aparecem aqui. O histórico é guardado apenas neste navegador.</p>
            : <ul className="history-list">{historico.map((item, index) => (
              <li key={`${item.resultado.analisadoEm}-${index}`}>
                <div className="history-entry">
                  <div className="history-entry-heading">
                    <div><strong>{item.resultado.titulo}</strong><small>{new Date(item.resultado.analisadoEm).toLocaleString('pt-PT')}</small></div>
                    <span className={`result-status status-${item.resultado.estado}`}>{estadosAnalise[item.resultado.estado]}</span>
                  </div>
                  <p className="history-query">{item.texto}</p>
                  <div className="history-entry-actions">
                    <button
                      type="button"
                      className="history-open"
                      onClick={() => {
                        setTextoAnalise(item.texto)
                        setResultado(item.resultado)
                        setErroAnalise('')
                        window.location.hash = '#verificar'
                      }}
                    >
                      Abrir análise
                    </button>
                    <details className="history-details">
                      <summary>Ver notícia completa e evidências ({item.resultado.evidencias.length})</summary>
                      <blockquote>{item.texto}</blockquote>
                      <p>{item.resultado.explicacao}</p>
                      {item.resultado.evidencias.length > 0
                        ? <div className="history-evidence">{item.resultado.evidencias.map(evidencia => (
                            <a key={evidencia.url} href={evidencia.url} target="_blank" rel="noopener noreferrer">
                              <strong>{evidencia.titulo}</strong>
                              <small>{evidencia.fonte} · {new Date(evidencia.data).toLocaleDateString('pt-PT')} ↗</small>
                            </a>
                          ))}</div>
                        : <p>Não foram encontradas publicações relacionadas nesta análise.</p>}
                    </details>
                  </div>
                </div>
              </li>
            ))}</ul>}
        </section>}

        {pagina === 'sobre' && (
          <section className="about-section" id="sobre" aria-labelledby="about-heading">
            <p className="eyebrow">SOBRE O PROJETO</p>
            <h2 id="about-heading">Informação com contexto</h2>
            <p>O VERIFICA.PT ajuda a analisar afirmações e a consultar publicações relacionadas. Os resultados são assistidos por tecnologia e não substituem a verificação editorial independente.</p>
            <p>As fontes são identificadas para que possas consultar o contexto original e formar a tua própria conclusão.</p>
          </section>
        )}
      </main>

      <footer>
        <a className="brand footer-brand" href="#verificar"><span className="brand-mark">V</span><span>VERIFICA<span className="brand-dot">.</span>PT</span></a>
        <p>Informação com contexto. Fontes sempre identificadas.</p>
        <span>© {new Date().getFullYear()} VERIFICA.PT</span>
      </footer>
    </div>
  )
}
