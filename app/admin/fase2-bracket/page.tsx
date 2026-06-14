'use client'

import { useEffect, useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '../../lib/supabase'

interface Equipo {
  id: number
  nombre: string
  codigo: string
  bandera_emoji: string | null
  grupo_id: number
}

interface Grupo {
  id: number
  letra: string
}

interface Fase2Config {
  habilitada: boolean
  bracket_publicado: boolean
}

// Estado: cargado pero NO publicado todavía (solo en memoria local hasta tocar Publicar)
interface ClasificadosState {
  primeros: { [grupoLetra: string]: number | null }
  segundos: { [grupoLetra: string]: number | null }
  tercerosMarcados: Set<string>  // letras de grupos cuyos terceros clasifican
  terceros: { [grupoLetra: string]: number | null }
  cruces: Array<{ local: number | null; visitante: number | null }>  // 16 llaves
}

export default function Fase2BracketPage() {
  const router = useRouter()
  const [cargando, setCargando] = useState(true)
  const [publicando, setPublicando] = useState(false)
  const [esAdmin, setEsAdmin] = useState(false)
  const [config, setConfig] = useState<Fase2Config | null>(null)
  const [bloqueado, setBloqueado] = useState(false)
  const [grupos, setGrupos] = useState<Grupo[]>([])
  const [equiposPorGrupo, setEquiposPorGrupo] = useState<{ [letra: string]: Equipo[] }>({})
  const [todosEquipos, setTodosEquipos] = useState<Equipo[]>([])
  const [mensaje, setMensaje] = useState<{ tipo: 'ok' | 'error' | 'info'; texto: string } | null>(null)

  const [state, setState] = useState<ClasificadosState>({
    primeros: {},
    segundos: {},
    tercerosMarcados: new Set(),
    terceros: {},
    cruces: Array(16).fill(null).map(() => ({ local: null, visitante: null })),
  })

  useEffect(() => {
    const cargar = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        router.push('/login')
        return
      }

      const { data: userData } = await supabase
        .from('usuarios')
        .select('es_admin')
        .eq('id', session.user.id)
        .single()

      if (!userData?.es_admin) {
        router.push('/dashboard')
        return
      }
      setEsAdmin(true)

      // Cargar config
      const { data: configData } = await supabase
        .from('fase2_config')
        .select('habilitada, bracket_publicado')
        .eq('id', 1)
        .single()

      if (configData) {
        setConfig(configData)
        // Si ya está publicado y hay pronósticos cargados -> bloqueamos
        if (configData.bracket_publicado) {
          const { count } = await supabase
            .from('fase2_predicciones_partidos')
            .select('id', { count: 'exact', head: true })
          if ((count ?? 0) > 0) {
            setBloqueado(true)
          }
        }
      }

      // Cargar grupos
      const { data: gruposData } = await supabase
        .from('grupos')
        .select('id, letra')
        .order('letra')

      if (gruposData) setGrupos(gruposData)

      // Cargar equipos
      const { data: equiposData } = await supabase
        .from('equipos')
        .select('id, nombre, codigo, bandera_emoji, grupo_id')
        .order('nombre')

      if (equiposData) {
        setTodosEquipos(equiposData)
        // Agrupar por letra de grupo
        const porGrupo: { [letra: string]: Equipo[] } = {}
        equiposData.forEach((e: Equipo) => {
          const g = (gruposData || []).find((gr: Grupo) => gr.id === e.grupo_id)
          if (g) {
            if (!porGrupo[g.letra]) porGrupo[g.letra] = []
            porGrupo[g.letra].push(e)
          }
        })
        setEquiposPorGrupo(porGrupo)
      }

      // Cargar el bracket si ya existe (para poder seguir editándolo o ver el estado actual)
      const { data: partidosExistentes } = await supabase
        .from('fase2_partidos')
        .select('id, ronda, numero_llave, equipo_local_id, equipo_visitante_id')
        .eq('ronda', '16avos')
        .order('numero_llave')

      if (partidosExistentes && partidosExistentes.length > 0) {
        // Reconstruir cruces a partir de lo que ya está en DB
        const crucesReconstruidos = Array(16).fill(null).map(() => ({ local: null as number | null, visitante: null as number | null }))
        partidosExistentes.forEach((p: any) => {
          if (p.numero_llave >= 1 && p.numero_llave <= 16) {
            crucesReconstruidos[p.numero_llave - 1] = {
              local: p.equipo_local_id,
              visitante: p.equipo_visitante_id,
            }
          }
        })
        setState((prev) => ({ ...prev, cruces: crucesReconstruidos }))
      }

      setCargando(false)
    }
    cargar()
  }, [router])

  // Lista de los 32 equipos clasificados (basado en el state)
  const equiposClasificados = useMemo((): Equipo[] => {
    const ids: number[] = []
    Object.values(state.primeros).forEach((id) => { if (id) ids.push(id) })
    Object.values(state.segundos).forEach((id) => { if (id) ids.push(id) })
    state.tercerosMarcados.forEach((letra) => {
      const id = state.terceros[letra]
      if (id) ids.push(id)
    })
    return ids.map((id) => todosEquipos.find((e) => e.id === id)).filter(Boolean) as Equipo[]
  }, [state, todosEquipos])

  const idsEnCruces = useMemo((): Set<number> => {
    const s = new Set<number>()
    state.cruces.forEach((c) => {
      if (c.local) s.add(c.local)
      if (c.visitante) s.add(c.visitante)
    })
    return s
  }, [state.cruces])

  const totalClasificados = equiposClasificados.length
  const totalCruces = state.cruces.reduce((acc, c) => acc + (c.local ? 1 : 0) + (c.visitante ? 1 : 0), 0)

  // ============= HANDLERS =============

  const setPrimero = (letra: string, equipoId: number | null) => {
    setState((prev) => {
      const nuevoSegundos = { ...prev.segundos }
      // Si el equipo ya estaba seleccionado como 2° del mismo grupo, lo limpiamos
      if (equipoId && nuevoSegundos[letra] === equipoId) nuevoSegundos[letra] = null
      // Si estaba como 3°, lo limpiamos
      const nuevoTerceros = { ...prev.terceros }
      if (equipoId && nuevoTerceros[letra] === equipoId) nuevoTerceros[letra] = null
      return { ...prev, primeros: { ...prev.primeros, [letra]: equipoId }, segundos: nuevoSegundos, terceros: nuevoTerceros }
    })
  }
  const setSegundo = (letra: string, equipoId: number | null) => {
    setState((prev) => {
      const nuevoTerceros = { ...prev.terceros }
      if (equipoId && nuevoTerceros[letra] === equipoId) nuevoTerceros[letra] = null
      return { ...prev, segundos: { ...prev.segundos, [letra]: equipoId }, terceros: nuevoTerceros }
    })
  }
  const setTercero = (letra: string, equipoId: number | null) => {
    setState((prev) => ({ ...prev, terceros: { ...prev.terceros, [letra]: equipoId } }))
  }
  const toggleTerceroMarcado = (letra: string) => {
    setState((prev) => {
      const nuevoSet = new Set(prev.tercerosMarcados)
      if (nuevoSet.has(letra)) {
        nuevoSet.delete(letra)
      } else {
        if (nuevoSet.size >= 8) return prev  // máx 8
        nuevoSet.add(letra)
      }
      return { ...prev, tercerosMarcados: nuevoSet }
    })
  }
  const setCruceLocal = (idx: number, equipoId: number | null) => {
    setState((prev) => {
      const nuevos = [...prev.cruces]
      nuevos[idx] = { ...nuevos[idx], local: equipoId }
      return { ...prev, cruces: nuevos }
    })
  }
  const setCruceVisitante = (idx: number, equipoId: number | null) => {
    setState((prev) => {
      const nuevos = [...prev.cruces]
      nuevos[idx] = { ...nuevos[idx], visitante: equipoId }
      return { ...prev, cruces: nuevos }
    })
  }

  // ============= VALIDACIÓN Y PUBLICACIÓN =============

  const validar = (): string | null => {
    if (totalClasificados !== 32) {
      return `Te faltan equipos clasificados (${totalClasificados}/32).`
    }
    if (state.tercerosMarcados.size !== 8) {
      return `Tenés que marcar exactamente 8 terceros (marcaste ${state.tercerosMarcados.size}).`
    }
    if (totalCruces !== 32) {
      return `Te faltan completar los cruces (${totalCruces}/32 casilleros).`
    }
    // No repetidos en cruces
    const ids: number[] = []
    state.cruces.forEach((c) => {
      if (c.local) ids.push(c.local)
      if (c.visitante) ids.push(c.visitante)
    })
    const ids32 = new Set(equiposClasificados.map((e) => e.id))
    for (const id of ids) {
      if (!ids32.has(id)) return 'Hay un equipo en los cruces que no está entre los 32 clasificados.'
    }
    if (new Set(ids).size !== 32) return 'Hay equipos repetidos en los cruces.'
    return null
  }

  const publicar = async () => {
    setMensaje(null)
    const err = validar()
    if (err) {
      setMensaje({ tipo: 'error', texto: err })
      return
    }

    if (!confirm(
      bloqueado
        ? 'Esto va a SOBRESCRIBIR el bracket actual (ya hay pronósticos cargados). ¿Continuar?'
        : '¿Confirmás publicar el bracket? Los participantes van a poder ver y pronosticar.'
    )) return

    setPublicando(true)

    // 1) Borrar partidos previos de Fase 2 si existen (limpio)
    const { error: errDel } = await supabase
      .from('fase2_partidos')
      .delete()
      .gte('id', 0)  // borra todos

    if (errDel) {
      setMensaje({ tipo: 'error', texto: 'Error al limpiar partidos previos: ' + errDel.message })
      setPublicando(false)
      return
    }

    // 2) Insertar los 16 partidos de 16avos con equipos
    const partidosR16 = state.cruces.map((c, i) => ({
      ronda: '16avos' as const,
      numero_llave: i + 1,
      equipo_local_id: c.local,
      equipo_visitante_id: c.visitante,
      estado: 'programado' as const,
    }))

    const { error: errR16 } = await supabase.from('fase2_partidos').insert(partidosR16)
    if (errR16) {
      setMensaje({ tipo: 'error', texto: 'Error al insertar 16avos: ' + errR16.message })
      setPublicando(false)
      return
    }

    // 3) Insertar los placeholders de las rondas siguientes
    // 8 partidos de 8vos: cada uno viene de 2 llaves de 16avos
    const partidosR8 = Array.from({ length: 8 }, (_, i) => ({
      ronda: '8vos' as const,
      numero_llave: i + 1,
      viene_de_llave_a: i * 2 + 1,        // 1, 3, 5, ...
      viene_de_llave_b: i * 2 + 2,        // 2, 4, 6, ...
      estado: 'programado' as const,
    }))
    // 4 partidos de 4tos
    const partidosR4 = Array.from({ length: 4 }, (_, i) => ({
      ronda: '4tos' as const,
      numero_llave: i + 1,
      viene_de_llave_a: i * 2 + 1,
      viene_de_llave_b: i * 2 + 2,
      estado: 'programado' as const,
    }))
    // 2 semis
    const partidosSemi = Array.from({ length: 2 }, (_, i) => ({
      ronda: 'semis' as const,
      numero_llave: i + 1,
      viene_de_llave_a: i * 2 + 1,
      viene_de_llave_b: i * 2 + 2,
      estado: 'programado' as const,
    }))
    // 3er puesto y final
    const partidosFinales = [
      {
        ronda: 'tercer_puesto' as const,
        numero_llave: 1,
        viene_de_llave_a: 1,
        viene_de_llave_b: 2,
        estado: 'programado' as const,
      },
      {
        ronda: 'final' as const,
        numero_llave: 1,
        viene_de_llave_a: 1,
        viene_de_llave_b: 2,
        estado: 'programado' as const,
      },
    ]

    const { error: errResto } = await supabase
      .from('fase2_partidos')
      .insert([...partidosR8, ...partidosR4, ...partidosSemi, ...partidosFinales])

    if (errResto) {
      setMensaje({ tipo: 'error', texto: 'Error al insertar resto de partidos: ' + errResto.message })
      setPublicando(false)
      return
    }

    // 4) Marcar como publicado en fase2_config
    const { error: errConfig } = await supabase
      .from('fase2_config')
      .update({ bracket_publicado: true, actualizado_en: new Date().toISOString() })
      .eq('id', 1)

    if (errConfig) {
      setMensaje({ tipo: 'error', texto: 'Error al actualizar config: ' + errConfig.message })
      setPublicando(false)
      return
    }

    setMensaje({ tipo: 'ok', texto: '🏆 ¡Bracket publicado! Los participantes ya pueden ver y pronosticar.' })
    setPublicando(false)
    setConfig((prev) => prev ? { ...prev, bracket_publicado: true } : prev)
  }

  // ============= RENDER =============

  if (cargando) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-zinc-900 text-white">
        <p className="text-yellow-500">Cargando bracket...</p>
      </main>
    )
  }
  if (!esAdmin) return null

  // Equipos ya usados en las secciones 1 y 2 (para el filtro de cruces)
  const idsEnCruces_array = Array.from(idsEnCruces)

  return (
    <main className="min-h-screen bg-zinc-900 text-white">
      <header className="bg-zinc-800 border-b border-yellow-500/20 sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-4 py-4 flex justify-between items-center">
          <div>
            <p className="text-xs tracking-[0.2em] text-yellow-500">★ ADMIN · FASE 2 ★</p>
            <h1 className="text-xl font-medium tracking-wider">Armar Bracket Eliminatoria</h1>
          </div>
          <Link href="/admin/fase2-config" className="text-sm text-zinc-400 hover:text-yellow-500 transition">
            ← Config Fase 2
          </Link>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 py-6 space-y-6">

        {/* Aviso de bloqueo */}
        {bloqueado && (
          <div className="bg-orange-500/10 border border-orange-500/40 rounded-lg p-4 text-sm text-orange-300">
            ⚠️ <b>Atención:</b> ya hay pronósticos cargados de participantes. Si modificás el bracket ahora, sus pronósticos pueden quedar inconsistentes. Recomendado: NO modificar.
          </div>
        )}

        {/* Aviso de estado publicado */}
        {config?.bracket_publicado && !bloqueado && (
          <div className="bg-green-500/10 border border-green-500/40 rounded-lg p-4 text-sm text-green-300">
            ✅ Bracket publicado. Aún no hay pronósticos cargados, podés volver a editar libremente.
          </div>
        )}

        {/* Mensaje */}
        {mensaje && (
          <div
            className={`rounded-lg p-4 text-sm ${
              mensaje.tipo === 'ok'
                ? 'bg-green-500/10 border border-green-500/30 text-green-300'
                : mensaje.tipo === 'error'
                ? 'bg-red-500/10 border border-red-500/30 text-red-300'
                : 'bg-blue-500/10 border border-blue-500/30 text-blue-300'
            }`}
          >
            {mensaje.texto}
          </div>
        )}

        {/* ===== SECCIÓN 1: Primeros y segundos ===== */}
        <section className="bg-zinc-800 rounded-lg border border-yellow-500/20 p-6">
          <div className="flex justify-between items-center mb-5">
            <h2 className="text-lg font-medium text-yellow-500">
              🟢 Sección 1 · 1° y 2° de cada grupo
            </h2>
            <span className="text-sm text-zinc-400">
              {Object.values(state.primeros).filter(Boolean).length}/12 primeros ·{' '}
              {Object.values(state.segundos).filter(Boolean).length}/12 segundos
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            {grupos.map((g) => {
              const equiposG = equiposPorGrupo[g.letra] || []
              const primeroId = state.primeros[g.letra]
              const segundoId = state.segundos[g.letra]
              return (
                <div key={g.id} className="bg-zinc-900/60 rounded-lg p-4 border border-zinc-700">
                  <p className="text-sm font-bold text-yellow-500 mb-3">GRUPO {g.letra}</p>
                  <div className="space-y-2">
                    <div>
                      <label className="text-xs text-zinc-400 block mb-1">🥇 1° puesto</label>
                      <select
                        value={primeroId ?? ''}
                        onChange={(e) => setPrimero(g.letra, e.target.value ? Number(e.target.value) : null)}
                        className="w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-1.5 text-sm text-white focus:border-yellow-500 focus:outline-none"
                      >
                        <option value="">— Elegí —</option>
                        {equiposG.map((eq) => (
                          <option key={eq.id} value={eq.id}>{eq.nombre}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs text-zinc-400 block mb-1">🥈 2° puesto</label>
                      <select
                        value={segundoId ?? ''}
                        onChange={(e) => setSegundo(g.letra, e.target.value ? Number(e.target.value) : null)}
                        className="w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-1.5 text-sm text-white focus:border-yellow-500 focus:outline-none"
                      >
                        <option value="">— Elegí —</option>
                        {equiposG.filter((eq) => eq.id !== primeroId).map((eq) => (
                          <option key={eq.id} value={eq.id}>{eq.nombre}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </section>

        {/* ===== SECCIÓN 2: Mejores terceros ===== */}
        <section className="bg-zinc-800 rounded-lg border border-yellow-500/20 p-6">
          <div className="flex justify-between items-center mb-5">
            <h2 className="text-lg font-medium text-yellow-500">
              🟡 Sección 2 · Los 8 mejores terceros
            </h2>
            <span className={`text-sm font-medium ${state.tercerosMarcados.size === 8 ? 'text-green-400' : 'text-zinc-400'}`}>
              {state.tercerosMarcados.size}/8 marcados
            </span>
          </div>
          <p className="text-xs text-zinc-500 mb-4 italic">
            Marcá los 8 grupos cuyo tercero clasifica a 16avos. En cada grupo elegí el equipo que salió tercero.
          </p>

          <div className="space-y-2">
            {grupos.map((g) => {
              const equiposG = equiposPorGrupo[g.letra] || []
              const primeroId = state.primeros[g.letra]
              const segundoId = state.segundos[g.letra]
              const terceroId = state.terceros[g.letra]
              const marcado = state.tercerosMarcados.has(g.letra)
              return (
                <div
                  key={g.id}
                  className={`flex items-center gap-3 p-3 rounded-lg border transition ${
                    marcado
                      ? 'bg-yellow-500/10 border-yellow-500/40'
                      : 'bg-zinc-900/40 border-zinc-700'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={marcado}
                    onChange={() => toggleTerceroMarcado(g.letra)}
                    disabled={!marcado && state.tercerosMarcados.size >= 8}
                    className="w-5 h-5 accent-yellow-500 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                  />
                  <span className="text-sm font-bold text-yellow-500 w-20">GRUPO {g.letra}</span>
                  <select
                    value={terceroId ?? ''}
                    onChange={(e) => setTercero(g.letra, e.target.value ? Number(e.target.value) : null)}
                    disabled={!marcado}
                    className="flex-1 bg-zinc-800 border border-zinc-700 rounded px-2 py-1.5 text-sm text-white focus:border-yellow-500 focus:outline-none disabled:opacity-40"
                  >
                    <option value="">— Elegí el 3° —</option>
                    {equiposG.filter((eq) => eq.id !== primeroId && eq.id !== segundoId).map((eq) => (
                      <option key={eq.id} value={eq.id}>{eq.nombre}</option>
                    ))}
                  </select>
                </div>
              )
            })}
          </div>
        </section>

        {/* ===== SECCIÓN 3: Cruces ===== */}
        <section
          className={`rounded-lg border p-6 transition ${
            totalClasificados === 32 && state.tercerosMarcados.size === 8
              ? 'bg-zinc-800 border-yellow-500/20'
              : 'bg-zinc-800/50 border-zinc-800'
          }`}
        >
          <div className="flex justify-between items-center mb-5">
            <h2 className={`text-lg font-medium ${
              totalClasificados === 32 && state.tercerosMarcados.size === 8 ? 'text-yellow-500' : 'text-zinc-500'
            }`}>
              🔵 Sección 3 · Cruces de 16avos
            </h2>
            <span className="text-sm text-zinc-400">
              {state.cruces.filter((c) => c.local && c.visitante).length}/16 llaves completas
            </span>
          </div>

          {(totalClasificados !== 32 || state.tercerosMarcados.size !== 8) ? (
            <p className="text-sm text-zinc-500 italic text-center py-8">
              ⚠️ Completá primero las Secciones 1 y 2 (32 equipos clasificados) para habilitar los cruces.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {state.cruces.map((cruce, idx) => {
                const localElegido = cruce.local
                const visitElegido = cruce.visitante
                // Para el desplegable local: filtrar los equipos ya usados en OTROS cruces (no este)
                const usadosEnOtros = new Set<number>()
                state.cruces.forEach((c, i) => {
                  if (i !== idx) {
                    if (c.local) usadosEnOtros.add(c.local)
                    if (c.visitante) usadosEnOtros.add(c.visitante)
                  }
                })
                const opcionesLocal = equiposClasificados.filter(
                  (e) => !usadosEnOtros.has(e.id) && e.id !== visitElegido
                )
                const opcionesVisit = equiposClasificados.filter(
                  (e) => !usadosEnOtros.has(e.id) && e.id !== localElegido
                )

                return (
                  <div key={idx} className="bg-zinc-900/60 rounded-lg p-3 border border-zinc-700">
                    <p className="text-xs font-bold text-yellow-500 mb-2">LLAVE {idx + 1}</p>
                    <div className="flex items-center gap-2">
                      <select
                        value={localElegido ?? ''}
                        onChange={(e) => setCruceLocal(idx, e.target.value ? Number(e.target.value) : null)}
                        className="flex-1 bg-zinc-800 border border-zinc-700 rounded px-2 py-1.5 text-xs text-white focus:border-yellow-500 focus:outline-none"
                      >
                        <option value="">— Local —</option>
                        {opcionesLocal.map((eq) => (
                          <option key={eq.id} value={eq.id}>{eq.nombre}</option>
                        ))}
                      </select>
                      <span className="text-zinc-500 text-xs">vs</span>
                      <select
                        value={visitElegido ?? ''}
                        onChange={(e) => setCruceVisitante(idx, e.target.value ? Number(e.target.value) : null)}
                        className="flex-1 bg-zinc-800 border border-zinc-700 rounded px-2 py-1.5 text-xs text-white focus:border-yellow-500 focus:outline-none"
                      >
                        <option value="">— Visitante —</option>
                        {opcionesVisit.map((eq) => (
                          <option key={eq.id} value={eq.id}>{eq.nombre}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>

        {/* ===== BOTÓN PUBLICAR ===== */}
        <div className="sticky bottom-0 bg-zinc-900 border-t border-yellow-500/20 -mx-4 px-4 py-4 mt-8 flex justify-between items-center">
          <div className="text-sm text-zinc-400">
            Total equipos clasificados: <span className={totalClasificados === 32 ? 'text-green-400 font-bold' : 'text-yellow-500 font-bold'}>{totalClasificados}/32</span>
            <span className="mx-3">·</span>
            Cruces: <span className={totalCruces === 32 ? 'text-green-400 font-bold' : 'text-yellow-500 font-bold'}>{totalCruces}/32</span>
          </div>
          <button
            onClick={publicar}
            disabled={publicando || validar() !== null}
            className="bg-yellow-500 text-zinc-900 font-bold px-6 py-3 rounded hover:bg-yellow-400 transition disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {publicando ? 'Publicando...' : (config?.bracket_publicado ? '♻️ Re-publicar bracket' : '🏆 Publicar bracket')}
          </button>
        </div>

        <div className="text-center text-xs text-zinc-500 pb-6">
          Al publicar se crean los 32 partidos en la base (16 de 16avos + 8 de 8vos + 4 de 4tos + 2 semis + 3° + final).
          Los partidos de 8vos en adelante quedan sin equipos hasta que cargues los resultados de las rondas previas.
        </div>

      </div>
    </main>
  )
}
