'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '../lib/supabase'

export default function Fase2NoDisponiblePage() {
  const router = useRouter()
  const [cargando, setCargando] = useState(true)
  const [nombre, setNombre] = useState<string>('')

  useEffect(() => {
    const verificar = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        router.push('/login')
        return
      }
      const { data } = await supabase
        .from('usuarios')
        .select('nombre')
        .eq('id', session.user.id)
        .single()
      if (data) setNombre(data.nombre)
      setCargando(false)
    }
    verificar()
  }, [router])

  if (cargando) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-zinc-900 text-white">
        <p className="text-yellow-500">Cargando...</p>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-zinc-900 text-white flex flex-col">
      {/* Header */}
      <header className="bg-zinc-800 border-b border-yellow-500/20">
        <div className="max-w-4xl mx-auto px-4 py-4 flex justify-between items-center">
          <div>
            <p className="text-xs tracking-[0.2em] text-yellow-500">★ PRODE WORLD CUP ★</p>
            <h1 className="text-xl font-medium tracking-wider">MULTICONTROL 2026</h1>
          </div>
          <Link
            href="/dashboard"
            className="text-sm text-zinc-400 hover:text-yellow-500 transition"
          >
            ← Volver al dashboard
          </Link>
        </div>
      </header>

      {/* Contenido */}
      <div className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="max-w-2xl w-full text-center">

          {/* Trofeo grande con halo */}
          <div className="relative inline-block mb-8">
            <div className="absolute inset-0 bg-yellow-500/20 blur-3xl rounded-full"></div>
            <div className="relative text-8xl">🏆</div>
          </div>

          {/* Mensaje principal */}
          <p className="text-xs tracking-[0.3em] text-yellow-500 mb-3">FASE ELIMINATORIA</p>
          <h2 className="text-3xl sm:text-4xl font-medium mb-6 text-white">
            Todavía no está lista
          </h2>

          <div className="bg-zinc-800/50 rounded-lg border border-yellow-500/20 p-6 mb-8">
            <p className="text-zinc-300 mb-4 text-base sm:text-lg">
              {nombre && <span>{nombre}, </span>}
              estamos a full preparándola para que sea épica. ⚡
            </p>
            <p className="text-zinc-400 text-sm sm:text-base">
              La Fase Eliminatoria va a estar disponible{' '}
              <span className="text-yellow-500 font-medium">
                cuando termine la fase de grupos
              </span>
              .
            </p>
            <p className="text-zinc-500 text-sm mt-2">
              Sábado 27 de junio de 2026, después del último partido.
            </p>
          </div>

          {/* Qué viene */}
          <div className="bg-zinc-800/30 rounded-lg border border-zinc-700 p-5 mb-8 text-left">
            <p className="text-xs tracking-[0.2em] text-yellow-500 mb-3">¿QUÉ VA A TENER?</p>
            <ul className="space-y-2 text-sm text-zinc-300">
              <li className="flex items-start gap-2">
                <span className="text-yellow-500">✓</span>
                <span>Bracket completo del Mundial (16avos → final)</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-yellow-500">✓</span>
                <span>Pronósticos partido por partido + penales + podio</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-yellow-500">✓</span>
                <span>Nuevo premio en juego ($50.000 por participante)</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-yellow-500">✓</span>
                <span>Diseño nuevo "Estadio Nocturno" con épica de Mundial 🌟</span>
              </li>
            </ul>
          </div>

          {/* Botones */}
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <Link
              href="/dashboard"
              className="bg-yellow-500 text-zinc-900 font-bold px-8 py-3 rounded hover:bg-yellow-400 transition"
            >
              ← Volver al dashboard
            </Link>
            <Link
              href="/mis-pronosticos"
              className="bg-zinc-800 border border-yellow-500/30 text-yellow-500 px-8 py-3 rounded hover:bg-yellow-500/10 transition"
            >
              📝 Mis Pronósticos Fase 1
            </Link>
          </div>

          <p className="text-xs text-zinc-600 mt-8 italic">
            Te avisaremos cuando esté lista. Mientras tanto, ¡a romper la fase de grupos! ⚽
          </p>

        </div>
      </div>
    </main>
  )
}
