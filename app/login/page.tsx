'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '../lib/supabase'

export default function LoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [cargando, setCargando] = useState(false)

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setCargando(true)

    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    })

    if (error) {
      setError('Email o contraseña incorrectos')
      setCargando(false)
    } else {
      router.push('/dashboard')
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-zinc-900 text-white px-4">
      <div className="w-full max-w-md">
        {/* Encabezado */}
        <div className="text-center mb-8">
          <p className="text-sm tracking-[0.3em] text-yellow-500 mb-2">★ PRODE WORLD CUP ★</p>
          <h1 className="text-4xl font-medium tracking-wider">MULTICONTROL</h1>
          <p className="text-xs text-yellow-500 opacity-70 tracking-[0.2em] mt-2">EDICIÓN 2026</p>
        </div>

        {/* Formulario */}
        <form onSubmit={handleLogin} className="bg-zinc-800 rounded-lg p-8 border border-yellow-500/20">
          <h2 className="text-2xl text-center mb-6 text-yellow-500">Iniciar Sesión</h2>

          {/* Email */}
          <div className="mb-4">
            <label className="block text-sm text-zinc-400 mb-2">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full px-4 py-2 bg-zinc-900 border border-zinc-700 rounded text-white focus:outline-none focus:border-yellow-500 transition"
              placeholder="tu@email.com"
            />
          </div>

          {/* Contraseña */}
          <div className="mb-6">
            <label className="block text-sm text-zinc-400 mb-2">Contraseña</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="w-full px-4 py-2 bg-zinc-900 border border-zinc-700 rounded text-white focus:outline-none focus:border-yellow-500 transition"
              placeholder="••••••••"
            />
          </div>

          {/* Error */}
          {error && (
            <div className="mb-4 p-3 bg-red-900/30 border border-red-500/50 rounded text-red-400 text-sm">
              {error}
            </div>
          )}

          {/* Botón */}
          <button
            type="submit"
            disabled={cargando}
            className="w-full bg-yellow-500 text-zinc-900 font-medium py-3 rounded hover:bg-yellow-400 transition disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {cargando ? 'Entrando...' : 'Entrar'}
          </button>

          {/* Link a registro */}
          <p className="text-center text-sm text-zinc-400 mt-6">
            ¿No tenés cuenta?{' '}
            <Link href="/registro" className="text-yellow-500 hover:text-yellow-400 transition">
              Registrate
            </Link>
          </p>
        </form>

        {/* Link volver */}
        <p className="text-center text-xs text-zinc-500 mt-6">
          <Link href="/" className="hover:text-yellow-500 transition">
            ← Volver al inicio
          </Link>
        </p>
      </div>
    </main>
  )
}