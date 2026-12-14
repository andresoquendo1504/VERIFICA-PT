export const categorias = [
  'Portugal', 'Mundo', 'Política', 'Sociedade', 'Economia', 'Desporto',
  'Tecnologia', 'Saúde', 'Educação', 'Ciência', 'Ambiente', 'Cultura',
  'Transportes', 'Humor', 'Outros'
] as const

const regras: Array<[typeof categorias[number], string[]]> = [
  ['Transportes', ['comboio', 'ferrovia', 'metro', 'autocarro', 'transportes', 'greve ferrovi']],
  ['Desporto', ['futebol', 'jogador', 'campeonato', 'olímpico', 'tenis', 'basquetebol']],
  ['Saúde', ['saúde', 'hospital', 'vacina', 'médico', 'doença', 'oms']],
  ['Economia', ['economia', 'inflação', 'juros', 'emprego', 'salário', 'banco']],
  ['Tecnologia', ['tecnologia', 'inteligência artificial', 'software', 'internet']],
  ['Educação', ['escola', 'aluno', 'universidade', 'professor', 'educação']],
  ['Ciência', ['ciência', 'cientista', 'investigação', 'estudo científico', 'nasa']],
  ['Ambiente', ['ambiente', 'clima', 'incêndio', 'poluição', 'seca']],
  ['Cultura', ['cultura', 'cinema', 'música', 'festival', 'livro', 'teatro']],
  ['Política', ['política', 'eleições', 'parlamento', 'presidente', 'governo', 'deputado']],
  ['Sociedade', ['sociedade', 'tribunal', 'polícia', 'crime', 'acidente', 'habitação']],
  ['Mundo', ['internacional', 'ucrânia', 'rússia', 'guerra', 'europa', 'estados unidos']]
]

function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt')
}

export function classificarCategoria(texto: string): typeof categorias[number] {
  const normalizado = normalizar(texto)
  let melhor: typeof categorias[number] = 'Outros'
  let pontuacaoMaxima = 0

  for (const [categoria, termos] of regras) {
    const pontuacao = termos.reduce((total, termo) => total + (normalizado.includes(normalizar(termo)) ? 1 : 0), 0)
    if (pontuacao > pontuacaoMaxima) {
      melhor = categoria
      pontuacaoMaxima = pontuacao
    }
  }

  if (melhor !== 'Outros') return melhor
  return /\b(portugal|portugu[eê]s|lisboa|porto|coimbra|braga)\b/i.test(texto) ? 'Portugal' : 'Outros'
}
