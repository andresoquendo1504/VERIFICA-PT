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
  assert.equal(relacionados[0].resumo, noticia.resumo)
  assert.equal(genericos.length, 0)
})

test('seleciona primeiro uma evidência de cada fonte independente', () => {
  const duplicadasDaRtp = Array.from({ length: 5 }, (_, index) => ({
    ...noticia,
    url: `https://www.rtp.pt/noticias/pais/greve-${index}`
  }))
  const observador = {
    ...noticia,
    url: 'https://observador.pt/noticias/greve-ferroviaria',
    fonte: 'Observador'
  }
  const evidencias = selecionarEvidencias(
    'A greve ferroviária dos maquinistas cancelou comboios na região de Lisboa',
    [...duplicadasDaRtp, observador]
  )

  assert.deepEqual(evidencias.map(item => item.fonte), ['RTP', 'Observador'])
})

test('encontra fontes relacionadas mesmo quando os termos aparecem no plural', () => {
  const alegacao = 'Nenhum aluno esteve sem aulas a uma disciplina durante uma semana'
  const noticiaRtp = {
    ...noticia,
    titulo: 'Mais de 80 mil alunos estiveram pelo menos uma semana sem aulas a uma disciplina',
    resumo: 'Mais de 4.400 alunos não tiveram aulas a pelo menos uma disciplina.',
    fonte: 'RTP'
  }
  const noticiaObservador = {
    ...noticiaRtp,
    url: 'https://observador.pt/noticias/alunos-sem-aulas',
    titulo: 'Alunos sem aulas. Ministério está a maquilhar os números?',
    resumo: 'A associação fala de alunos sem pelo menos uma disciplina e sem aulas.',
    fonte: 'Observador'
  }
  const evidencias = selecionarEvidencias(alegacao, [noticiaRtp, noticiaObservador])

  assert.deepEqual(evidencias.map(item => item.fonte), ['RTP', 'Observador'])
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

test('duas publicações do mesmo veículo não bastam para uma classificação conclusiva', () => {
  const resultado = validarRespostaModelo(JSON.stringify({
    titulo: 'Greve ferroviária',
    categoria: 'Transportes',
    estado: 'confiavel',
    confianca: 96,
    explicacao: 'Uma publicação mencionou o acontecimento.'
  }), [0, 1].map(index => ({
    titulo: noticia.titulo,
    url: `${noticia.url}-${index}`,
    fonte: noticia.fonte,
    data: noticia.data,
    resumo: noticia.resumo
  })), noticia.titulo)

  assert.equal(resultado.estado, 'inconclusivo')
  assert.ok(resultado.confianca <= 35)
  assert.match(resultado.explicacao, /duas fontes editoriais distintas/)
})

test('permite classificar como confiável quando duas fontes independentes corroboram a alegação', () => {
  const resultado = validarRespostaModelo(JSON.stringify({
    titulo: 'Greve ferroviária',
    categoria: 'Transportes',
    estado: 'confiavel',
    confianca: 91,
    explicacao: 'Duas fontes independentes confirmam o acontecimento.'
  }), ['RTP', 'Observador'].map((fonte, index) => ({
    titulo: noticia.titulo,
    url: `https://${fonte.toLowerCase()}.pt/noticias/greve-${index}`,
    fonte,
    data: noticia.data,
    resumo: noticia.resumo
  })), noticia.titulo)

  assert.equal(resultado.estado, 'confiavel')
  assert.equal(resultado.confianca, 91)
})

test('permite assinalar uma alegação como potencialmente falsa quando duas fontes a contradizem', () => {
  const resultado = validarRespostaModelo(JSON.stringify({
    titulo: 'Alegação sobre a greve ferroviária',
    categoria: 'Transportes',
    estado: 'potencialmente-falso',
    confianca: 88,
    explicacao: 'Duas fontes independentes contradizem a alegação.'
  }), ['RTP', 'Observador'].map((fonte, index) => ({
    titulo: noticia.titulo,
    url: `https://${fonte.toLowerCase()}.pt/noticias/greve-${index}`,
    fonte,
    data: noticia.data,
    resumo: noticia.resumo
  })), noticia.titulo)

  assert.equal(resultado.estado, 'potencialmente-falso')
  assert.equal(resultado.confianca, 88)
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
