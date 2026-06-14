'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '../../lib/supabase'

interface Usuario {
  id: string
  nombre: string
}

interface Apodo {
  id: number
  usuario_id: string
  apodo: string
}

export default function AdminApodosPage() {
  const router = useRouter()
  const [cargando, setCargando] = useState(true)
  const [esAdmin, setEsAdmin] = useState(false)
  const [usuarios, setUsuarios] = useState<Usuario[]>([])
  const [apodos, setApodos] = useState<Apodo[]>([])
  const [nuevoApodo, setNuevoApodo] = useState<{ [usuarioId: string]: string }>({})
  const [guardando, setGuardando] = useState<{ [key: string]: boolean }>({})
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)

  useEffect(() => {
    const cargar = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) { router.push('/login'); return }

      const { data: usuario } = await supabase
        .from('usuarios')
        .select('es_admin')
        .eq('id', session.user.id)
        .single()

      if (!usuario?.es_admin) { router.push('/dashboard'); return }

      setEsAdmin(true)

      const { data: usuariosData } = await supabase
        .from('usuarios')
        .select('id, nombre')
        .order('nombre')

      const { data: apodosData } = await supabase
        .from('apodos_participantes')
        .select('id, usuario_id, apodo')
        .order('id')

      setUsuarios(usuariosData || [])
      setApodos(apodosData || [])
      setCargando(false)
    }
    cargar()
  }, [router])

  const apodosPorUsuario = (usuarioId: string) =>
    apodos.filter((a) => a.usuario_id === usuarioId)

  const agregarApodo = async (usuarioId: string) => {
    const texto = nuevoApodo[usuarioId]?.trim()
    if (!texto) return

    setGuardando((prev) => ({ ...prev, [`add-${usuarioId}`]: true }))

    const { data, error } = await supabase
      .from('apodos_participantes')
      .insert({ usuario_id: usuarioId, apodo: texto })
      .select()
      .single()

    if (error) {
      setMsg({ tipo: 'error', texto: `Error: ${error.message}` })
    } else {
      setApodos((prev) => [...prev, data])
      setNuevoApodo((prev) => ({ ...prev, [usuarioId]: '' }))
      setMsg({ tipo: 'ok', texto: '✓ Apodo agregado' })
      setTimeout(() => setMsg(null), 2000)
    }

    setGuardando((prev) => ({ ...prev, [`add-${usuarioId}`]: false }))
  }

  const eliminarApodo = async (apodoId: number) => {
    setGuardando((prev) => ({ ...prev, [`del-${apodoId}`]: true }))

    const { error } = await supabase
      .from('apodos_participantes')
      .delete()
      .eq('id', apodoId)

    if (error) {
      setMsg({ tipo: 'error', texto: `Error: ${error.message}` })
    } else {
      setApodos((prev) => prev.filter((a) => a.id !== apodoId))
      setMsg({ tipo: 'ok', texto: '✓ Apodo eliminado' })
      setTimeout(() => setMsg(null), 2000)
    }

    setGuardando((prev) => ({ ...prev, [`del-${apodoId}`]: false }))
  }

  if (cargando) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-zinc-900 text-white">
        <p className="text-yellow-500">Cargando...</p>
      </main>
    )
  }

  if (!esAdmin) return null

  return (
    <main className="min-h-screen bg-zinc-900 text-white pb-24">
      <header className="bg-zinc-800 border-b border-yellow-500/20">
        <div className="max-w-4xl mx-auto px-4 py-4 flex justify-between items-center">
          <div>
            <p className="text-xs tracking-[0.2em] text-yellow-500">★ ADMIN ★</p>
            <h1 className="text-xl font-medium tracking-wider">Apodos del Bot</h1>
          </div>
          <Link href="/dashboard" className="text-sm text-zinc-400 hover:text-yellow-500 transition">
            ← Dashboard
          </Link>
        </div>
      </header>

      <div className="max-w-4xl mx-auto px-4 py-8">

        {msg && (
          <div className={`mb-4 px-4 py-3 rounded text-sm ${msg.tipo === 'ok' ? 'bg-green-500/20 text-green-400 border border-green-500/30' : 'bg-red-500/20 text-red-400 border border-red-500/30'}`}>
            {msg.texto}
          </div>
        )}

        <p className="text-zinc-400 text-sm mb-6">
          El bot elige un apodo al azar de la lista de cada participante cada vez que manda una crónica previa. Agregá o sacá apodos cuando quieras.
        </p>

        <div className="space-y-4">
          {usuarios.map((u) => {
            const lista = apodosPorUsuario(u.id)
            return (
              <div key={u.id} className="bg-zinc-800 rounded-lg border border-yellow-500/20 p-4">
                <h3 className="font-medium text-yellow-500 mb-3">{u.nombre}</h3>

                {/* Lista de apodos */}
                <div className="flex flex-wrap gap-2 mb-3">
                  {lista.length === 0 && (
                    <span className="text-xs text-zinc-500 italic">Sin apodos — agregá al menos uno</span>
                  )}
                  {lista.map((a) => (
                    <div key={a.id} className="flex items-center gap-1 bg-zinc-700 rounded-full px-3 py-1">
                      <span className="text-sm text-white">{a.apodo}</span>
                      <button
                        onClick={() => eliminarApodo(a.id)}
                        disabled={guardando[`del-${a.id}`]}
                        className="text-zinc-400 hover:text-red-400 transition ml-1 text-xs disabled:opacity-50"
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>

                {/* Agregar nuevo */}
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={nuevoApodo[u.id] || ''}
                    onChange={(e) => setNuevoApodo((prev) => ({ ...prev, [u.id]: e.target.value }))}
                    onKeyDown={(e) => { if (e.key === 'Enter') agregarApodo(u.id) }}
                    placeholder="Nuevo apodo..."
                    className="flex-1 px-3 py-2 bg-zinc-900 border border-zinc-700 rounded text-sm text-white placeholder-zinc-500 focus:border-yellow-500 focus:outline-none"
                  />
                  <button
                    onClick={() => agregarApodo(u.id)}
                    disabled={guardando[`add-${u.id}`] || !nuevoApodo[u.id]?.trim()}
                    className="px-4 py-2 bg-yellow-500 text-zinc-900 rounded font-medium text-sm hover:bg-yellow-400 transition disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    + Agregar
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </main>
  )
}