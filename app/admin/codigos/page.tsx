'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '../../lib/supabase'

interface CodigoInvitacion {
  id: number
  codigo: string
  usado: boolean
  usado_por: string | null
  usado_en: string | null
  created_at: string
}

export default function AdminCodigosPage() {
  const router = useRouter()
  const [codigos, setCodigos] = useState<CodigoInvitacion[]>([])
  const [cargando, setCargando] = useState(true)
  const [generando, setGenerando] = useState(false)
  const [nombreParaQuien, setNombreParaQuien] = useState('')
  const [mensaje, setMensaje] = useState('')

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

      // 3. Cargar códigos
      await cargarCodigos()
      setCargando(false)
    }

    verificarYCargar()
  }, [router])

  const cargarCodigos = async () => {
    const { data } = await supabase
      .from('codigos_invitacion')
      .select('*')
      .order('created_at', { ascending: false })

    if (data) setCodigos(data)
  }

  const generarCodigo = async () => {
    setGenerando(true)
    setMensaje('')

    // Generar código random tipo "PRODE-X3K9"
    const random = Math.random().toString(36).substring(2, 6).toUpperCase()
    const nombreParte = nombreParaQuien
      ? nombreParaQuien.toUpperCase().replace(/[^A-Z]/g, '').substring(0, 6)
      : 'PRODE'
    const nuevoCodigo = `${nombreParte}-${random}`

    const { data: { session } } = await supabase.auth.getSession()
    if (!session) return

    const { error } = await supabase
      .from('codigos_invitacion')
      .insert({
        codigo: nuevoCodigo,
        creado_por: session.user.id,
      })

    if (error) {
      setMensaje('Error al crear el código: ' + error.message)
    } else {
      setMensaje(`✅ Código generado: ${nuevoCodigo}`)
      setNombreParaQuien('')
      await cargarCodigos()
    }

    setGenerando(false)
  }

  const copiarAlPortapapeles = (codigo: string) => {
    navigator.clipboard.writeText(codigo)
    setMensaje(`📋 Copiado: ${codigo}`)
    setTimeout(() => setMensaje(''), 2000)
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
        <div className="max-w-6xl mx-auto px-4 py-4 flex justify-between items-center">
          <div>
            <p className="text-xs tracking-[0.2em] text-yellow-500">★ ADMIN PANEL ★</p>
            <h1 className="text-xl font-medium tracking-wider">Códigos de Invitación</h1>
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
      <div className="max-w-6xl mx-auto px-4 py-8">
        {/* Generador */}
        <div className="bg-zinc-800 rounded-lg p-6 border border-yellow-500/20 mb-8">
          <h2 className="text-xl text-yellow-500 mb-4">Generar nuevo código</h2>
          <div className="flex gap-3 mb-3">
            <input
              type="text"
              value={nombreParaQuien}
              onChange={(e) => setNombreParaQuien(e.target.value)}
              placeholder="Para quién (opcional, ej: Pepa)"
              className="flex-1 px-4 py-2 bg-zinc-900 border border-zinc-700 rounded text-white focus:outline-none focus:border-yellow-500 transition"
            />
            <button
              onClick={generarCodigo}
              disabled={generando}
              className="px-6 py-2 bg-yellow-500 text-zinc-900 font-medium rounded hover:bg-yellow-400 transition disabled:opacity-50"
            >
              {generando ? 'Generando...' : '✨ Generar'}
            </button>
          </div>
          {mensaje && (
            <p className="text-sm text-green-400 mt-2">{mensaje}</p>
          )}
        </div>

        {/* Lista de códigos */}
        <div className="bg-zinc-800 rounded-lg p-6 border border-yellow-500/20">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-xl text-yellow-500">Códigos existentes</h2>
            <span className="text-sm text-zinc-400">{codigos.length} en total</span>
          </div>

          {codigos.length === 0 ? (
            <p className="text-zinc-500 text-center py-8">No hay códigos todavía</p>
          ) : (
            <div className="space-y-2">
              {codigos.map((c) => (
                <div
                  key={c.id}
                  className={`flex items-center justify-between p-3 rounded ${
                    c.usado
                      ? 'bg-zinc-900/50 border border-zinc-700'
                      : 'bg-zinc-900 border border-yellow-500/30'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`font-mono text-lg ${
                        c.usado ? 'text-zinc-500 line-through' : 'text-yellow-500'
                      }`}
                    >
                      {c.codigo}
                    </span>
                    {c.usado ? (
                      <span className="text-xs bg-zinc-700 text-zinc-400 px-2 py-1 rounded">
                        USADO
                      </span>
                    ) : (
                      <span className="text-xs bg-green-900/30 text-green-400 px-2 py-1 rounded border border-green-500/30">
                        DISPONIBLE
                      </span>
                    )}
                  </div>
                  {!c.usado && (
                    <button
                      onClick={() => copiarAlPortapapeles(c.codigo)}
                      className="text-sm text-zinc-400 hover:text-yellow-500 transition"
                    >
                      📋 Copiar
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </main>
  )
}