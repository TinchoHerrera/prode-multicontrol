'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '../../lib/supabase'
import Bandera from '../../components/Bandera'

interface Equipo {
  id: number
  nombre: string
  codigo: string
  bandera_emoji: string | null
}

interface Partido {
  id: number
  numero: number
  fecha_hora: string
  grupo_letra: string | null
  equipo_local: Equipo | null
  equipo_visitante: Equipo | null
  goles_local: number | null
  goles_visitante: number | null
  estado: 'programado' | 'en_juego' | 'finalizado'
  fuente_resultado: string | null
}

interface GrupoDePartidos {
  clave: string
  label: string
  partidos: Partido[]
}

type FiltroEstado = 'todos' | 'programado' | 'en_juego' | 'finalizado'
type Agrupamiento = 'fecha' | 'grupo'
type EstadoPartido = 'programado' | 'en_juego' | 'finalizado'

interface Edit {
  goles_local: string
  goles_visitante: string
  estado: EstadoPartido
  // Valores originales para detectar cambios
  goles_local_orig: string
  goles_visitante_orig: string
  estado_orig: EstadoPartido
}

export default function AdminResultadosPage() {
  const router = useRouter()
  const [todosLosPartidos, setTodosLosPartidos] = useState<Partido[]>([])
  const [cargando, setCargando] = useState(true)
  const [esAdmin, setEsAdmin] = useState(false)
  const [filtro, setFiltro] = useState<FiltroEstado>('todos')
  const [agrupamiento, setAgrupamiento] = useState<Agrupamiento>('fecha')

  // Guardado en lote
  const [guardandoLote, setGuardandoLote] = useState(false)
  const [msgLote, setMsgLote] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)

  // Estado de la sincronización con API
  const [sincronizando, setSincronizando] = useState(false)
  const [msgSync, setMsgSync] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)
  const [modoResultados, setModoResultados] = useState<'manual' | 'api'>('manual')

  // Estado de la generación de crónica
  const [generandoCronica, setGenerandoCronica] = useState(false)
  const [msgCronica, setMsgCronica] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)

  // Estado del reset de resultados cargados
  const [modalReset, setModalReset] = useState(false)
  const [reseteando, setReseteando] = useState(false)
  const [msgReset, setMsgReset] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)

  // Estado local de los inputs por partido
  const [edits, setEdits] = useState<{ [id: number]: Edit }>({})

  useEffect(() => {
    const cargar = async () => {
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

      setEsAdmin(true)
      await cargarPartidos()
      setCargando(false)
    }

    cargar()
  }, [router])

  const sincronizarConApi = async () => {
    setSincronizando(true)
    setMsgSync(null)

    try {
      const resp = await fetch('/api/sync-resultados')
      const data = await resp.json()

      if (!data.ok) {
        setMsgSync({
          tipo: 'error',
          texto: data.mensaje || 'No se pudo sincronizar',
        })
      } else {
        setMsgSync({
          tipo: 'ok',
          texto: `✓ ${data.actualizados} actualizados · ${data.sin_cambios} sin cambios · ${data.no_finalizados} sin terminar`,
        })
        await cargarPartidos()
      }
    } catch (err: any) {
      setMsgSync({ tipo: 'error', texto: `Error: ${err.message}` })
    }

    setSincronizando(false)
  }

  const generarCronica = async () => {
    setGenerandoCronica(true)
    setMsgCronica(null)

    try {
      const resp = await fetch('/api/generar-cronica', { method: 'POST' })
      const data = await resp.json()

      if (!data.ok) {
        setMsgCronica({
          tipo: 'error',
          texto: data.mensaje || data.error || 'No se pudo generar la crónica',
        })
      } else {
        setMsgCronica({
          tipo: 'ok',
          texto: data.cronica_generada
            ? `✓ Crónica enviada al grupo (${data.participantes} participantes)`
            : `✓ Tabla enviada (la crónica de IA falló, pero la tabla salió)`,
        })
      }
    } catch (err: any) {
      setMsgCronica({ tipo: 'error', texto: `Error: ${err.message}` })
    }

    setGenerandoCronica(false)
  }

  // Borra TODOS los resultados cargados: vuelve los partidos a 'programado'
  // y limpia todos los puntajes (de partidos y grupos) de raíz, vía función SQL.
  const resetearResultados = async () => {
    setReseteando(true)
    setMsgReset(null)

    const { error } = await supabase.rpc('resetear_todos_los_resultados')

    setReseteando(false)
    setModalReset(false)

    if (error) {
      setMsgReset({ tipo: 'error', texto: `Error: ${error.message}` })
    } else {
      setMsgReset({ tipo: 'ok', texto: '✓ Resultados borrados. Todos los partidos volvieron a "programado" y el ranking quedó en cero.' })
      await cargarPartidos()
      setTimeout(() => setMsgReset(null), 5000)
    }
  }

  const cargarPartidos = async () => {
    const { data } = await supabase
      .from('partidos')
      .select(`
        id,
        numero,
        fecha_hora,
        goles_local,
        goles_visitante,
        estado,
        fuente_resultado,
        grupo:grupo_id (letra),
        equipo_local:equipo_local_id (id, nombre, codigo, bandera_emoji),
        equipo_visitante:equipo_visitante_id (id, nombre, codigo, bandera_emoji)
      `)
      .order('numero')

    if (!data) return

    const partidos: Partido[] = data.map((p: any) => ({
      id: p.id,
      numero: p.numero,
      fecha_hora: p.fecha_hora,
      grupo_letra: p.grupo?.letra || null,
      equipo_local: p.equipo_local,
      equipo_visitante: p.equipo_visitante,
      goles_local: p.goles_local,
      goles_visitante: p.goles_visitante,
      estado: p.estado,
      fuente_resultado: p.fuente_resultado,
    }))

    // Inicializar edits con los valores actuales (locales + originales iguales = sin cambios)
    setEdits((prevEdits) => {
      const nuevosEdits: typeof edits = {}
      partidos.forEach((p) => {
        const gl = p.goles_local !== null ? String(p.goles_local) : ''
        const gv = p.goles_visitante !== null ? String(p.goles_visitante) : ''
        // Si había un edit previo SIN guardar para este partido, lo mantenemos.
        // Si no, usamos los valores actuales de la base.
        const previo = prevEdits[p.id]
        const haCambiosPrevios =
          previo &&
          (previo.goles_local !== previo.goles_local_orig ||
            previo.goles_visitante !== previo.goles_visitante_orig ||
            previo.estado !== previo.estado_orig)

        if (haCambiosPrevios) {
          // Respetar lo que tiene cargado sin guardar; solo actualizamos los "originales"
          nuevosEdits[p.id] = {
            goles_local: previo.goles_local,
            goles_visitante: previo.goles_visitante,
            estado: previo.estado,
            goles_local_orig: gl,
            goles_visitante_orig: gv,
            estado_orig: p.estado,
          }
        } else {
          // Sin cambios previos: sincronizar con la base
          nuevosEdits[p.id] = {
            goles_local: gl,
            goles_visitante: gv,
            estado: p.estado,
            goles_local_orig: gl,
            goles_visitante_orig: gv,
            estado_orig: p.estado,
          }
        }
      })
      return nuevosEdits
    })

    setTodosLosPartidos(partidos)

    // Leer el modo de resultados actual
    const { data: configData } = await supabase
      .from('configuracion')
      .select('valor')
      .eq('clave', 'modo_resultados')
      .single()
    if (configData) {
      setModoResultados(configData.valor === 'api' ? 'api' : 'manual')
    }
  }

  const formatearHora = (fechaISO: string) => {
    const fecha = new Date(fechaISO)
    const hh = String(fecha.getHours()).padStart(2, '0')
    const min = String(fecha.getMinutes()).padStart(2, '0')
    return `${hh}:${min}`
  }

  const actualizarEdit = (
    partidoId: number,
    campo: 'goles_local' | 'goles_visitante' | 'estado',
    valor: string
  ) => {
    setEdits((prev) => ({
      ...prev,
      [partidoId]: {
        ...prev[partidoId],
        [campo]: valor,
      },
    }))
    // Limpiar mensaje de lote al editar
    setMsgLote(null)
  }

  // Detectar si un partido tiene cambios sin guardar
  const tieneCambios = (partidoId: number): boolean => {
    const e = edits[partidoId]
    if (!e) return false
    return (
      e.goles_local !== e.goles_local_orig ||
      e.goles_visitante !== e.goles_visitante_orig ||
      e.estado !== e.estado_orig
    )
  }

  // Contar cuántos partidos tienen cambios sin guardar
  const cantCambios = todosLosPartidos.filter((p) => tieneCambios(p.id)).length

  // Guardar TODOS los cambios pendientes de una vez
  const guardarTodos = async () => {
    setGuardandoLote(true)
    setMsgLote(null)

    const partidosACambiar = todosLosPartidos.filter((p) => tieneCambios(p.id))

    if (partidosACambiar.length === 0) {
      setMsgLote({ tipo: 'error', texto: 'No hay cambios para guardar' })
      setGuardandoLote(false)
      setTimeout(() => setMsgLote(null), 3000)
      return
    }

    // Validar cada uno
    const errores: string[] = []
    for (const p of partidosACambiar) {
      const e = edits[p.id]
      const gl = e.goles_local.trim()
      const gv = e.goles_visitante.trim()
      if ((e.estado === 'en_juego' || e.estado === 'finalizado') && (gl === '' || gv === '')) {
        errores.push(`#${p.numero}: faltan goles`)
        continue
      }
      const glN = gl === '' ? null : parseInt(gl, 10)
      const gvN = gv === '' ? null : parseInt(gv, 10)
      if (
        (gl !== '' && (isNaN(glN!) || glN! < 0)) ||
        (gv !== '' && (isNaN(gvN!) || gvN! < 0))
      ) {
        errores.push(`#${p.numero}: goles inválidos`)
      }
    }

    if (errores.length > 0) {
      setMsgLote({ tipo: 'error', texto: `Errores: ${errores.slice(0, 3).join(' · ')}${errores.length > 3 ? '...' : ''}` })
      setGuardandoLote(false)
      return
    }

    // Guardar uno por uno (Supabase no tiene un upsert masivo simple para updates por id)
    let guardados = 0
    let fallos = 0
    for (const p of partidosACambiar) {
      const e = edits[p.id]
      const gl = e.goles_local.trim()
      const gv = e.goles_visitante.trim()
      const glN = gl === '' ? null : parseInt(gl, 10)
      const gvN = gv === '' ? null : parseInt(gv, 10)

      const { error } = await supabase
        .from('partidos')
        .update({
          goles_local: glN,
          goles_visitante: gvN,
          estado: e.estado,
          fuente_resultado: 'manual',
          actualizado_en: new Date().toISOString(),
        })
        .eq('id', p.id)

      if (error) {
        fallos++
      } else {
        guardados++
      }
    }

    setGuardandoLote(false)
    if (fallos === 0) {
      setMsgLote({ tipo: 'ok', texto: `✓ ${guardados} ${guardados === 1 ? 'cambio guardado' : 'cambios guardados'}` })
    } else {
      setMsgLote({ tipo: 'error', texto: `Guardados ${guardados}, fallaron ${fallos}` })
    }
    await cargarPartidos()
    setTimeout(() => setMsgLote(null), 4000)
  }

  // 1. Aplicar filtro de estado a todos los partidos
  const partidosFiltrados =
    filtro === 'todos'
      ? todosLosPartidos
      : todosLosPartidos.filter((p) => p.estado === filtro)

  // 2. Agrupar según el modo elegido (fecha o grupo)
  const construirGrupos = (): GrupoDePartidos[] => {
    if (agrupamiento === 'fecha') {
      const agrupados: { [key: string]: Partido[] } = {}
      partidosFiltrados.forEach((p) => {
        const fecha = new Date(p.fecha_hora)
        const claveDia = `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`
        if (!agrupados[claveDia]) agrupados[claveDia] = []
        agrupados[claveDia].push(p)
      })

      return Object.keys(agrupados)
        .sort()
        .map((claveDia) => {
          const [, mes, dia] = claveDia.split('-')
          const fechaObj = new Date(agrupados[claveDia][0].fecha_hora)
          const diasSemana = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
          const nombreDia = diasSemana[fechaObj.getDay()]
          return {
            clave: claveDia,
            label: `${nombreDia} ${dia}/${mes}`,
            partidos: agrupados[claveDia].sort((a, b) => a.numero - b.numero),
          }
        })
    } else {
      const agrupados: { [letra: string]: Partido[] } = {}
      const sinGrupo: Partido[] = []
      partidosFiltrados.forEach((p) => {
        if (p.grupo_letra) {
          if (!agrupados[p.grupo_letra]) agrupados[p.grupo_letra] = []
          agrupados[p.grupo_letra].push(p)
        } else {
          sinGrupo.push(p)
        }
      })

      const grupos: GrupoDePartidos[] = Object.keys(agrupados)
        .sort()
        .map((letra) => ({
          clave: `grupo-${letra}`,
          label: `Grupo ${letra}`,
          partidos: agrupados[letra].sort((a, b) => a.numero - b.numero),
        }))

      if (sinGrupo.length > 0) {
        grupos.push({
          clave: 'sin-grupo',
          label: 'Fase eliminatoria',
          partidos: sinGrupo.sort((a, b) => a.numero - b.numero),
        })
      }

      return grupos
    }
  }

  const gruposParaMostrar = construirGrupos()
  const totalFiltrado = partidosFiltrados.length

  if (cargando) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-zinc-900 text-white">
        <p className="text-yellow-500">Cargando...</p>
      </main>
    )
  }

  if (!esAdmin) {
    return null
  }

  return (
    <main className="min-h-screen bg-zinc-900 text-white pb-24">
      {/* Header */}
      <header className="bg-zinc-800 border-b border-yellow-500/20">
        <div className="max-w-6xl mx-auto px-4 py-4 flex justify-between items-center">
          <div>
            <p className="text-xs tracking-[0.2em] text-yellow-500">★ ADMIN ★</p>
            <h1 className="text-xl font-medium tracking-wider">Cargar Resultados</h1>
          </div>
          <Link
            href="/dashboard"
            className="text-sm text-zinc-400 hover:text-yellow-500 transition"
          >
            ← Dashboard
          </Link>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-4 py-8">
        {/* Filtros de estado */}
        <div className="mb-4 flex flex-wrap gap-2 items-center">
          <span className="text-sm text-zinc-400 mr-2">Mostrar:</span>
          {(['todos', 'programado', 'en_juego', 'finalizado'] as FiltroEstado[]).map((f) => (
            <button
              key={f}
              onClick={() => setFiltro(f)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition ${
                filtro === f
                  ? 'bg-yellow-500 text-zinc-900'
                  : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700'
              }`}
            >
              {f === 'todos' ? 'Todos' : f === 'programado' ? 'Programados' : f === 'en_juego' ? 'En juego' : 'Finalizados'}
            </button>
          ))}
          <span className="ml-auto text-xs text-zinc-500">
            {totalFiltrado} {totalFiltrado === 1 ? 'partido' : 'partidos'}
          </span>
        </div>

        {/* Toggle de agrupamiento */}
        <div className="mb-6 flex flex-wrap gap-2 items-center">
          <span className="text-sm text-zinc-400 mr-2">Ordenar:</span>
          <button
            onClick={() => setAgrupamiento('fecha')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition ${
              agrupamiento === 'fecha'
                ? 'bg-yellow-500 text-zinc-900'
                : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700'
            }`}
          >
            📅 Por fecha
          </button>
          <button
            onClick={() => setAgrupamiento('grupo')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition ${
              agrupamiento === 'grupo'
                ? 'bg-yellow-500 text-zinc-900'
                : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700'
            }`}
          >
            🏆 Por grupo
          </button>
        </div>

        {/* Barra de acciones (sincronización, crónica, borrar) */}
        <div className="mb-6 bg-zinc-800 rounded-lg border border-yellow-500/20 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-sm text-zinc-300">Sincronización con Football-Data.org</span>
            <span
              className={`text-xs px-2 py-1 rounded-full font-medium ${
                modoResultados === 'api'
                  ? 'bg-green-500/20 text-green-400 border border-green-500/30'
                  : 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
              }`}
            >
              Modo {modoResultados.toUpperCase()}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {msgSync && (
              <span className={`text-xs ${msgSync.tipo === 'ok' ? 'text-green-400' : 'text-red-400'}`}>
                {msgSync.texto}
              </span>
            )}
            {msgCronica && (
              <span className={`text-xs ${msgCronica.tipo === 'ok' ? 'text-green-400' : 'text-red-400'}`}>
                {msgCronica.texto}
              </span>
            )}
            {msgReset && (
              <span className={`text-xs ${msgReset.tipo === 'ok' ? 'text-green-400' : 'text-red-400'}`}>
                {msgReset.texto}
              </span>
            )}
            <button
              onClick={sincronizarConApi}
              disabled={sincronizando || modoResultados !== 'api'}
              className="px-4 py-2 bg-green-600 text-white rounded font-medium text-sm hover:bg-green-500 transition disabled:opacity-30 disabled:cursor-not-allowed"
              title={modoResultados !== 'api' ? 'Cambiá a modo API en /admin/config para sincronizar' : ''}
            >
              {sincronizando ? '🔄 Sincronizando...' : '🔄 Sincronizar ahora'}
            </button>
            <button
              onClick={generarCronica}
              disabled={generandoCronica}
              className="px-4 py-2 bg-purple-600 text-white rounded font-medium text-sm hover:bg-purple-500 transition disabled:opacity-30 disabled:cursor-not-allowed"
            >
              {generandoCronica ? '📰 Generando...' : '📰 Generar crónica'}
            </button>
            <button
              onClick={() => setModalReset(true)}
              disabled={reseteando}
              className="px-4 py-2 bg-red-500/20 text-red-400 border border-red-500/40 rounded font-medium text-sm hover:bg-red-500/30 transition disabled:opacity-30 disabled:cursor-not-allowed"
            >
              🗑 Borrar resultados
            </button>
          </div>
        </div>

        {/* Lista */}
        <div className="space-y-8">
          {gruposParaMostrar.map((seccion) => (
            <section key={seccion.clave}>
              <div className="flex items-center gap-3 mb-4 sticky top-0 bg-zinc-900 py-2 z-10">
                <div className="flex-1 h-px bg-yellow-500/30"></div>
                <h3 className="text-lg font-medium text-yellow-500 px-3">{seccion.label}</h3>
                <div className="flex-1 h-px bg-yellow-500/30"></div>
              </div>

              <div className="space-y-3">
                {seccion.partidos.map((p) => {
                  const edit = edits[p.id]
                  const conCambios = tieneCambios(p.id)

                  return (
                    <div
                      key={p.id}
                      className={`bg-zinc-800 rounded-lg border p-4 transition ${
                        conCambios
                          ? 'border-yellow-500 ring-1 ring-yellow-500/40'
                          : 'border-yellow-500/20'
                      }`}
                    >
                      {/* Info top */}
                      <div className="flex justify-between items-center mb-3 flex-wrap gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-yellow-500 font-mono text-sm font-medium">
                            {formatearHora(p.fecha_hora)}
                          </span>
                          {p.grupo_letra && (
                            <span className="text-xs bg-yellow-500/10 text-yellow-500 px-2 py-1 rounded border border-yellow-500/30">
                              Grupo {p.grupo_letra}
                            </span>
                          )}
                          <span className="text-xs text-zinc-600">#{p.numero}</span>
                          {/* Badge estado actual (lo que está GUARDADO en la base) */}
                          <span
                            className={`text-xs px-2 py-1 rounded ${
                              p.estado === 'programado'
                                ? 'bg-zinc-700 text-zinc-400'
                                : p.estado === 'en_juego'
                                ? 'bg-green-500/20 text-green-400'
                                : 'bg-blue-500/20 text-blue-400'
                            }`}
                          >
                            {p.estado === 'programado' ? '⏳ Programado' : p.estado === 'en_juego' ? '🔴 En juego' : '✓ Finalizado'}
                          </span>
                          {p.fuente_resultado && (
                            <span className="text-xs text-zinc-500">({p.fuente_resultado})</span>
                          )}
                          {conCambios && (
                            <span className="text-[10px] bg-yellow-500/20 text-yellow-500 px-2 py-0.5 rounded border border-yellow-500/40">
                              ● sin guardar
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Equipos + inputs */}
                      <div className="grid grid-cols-1 md:grid-cols-12 items-center gap-3">
                        <div className="md:col-span-4 flex items-center justify-end gap-2">
                          <span className="font-medium text-white">{p.equipo_local?.nombre || '?'}</span>
                          <Bandera
                            codigoIso={p.equipo_local?.bandera_emoji}
                            nombre={p.equipo_local?.nombre || '?'}
                            tamano="sm"
                          />
                        </div>

                        <div className="md:col-span-4 flex items-center justify-center gap-2">
                          <input
                            type="number"
                            min="0"
                            value={edit?.goles_local || ''}
                            onChange={(e) => actualizarEdit(p.id, 'goles_local', e.target.value)}
                            className="w-14 px-2 py-2 bg-zinc-900 border border-zinc-700 rounded text-center text-white focus:border-yellow-500 focus:outline-none"
                            placeholder="-"
                          />
                          <span className="text-zinc-500">-</span>
                          <input
                            type="number"
                            min="0"
                            value={edit?.goles_visitante || ''}
                            onChange={(e) => actualizarEdit(p.id, 'goles_visitante', e.target.value)}
                            className="w-14 px-2 py-2 bg-zinc-900 border border-zinc-700 rounded text-center text-white focus:border-yellow-500 focus:outline-none"
                            placeholder="-"
                          />
                        </div>

                        <div className="md:col-span-4 flex items-center justify-start gap-2">
                          <Bandera
                            codigoIso={p.equipo_visitante?.bandera_emoji}
                            nombre={p.equipo_visitante?.nombre || '?'}
                            tamano="sm"
                          />
                          <span className="font-medium text-white">{p.equipo_visitante?.nombre || '?'}</span>
                        </div>
                      </div>

                      {/* Selector de estado en 3 botones (en vez de desplegable) */}
                      <div className="mt-3 pt-3 border-t border-zinc-700 flex flex-wrap items-center gap-2">
                        <span className="text-xs text-zinc-400 mr-1">Estado:</span>
                        {([
                          { val: 'programado', label: '⏳ Programado', activeCls: 'bg-zinc-600 text-white border-zinc-500' },
                          { val: 'en_juego', label: '🔴 En juego', activeCls: 'bg-green-500/30 text-green-300 border-green-500/50' },
                          { val: 'finalizado', label: '✓ Finalizado', activeCls: 'bg-blue-500/30 text-blue-300 border-blue-500/50' },
                        ] as { val: EstadoPartido; label: string; activeCls: string }[]).map((opt) => {
                          const activo = edit?.estado === opt.val
                          return (
                            <button
                              key={opt.val}
                              onClick={() => actualizarEdit(p.id, 'estado', opt.val)}
                              className={`text-xs px-3 py-1.5 rounded border transition ${
                                activo
                                  ? opt.activeCls
                                  : 'bg-zinc-900 text-zinc-500 border-zinc-700 hover:border-zinc-500'
                              }`}
                            >
                              {opt.label}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          ))}
        </div>

        {totalFiltrado === 0 && (
          <div className="text-center py-12 text-zinc-500">
            No hay partidos con ese filtro
          </div>
        )}
      </div>

      {/* Barra fija inferior con "Guardar todos" */}
      <div className="fixed bottom-0 left-0 right-0 bg-zinc-800 border-t border-yellow-500/30 z-30">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            {cantCambios > 0 ? (
              <span className="text-sm text-yellow-500">
                ● <span className="font-bold">{cantCambios}</span> {cantCambios === 1 ? 'cambio sin guardar' : 'cambios sin guardar'}
              </span>
            ) : (
              <span className="text-sm text-zinc-500">Sin cambios pendientes</span>
            )}
            {msgLote && (
              <span className={`text-xs ${msgLote.tipo === 'ok' ? 'text-green-400' : 'text-red-400'}`}>
                {msgLote.texto}
              </span>
            )}
          </div>
          <button
            onClick={guardarTodos}
            disabled={guardandoLote || cantCambios === 0}
            className="px-6 py-3 bg-yellow-500 text-zinc-900 font-bold rounded hover:bg-yellow-400 transition disabled:opacity-30 disabled:cursor-not-allowed text-sm"
          >
            {guardandoLote
              ? 'Guardando...'
              : cantCambios > 0
              ? `💾 Guardar ${cantCambios} ${cantCambios === 1 ? 'cambio' : 'cambios'}`
              : '💾 Guardar cambios'}
          </button>
        </div>
      </div>

      {/* Modal de confirmación del reset */}
      {modalReset && (
        <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4">
          <div className="bg-zinc-800 border border-red-500/40 rounded-lg max-w-md w-full p-6">
            <h3 className="text-xl font-bold text-red-400 mb-3">🗑 ¿Borrar todos los resultados?</h3>
            <p className="text-zinc-300 text-sm mb-2">
              Esta acción va a borrar <span className="text-red-400 font-bold">todos los resultados cargados</span> y
              volver todos los partidos al estado &quot;programado&quot;.
            </p>
            <ul className="text-sm text-zinc-400 mb-4 list-disc list-inside space-y-0.5">
              <li>Se borran los goles y el estado de los partidos</li>
              <li>El ranking vuelve a cero (se recalcula solo)</li>
              <li>NO se tocan los pronósticos ni los participantes</li>
            </ul>
            <p className="text-xs text-zinc-500 mb-5">
              Útil para limpiar después de una prueba. Esta acción no se puede deshacer.
            </p>
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => setModalReset(false)}
                disabled={reseteando}
                className="text-sm text-zinc-400 hover:text-white border border-zinc-700 rounded px-4 py-2 transition disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                onClick={resetearResultados}
                disabled={reseteando}
                className="text-sm bg-red-500/20 text-red-400 border border-red-500/40 rounded px-4 py-2 hover:bg-red-500/30 transition disabled:opacity-50"
              >
                {reseteando ? 'Borrando...' : 'Sí, borrar todos los resultados'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
