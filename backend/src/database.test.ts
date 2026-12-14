import test from 'node:test'
import assert from 'node:assert/strict'
import { estadoSupabase } from './database.js'

test('identifica ausência de configuração Supabase sem expor chaves', () => {
  const originalUrl = process.env.SUPABASE_URL
  const originalKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  try {
    delete process.env.SUPABASE_URL
    delete process.env.SUPABASE_SERVICE_ROLE_KEY
    assert.equal(estadoSupabase(), 'nao-configurado')

    process.env.SUPABASE_URL = 'https://project.example.supabase.co'
    assert.equal(estadoSupabase(), 'incompleto')

    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-secret-not-a-real-key'
    assert.equal(estadoSupabase(), 'configurado')

    process.env.SUPABASE_URL = 'not-a-url'
    assert.equal(estadoSupabase(), 'incompleto')
  } finally {
    if (originalUrl === undefined) delete process.env.SUPABASE_URL
    else process.env.SUPABASE_URL = originalUrl
    if (originalKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY = originalKey
  }
})
