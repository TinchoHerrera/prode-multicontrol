'use client'

import { useEffect, useState, Fragment } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '../lib/supabase'
import Bandera from '../components/Bandera'

interface FilaRanking {
  usuario_id: string
  apodo: string
  nombre: string
  puntos_partidos: number
  puntos_grupos: number
  puntos_total: number
  partidos_acertados: number
  partidos_calificados: number
  predicciones_confirmadas: boolean
}

interface UsuarioActual {
  id: string
  nombre: string
  es_admin: boolean
}

interface Equipo {
  id: number
  nombre: string
  codigo: string
  bandera_emoji: string | null
}

interface DetallePartido {
  partido_id: number
  numero: number
  equipo_local: Equipo
  equipo_visitante: Equipo
  goles_local_real: number
  goles_visitante_real: number
  goles_local_pron: number
  goles_visitante_pron: number
  prediccion_lev: 'local' | 'empate' | 'visitante' | null
  puntos_resultado: number
  puntos_goles_local: number
  puntos_goles_visitante: number
  puntos_total: number
}

interface FilaTablaReal {
  equipo_id: number
  equipo_nombre: string
  posicion: number
  pg: number
  pe: number
  pp: number
  gf: number
  gc: number
  dg: number
  pts: number
}

interface FilaPronostico {
  equipo_id: number
  posicion: number
  partidos_ganados: number
  partidos_empatados: number
  partidos_perdidos: number
  goles_favor: number
  goles_contra: number
  diferencia_goles: number
  puntos: number
}

interface DetalleGrupo {
  grupo_id: number
  letra: string
  puntos_total: number
  equipos: Equipo[]
  tabla_real: FilaTablaReal[]
  pronostico: FilaPronostico[]
  partidos_total: number
  partidos_finalizados: number
}

interface DetalleUsuario {
  partidos: DetallePartido[]
  grupos: DetalleGrupo[]
  sin_confirmar: boolean
}

export default function RankingPage() {
  const router = useRouter()
  const [usuario, setUsuario] = useState<UsuarioActual | null>(null)
  const [ranking, setRanking] = useState<FilaRanking[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [filaAbierta, setFilaAbierta] = useState<string | null>(null)
  const [detalles, setDetalles] = useState<{ [usuarioId: string]: DetalleUsuario }>({})
  const [cargandoDetalle, setCargandoDetalle] = useState<string | null>(null)

  useEffect(() => {
    const cargar = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        router.push('/login')
        return
      }

      const { data: userData } = await supabase
        .from('usuarios')
        .select('id, nombre, es_admin')
        .eq('id', session.user.id)
        .single()

      if (!userData) {
        await supabase.auth.signOut()
        router.push('/login')
        return
      }
      setUsuario(userData)

      const { data: todosUsuarios, error: errUsuarios } = await supabase
        .from('usuarios')
        .select('id, nombre, apodo, predicciones_confirmadas')

      if (errUsuarios || !todosUsuarios) {
        setError('No se pudieron cargar los usuarios.')
        setCargando(false)
        return
      }

      const { data: puntajesPartidos } = await supabase
        .from('puntajes_partidos')
        .select('usuario_id, puntos_total, puntos_resultado')

      const { data: puntajesGrupos } = await supabase
        .from('puntajes_grupos')
        .select('usuario_id, puntos_total')

      const filas: FilaRanking[] = todosUsuarios.map((u: any) => {
        const ptsPartidos = (puntajesPartidos || [])
          .filter((p: any) => p.usuario_id === u.id)
          .reduce((acc: number, p: any) => acc + (p.puntos_total || 0), 0)

        const ptsGrupos = (puntajesGrupos || [])
          .filter((p: any) => p.usuario_id === u.id)
          .reduce((acc: number, p: any) => acc + (p.puntos_total || 0), 0)

        const partidosUsuario = (puntajesPartidos || []).filter((p: any) => p.usuario_id === u.id)
        const partidosAcertados = partidosUsuario.filter((p: any) => p.puntos_resultado > 0).length
        const partidosCalificados = partidosUsuario.length

        return {
          usuario_id: u.id,
          apodo: u.apodo || u.nombre || 'Sin apodo',
          nombre: u.nombre || '',
          puntos_partidos: ptsPartidos,
          puntos_grupos: ptsGrupos,
          puntos_total: ptsPartidos + ptsGrupos,
          partidos_acertados: partidosAcertados,
          partidos_calificados: partidosCalificados,
          predicciones_confirmadas: u.predicciones_confirmadas || false,
        }
      })

      filas.sort((a, b) => {
        if (b.puntos_total !== a.puntos_total) return b.puntos_total - a.puntos_total
        if (b.partidos_acertados !== a.partidos_acertados) return b.partidos_acertados - a.partidos_acertados
        return a.apodo.localeCompare(b.apodo)
      })

      setRanking(filas)
      setCargando(false)
    }

    cargar()
  }, [router])

  async function cargarDetalleUsuario(usuarioId: string) {
    if (detalles[usuarioId]) return

    setCargandoDetalle(usuarioId)

    const { data: partidosData } = await supabase
      .from('puntajes_partidos')
      .select(`
        partido_id,
        puntos_resultado,
        puntos_goles_local,
        puntos_goles_visitante,
        puntos_total,
        partido:partido_id (
          numero,
          goles_local,
          goles_visitante,
          equipo_local:equipo_local_id (id, nombre, codigo, bandera_emoji),
          equipo_visitante:equipo_visitante_id (id, nombre, codigo, bandera_emoji)
        )
      `)
      .eq('usuario_id', usuarioId)

    const { data: prediccionesPartidos } = await supabase
      .from('predicciones_partidos')
      .select('partido_id, goles_local, goles_visitante, prediccion_lev')
      .eq('usuario_id', usuarioId)

    const mapPredPartidos = new Map<number, { gl: number; gv: number; lev: 'local' | 'empate' | 'visitante' | null }>()
    ;(prediccionesPartidos || []).forEach((p: any) => {
      mapPredPartidos.set(p.partido_id, {
        gl: p.goles_local,
        gv: p.goles_visitante,
        lev: p.prediccion_lev || null,
      })
    })

    const detallesPartidos: DetallePartido[] = []
    ;(partidosData || []).forEach((p: any) => {
      const pred = mapPredPartidos.get(p.partido_id)
      if (!pred || !p.partido) return
      detallesPartidos.push({
        partido_id: p.partido_id,
        numero: p.partido.numero,
        equipo_local: p.partido.equipo_local,
        equipo_visitante: p.partido.equipo_visitante,
        goles_local_real: p.partido.goles_local,
        goles_visitante_real: p.partido.goles_visitante,
        goles_local_pron: pred.gl,
        goles_visitante_pron: pred.gv,
        prediccion_lev: pred.lev,
        puntos_resultado: p.puntos_resultado,
        puntos_goles_local: p.puntos_goles_local,
        puntos_goles_visitante: p.puntos_goles_visitante,
        puntos_total: p.puntos_total,
      })
    })
    detallesPartidos.sort((a, b) => a.numero - b.numero)

    const { data: gruposData } = await supabase
      .from('puntajes_grupos')
      .select('grupo_id, puntos_total')
      .eq('usuario_id', usuarioId)

    const detallesGrupos: DetalleGrupo[] = []

    for (const g of gruposData || []) {
      const { data: grupoInfo } = await supabase
        .from('grupos')
        .select('id, letra')
        .eq('id', g.grupo_id)
        .single()
      if (!grupoInfo) continue

      const { data: equiposGrupo } = await supabase
        .from('equipos')
        .select('id, nombre, codigo, bandera_emoji')
        .eq('grupo_id', g.grupo_id)

      const { data: tablaReal } = await supabase.rpc('tabla_real_grupo', {
        p_grupo_id: g.grupo_id,
      })

      const { data: pronostico } = await supabase
        .from('predicciones_grupos')
        .select('equipo_id, posicion, partidos_ganados, partidos_empatados, partidos_perdidos, goles_favor, goles_contra, diferencia_goles, puntos')
        .eq('usuario_id', usuarioId)
        .eq('grupo_id', g.grupo_id)

      // Contar partidos del grupo (totales y finalizados) para saber si está completo
      const { data: partidosGrupo } = await supabase
        .from('partidos')
        .select('estado')
        .eq('grupo_id', g.grupo_id)

      const totalPartidosGrupo = (partidosGrupo || []).length
      const finalizadosGrupo = (partidosGrupo || []).filter((pt: any) => pt.estado === 'finalizado').length

      detallesGrupos.push({
        grupo_id: g.grupo_id,
        letra: grupoInfo.letra,
        puntos_total: g.puntos_total,
        equipos: equiposGrupo || [],
        tabla_real: (tablaReal as FilaTablaReal[]) || [],
        pronostico: (pronostico as FilaPronostico[]) || [],
        partidos_total: totalPartidosGrupo,
        partidos_finalizados: finalizadosGrupo,
      })
    }

    detallesGrupos.sort((a, b) => a.letra.localeCompare(b.letra))

    const sinConfirmar =
      detallesPartidos.length === 0 &&
      detallesGrupos.every((g) => g.pronostico.length === 0) &&
      (prediccionesPartidos || []).length === 0

    setDetalles((prev) => ({
      ...prev,
      [usuarioId]: {
        partidos: detallesPartidos,
        grupos: detallesGrupos,
        sin_confirmar: sinConfirmar,
      },
    }))
    setCargandoDetalle(null)
  }

  function toggleFila(usuarioId: string) {
    if (filaAbierta === usuarioId) {
      setFilaAbierta(null)
    } else {
      setFilaAbierta(usuarioId)
      cargarDetalleUsuario(usuarioId)
    }
  }

  // Devuelve texto del L/E/V tildado (para mostrar en el desglose)
  const textoLEV = (lev: 'local' | 'empate' | 'visitante' | null): string => {
    if (lev === 'local') return 'tildó 🏠 Local'
    if (lev === 'empate') return 'tildó 🤝 Empate'
    if (lev === 'visitante') return 'tildó ✈ Visitante'
    return 'sin tildar'
  }

  if (cargando) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-zinc-900 text-white">
        <p className="text-yellow-500">Cargando ranking...</p>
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

  const hayPartidosJugados = ranking.some((r) => r.partidos_calificados > 0)

  return (
    <main className="min-h-screen bg-zinc-900 text-white">
      <header className="bg-zinc-800 border-b border-yellow-500/20">
        <div className="max-w-6xl mx-auto px-4 py-4 flex justify-between items-center">
          <div>
            <p className="text-xs tracking-[0.2em] text-yellow-500">★ TABLA DE PARTICIPANTES ★</p>
            <h1 className="text-xl font-medium tracking-wider">RANKING</h1>
          </div>
          <Link href="/dashboard" className="text-sm text-zinc-400 hover:text-yellow-500 transition">
            ← Dashboard
          </Link>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-4 py-8">
        {!hayPartidosJugados && (
          <div className="bg-zinc-800 rounded-lg p-6 border border-yellow-500/20 mb-6 text-center">
            <p className="text-4xl mb-2">⏳</p>
            <h3 className="text-lg text-yellow-500 mb-1">El ranking arranca con el Mundial</h3>
            <p className="text-sm text-zinc-400">
              Una vez que se carguen los primeros resultados, vas a ver acá la tabla de participantes
              actualizada en tiempo real.
            </p>
          </div>
        )}

        <div className="bg-zinc-800 rounded-lg border border-yellow-500/20 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-zinc-900 text-zinc-400 text-xs uppercase tracking-wider">
                <tr>
                  <th className="px-3 py-3 text-left">#</th>
                  <th className="px-3 py-3 text-left">Participante</th>
                  <th className="px-3 py-3 text-center hidden sm:table-cell">Aciertos</th>
                  <th className="px-3 py-3 text-center hidden md:table-cell">Pts Partidos</th>
                  <th className="px-3 py-3 text-center hidden md:table-cell">Pts Grupos</th>
                  <th className="px-3 py-3 text-center font-bold text-yellow-500">Total</th>
                  <th className="px-2 py-3 text-center w-8"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-700">
                {ranking.map((fila, idx) => {
                  const esYo = fila.usuario_id === usuario?.id
                  const colorPosicion =
                    idx === 0
                      ? 'bg-yellow-500/10 border-l-4 border-yellow-500'
                      : idx === 1
                      ? 'bg-zinc-400/5 border-l-4 border-zinc-400/50'
                      : idx === 2
                      ? 'bg-orange-700/10 border-l-4 border-orange-700/50'
                      : ''
                  const resaltarYo = esYo ? 'ring-2 ring-yellow-500/40' : ''
                  const medalla = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : ''
                  const abierta = filaAbierta === fila.usuario_id
                  const detalle = detalles[fila.usuario_id]
                  const estaCargando = cargandoDetalle === fila.usuario_id

                  return (
                    <Fragment key={fila.usuario_id}>
                      <tr
                        onClick={() => toggleFila(fila.usuario_id)}
                        className={`hover:bg-zinc-700/30 transition cursor-pointer ${colorPosicion} ${resaltarYo}`}
                      >
                        <td className="px-3 py-3 text-zinc-500 font-medium">{medalla || idx + 1}</td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{fila.apodo}</span>
                            {esYo && (
                              <span className="text-xs bg-yellow-500/20 text-yellow-500 px-2 py-0.5 rounded border border-yellow-500/30">
                                vos
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-center text-zinc-400 hidden sm:table-cell">
                          {fila.partidos_acertados}
                          <span className="text-zinc-600">/{fila.partidos_calificados}</span>
                        </td>
                        <td className="px-3 py-3 text-center text-zinc-400 hidden md:table-cell">
                          {fila.puntos_partidos}
                        </td>
                        <td className="px-3 py-3 text-center text-zinc-400 hidden md:table-cell">
                          {fila.puntos_grupos}
                        </td>
                        <td className="px-3 py-3 text-center font-bold text-yellow-500">
                          {fila.puntos_total}
                        </td>
                        <td className="px-2 py-3 text-center text-zinc-500">
                          {abierta ? '▲' : '▼'}
                        </td>
                      </tr>

                      {abierta && (
                        <tr className="bg-zinc-900/40">
                          <td colSpan={7} className="px-4 py-4">
                            {estaCargando ? (
                              <p className="text-center text-yellow-500 text-sm py-4 animate-pulse">
                                Cargando desglose de {fila.apodo}...
                              </p>
                            ) : detalle ? (
                              detalle.sin_confirmar ? (
                                <p className="text-center text-zinc-500 text-sm py-4">
                                  {fila.apodo} todavía no confirmó sus pronósticos, no se puede ver el detalle.
                                </p>
                              ) : detalle.partidos.length === 0 && detalle.grupos.length === 0 ? (
                                <p className="text-center text-zinc-500 text-sm py-4">
                                  Todavía no tiene puntos calificados.
                                </p>
                              ) : (
                                <div className="space-y-5">
                                  {detalle.partidos.length > 0 && (
                                    <div>
                                      <p className="text-xs uppercase tracking-wider text-yellow-500 mb-2">
                                        ⚽ Por partidos ({fila.puntos_partidos} pts)
                                      </p>
                                      <div className="space-y-1.5">
                                        {detalle.partidos.map((p) => (
                                          <div
                                            key={p.partido_id}
                                            className="bg-zinc-800/60 rounded px-3 py-2 text-xs"
                                          >
                                            <div className="flex items-center justify-between gap-2 mb-1">
                                              <div className="flex items-center gap-2 flex-1 min-w-0 flex-wrap">
                                                <span className="text-zinc-600">#{p.numero}</span>
                                                <span className="text-zinc-300 truncate">
                                                  {p.equipo_local.nombre} {p.goles_local_real}-{p.goles_visitante_real} {p.equipo_visitante.nombre}
                                                </span>
                                                <span className="text-zinc-600">
                                                  (pronosticó {p.goles_local_pron}-{p.goles_visitante_pron}, {textoLEV(p.prediccion_lev)})
                                                </span>
                                              </div>
                                              <span
                                                className={`font-bold shrink-0 ${
                                                  p.puntos_total === 3
                                                    ? 'text-green-400'
                                                    : p.puntos_total > 0
                                                    ? 'text-yellow-500'
                                                    : 'text-zinc-600'
                                                }`}
                                              >
                                                {p.puntos_total} pt{p.puntos_total !== 1 ? 's' : ''}
                                              </span>
                                            </div>
                                            <div className="flex gap-3 text-[11px]">
                                              <span className={p.puntos_resultado > 0 ? 'text-green-400' : 'text-zinc-600'}>
                                                {p.puntos_resultado > 0 ? '✓' : '✗'} Resultado (L/E/V)
                                              </span>
                                              <span className={p.puntos_goles_local > 0 ? 'text-green-400' : 'text-zinc-600'}>
                                                {p.puntos_goles_local > 0 ? '✓' : '✗'} Goles local
                                              </span>
                                              <span className={p.puntos_goles_visitante > 0 ? 'text-green-400' : 'text-zinc-600'}>
                                                {p.puntos_goles_visitante > 0 ? '✓' : '✗'} Goles visitante
                                              </span>
                                            </div>
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                  )}

                                  {detalle.grupos.length > 0 && (
                                    <div>
                                      <p className="text-xs uppercase tracking-wider text-yellow-500 mb-2">
                                        📊 Por tablas de grupo ({fila.puntos_grupos} pts)
                                      </p>
                                      <div className="space-y-3">
                                        {detalle.grupos.map((g) => {
                                          const mapEquipos = new Map(g.equipos.map((e) => [e.id, e]))
                                          const mapPron = new Map(g.pronostico.map((p) => [p.equipo_id, p]))
                                          const grupoCompleto =
                                            g.partidos_total > 0 && g.partidos_finalizados >= g.partidos_total
                                          const faltan = g.partidos_total - g.partidos_finalizados
                                          return (
                                            <div key={g.grupo_id} className="bg-zinc-800/60 rounded p-3 overflow-x-auto">
                                              <div className="flex items-center justify-between mb-2">
                                                <span className="text-xs font-medium text-zinc-300">
                                                  Grupo {g.letra}
                                                </span>
                                                <span className="text-yellow-500 font-bold text-xs">
                                                  {g.puntos_total} pts
                                                </span>
                                              </div>
                                              {!grupoCompleto && (
                                                <div className="mb-2 bg-zinc-900/60 border border-yellow-500/20 rounded px-2 py-1.5 text-center">
                                                  <p className="text-[10px] text-yellow-500">
                                                    ⏳ Todavía no suma puntos de tabla · {g.partidos_finalizados}/{g.partidos_total} jugados (faltan {faltan})
                                                  </p>
                                                </div>
                                              )}
                                              <table className="w-full text-[11px]">
                                                <thead className="text-zinc-500 uppercase">
                                                  <tr>
                                                    <th className="px-1 py-1 text-left">Equipo</th>
                                                    <th className="px-1 py-1 text-center">Pos</th>
                                                    <th className="px-1 py-1 text-center">G</th>
                                                    <th className="px-1 py-1 text-center">E</th>
                                                    <th className="px-1 py-1 text-center">P</th>
                                                    <th className="px-1 py-1 text-center">GF</th>
                                                    <th className="px-1 py-1 text-center">GC</th>
                                                    <th className="px-1 py-1 text-center">DG</th>
                                                    <th className="px-1 py-1 text-center">Pts</th>
                                                  </tr>
                                                </thead>
                                                <tbody>
                                                  {g.tabla_real.map((real) => {
                                                    const eq = mapEquipos.get(real.equipo_id)
                                                    const pron = mapPron.get(real.equipo_id)
                                                    const cell = (realVal: number, pronVal: number | undefined) => {
                                                      const acerto = grupoCompleto && pronVal !== undefined && pronVal === realVal
                                                      return (
                                                        <td className={`px-1 py-1 text-center ${acerto ? 'bg-green-500/20 text-green-400' : 'text-zinc-400'}`}>
                                                          <div className="font-medium">{realVal}</div>
                                                          {pron && pronVal !== undefined && (
                                                            <div className="text-[9px] text-zinc-500">({pronVal})</div>
                                                          )}
                                                        </td>
                                                      )
                                                    }
                                                    return (
                                                      <tr key={real.equipo_id} className="border-t border-zinc-700">
                                                        <td className="px-1 py-1 text-left">
                                                          <div className="flex items-center gap-1">
                                                            {eq && <Bandera codigoIso={eq.bandera_emoji} nombre={eq.nombre} tamano="xs" />}
                                                            <span className="text-zinc-300">{real.equipo_nombre}</span>
                                                          </div>
                                                        </td>
                                                        {cell(real.posicion, pron?.posicion)}
                                                        {cell(real.pg, pron?.partidos_ganados)}
                                                        {cell(real.pe, pron?.partidos_empatados)}
                                                        {cell(real.pp, pron?.partidos_perdidos)}
                                                        {cell(real.gf, pron?.goles_favor)}
                                                        {cell(real.gc, pron?.goles_contra)}
                                                        {cell(real.dg, pron?.diferencia_goles)}
                                                        {cell(real.pts, pron?.puntos)}
                                                      </tr>
                                                    )
                                                  })}
                                                </tbody>
                                              </table>
                                              <p className="text-[9px] text-zinc-500 mt-1.5 text-center">
                                                {grupoCompleto
                                                  ? 'Número grande = real · (paréntesis) = pronóstico · Verde = acertó'
                                                  : 'Número grande = real · (paréntesis) = pronóstico'}
                                              </p>
                                            </div>
                                          )
                                        })}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              )
                            ) : null}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className="px-4 py-3 bg-zinc-900/50 border-t border-zinc-700">
            <div className="flex flex-wrap gap-4 justify-center text-xs mb-2">
              <span className="flex items-center gap-1.5">
                <span className="text-base">🥇</span>
                <span className="text-zinc-400">1° puesto</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="text-base">🥈</span>
                <span className="text-zinc-400">2° puesto</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="text-base">🥉</span>
                <span className="text-zinc-400">3° puesto</span>
              </span>
            </div>
            <p className="text-xs text-zinc-500 text-center">
              ⚽ Tocá cualquier participante para ver su desglose · Puntos FIFA 2026
            </p>
          </div>
        </div>

        <div className="mt-6 text-center text-xs text-zinc-500">
          <p>
            <span className="text-yellow-500">+1 pt</span> por acertar resultado (L/E/V) ·{' '}
            <span className="text-yellow-500">+1 pt</span> por goles del local ·{' '}
            <span className="text-yellow-500">+1 pt</span> por goles del visitante
          </p>
          <p className="mt-1">
            <span className="text-yellow-500">+1 pt</span> por cada celda correcta en tabla de grupos
          </p>
          <p className="mt-2 text-[11px] text-zinc-600">
            El acierto de Resultado (L/E/V) se calcula según lo que tildaste, independiente del marcador.
          </p>
        </div>
      </div>
    </main>
  )
}
