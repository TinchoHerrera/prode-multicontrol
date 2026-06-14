'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '../../lib/supabase'

interface Fase2Config {
  id: number
  habilitada: boolean
  bracket_publicado: boolean
  fecha_primer_partido: string | null
  cierre_pronosticos: string | null
  monto_por_participante: number
  estadio_final: string | null
  notas: string | null
}

export default function Fase2ConfigPage() {
  const router = useRouter()
  const [cargando, setCargando] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [esAdmin, setEsAdmin] = useState(false)
  const [config, setConfig] = useState<Fase2Config | null>(null)
  const [mensaje, setMensaje] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)
  const [participantesInscriptos, setParticipantesInscriptos] = useState<number>(0)

  // Campos editables (estados locales)
  const [habilitada, setHabilitada] = useState(false)
  const [fechaPrimerPartido, setFechaPrimerPartido] = useState('')
  const [monto, setMonto] = useState<string>('50000')
  const [estadioFinal, setEstadioFinal] = useState('')
  const [notas, setNotas] = useState('')

  useEffect(() => {
    const cargar = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        router.push('/login')
        return
      }

      const { data: userData } = await supabase
        .from('usuarios')
        .select('es_admin')
        .eq('id', session.user.id)
        .single()

      if (!userData?.es_admin) {
        router.push('/dashboard')
        return
      }
      setEsAdmin(true)

      // Cargar config actual
      const { data: configData, error } = await supabase
        .from('fase2_config')
        .select('*')
        .eq('id', 1)
        .single()

      if (error) {
        setMensaje({ tipo: 'error', texto: 'No se pudo cargar la configuración: ' + error.message })
        setCargando(false)
        return
      }

      setConfig(configData)
      setHabilitada(configData.habilitada)
      setFechaPrimerPartido(
        configData.fecha_primer_partido
          ? new Date(configData.fecha_primer_partido).toISOString().slice(0, 16)
          : ''
      )
      setMonto(String(configData.monto_por_participante ?? 50000))
      setEstadioFinal(configData.estadio_final ?? '')
      setNotas(configData.notas ?? '')

      // Contar participantes inscriptos en Fase 2
      const { count } = await supabase
        .from('usuarios')
        .select('id', { count: 'exact', head: true })
        .eq('fase2_inscripto', true)

      setParticipantesInscriptos(count ?? 0)

      setCargando(false)
    }
    cargar()
  }, [router])

  const calcularCierre = (fecha: string): string | null => {
    if (!fecha) return null
    const d = new Date(fecha)
    d.setHours(d.getHours() - 2)
    return d.toISOString()
  }

  const formatearFecha = (iso: string | null) => {
    if (!iso) return '—'
    const d = new Date(iso)
    return d.toLocaleString('es-AR', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit'
    })
  }

  const guardar = async () => {
    setGuardando(true)
    setMensaje(null)

    // Validaciones
    const montoNum = parseFloat(monto)
    if (isNaN(montoNum) || montoNum < 0) {
      setMensaje({ tipo: 'error', texto: 'El monto tiene que ser un número positivo.' })
      setGuardando(false)
      return
    }

    if (habilitada && !fechaPrimerPartido) {
      setMensaje({ tipo: 'error', texto: 'Si habilitás la Fase 2, tenés que cargar la fecha del primer partido.' })
      setGuardando(false)
      return
    }

    const fechaISO = fechaPrimerPartido ? new Date(fechaPrimerPartido).toISOString() : null
    const cierreISO = calcularCierre(fechaPrimerPartido)

    const { data: { session } } = await supabase.auth.getSession()
    const { error } = await supabase
      .from('fase2_config')
      .update({
        habilitada,
        fecha_primer_partido: fechaISO,
        cierre_pronosticos: cierreISO,
        monto_por_participante: montoNum,
        estadio_final: estadioFinal || null,
        notas: notas || null,
        actualizado_en: new Date().toISOString(),
        actualizado_por: session?.user.id ?? null,
      })
      .eq('id', 1)

    if (error) {
      setMensaje({ tipo: 'error', texto: 'Error al guardar: ' + error.message })
      setGuardando(false)
      return
    }

    setMensaje({ tipo: 'ok', texto: '✅ Configuración guardada correctamente.' })
    setGuardando(false)

    // Refrescar el config local
    const { data: configData } = await supabase
      .from('fase2_config')
      .select('*')
      .eq('id', 1)
      .single()
    if (configData) setConfig(configData)
  }

  if (cargando) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-zinc-900 text-white">
        <p className="text-yellow-500">Cargando configuración...</p>
      </main>
    )
  }

  if (!esAdmin) return null

  const premioTotal = (parseFloat(monto || '0') || 0) * participantesInscriptos
  const cierreCalculado = calcularCierre(fechaPrimerPartido)

  return (
    <main className="min-h-screen bg-zinc-900 text-white">
      <header className="bg-zinc-800 border-b border-yellow-500/20">
        <div className="max-w-4xl mx-auto px-4 py-4 flex justify-between items-center">
          <div>
            <p className="text-xs tracking-[0.2em] text-yellow-500">★ ADMIN · FASE 2 ★</p>
            <h1 className="text-xl font-medium tracking-wider">Configuración Fase Eliminatoria</h1>
          </div>
          <Link href="/dashboard" className="text-sm text-zinc-400 hover:text-yellow-500 transition">
            ← Dashboard
          </Link>
        </div>
      </header>

      <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">

        {/* Mensaje de feedback */}
        {mensaje && (
          <div
            className={`rounded-lg p-4 text-sm ${
              mensaje.tipo === 'ok'
                ? 'bg-green-500/10 border border-green-500/30 text-green-300'
                : 'bg-red-500/10 border border-red-500/30 text-red-300'
            }`}
          >
            {mensaje.texto}
          </div>
        )}

        {/* Toggle Fase 2 habilitada */}
        <div className="bg-zinc-800 rounded-lg border border-yellow-500/20 p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-medium text-yellow-500 mb-1">
                🏆 Fase Eliminatoria
              </h2>
              <p className="text-sm text-zinc-400">
                {habilitada
                  ? '✅ Habilitada · Los participantes pueden ver y sumarse a Fase 2'
                  : '🔒 Bloqueada · Los participantes no ven nada de Fase 2 todavía'}
              </p>
            </div>
            <button
              onClick={() => setHabilitada(!habilitada)}
              className={`relative inline-flex h-8 w-14 items-center rounded-full transition ${
                habilitada ? 'bg-yellow-500' : 'bg-zinc-600'
              }`}
            >
              <span
                className={`inline-block h-6 w-6 transform rounded-full bg-white transition ${
                  habilitada ? 'translate-x-7' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>

        {/* Datos del torneo */}
        <div className="bg-zinc-800 rounded-lg border border-yellow-500/20 p-6 space-y-5">
          <h2 className="text-lg font-medium text-yellow-500">📅 Datos del torneo</h2>

          <div>
            <label className="block text-sm text-zinc-300 mb-2">
              Fecha y hora del primer partido de 16avos
              <span className="text-zinc-500 text-xs ml-2">(de acá se calcula el cierre)</span>
            </label>
            <input
              type="datetime-local"
              value={fechaPrimerPartido}
              onChange={(e) => setFechaPrimerPartido(e.target.value)}
              className="w-full bg-zinc-900 border border-zinc-700 rounded px-4 py-2 text-white focus:border-yellow-500 focus:outline-none"
            />
            {cierreCalculado && (
              <p className="text-xs text-zinc-400 mt-2">
                ⏰ Cierre de pronósticos calculado:{' '}
                <span className="text-yellow-500 font-medium">{formatearFecha(cierreCalculado)}</span>
                <span className="text-zinc-500 ml-2">(2 horas antes)</span>
              </p>
            )}
          </div>

          <div>
            <label className="block text-sm text-zinc-300 mb-2">
              Estadio de la final <span className="text-zinc-500 text-xs">(opcional)</span>
            </label>
            <input
              type="text"
              placeholder="Ej: MetLife Stadium, New Jersey"
              value={estadioFinal}
              onChange={(e) => setEstadioFinal(e.target.value)}
              className="w-full bg-zinc-900 border border-zinc-700 rounded px-4 py-2 text-white focus:border-yellow-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Monto y premio */}
        <div className="bg-zinc-800 rounded-lg border border-yellow-500/20 p-6 space-y-5">
          <h2 className="text-lg font-medium text-yellow-500">💰 Premio</h2>

          <div>
            <label className="block text-sm text-zinc-300 mb-2">
              Monto por participante (en pesos)
            </label>
            <input
              type="number"
              min="0"
              step="1000"
              value={monto}
              onChange={(e) => setMonto(e.target.value)}
              className="w-full bg-zinc-900 border border-zinc-700 rounded px-4 py-2 text-white focus:border-yellow-500 focus:outline-none"
            />
          </div>

          <div className="bg-zinc-900/60 rounded-lg p-4 border border-yellow-500/10">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-xs text-zinc-400 mb-1">Participantes inscriptos</p>
                <p className="text-2xl font-bold text-white">{participantesInscriptos}</p>
              </div>
              <div>
                <p className="text-xs text-zinc-400 mb-1">Premio total estimado</p>
                <p className="text-2xl font-bold text-yellow-500">
                  ${premioTotal.toLocaleString('es-AR')}
                </p>
              </div>
            </div>
            <p className="text-xs text-zinc-500 mt-3 italic">
              El premio se actualiza automáticamente a medida que más participantes se sumen y paguen.
            </p>
          </div>
        </div>

        {/* Notas internas */}
        <div className="bg-zinc-800 rounded-lg border border-yellow-500/20 p-6">
          <h2 className="text-lg font-medium text-yellow-500 mb-3">📝 Notas internas</h2>
          <textarea
            placeholder="Anotaciones para vos (no se muestran a participantes)"
            value={notas}
            onChange={(e) => setNotas(e.target.value)}
            rows={3}
            className="w-full bg-zinc-900 border border-zinc-700 rounded px-4 py-2 text-white focus:border-yellow-500 focus:outline-none resize-none"
          />
        </div>

        {/* Botón guardar */}
        <div className="flex justify-end gap-3 pt-4">
          <Link
            href="/dashboard"
            className="px-6 py-3 rounded text-zinc-400 hover:text-white transition"
          >
            Cancelar
          </Link>
          <button
            onClick={guardar}
            disabled={guardando}
            className="bg-yellow-500 text-zinc-900 font-bold px-8 py-3 rounded hover:bg-yellow-400 transition disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {guardando ? 'Guardando...' : '💾 Guardar configuración'}
          </button>
        </div>

        {/* Info de estado */}
        {config && (
          <div className="text-xs text-zinc-500 text-center pt-4 border-t border-zinc-800">
            <p>
              Bracket publicado:{' '}
              <span className={config.bracket_publicado ? 'text-green-400' : 'text-zinc-400'}>
                {config.bracket_publicado ? 'SÍ' : 'NO (todavía no cargaste los 32 equipos)'}
              </span>
            </p>
            <p className="mt-1">
              Para publicar el bracket, andá a{' '}
              <Link href="/admin/fase2-bracket" className="text-yellow-500 hover:underline">
                /admin/fase2-bracket
              </Link>{' '}
              y cargá los 32 equipos clasificados.
            </p>
          </div>
        )}
      </div>
    </main>
  )
}
