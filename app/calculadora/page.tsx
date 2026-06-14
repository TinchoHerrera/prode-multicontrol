'use client'

import { useEffect, useState, useMemo, Fragment } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '../lib/supabase'

// ============================================================================
// TIPOS
// ============================================================================

interface Usuario {
  id: string
  nombre: string
  apodo: string
  es_admin?: boolean
}

interface Equipo {
  id: number
  nombre: string
  codigo: string
  grupo_id: number | null
}

interface Grupo {
  id: number
  letra: string
}

interface Partido {
  id: number
  numero: number
  grupo_id: number | null
  equipo_local_id: number | null
  equipo_visitante_id: number | null
  estado: string
  goles_local: number | null
  goles_visitante: number | null
}

interface PrediccionPartido {
  usuario_id: string
  partido_id: number
  goles_local: number | null
  goles_visitante: number | null
}

interface PrediccionGrupo {
  usuario_id: string
  grupo_id: number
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

// Resultado de un partido en la simulación (real fijo o simulado)
interface ResultadoSim {
  goles_local: number | null
  goles_visitante: number | null
}

// Fila de stats de un equipo (replica stats_equipo_en_partidos)
interface StatsEquipo {
  equipo_id: number
  equipo_nombre: string
  pj: number
  pg: number
  pe: number
  pp: number
  gf: number
  gc: number
  dif: number
  pts: number
}

// Detalle de cómo sumó puntos en un partido
interface DetallePartido {
  partido_numero: number
  local: string
  visitante: string
  resultado_real: string // marcador simulado/real, ej "2-1"
  pronostico: string // lo que pronosticó, ej "1-1"
  pts_resultado: number // +1 si acertó L/E/V
  pts_goles_local: number // +1 si acertó goles local
  pts_goles_visitante: number // +1 si acertó goles visitante
  total: number
}

// Detalle de cómo sumó puntos en un grupo (por equipo)
interface DetalleGrupoEquipo {
  equipo: string
  // aciertos celda por celda (true = acertó esa celda)
  pos: boolean
  pg: boolean
  pe: boolean
  pp: boolean
  gf: boolean
  gc: boolean
  dif: boolean
  pts: boolean
  total: number
}

interface DetalleGrupo {
  letra: string
  equipos: DetalleGrupoEquipo[]
  total: number
}

// Fila final de la tabla del ranking simulado
interface FilaRankingSim {
  usuario_id: string
  apodo: string
  puntos_partidos: number
  puntos_grupos: number
  puntos_total: number
  detalle_partidos: DetallePartido[]
  detalle_grupos: DetalleGrupo[]
}

// ============================================================================
// LÓGICA DE CÁLCULO (replica exacta de las funciones SQL del backend)
// ============================================================================

// Replica stats_equipo_en_partidos: calcula PJ/G/E/P/GF/GC/DIF/PTS de un equipo
// sobre un conjunto de partidos que tengan resultado (real o simulado).
function statsEquipo(
  equipoId: number,
  equipoNombre: string,
  partidosGrupo: Partido[],
  resultados: Map<number, ResultadoSim>
): StatsEquipo {
  let pj = 0, pg = 0, pe = 0, pp = 0, gf = 0, gc = 0
  for (const par of partidosGrupo) {
    const res = resultados.get(par.id)
    if (!res || res.goles_local === null || res.goles_visitante === null) continue
    const esLocal = par.equipo_local_id === equipoId
    const esVisitante = par.equipo_visitante_id === equipoId
    if (!esLocal && !esVisitante) continue
    const golesFavor = esLocal ? res.goles_local : res.goles_visitante
    const golesContra = esLocal ? res.goles_visitante : res.goles_local
    pj++
    gf += golesFavor
    gc += golesContra
    if (golesFavor > golesContra) pg++
    else if (golesFavor === golesContra) pe++
    else pp++
  }
  return {
    equipo_id: equipoId,
    equipo_nombre: equipoNombre,
    pj, pg, pe, pp, gf, gc,
    dif: gf - gc,
    pts: pg * 3 + pe,
  }
}

// Replica tabla_real_grupo: arma la tabla del grupo con desempate H2H FIFA.
// Devuelve las filas con posición asignada (1..4).
function tablaRealGrupo(
  grupoId: number,
  equiposGrupo: Equipo[],
  partidosGrupo: Partido[],
  resultados: Map<number, ResultadoSim>
): (StatsEquipo & { posicion: number })[] {
  // 1. Stats globales de cada equipo (sobre todos los partidos del grupo)
  const statsGlobales = equiposGrupo.map((eq) =>
    statsEquipo(eq.id, eq.nombre, partidosGrupo, resultados)
  )

  // 2. Agrupar por puntos (de mayor a menor) y resolver empates por H2H
  const puntosUnicos = Array.from(new Set(statsGlobales.map((s) => s.pts))).sort(
    (a, b) => b - a
  )

  const tabla: (StatsEquipo & { posicion: number })[] = []
  let posicionActual = 0

  for (const pts of puntosUnicos) {
    const empatados = statsGlobales.filter((s) => s.pts === pts)

    if (empatados.length === 1) {
      posicionActual++
      tabla.push({ ...empatados[0], posicion: posicionActual })
      continue
    }

    // Hay empate -> calcular H2H solo entre los empatados
    const idsEmpatados = empatados.map((s) => s.equipo_id)
    const partidosH2H = partidosGrupo.filter((par) => {
      const res = resultados.get(par.id)
      if (!res || res.goles_local === null || res.goles_visitante === null) return false
      return (
        par.equipo_local_id !== null &&
        par.equipo_visitante_id !== null &&
        idsEmpatados.includes(par.equipo_local_id) &&
        idsEmpatados.includes(par.equipo_visitante_id)
      )
    })

    // Stats H2H de cada empatado (solo entre ellos)
    const conH2H = empatados.map((s) => {
      const h2h = statsEquipo(s.equipo_id, s.equipo_nombre, partidosH2H, resultados)
      return { global: s, h2h }
    })

    // Orden FIFA: pts H2H desc, dif H2H desc, gf H2H desc, dif global desc, gf global desc, nombre asc
    conH2H.sort((a, b) => {
      if (b.h2h.pts !== a.h2h.pts) return b.h2h.pts - a.h2h.pts
      if (b.h2h.dif !== a.h2h.dif) return b.h2h.dif - a.h2h.dif
      if (b.h2h.gf !== a.h2h.gf) return b.h2h.gf - a.h2h.gf
      if (b.global.dif !== a.global.dif) return b.global.dif - a.global.dif
      if (b.global.gf !== a.global.gf) return b.global.gf - a.global.gf
      return a.global.equipo_nombre.localeCompare(b.global.equipo_nombre)
    })

    for (const item of conH2H) {
      posicionActual++
      tabla.push({ ...item.global, posicion: posicionActual })
    }
  }

  return tabla
}

// Determina el ganador (L/E/V) a partir de un marcador
function ganadorDe(gl: number, gv: number): 'L' | 'E' | 'V' {
  if (gl > gv) return 'L'
  if (gl < gv) return 'V'
  return 'E'
}

// ============================================================================
// COMPONENTE PRINCIPAL
// ============================================================================

export default function CalculadoraPage() {
  const router = useRouter()
  const [usuario, setUsuario] = useState<Usuario | null>(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Datos crudos traídos de Supabase (una sola vez)
  const [usuarios, setUsuarios] = useState<Usuario[]>([])
  const [equipos, setEquipos] = useState<Equipo[]>([])
  const [grupos, setGrupos] = useState<Grupo[]>([])
  const [partidos, setPartidos] = useState<Partido[]>([])
  const [predPartidos, setPredPartidos] = useState<PrediccionPartido[]>([])
  const [predGrupos, setPredGrupos] = useState<PrediccionGrupo[]>([])

  // Estado de la simulación: resultados que el usuario va cargando.
  // Arranca con los partidos reales finalizados ya fijados.
  const [resultados, setResultados] = useState<Map<number, ResultadoSim>>(new Map())

  // Qué grupo está expandido en la vista (acordeón)
  const [grupoAbierto, setGrupoAbierto] = useState<number | null>(null)

  // Qué participantes tienen su desglose desplegado en la tabla
  const [filasAbiertas, setFilasAbiertas] = useState<Set<string>>(new Set())

  function toggleFila(usuarioId: string) {
    setFilasAbiertas((prev) => {
      const next = new Set(prev)
      if (next.has(usuarioId)) next.delete(usuarioId)
      else next.add(usuarioId)
      return next
    })
  }

  // --------------------------------------------------------------------------
  // CARGA INICIAL
  // --------------------------------------------------------------------------
  useEffect(() => {
    const cargar = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        router.push('/login')
        return
      }

      const { data: userData } = await supabase
        .from('usuarios')
        .select('id, nombre, apodo, es_admin')
        .eq('id', session.user.id)
        .single()

      if (!userData) {
        await supabase.auth.signOut()
        router.push('/login')
        return
      }
      setUsuario(userData)

      // Traemos TODO de una sola vez
      const [
        { data: usuariosData },
        { data: equiposData },
        { data: gruposData },
        { data: partidosData },
        { data: predPartidosData },
        { data: predGruposData },
      ] = await Promise.all([
        supabase.from('usuarios').select('id, nombre, apodo'),
        supabase.from('equipos').select('id, nombre, codigo, grupo_id'),
        supabase.from('grupos').select('id, letra'),
        supabase
          .from('partidos')
          .select('id, numero, grupo_id, equipo_local_id, equipo_visitante_id, estado, goles_local, goles_visitante')
          .eq('fase', 'grupos'),
        supabase
          .from('predicciones_partidos')
          .select('usuario_id, partido_id, goles_local, goles_visitante'),
        supabase
          .from('predicciones_grupos')
          .select('usuario_id, grupo_id, equipo_id, posicion, partidos_ganados, partidos_empatados, partidos_perdidos, goles_favor, goles_contra, diferencia_goles, puntos'),
      ])

      if (!usuariosData || !equiposData || !gruposData || !partidosData) {
        setError('No se pudieron cargar los datos. Probá recargar la página.')
        setCargando(false)
        return
      }

      setUsuarios(usuariosData)
      setEquipos(equiposData)
      setGrupos((gruposData as Grupo[]).sort((a, b) => a.letra.localeCompare(b.letra)))
      setPartidos((partidosData as Partido[]).sort((a, b) => a.numero - b.numero))
      setPredPartidos(predPartidosData || [])
      setPredGrupos(predGruposData || [])

      // Inicializar resultados: los partidos finalizados arrancan fijados
      const mapInicial = new Map<number, ResultadoSim>()
      for (const par of partidosData) {
        if (par.estado === 'finalizado' && par.goles_local !== null && par.goles_visitante !== null) {
          mapInicial.set(par.id, {
            goles_local: par.goles_local,
            goles_visitante: par.goles_visitante,
          })
        }
      }
      setResultados(mapInicial)

      // Abrir el primer grupo por defecto
      if (gruposData.length > 0) {
        setGrupoAbierto(gruposData[0].id)
      }

      setCargando(false)
    }

    cargar()
  }, [router])

  // --------------------------------------------------------------------------
  // MAPAS AUXILIARES (memoizados)
  // --------------------------------------------------------------------------
  const equipoPorId = useMemo(() => {
    const m = new Map<number, Equipo>()
    equipos.forEach((e) => m.set(e.id, e))
    return m
  }, [equipos])

  const equiposPorGrupo = useMemo(() => {
    const m = new Map<number, Equipo[]>()
    equipos.forEach((e) => {
      if (e.grupo_id === null) return
      if (!m.has(e.grupo_id)) m.set(e.grupo_id, [])
      m.get(e.grupo_id)!.push(e)
    })
    return m
  }, [equipos])

  const partidosPorGrupo = useMemo(() => {
    const m = new Map<number, Partido[]>()
    partidos.forEach((p) => {
      if (p.grupo_id === null) return
      if (!m.has(p.grupo_id)) m.set(p.grupo_id, [])
      m.get(p.grupo_id)!.push(p)
    })
    return m
  }, [partidos])

  // --------------------------------------------------------------------------
  // CÁLCULO DEL RANKING SIMULADO (el corazón, en vivo)
  // --------------------------------------------------------------------------
  const rankingSim = useMemo<FilaRankingSim[]>(() => {
    if (usuarios.length === 0) return []

    // Inicializar acumuladores y detalle por usuario
    const ptsPartidos = new Map<string, number>()
    const ptsGrupos = new Map<string, number>()
    const detPartidos = new Map<string, DetallePartido[]>()
    const detGrupos = new Map<string, DetalleGrupo[]>()
    usuarios.forEach((u) => {
      ptsPartidos.set(u.id, 0)
      ptsGrupos.set(u.id, 0)
      detPartidos.set(u.id, [])
      detGrupos.set(u.id, [])
    })

    // ---- PUNTOS POR PARTIDO ----
    // Indexar predicciones por partido para recorrer rápido
    const predsPorPartido = new Map<number, PrediccionPartido[]>()
    predPartidos.forEach((pp) => {
      if (!predsPorPartido.has(pp.partido_id)) predsPorPartido.set(pp.partido_id, [])
      predsPorPartido.get(pp.partido_id)!.push(pp)
    })

    for (const par of partidos) {
      const res = resultados.get(par.id)
      if (!res || res.goles_local === null || res.goles_visitante === null) continue
      const resultadoReal = ganadorDe(res.goles_local, res.goles_visitante)
      const nombreLocal = par.equipo_local_id ? equipoPorId.get(par.equipo_local_id)?.nombre || '—' : '—'
      const nombreVisit = par.equipo_visitante_id ? equipoPorId.get(par.equipo_visitante_id)?.nombre || '—' : '—'

      const preds = predsPorPartido.get(par.id) || []
      for (const pred of preds) {
        if (pred.goles_local === null || pred.goles_visitante === null) continue
        const resultadoPron = ganadorDe(pred.goles_local, pred.goles_visitante)
        const pR = resultadoPron === resultadoReal ? 1 : 0
        const pGL = pred.goles_local === res.goles_local ? 1 : 0
        const pGV = pred.goles_visitante === res.goles_visitante ? 1 : 0
        const pts = pR + pGL + pGV
        ptsPartidos.set(pred.usuario_id, (ptsPartidos.get(pred.usuario_id) || 0) + pts)

        // Guardar detalle solo si sumó algo (para no llenar de ceros)
        if (pts > 0) {
          detPartidos.get(pred.usuario_id)!.push({
            partido_numero: par.numero,
            local: nombreLocal,
            visitante: nombreVisit,
            resultado_real: `${res.goles_local}-${res.goles_visitante}`,
            pronostico: `${pred.goles_local}-${pred.goles_visitante}`,
            pts_resultado: pR,
            pts_goles_local: pGL,
            pts_goles_visitante: pGV,
            total: pts,
          })
        }
      }
    }

    // ---- PUNTOS POR GRUPO (solo grupos con los 3+ partidos completos) ----
    // Indexar predicciones de grupo por (usuario, grupo, equipo)
    const predGrupoKey = (uid: string, gid: number, eid: number) => `${uid}|${gid}|${eid}`
    const predGrupoMap = new Map<string, PrediccionGrupo>()
    predGrupos.forEach((pg) => {
      predGrupoMap.set(predGrupoKey(pg.usuario_id, pg.grupo_id, pg.equipo_id), pg)
    })

    for (const grupo of grupos) {
      const partidosG = partidosPorGrupo.get(grupo.id) || []
      const equiposG = equiposPorGrupo.get(grupo.id) || []
      if (partidosG.length === 0 || equiposG.length === 0) continue

      // ¿Están TODOS los partidos del grupo con resultado?
      const todosCompletos = partidosG.every((par) => {
        const r = resultados.get(par.id)
        return r && r.goles_local !== null && r.goles_visitante !== null
      })
      if (!todosCompletos) continue // grupo incompleto -> no suma puntos de grupo

      // Armar tabla real del grupo
      const tabla = tablaRealGrupo(grupo.id, equiposG, partidosG, resultados)

      // Comparar contra el pronóstico de cada usuario, celda por celda
      for (const u of usuarios) {
        let ptsGrupo = 0
        const equiposDet: DetalleGrupoEquipo[] = []
        for (const filaReal of tabla) {
          const pron = predGrupoMap.get(predGrupoKey(u.id, grupo.id, filaReal.equipo_id))
          if (!pron) continue
          const aPos = pron.posicion === filaReal.posicion
          const aPG = pron.partidos_ganados === filaReal.pg
          const aPE = pron.partidos_empatados === filaReal.pe
          const aPP = pron.partidos_perdidos === filaReal.pp
          const aGF = pron.goles_favor === filaReal.gf
          const aGC = pron.goles_contra === filaReal.gc
          const aDIF = pron.diferencia_goles === filaReal.dif
          const aPts = pron.puntos === filaReal.pts
          const totalEq =
            (aPos ? 1 : 0) + (aPG ? 1 : 0) + (aPE ? 1 : 0) + (aPP ? 1 : 0) +
            (aGF ? 1 : 0) + (aGC ? 1 : 0) + (aDIF ? 1 : 0) + (aPts ? 1 : 0)
          ptsGrupo += totalEq
          if (totalEq > 0) {
            equiposDet.push({
              equipo: filaReal.equipo_nombre,
              pos: aPos, pg: aPG, pe: aPE, pp: aPP,
              gf: aGF, gc: aGC, dif: aDIF, pts: aPts,
              total: totalEq,
            })
          }
        }
        ptsGrupos.set(u.id, (ptsGrupos.get(u.id) || 0) + ptsGrupo)
        if (ptsGrupo > 0) {
          detGrupos.get(u.id)!.push({
            letra: grupo.letra,
            equipos: equiposDet,
            total: ptsGrupo,
          })
        }
      }
    }

    // ---- ARMAR FILAS Y ORDENAR ----
    const filas: FilaRankingSim[] = usuarios.map((u) => {
      const pp = ptsPartidos.get(u.id) || 0
      const pg = ptsGrupos.get(u.id) || 0
      return {
        usuario_id: u.id,
        apodo: u.apodo || u.nombre || 'Sin apodo',
        puntos_partidos: pp,
        puntos_grupos: pg,
        puntos_total: pp + pg,
        detalle_partidos: detPartidos.get(u.id) || [],
        detalle_grupos: detGrupos.get(u.id) || [],
      }
    })

    filas.sort((a, b) => {
      if (b.puntos_total !== a.puntos_total) return b.puntos_total - a.puntos_total
      return a.apodo.localeCompare(b.apodo)
    })

    return filas
  }, [usuarios, partidos, resultados, predPartidos, predGrupos, grupos, partidosPorGrupo, equiposPorGrupo, equipoPorId])

  // --------------------------------------------------------------------------
  // HANDLERS
  // --------------------------------------------------------------------------
  function setResultado(partidoId: number, lado: 'local' | 'visitante', valor: string) {
    const num = valor === '' ? null : Math.max(0, parseInt(valor, 10))
    setResultados((prev) => {
      const next = new Map(prev)
      const actual = next.get(partidoId) || { goles_local: null, goles_visitante: null }
      next.set(partidoId, {
        ...actual,
        [lado === 'local' ? 'goles_local' : 'goles_visitante']:
          num === null || isNaN(num) ? null : num,
      })
      return next
    })
  }

  function limpiarSimulacion() {
    // Vuelve a dejar SOLO los resultados reales finalizados
    const mapInicial = new Map<number, ResultadoSim>()
    for (const par of partidos) {
      if (par.estado === 'finalizado' && par.goles_local !== null && par.goles_visitante !== null) {
        mapInicial.set(par.id, {
          goles_local: par.goles_local,
          goles_visitante: par.goles_visitante,
        })
      }
    }
    setResultados(mapInicial)
  }

  // --------------------------------------------------------------------------
  // RENDER
  // --------------------------------------------------------------------------
  if (cargando) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-zinc-900 text-white">
        <p className="text-yellow-500 animate-pulse">Cargando calculadora...</p>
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

  // Estadísticas de progreso de la simulación
  const totalPartidos = partidos.length
  const partidosCompletos = partidos.filter((p) => {
    const r = resultados.get(p.id)
    return r && r.goles_local !== null && r.goles_visitante !== null
  }).length

  const miFila = rankingSim.find((f) => f.usuario_id === usuario?.id)
  const miPosicion = rankingSim.findIndex((f) => f.usuario_id === usuario?.id) + 1
  const lider = rankingSim[0]
  const faltaParaPrimero = miFila && lider ? lider.puntos_total - miFila.puntos_total : 0

  return (
    <main className="min-h-screen bg-zinc-900 text-white pb-20">
      {/* Header */}
      <header className="bg-zinc-800 border-b border-yellow-500/20 sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 py-4 flex justify-between items-center">
          <div>
            <p className="text-xs tracking-[0.2em] text-yellow-500">★ SIMULADOR ★</p>
            <h1 className="text-xl font-medium tracking-wider">CALCULADORA · PRIMERA FASE</h1>
          </div>
          <Link href="/dashboard" className="text-sm text-zinc-400 hover:text-yellow-500 transition">
            ← Dashboard
          </Link>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-4 py-6">
        {/* Explicación */}
        <div className="bg-zinc-800/60 rounded-lg p-4 border border-yellow-500/20 mb-6">
          <p className="text-sm text-zinc-300 leading-relaxed">
            Simulá los resultados de la fase de grupos y mirá cómo quedaría la tabla de participantes.
            Los partidos <span className="text-yellow-500">ya jugados están fijos</span>; el resto los
            cargás vos. Los puntos de tabla de grupo se suman{' '}
            <span className="text-yellow-500">solo cuando completás los partidos de ese grupo</span>.
          </p>
        </div>

        {/* Barra de progreso */}
        <div className="mb-6">
          <div className="flex justify-between text-xs text-zinc-400 mb-1">
            <span>Partidos cargados</span>
            <span>
              {partidosCompletos} / {totalPartidos}
            </span>
          </div>
          <div className="h-2 bg-zinc-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-yellow-500 transition-all duration-300"
              style={{ width: `${totalPartidos ? (partidosCompletos / totalPartidos) * 100 : 0}%` }}
            />
          </div>
        </div>

        <div className="grid lg:grid-cols-2 gap-6">
          {/* COLUMNA IZQUIERDA: simulación de partidos por grupo */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm uppercase tracking-wider text-zinc-400">Resultados a simular</h2>
              <button
                onClick={limpiarSimulacion}
                className="text-xs text-zinc-400 hover:text-yellow-500 border border-zinc-700 hover:border-yellow-500/40 rounded px-3 py-1 transition"
              >
                ↺ Reiniciar
              </button>
            </div>

            <div className="space-y-2">
              {grupos.map((grupo) => {
                const partidosG = partidosPorGrupo.get(grupo.id) || []
                const completosG = partidosG.filter((p) => {
                  const r = resultados.get(p.id)
                  return r && r.goles_local !== null && r.goles_visitante !== null
                }).length
                const grupoCompleto = partidosG.length > 0 && completosG === partidosG.length
                const abierto = grupoAbierto === grupo.id

                return (
                  <div key={grupo.id} className="bg-zinc-800 rounded-lg border border-zinc-700 overflow-hidden">
                    {/* Cabecera del grupo (toggle) */}
                    <button
                      onClick={() => setGrupoAbierto(abierto ? null : grupo.id)}
                      className="w-full flex items-center justify-between px-4 py-3 hover:bg-zinc-700/30 transition"
                    >
                      <div className="flex items-center gap-3">
                        <span className="text-yellow-500 font-bold text-lg">Grupo {grupo.letra}</span>
                        {grupoCompleto && (
                          <span className="text-[10px] bg-yellow-500/20 text-yellow-500 px-2 py-0.5 rounded border border-yellow-500/30">
                            ✓ suma tabla
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-xs text-zinc-500">
                          {completosG}/{partidosG.length}
                        </span>
                        <span className="text-zinc-500">{abierto ? '▲' : '▼'}</span>
                      </div>
                    </button>

                    {/* Partidos del grupo */}
                    {abierto && (
                      <div className="px-3 pb-3 space-y-2">
                        {partidosG.map((par) => {
                          const local = par.equipo_local_id ? equipoPorId.get(par.equipo_local_id) : null
                          const visit = par.equipo_visitante_id ? equipoPorId.get(par.equipo_visitante_id) : null
                          const res = resultados.get(par.id) || { goles_local: null, goles_visitante: null }
                          const esFijo = par.estado === 'finalizado'

                          return (
                            <div
                              key={par.id}
                              className={`flex items-center gap-2 rounded-lg px-3 py-2 ${
                                esFijo
                                  ? 'bg-zinc-900/60 border border-yellow-500/30'
                                  : 'bg-zinc-900/30 border border-zinc-700'
                              }`}
                            >
                              {/* Local */}
                              <div className="flex-1 text-right text-sm truncate">
                                {local?.nombre || '—'}
                              </div>

                              {/* Marcador */}
                              {esFijo ? (
                                <div className="flex items-center gap-1.5">
                                  <span className="w-8 text-center font-bold text-yellow-500">
                                    {res.goles_local}
                                  </span>
                                  <span className="text-zinc-600">–</span>
                                  <span className="w-8 text-center font-bold text-yellow-500">
                                    {res.goles_visitante}
                                  </span>
                                </div>
                              ) : (
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="number"
                                    min="0"
                                    inputMode="numeric"
                                    value={res.goles_local === null ? '' : res.goles_local}
                                    onChange={(e) => setResultado(par.id, 'local', e.target.value)}
                                    className="w-9 h-9 text-center bg-zinc-800 border border-zinc-600 rounded focus:border-yellow-500 focus:outline-none text-white"
                                  />
                                  <span className="text-zinc-600">–</span>
                                  <input
                                    type="number"
                                    min="0"
                                    inputMode="numeric"
                                    value={res.goles_visitante === null ? '' : res.goles_visitante}
                                    onChange={(e) => setResultado(par.id, 'visitante', e.target.value)}
                                    className="w-9 h-9 text-center bg-zinc-800 border border-zinc-600 rounded focus:border-yellow-500 focus:outline-none text-white"
                                  />
                                </div>
                              )}

                              {/* Visitante */}
                              <div className="flex-1 text-left text-sm truncate">
                                {visit?.nombre || '—'}
                              </div>

                              {esFijo && (
                                <span className="text-[10px] text-yellow-500/70" title="Resultado real">
                                  🔒
                                </span>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          {/* COLUMNA DERECHA: ranking simulado en vivo */}
          <div>
            <h2 className="text-sm uppercase tracking-wider text-zinc-400 mb-3">
              Tabla simulada (en vivo)
            </h2>

            {/* Tu resumen personal */}
            {miFila && (
              <div className="bg-gradient-to-br from-yellow-500/10 to-zinc-800 rounded-lg border border-yellow-500/30 p-4 mb-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs text-zinc-400 mb-1">Tu posición simulada</p>
                    <p className="text-2xl font-bold text-yellow-500">
                      {miPosicion}° <span className="text-base font-normal text-zinc-300">de {rankingSim.length}</span>
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-zinc-400 mb-1">Tus puntos</p>
                    <p className="text-2xl font-bold text-white">{miFila.puntos_total}</p>
                  </div>
                </div>
                {miPosicion === 1 ? (
                  <p className="text-sm text-yellow-500 mt-3 text-center">
                    🏆 ¡Estás puntero en este escenario!
                  </p>
                ) : (
                  <p className="text-sm text-zinc-300 mt-3 text-center">
                    Te faltan <span className="text-yellow-500 font-bold">{faltaParaPrimero}</span>{' '}
                    {faltaParaPrimero === 1 ? 'punto' : 'puntos'} para alcanzar a{' '}
                    <span className="text-yellow-500">{lider?.apodo}</span>
                  </p>
                )}
              </div>
            )}

            {/* Tabla completa */}
            <div className="bg-zinc-800 rounded-lg border border-yellow-500/20 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-zinc-900 text-zinc-400 text-xs uppercase tracking-wider">
                    <tr>
                      <th className="px-3 py-2.5 text-left">#</th>
                      <th className="px-3 py-2.5 text-left">Participante</th>
                      <th className="px-2 py-2.5 text-center hidden sm:table-cell">Part.</th>
                      <th className="px-2 py-2.5 text-center hidden sm:table-cell">Grup.</th>
                      <th className="px-3 py-2.5 text-center font-bold text-yellow-500">Total</th>
                      <th className="px-2 py-2.5 text-center w-8"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-700">
                    {rankingSim.map((fila, idx) => {
                      const esYo = fila.usuario_id === usuario?.id
                      const colorPos =
                        idx === 0
                          ? 'bg-yellow-500/10 border-l-4 border-yellow-500'
                          : idx === 1
                          ? 'bg-zinc-400/5 border-l-4 border-zinc-400/50'
                          : idx === 2
                          ? 'bg-orange-700/10 border-l-4 border-orange-700/50'
                          : ''
                      const resaltarYo = esYo ? 'ring-2 ring-yellow-500/40' : ''
                      const medalla = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : ''
                      const abierta = filasAbiertas.has(fila.usuario_id)
                      const sinPuntos = fila.puntos_total === 0

                      return (
                        <Fragment key={fila.usuario_id}>
                          <tr
                            onClick={() => toggleFila(fila.usuario_id)}
                            className={`transition cursor-pointer hover:bg-zinc-700/30 ${colorPos} ${resaltarYo}`}
                          >
                            <td className="px-3 py-2.5 text-zinc-500 font-medium">{medalla || idx + 1}</td>
                            <td className="px-3 py-2.5">
                              <div className="flex items-center gap-2">
                                <span className="font-medium">{fila.apodo}</span>
                                {esYo && (
                                  <span className="text-[10px] bg-yellow-500/20 text-yellow-500 px-1.5 py-0.5 rounded border border-yellow-500/30">
                                    vos
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-2 py-2.5 text-center text-zinc-400 hidden sm:table-cell">
                              {fila.puntos_partidos}
                            </td>
                            <td className="px-2 py-2.5 text-center text-zinc-400 hidden sm:table-cell">
                              {fila.puntos_grupos}
                            </td>
                            <td className="px-3 py-2.5 text-center font-bold text-yellow-500">
                              {fila.puntos_total}
                            </td>
                            <td className="px-2 py-2.5 text-center text-zinc-500">
                              {abierta ? '▲' : '▼'}
                            </td>
                          </tr>

                          {/* Desglose desplegable */}
                          {abierta && (
                            <tr className="bg-zinc-900/40">
                              <td colSpan={6} className="px-4 py-4">
                                {sinPuntos ? (
                                  <p className="text-sm text-zinc-500 text-center py-2">
                                    Todavía no suma puntos en este escenario.
                                  </p>
                                ) : (
                                  <div className="space-y-4">
                                    {/* Detalle de partidos */}
                                    {fila.detalle_partidos.length > 0 && (
                                      <div>
                                        <p className="text-xs uppercase tracking-wider text-yellow-500 mb-2">
                                          Por partidos ({fila.puntos_partidos} pts)
                                        </p>
                                        <div className="space-y-1.5">
                                          {fila.detalle_partidos.map((d) => (
                                            <div
                                              key={d.partido_numero}
                                              className="flex items-center justify-between gap-2 text-xs bg-zinc-800/60 rounded px-3 py-2"
                                            >
                                              <div className="flex-1 min-w-0">
                                                <span className="text-zinc-300 truncate">
                                                  {d.local} {d.resultado_real} {d.visitante}
                                                </span>
                                                <span className="text-zinc-600 ml-2">
                                                  (pronosticó {d.pronostico})
                                                </span>
                                              </div>
                                              <div className="flex items-center gap-1.5 shrink-0">
                                                {d.pts_resultado > 0 && (
                                                  <span className="text-[10px] bg-green-500/15 text-green-400 px-1.5 py-0.5 rounded">
                                                    resultado +1
                                                  </span>
                                                )}
                                                {d.pts_goles_local > 0 && (
                                                  <span className="text-[10px] bg-green-500/15 text-green-400 px-1.5 py-0.5 rounded">
                                                    gol L +1
                                                  </span>
                                                )}
                                                {d.pts_goles_visitante > 0 && (
                                                  <span className="text-[10px] bg-green-500/15 text-green-400 px-1.5 py-0.5 rounded">
                                                    gol V +1
                                                  </span>
                                                )}
                                                <span className="text-yellow-500 font-bold w-6 text-right">
                                                  {d.total}
                                                </span>
                                              </div>
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    )}

                                    {/* Detalle de grupos */}
                                    {fila.detalle_grupos.length > 0 && (
                                      <div>
                                        <p className="text-xs uppercase tracking-wider text-yellow-500 mb-2">
                                          Por tablas de grupo ({fila.puntos_grupos} pts)
                                        </p>
                                        <div className="space-y-2">
                                          {fila.detalle_grupos.map((g) => (
                                            <div key={g.letra} className="bg-zinc-800/60 rounded px-3 py-2">
                                              <div className="flex items-center justify-between mb-1.5">
                                                <span className="text-xs font-medium text-zinc-300">
                                                  Grupo {g.letra}
                                                </span>
                                                <span className="text-yellow-500 font-bold text-xs">
                                                  {g.total} pts
                                                </span>
                                              </div>
                                              <div className="space-y-1">
                                                {g.equipos.map((e) => (
                                                  <div
                                                    key={e.equipo}
                                                    className="flex items-center justify-between gap-2 text-[11px]"
                                                  >
                                                    <span className="text-zinc-400 flex-1 truncate">{e.equipo}</span>
                                                    <div className="flex flex-wrap gap-1 justify-end">
                                                      {e.pos && <span className="bg-green-500/15 text-green-400 px-1 rounded">pos</span>}
                                                      {e.pg && <span className="bg-green-500/15 text-green-400 px-1 rounded">PG</span>}
                                                      {e.pe && <span className="bg-green-500/15 text-green-400 px-1 rounded">PE</span>}
                                                      {e.pp && <span className="bg-green-500/15 text-green-400 px-1 rounded">PP</span>}
                                                      {e.gf && <span className="bg-green-500/15 text-green-400 px-1 rounded">GF</span>}
                                                      {e.gc && <span className="bg-green-500/15 text-green-400 px-1 rounded">GC</span>}
                                                      {e.dif && <span className="bg-green-500/15 text-green-400 px-1 rounded">DIF</span>}
                                                      {e.pts && <span className="bg-green-500/15 text-green-400 px-1 rounded">Pts</span>}
                                                      <span className="text-yellow-500 font-bold w-4 text-right">{e.total}</span>
                                                    </div>
                                                  </div>
                                                ))}
                                              </div>
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              <div className="px-4 py-2.5 bg-zinc-900/50 border-t border-zinc-700">
                <p className="text-[11px] text-zinc-500 text-center">
                  Part. = puntos por partido · Grup. = puntos por tabla de grupo · cálculo FIFA 2026
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  )
}
