'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '../lib/supabase'
import Bandera from '../components/Bandera'

interface Equipo {
  id: number
  nombre: string
  codigo: string
  bandera_emoji: string | null
}

interface Grupo {
  id: number
  letra: string
  nombre: string
  equipos: Equipo[]
}

export default function GruposPage() {
  const router = useRouter()
  const [grupos, setGrupos] = useState<Grupo[]>([])
  const [cargando, setCargando] = useState(true)

  useEffect(() => {
    const cargar = async () => {
      // Verificar sesión
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        router.push('/login')
        return
      }

      // Cargar grupos con sus equipos
      const { data: gruposData } = await supabase
        .from('grupos')
        .select('id, letra, nombre')
        .order('letra')

      const { data: equiposData } = await supabase
        .from('equipos')
        .select('id, nombre, codigo, bandera_emoji, grupo_id')
        .order('id')

      if (gruposData && equiposData) {
        const gruposConEquipos = gruposData.map((g) => ({
          ...g,
          equipos: equiposData
            .filter((e) => e.grupo_id === g.id)
            .map((e) => ({
              id: e.id,
              nombre: e.nombre,
              codigo: e.codigo,
              bandera_emoji: e.bandera_emoji,
            })),
        }))
        setGrupos(gruposConEquipos)
      }

      setCargando(false)
    }

    cargar()
  }, [router])

  if (cargando) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-zinc-900 text-white">
        <p className="text-yellow-500">Cargando grupos...</p>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-zinc-900 text-white">
      {/* Header */}
      <header className="bg-zinc-800 border-b border-yellow-500/20">
        <div className="max-w-7xl mx-auto px-4 py-4 flex justify-between items-center">
          <div>
            <p className="text-xs tracking-[0.2em] text-yellow-500">★ FASE DE GRUPOS ★</p>
            <h1 className="text-xl font-medium tracking-wider">Mundial 2026</h1>
          </div>
          <Link
            href="/dashboard"
            className="text-sm text-zinc-400 hover:text-yellow-500 transition"
          >
            ← Dashboard
          </Link>
        </div>
      </header>

      {/* Contenido */}
      <div className="max-w-7xl mx-auto px-4 py-8">
        {/* Intro */}
        <div className="mb-8 text-center">
          <h2 className="text-3xl text-yellow-500 mb-2">12 Grupos · 48 Equipos</h2>
          <p className="text-zinc-400 text-sm">
            Click en un grupo para ver detalles y partidos (próximamente)
          </p>
        </div>

        {/* Grilla de grupos */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {grupos.map((grupo) => (
            <Link
  key={grupo.id}
  href={`/grupos/${grupo.letra}`}
  className="bg-zinc-800 rounded-lg border border-yellow-500/20 overflow-hidden hover:border-yellow-500/50 transition cursor-pointer block"
>
              {/* Header del grupo */}
              <div className="bg-zinc-900 px-4 py-3 border-b border-yellow-500/20 flex justify-between items-center">
                <h3 className="text-2xl font-bold text-yellow-500">
                  Grupo {grupo.letra}
                </h3>
                <span className="text-xs text-zinc-500">
                  {grupo.equipos.length} equipos
                </span>
              </div>

              {/* Lista de equipos */}
              <ul className="divide-y divide-zinc-700">
                {grupo.equipos.map((equipo) => (
                  <li
                    key={equipo.id}
                    className="px-4 py-3 flex items-center gap-3 hover:bg-zinc-700/30 transition"
                  >
                    <Bandera
  codigoIso={equipo.bandera_emoji}
  nombre={equipo.nombre}
  tamano="md"
/>
                    <div className="flex-1">
                      <p className="text-sm font-medium text-white">
                        {equipo.nombre}
                      </p>
                    </div>
                    <span className="text-xs text-zinc-500 font-mono">
                      {equipo.codigo}
                    </span>
                  </li>
                ))}
              </ul>
            </Link>
          ))}
        </div>
      </div>
    </main>
  )
}