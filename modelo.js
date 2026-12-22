// Convenciones compartidas por el editor y la carta.
const esVideo = (nombre) => /\.(mp4|webm|mov|m4v)$/i.test(nombre)
const esFoto = (nombre) => /\.(jpe?g|webp|png|gif|avif)$/i.test(nombre)
const esAudio = (nombre) => /\.(mp3|m4a|wav|ogg|aac)$/i.test(nombre)
function ruta(nombre) {
  if (!nombre) return ''
  if (window.archivosLocales && Object.hasOwn(window.archivosLocales, nombre))
    return window.archivosLocales[nombre]
  const muestra = nombre.startsWith('muestras/')
  return (muestra ? 'muestras/' : 'recuerdos/') + encodeURIComponent(muestra ? nombre.slice(9) : nombre)
}
function campos(item) {
  return typeof item === 'string' ? { archivo: item } : item
}
function tituloPlano(c) {
  return [c.titulo, c.subtitulo].filter(Boolean).join(' ') || c.lugar || 'Recuerdo'
}
function tituloEn(el, c, salto = true) {
  el.replaceChildren()
  if (c.titulo) el.append(c.titulo)
  if (c.subtitulo) {
    if (c.titulo) el.append(salto ? document.createElement('br') : ' ')
    const it = document.createElement('em')
    it.textContent = c.subtitulo
    el.append(it)
  }
  if (!el.textContent) el.textContent = 'Recuerdo'
}
function conPunto(m) {
  return (
    !!m && Number.isFinite(m.lat) && Math.abs(m.lat) <= 90 && Number.isFinite(m.lng) && Math.abs(m.lng) <= 180
  )
}
function utilizados(datos) {
  const nombres = new Set(datos.orbita || [])
  for (const c of [datos.portada, ...datos.capitulos, datos.final]) {
    if (c.audio) nombres.add(c.audio)
    for (const f of c.multimedia || []) if (campos(f).archivo) nombres.add(campos(f).archivo)
  }
  return [...nombres]
}
