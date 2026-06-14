'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '../../lib/supabase'

interface Usuario {
  id: string
  nombre: string
  apodo: string | null
  email: string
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
  created_at: string
  updated_at: string
  usuarios: Usuario | null
}

type FiltroFase = 'todas' | '1' | '2'
type FiltroEstado = 'todos' | 'pendiente' | 'en_revision' | 'confirmado' | 'rechazado'

export default function AdminPagosPage() {
  const router = useRouter()
  const [pagos, setPagos] = useState<Pago[]>([])
  const [cargando, setCargando] = useState(true)
  const [filtroFase, setFiltroFase] = useState<FiltroFase>('todas')
  const [filtroEstado, setFiltroEstado] = useState<FiltroEstado>('todos')
  const [pagoSeleccionado, setPagoSeleccionado] = useState<Pago | null>(null)
  const [urlComprobante, setUrlComprobante] = useState<string>('')
  const [notaRechazo, setNotaRechazo] = useState('')
  const [procesando, setProcesando] = useState(false)
  const [mensaje, setMensaje] = useState('')
  const [tipoMensaje, setTipoMensaje] = useState<'exito' | 'error' | ''>('')

  useEffect(() => {
    const verificarYCargar = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        router.push('/login')
        return
      }

      const { data: usuario } = await supabase
        .from('usuarios')
        .select('es_admin')
        .eq('id', session.user.id)
        .single()

      if (!usuario?.es_admin) {
        router.push('/dashboard')
        return
      }

      await cargarPagos()
      setCargando(false)
    }

    verificarYCargar()
  }, [router])

  const cargarPagos = async () => {
    const { data, error } = await supabase
      .from('pagos')
      .select('*, usuarios:usuario_id (id, nombre, apodo, email)')
      .order('fecha_subida', { ascending: false })

    if (error) {
      console.error('Error al cargar pagos:', error)
      return
    }

    if (data) setPagos(data as Pago[])
  }

  const mostrarMensaje = (texto: string, tipo: 'exito' | 'error') => {
    setMensaje(texto)
    setTipoMensaje(tipo)
    setTimeout(() => {
      setMensaje('')
      setTipoMensaje('')
    }, 4000)
  }

  const pagosFiltrados = pagos
    .filter((p) => {
      if (filtroFase !== 'todas' && p.fase !== Number(filtroFase)) return false
      if (filtroEstado !== 'todos' && p.estado !== filtroEstado) return false
      return true
    })
    .sort((a, b) => {
      const prioridad = (estado: string) => {
        if (estado === 'en_revision') return 0
        if (estado === 'pendiente') return 1
        return 2
      }
      const diff = prioridad(a.estado) - prioridad(b.estado)
      if (diff !== 0) return diff
      const fechaA = a.fecha_subida || a.created_at
      const fechaB = b.fecha_subida || b.created_at
      return new Date(fechaB).getTime() - new Date(fechaA).getTime()
    })

  const contadores = {
    todos: pagos.length,
    pendiente: pagos.filter((p) => p.estado === 'pendiente').length,
    en_revision: pagos.filter((p) => p.estado === 'en_revision').length,
    confirmado: pagos.filter((p) => p.estado === 'confirmado').length,
    rechazado: pagos.filter((p) => p.estado === 'rechazado').length,
  }

  const abrirDetalle = async (pago: Pago) => {
    setPagoSeleccionado(pago)
    setNotaRechazo('')
    setUrlComprobante('')

    if (pago.comprobante_url) {
      const { data, error } = await supabase.storage
        .from('comprobantes')
        .createSignedUrl(pago.comprobante_url, 3600)

      if (error) {
        console.error('Error al generar URL firmada:', error)
      } else if (data) {
        setUrlComprobante(data.signedUrl)
      }
    }
  }

  const cerrarDetalle = () => {
    setPagoSeleccionado(null)
    setUrlComprobante('')
    setNotaRechazo('')
  }

  const confirmarPago = async () => {
    if (!pagoSeleccionado) return
    setProcesando(true)

    const { data: { session } } = await supabase.auth.getSession()
    if (!session) return

    const { error } = await supabase
      .from('pagos')
      .update({
        estado: 'confirmado',
        fecha_revision: new Date().toISOString(),
        revisado_por: session.user.id,
        nota_admin: null,
      })
      .eq('id', pagoSeleccionado.id)

    if (error) {
      mostrarMensaje('Error al confirmar: ' + error.message, 'error')
    } else {
      mostrarMensaje('Pago confirmado correctamente', 'exito')
      await cargarPagos()
      cerrarDetalle()
    }

    setProcesando(false)
  }

  const rechazarPago = async () => {
    if (!pagoSeleccionado) return

    if (!notaRechazo.trim()) {
      mostrarMensaje('Tenes que indicar un motivo para rechazar el pago', 'error')
      return
    }

    setProcesando(true)

    const { data: { session } } = await supabase.auth.getSession()
    if (!session) return

    const { error } = await supabase
      .from('pagos')
      .update({
        estado: 'rechazado',
        fecha_revision: new Date().toISOString(),
        revisado_por: session.user.id,
        nota_admin: notaRechazo.trim(),
      })
      .eq('id', pagoSeleccionado.id)

    if (error) {
      mostrarMensaje('Error al rechazar: ' + error.message, 'error')
    } else {
      mostrarMensaje('Pago rechazado. El usuario podra subir un nuevo comprobante.', 'exito')
      await cargarPagos()
      cerrarDetalle()
    }

    setProcesando(false)
  }

  const formatearMonto = (valor: number) =>
    new Intl.NumberFormat('es-AR').format(valor)

  const formatearFecha = (fecha: string | null) => {
    if (!fecha) return '-'
    return new Date(fecha).toLocaleString('es-AR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  const estiloEstado = (estado: string) => {
    if (estado === 'en_revision') return 'bg-yellow-500/10 text-yellow-400 border-yellow-500/40'
    if (estado === 'confirmado') return 'bg-green-500/10 text-green-400 border-green-500/40'
    if (estado === 'rechazado') return 'bg-red-500/10 text-red-400 border-red-500/40'
    return 'bg-blue-500/10 text-blue-400 border-blue-500/40'
  }

  const labelEstado = (estado: string) => {
    if (estado === 'en_revision') return 'EN REVISION'
    return estado.toUpperCase()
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
      <header className="bg-zinc-800 border-b border-yellow-500/20">
        <div className="max-w-6xl mx-auto px-4 py-4 flex justify-between items-center">
          <div>
            <p className="text-xs tracking-[0.2em] text-yellow-500">ADMIN PANEL</p>
            <h1 className="text-xl font-medium tracking-wider">Gestion de Pagos</h1>
          </div>
          <Link
            href="/dashboard"
            className="text-sm text-zinc-400 hover:text-yellow-500 transition"
          >
            Volver al dashboard
          </Link>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-4 py-8">
        {mensaje && !pagoSeleccionado && (
          <div
            className={`mb-4 p-3 rounded text-sm ${
              tipoMensaje === 'exito'
                ? 'bg-green-500/10 border border-green-500/40 text-green-400'
                : 'bg-red-500/10 border border-red-500/40 text-red-400'
            }`}
          >
            {mensaje}
          </div>
        )}

        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-6">
          <div className="bg-zinc-800 border border-zinc-700 rounded p-3 text-center">
            <p className="text-2xl font-bold text-white">{contadores.todos}</p>
            <p className="text-xs text-zinc-400">Total</p>
          </div>
          <div className="bg-zinc-800 border border-yellow-500/40 rounded p-3 text-center">
            <p className="text-2xl font-bold text-yellow-400">{contadores.en_revision}</p>
            <p className="text-xs text-zinc-400">En revision</p>
          </div>
          <div className="bg-zinc-800 border border-blue-500/40 rounded p-3 text-center">
            <p className="text-2xl font-bold text-blue-400">{contadores.pendiente}</p>
            <p className="text-xs text-zinc-400">Pendientes</p>
          </div>
          <div className="bg-zinc-800 border border-green-500/40 rounded p-3 text-center">
            <p className="text-2xl font-bold text-green-400">{contadores.confirmado}</p>
            <p className="text-xs text-zinc-400">Confirmados</p>
          </div>
          <div className="bg-zinc-800 border border-red-500/40 rounded p-3 text-center">
            <p className="text-2xl font-bold text-red-400">{contadores.rechazado}</p>
            <p className="text-xs text-zinc-400">Rechazados</p>
          </div>
        </div>

        <div className="bg-zinc-800 rounded-lg p-4 border border-yellow-500/20 mb-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Fase</label>
              <select
                value={filtroFase}
                onChange={(e) => setFiltroFase(e.target.value as FiltroFase)}
                className="w-full px-3 py-2 bg-zinc-900 border border-zinc-700 rounded text-white focus:outline-none focus:border-yellow-500"
              >
                <option value="todas">Todas las fases</option>
                <option value="1">Fase 1 - Grupos</option>
                <option value="2">Fase 2 - Eliminatorias</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Estado</label>
              <select
                value={filtroEstado}
                onChange={(e) => setFiltroEstado(e.target.value as FiltroEstado)}
                className="w-full px-3 py-2 bg-zinc-900 border border-zinc-700 rounded text-white focus:outline-none focus:border-yellow-500"
              >
                <option value="todos">Todos los estados</option>
                <option value="en_revision">En revision</option>
                <option value="pendiente">Pendientes</option>
                <option value="confirmado">Confirmados</option>
                <option value="rechazado">Rechazados</option>
              </select>
            </div>
          </div>
        </div>

        <div className="bg-zinc-800 rounded-lg border border-yellow-500/20 overflow-hidden">
          <div className="px-6 py-4 border-b border-zinc-700 flex items-center justify-between">
            <h2 className="text-xl text-yellow-500">Pagos</h2>
            <span className="text-sm text-zinc-400">
              {pagosFiltrados.length} de {pagos.length}
            </span>
          </div>

          {pagosFiltrados.length === 0 ? (
            <p className="text-zinc-500 text-center py-12">
              No hay pagos que coincidan con los filtros
            </p>
          ) : (
            <div className="divide-y divide-zinc-700">
              {pagosFiltrados.map((p) => (
                <div
                  key={p.id}
                  onClick={() => abrirDetalle(p)}
                  className="px-6 py-4 hover:bg-zinc-900/50 transition cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <p className="font-medium text-white truncate">
                          {p.usuarios?.apodo || p.usuarios?.nombre || '-'}
                        </p>
                        <span className={`text-xs px-2 py-0.5 rounded border ${estiloEstado(p.estado)}`}>
                          {labelEstado(p.estado)}
                        </span>
                        <span className="text-xs px-2 py-0.5 rounded bg-zinc-700 text-zinc-300">
                          FASE {p.fase}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-500 truncate">
                        {p.usuarios?.email} - Subido: {formatearFecha(p.fecha_subida)}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-lg font-bold text-yellow-500">
                        ${formatearMonto(p.monto)}
                      </p>
                      <p className="text-xs text-zinc-500">Ver detalle</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {pagoSeleccionado && (
        <div
          className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50"
          onClick={cerrarDetalle}
        >
          <div
            className="bg-zinc-800 rounded-lg border border-yellow-500/40 max-w-3xl w-full max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-zinc-700 flex items-center justify-between sticky top-0 bg-zinc-800 z-10">
              <div>
                <h3 className="text-xl text-yellow-500">Detalle del pago</h3>
                <p className="text-sm text-zinc-400">
                  {pagoSeleccionado.usuarios?.apodo || pagoSeleccionado.usuarios?.nombre} - FASE {pagoSeleccionado.fase}
                </p>
              </div>
              <button
                onClick={cerrarDetalle}
                className="text-zinc-400 hover:text-white text-2xl leading-none"
              >
                x
              </button>
            </div>

            <div className="p-6 space-y-4">
              {mensaje && (
                <div
                  className={`p-3 rounded text-sm ${
                    tipoMensaje === 'exito'
                      ? 'bg-green-500/10 border border-green-500/40 text-green-400'
                      : 'bg-red-500/10 border border-red-500/40 text-red-400'
                  }`}
                >
                  {mensaje}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="bg-zinc-900 rounded p-3 border border-zinc-700">
                  <p className="text-xs text-zinc-500">Estado</p>
                  <span className={`inline-block mt-1 text-xs px-2 py-0.5 rounded border ${estiloEstado(pagoSeleccionado.estado)}`}>
                    {labelEstado(pagoSeleccionado.estado)}
                  </span>
                </div>
                <div className="bg-zinc-900 rounded p-3 border border-zinc-700">
                  <p className="text-xs text-zinc-500">Monto</p>
                  <p className="text-lg font-bold text-yellow-500 mt-1">
                    ${formatearMonto(pagoSeleccionado.monto)}
                  </p>
                </div>
                <div className="bg-zinc-900 rounded p-3 border border-zinc-700">
                  <p className="text-xs text-zinc-500">Email</p>
                  <p className="text-sm text-white break-all">{pagoSeleccionado.usuarios?.email}</p>
                </div>
                <div className="bg-zinc-900 rounded p-3 border border-zinc-700">
                  <p className="text-xs text-zinc-500">Nombre completo</p>
                  <p className="text-sm text-white">{pagoSeleccionado.usuarios?.nombre}</p>
                </div>
                <div className="bg-zinc-900 rounded p-3 border border-zinc-700">
                  <p className="text-xs text-zinc-500">Subido</p>
                  <p className="text-sm text-white">{formatearFecha(pagoSeleccionado.fecha_subida)}</p>
                </div>
                <div className="bg-zinc-900 rounded p-3 border border-zinc-700">
                  <p className="text-xs text-zinc-500">Ultima revision</p>
                  <p className="text-sm text-white">{formatearFecha(pagoSeleccionado.fecha_revision)}</p>
                </div>
              </div>

              {pagoSeleccionado.nota_admin && (
                <div className="bg-red-500/10 border border-red-500/30 rounded p-3">
                  <p className="text-xs text-red-300 font-medium mb-1">Nota anterior:</p>
                  <p className="text-sm text-zinc-300">{pagoSeleccionado.nota_admin}</p>
                </div>
              )}

              <div className="bg-zinc-900 rounded p-3 border border-zinc-700">
                <p className="text-xs text-zinc-500 mb-2">
                  Comprobante: {pagoSeleccionado.comprobante_nombre || '-'}
                </p>
                {urlComprobante && pagoSeleccionado.comprobante_tipo === 'pdf' && (
                  <div className="space-y-2">
                    <iframe
                      src={urlComprobante}
                      className="w-full h-96 rounded bg-white"
                      title="Comprobante PDF"
                    />
                    <a
                      href={urlComprobante}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block text-sm text-yellow-500 hover:text-yellow-400"
                    >
                      Abrir en pestana nueva
                    </a>
                  </div>
                )}
                {urlComprobante && pagoSeleccionado.comprobante_tipo === 'image' && (
                  <div className="space-y-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={urlComprobante}
                      alt="Comprobante"
                      className="max-w-full max-h-96 rounded mx-auto"
                    />
                    <a
                      href={urlComprobante}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block text-sm text-yellow-500 hover:text-yellow-400"
                    >
                      Ver en tamano completo
                    </a>
                  </div>
                )}
                {!urlComprobante && (
                  <p className="text-sm text-zinc-500">Cargando comprobante...</p>
                )}
              </div>

              {pagoSeleccionado.estado === 'en_revision' && (
                <div className="border-t border-zinc-700 pt-4 space-y-3">
                  <div>
                    <label className="block text-sm text-zinc-400 mb-1">
                      Motivo de rechazo (obligatorio solo si rechazas)
                    </label>
                    <textarea
                      value={notaRechazo}
                      onChange={(e) => setNotaRechazo(e.target.value)}
                      rows={2}
                      placeholder="ej: El monto no coincide / Comprobante ilegible"
                      className="w-full px-3 py-2 bg-zinc-900 border border-zinc-700 rounded text-white text-sm focus:outline-none focus:border-yellow-500 resize-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <button
                      onClick={rechazarPago}
                      disabled={procesando}
                      className="px-4 py-3 bg-red-500/10 border border-red-500/40 text-red-400 rounded font-medium hover:bg-red-500/20 transition disabled:opacity-50"
                    >
                      Rechazar
                    </button>
                    <button
                      onClick={confirmarPago}
                      disabled={procesando}
                      className="px-4 py-3 bg-green-500 text-zinc-900 rounded font-medium hover:bg-green-400 transition disabled:opacity-50"
                    >
                      Confirmar
                    </button>
                  </div>
                </div>
              )}

              {pagoSeleccionado.estado !== 'en_revision' && (
                <div className="border-t border-zinc-700 pt-4">
                  <p className="text-sm text-zinc-400 text-center">
                    Este pago ya esta {labelEstado(pagoSeleccionado.estado).toLowerCase()}. Cerralo para volver a la lista.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
