'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { supabase } from '../../lib/supabase'

interface Equipo {
  id: number
  nombre: string
  codigo: string
  bandera_emoji: string | null
}

interface Partido {
  id: number
  ronda: '16avos' | '8vos' | '4tos' | 'semis' | 'tercer_puesto' | 'final'
  numero_llave: number
  equipo_local_id: number | null
  equipo_visitante_id: number | null
  viene_de_llave_a: number | null
  viene_de_llave_b: number | null
  fecha_partido: string | null
  estadio: string | null
  goles_local: number | null
  goles_visitante: number | null
  penales_local: number | null
  penales_visitante: number | null
  estado: 'programado' | 'en_juego' | 'finalizado'
}

// Form local state per partido
interface PartidoForm {
  equipo_local_id: number | null
  equipo_visitante_id: number | null
  goles_local: string
  goles_visitante: string
  penales_local: string
  penales_visitante: string
  estado: 'programado' | 'en_juego' | 'finalizado'
  guardando: boolean
  mensaje?: { tipo: 'ok' | 'error'; texto: string }
}

const RONDAS_ORDEN: Partido['ronda'][] = ['16avos', '8vos', '4tos', 'semis', 'tercer_puesto', 'final']

const RONDA_LABELS: Record<Partido['ronda'], string> = {
  '16avos': '16AVOS DE FINAL',
  '8vos': '8VOS DE FINAL',
  '4tos': '4TOS DE FINAL',
  'semis': 'SEMIFINALES',
  'tercer_puesto': '3ER PUESTO',
  'final': 'FINAL',
}

const RONDA_ICONS: Record<Partido['ronda'], string> = {
  '16avos': '🟢',
  '8vos': '🟡',
  '4tos': '🟠',
  'semis': '🔵',
  'tercer_puesto': '🥉',
  'final': '🏆',
}

export default function Fase2ResultadosPage() {
  const router = useRouter()
  const [cargando, setCargando] = useState(true)
  const [esAdmin, setEsAdmin] = useState(false)
  const [bracketPublicado, setBracketPublicado] = useState(false)
  const [partidos, setPartidos] = useState<Partido[]>([])
  const [equipos, setEquipos] = useState<Equipo[]>([])
  const [forms, setForms] = useState<Record<number, PartidoForm>>({})
  const [expandido, setExpandido] = useState<Record<string, boolean>>({
    '16avos': true,    // 16avos abierto por defecto
    '8vos': false,
    '4tos': false,
    'semis': false,
    'tercer_puesto': false,
    'final': false,
  })
  const [recalculandoTodo, setRecalculandoTodo] = useState(false)
  const [mensajeGlobal, setMensajeGlobal] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)

  // ============= CARGA INICIAL =============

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

      // Verificar que el bracket esté publicado
      const { data: configData } = await supabase
        .from('fase2_config')
        .select('bracket_publicado')
        .eq('id', 1)
        .single()

      if (!configData?.bracket_publicado) {
        setBracketPublicado(false)
        setCargando(false)
        return
      }
      setBracketPublicado(true)

      // Cargar todos los equipos
      const { data: equiposData } = await supabase
        .from('equipos')
        .select('id, nombre, codigo, bandera_emoji')
        .order('nombre')

      if (equiposData) setEquipos(equiposData)

      // Cargar todos los partidos de Fase 2
      const { data: partidosData } = await supabase
        .from('fase2_partidos')
        .select('*')
        .order('ronda')
        .order('numero_llave')

      if (partidosData) {
        setPartidos(partidosData)
        // Inicializar forms con los datos actuales
        const formsIniciales: Record<number, PartidoForm> = {}
        partidosData.forEach((p: Partido) => {
          formsIniciales[p.id] = {
            equipo_local_id: p.equipo_local_id,
            equipo_visitante_id: p.equipo_visitante_id,
            goles_local: p.goles_local !== null ? String(p.goles_local) : '',
            goles_visitante: p.goles_visitante !== null ? String(p.goles_visitante) : '',
            penales_local: p.penales_local !== null ? String(p.penales_local) : '',
            penales_visitante: p.penales_visitante !== null ? String(p.penales_visitante) : '',
            estado: p.estado,
            guardando: false,
          }
        })
        setForms(formsIniciales)
      }

      setCargando(false)
    }
    cargar()
  }, [router])

  // ============= HELPERS =============

  const getEquipo = (id: number | null): Equipo | null => {
    if (!id) return null
    return equipos.find((e) => e.id === id) || null
  }

  const flagUrl = (codigoBandera: string | null | undefined) => {
    if (!codigoBandera) return ''
    return `https://flagcdn.com/w40/${codigoBandera.toLowerCase()}.png`
  }

  const partidosPorRonda = (ronda: Partido['ronda']) =>
    partidos.filter((p) => p.ronda === ronda).sort((a, b) => a.numero_llave - b.numero_llave)

  const finalizadosEnRonda = (ronda: Partido['ronda']) =>
    partidos.filter((p) => p.ronda === ronda && p.estado === 'finalizado').length

  const totalEnRonda = (ronda: Partido['ronda']) =>
    partidos.filter((p) => p.ronda === ronda).length

  // Equipos posibles para 8vos+ (los 2 posibles ganadores de la ronda anterior)
  const equiposPosiblesParaCruce = (partido: Partido): Equipo[] => {
    if (partido.ronda === '16avos') return []

    const rondaAnteriorIdx = RONDAS_ORDEN.indexOf(partido.ronda) - 1
    // Manejar caso especial: tercer_puesto y final ambos vienen de 'semis'
    let rondaAnterior: Partido['ronda']
    if (partido.ronda === 'tercer_puesto' || partido.ronda === 'final') {
      rondaAnterior = 'semis'
    } else {
      rondaAnterior = RONDAS_ORDEN[rondaAnteriorIdx]
    }

    const partidosAnteriores = partidos.filter((p) => p.ronda === rondaAnterior)
    const llaveA = partidosAnteriores.find((p) => p.numero_llave === partido.viene_de_llave_a)
    const llaveB = partidosAnteriores.find((p) => p.numero_llave === partido.viene_de_llave_b)

    const ids = new Set<number>()
    if (llaveA?.equipo_local_id) ids.add(llaveA.equipo_local_id)
    if (llaveA?.equipo_visitante_id) ids.add(llaveA.equipo_visitante_id)
    if (llaveB?.equipo_local_id) ids.add(llaveB.equipo_local_id)
    if (llaveB?.equipo_visitante_id) ids.add(llaveB.equipo_visitante_id)

    return Array.from(ids).map((id) => getEquipo(id)).filter(Boolean) as Equipo[]
  }

  // ============= UPDATE FORM =============

  const updateForm = (partidoId: number, campo: keyof PartidoForm, valor: any) => {
    setForms((prev) => {
      const existing = prev[partidoId] || {}
      // Si estamos actualizando el mensaje, NO lo borramos. Si actualizamos otra cosa, sí limpiamos el mensaje viejo.
      const nuevoForm = campo === 'mensaje'
        ? { ...existing, mensaje: valor }
        : { ...existing, [campo]: valor, mensaje: undefined }
      return { ...prev, [partidoId]: nuevoForm }
    })
  }

  // ============= GUARDAR RESULTADO =============

  const guardarResultado = async (partido: Partido) => {
    const form = forms[partido.id]
    if (!form) return

    // Validaciones
    if (partido.ronda !== '16avos') {
      if (!form.equipo_local_id || !form.equipo_visitante_id) {
        updateForm(partido.id, 'mensaje', { tipo: 'error', texto: 'Cargá los 2 equipos del cruce primero.' })
        return
      }
      if (form.equipo_local_id === form.equipo_visitante_id) {
        updateForm(partido.id, 'mensaje', { tipo: 'error', texto: 'Local y visitante no pueden ser el mismo equipo.' })
        return
      }
    }

    if (form.estado === 'finalizado') {
      if (form.goles_local === '' || form.goles_visitante === '') {
        updateForm(partido.id, 'mensaje', { tipo: 'error', texto: 'Si está finalizado, cargá goles de ambos equipos.' })
        return
      }
      const gl = parseInt(form.goles_local)
      const gv = parseInt(form.goles_visitante)
      if (isNaN(gl) || isNaN(gv) || gl < 0 || gv < 0) {
        updateForm(partido.id, 'mensaje', { tipo: 'error', texto: 'Goles tienen que ser números ≥ 0.' })
        return
      }
      // Si empató en 120', tienen que haber penales
      if (gl === gv) {
        if (form.penales_local === '' || form.penales_visitante === '') {
          updateForm(partido.id, 'mensaje', { tipo: 'error', texto: 'Empate en 120\': tenés que cargar los penales.' })
          return
        }
        const pl = parseInt(form.penales_local)
        const pv = parseInt(form.penales_visitante)
        if (isNaN(pl) || isNaN(pv) || pl < 0 || pv < 0) {
          updateForm(partido.id, 'mensaje', { tipo: 'error', texto: 'Penales tienen que ser números ≥ 0.' })
          return
        }
        if (pl === pv) {
          updateForm(partido.id, 'mensaje', { tipo: 'error', texto: 'En penales no puede haber empate, alguien gana.' })
          return
        }
      }
    }

    updateForm(partido.id, 'guardando', true)

    const updateData: any = {
      goles_local: form.goles_local !== '' ? parseInt(form.goles_local) : null,
      goles_visitante: form.goles_visitante !== '' ? parseInt(form.goles_visitante) : null,
      penales_local: form.penales_local !== '' ? parseInt(form.penales_local) : null,
      penales_visitante: form.penales_visitante !== '' ? parseInt(form.penales_visitante) : null,
      estado: form.estado,
      actualizado_en: new Date().toISOString(),
    }

    // Solo actualizar equipos si NO es 16avos (en 16avos ya están fijos)
    if (partido.ronda !== '16avos') {
      updateData.equipo_local_id = form.equipo_local_id
      updateData.equipo_visitante_id = form.equipo_visitante_id
    }

    const { error } = await supabase
      .from('fase2_partidos')
      .update(updateData)
      .eq('id', partido.id)

    if (error) {
      updateForm(partido.id, 'guardando', false)
      updateForm(partido.id, 'mensaje', { tipo: 'error', texto: 'Error: ' + error.message })
      return
    }

    // Recargar el partido actualizado
    const { data: partidoActualizado } = await supabase
      .from('fase2_partidos')
      .select('*')
      .eq('id', partido.id)
      .single()

    if (partidoActualizado) {
      setPartidos((prev) => prev.map((p) => (p.id === partido.id ? partidoActualizado : p)))
    }

    updateForm(partido.id, 'guardando', false)
    updateForm(partido.id, 'mensaje', { tipo: 'ok', texto: '✅ Guardado. El trigger ya recalculó los puntos.' })

    // Limpiar mensaje después de 4 segundos
    setTimeout(() => {
      setForms((prev) => ({ ...prev, [partido.id]: { ...prev[partido.id], mensaje: undefined } }))
    }, 4000)
  }

  // ============= RECALCULAR TODO =============

  const recalcularTodo = async () => {
    if (!confirm('¿Recalcular los puntos de todos los partidos finalizados? Esto puede tardar unos segundos.')) return
    setRecalculandoTodo(true)
    setMensajeGlobal(null)

    const { error } = await supabase.rpc('fase2_recalcular_todo')

    if (error) {
      setMensajeGlobal({ tipo: 'error', texto: 'Error al recalcular: ' + error.message })
    } else {
      setMensajeGlobal({ tipo: 'ok', texto: '🔄 Puntos recalculados correctamente.' })
    }
    setRecalculandoTodo(false)

    setTimeout(() => setMensajeGlobal(null), 5000)
  }

  const toggleRonda = (ronda: string) => {
    setExpandido((prev) => ({ ...prev, [ronda]: !prev[ronda] }))
  }

  // ============= RENDER =============

  if (cargando) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-zinc-900 text-white">
        <p className="text-yellow-500">Cargando resultados Fase 2...</p>
      </main>
    )
  }

  if (!esAdmin) return null

  if (!bracketPublicado) {
    return (
      <main className="min-h-screen bg-zinc-900 text-white">
        <header className="bg-zinc-800 border-b border-yellow-500/20">
          <div className="max-w-5xl mx-auto px-4 py-4 flex justify-between items-center">
            <div>
              <p className="text-xs tracking-[0.2em] text-yellow-500">★ ADMIN · FASE 2 ★</p>
              <h1 className="text-xl font-medium tracking-wider">Resultados Fase Eliminatoria</h1>
            </div>
            <Link href="/dashboard" className="text-sm text-zinc-400 hover:text-yellow-500 transition">
              ← Dashboard
            </Link>
          </div>
        </header>
        <div className="max-w-2xl mx-auto px-4 py-16 text-center">
          <div className="text-6xl mb-4">⚠️</div>
          <h2 className="text-2xl text-yellow-500 mb-3">El bracket todavía no está publicado</h2>
          <p className="text-zinc-400 mb-6">
            Para poder cargar resultados, primero tenés que armar y publicar el bracket con los 32 clasificados.
          </p>
          <Link
            href="/admin/fase2-bracket"
            className="inline-block bg-yellow-500 text-zinc-900 font-bold px-6 py-3 rounded hover:bg-yellow-400 transition"
          >
            🎯 Ir a armar el bracket
          </Link>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-zinc-900 text-white">
      <header className="bg-zinc-800 border-b border-yellow-500/20 sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-4 py-4 flex justify-between items-center">
          <div>
            <p className="text-xs tracking-[0.2em] text-yellow-500">★ ADMIN · FASE 2 ★</p>
            <h1 className="text-xl font-medium tracking-wider">Resultados Fase Eliminatoria</h1>
          </div>
          <div className="flex gap-3 items-center">
            <button
              onClick={recalcularTodo}
              disabled={recalculandoTodo}
              className="text-xs sm:text-sm bg-zinc-700 text-yellow-500 border border-yellow-500/40 px-3 py-2 rounded hover:bg-zinc-600 transition disabled:opacity-50"
            >
              {recalculandoTodo ? 'Recalculando...' : '🔄 Recalcular todo'}
            </button>
            <Link href="/dashboard" className="text-sm text-zinc-400 hover:text-yellow-500 transition">
              ← Dashboard
            </Link>
          </div>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 py-6 space-y-3">

        {mensajeGlobal && (
          <div
            className={`rounded-lg p-4 text-sm ${
              mensajeGlobal.tipo === 'ok'
                ? 'bg-green-500/10 border border-green-500/30 text-green-300'
                : 'bg-red-500/10 border border-red-500/30 text-red-300'
            }`}
          >
            {mensajeGlobal.texto}
          </div>
        )}

        <p className="text-xs text-zinc-500 italic px-2">
          💡 Cuando guardás un resultado, el sistema recalcula los puntos automáticamente (trigger SQL).
          El botón "Recalcular todo" es solo si algo se desincroniza.
        </p>

        {/* Plegables por ronda */}
        {RONDAS_ORDEN.map((ronda) => {
          const partidosRonda = partidosPorRonda(ronda)
          const finalizados = finalizadosEnRonda(ronda)
          const total = totalEnRonda(ronda)
          const isOpen = expandido[ronda]

          if (partidosRonda.length === 0) return null

          return (
            <section key={ronda} className="bg-zinc-800 rounded-lg border border-yellow-500/20 overflow-hidden">
              <button
                onClick={() => toggleRonda(ronda)}
                className="w-full flex justify-between items-center p-4 hover:bg-zinc-700/30 transition text-left"
              >
                <div className="flex items-center gap-3">
                  <span className="text-xl">{RONDA_ICONS[ronda]}</span>
                  <h2 className="text-base font-medium text-yellow-500">{RONDA_LABELS[ronda]}</h2>
                  <span className={`text-sm ${finalizados === total ? 'text-green-400' : 'text-zinc-400'}`}>
                    ({finalizados}/{total} finalizados)
                  </span>
                </div>
                <span className="text-yellow-500 text-xl">{isOpen ? '▼' : '▶'}</span>
              </button>

              {isOpen && (
                <div className="p-4 pt-0 space-y-3">
                  {partidosRonda.map((partido) => {
                    const form = forms[partido.id] || {}
                    const equipoLocal = getEquipo(partido.ronda === '16avos' ? partido.equipo_local_id : form.equipo_local_id)
                    const equipoVisit = getEquipo(partido.ronda === '16avos' ? partido.equipo_visitante_id : form.equipo_visitante_id)
                    const opcionesCruce = ronda !== '16avos' ? equiposPosiblesParaCruce(partido) : []

                    return (
                      <div
                        key={partido.id}
                        className={`bg-zinc-900/60 rounded-lg p-4 border ${
                          partido.estado === 'finalizado'
                            ? 'border-green-500/40'
                            : 'border-zinc-700'
                        }`}
                      >
                        <div className="flex justify-between items-center mb-3">
                          <span className="text-xs font-bold text-yellow-500">
                            {ronda === '16avos' ? `LLAVE ${partido.numero_llave}` :
                             ronda === '8vos' ? `8VO-${partido.numero_llave}` :
                             ronda === '4tos' ? `4TO-${partido.numero_llave}` :
                             ronda === 'semis' ? `SEMI-${partido.numero_llave}` :
                             ronda === 'tercer_puesto' ? '3ER PUESTO' :
                             'FINAL'}
                          </span>
                          {ronda !== '16avos' && (
                            <span className="text-xs text-zinc-500">
                              Viene de llaves {partido.viene_de_llave_a} y {partido.viene_de_llave_b}
                            </span>
                          )}
                        </div>

                        {/* Selección de equipos para 8vos+ */}
                        {ronda !== '16avos' && opcionesCruce.length > 0 && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-3">
                            <div>
                              <label className="text-xs text-zinc-400 block mb-1">Local</label>
                              <select
                                value={form.equipo_local_id ?? ''}
                                onChange={(e) =>
                                  updateForm(partido.id, 'equipo_local_id', e.target.value ? Number(e.target.value) : null)
                                }
                                className="w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-1.5 text-sm text-white focus:border-yellow-500 focus:outline-none"
                              >
                                <option value="">— Elegí local —</option>
                                {opcionesCruce.map((eq) => (
                                  <option key={eq.id} value={eq.id} disabled={eq.id === form.equipo_visitante_id}>
                                    {eq.nombre}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="text-xs text-zinc-400 block mb-1">Visitante</label>
                              <select
                                value={form.equipo_visitante_id ?? ''}
                                onChange={(e) =>
                                  updateForm(partido.id, 'equipo_visitante_id', e.target.value ? Number(e.target.value) : null)
                                }
                                className="w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-1.5 text-sm text-white focus:border-yellow-500 focus:outline-none"
                              >
                                <option value="">— Elegí visitante —</option>
                                {opcionesCruce.map((eq) => (
                                  <option key={eq.id} value={eq.id} disabled={eq.id === form.equipo_local_id}>
                                    {eq.nombre}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        )}

                        {ronda !== '16avos' && opcionesCruce.length === 0 && (
                          <div className="bg-orange-500/10 border border-orange-500/30 rounded p-2 text-xs text-orange-300 mb-3">
                            ⚠️ La ronda anterior aún no tiene equipos cargados. Completá antes los partidos de las llaves {partido.viene_de_llave_a} y {partido.viene_de_llave_b}.
                          </div>
                        )}

                        {/* Equipos y goles */}
                        <div className="space-y-2">
                          {/* Local */}
                          <div className="flex items-center gap-3">
                            <div className="flex items-center gap-2 flex-1 min-w-0">
                              {equipoLocal?.bandera_emoji && (
                                <img src={flagUrl(equipoLocal.bandera_emoji)} alt="" className="w-6 h-4 rounded-sm object-cover flex-shrink-0" />
                              )}
                              <span className="text-sm font-medium text-white truncate">
                                {equipoLocal?.nombre || (ronda === '16avos' ? '(sin cargar)' : 'Elegí arriba')}
                              </span>
                            </div>
                            <input
                              type="number"
                              min="0"
                              placeholder="-"
                              value={form.goles_local ?? ''}
                              onChange={(e) => updateForm(partido.id, 'goles_local', e.target.value)}
                              className="w-14 bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-center text-white focus:border-yellow-500 focus:outline-none"
                            />
                            <input
                              type="number"
                              min="0"
                              placeholder="pen"
                              value={form.penales_local ?? ''}
                              onChange={(e) => updateForm(partido.id, 'penales_local', e.target.value)}
                              className="w-12 bg-zinc-800 border border-zinc-700 rounded px-1 py-1 text-center text-xs text-zinc-300 focus:border-yellow-500 focus:outline-none"
                              title="Penales (solo si hubo)"
                            />
                          </div>
                          {/* Visitante */}
                          <div className="flex items-center gap-3">
                            <div className="flex items-center gap-2 flex-1 min-w-0">
                              {equipoVisit?.bandera_emoji && (
                                <img src={flagUrl(equipoVisit.bandera_emoji)} alt="" className="w-6 h-4 rounded-sm object-cover flex-shrink-0" />
                              )}
                              <span className="text-sm font-medium text-white truncate">
                                {equipoVisit?.nombre || (ronda === '16avos' ? '(sin cargar)' : 'Elegí arriba')}
                              </span>
                            </div>
                            <input
                              type="number"
                              min="0"
                              placeholder="-"
                              value={form.goles_visitante ?? ''}
                              onChange={(e) => updateForm(partido.id, 'goles_visitante', e.target.value)}
                              className="w-14 bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-center text-white focus:border-yellow-500 focus:outline-none"
                            />
                            <input
                              type="number"
                              min="0"
                              placeholder="pen"
                              value={form.penales_visitante ?? ''}
                              onChange={(e) => updateForm(partido.id, 'penales_visitante', e.target.value)}
                              className="w-12 bg-zinc-800 border border-zinc-700 rounded px-1 py-1 text-center text-xs text-zinc-300 focus:border-yellow-500 focus:outline-none"
                              title="Penales (solo si hubo)"
                            />
                          </div>
                        </div>

                        {/* Estado + botón guardar */}
                        <div className="flex items-center justify-between gap-3 mt-3 pt-3 border-t border-zinc-700/50">
                          <div className="flex items-center gap-2">
                            <label className="text-xs text-zinc-400">Estado:</label>
                            <select
                              value={form.estado}
                              onChange={(e) => updateForm(partido.id, 'estado', e.target.value)}
                              className="bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-sm text-white focus:border-yellow-500 focus:outline-none"
                            >
                              <option value="programado">Programado</option>
                              <option value="en_juego">En juego</option>
                              <option value="finalizado">Finalizado</option>
                            </select>
                          </div>
                          <button
                            onClick={() => guardarResultado(partido)}
                            disabled={form.guardando}
                            className="bg-yellow-500 text-zinc-900 font-bold text-sm px-4 py-2 rounded hover:bg-yellow-400 transition disabled:opacity-50"
                          >
                            {form.guardando ? 'Guardando...' : '💾 Guardar'}
                          </button>
                        </div>

                        {/* Mensaje del partido */}
                        {form.mensaje && (
                          <div
                            className={`mt-3 text-xs rounded px-3 py-2 ${
                              form.mensaje.tipo === 'ok'
                                ? 'bg-green-500/10 border border-green-500/30 text-green-300'
                                : 'bg-red-500/10 border border-red-500/30 text-red-300'
                            }`}
                          >
                            {form.mensaje.texto}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </section>
          )
        })}

        <div className="text-center text-xs text-zinc-500 py-6">
          Al cargar resultados, el trigger SQL recalcula los puntajes de todos los participantes automáticamente.
        </div>
      </div>
    </main>
  )
}
