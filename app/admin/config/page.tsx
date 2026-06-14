'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '../../lib/supabase'

interface ConfigItem {
  clave: string
  valor: string
  descripcion: string | null
}

type ModoResultados = 'manual' | 'api'

export default function AdminConfigPage() {
  const router = useRouter()
  const [esAdmin, setEsAdmin] = useState(false)
  const [cargando, setCargando] = useState(true)

  // Estado del modo
  const [modoActual, setModoActual] = useState<ModoResultados>('manual')
  const [modoEditando, setModoEditando] = useState<ModoResultados>('manual')
  const [guardandoModo, setGuardandoModo] = useState(false)
  const [msgModo, setMsgModo] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)

  // Estado de fechas
  const [cierreFase1, setCierreFase1] = useState('')
  const [cierreFase2, setCierreFase2] = useState('')
  const [guardandoFechas, setGuardandoFechas] = useState(false)
  const [msgFechas, setMsgFechas] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)

  useEffect(() => {
    const cargar = async () => {
      // Verificar sesión
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        router.push('/login')
        return
      }

      // Verificar admin
      const { data: usuario } = await supabase
        .from('usuarios')
        .select('es_admin')
        .eq('id', session.user.id)
        .single()

      if (!usuario?.es_admin) {
        router.push('/dashboard')
        return
      }

      setEsAdmin(true)

      // Cargar configuración
      const { data: configData } = await supabase
        .from('configuracion')
        .select('clave, valor, descripcion')

      if (configData) {
        configData.forEach((c: ConfigItem) => {
          if (c.clave === 'modo_resultados') {
            const modo = (c.valor === 'api' ? 'api' : 'manual') as ModoResultados
            setModoActual(modo)
            setModoEditando(modo)
          } else if (c.clave === 'cierre_fase1') {
            // Convertir ISO a formato datetime-local (YYYY-MM-DDTHH:mm)
            setCierreFase1(isoADatetimeLocal(c.valor))
          } else if (c.clave === 'cierre_fase2') {
            setCierreFase2(isoADatetimeLocal(c.valor))
          }
        })
      }

      setCargando(false)
    }

    cargar()
  }, [router])

  // Convierte ISO con timezone a formato datetime-local
  const isoADatetimeLocal = (iso: string): string => {
    const fecha = new Date(iso)
    const yyyy = fecha.getFullYear()
    const mm = String(fecha.getMonth() + 1).padStart(2, '0')
    const dd = String(fecha.getDate()).padStart(2, '0')
    const hh = String(fecha.getHours()).padStart(2, '0')
    const min = String(fecha.getMinutes()).padStart(2, '0')
    return `${yyyy}-${mm}-${dd}T${hh}:${min}`
  }

  // Convierte datetime-local a ISO con timezone Argentina (UTC-3)
  const datetimeLocalAIso = (dt: string): string => {
    // dt viene como "2026-06-09T23:59"
    return `${dt}:00-03:00`
  }

  const guardarModo = async () => {
    setGuardandoModo(true)
    setMsgModo(null)

    const { error } = await supabase
      .from('configuracion')
      .update({
        valor: modoEditando,
        actualizado_en: new Date().toISOString(),
      })
      .eq('clave', 'modo_resultados')

    setGuardandoModo(false)

    if (error) {
      setMsgModo({ tipo: 'error', texto: `Error: ${error.message}` })
    } else {
      setModoActual(modoEditando)
      setMsgModo({ tipo: 'ok', texto: '✓ Modo actualizado' })
      setTimeout(() => setMsgModo(null), 3000)
    }
  }

  const guardarFechas = async () => {
    setGuardandoFechas(true)
    setMsgFechas(null)

    if (!cierreFase1 || !cierreFase2) {
      setMsgFechas({ tipo: 'error', texto: 'Las dos fechas son obligatorias' })
      setGuardandoFechas(false)
      return
    }

    const iso1 = datetimeLocalAIso(cierreFase1)
    const iso2 = datetimeLocalAIso(cierreFase2)

    const { error: error1 } = await supabase
      .from('configuracion')
      .update({ valor: iso1, actualizado_en: new Date().toISOString() })
      .eq('clave', 'cierre_fase1')

    const { error: error2 } = await supabase
      .from('configuracion')
      .update({ valor: iso2, actualizado_en: new Date().toISOString() })
      .eq('clave', 'cierre_fase2')

    setGuardandoFechas(false)

    if (error1 || error2) {
      setMsgFechas({
        tipo: 'error',
        texto: `Error: ${error1?.message || error2?.message}`,
      })
    } else {
      setMsgFechas({ tipo: 'ok', texto: '✓ Fechas actualizadas' })
      setTimeout(() => setMsgFechas(null), 3000)
    }
  }

  if (cargando) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-zinc-900 text-white">
        <p className="text-yellow-500">Cargando...</p>
      </main>
    )
  }

  if (!esAdmin) return null

  const modoModificado = modoActual !== modoEditando

  return (
    <main className="min-h-screen bg-zinc-900 text-white">
      {/* Header */}
      <header className="bg-zinc-800 border-b border-yellow-500/20">
        <div className="max-w-4xl mx-auto px-4 py-4 flex justify-between items-center">
          <div>
            <p className="text-xs tracking-[0.2em] text-yellow-500">★ ADMIN ★</p>
            <h1 className="text-xl font-medium tracking-wider">Configuración</h1>
          </div>
          <Link
            href="/dashboard"
            className="text-sm text-zinc-400 hover:text-yellow-500 transition"
          >
            ← Dashboard
          </Link>
        </div>
      </header>

      <div className="max-w-4xl mx-auto px-4 py-8 space-y-8">
        {/* Modo de resultados */}
        <section className="bg-zinc-800 rounded-lg border border-yellow-500/20 p-6">
          <div className="flex items-start justify-between mb-4 flex-wrap gap-2">
            <div>
              <h2 className="text-xl text-yellow-500 mb-1">⚙️ Modo de carga de resultados</h2>
              <p className="text-xs text-zinc-400">
                Controla si los resultados se cargan manualmente o desde la API.
              </p>
            </div>
            <span
              className={`text-xs px-3 py-1 rounded-full font-medium ${
                modoActual === 'manual'
                  ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                  : 'bg-green-500/20 text-green-400 border border-green-500/30'
              }`}
            >
              Modo actual: {modoActual.toUpperCase()}
            </span>
          </div>

          {/* Toggle visual */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 my-6">
            {/* Manual */}
            <button
              onClick={() => setModoEditando('manual')}
              className={`text-left p-4 rounded-lg border-2 transition ${
                modoEditando === 'manual'
                  ? 'bg-blue-500/10 border-blue-500'
                  : 'bg-zinc-900/50 border-zinc-700 hover:border-zinc-500'
              }`}
            >
              <div className="flex items-center gap-2 mb-2">
                <span className="text-2xl">✋</span>
                <h3 className="font-bold text-white">MANUAL</h3>
                {modoEditando === 'manual' && (
                  <span className="ml-auto text-blue-400 text-xs">● Seleccionado</span>
                )}
              </div>
              <p className="text-xs text-zinc-400">
                Vos cargás cada resultado desde /admin/resultados. La API queda totalmente
                desactivada. Recomendado para máximo control.
              </p>
            </button>

            {/* API */}
            <button
              onClick={() => setModoEditando('api')}
              className={`text-left p-4 rounded-lg border-2 transition ${
                modoEditando === 'api'
                  ? 'bg-green-500/10 border-green-500'
                  : 'bg-zinc-900/50 border-zinc-700 hover:border-zinc-500'
              }`}
            >
              <div className="flex items-center gap-2 mb-2">
                <span className="text-2xl">🤖</span>
                <h3 className="font-bold text-white">API</h3>
                {modoEditando === 'api' && (
                  <span className="ml-auto text-green-400 text-xs">● Seleccionado</span>
                )}
              </div>
              <p className="text-xs text-zinc-400">
                Sincronización automática desde Football-Data.org. Podés sobreescribir cualquier
                resultado a mano cuando quieras.
              </p>
            </button>
          </div>

          {/* Botón guardar */}
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              {msgModo && (
                <span
                  className={`text-sm ${
                    msgModo.tipo === 'ok' ? 'text-green-400' : 'text-red-400'
                  }`}
                >
                  {msgModo.texto}
                </span>
              )}
            </div>
            <button
              onClick={guardarModo}
              disabled={!modoModificado || guardandoModo}
              className="px-5 py-2 bg-yellow-500 text-zinc-900 rounded font-medium hover:bg-yellow-400 transition disabled:opacity-30 disabled:cursor-not-allowed"
            >
              {guardandoModo ? 'Guardando...' : 'Guardar modo'}
            </button>
          </div>
        </section>

        {/* Fechas de cierre */}
        <section className="bg-zinc-800 rounded-lg border border-yellow-500/20 p-6">
          <h2 className="text-xl text-yellow-500 mb-1">📅 Fechas de cierre de pronósticos</h2>
          <p className="text-xs text-zinc-400 mb-4">
            Después de estas fechas, los usuarios no pueden modificar sus predicciones. Hora
            Argentina (UTC-3).
          </p>

          <div className="space-y-4">
            <div>
              <label className="block text-sm text-zinc-400 mb-1">
                Cierre Fase 1 (grupos)
              </label>
              <input
                type="datetime-local"
                value={cierreFase1}
                onChange={(e) => setCierreFase1(e.target.value)}
                className="w-full md:w-auto px-3 py-2 bg-zinc-900 border border-zinc-700 rounded text-white focus:border-yellow-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-sm text-zinc-400 mb-1">
                Cierre Fase 2 (eliminatorias)
              </label>
              <input
                type="datetime-local"
                value={cierreFase2}
                onChange={(e) => setCierreFase2(e.target.value)}
                className="w-full md:w-auto px-3 py-2 bg-zinc-900 border border-zinc-700 rounded text-white focus:border-yellow-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-between flex-wrap gap-3 mt-6">
            <div>
              {msgFechas && (
                <span
                  className={`text-sm ${
                    msgFechas.tipo === 'ok' ? 'text-green-400' : 'text-red-400'
                  }`}
                >
                  {msgFechas.texto}
                </span>
              )}
            </div>
            <button
              onClick={guardarFechas}
              disabled={guardandoFechas}
              className="px-5 py-2 bg-yellow-500 text-zinc-900 rounded font-medium hover:bg-yellow-400 transition disabled:opacity-30 disabled:cursor-not-allowed"
            >
              {guardandoFechas ? 'Guardando...' : 'Guardar fechas'}
            </button>
          </div>
        </section>

        {/* Info adicional */}
        <section className="bg-zinc-900/50 rounded-lg border border-zinc-700 p-4">
          <p className="text-xs text-zinc-500 text-center">
            💡 Cambiar a modo API solo si la sincronización automática está testeada. En caso de
            duda, mantené MANUAL durante el Mundial.
          </p>
        </section>
      </div>
    </main>
  )
}