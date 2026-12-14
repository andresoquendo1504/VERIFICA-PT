import test from 'node:test'
import assert from 'node:assert/strict'
import { criarMensagemBoasVindas } from './email.js'

test('o e-mail de criação de conta informa em português e não pede confirmação', () => {
  const mensagem = criarMensagemBoasVindas('pessoa@example.com')

  assert.equal(mensagem.to, 'pessoa@example.com')
  assert.equal(mensagem.subject, 'Conta criada no VERIFICA.PT')
  assert.match(String(mensagem.text), /A tua conta no VERIFICA\.PT foi criada com sucesso/)
  assert.match(String(mensagem.text), /Já podes iniciar sessão/)
  assert.doesNotMatch(`${mensagem.text} ${mensagem.html}`, /https?:\/\/|confirmar e-mail|confirmação/i)
})
