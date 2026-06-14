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

interface Estadio {
  nombre: string
  ciudad: string
}

interface Partido {
  id: number
  numero: number
  fecha_hora: string
  grupo_letra: string | null
  equipo_local: Equipo | null
  equipo_visitante: Equipo | null
  estadio: Estadio | null
  goles_local: number | null
  goles_visitante: number | null
  estado: 'programado' | 'en_juego' | 'finalizado'
}

interface PartidosPorDia {
  fecha: string
  fechaLabel: string
  partidos: Partido[]
}

export default function PartidosPage() {
  const router = useRouter()
  const [diasConPartidos, setDiasConPartidos] = useState<PartidosPorDia[]>([])
  const [cargando, setCargando] = useState(true)
  const [totalPartidos, setTotalPartidos] = useState(0)

  useEffect(() => {
    const cargar = async () => {
      // Verificar sesión
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        router.push('/login')
        return
      }

      // Cargar partidos
      const { data: partidosData } = await supabase
        .from('partidos')
        .select(`
          id,
          numero,
          fecha_hora,
          goles_local,
          goles_visitante,
          estado,
          grupo:grupo_id (letra),
          equipo_local:equipo_local_id (id, nombre, codigo, bandera_emoji),
          equipo_visitante:equipo_visitante_id (id, nombre, codigo, bandera_emoji),
          estadio:estadio_id (nombre, ciudad)
        `)
        .order('numero')

      if (partidosData) {
        // Mapear y agrupar por día
        const partidosLimpios: Partido[] = partidosData.map((p: any) => ({
          id: p.id,
          numero: p.numero,
          fecha_hora: p.fecha_hora,
          grupo_letra: p.grupo?.letra || null,
          equipo_local: p.equipo_local,
          equipo_visitante: p.equipo_visitante,
          estadio: p.estadio,
          goles_local: p.goles_local,
          goles_visitante: p.goles_visitante,
          estado: p.estado,
        }))

        setTotalPartidos(partidosLimpios.length)

        // Agrupar por día
        const agrupados: { [key: string]: Partido[] } = {}
        partidosLimpios.forEach((p) => {
          const fecha = new Date(p.fecha_hora)
          const claveDia = `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`
          if (!agrupados[claveDia]) agrupados[claveDia] = []
          agrupados[claveDia].push(p)
        })

        // Convertir a array ordenado con labels
        const dias = Object.keys(agrupados)
          .sort()
          .map((claveDia) => {
            const [, mes, dia] = claveDia.split('-')
            const fechaObj = new Date(agrupados[claveDia][0].fecha_hora)
            const diasSemana = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
            const nombreDia = diasSemana[fechaObj.getDay()]
            return {
              fecha: claveDia,
              fechaLabel: `${nombreDia} ${dia}/${mes}`,
              partidos: agrupados[claveDia],
            }
          })

        setDiasConPartidos(dias)
      }

      setCargando(false)
    }

    cargar()
  }, [router])

  const formatearHora = (fechaISO: string) => {
    const fecha = new Date(fechaISO)
    const hh = String(fecha.getHours()).padStart(2, '0')
    const min = String(fecha.getMinutes()).padStart(2, '0')
    return `${hh}:${min}`
  }

  if (cargando) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-zinc-900 text-white">
        <p className="text-yellow-500">Cargando calendario...</p>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-zinc-900 text-white">
      {/* Header */}
      <header className="bg-zinc-800 border-b border-yellow-500/20">
        <div className="max-w-5xl mx-auto px-4 py-4 flex justify-between items-center">
          <div>
            <p className="text-xs tracking-[0.2em] text-yellow-500">★ CALENDARIO ★</p>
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

      <div className="max-w-5xl mx-auto px-4 py-8">
        {/* Intro */}
        <div className="mb-8 text-center">
          <h2 className="text-3xl text-yellow-500 mb-2">
            ⚽ {totalPartidos} Partidos
          </h2>
          <p className="text-zinc-400 text-sm">
            Fase de grupos · Del 11/06 al 27/06
          </p>
        </div>

        {/* Lista de días */}
        <div className="space-y-8">
          {diasConPartidos.map((dia) => (
            <section key={dia.fecha}>
              {/* Header del día */}
              <div className="flex items-center gap-3 mb-4 sticky top-0 bg-zinc-900 py-2 z-10">
                <div className="flex-1 h-px bg-yellow-500/30"></div>
                <h3 className="text-lg font-medium text-yellow-500 px-3">
                  {dia.fechaLabel}
                </h3>
                <span className="text-xs text-zinc-500 px-2 py-1 bg-zinc-800 rounded">
                  {dia.partidos.length} {dia.partidos.length === 1 ? 'partido' : 'partidos'}
                </span>
                <div className="flex-1 h-px bg-yellow-500/30"></div>
              </div>

              {/* Partidos del día */}
              <div className="space-y-2">
                {dia.partidos.map((p) => {
                  const tieneResultado =
  (p.estado === 'en_juego' || p.estado === 'finalizado') &&
  p.goles_local !== null &&
  p.goles_visitante !== null
                  return (
                    <div
                      key={p.id}
                      className="bg-zinc-800 rounded-lg border border-yellow-500/20 p-4 hover:border-yellow-500/40 transition"
                    >
                      {/* Info top */}
                      <div className="flex justify-between items-center mb-3">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-yellow-500 font-mono text-sm font-medium">
                            {formatearHora(p.fecha_hora)}
                          </span>
                          {p.grupo_letra && (
                            <span className="text-xs bg-yellow-500/10 text-yellow-500 px-2 py-1 rounded border border-yellow-500/30">
                              Grupo {p.grupo_letra}
                            </span>
                          )}
                          {/* Badge de estado */}
                          {p.estado === 'en_juego' && (
                            <span className="text-xs bg-green-500/20 text-green-400 px-2 py-1 rounded border border-green-500/30 animate-pulse">
                              🔴 EN VIVO
                            </span>
                          )}
                          {p.estado === 'finalizado' && (
                            <span className="text-xs bg-blue-500/20 text-blue-400 px-2 py-1 rounded border border-blue-500/30">
                              ✓ Finalizado
                            </span>
                          )}
                        </div>
                        <span className="text-xs text-zinc-600">#{p.numero}</span>
                      </div>

                      {/* Equipos */}
                      <div className="grid grid-cols-7 items-center gap-2">
                        {/* Local */}
                        <div className="col-span-3 flex items-center justify-end gap-2">
                          <div className="text-right">
                            <p className="font-medium text-white">{p.equipo_local?.nombre || '?'}</p>
                            <p className="text-xs text-zinc-500 font-mono">{p.equipo_local?.codigo}</p>
                          </div>
                          <Bandera
                            codigoIso={p.equipo_local?.bandera_emoji}
                            nombre={p.equipo_local?.nombre || '?'}
                            tamano="md"
                          />
                        </div>

                        {/* Score o VS */}
                        <div className="col-span-1 text-center">
                          {tieneResultado ? (
                            <p className="text-2xl font-bold text-yellow-500">
                              {p.goles_local} <span className="text-zinc-500 text-base">-</span> {p.goles_visitante}
                            </p>
                          ) : (
                            <p className="text-zinc-500 font-bold text-sm">vs</p>
                          )}
                        </div>

                        {/* Visitante */}
                        <div className="col-span-3 flex items-center justify-start gap-2">
                          <Bandera
                            codigoIso={p.equipo_visitante?.bandera_emoji}
                            nombre={p.equipo_visitante?.nombre || '?'}
                            tamano="md"
                          />
                          <div className="text-left">
                            <p className="font-medium text-white">{p.equipo_visitante?.nombre || '?'}</p>
                            <p className="text-xs text-zinc-500 font-mono">{p.equipo_visitante?.codigo}</p>
                          </div>
                        </div>
                      </div>

                      {/* Estadio */}
                      {p.estadio && (
                        <div className="mt-3 pt-3 border-t border-zinc-700">
                          <p className="text-xs text-zinc-500 text-center">
                            🏟️ {p.estadio.nombre} · {p.estadio.ciudad}
                          </p>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </section>
          ))}
        </div>
      </div>
    </main>
  )
}