'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '../lib/supabase'

interface Usuario {
  id: string
  email: string
  nombre: string
  es_admin: boolean
}

export default function DashboardPage() {
  const router = useRouter()
  const [usuario, setUsuario] = useState<Usuario | null>(null)
  const [cargando, setCargando] = useState(true)

  useEffect(() => {
    const cargarUsuario = async () => {
      const { data: { session } } = await supabase.auth.getSession()

      if (!session) {
        router.push('/login')
        return
      }

      const { data, error } = await supabase
        .from('usuarios')
        .select('id, email, nombre, es_admin')
        .eq('id', session.user.id)
        .single()

      if (error || !data) {
        await supabase.auth.signOut()
        router.push('/login')
        return
      }

      setUsuario(data)
      setCargando(false)
    }

    cargarUsuario()
  }, [router])

  const handleLogout = async () => {
    await supabase.auth.signOut()
    router.push('/')
  }

  if (cargando) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-zinc-900 text-white">
        <p className="text-yellow-500">Cargando...</p>
      </main>
    )
  }

  if (!usuario) return null

  return (
    <main className="min-h-screen bg-zinc-900 text-white">
      {/* Header */}
      <header className="bg-zinc-800 border-b border-yellow-500/20">
        <div className="max-w-6xl mx-auto px-4 py-4 flex justify-between items-center">
          <div>
            <p className="text-xs tracking-[0.2em] text-yellow-500">★ PRODE WORLD CUP ★</p>
            <h1 className="text-xl font-medium tracking-wider">MULTICONTROL 2026</h1>
          </div>
          <button
            onClick={handleLogout}
            className="text-sm text-zinc-400 hover:text-yellow-500 transition"
          >
            Cerrar sesión →
          </button>
        </div>
      </header>

      {/* Contenido principal */}
      <div className="max-w-6xl mx-auto px-4 py-12">
        {/* Saludo */}
        <div className="mb-8 flex justify-between items-start flex-wrap gap-4">
          <div>
            <h2 className="text-3xl mb-2">
              Hola, <span className="text-yellow-500">{usuario.nombre}</span> 👋
            </h2>
            {usuario.es_admin && (
              <div className="inline-block bg-yellow-500 text-zinc-900 text-xs px-3 py-1 rounded-full font-medium">
                👑 ADMIN
              </div>
            )}
          </div>

          {/* Botones de navegación (para todos) */}
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 w-full sm:w-auto">
            <Link
              href="/grupos"
              className="bg-zinc-800 border border-yellow-500/30 text-yellow-500 text-xs sm:text-sm px-3 py-2 rounded hover:bg-yellow-500/10 transition text-center"
            >
              🏆 Grupos
            </Link>
            <Link
              href="/partidos"
              className="bg-zinc-800 border border-yellow-500/30 text-yellow-500 text-xs sm:text-sm px-3 py-2 rounded hover:bg-yellow-500/10 transition text-center"
            >
              📅 Calendario
            </Link>
            <Link
              href="/mis-pronosticos"
              className="bg-zinc-800 border border-yellow-500/30 text-yellow-500 text-xs sm:text-sm px-3 py-2 rounded hover:bg-yellow-500/10 transition text-center"
            >
              📝 Pronósticos
            </Link>
            <Link
              href="/ranking"
              className="bg-zinc-800 border border-yellow-500/30 text-yellow-500 text-xs sm:text-sm px-3 py-2 rounded hover:bg-yellow-500/10 transition text-center"
            >
              🏅 Ranking
            </Link>
            <Link
              href="/calculadora"
              className="bg-zinc-800 border border-yellow-500/30 text-yellow-500 text-xs sm:text-sm px-3 py-2 rounded hover:bg-yellow-500/10 transition text-center"
            >
              🧮 Calculadora
            </Link>
          </div>
        </div>

        {/* Panel de Admin (solo para administradores) */}
        {usuario.es_admin && (
          <div className="mb-8 bg-zinc-800/50 rounded-lg border border-yellow-500/20 p-5">
            <p className="text-xs text-zinc-400 mb-3 tracking-wider flex items-center gap-2">
              <span>👑</span> PANEL DE ADMINISTRACIÓN
            </p>
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
              <Link
                href="/admin/resultados"
                className="bg-zinc-900 border border-zinc-700 text-zinc-200 text-xs sm:text-sm px-3 py-2 rounded hover:border-yellow-500/50 hover:text-yellow-500 transition text-center"
              >
                ⚽ Resultados
              </Link>
              <Link
                href="/admin/config"
                className="bg-zinc-900 border border-zinc-700 text-zinc-200 text-xs sm:text-sm px-3 py-2 rounded hover:border-yellow-500/50 hover:text-yellow-500 transition text-center"
              >
                ⚙️ Configuración
              </Link>
              <Link
                href="/admin/codigos"
                className="bg-zinc-900 border border-zinc-700 text-zinc-200 text-xs sm:text-sm px-3 py-2 rounded hover:border-yellow-500/50 hover:text-yellow-500 transition text-center"
              >
                🎟️ Códigos
              </Link>
              <Link
                href="/admin/pagos"
                className="bg-zinc-900 border border-zinc-700 text-zinc-200 text-xs sm:text-sm px-3 py-2 rounded hover:border-yellow-500/50 hover:text-yellow-500 transition text-center"
              >
                💳 Pagos
              </Link>
              <Link
                href="/admin/config-pagos"
                className="bg-zinc-900 border border-zinc-700 text-zinc-200 text-xs sm:text-sm px-3 py-2 rounded hover:border-yellow-500/50 hover:text-yellow-500 transition text-center"
              >
                🧾 Config Pagos
              </Link>
              <Link
                href="/admin/participantes"
                className="bg-zinc-900 border border-zinc-700 text-zinc-200 text-xs sm:text-sm px-3 py-2 rounded hover:border-yellow-500/50 hover:text-yellow-500 transition text-center"
              >
                👥 Participantes
              </Link>
              {/* Accesos Fase 2 (solo admin) */}
              <Link
                href="/admin/fase2-config"
                className="bg-zinc-900 border border-zinc-700 text-zinc-200 text-xs sm:text-sm px-3 py-2 rounded hover:border-yellow-500/50 hover:text-yellow-500 transition text-center"
              >
                🏆 Config F2
              </Link>
              <Link
                href="/admin/fase2-bracket"
                className="bg-zinc-900 border border-zinc-700 text-zinc-200 text-xs sm:text-sm px-3 py-2 rounded hover:border-yellow-500/50 hover:text-yellow-500 transition text-center"
              >
                🎯 Bracket F2
              </Link>
              <Link
                href="/admin/apodos"
                className="bg-zinc-900 border border-zinc-700 text-zinc-200 text-xs sm:text-sm px-3 py-2 rounded hover:border-yellow-500/50 hover:text-yellow-500 transition text-center"
              >
                🎭 Apodos Bot
              </Link>
            </div>
          </div>
        )}

        {/* Tarjetas de estado */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
          {/* Tarjeta 1: Predicciones */}
          <Link
            href="/mis-pronosticos"
            className="bg-zinc-800 rounded-lg p-6 border border-yellow-500/20 hover:border-yellow-500/50 transition"
          >
            <p className="text-xs text-zinc-400 mb-2 tracking-wider">MIS PREDICCIONES</p>
            <p className="text-2xl font-medium mb-1">Cargar / Ver</p>
            <p className="text-xs text-yellow-500">Antes del cierre: 09/06</p>
          </Link>

          {/* Tarjeta 2: Pago Fase 1 */}
          <Link
            href="/pagos"
            className="bg-zinc-800 rounded-lg p-6 border border-yellow-500/20 hover:border-yellow-500/50 transition"
          >
            <p className="text-xs text-zinc-400 mb-2 tracking-wider">PAGO FASE 1</p>
            <p className="text-2xl font-medium mb-1">$50.000</p>
            <p className="text-xs text-yellow-500">Ver estado del pago</p>
          </Link>

          {/* Tarjeta 3: Tu posición */}
          <Link
            href="/ranking"
            className="bg-zinc-800 rounded-lg p-6 border border-yellow-500/20 hover:border-yellow-500/50 transition"
          >
            <p className="text-xs text-zinc-400 mb-2 tracking-wider">RANKING</p>
            <p className="text-2xl font-medium mb-1">Ver tabla</p>
            <p className="text-xs text-yellow-500">El prode arranca el 11/06</p>
          </Link>
        </div>

        {/* Mensaje principal */}
        <div className="bg-zinc-800 rounded-lg p-8 border border-yellow-500/20 text-center">
          <p className="text-6xl mb-4">🏆</p>
          <h3 className="text-2xl text-yellow-500 mb-2">¡El Mundial está en juego!</h3>
          <p className="text-zinc-400 mb-2">
            Seguí los resultados, chequeá el ranking y preparate para la Fase Eliminatoria. 🔥
          </p>
          <p className="text-sm text-zinc-500">
            Fase de grupos en curso · Fase Eliminatoria: 28/06
          </p>
        </div>

        {/* Cartel informativo: Fase Eliminatoria próximamente */}
        <Link
          href="/fase2-no-disponible"
          className="mt-6 block bg-gradient-to-br from-zinc-800 to-zinc-900 rounded-lg p-6 border border-yellow-500/30 hover:border-yellow-500/60 transition group"
        >
          <div className="flex items-center justify-between flex-wrap gap-4">
            <div className="flex items-center gap-4">
              <div className="text-5xl group-hover:scale-110 transition-transform">🏆</div>
              <div>
                <p className="text-xs tracking-[0.2em] text-yellow-500 mb-1">PRÓXIMAMENTE</p>
                <h3 className="text-xl text-white font-medium">Fase Eliminatoria</h3>
                <p className="text-sm text-zinc-400 mt-1">
                  Disponible cuando termine la fase de grupos
                </p>
                <p className="text-xs text-zinc-500 mt-1">
                  Sábado 27 de junio de 2026, después del último partido
                </p>
              </div>
            </div>
            <div className="text-zinc-500 group-hover:text-yellow-500 transition text-sm">
              Más info →
            </div>
          </div>
        </Link>

        {/* Footer info */}
        <div className="mt-12 text-center">
          <p className="text-xs text-zinc-600">
            Sesión: {usuario.email}
          </p>
        </div>
      </div>
    </main>
  )
}
