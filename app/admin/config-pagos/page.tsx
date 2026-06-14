'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '../../lib/supabase'

interface ConfigPagos {
  id: number
  alias: string
  titular: string
  monto_fase_1: number
  monto_fase_2: number
  instrucciones: string
  activo: boolean
  fase_activa: number
  updated_at: string
}

export default function AdminConfigPagosPage() {
  const router = useRouter()
  const [config, setConfig] = useState<ConfigPagos | null>(null)
  const [cargando, setCargando] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [mensaje, setMensaje] = useState('')
  const [tipoMensaje, setTipoMensaje] = useState<'exito' | 'error' | ''>('')

  // Campos editables
  const [alias, setAlias] = useState('')
  const [titular, setTitular] = useState('')
  const [montoFase1, setMontoFase1] = useState(50000)
  const [montoFase2, setMontoFase2] = useState(50000)
  const [instrucciones, setInstrucciones] = useState('')
  const [faseActiva, setFaseActiva] = useState<number>(1)

  useEffect(() => {
    const verificarYCargar = async () => {
      // 1. Verificar sesión
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        router.push('/login')
        return
      }

      // 2. Verificar que sea admin
      const { data: usuario } = await supabase
        .from('usuarios')
        .select('es_admin')
        .eq('id', session.user.id)
        .single()

      if (!usuario?.es_admin) {
        router.push('/dashboard')
        return
      }

      // 3. Cargar configuración
      await cargarConfig()
      setCargando(false)
    }

    verificarYCargar()
  }, [router])

  const cargarConfig = async () => {
    const { data, error } = await supabase
      .from('config_pagos')
      .select('*')
      .order('id', { ascending: true })
      .limit(1)
      .single()

    if (error) {
      console.error('Error al cargar config:', error)
      return
    }

    if (data) {
      setConfig(data)
      setAlias(data.alias)
      setTitular(data.titular)
      setMontoFase1(data.monto_fase_1)
      setMontoFase2(data.monto_fase_2)
      setInstrucciones(data.instrucciones || '')
      setFaseActiva(data.fase_activa || 1)
    }
  }

  const mostrarMensaje = (texto: string, tipo: 'exito' | 'error') => {
    setMensaje(texto)
    setTipoMensaje(tipo)
    setTimeout(() => {
      setMensaje('')
      setTipoMensaje('')
    }, 4000)
  }

  const cambiarFaseActiva = async (nuevaFase: number) => {
    if (!config) return
    if (nuevaFase === faseActiva) return

    const confirmar = window.confirm(
      `¿Estás seguro de cambiar a FASE ${nuevaFase}?\n\n` +
      `Todos los usuarios verán los datos y montos de la Fase ${nuevaFase} ` +
      `en la pantalla de pagos.`
    )
    if (!confirmar) return

    setGuardando(true)

    const { error } = await supabase
      .from('config_pagos')
      .update({ fase_activa: nuevaFase })
      .eq('id', config.id)

    if (error) {
      mostrarMensaje('Error al cambiar la fase: ' + error.message, 'error')
    } else {
      setFaseActiva(nuevaFase)
      mostrarMensaje(`✅ Fase ${nuevaFase} activada`, 'exito')
      await cargarConfig()
    }

    setGuardando(false)
  }
  const guardar = async () => {
    if (!config) return

    // Validaciones básicas
    if (!alias.trim() || !titular.trim()) {
      mostrarMensaje('Alias y titular son obligatorios', 'error')
      return
    }

    if (montoFase1 <= 0 || montoFase2 <= 0) {
      mostrarMensaje('Los montos deben ser mayores a 0', 'error')
      return
    }

    setGuardando(true)

    const { error } = await supabase
      .from('config_pagos')
      .update({
        alias: alias.trim(),
        titular: titular.trim(),
        monto_fase_1: montoFase1,
        monto_fase_2: montoFase2,
        instrucciones: instrucciones.trim(),
        fase_activa: faseActiva,
      })
      .eq('id', config.id)

    if (error) {
      mostrarMensaje('Error al guardar: ' + error.message, 'error')
    } else {
      mostrarMensaje('✅ Configuración guardada correctamente', 'exito')
      await cargarConfig()
    }

    setGuardando(false)
  }

  const formatearMonto = (valor: number) => {
    return new Intl.NumberFormat('es-AR').format(valor)
  }

  if (cargando) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-zinc-900 text-white">
        <p className="text-yellow-500">Cargando...</p>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-zinc-900 text-white">
      {/* Header */}
      <header className="bg-zinc-800 border-b border-yellow-500/20">
        <div className="max-w-4xl mx-auto px-4 py-4 flex justify-between items-center">
          <div>
            <p className="text-xs tracking-[0.2em] text-yellow-500">★ ADMIN PANEL ★</p>
            <h1 className="text-xl font-medium tracking-wider">Configuración de Pagos</h1>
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
      <div className="max-w-4xl mx-auto px-4 py-8">
        {/* Toggle de Fase Activa */}
        <div className="bg-zinc-800 rounded-lg p-6 border-2 border-yellow-500/50 mb-6">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-xl text-yellow-500 mb-1">Fase Activa</h2>
              <p className="text-xs text-zinc-400">
                Los usuarios verán los datos y montos de esta fase en /pagos
              </p>
            </div>
            <span className="text-3xl font-bold text-yellow-500">
              FASE {faseActiva}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 mt-4">
            <button
              onClick={() => cambiarFaseActiva(1)}
              disabled={guardando}
              className={`px-4 py-3 rounded font-medium transition disabled:opacity-50 ${
                faseActiva === 1
                  ? 'bg-yellow-500 text-zinc-900 ring-2 ring-yellow-400'
                  : 'bg-zinc-900 text-zinc-400 border border-zinc-700 hover:border-yellow-500/50'
              }`}
            >
              {faseActiva === 1 ? '✓ ' : ''}Fase 1 – Grupos
            </button>
            <button
              onClick={() => cambiarFaseActiva(2)}
              disabled={guardando}
              className={`px-4 py-3 rounded font-medium transition disabled:opacity-50 ${
                faseActiva === 2
                  ? 'bg-yellow-500 text-zinc-900 ring-2 ring-yellow-400'
                  : 'bg-zinc-900 text-zinc-400 border border-zinc-700 hover:border-yellow-500/50'
              }`}
            >
              {faseActiva === 2 ? '✓ ' : ''}Fase 2 – Eliminatorias
            </button>
          </div>
        </div>
        {/* Info card */}
        <div className="bg-yellow-500/5 border border-yellow-500/20 rounded-lg p-4 mb-6">
          <p className="text-sm text-zinc-300">
            <span className="text-yellow-500 font-medium">ℹ️ </span>
            Estos datos se mostrarán a los usuarios en la pantalla de pagos. Cambialos cuando necesites
            actualizar el alias o los montos por fase.
          </p>
        </div>

        {/* Datos bancarios */}
        <div className="bg-zinc-800 rounded-lg p-6 border border-yellow-500/20 mb-6">
          <h2 className="text-xl text-yellow-500 mb-4">Datos para transferir</h2>

          <div className="space-y-4">
            <div>
              <label className="block text-sm text-zinc-400 mb-1">Alias *</label>
              <input
                type="text"
                value={alias}
                onChange={(e) => setAlias(e.target.value)}
                placeholder="ej: martin.prode.mp"
                className="w-full px-4 py-2 bg-zinc-900 border border-zinc-700 rounded text-white focus:outline-none focus:border-yellow-500 transition"
              />
            </div>

            <div>
              <label className="block text-sm text-zinc-400 mb-1">Titular de la cuenta *</label>
              <input
                type="text"
                value={titular}
                onChange={(e) => setTitular(e.target.value)}
                placeholder="ej: Martín Herrera"
                className="w-full px-4 py-2 bg-zinc-900 border border-zinc-700 rounded text-white focus:outline-none focus:border-yellow-500 transition"
              />
            </div>
          </div>
        </div>

        {/* Montos por fase */}
        <div className="bg-zinc-800 rounded-lg p-6 border border-yellow-500/20 mb-6">
          <h2 className="text-xl text-yellow-500 mb-4">Montos por fase</h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm text-zinc-400 mb-1">
                Fase 1 – Grupos (ARS)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500">$</span>
                <input
                  type="number"
                  value={montoFase1}
                  onChange={(e) => setMontoFase1(Number(e.target.value))}
                  min={0}
                  step={1000}
                  className="w-full pl-8 pr-4 py-2 bg-zinc-900 border border-zinc-700 rounded text-white focus:outline-none focus:border-yellow-500 transition"
                />
              </div>
              <p className="text-xs text-zinc-500 mt-1">
                ${formatearMonto(montoFase1)}
              </p>
            </div>

            <div>
              <label className="block text-sm text-zinc-400 mb-1">
                Fase 2 – Eliminatorias (ARS)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500">$</span>
                <input
                  type="number"
                  value={montoFase2}
                  onChange={(e) => setMontoFase2(Number(e.target.value))}
                  min={0}
                  step={1000}
                  className="w-full pl-8 pr-4 py-2 bg-zinc-900 border border-zinc-700 rounded text-white focus:outline-none focus:border-yellow-500 transition"
                />
              </div>
              <p className="text-xs text-zinc-500 mt-1">
                ${formatearMonto(montoFase2)}
              </p>
            </div>
          </div>
        </div>

        {/* Instrucciones */}
        <div className="bg-zinc-800 rounded-lg p-6 border border-yellow-500/20 mb-6">
          <h2 className="text-xl text-yellow-500 mb-4">Instrucciones para el usuario</h2>
          <textarea
            value={instrucciones}
            onChange={(e) => setInstrucciones(e.target.value)}
            rows={4}
            placeholder="ej: Transferir el monto exacto. Una vez realizada la transferencia, subir el comprobante en esta pantalla."
            className="w-full px-4 py-2 bg-zinc-900 border border-zinc-700 rounded text-white focus:outline-none focus:border-yellow-500 transition resize-none"
          />
          <p className="text-xs text-zinc-500 mt-1">
            Este texto se muestra arriba del botón de subir comprobante.
          </p>
        </div>

        {/* Botón guardar + mensaje */}
        <div className="flex flex-col gap-3">
          <button
            onClick={guardar}
            disabled={guardando}
            className="w-full md:w-auto px-8 py-3 bg-yellow-500 text-zinc-900 font-medium rounded hover:bg-yellow-400 transition disabled:opacity-50"
          >
            {guardando ? 'Guardando...' : '💾 Guardar cambios'}
          </button>

          {mensaje && (
            <p
              className={`text-sm ${
                tipoMensaje === 'exito' ? 'text-green-400' : 'text-red-400'
              }`}
            >
              {mensaje}
            </p>
          )}

          {config && (
            <p className="text-xs text-zinc-500">
              Última actualización: {new Date(config.updated_at).toLocaleString('es-AR')}
            </p>
          )}
        </div>
      </div>
    </main>
  )
}