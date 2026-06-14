'use client'

import { useEffect, useState } from 'react'
import { useRouter, useParams } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '../../lib/supabase'
import Bandera from '../../components/Bandera'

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
  equipo_local: Equipo | null
  equipo_visitante: Equipo | null
  estadio: Estadio | null
  goles_local: number | null
  goles_visitante: number | null
  estado: 'programado' | 'en_juego' | 'finalizado'
}

interface Grupo {
  id: number
  letra: string
  nombre: string
}

interface FilaTabla {
  equipo: Equipo
  pj: number
  g: number
  e: number
  p: number
  gf: number
  gc: number
  dif: number
  pts: number
}

export default function GrupoDetallePage() {
  const router = useRouter()
  const params = useParams()
  const letra = (params.letra as string).toUpperCase()

  const [grupo, setGrupo] = useState<Grupo | null>(null)
  const [tabla, setTabla] = useState<FilaTabla[]>([])
  const [partidos, setPartidos] = useState<Partido[]>([])
  const [cargando, setCargando] = useState(true)
  const [noEncontrado, setNoEncontrado] = useState(false)

  useEffect(() => {
    const cargar = async () => {
      // Verificar sesión
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        router.push('/login')
        return
      }

      // Cargar grupo
      const { data: grupoData } = await supabase
        .from('grupos')
        .select('id, letra, nombre')
        .eq('letra', letra)
        .single()

      if (!grupoData) {
        setNoEncontrado(true)
        setCargando(false)
        return
      }

      setGrupo(grupoData)

      // Cargar equipos del grupo
      const { data: equiposData } = await supabase
        .from('equipos')
        .select('id, nombre, codigo, bandera_emoji')
        .eq('grupo_id', grupoData.id)
        .order('id')

      // Cargar partidos del grupo
      const { data: partidosData } = await supabase
        .from('partidos')
        .select(`
          id,
          numero,
          fecha_hora,
          goles_local,
          goles_visitante,
          estado,
          equipo_local:equipo_local_id (id, nombre, codigo, bandera_emoji),
          equipo_visitante:equipo_visitante_id (id, nombre, codigo, bandera_emoji),
          estadio:estadio_id (nombre, ciudad)
        `)
        .eq('grupo_id', grupoData.id)
        .order('numero')

      if (partidosData) {
        const partidosLimpios: Partido[] = partidosData.map((p: any) => ({
          id: p.id,
          numero: p.numero,
          fecha_hora: p.fecha_hora,
          equipo_local: p.equipo_local,
          equipo_visitante: p.equipo_visitante,
          estadio: p.estadio,
          goles_local: p.goles_local,
          goles_visitante: p.goles_visitante,
          estado: p.estado,
        }))
        setPartidos(partidosLimpios)

        if (equiposData) {
          const tablaCalculada = calcularTabla(equiposData, partidosLimpios)
          setTabla(tablaCalculada)
        }
      }

      setCargando(false)
    }

    cargar()
  }, [router, letra])

  /**
   * Calcula estadísticas de un equipo dentro de un conjunto de partidos.
   */
  const calcularStats = (equipo: Equipo, partidos: Partido[]): FilaTabla => {
    const stats: FilaTabla = {
      equipo,
      pj: 0, g: 0, e: 0, p: 0,
      gf: 0, gc: 0, dif: 0, pts: 0,
    }

    partidos.forEach((p) => {
      if (p.estado !== 'finalizado') return
      if (p.goles_local === null || p.goles_visitante === null) return
      if (!p.equipo_local || !p.equipo_visitante) return

      const esLocal = p.equipo_local.id === equipo.id
      const esVisitante = p.equipo_visitante.id === equipo.id
      if (!esLocal && !esVisitante) return

      const golesAFavor = esLocal ? p.goles_local : p.goles_visitante
      const golesEnContra = esLocal ? p.goles_visitante : p.goles_local

      stats.pj++
      stats.gf += golesAFavor
      stats.gc += golesEnContra

      if (golesAFavor > golesEnContra) {
        stats.g++
        stats.pts += 3
      } else if (golesAFavor < golesEnContra) {
        stats.p++
      } else {
        stats.e++
        stats.pts += 1
      }
    })

    stats.dif = stats.gf - stats.gc
    return stats
  }

  /**
   * Calcula la tabla del grupo aplicando criterios FIFA 2026:
   * 1. Más puntos
   * 2. Si hay empate: head-to-head (puntos → dif → goles entre empatados)
   * 3. Si persiste: dif global → goles global
   * 4. Último recurso: alfabético
   */
  const calcularTabla = (equipos: Equipo[], partidos: Partido[]): FilaTabla[] => {
    const todasLasStats = equipos.map((eq) => calcularStats(eq, partidos))

    // Agrupar por puntos
    const porPts: { [pts: number]: FilaTabla[] } = {}
    todasLasStats.forEach((f) => {
      if (!porPts[f.pts]) porPts[f.pts] = []
      porPts[f.pts].push(f)
    })

    const ptsOrdenados = Object.keys(porPts)
      .map(Number)
      .sort((a, b) => b - a)

    const resultado: FilaTabla[] = []

    ptsOrdenados.forEach((pts) => {
      const empatados = porPts[pts]

      if (empatados.length === 1) {
        resultado.push(empatados[0])
        return
      }

      // Head-to-head: partidos solo entre los empatados
      const idsEmpatados = empatados.map((f) => f.equipo.id)
      const partidosH2H = partidos.filter(
        (p) =>
          p.estado === 'finalizado' &&
          p.equipo_local &&
          p.equipo_visitante &&
          idsEmpatados.includes(p.equipo_local.id) &&
          idsEmpatados.includes(p.equipo_visitante.id)
      )

      const statsH2H = empatados.map((fila) => {
        const h2h = calcularStats(fila.equipo, partidosH2H)
        return {
          fila,
          h2hPts: h2h.pts,
          h2hDif: h2h.dif,
          h2hGf: h2h.gf,
        }
      })

      // Ordenar por criterios FIFA 2026
      statsH2H.sort((a, b) => {
        if (b.h2hPts !== a.h2hPts) return b.h2hPts - a.h2hPts
        if (b.h2hDif !== a.h2hDif) return b.h2hDif - a.h2hDif
        if (b.h2hGf !== a.h2hGf) return b.h2hGf - a.h2hGf
        if (b.fila.dif !== a.fila.dif) return b.fila.dif - a.fila.dif
        if (b.fila.gf !== a.fila.gf) return b.fila.gf - a.fila.gf
        return a.fila.equipo.nombre.localeCompare(b.fila.equipo.nombre)
      })

      statsH2H.forEach((s) => resultado.push(s.fila))
    })

    return resultado
  }

  const formatearFecha = (fechaISO: string) => {
    const fecha = new Date(fechaISO)
    const dias = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
    const dia = dias[fecha.getDay()]
    const dd = String(fecha.getDate()).padStart(2, '0')
    const mm = String(fecha.getMonth() + 1).padStart(2, '0')
    const hh = String(fecha.getHours()).padStart(2, '0')
    const min = String(fecha.getMinutes()).padStart(2, '0')
    return `${dia} ${dd}/${mm} · ${hh}:${min}`
  }

  if (cargando) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-zinc-900 text-white">
        <p className="text-yellow-500">Cargando grupo...</p>
      </main>
    )
  }

  if (noEncontrado || !grupo) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center bg-zinc-900 text-white">
        <h1 className="text-3xl text-yellow-500 mb-4">Grupo no encontrado</h1>
        <Link href="/grupos" className="text-zinc-400 hover:text-yellow-500 transition">
          ← Volver a los grupos
        </Link>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-zinc-900 text-white">
      {/* Header */}
      <header className="bg-zinc-800 border-b border-yellow-500/20">
        <div className="max-w-5xl mx-auto px-4 py-4 flex justify-between items-center">
          <div>
            <p className="text-xs tracking-[0.2em] text-yellow-500">★ FASE DE GRUPOS ★</p>
            <h1 className="text-2xl font-bold tracking-wider">
              Grupo <span className="text-yellow-500">{grupo.letra}</span>
            </h1>
          </div>
          <Link
            href="/grupos"
            className="text-sm text-zinc-400 hover:text-yellow-500 transition"
          >
            ← Todos los grupos
          </Link>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 py-8">
        {/* Tabla de posiciones */}
        <section className="mb-10">
          <h2 className="text-xl text-yellow-500 mb-4">📊 Tabla de posiciones</h2>
          <div className="bg-zinc-800 rounded-lg border border-yellow-500/20 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-zinc-900 text-zinc-400 text-xs uppercase tracking-wider">
                  <tr>
                    <th className="px-3 py-3 text-left">#</th>
                    <th className="px-3 py-3 text-left">Equipo</th>
                    <th className="px-3 py-3 text-center">PJ</th>
                    <th className="px-3 py-3 text-center">G</th>
                    <th className="px-3 py-3 text-center">E</th>
                    <th className="px-3 py-3 text-center">P</th>
                    <th className="px-3 py-3 text-center">GF</th>
                    <th className="px-3 py-3 text-center">GC</th>
                    <th className="px-3 py-3 text-center">DIF</th>
                    <th className="px-3 py-3 text-center font-bold text-yellow-500">Pts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-700">
                  {tabla.map((fila, idx) => {
                    const colorPosicion =
                      idx === 0
                        ? 'bg-green-500/10 border-l-4 border-green-500'
                        : idx === 1
                        ? 'bg-green-500/5 border-l-4 border-green-500/50'
                        : idx === 2
                        ? 'bg-yellow-500/5 border-l-4 border-yellow-500/50'
                        : ''

                    return (
                      <tr
                        key={fila.equipo.id}
                        className={`hover:bg-zinc-700/30 transition ${colorPosicion}`}
                      >
                        <td className="px-3 py-3 text-zinc-500 font-medium">{idx + 1}</td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-2">
                            <Bandera codigoIso={fila.equipo.bandera_emoji} nombre={fila.equipo.nombre} tamano="sm" />
                            <span className="font-medium">{fila.equipo.nombre}</span>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-center text-zinc-400">{fila.pj}</td>
                        <td className="px-3 py-3 text-center text-zinc-400">{fila.g}</td>
                        <td className="px-3 py-3 text-center text-zinc-400">{fila.e}</td>
                        <td className="px-3 py-3 text-center text-zinc-400">{fila.p}</td>
                        <td className="px-3 py-3 text-center text-zinc-400">{fila.gf}</td>
                        <td className="px-3 py-3 text-center text-zinc-400">{fila.gc}</td>
                        <td className="px-3 py-3 text-center text-zinc-400">
                          {fila.dif > 0 ? `+${fila.dif}` : fila.dif}
                        </td>
                        <td className="px-3 py-3 text-center font-bold text-yellow-500">{fila.pts}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <div className="px-4 py-3 bg-zinc-900/50 border-t border-zinc-700">
              <div className="flex flex-wrap gap-4 justify-center text-xs mb-2">
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-3 bg-green-500 rounded-sm"></span>
                  <span className="text-zinc-400">1° y 2°: clasificados</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-3 bg-yellow-500/50 rounded-sm"></span>
                  <span className="text-zinc-400">3°: posible mejor tercero (8 de 12 pasan)</span>
                </span>
              </div>
              <p className="text-xs text-zinc-500 text-center">
                ⚽ Tabla calculada con criterios FIFA 2026 (head-to-head)
              </p>
            </div>
          </div>
        </section>

        {/* Partidos */}
        <section>
          <h2 className="text-xl text-yellow-500 mb-4">
            ⚽ Partidos del grupo ({partidos.length})
          </h2>
          <div className="space-y-2">
            {partidos.map((p) => {
              const tieneResultado =
                (p.estado === 'en_juego' || p.estado === 'finalizado') &&
                p.goles_local !== null &&
                p.goles_visitante !== null
              return (
                <div
                  key={p.id}
                  className="bg-zinc-800 rounded-lg border border-yellow-500/20 p-4 hover:border-yellow-500/40 transition"
                >
                  <div className="flex justify-between items-center mb-3 text-xs flex-wrap gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-yellow-500 font-medium">
                        {formatearFecha(p.fecha_hora)}
                      </span>
                      {p.estado === 'en_juego' && (
                        <span className="bg-green-500/20 text-green-400 px-2 py-1 rounded border border-green-500/30 animate-pulse">
                          🔴 EN VIVO
                        </span>
                      )}
                      {p.estado === 'finalizado' && (
                        <span className="bg-blue-500/20 text-blue-400 px-2 py-1 rounded border border-blue-500/30">
                          ✓ Finalizado
                        </span>
                      )}
                    </div>
                    {p.estadio && (
                      <span className="text-zinc-500">
                        🏟️ {p.estadio.nombre} · {p.estadio.ciudad}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-3 items-center gap-3">
                    <div className="flex items-center justify-end gap-2">
                      <div className="text-right">
                        <p className="font-medium">{p.equipo_local?.nombre || '?'}</p>
                        <p className="text-xs text-zinc-500 font-mono">{p.equipo_local?.codigo}</p>
                      </div>
                      <Bandera
                        codigoIso={p.equipo_local?.bandera_emoji}
                        nombre={p.equipo_local?.nombre || '?'}
                        tamano="md"
                      />
                    </div>

                    <div className="text-center">
                      {tieneResultado ? (
                        <p className="text-2xl font-bold text-yellow-500">
                          {p.goles_local} <span className="text-zinc-500 text-base">-</span> {p.goles_visitante}
                        </p>
                      ) : (
                        <>
                          <p className="text-zinc-500 font-bold">vs</p>
                          <p className="text-xs text-zinc-600 mt-1">Partido #{p.numero}</p>
                        </>
                      )}
                    </div>

                    <div className="flex items-center justify-start gap-2">
                      <Bandera
                        codigoIso={p.equipo_visitante?.bandera_emoji}
                        nombre={p.equipo_visitante?.nombre || '?'}
                        tamano="md"
                      />
                      <div className="text-left">
                        <p className="font-medium">{p.equipo_visitante?.nombre || '?'}</p>
                        <p className="text-xs text-zinc-500 font-mono">{p.equipo_visitante?.codigo}</p>
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      </div>
    </main>
  )
}