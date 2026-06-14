'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '../lib/supabase'

export default function RegistroPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [nombre, setNombre] = useState('')
  const [codigoInvitacion, setCodigoInvitacion] = useState('')
  const [error, setError] = useState('')
  const [cargando, setCargando] = useState(false)

  const handleRegistro = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setCargando(true)

    // 1. Verificar que el código de invitación sea válido y no esté usado
    const { data: codigoData, error: codigoError } = await supabase
      .from('codigos_invitacion')
      .select('id, usado')
      .eq('codigo', codigoInvitacion.trim().toUpperCase())
      .single()

    if (codigoError || !codigoData) {
      setError('El código de invitación no existe')
      setCargando(false)
      return
    }

    if (codigoData.usado) {
      setError('Este código ya fue usado por otro usuario')
      setCargando(false)
      return
    }

    // 2. Crear el usuario en Supabase Auth
    const { data: authData, error: authError } = await supabase.auth.signUp({
      email,
      password,
    })

    if (authError) {
      if (authError.message.includes('already registered')) {
        setError('Ese email ya está registrado')
      } else if (authError.message.includes('Password')) {
        setError('La contraseña debe tener al menos 6 caracteres')
      } else {
        setError('Error al crear la cuenta: ' + authError.message)
      }
      setCargando(false)
      return
    }

    if (!authData.user) {
      setError('Algo salió mal. Intentá de nuevo.')
      setCargando(false)
      return
    }

    // 3. Verificar si es el primer usuario (será admin)
    const { count } = await supabase
      .from('usuarios')
      .select('*', { count: 'exact', head: true })

    const esPrimerUsuario = count === 0

    // 4. Crear el registro en la tabla usuarios
    const { error: usuarioError } = await supabase
      .from('usuarios')
      .insert({
        id: authData.user.id,
        email: email,
        nombre: nombre,
        es_admin: esPrimerUsuario,
      })

    if (usuarioError) {
      setError('Error al guardar tus datos: ' + usuarioError.message)
      setCargando(false)
      return
    }

    // 5. Marcar el código como usado
    await supabase
      .from('codigos_invitacion')
      .update({
        usado: true,
        usado_por: authData.user.id,
        usado_en: new Date().toISOString(),
      })
      .eq('id', codigoData.id)

    // 6. Redirigir al dashboard
    router.push('/dashboard')
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-zinc-900 text-white px-4 py-8">
      <div className="w-full max-w-md">
        {/* Encabezado */}
        <div className="text-center mb-8">
          <p className="text-sm tracking-[0.3em] text-yellow-500 mb-2">★ PRODE WORLD CUP ★</p>
          <h1 className="text-4xl font-medium tracking-wider">MULTICONTROL</h1>
          <p className="text-xs text-yellow-500 opacity-70 tracking-[0.2em] mt-2">EDICIÓN 2026</p>
        </div>

        {/* Formulario */}
        <form onSubmit={handleRegistro} className="bg-zinc-800 rounded-lg p-8 border border-yellow-500/20">
          <h2 className="text-2xl text-center mb-6 text-yellow-500">Registro</h2>

          {/* Código de invitación */}
          <div className="mb-4">
            <label className="block text-sm text-zinc-400 mb-2">Código de Invitación</label>
            <input
              type="text"
              value={codigoInvitacion}
              onChange={(e) => setCodigoInvitacion(e.target.value)}
              required
              className="w-full px-4 py-2 bg-zinc-900 border border-zinc-700 rounded text-white focus:outline-none focus:border-yellow-500 transition uppercase"
              placeholder="XXXX-XXXX"
            />
            <p className="text-xs text-zinc-500 mt-1">Pedile el código al admin del prode</p>
          </div>

          {/* Nombre */}
          <div className="mb-4">
            <label className="block text-sm text-zinc-400 mb-2">Tu nombre</label>
            <input
              type="text"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              required
              className="w-full px-4 py-2 bg-zinc-900 border border-zinc-700 rounded text-white focus:outline-none focus:border-yellow-500 transition"
              placeholder="Ej: Tincho"
            />
          </div>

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
              minLength={6}
              className="w-full px-4 py-2 bg-zinc-900 border border-zinc-700 rounded text-white focus:outline-none focus:border-yellow-500 transition"
              placeholder="Mínimo 6 caracteres"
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
            {cargando ? 'Creando cuenta...' : 'Crear cuenta'}
          </button>

          {/* Link a login */}
          <p className="text-center text-sm text-zinc-400 mt-6">
            ¿Ya tenés cuenta?{' '}
            <Link href="/login" className="text-yellow-500 hover:text-yellow-400 transition">
              Iniciá sesión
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