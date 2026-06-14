'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '../../lib/supabase'

interface Participante {
  id: string
  nombre: string
  email: string
  apodo: string | null
  es_admin: boolean
  created_at: string
  predicciones_confirmadas: boolean
  pago_estado: string | null // 'confirmado' | 'pendiente' | 'rechazado' | null
  tiene_registro: boolean // registró su boleta (tiene fila en registros_pronosticos)
}

export default function ParticipantesPage() {
  const router = useRouter()
  const [usuario, setUsuario] = useState<{ id: string; es_admin: boolean } | null>(null)
  const [participantes, setParticipantes] = useState<Participante[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Estado del modal de confirmación de borrado
  const [aEliminar, setAEliminar] = useState<Participante | null>(null)
  const [eliminando, setEliminando] = useState(false)
  const [mensaje, setMensaje] = useState<string | null>(null)

  // --------------------------------------------------------------------------
  // CARGA
  // --------------------------------------------------------------------------
  async function cargarTodo() {
    setCargando(true)

    const { data: { session } } = await supabase.auth.getSession()
    if (!session) {
      router.push('/login')
      return
    }

    // Verificar admin
    const { data: userData } = await supabase
      .from('usuarios')
      .select('id, es_admin')
      .eq('id', session.user.id)
      .single()

    if (!userData) {
      await supabase.auth.signOut()
      router.push('/login')
      return
    }
    if (!userData.es_admin) {
      // No es admin: lo mandamos al dashboard
      router.push('/dashboard')
      return
    }
    setUsuario(userData)

    // Traer todos los usuarios
    const { data: usuariosData, error: errUsuarios } = await supabase
      .from('usuarios')
      .select('id, nombre, email, apodo, es_admin, created_at, predicciones_confirmadas')
      .order('created_at', { ascending: true })

    if (errUsuarios || !usuariosData) {
      setError('No se pudieron cargar los participantes.')
      setCargando(false)
      return
    }

    // Traer pagos de fase 1 para mostrar el estado
    const { data: pagosData } = await supabase
      .from('pagos')
      .select('usuario_id, estado, fase')
      .eq('fase', 1)

    const pagoPorUsuario = new Map<string, string>()
    ;(pagosData || []).forEach((p: { usuario_id: string; estado: string }) =>
      pagoPorUsuario.set(p.usuario_id, p.estado)
    )

    // Traer registros de pronósticos (quién registró su boleta)
    const { data: registrosData } = await supabase
      .from('registros_pronosticos')
      .select('usuario_id')
      .eq('fase', 1)

    const usuariosConRegistro = new Set<string>()
    ;(registrosData || []).forEach((r: { usuario_id: string }) =>
      usuariosConRegistro.add(r.usuario_id)
    )

    const filas: Participante[] = usuariosData.map((u: any) => ({
      id: u.id,
      nombre: u.nombre,
      email: u.email,
      apodo: u.apodo,
      es_admin: u.es_admin,
      created_at: u.created_at,
      predicciones_confirmadas: u.predicciones_confirmadas,
      pago_estado: pagoPorUsuario.get(u.id) || null,
      tiene_registro: usuariosConRegistro.has(u.id),
    }))

    setParticipantes(filas)
    setCargando(false)
  }

  useEffect(() => {
    cargarTodo()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // --------------------------------------------------------------------------
  // ELIMINAR
  // --------------------------------------------------------------------------
  async function confirmarEliminar() {
    if (!aEliminar) return
    setEliminando(true)
    setMensaje(null)

    try {
      // Obtener el token de sesión actual para mandarlo al endpoint
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        router.push('/login')
        return
      }

      const resp = await fetch('/api/admin/eliminar-participante', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ usuario_id: aEliminar.id }),
      })

      const data = await resp.json()

      if (!resp.ok || !data.ok) {
        setMensaje(`Error: ${data.error || 'no se pudo eliminar'}`)
        setEliminando(false)
        return
      }

      // Éxito: sacamos al participante de la lista y cerramos el modal
      setParticipantes((prev) => prev.filter((p) => p.id !== aEliminar.id))
      setMensaje(`✓ ${aEliminar.nombre} fue eliminado por completo.`)
      setAEliminar(null)
    } catch (err: any) {
      setMensaje(`Error: ${err.message || 'fallo de red'}`)
    } finally {
      setEliminando(false)
    }
  }

  // --------------------------------------------------------------------------
  // HELPERS
  // --------------------------------------------------------------------------
  function formatearFecha(iso: string): string {
    try {
      const d = new Date(iso)
      return d.toLocaleDateString('es-AR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })
    } catch {
      return '—'
    }
  }

  function badgePago(estado: string | null) {
    if (estado === 'confirmado') {
      return (
        <span className="text-[11px] bg-green-500/15 text-green-400 px-2 py-0.5 rounded border border-green-500/30">
          ✓ Pagado
        </span>
      )
    }
    if (estado === 'pendiente') {
      return (
        <span className="text-[11px] bg-yellow-500/15 text-yellow-500 px-2 py-0.5 rounded border border-yellow-500/30">
          ⏳ Pendiente
        </span>
      )
    }
    if (estado === 'rechazado') {
      return (
        <span className="text-[11px] bg-red-500/15 text-red-400 px-2 py-0.5 rounded border border-red-500/30">
          ✕ Rechazado
        </span>
      )
    }
    return <span className="text-[11px] text-zinc-600">Sin pago</span>
  }

  // --------------------------------------------------------------------------
  // RENDER
  // --------------------------------------------------------------------------
  if (cargando) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-zinc-900 text-white">
        <p className="text-yellow-500 animate-pulse">Cargando participantes...</p>
      </main>
    )
  }

  if (error) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center bg-zinc-900 text-white">
        <p className="text-red-400 mb-4">{error}</p>
        <Link href="/dashboard" className="text-yellow-500 hover:underline">
          ← Volver al dashboard
        </Link>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-zinc-900 text-white pb-20">
      {/* Header */}
      <header className="bg-zinc-800 border-b border-yellow-500/20">
        <div className="max-w-6xl mx-auto px-4 py-4 flex justify-between items-center">
          <div>
            <p className="text-xs tracking-[0.2em] text-yellow-500">👑 ADMINISTRACIÓN</p>
            <h1 className="text-xl font-medium tracking-wider">PARTICIPANTES</h1>
          </div>
          <Link href="/dashboard" className="text-sm text-zinc-400 hover:text-yellow-500 transition">
            ← Dashboard
          </Link>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-4 py-8">
        {/* Resumen */}
        <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
          <p className="text-sm text-zinc-400">
            Total de participantes: <span className="text-yellow-500 font-bold">{participantes.length}</span>
          </p>
          <button
            onClick={cargarTodo}
            className="text-xs text-zinc-400 hover:text-yellow-500 border border-zinc-700 hover:border-yellow-500/40 rounded px-3 py-1 transition"
          >
            ↻ Actualizar
          </button>
        </div>

        {/* Mensaje de resultado */}
        {mensaje && (
          <div
            className={`mb-4 rounded-lg px-4 py-3 text-sm border ${
              mensaje.startsWith('✓')
                ? 'bg-green-500/10 border-green-500/30 text-green-400'
                : 'bg-red-500/10 border-red-500/30 text-red-400'
            }`}
          >
            {mensaje}
          </div>
        )}

        {/* Tabla */}
        <div className="bg-zinc-800 rounded-lg border border-yellow-500/20 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-zinc-900 text-zinc-400 text-xs uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3 text-left">Participante</th>
                  <th className="px-4 py-3 text-left hidden sm:table-cell">Email</th>
                  <th className="px-4 py-3 text-center hidden md:table-cell">Registro</th>
                  <th className="px-4 py-3 text-center">Pago F1</th>
                  <th className="px-4 py-3 text-center">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-700">
                {participantes.map((p) => (
                  <tr key={p.id} className="hover:bg-zinc-700/20 transition">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{p.nombre}</span>
                        {p.es_admin && (
                          <span className="text-[10px] bg-yellow-500/20 text-yellow-500 px-1.5 py-0.5 rounded border border-yellow-500/30">
                            admin
                          </span>
                        )}
                        {p.predicciones_confirmadas && (
                          <span className="text-[10px] text-green-400" title="Predicciones confirmadas">
                            ✓
                          </span>
                        )}
                      </div>
                      {p.apodo && <p className="text-xs text-zinc-500">{p.apodo}</p>}
                    </td>
                    <td className="px-4 py-3 text-zinc-400 hidden sm:table-cell">{p.email}</td>
                    <td className="px-4 py-3 text-center text-zinc-400 hidden md:table-cell">
                      {formatearFecha(p.created_at)}
                    </td>
                    <td className="px-4 py-3 text-center">{badgePago(p.pago_estado)}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-center gap-2">
                        {p.tiene_registro && (
                          <Link
                            href={`/boleta?u=${p.id}`}
                            className="text-[11px] bg-yellow-500/10 text-yellow-500 px-2.5 py-1 rounded border border-yellow-500/30 hover:bg-yellow-500/20 transition"
                          >
                            🖨️ Boleta
                          </Link>
                        )}
                        {p.es_admin ? (
                          <span className="text-[11px] text-zinc-600" title="No se puede eliminar un admin">
                            —
                          </span>
                        ) : (
                          <button
                            onClick={() => {
                              setMensaje(null)
                              setAEliminar(p)
                            }}
                            className="text-[11px] bg-red-500/10 text-red-400 px-2.5 py-1 rounded border border-red-500/30 hover:bg-red-500/20 transition"
                          >
                            🗑 Eliminar
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {participantes.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-zinc-500">
                      No hay participantes registrados todavía.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <p className="text-xs text-zinc-500 mt-4">
          ⚠️ Eliminar un participante borra por completo su cuenta, predicciones, pagos y libera su lugar.
          Esta acción no se puede deshacer.
        </p>
      </div>

      {/* Modal de confirmación */}
      {aEliminar && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 px-4">
          <div className="bg-zinc-800 rounded-lg border border-red-500/30 max-w-md w-full p-6">
            <p className="text-lg font-medium mb-2">¿Eliminar a {aEliminar.nombre}?</p>
            <p className="text-sm text-zinc-400 mb-1">
              Se va a borrar <span className="text-red-400">por completo</span>:
            </p>
            <ul className="text-sm text-zinc-400 mb-4 list-disc list-inside space-y-0.5">
              <li>Su cuenta y acceso ({aEliminar.email})</li>
              <li>Todas sus predicciones</li>
              <li>Sus pagos registrados</li>
              <li>Su código de invitación</li>
            </ul>
            <p className="text-xs text-zinc-500 mb-5">
              Esta acción no se puede deshacer. La persona deberá registrarse de nuevo con un código nuevo.
            </p>
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => setAEliminar(null)}
                disabled={eliminando}
                className="text-sm text-zinc-400 hover:text-white border border-zinc-700 rounded px-4 py-2 transition disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                onClick={confirmarEliminar}
                disabled={eliminando}
                className="text-sm bg-red-500/20 text-red-400 border border-red-500/40 rounded px-4 py-2 hover:bg-red-500/30 transition disabled:opacity-50"
              >
                {eliminando ? 'Eliminando...' : 'Sí, eliminar por completo'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
