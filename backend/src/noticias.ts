import { classificarCategoria, categorias } from './categorias.js'

export type Noticia = {
  titulo: string
  url: string
  imagem?: string
  fonte: string
  data: string
  resumo: string
  categoria: typeof categorias[number]
}

type Feed = { nome: string; url: string; dominio: string }

const feeds: Feed[] = [
  { nome: 'RTP', url: 'https://www.rtp.pt/noticias/rss', dominio: 'rtp.pt' },
  { nome: 'Observador', url: 'https://observador.pt/feed/', dominio: 'observador.pt' },
  { nome: 'CNN Portugal', url: 'https://cnnportugal.iol.pt/rss', dominio: 'cnnportugal.iol.pt' }
]

function descodificarXml(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_match, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_match, code: string) => String.fromCodePoint(parseInt(code, 16)))
}

function campo(xml: string, nome: string): string {
  const match = new RegExp(`<${nome}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${nome}\\s*>`, 'i').exec(xml)
  return match ? descodificarXml(match[1]).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() : ''
}

function campoBruto(xml: string, nome: string): string {
  const match = new RegExp(`<${nome}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${nome}\\s*>`, 'i').exec(xml)
  return match ? descodificarXml(match[1]) : ''
}

function atributo(tag: string, nome: string): string {
  const match = new RegExp(`(?:^|\\s)${nome}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag)
  return match ? descodificarXml(match[1] ?? match[2]) : ''
}

function urlSegura(valor: string, dominio: string): string | undefined {
  try {
    const url = new URL(valor)
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return undefined
    if (url.hostname !== dominio && !url.hostname.endsWith(`.${dominio}`)) return undefined
    return url.href
  } catch {
    return undefined
  }
}

function pareceImagem(valor: string, tipo = ''): boolean {
  return tipo.toLowerCase().startsWith('image/')
    || /\.(?:avif|gif|jpe?g|png|webp)(?:$|[?#])/i.test(valor)
}

function imagemEditorial(item: string, dominio: string): string | undefined {
  const candidatas: string[] = []
  const tags = item.match(/<(?:media:thumbnail|media:content|enclosure)\b[^>]*>/gi) ?? []

  for (const tag of tags) {
    const nome = /^<([^\s/>]+)/.exec(tag)?.[1]?.toLowerCase()
    const url = atributo(tag, 'url')
    const tipo = atributo(tag, 'type')
    const medium = atributo(tag, 'medium')
    if (url && (nome === 'media:thumbnail' || medium.toLowerCase() === 'image' || pareceImagem(url, tipo))) {
      candidatas.push(url)
    }
  }

  const descricao = campoBruto(item, 'description') || campoBruto(item, 'summary')
  const imagensNaDescricao = descricao.match(/<img\b[^>]*>/gi) ?? []
  for (const tag of imagensNaDescricao) {
    const src = atributo(tag, 'src')
    if (src) candidatas.push(src)
  }

  for (const candidata of candidatas) {
    const url = urlSegura(candidata, dominio)
    if (!url) continue
    const nome = new URL(url).pathname.split('/').pop() ?? ''
    if (/(^|[-_])(default|placeholder|logo|no[-_]?image)([-_.]|$)/i.test(nome)) continue
    return url
  }
  return undefined
}

export function extrairNoticias(xml: string, fonte: string, dominio: string): Noticia[] {
  const itens = xml.match(/<item(?:\s[^>]*)?>[\s\S]*?<\/item\s*>/gi) ?? []
  const noticias: Noticia[] = []

  for (const item of itens) {
    const titulo = campo(item, 'title')
    const url = urlSegura(campo(item, 'link'), dominio)
    const dataTexto = campo(item, 'pubDate') || campo(item, 'published') || campo(item, 'updated')
    const timestamp = Date.parse(dataTexto)
    if (!titulo || !url || !Number.isFinite(timestamp)) continue
    const resumo = campo(item, 'description') || campo(item, 'summary')
    noticias.push({
      titulo,
      url,
      imagem: imagemEditorial(item, dominio),
      fonte,
      data: new Date(timestamp).toISOString(),
      resumo: resumo.slice(0, 500),
      categoria: classificarCategoria(`${titulo} ${resumo}`)
    })
  }

  return noticias
}

export async function obterNoticias(signal?: AbortSignal): Promise<Noticia[]> {
  const resultados = await Promise.allSettled(feeds.map(async feed => {
    const response = await fetch(feed.url, {
      headers: { 'User-Agent': 'VERIFICA.PT/1.0 (leitor de feeds)' },
      signal: signal ?? AbortSignal.timeout(8000)
    })
    if (!response.ok) throw new Error(`${feed.nome}: HTTP ${response.status}`)
    return { feed, noticias: extrairNoticias(await response.text(), feed.nome, feed.dominio) }
  }))

  const noticias = new Map<string, Noticia>()
  for (const resultado of resultados) {
    if (resultado.status === 'rejected') {
      console.warn('Falha ao carregar um feed de notícias:', resultado.reason)
      continue
    }
    if (!resultado.value.noticias.length) {
      console.warn(`O feed ${resultado.value.feed.nome} não devolveu notícias válidas.`)
    }
    for (const noticia of resultado.value.noticias) {
      if (!noticias.has(noticia.url)) noticias.set(noticia.url, noticia)
    }
  }
  if (!noticias.size) throw new Error('Não foi possível obter notícias válidas das fontes RSS configuradas.')
  return [...noticias.values()].sort((a, b) => b.data.localeCompare(a.data))
}
