// Frases inspiradoras para la boleta del Prode Mundial 2026
// La asignación es determinística según el id_publico del participante

const FRASES = [
  // 🍀 Suerte y deseos
  '"Que la suerte te acompañe en cada gol predicho"',
  '"La fortuna favorece a los audaces... y a los que cargan a tiempo"',
  '"Que tus pronósticos sean tan certeros como un penal de Messi"',
  '"Que el viento mundialero sople a tu favor"',
  '"Suerte, intuición y un poquito de fe ⚽"',

  // 🎯 Motivacionales
  '"Los campeones se hacen, no se predicen... pero igual intentalo"',
  '"Hoy es un buen día para acertar todos los pronósticos"',
  '"Confiá en tu corazonada, casi siempre tiene razón"',
  '"El que arriesga, gana. El que duda, mira por TV"',
  '"Pronosticar es un arte, ganar es ciencia"',
  '"Soñá en grande, predecí con criterio"',

  // 🇦🇷 Humor argentino
  '"Si Diego nos vio jugar, ¿por qué no podés ver el futuro?"',
  '"Ponele toda la fe, como cuando Argentina necesita ganar por 2"',
  '"Acordate: el que se enoja, pierde. Y el que no carga a tiempo, también"',
  '"Andá tranquilo, que al final del partido nadie se acuerda de los empates predichos"',
  '"Mejor pronosticar y errar, que vivir con la duda de qué hubiera pasado"',
  '"Esta boleta vale más que un asado bien hecho"',
  '"Confiá en vos, no en los analistas de ESPN"',
  '"Pronosticar 4-0 a Argentina es de gente con fe"',
  '"El Mundial se gana cebando bien los mates"',

  // 🌟 Filosofía mundialera
  '"En el fútbol y en la vida, lo importante es no rendirse"',
  '"Cada pronóstico es una pequeña apuesta al universo"',
  '"Los milagros existen, preguntale a cualquier hincha"',
  '"El fútbol es así: redondo e impredecible"',
  '"Hoy podés ser el oráculo del grupo"',
  '"Que tus aciertos sean muchos y tus arrepentimientos pocos"',

  // 🎭 Clásicos del fútbol
  '"Hasta que el árbitro no pite el final, todo es posible"',
  '"El que no salta es de los empates"',
  '"Vamos los pibes, vamos las gurisas, vamos todos juntos"',
  '"La pelota no se mancha, los pronósticos a veces sí"',
  '"Loco, esto es el Mundial. Cualquier cosa puede pasar"',

  // 🏆 Cierre épico
  '"Que la historia te encuentre con la boleta en la mano"',
  '"Sea cual sea tu pronóstico, viviste un Mundial más"',
  '"El campeón se define en la cancha, el ganador del prode en esta hoja"',
  '"Hoy tenés un partido por delante: el de tus predicciones"',
  '"Que la gloria del Prode te espere al final del torneo"',
  '"Esta boleta es tu pasaje al podio del grupo"',

  // 💪 Estilo Multicontrol
  '"Westric y Multicontrol te desean toda la suerte del Mundial"',
  '"Que los goles caigan a favor de tus pronósticos"',
  '"Predecir es controlar el caos. Multicontrolá tus aciertos"',
  '"En el Prode como en el laburo: precisión y constancia"',

  // ☕ Cotidianas
  '"Tomate un mate, mirá la boleta, soñá un poco"',
  '"Que el café del primer partido te encuentre festejando"',
  '"Pronosticar antes del Mundial es como elegir el asado del domingo: importa"',
  '"Hoy escribiste tu predicción. Mañana, la historia"',

  // 🎲 Suerte y azar
  '"El azar es solo lógica que no entendemos"',
  '"A veces ganar es una cuestión de tiempo y paciencia"',
  '"Si lo escribiste, lo soñaste. Si lo soñaste, puede pasar"',
  '"El Mundial es de los que se animan a predecir"',

  // 🌍 Mundialeras 2026
  '"Tres países, un torneo, una boleta: la tuya"',
  '"Norteamérica te espera con 48 selecciones y mil emociones"',
  '"Del primer pitazo al gol del campeón, esta boleta te acompaña"',
  '"Que cada partido te dé una alegría más"',

  // 💯 Para el final
  '"Buena suerte, crack. Que tus pronósticos hagan historia"',
  '"Sea cual sea el resultado, ya sos parte del Prode 2026"',
  '"Acertar o no, lo importante es haber jugado"',
  '"Que el Mundial te encuentre festejando, en la cancha o en el ranking"',
  '"Tu boleta. Tu Mundial. Tu momento"',
]

/**
 * Devuelve una frase determinística para un participante según su id_publico.
 * Misma persona = misma frase siempre.
 */
export function obtenerFrasePorIdPublico(idPublico: string): string {
  if (!idPublico) return FRASES[0]

  // Convertir el id_publico en un número usando suma de char codes
  let suma = 0
  for (let i = 0; i < idPublico.length; i++) {
    suma += idPublico.charCodeAt(i)
  }

  const indice = suma % FRASES.length
  return FRASES[indice]
}