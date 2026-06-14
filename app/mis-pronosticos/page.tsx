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

interface Partido {
  id: number
  numero: number
  fecha_hora: string
  grupo_letra: string
  equipo_local: Equipo | null
  equipo_visitante: Equipo | null
}

interface PrediccionPartido {
  goles_local: string
  goles_visitante: string
  prediccion_lev: '' | 'local' | 'empate' | 'visitante'
}

interface PrediccionTablaEquipo {
  equipo_id: number
  posicion: number
  partidos_ganados: string
  partidos_empatados: string
  partidos_perdidos: string
  goles_favor: string
  goles_contra: string
  diferencia_goles: string
  puntos: string
}

interface EquipoConGrupo extends Equipo {
  grupo_letra: string
}

interface RegistroPronosticos {
  id_publico: string
  fecha_registro: string
  total_partidos_predichos: number
  total_tablas_predichas: number
}

const LETRAS_GRUPOS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L']

export default function MisPronosticosPage() {
  const router = useRouter()
  const [usuarioId, setUsuarioId] = useState<string | null>(null)
  const [partidos, setPartidos] = useState<Partido[]>([])
  const [equiposPorGrupo, setEquiposPorGrupo] = useState<{ [letra: string]: EquipoConGrupo[] }>({})
  const [gruposIds, setGruposIds] = useState<{ [letra: string]: number }>({})
  const [predicciones, setPredicciones] = useState<{ [partidoId: number]: PrediccionPartido }>({})
  const [tablasPredichas, setTablasPredichas] = useState<{ [letra: string]: PrediccionTablaEquipo[] }>({})
  const [grupoActivo, setGrupoActivo] = useState('A')
  const [cargando, setCargando] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [registrando, setRegistrando] = useState(false)
  const [mensaje, setMensaje] = useState('')
  const [tipoMensaje, setTipoMensaje] = useState<'exito' | 'error' | ''>('')
  const [arrastrando, setArrastrando] = useState<number | null>(null)
  const [registro, setRegistro] = useState<RegistroPronosticos | null>(null)
  const [modalConfirm1, setModalConfirm1] = useState(false)
  const [modalConfirm2, setModalConfirm2] = useState(false)

  useEffect(() => {
    cargarTodo()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const cargarTodo = async () => {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) {
      router.push('/login')
      return
    }
    setUsuarioId(session.user.id)

    const { data: registroData } = await supabase
      .from('registros_pronosticos')
      .select('id_publico, fecha_registro, total_partidos_predichos, total_tablas_predichas')
      .eq('usuario_id', session.user.id)
      .eq('fase', 1)
      .maybeSingle()

    if (registroData) {
      setRegistro(registroData)
    }

    const { data: gruposData } = await supabase
      .from('grupos')
      .select('id, letra')

    const idsGrupo: { [letra: string]: number } = {}
    if (gruposData) {
      gruposData.forEach((g: any) => {
        idsGrupo[g.letra] = g.id
      })
      setGruposIds(idsGrupo)
    }

    const { data: partidosData } = await supabase
      .from('partidos')
      .select(`
        id,
        numero,
        fecha_hora,
        grupo:grupo_id (letra),
        equipo_local:equipo_local_id (id, nombre, codigo, bandera_emoji),
        equipo_visitante:equipo_visitante_id (id, nombre, codigo, bandera_emoji)
      `)
      .order('numero')

    if (partidosData) {
      const partidosLimpios: Partido[] = partidosData.map((p: any) => ({
        id: p.id,
        numero: p.numero,
        fecha_hora: p.fecha_hora,
        grupo_letra: p.grupo?.letra || '',
        equipo_local: p.equipo_local,
        equipo_visitante: p.equipo_visitante,
      }))
      setPartidos(partidosLimpios)
    }

    const { data: equiposData } = await supabase
      .from('equipos')
      .select(`
        id,
        nombre,
        codigo,
        bandera_emoji,
        grupo:grupo_id (letra)
      `)
      .order('id')

    const equiposGrupo: { [letra: string]: EquipoConGrupo[] } = {}
    if (equiposData) {
      equiposData.forEach((e: any) => {
        const letra = e.grupo?.letra
        if (letra) {
          if (!equiposGrupo[letra]) equiposGrupo[letra] = []
          equiposGrupo[letra].push({
            id: e.id,
            nombre: e.nombre,
            codigo: e.codigo,
            bandera_emoji: e.bandera_emoji,
            grupo_letra: letra,
          })
        }
      })
      setEquiposPorGrupo(equiposGrupo)
    }

    const { data: prediccionesData } = await supabase
      .from('predicciones_partidos')
      .select('partido_id, goles_local, goles_visitante, prediccion_lev')
      .eq('usuario_id', session.user.id)

    if (prediccionesData) {
      const prediccObj: { [key: number]: PrediccionPartido } = {}
      prediccionesData.forEach((p: any) => {
        prediccObj[p.partido_id] = {
          goles_local: p.goles_local !== null ? String(p.goles_local) : '',
          goles_visitante: p.goles_visitante !== null ? String(p.goles_visitante) : '',
          prediccion_lev: p.prediccion_lev || '',
        }
      })
      setPredicciones(prediccObj)
    }

    const { data: tablasData } = await supabase
      .from('predicciones_grupos')
      .select('grupo_id, equipo_id, posicion, partidos_ganados, partidos_empatados, partidos_perdidos, goles_favor, goles_contra, diferencia_goles, puntos')
      .eq('usuario_id', session.user.id)

    const tablasObj: { [letra: string]: PrediccionTablaEquipo[] } = {}

    LETRAS_GRUPOS.forEach((letra) => {
      const equipos = equiposGrupo[letra] || []
      tablasObj[letra] = equipos.map((eq, idx) => ({
        equipo_id: eq.id,
        posicion: idx + 1,
        partidos_ganados: '',
        partidos_empatados: '',
        partidos_perdidos: '',
        goles_favor: '',
        goles_contra: '',
        diferencia_goles: '',
        puntos: '',
      }))
    })

    if (tablasData && tablasData.length > 0) {
      const porGrupoId: { [grupoId: number]: any[] } = {}
      tablasData.forEach((t: any) => {
        if (!porGrupoId[t.grupo_id]) porGrupoId[t.grupo_id] = []
        porGrupoId[t.grupo_id].push(t)
      })

      Object.entries(idsGrupo).forEach(([letra, gid]) => {
        if (porGrupoId[gid]) {
          const ordenados = porGrupoId[gid].sort((a, b) => a.posicion - b.posicion)
          tablasObj[letra] = ordenados.map((t) => ({
            equipo_id: t.equipo_id,
            posicion: t.posicion,
            partidos_ganados: t.partidos_ganados !== null ? String(t.partidos_ganados) : '',
            partidos_empatados: t.partidos_empatados !== null ? String(t.partidos_empatados) : '',
            partidos_perdidos: t.partidos_perdidos !== null ? String(t.partidos_perdidos) : '',
            goles_favor: t.goles_favor !== null ? String(t.goles_favor) : '',
            goles_contra: t.goles_contra !== null ? String(t.goles_contra) : '',
            diferencia_goles: t.diferencia_goles !== null ? String(t.diferencia_goles) : '',
            puntos: t.puntos !== null ? String(t.puntos) : '',
          }))
        }
      })
    }

    setTablasPredichas(tablasObj)
    setCargando(false)
  }

  const bloqueado = registro !== null

  const handleCambioPartido = (partidoId: number, campo: 'goles_local' | 'goles_visitante', valor: string) => {
    if (bloqueado) return
    if (valor !== '' && !/^\d{1,2}$/.test(valor)) return
    setPredicciones((prev) => ({
      ...prev,
      [partidoId]: {
        goles_local: campo === 'goles_local' ? valor : prev[partidoId]?.goles_local || '',
        goles_visitante: campo === 'goles_visitante' ? valor : prev[partidoId]?.goles_visitante || '',
        prediccion_lev: prev[partidoId]?.prediccion_lev || '',
      },
    }))
  }

  const handleCambioLEV = (partidoId: number, valor: 'local' | 'empate' | 'visitante') => {
    if (bloqueado) return
    setPredicciones((prev) => ({
      ...prev,
      [partidoId]: {
        goles_local: prev[partidoId]?.goles_local || '',
        goles_visitante: prev[partidoId]?.goles_visitante || '',
        prediccion_lev: valor,
      },
    }))
  }

  const handleCambioTabla = (letra: string, indice: number, campo: keyof PrediccionTablaEquipo, valor: string) => {
    if (bloqueado) return
    if (campo === 'diferencia_goles') {
      if (valor !== '' && !/^-?\d{0,3}$/.test(valor)) return
    } else {
      if (valor !== '' && !/^\d{1,3}$/.test(valor)) return
    }
    setTablasPredichas((prev) => {
      const nuevaTabla = [...prev[letra]]
      nuevaTabla[indice] = { ...nuevaTabla[indice], [campo]: valor }
      return { ...prev, [letra]: nuevaTabla }
    })
  }

  const handleDragStart = (indice: number) => {
    if (bloqueado) return
    setArrastrando(indice)
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
  }

  const handleDrop = (letra: string, indiceDestino: number) => {
    if (bloqueado) return
    if (arrastrando === null) return
    setTablasPredichas((prev) => {
      const tabla = [...prev[letra]]
      const [movido] = tabla.splice(arrastrando, 1)
      tabla.splice(indiceDestino, 0, movido)
      const conNuevasPosiciones = tabla.map((eq, idx) => ({ ...eq, posicion: idx + 1 }))
      return { ...prev, [letra]: conNuevasPosiciones }
    })
    setArrastrando(null)
  }

  const iconoLEV = (lev: string): string => {
    if (lev === 'local') return '🏠'
    if (lev === 'visitante') return '✈️'
    if (lev === 'empate') return '🤝'
    return ''
  }

  const formatearFechaCorta = (fechaISO: string) => {
    const fecha = new Date(fechaISO)
    const dias = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
    const dia = dias[fecha.getDay()]
    const dd = String(fecha.getDate()).padStart(2, '0')
    const mm = String(fecha.getMonth() + 1).padStart(2, '0')
    const hh = String(fecha.getHours()).padStart(2, '0')
    const min = String(fecha.getMinutes()).padStart(2, '0')
    return `${dia} ${dd}/${mm} · ${hh}:${min}`
  }

  const formatearFechaRegistro = (fechaISO: string) => {
    const fecha = new Date(fechaISO)
    const dd = String(fecha.getDate()).padStart(2, '0')
    const mm = String(fecha.getMonth() + 1).padStart(2, '0')
    const yyyy = fecha.getFullYear()
    const hh = String(fecha.getHours()).padStart(2, '0')
    const min = String(fecha.getMinutes()).padStart(2, '0')
    return `${dd}/${mm}/${yyyy} · ${hh}:${min} hs`
  }

  const nombreEquipo = (equipoId: number, letra: string) => {
    const equipos = equiposPorGrupo[letra] || []
    const eq = equipos.find((e) => e.id === equipoId)
    return eq ? eq.nombre : '?'
  }

  const codigoEquipo = (equipoId: number, letra: string) => {
    const equipos = equiposPorGrupo[letra] || []
    const eq = equipos.find((e) => e.id === equipoId)
    return eq ? eq.codigo : '?'
  }

  const banderaEquipo = (equipoId: number, letra: string) => {
    const equipos = equiposPorGrupo[letra] || []
    const eq = equipos.find((e) => e.id === equipoId)
    return eq ? eq.bandera_emoji : null
  }

  const partidoEstaCompleto = (pred: PrediccionPartido | undefined): boolean => {
    if (!pred) return false
    return pred.goles_local !== '' && pred.goles_visitante !== '' && pred.prediccion_lev !== ''
  }

  const contarCargadas = () => {
    return Object.values(predicciones).filter(partidoEstaCompleto).length
  }

  const contarCargadasDelGrupo = (letra: string) => {
    const partidosGrupo = partidos.filter((p) => p.grupo_letra === letra)
    return partidosGrupo.filter((p) => partidoEstaCompleto(predicciones[p.id])).length
  }

  const contarSinLEV = () => {
    return Object.values(predicciones).filter(
      (p) =>
        (p.goles_local !== '' || p.goles_visitante !== '') &&
        p.prediccion_lev === ''
    ).length
  }

  const contarTablasCompletas = () => {
    let total = 0
    Object.values(tablasPredichas).forEach((tabla) => {
      tabla.forEach((eq) => {
        const tieneAlgunDato =
          eq.partidos_ganados !== '' ||
          eq.partidos_empatados !== '' ||
          eq.partidos_perdidos !== '' ||
          eq.goles_favor !== '' ||
          eq.goles_contra !== '' ||
          eq.diferencia_goles !== '' ||
          eq.puntos !== ''
        if (tieneAlgunDato) total++
      })
    })
    return total
  }

  const guardarBorrador = async () => {
    if (!usuarioId || bloqueado) return
    setGuardando(true)
    setMensaje('')

    const filasPartidos = Object.entries(predicciones)
      .filter(([, pred]) => pred.goles_local !== '' && pred.goles_visitante !== '')
      .map(([partidoId, pred]) => {
        const local = parseInt(pred.goles_local)
        const visit = parseInt(pred.goles_visitante)
        let ganador: 'local' | 'empate' | 'visitante' = 'empate'
        if (local > visit) ganador = 'local'
        else if (local < visit) ganador = 'visitante'
        return {
          usuario_id: usuarioId,
          partido_id: parseInt(partidoId),
          goles_local: local,
          goles_visitante: visit,
          ganador,
          prediccion_lev: pred.prediccion_lev === '' ? null : pred.prediccion_lev,
        }
      })

    const filasTablas: any[] = []
    Object.entries(tablasPredichas).forEach(([letra, tabla]) => {
      const grupoId = gruposIds[letra]
      if (!grupoId) return
      tabla.forEach((eq) => {
        const tieneAlgunDato =
          eq.partidos_ganados !== '' ||
          eq.partidos_empatados !== '' ||
          eq.partidos_perdidos !== '' ||
          eq.goles_favor !== '' ||
          eq.goles_contra !== '' ||
          eq.diferencia_goles !== '' ||
          eq.puntos !== ''
        if (tieneAlgunDato) {
          filasTablas.push({
            usuario_id: usuarioId,
            grupo_id: grupoId,
            equipo_id: eq.equipo_id,
            posicion: eq.posicion,
            partidos_ganados: eq.partidos_ganados === '' ? 0 : parseInt(eq.partidos_ganados),
            partidos_empatados: eq.partidos_empatados === '' ? 0 : parseInt(eq.partidos_empatados),
            partidos_perdidos: eq.partidos_perdidos === '' ? 0 : parseInt(eq.partidos_perdidos),
            goles_favor: eq.goles_favor === '' ? 0 : parseInt(eq.goles_favor),
            goles_contra: eq.goles_contra === '' ? 0 : parseInt(eq.goles_contra),
            diferencia_goles: eq.diferencia_goles === '' ? 0 : parseInt(eq.diferencia_goles),
            puntos: eq.puntos === '' ? 0 : parseInt(eq.puntos),
          })
        }
      })
    })

    if (filasPartidos.length === 0 && filasTablas.length === 0) {
      setMensaje('No hay nada cargado para guardar')
      setTipoMensaje('error')
      setGuardando(false)
      setTimeout(() => setMensaje(''), 4000)
      return
    }

    let huboError = false
    let mensajeError = ''

    if (filasPartidos.length > 0) {
      const { error } = await supabase
        .from('predicciones_partidos')
        .upsert(filasPartidos, { onConflict: 'usuario_id,partido_id' })
      if (error) {
        huboError = true
        mensajeError = 'Error en partidos: ' + error.message
      }
    }

    if (filasTablas.length > 0 && !huboError) {
      const { error } = await supabase
        .from('predicciones_grupos')
        .upsert(filasTablas, { onConflict: 'usuario_id,grupo_id,equipo_id' })
      if (error) {
        huboError = true
        mensajeError = 'Error en tablas: ' + error.message
      }
    }

    if (huboError) {
      setMensaje(mensajeError)
      setTipoMensaje('error')
    } else {
      const faltanLEV = contarSinLEV()
      let extra = ''
      if (faltanLEV > 0) {
        extra = ` · ⚠️ ${faltanLEV} partidos sin tildar L/E/V`
      }
      setMensaje(`✅ Borrador guardado · ${filasPartidos.length} partidos · ${filasTablas.length} filas de tablas${extra}`)
      setTipoMensaje('exito')
    }

    setGuardando(false)
    setTimeout(() => setMensaje(''), 5000)
  }

  const registrarPronosticos = async () => {
    if (!usuarioId || bloqueado) return

    const faltanLEV = contarSinLEV()
    if (faltanLEV > 0) {
      setMensaje(`⚠️ Te faltan tildar L/E/V en ${faltanLEV} partidos. No podés registrar hasta completar.`)
      setTipoMensaje('error')
      setRegistrando(false)
      setModalConfirm1(false)
      setModalConfirm2(false)
      setTimeout(() => setMensaje(''), 6000)
      return
    }

    setRegistrando(true)
    setMensaje('')

    // PASO 1: Guardar todo lo cargado primero
    await guardarBorrador()

    // PASO 2: Contar cuántos partidos y tablas tiene
    const partidosCargados = contarCargadas()
    const tablasCargadas = contarTablasCompletas()

    // PASO 3: Generar ID público único (PWC-2026-XXX)
    // Buscamos el número más alto existente y sumamos 1 (evita colisiones por COUNT)
    const { data: ultimoRegistro } = await supabase
      .from('registros_pronosticos')
      .select('id_publico')
      .eq('fase', 1)
      .order('id_publico', { ascending: false })
      .limit(1)
      .maybeSingle()

    const ultimoNumero = ultimoRegistro
      ? parseInt(ultimoRegistro.id_publico.split('-')[2])
      : 0
    const numero = ultimoNumero + 1
    const idPublico = `PWC-2026-${String(numero).padStart(3, '0')}`

    // PASO 4: Insertar el registro
    const { data, error } = await supabase
      .from('registros_pronosticos')
      .insert({
        usuario_id: usuarioId,
        fase: 1,
        id_publico: idPublico,
        total_partidos_predichos: partidosCargados,
        total_tablas_predichas: tablasCargadas,
      })
      .select()
      .single()

    if (error) {
      setMensaje('Error al registrar: ' + error.message)
      setTipoMensaje('error')
      setRegistrando(false)
      setModalConfirm1(false)
      setModalConfirm2(false)
      setTimeout(() => setMensaje(''), 5000)
      return
    }

    // PASO 5: Marcar al usuario como confirmado
    await supabase
      .from('usuarios')
      .update({
        predicciones_confirmadas: true,
        fecha_confirmacion: new Date().toISOString(),
      })
      .eq('id', usuarioId)

    // PASO 6: Actualizar estado local
    if (data) {
      setRegistro({
        id_publico: data.id_publico,
        fecha_registro: data.fecha_registro,
        total_partidos_predichos: data.total_partidos_predichos,
        total_tablas_predichas: data.total_tablas_predichas,
      })
    }

    setRegistrando(false)
    setModalConfirm1(false)
    setModalConfirm2(false)
    setMensaje(`🎉 ¡Pronósticos REGISTRADOS! ID: ${idPublico}`)
    setTipoMensaje('exito')
    setTimeout(() => setMensaje(''), 6000)
  }

  if (cargando) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-zinc-900 text-white">
        <p className="text-yellow-500">Cargando tus pronósticos...</p>
      </main>
    )
  }

  const cargadas = contarCargadas()
  const tablasCargadasCount = contarTablasCompletas()
  const faltanLEV = contarSinLEV()
  const partidosDelGrupo = partidos.filter((p) => p.grupo_letra === grupoActivo)
  const tablaGrupo = tablasPredichas[grupoActivo] || []

  return (
    <main className="min-h-screen bg-zinc-900 text-white pb-24">
      <header className="bg-zinc-800 border-b border-yellow-500/20 sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-4 py-3 flex justify-between items-center">
          <div>
            <p className="text-xs tracking-[0.2em] text-yellow-500">★ MIS PRONÓSTICOS ★</p>
            <h1 className="text-lg font-medium tracking-wider">Mundial 2026</h1>
          </div>
          <Link href="/dashboard" className="text-sm text-zinc-400 hover:text-yellow-500 transition">
            ← Dashboard
          </Link>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 py-4">
        {bloqueado && registro && (
          <div className="bg-green-500/10 border border-green-500/50 rounded-lg p-4 mb-4">
            <div className="flex items-start gap-3">
              <span className="text-3xl">🏆</span>
              <div className="flex-1">
                <h2 className="text-green-400 font-bold text-lg mb-1">✅ Pronósticos REGISTRADOS</h2>
                <p className="text-sm text-zinc-300 mb-2">Tus pronósticos están bloqueados y no pueden modificarse.</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-3 text-xs">
                  <div className="bg-zinc-800/50 rounded px-3 py-2">
                    <p className="text-zinc-500 uppercase tracking-wider">ID Registro</p>
                    <p className="text-yellow-500 font-bold font-mono text-base">{registro.id_publico}</p>
                  </div>
                  <div className="bg-zinc-800/50 rounded px-3 py-2">
                    <p className="text-zinc-500 uppercase tracking-wider">Fecha</p>
                    <p className="text-white text-sm">{formatearFechaRegistro(registro.fecha_registro)}</p>
                  </div>
                  <div className="bg-zinc-800/50 rounded px-3 py-2">
                    <p className="text-zinc-500 uppercase tracking-wider">Predicciones</p>
                    <p className="text-white text-sm">{registro.total_partidos_predichos} partidos · {registro.total_tablas_predichas} eq. tablas</p>
                  </div>
                </div>
                <Link href="/boleta" className="inline-block mt-3 bg-yellow-500 text-zinc-900 font-bold px-5 py-2 rounded hover:bg-yellow-400 transition text-sm">
                  🖨️ Ver mi boleta imprimible
                </Link>
              </div>
            </div>
          </div>
        )}

        <div className="bg-zinc-800 rounded-lg border border-yellow-500/20 p-3 mb-4">
          <div className="flex justify-between items-center mb-2">
            <p className="text-xs text-zinc-400 tracking-wider">PROGRESO TOTAL DE PARTIDOS</p>
            <p className="text-sm">
              <span className="text-yellow-500 font-bold">{cargadas}</span>
              <span className="text-zinc-500"> / 72</span>
            </p>
          </div>
          <div className="w-full bg-zinc-700 rounded-full h-2">
            <div className="bg-yellow-500 h-2 rounded-full transition-all" style={{ width: `${(cargadas / 72) * 100}%` }}></div>
          </div>
          {!bloqueado && faltanLEV > 0 && (
            <p className="text-[11px] text-orange-400 mt-2">
              ⚠️ Tenés {faltanLEV} {faltanLEV === 1 ? 'partido' : 'partidos'} con goles pero sin tildar L/E/V
            </p>
          )}
        </div>

        <div className="grid grid-cols-6 gap-1.5 mb-5">
          {LETRAS_GRUPOS.map((letra) => {
            const cargadasGrupo = contarCargadasDelGrupo(letra)
            const completo = cargadasGrupo === 6
            const activo = grupoActivo === letra
            return (
              <button
                key={letra}
                onClick={() => setGrupoActivo(letra)}
                className={`py-3 rounded font-bold text-lg transition relative ${
                  activo ? 'bg-yellow-500 text-zinc-900'
                  : completo ? 'bg-zinc-800 border border-green-500/50 text-green-400 hover:bg-zinc-700'
                  : 'bg-zinc-800 border border-yellow-500/20 text-yellow-500 hover:bg-zinc-700'
                }`}
              >
                {letra}
                {completo && !activo && (
                  <span className="absolute -top-1 -right-1 text-xs bg-green-500 text-zinc-900 rounded-full w-4 h-4 flex items-center justify-center">✓</span>
                )}
              </button>
            )
          })}
        </div>

        <div className={`bg-zinc-800 rounded-lg border overflow-hidden ${bloqueado ? 'border-green-500/30' : 'border-yellow-500/20'}`}>
          <div className="bg-zinc-900 px-4 py-3 border-b border-yellow-500/20 flex justify-between items-center">
            <h2 className="text-2xl font-bold text-yellow-500">Grupo {grupoActivo}</h2>
            <p className="text-sm text-zinc-400">
              <span className="text-yellow-500 font-bold">{contarCargadasDelGrupo(grupoActivo)}</span>
              <span className="text-zinc-500"> / 6 partidos</span>
            </p>
          </div>

          <div>
            {[1, 2, 3].map((numFecha) => {
              const inicio = (numFecha - 1) * 2
              const partidosFecha = partidosDelGrupo.slice(inicio, inicio + 2)
              if (partidosFecha.length === 0) return null
              return (
                <div key={numFecha}>
                  <div className="bg-zinc-900/80 px-4 py-2 border-y border-yellow-500/20 flex items-center justify-between">
                    <span className="text-xs tracking-[0.2em] text-yellow-500 font-medium">⚽ FECHA {numFecha}</span>
                    <span className="text-[10px] text-zinc-500">
                      {partidosFecha.filter((p) => partidoEstaCompleto(predicciones[p.id])).length} / 2
                    </span>
                  </div>
                  <div className="divide-y divide-zinc-700">
                    {partidosFecha.map((p) => {
                      const pred = predicciones[p.id] || { goles_local: '', goles_visitante: '', prediccion_lev: '' as const }
                      const completo = partidoEstaCompleto(pred)
                      const tieneGolesSinLEV = pred.goles_local !== '' && pred.goles_visitante !== '' && pred.prediccion_lev === ''
                      return (
                        <div key={p.id} className={`px-4 py-3 transition ${completo ? 'bg-yellow-500/5' : tieneGolesSinLEV ? 'bg-orange-500/5' : ''}`}>
                          <div className="flex justify-between items-center mb-2">
                            <span className="text-xs text-yellow-500/80 font-mono">{formatearFechaCorta(p.fecha_hora)}</span>
                            <div className="flex items-center gap-2">
                              <span className="text-lg">{iconoLEV(pred.prediccion_lev)}</span>
                              <span className="text-xs text-zinc-600">#{p.numero}</span>
                            </div>
                          </div>
                          <div className="grid grid-cols-11 items-center gap-2 mb-2">
                            <div className="col-span-4 flex items-center justify-end gap-2">
                              <div className="text-right min-w-0">
                                <p className="text-sm font-medium text-white truncate">{p.equipo_local?.nombre || '?'}</p>
                                <p className="text-[10px] text-zinc-500 font-mono">{p.equipo_local?.codigo}</p>
                              </div>
                              <Bandera codigoIso={p.equipo_local?.bandera_emoji} nombre={p.equipo_local?.nombre || ''} tamano="sm" />
                            </div>
                            <input type="text" inputMode="numeric" value={pred.goles_local} onChange={(e) => handleCambioPartido(p.id, 'goles_local', e.target.value)} disabled={bloqueado} className="col-span-1 bg-zinc-900 border border-zinc-700 rounded text-center text-xl font-bold py-1 focus:outline-none focus:border-yellow-500 transition disabled:opacity-70 disabled:cursor-not-allowed" placeholder="-" maxLength={2} />
                            <div className="col-span-1 text-center text-zinc-500 font-bold text-sm">vs</div>
                            <input type="text" inputMode="numeric" value={pred.goles_visitante} onChange={(e) => handleCambioPartido(p.id, 'goles_visitante', e.target.value)} disabled={bloqueado} className="col-span-1 bg-zinc-900 border border-zinc-700 rounded text-center text-xl font-bold py-1 focus:outline-none focus:border-yellow-500 transition disabled:opacity-70 disabled:cursor-not-allowed" placeholder="-" maxLength={2} />
                            <div className="col-span-4 flex items-center justify-start gap-2">
                              <Bandera codigoIso={p.equipo_visitante?.bandera_emoji} nombre={p.equipo_visitante?.nombre || ''} tamano="sm" />
                              <div className="text-left min-w-0">
                                <p className="text-sm font-medium text-white truncate">{p.equipo_visitante?.nombre || '?'}</p>
                                <p className="text-[10px] text-zinc-500 font-mono">{p.equipo_visitante?.codigo}</p>
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 mt-2">
                            <span className="text-[10px] uppercase tracking-wider text-zinc-500 shrink-0">¿Quién gana?</span>
                            <div className="flex gap-1.5 flex-1">
                              {([
                                { val: 'local', label: '🏠 Local', activeCls: 'bg-yellow-500/30 border-yellow-500 text-yellow-300' },
                                { val: 'empate', label: '🤝 Empate', activeCls: 'bg-yellow-500/30 border-yellow-500 text-yellow-300' },
                                { val: 'visitante', label: '✈️ Visitante', activeCls: 'bg-yellow-500/30 border-yellow-500 text-yellow-300' },
                              ] as { val: 'local' | 'empate' | 'visitante'; label: string; activeCls: string }[]).map((opt) => {
                                const activo = pred.prediccion_lev === opt.val
                                return (
                                  <button key={opt.val} type="button" onClick={() => handleCambioLEV(p.id, opt.val)} disabled={bloqueado}
                                    className={`text-[11px] px-2 py-1 rounded border transition flex-1 ${activo ? opt.activeCls : 'bg-zinc-900 border-zinc-700 text-zinc-500 hover:border-zinc-500'} disabled:opacity-60 disabled:cursor-not-allowed`}>
                                    {opt.label}
                                  </button>
                                )
                              })}
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>

          <div className="bg-zinc-900/80 px-4 py-2 border-y border-yellow-500/20 flex items-center justify-between">
            <span className="text-xs tracking-[0.2em] text-yellow-500 font-medium">📊 TABLA DE POSICIONES PREDICHA</span>
            <span className="text-[10px] text-zinc-500">{bloqueado ? 'bloqueada' : 'arrastrá para reordenar'}</span>
          </div>

          <div className="overflow-x-auto p-3">
            <table className="w-full text-sm min-w-[600px]">
              <thead>
                <tr className="text-xs text-zinc-400 uppercase tracking-wider">
                  <th className="px-2 py-2 text-left">#</th>
                  <th className="px-2 py-2 text-left">Equipo</th>
                  <th className="px-1 py-2 text-center">G</th>
                  <th className="px-1 py-2 text-center">E</th>
                  <th className="px-1 py-2 text-center">P</th>
                  <th className="px-1 py-2 text-center">GF</th>
                  <th className="px-1 py-2 text-center">GC</th>
                  <th className="px-1 py-2 text-center">DIF</th>
                  <th className="px-1 py-2 text-center text-yellow-500 font-bold">PTS</th>
                </tr>
              </thead>
              <tbody>
                {tablaGrupo.map((eq, idx) => (
                  <tr key={eq.equipo_id} draggable={!bloqueado} onDragStart={() => handleDragStart(idx)} onDragOver={handleDragOver} onDrop={() => handleDrop(grupoActivo, idx)}
                    className={`border-t border-zinc-700 transition ${bloqueado ? 'cursor-default' : 'cursor-move hover:bg-zinc-700/30'} ${arrastrando === idx ? 'opacity-50' : ''}`}>
                    <td className="px-2 py-2 text-yellow-500 font-bold">
                      <div className="flex items-center gap-1">
                        {!bloqueado && <span className="text-zinc-500 text-xs">≡</span>}
                        {idx + 1}°
                      </div>
                    </td>
                    <td className="px-2 py-2">
                      <div className="flex items-center gap-2">
                        <Bandera codigoIso={banderaEquipo(eq.equipo_id, grupoActivo)} nombre={nombreEquipo(eq.equipo_id, grupoActivo)} tamano="sm" />
                        <div className="flex flex-col min-w-0">
                          <span className="font-medium text-white text-sm truncate">{nombreEquipo(eq.equipo_id, grupoActivo)}</span>
                          <span className="text-[10px] text-zinc-500 font-mono">{codigoEquipo(eq.equipo_id, grupoActivo)}</span>
                        </div>
                      </div>
                    </td>
                    {(['partidos_ganados', 'partidos_empatados', 'partidos_perdidos', 'goles_favor', 'goles_contra', 'diferencia_goles', 'puntos'] as const).map((campo) => (
                      <td key={campo} className="px-1 py-2">
                        <input type="text" inputMode="numeric" value={eq[campo]} onChange={(e) => handleCambioTabla(grupoActivo, idx, campo, e.target.value)} disabled={bloqueado}
                          className={`w-12 bg-zinc-900 border rounded text-center py-1 focus:outline-none focus:border-yellow-500 transition disabled:opacity-70 disabled:cursor-not-allowed ${campo === 'puntos' ? 'border-yellow-500/40 font-bold text-yellow-500 w-12' : 'border-zinc-700'} ${campo === 'diferencia_goles' ? 'w-14' : ''}`}
                          placeholder="-" maxLength={campo === 'diferencia_goles' ? 4 : 2} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {!bloqueado && <p className="text-[10px] text-zinc-500 mt-2 px-1">💡 Cargá todos los valores libremente · Arrastrá las filas para reordenar</p>}
          </div>
        </div>

        <div className="flex justify-between mt-4">
          <button onClick={() => { const idx = LETRAS_GRUPOS.indexOf(grupoActivo); if (idx > 0) setGrupoActivo(LETRAS_GRUPOS[idx - 1]) }} disabled={grupoActivo === 'A'} className="text-sm text-zinc-400 hover:text-yellow-500 transition disabled:opacity-30 disabled:cursor-not-allowed">← Grupo anterior</button>
          <button onClick={() => { const idx = LETRAS_GRUPOS.indexOf(grupoActivo); if (idx < LETRAS_GRUPOS.length - 1) setGrupoActivo(LETRAS_GRUPOS[idx + 1]) }} disabled={grupoActivo === 'L'} className="text-sm text-zinc-400 hover:text-yellow-500 transition disabled:opacity-30 disabled:cursor-not-allowed">Grupo siguiente →</button>
        </div>
      </div>

      <div className="fixed bottom-0 left-0 right-0 bg-zinc-800 border-t border-yellow-500/20 z-30">
        <div className="max-w-5xl mx-auto px-4 py-3 flex justify-between items-center gap-3">
          <div className="flex-1 min-w-0">
            {mensaje && <p className={`text-sm truncate ${tipoMensaje === 'exito' ? 'text-green-400' : 'text-red-400'}`}>{mensaje}</p>}
          </div>
          {!bloqueado && (
            <>
              <button onClick={guardarBorrador} disabled={guardando || registrando} className="bg-zinc-700 text-yellow-500 border border-yellow-500/30 font-medium px-4 py-3 rounded hover:bg-zinc-600 transition disabled:opacity-50 text-sm">
                {guardando ? 'Guardando...' : '💾 Guardar borrador'}
              </button>
              <button onClick={() => setModalConfirm1(true)} disabled={guardando || registrando} className="bg-yellow-500 text-zinc-900 font-bold px-5 py-3 rounded hover:bg-yellow-400 transition disabled:opacity-50 text-sm">
                🔒 REGISTRAR
              </button>
            </>
          )}
          {bloqueado && <p className="text-sm text-green-400 font-medium">✅ Registrado · {registro?.id_publico}</p>}
        </div>
      </div>

      {modalConfirm1 && (
        <div className="fixed inset-0 bg-black/80 z-40 flex items-center justify-center p-4">
          <div className="bg-zinc-800 border border-yellow-500/30 rounded-lg max-w-md w-full p-6">
            <h3 className="text-xl font-bold text-yellow-500 mb-3">⚠️ ¿Querés REGISTRAR tus pronósticos?</h3>
            <p className="text-zinc-300 text-sm mb-4">Tenés cargados:</p>
            <ul className="text-sm text-zinc-300 space-y-1 mb-4 ml-4">
              <li>⚽ <span className="text-yellow-500 font-bold">{cargadas}</span> de 72 partidos (con L/E/V tildado)</li>
              <li>📊 <span className="text-yellow-500 font-bold">{tablasCargadasCount}</span> filas en tablas de posiciones</li>
            </ul>
            {faltanLEV > 0 && (
              <p className="text-red-400 text-xs mb-4 bg-red-500/10 border border-red-500/30 rounded p-2">
                🚫 Tenés {faltanLEV} {faltanLEV === 1 ? 'partido' : 'partidos'} con goles cargados pero SIN tildar L/E/V.
              </p>
            )}
            {cargadas < 72 && faltanLEV === 0 && (
              <p className="text-orange-400 text-xs mb-4 bg-orange-500/10 border border-orange-500/30 rounded p-2">
                ⚠️ Te faltan {72 - cargadas} partidos por cargar. Si registrás ahora, no podrás modificar nada después.
              </p>
            )}
            <div className="flex gap-2 mt-4">
              <button onClick={() => setModalConfirm1(false)} className="flex-1 bg-zinc-700 text-zinc-300 font-medium px-4 py-2 rounded hover:bg-zinc-600 transition">Cancelar</button>
              <button onClick={() => { setModalConfirm1(false); setModalConfirm2(true) }} disabled={faltanLEV > 0} className="flex-1 bg-yellow-500 text-zinc-900 font-bold px-4 py-2 rounded hover:bg-yellow-400 transition disabled:opacity-40 disabled:cursor-not-allowed">Siguiente →</button>
            </div>
          </div>
        </div>
      )}

      {modalConfirm2 && (
        <div className="fixed inset-0 bg-black/80 z-40 flex items-center justify-center p-4">
          <div className="bg-zinc-800 border border-red-500/40 rounded-lg max-w-md w-full p-6">
            <h3 className="text-xl font-bold text-red-400 mb-3">🚨 ¿Estás seguro?</h3>
            <p className="text-zinc-300 text-sm mb-2">Esta acción es <span className="text-red-400 font-bold">irreversible</span>.</p>
            <p className="text-zinc-300 text-sm mb-4">Una vez registrado:</p>
            <ul className="text-sm text-zinc-300 space-y-1 mb-4 ml-4 list-disc list-inside">
              <li>No podrás modificar ningún pronóstico</li>
              <li>Tu boleta quedará guardada con un ID único</li>
              <li>Solo el admin puede destrabarte</li>
            </ul>
            <div className="flex gap-2 mt-4">
              <button onClick={() => setModalConfirm2(false)} disabled={registrando} className="flex-1 bg-zinc-700 text-zinc-300 font-medium px-4 py-2 rounded hover:bg-zinc-600 transition disabled:opacity-50">Cancelar</button>
              <button onClick={registrarPronosticos} disabled={registrando} className="flex-1 bg-red-500 text-white font-bold px-4 py-2 rounded hover:bg-red-400 transition disabled:opacity-50">
                {registrando ? 'Registrando...' : '🔒 SÍ, REGISTRAR'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
