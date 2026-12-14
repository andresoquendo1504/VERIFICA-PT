import test from 'node:test'
import assert from 'node:assert/strict'
import { selecionarEvidencias, validarRespostaModelo } from './analise.js'
import type { Noticia } from './noticias.js'

const noticia: Noticia = {
  titulo: 'Greve ferroviária cancela comboios em Lisboa',
  url: 'https://www.rtp.pt/noticias/pais/greve-ferroviaria',
  fonte: 'RTP',
  data: '2026-12-10T09:00:00.000Z',
  resumo: 'A paralisação dos maquinistas afetou várias ligações ferroviárias.'
    + ' Foram cancelados comboios na região de Lisboa.',
  categoria: 'Transportes'
}

test('encontra artigos com termos específicos coincidentes e não apenas assunto genérico', () => {
  const relacionados = selecionarEvidencias(
    'A greve ferroviária dos maquinistas cancelou comboios na região de Lisboa',
    [noticia]
  )
  const genericos = selecionarEvidencias('Transportes em Portugal hoje', [noticia])

  assert.equal(relacionados.length, 1)
  assert.equal(relacionados[0].fonte, 'RTP')
  assert.equal(genericos.length, 0)
})

test('não permite conclusão falsa quando nenhuma fonte correspondente foi encontrada', () => {
  const resultado = validarRespostaModelo(JSON.stringify({
    titulo: 'Alegação analisada',
    categoria: 'Sociedade',
    estado: 'potencialmente-falso',
    confianca: 92,
    explicacao: 'Não encontrei referências.'
  }), [], 'Alegação sem fontes correspondentes.')

  assert.equal(resultado.estado, 'inconclusivo')
  assert.ok(resultado.confianca <= 35)
  assert.match(resultado.explicacao, /não demonstra que a afirmação seja falsa/)
})

test('uma única fonte não basta para uma classificação conclusiva', () => {
  const resultado = validarRespostaModelo(JSON.stringify({
    titulo: 'Greve ferroviária',
    categoria: 'Transportes',
    estado: 'confiavel',
    confianca: 96,
    explicacao: 'Uma publicação mencionou o acontecimento.'
  }), [{
    titulo: noticia.titulo,
    url: noticia.url,
    fonte: noticia.fonte,
    data: noticia.data
  }], noticia.titulo)

  assert.equal(resultado.estado, 'inconclusivo')
  assert.ok(resultado.confianca <= 35)
  assert.match(resultado.explicacao, /duas fontes editoriais distintas/)
})

test('rejeita classificações e confiança fora do contrato', () => {
  assert.throws(() => validarRespostaModelo(JSON.stringify({
    titulo: 'Alegação analisada',
    categoria: 'Meme',
    estado: 'verdadeiro',
    confianca: 140,
    explicacao: 'Sem suporte.'
  }), [noticia], 'Alegação'))
})
