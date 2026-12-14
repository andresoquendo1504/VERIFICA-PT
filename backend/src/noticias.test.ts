import test from 'node:test'
import assert from 'node:assert/strict'
import { extrairNoticias } from './noticias.js'
import { classificarCategoria } from './categorias.js'

test('extrai artigos válidos do domínio de origem e preserva dados reais do feed', () => {
  const xml = `<?xml version="1.0"?>
    <rss><channel>
      <item>
        <title><![CDATA[Greve ferroviária provoca atrasos]]></title>
        <link>https://www.rtp.pt/noticias/pais/greve</link>
        <pubDate>Tue, 09 Dec 2025 10:00:00 GMT</pubDate>
        <description>Circulação ferroviária afetada.</description>
      </item>
      <item>
        <title>Ligação suspeita</title>
        <link>https://noticias-falsas.example/item</link>
        <pubDate>Tue, 09 Dec 2025 10:00:00 GMT</pubDate>
      </item>
      <item>
        <title>Data em falta</title>
        <link>https://www.rtp.pt/noticias/pais/sem-data</link>
      </item>
    </channel></rss>`

  const noticias = extrairNoticias(xml, 'RTP', 'rtp.pt')
  assert.equal(noticias.length, 1)
  assert.equal(noticias[0].titulo, 'Greve ferroviária provoca atrasos')
  assert.equal(noticias[0].categoria, 'Transportes')
  assert.equal(noticias[0].resumo, 'Circulação ferroviária afetada.')
})

test('extrai a fotografia editorial do HTML incluído na descrição RSS', () => {
  const xml = `<rss><channel><item>
    <title>Notícia com fotografia</title>
    <link>https://www.rtp.pt/noticias/pais/fotografia</link>
    <pubDate>Tue, 09 Dec 2025 10:00:00 GMT</pubDate>
    <description><![CDATA[<img src="https://cdn-images.rtp.pt/icm/noticias/foto.jpg?w=350&amp;q=50"/> Resumo.]]></description>
  </item></channel></rss>`

  const noticias = extrairNoticias(xml, 'RTP', 'rtp.pt')
  assert.equal(noticias[0].imagem, 'https://cdn-images.rtp.pt/icm/noticias/foto.jpg?w=350&q=50')
})

test('aceita imagens RSS do domínio da fonte e rejeita imagens genéricas ou externas', () => {
  const xml = `<rss><channel>
    <item>
      <title>Imagem específica</title>
      <link>https://www.rtp.pt/noticias/pais/especifica</link>
      <pubDate>Tue, 09 Dec 2025 10:00:00 GMT</pubDate>
      <media:thumbnail xmlns:media="http://search.yahoo.com/mrss/" url="https://cdn-images.rtp.pt/noticias/foto.png"/>
    </item>
    <item>
      <title>Imagem genérica</title>
      <link>https://www.rtp.pt/noticias/pais/generica</link>
      <pubDate>Tue, 09 Dec 2025 10:00:00 GMT</pubDate>
      <description><![CDATA[<img src="https://cdn-images.rtp.pt/noticias/images/default_rtpnoticias.png"/>]]></description>
    </item>
    <item>
      <title>Imagem externa</title>
      <link>https://www.rtp.pt/noticias/pais/externa</link>
      <pubDate>Tue, 09 Dec 2025 10:00:00 GMT</pubDate>
      <enclosure url="https://images.example/foto.jpg" type="image/jpeg"/>
    </item>
  </channel></rss>`

  const noticias = extrairNoticias(xml, 'RTP', 'rtp.pt')
  assert.equal(noticias[0].imagem, 'https://cdn-images.rtp.pt/noticias/foto.png')
  assert.equal(noticias[1].imagem, undefined)
  assert.equal(noticias[2].imagem, undefined)
})

test('notícia política internacional não é classificada como humor', () => {
  assert.equal(classificarCategoria('Trump e Putin discutem política internacional'), 'Política')
})
