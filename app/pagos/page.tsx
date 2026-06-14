'use client'

import { useEffect, useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '../lib/supabase'

interface ConfigPagos {
  id: number
  alias: string
  titular: string
  monto_fase_1: number
  monto_fase_2: number
  instrucciones: string
  fase_activa: number
}

interface Pago {
  id: number
  usuario_id: string
  fase: number
  monto: number
  estado: 'pendiente' | 'en_revision' | 'confirmado' | 'rechazado'
  comprobante_url: string | null
  comprobante_nombre: string | null
  comprobante_tipo: 'image' | 'pdf' | null
  nota_admin: string | null
  fecha_subida: string | null
  fecha_revision: string | null
  updated_at: string
}

export default function PagosPage() {
  const router = useRouter()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [usuarioId, setUsuarioId] = useState<string>('')
  const [config, setConfig] = useState<ConfigPagos | null>(null)
  const [pago, setPago] = useState<Pago | null>(null)
  const [cargando, setCargando] = useState(true)
  const [subiendo, setSubiendo] = useState(false)
  const [mensaje, setMensaje] = useState('')
  const [tipoMensaje, setTipoMensaje] = useState<'exito' | 'error' | ''>('')
  const [aliasCopiado, setAliasCopiado] = useState(false)

  useEffect(() => {
    const cargar = async () => {
      // 1. Verificar sesión
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        router.push('/login')
        return
      }
      setUsuarioId(session.user.id)

      // 2. Cargar config de pagos
      const { data: configData } = await supabase
        .from('config_pagos')
        .select('*')
        .order('id', { ascending: true })
        .limit(1)
        .single()

      if (configData) setConfig(configData)

      // 3. Cargar pago del usuario para la fase activa
      if (configData) {
        const { data: pagoData } = await supabase
          .from('pagos')
          .select('*')
          .eq('usuario_id', session.user.id)
          .eq('fase', configData.fase_activa)
          .maybeSingle()

        if (pagoData) setPago(pagoData)
      }

      setCargando(false)
    }

    cargar()
  }, [router])

  const mostrarMensaje = (texto: string, tipo: 'exito' | 'error') => {
    setMensaje(texto)
    setTipoMensaje(tipo)
    setTimeout(() => {
      setMensaje('')
      setTipoMensaje('')
    }, 5000)
  }

  const copiarAlias = () => {
    if (!config) return
    navigator.clipboard.writeText(config.alias)
    setAliasCopiado(true)
    setTimeout(() => setAliasCopiado(false), 2000)
  }

  const formatearMonto = (valor: number) => {
    return new Intl.NumberFormat('es-AR').format(valor)
  }

  const getMontoActual = () => {
    if (!config) return 0
    return config.fase_activa === 1 ? config.monto_fase_1 : config.monto_fase_2
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !config) return

    // Validar tipo
    const tiposPermitidos = ['image/jpeg', 'image/png', 'image/jpg', 'application/pdf']
    if (!tiposPermitidos.includes(file.type)) {
      mostrarMensaje('Solo se permiten archivos JPG, PNG o PDF', 'error')
      return
    }

    // Validar tamaño (5MB)
    const maxSize = 5 * 1024 * 1024
    if (file.size > maxSize) {
      mostrarMensaje('El archivo no puede superar los 5MB', 'error')
      return
    }

    setSubiendo(true)

    try {
      // 1. Subir a Storage
      const ext = file.name.split('.').pop()?.toLowerCase() || 'bin'
      const timestamp = Date.now()
      const path = `${usuarioId}/fase${config.fase_activa}_${timestamp}.${ext}`

      const { error: uploadError } = await supabase.storage
        .from('comprobantes')
        .upload(path, file, {
          cacheControl: '3600',
          upsert: false,
        })

      if (uploadError) {
        throw new Error('Error al subir el archivo: ' + uploadError.message)
      }

      // 2. Crear o actualizar el pago
      const tipo: 'image' | 'pdf' = file.type === 'application/pdf' ? 'pdf' : 'image'
      const ahora = new Date().toISOString()

      if (pago) {
        // Actualizar pago existente (caso: rechazo previo, resube)
        const { error: updateError } = await supabase
          .from('pagos')
          .update({
            estado: 'en_revision',
            comprobante_url: path,
            comprobante_nombre: file.name,
            comprobante_tipo: tipo,
            fecha_subida: ahora,
            nota_admin: null, // limpiar nota del rechazo anterior
          })
          .eq('id', pago.id)

        if (updateError) throw new Error('Error al actualizar el pago: ' + updateError.message)
      } else {
        // Crear pago nuevo
        const { error: insertError } = await supabase.from('pagos').insert({
          usuario_id: usuarioId,
          fase: config.fase_activa,
          monto: getMontoActual(),
          estado: 'en_revision',
          comprobante_url: path,
          comprobante_nombre: file.name,
          comprobante_tipo: tipo,
          fecha_subida: ahora,
        })

        if (insertError) throw new Error('Error al registrar el pago: ' + insertError.message)
      }

      // 3. Recargar pago
      const { data: pagoActualizado } = await supabase
        .from('pagos')
        .select('*')
        .eq('usuario_id', usuarioId)
        .eq('fase', config.fase_activa)
        .maybeSingle()

      if (pagoActualizado) setPago(pagoActualizado)

      mostrarMensaje('✅ Comprobante subido. Esperá la confirmación del admin.', 'exito')
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error desconocido'
      mostrarMensaje(msg, 'error')
    } finally {
      setSubiendo(false)
      // Limpiar el input
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const disparararFilePicker = () => {
    fileInputRef.current?.click()
  }

  if (cargando) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-zinc-900 text-white">
        <p className="text-yellow-500">Cargando...</p>
      </main>
    )
  }

  if (!config) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-zinc-900 text-white">
        <p className="text-red-400">No se pudo cargar la configuración de pagos</p>
      </main>
    )
  }

  const montoActual = getMontoActual()
  const nombreFase = config.fase_activa === 1 ? 'Fase 1 – Grupos' : 'Fase 2 – Eliminatorias'

  return (
    <main className="min-h-screen bg-zinc-900 text-white">
      {/* Header */}
      <header className="bg-zinc-800 border-b border-yellow-500/20">
        <div className="max-w-3xl mx-auto px-4 py-4 flex justify-between items-center">
          <div>
            <p className="text-xs tracking-[0.2em] text-yellow-500">★ PRODE MUNDIAL 2026 ★</p>
            <h1 className="text-xl font-medium tracking-wider">Pagos</h1>
          </div>
          <Link
            href="/dashboard"
            className="text-sm text-zinc-400 hover:text-yellow-500 transition"
          >
            ← Volver
          </Link>
        </div>
      </header>

      <div className="max-w-3xl mx-auto px-4 py-8">
        {/* Badge de fase actual */}
        <div className="text-center mb-6">
          <span className="inline-block px-4 py-2 bg-yellow-500/10 border border-yellow-500/40 rounded-full text-yellow-500 text-sm font-medium">
            {nombreFase}
          </span>
        </div>

        {/* Card de estado del pago */}
        <EstadoPagoCard pago={pago} montoActual={montoActual} />

        {/* Datos para transferir */}
        <div className="bg-zinc-800 rounded-lg p-6 border border-yellow-500/20 mb-6">
          <h2 className="text-xl text-yellow-500 mb-4">Datos para transferir</h2>

          <div className="space-y-4">
            {/* Monto */}
            <div className="bg-zinc-900 rounded p-4 border border-zinc-700">
              <p className="text-xs text-zinc-500 mb-1">Monto a transferir</p>
              <p className="text-3xl font-bold text-yellow-500">
                ${formatearMonto(montoActual)}
              </p>
              <p className="text-xs text-zinc-500 mt-1">Pesos argentinos</p>
            </div>

            {/* Alias con copiar */}
            <div className="bg-zinc-900 rounded p-4 border border-zinc-700">
              <p className="text-xs text-zinc-500 mb-1">Alias</p>
              <div className="flex items-center justify-between gap-2">
                <p className="text-lg font-mono text-white break-all">{config.alias}</p>
                <button
                  onClick={copiarAlias}
                  className="shrink-0 px-3 py-1.5 bg-yellow-500/10 border border-yellow-500/40 rounded text-yellow-500 hover:bg-yellow-500/20 transition text-sm"
                >
                  {aliasCopiado ? '✓ Copiado' : '📋 Copiar'}
                </button>
              </div>
            </div>

            {/* Titular */}
            <div className="bg-zinc-900 rounded p-4 border border-zinc-700">
              <p className="text-xs text-zinc-500 mb-1">Titular de la cuenta</p>
              <p className="text-lg text-white">{config.titular}</p>
            </div>
          </div>
        </div>

        {/* Instrucciones */}
        {config.instrucciones && (
          <div className="bg-yellow-500/5 border border-yellow-500/20 rounded-lg p-4 mb-6">
            <p className="text-sm text-zinc-300 whitespace-pre-line">
              <span className="text-yellow-500 font-medium">ℹ️ </span>
              {config.instrucciones}
            </p>
          </div>
        )}

        {/* Botón de subir comprobante */}
        {(pago === null || pago.estado === 'rechazado') && (
          <div className="bg-zinc-800 rounded-lg p-6 border border-yellow-500/20">
            <h2 className="text-xl text-yellow-500 mb-4">
              {pago === null ? 'Subir comprobante' : 'Subir nuevo comprobante'}
            </h2>
            <p className="text-sm text-zinc-400 mb-4">
              Adjuntá el comprobante de la transferencia. Formatos: JPG, PNG o PDF. Máximo 5MB.
            </p>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/jpg,application/pdf"
              onChange={handleFileChange}
              className="hidden"
            />

            <button
              onClick={disparararFilePicker}
              disabled={subiendo}
              className="w-full px-6 py-3 bg-yellow-500 text-zinc-900 font-medium rounded hover:bg-yellow-400 transition disabled:opacity-50"
            >
              {subiendo ? 'Subiendo...' : '📤 Elegir y subir comprobante'}
            </button>

            {mensaje && (
              <p
                className={`text-sm mt-3 ${
                  tipoMensaje === 'exito' ? 'text-green-400' : 'text-red-400'
                }`}
              >
                {mensaje}
              </p>
            )}
          </div>
        )}
      </div>
    </main>
  )
}

// Componente: card de estado del pago
function EstadoPagoCard({ pago, montoActual }: { pago: Pago | null; montoActual: number }) {
  const formatearMonto = (valor: number) => new Intl.NumberFormat('es-AR').format(valor)

  // Sin pago aún
  if (pago === null) {
    return (
      <div className="bg-zinc-800 rounded-lg p-6 border-2 border-blue-500/40 mb-6">
        <div className="flex items-start gap-3">
          <span className="text-3xl">💳</span>
          <div className="flex-1">
            <h3 className="text-lg font-medium text-blue-400 mb-1">Pago pendiente</h3>
            <p className="text-sm text-zinc-300">
              Para participar en esta fase, transferí{' '}
              <span className="text-yellow-500 font-medium">${formatearMonto(montoActual)}</span> y
              subí el comprobante abajo.
            </p>
          </div>
        </div>
      </div>
    )
  }

  // En revisión
  if (pago.estado === 'en_revision') {
    return (
      <div className="bg-zinc-800 rounded-lg p-6 border-2 border-yellow-500/40 mb-6">
        <div className="flex items-start gap-3">
          <span className="text-3xl">⏳</span>
          <div className="flex-1">
            <h3 className="text-lg font-medium text-yellow-500 mb-1">Tu pago está en revisión</h3>
            <p className="text-sm text-zinc-300">
              Recibimos tu comprobante. Esperá la confirmación del admin para poder registrar tus
              pronósticos.
            </p>
            {pago.comprobante_nombre && (
              <p className="text-xs text-zinc-500 mt-2">
                Archivo: {pago.comprobante_nombre}
              </p>
            )}
          </div>
        </div>
      </div>
    )
  }

  // Confirmado
  if (pago.estado === 'confirmado') {
    return (
      <div className="bg-zinc-800 rounded-lg p-6 border-2 border-green-500/40 mb-6">
        <div className="flex items-start gap-3">
          <span className="text-3xl">✅</span>
          <div className="flex-1">
            <h3 className="text-lg font-medium text-green-400 mb-1">Pago confirmado</h3>
            <p className="text-sm text-zinc-300">
              Ya estás dentro de esta fase. Andá a la pantalla de pronósticos para registrar tu
              boleta.
            </p>
            <Link
              href="/mis-pronosticos"
              className="inline-block mt-3 text-sm text-yellow-500 hover:text-yellow-400 transition"
            >
              Ir a Mis Pronósticos →
            </Link>
          </div>
        </div>
      </div>
    )
  }

  // Rechazado
  if (pago.estado === 'rechazado') {
    return (
      <div className="bg-zinc-800 rounded-lg p-6 border-2 border-red-500/40 mb-6">
        <div className="flex items-start gap-3">
          <span className="text-3xl">❌</span>
          <div className="flex-1">
            <h3 className="text-lg font-medium text-red-400 mb-1">Comprobante rechazado</h3>
            <p className="text-sm text-zinc-300">
              El admin rechazó tu comprobante. Podés subir uno nuevo abajo.
            </p>
            {pago.nota_admin && (
              <div className="mt-3 p-3 bg-red-500/10 border border-red-500/30 rounded">
                <p className="text-xs text-red-300 font-medium mb-1">Motivo:</p>
                <p className="text-sm text-zinc-300">{pago.nota_admin}</p>
              </div>
            )}
          </div>
        </div>
      </div>
    )
  }

  return null
}