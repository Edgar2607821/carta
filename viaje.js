'use strict'
const $ = (selector) => document.querySelector(selector)
const clamp = (n) => Math.max(0, Math.min(1, n))
const mix = (a, b, p) => a + (b - a) * p
const ease = (n) => {
  const x = clamp(n)
  return x * x * (3 - 2 * x)
}
const ramp = (a, b, x) => ease((x - a) / (b - a))
const pad = (n) => String(n).padStart(2, '0')
const localVideos = new Set(
  Object.entries(window.archivosLocales || {})
    .filter(([name]) => esVideo(name))
    .map(([, url]) => url),
)
const videoFile = (f) => esVideo(f) || localVideos.has(f)
const motion = matchMedia('(prefers-reduced-motion: reduce)')
const mobile = matchMedia('(max-width:760px) and (orientation:portrait), (max-aspect-ratio:4/5)')
const stage = $('#stage'),
  cover = $('#cover'),
  letter = $('#letter'),
  ending = $('#ending'),
  town = $('#location')
const menu = $('#index'),
  viewer = $('#zoom'),
  hint = $('#hint'),
  bar = $('#bar')
const datos = window.historia
const scenes = [datos.portada, ...datos.capitulos, datos.final]
const ultimo = scenes.length - 1
document.title = tituloPlano(datos.portada) + ' · ' + datos.destinataria
$('.recipient').textContent = datos.destinataria
$('.date').textContent = datos.fecha
$('#count').textContent = pad(scenes.length)
const tonos = [
  [255, 174, 139],
  [255, 179, 124],
  [240, 85, 92],
  [141, 174, 255],
  [138, 240, 198],
  [255, 161, 99],
  [255, 192, 122],
  [255, 154, 117],
]
const colors = scenes.map((_, i) => tonos[i % tonos.length])
const respaldo = 'muestras/1470252649378-9c29740c9fa8.jpg'
const fallback = (i) =>
  ruta((scenes[i].multimedia || []).map(campos).find((m) => esFoto(m.archivo))?.archivo || respaldo)
const elegidas = datos.orbita?.length ? datos.orbita : utilizados(datos).filter(esFoto)
const covers = elegidas.filter(esFoto).slice(0, 8).map(ruta)
const timeline = [],
  start = [],
  frames = []
let pathLength = 0
function append(kind, chapter, gap, extra = {}) {
  pathLength += gap
  const node = { kind, chapter, pos: pathLength, ...extra }
  if (start[chapter] === undefined) start[chapter] = pathLength
  timeline.push(node)
  return node
}
append('cover', 0, 0)
let previous = null
for (let i = 1; i <= ultimo; i++) {
  const c = scenes[i]
  if (conPunto(c.mapa)) {
    const punto = {
      coords: [c.mapa.lng, c.mapa.lat],
      nombre: c.mapa.nombre || c.lugar || tituloPlano(c),
      direccion: c.mapa.direccion || '',
    }
    append('map', i, previous ? 1.79 : 1.52, { punto, previous })
    previous = punto
  }
  const medios = c.multimedia?.length
    ? c.multimedia.map(campos)
    : i === ultimo && !c.mapa
      ? []
      : [{ archivo: respaldo }]
  medios.forEach((m, j) => {
    const frame = append('frame', i, j ? 0.86 : c.mapa ? 1.14 : 1.46, {
      src: ruta(m.archivo || respaldo),
      num: frames.length,
      mediaInfo: m,
      orden: j + 1,
      cantidad: medios.length,
      note: m.nota || m.dedicatoria ? [m.nota || '', m.dedicatoria || ''] : null,
    })
    frames.push(frame)
  })
}
append('end', ultimo, 1.48)
const total = pathLength
// Cada canción comienza en su capítulo y se hereda hasta que aparece otra.
// El índice y el desplazamiento hacia atrás usan el mismo recorrido.
const tracks = []
for (const c of scenes) tracks.push(c.audio || tracks.at(-1) || '')
const song = $('#song')
let audio = $('#audio')
let reserve = new Audio()
audio.after(reserve)
let songFile = ''
let chapterIndex = 0
let musicEnabled = true
let musicState = 'idle'
let changeId = 0
let fadeId = 0

// Solo estos dos MP3 tienen silencios medidos. Si se sustituye un archivo
// por otro de distinta duración se reproduce entero, sin modificarlo.
const cuts = new Map([
  ['alive.mp3', { duration: 88.55, start: 0, end: 88.12 }],
  ['Vagon Chicano - Necesidad.mp3', { duration: 255.79, start: 3.94, end: 246.78 }],
])
for (const player of [audio, reserve]) {
  player.loop = true
  player.preload = 'auto'
  player.onloadedmetadata = () => {
    const cut = cuts.get(player.dataset.track)
    player.cut = cut && Math.abs(player.duration - cut.duration) < 0.4 ? cut : null
    if (player.cut?.start) player.currentTime = player.cut.start
  }
  player.ontimeupdate = () => {
    const cut = player.cut
    if (cut && !player.paused && !player.seeking && player.currentTime >= cut.end)
      player.currentTime = cut.start
  }
  player.onpause = () => {
    if (player === audio && player.paused && musicState === 'playing') {
      cancelAnimationFrame(fadeId)
      reserve.pause()
      musicLabel('paused')
    }
  }
}

// Algunos navegadores móviles solo permiten controlar el volumen del sistema.
reserve.volume = 0.5
const canMix = reserve.volume === 0.5
reserve.volume = 1
function musicLabel(state) {
  musicState = state
  const labels = {
    loading: 'Cargando música…', playing: 'Ⅱ  Pausar', paused: '▷  Escuchar',
    blocked: 'Toca para activar sonido', error: 'Reintentar música',
  }
  song.hidden = !songFile
  song.textContent = labels[state] || ''
  song.setAttribute('aria-pressed', String(state === 'playing'))
}
// Una copia en memoria permite saltar la introducción silenciosa incluso
// en servidores que no aceptan peticiones parciales del archivo.
const readyTracks = new Map()
function loadSong(player, name) {
  if (player.dataset.track === name && !player.error) return
  player.cut = null
  player.dataset.track = name
  player.src = readyTracks.get(name) || ruta(name)
}
async function prepareNext() {
  const next = tracks.slice(chapterIndex + 1).find((name) => name && name !== songFile)
  if (!next || (reserve.dataset.track === next && !reserve.error)) return
  const id = changeId
  if (cuts.get(next)?.start && /^https?:$/.test(location.protocol) && !readyTracks.has(next)) {
    try {
      const response = await fetch(ruta(next))
      if (response.ok) {
        const blob = await response.blob()
        if (!readyTracks.has(next)) readyTracks.set(next, URL.createObjectURL(blob))
      }
    } catch {
      // La carga nativa de audio sigue disponible si la precarga no funciona.
    }
  }
  if (id === changeId) loadSong(reserve, next)
}
function finishChange() {
  fadeId = 0
  reserve.pause()
  audio.volume = 1
  prepareNext()
}
function blendSongs() {
  let begin = null
  const from = audio.volume
  const previous = reserve.volume
  function step(now) {
    // Si llegó antes de terminar la precarga, mantener la primera canción
    // durante el silencio inicial de la segunda.
    if (begin === null && audio.cut?.start && audio.currentTime < audio.cut.start - 0.02) {
      fadeId = requestAnimationFrame(step)
      return
    }
    if (begin === null) begin = now
    const t = ease((now - begin) / 1500)
    audio.volume = mix(from, 1, t)
    reserve.volume = previous * (1 - t)
    if (t < 1) fadeId = requestAnimationFrame(step)
    else finishChange()
  }
  fadeId = requestAnimationFrame(step)
}
async function startMusic(allowBlend = true) {
  const id = ++changeId
  cancelAnimationFrame(fadeId)
  if (!musicEnabled || !songFile) {
    audio.pause()
    reserve.pause()
    musicLabel('paused')
    return
  }
  const blend = allowBlend && canMix && !audio.paused && audio.dataset.track !== songFile
  const player = blend ? reserve : audio
  if (blend) {
    if (player.paused) player.volume = 0
  } else {
    reserve.pause()
    audio.volume = 1
  }
  loadSong(player, songFile)
  musicLabel('loading')
  try {
    // Invocar play dentro del gesto, sin esperar a que termine la descarga.
    await player.play()
  } catch (error) {
    if (id !== changeId) return
    // Safari puede haber autorizado solo el primer elemento de audio.
    if (blend && error.name === 'NotAllowedError') return startMusic(false)
    musicLabel(error.name === 'NotAllowedError' ? 'blocked' : 'error')
    return
  }
  if (id !== changeId) return
  musicLabel('playing')
  if (blend) {
    // La anterior sigue sonando hasta que la nueva está lista.
    ;[audio, reserve] = [reserve, audio]
    reserve.removeAttribute('id')
    audio.id = 'audio'
    blendSongs()
  } else finishChange()
}
function chooseAudio(i) {
  chapterIndex = i
  if (tracks[i] === songFile) return
  songFile = tracks[i]
  startMusic()
}
function unlockMusic(event) {
  if (musicState !== 'blocked' || !musicEnabled || song.contains(event.target)) return
  if (event.type === 'keydown' && (event.repeat || event.metaKey || event.ctrlKey || event.altKey)) return
  startMusic()
}
for (const gesture of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) {
  document.addEventListener(gesture, unlockMusic, { capture: true, passive: true })
}
song.onclick = () => {
  musicEnabled = musicState !== 'playing' && musicState !== 'loading'
  startMusic()
}

const reduced = () => motion.matches
let w = 0,
  h = 0,
  phone = false,
  maxScroll = 1,
  raf = 0,
  t0 = 0,
  last = 0,
  position = 0,
  target = 0
let mx = 0,
  my = 0,
  dx = 0,
  dy = 0,
  active = -1,
  lastLayout = -1,
  requiresPaint = true
const worldElement = $('#gl'),
  flat = $('#flat')
let flatType = -1
let world
function fallbackMode() {
  world = null
  worldElement.style.display = 'none'
  flat.style.display = 'block'
  flatType = -1
  wake()
}
try {
  world = createWorld(worldElement, wake)
  worldElement.querySelector('canvas').addEventListener('webglcontextlost', fallbackMode)
} catch (err) {
  fallbackMode()
}

function textAt(el, i, override = {}) {
  const base = scenes[i]
  el.querySelector('.eyebrow').textContent = override.lugar || base.lugar
  tituloEn(el.querySelector('h1,h2'), override.titulo || override.subtitulo ? override : base)
  el.querySelector('p').textContent = override.texto || base.texto
}
textAt(cover, 0)
textAt(ending, ultimo)
const floaters = covers.map((src, i) => {
  const layer = document.createElement('div')
  layer.className = 'float'
  const img = new Image()
  img.alt = ''
  img.src = src
  img.onerror = () => {
    img.onerror = null
    img.src = respaldo
  }
  layer.append(img)
  $('#drift').append(layer)
  return layer
})
const grain = document.createElement('canvas')
grain.width = grain.height = 160
const ctx = grain.getContext('2d')
const noise = ctx.createImageData(160, 160)
for (let i = 0; i < noise.data.length; i += 4) {
  const g = Math.random() * 255
  noise.data.set([g, g, g, 255], i)
}
ctx.putImageData(noise, 0, 0)
$('#grain').style.backgroundImage = 'url(' + grain.toDataURL() + ')'

// Los destinos del índice usan las mismas posiciones que el desplazamiento nativo.
function seek(point) {
  window.scrollTo({ top: (maxScroll * point) / total, behavior: reduced() ? 'instant' : 'smooth' })
}
scenes.forEach((row, i) => {
  const b = document.createElement('button')
  const n = document.createElement('small'),
    label = document.createElement('span')
  n.textContent = pad(i + 1)
  tituloEn(label, row, false)
  b.append(n, label)
  b.onclick = () => {
    menu.close()
    seek(start[i])
  }
  $('nav').append(b)
})
$('#home').onclick = () => seek(0)
$('#menu').onclick = () => menu.showModal()
document.querySelectorAll('dialog .close').forEach((b) => (b.onclick = () => b.closest('dialog').close()))
viewer.onclose = () => {
  $('#full video')?.pause()
  $('#full').replaceChildren()
  wake()
}
menu.onclose = wake
$('#full').onclick = (e) => {
  if (e.target.id === 'full') viewer.close()
}
function getMedia(src, chapter, full = false) {
  const video = videoFile(src),
    el = video ? document.createElement('video') : new Image()
  if (video) {
    el.playsInline = true
    // Los controles del video permiten activar su audio de forma independiente.
    el.muted = !full || musicState === 'playing' || musicState === 'loading'
    el.controls = full
    el.preload = full ? 'auto' : 'metadata'
    el.poster = fallback(chapter)
    el.loop = !full
  } else el.alt = 'Recuerdo de Edgar y Mariana · ' + scenes[chapter].lugar
  el.onerror = () => {
    if (full) {
      $('#full').textContent = 'No se pudo abrir este recuerdo.'
      return
    }
    el.onerror = null
    if (!video) el.src = respaldo
  }
  el.addEventListener(video ? 'loadedmetadata' : 'load', wake, { once: true })
  el.src = src
  return el
}
function openMedia(item) {
  const el = getMedia(item.src, item.chapter, true)
  $('#full').replaceChildren(el)
  viewer.showModal()
  if (videoFile(item.src)) el.play().catch(() => {})
}
function frameFor(item) {
  if (item.el) return item.el
  const el = document.createElement('button')
  el.type = 'button'
  el.className = 'film'
  el.ariaLabel =
    (videoFile(item.src) ? 'Ver video' : 'Ampliar fotografía') + ' · ' + scenes[item.chapter].lugar
  el.onclick = () => openMedia(item)
  const media = getMedia(item.src, item.chapter)
  media.style.objectPosition = (item.mediaInfo.x ?? 50) + '% ' + (item.mediaInfo.y ?? 50) + '%'
  el.append(media)
  if (videoFile(item.src)) {
    const mark = document.createElement('span')
    mark.className = 'play'
    mark.textContent = '▷'
    el.append(mark)
  }
  $('#carousel').append(el)
  item.el = el
  item.media = media
  return el
}
function release(item) {
  if (!item.el) return
  item.playing = false
  if (videoFile(item.src)) {
    item.media.pause()
    item.media.removeAttribute('src')
    item.media.load()
  }
  item.el.remove()
  item.el = item.media = null
}

function locate(x) {
  let first = 0,
    last = timeline.length - 1
  while (last - first > 1) {
    const mid = (first + last) >> 1
    if (timeline[mid].pos <= x) first = mid
    else last = mid
  }
  const a = timeline[first],
    b = timeline[last],
    u = clamp((x - a.pos) / (b.pos - a.pos))
  return { a, b, u, index: first + (u >= 0.5 ? 1 : 0), nearest: u >= 0.5 ? b : a }
}
hint.onclick = () => {
  const idx = locate(position).index
  seek(timeline[idx + 1]?.pos ?? 0)
}
addEventListener('keydown', (e) => {
  if (viewer.open || menu.open || e.ctrlKey || e.metaKey || e.altKey) return
  if (['ArrowRight', 'ArrowLeft', 'PageDown', 'PageUp'].includes(e.key)) {
    e.preventDefault()
    const forward = ['PageDown', 'ArrowRight'].includes(e.key)
    const step = forward
      ? timeline.find((n) => n.pos > target + 0.04)
      : [...timeline].reverse().find((n) => n.pos < target - 0.04)
    if (step) seek(step.pos)
  }
})
let fitted = 0,
  coverScale = 1,
  endingScale = 1
function fitLetter() {
  letter.style.top = ''
  letter.style.transform = ''
  const maxH = h * (phone ? 0.69 : 0.69)
  fitted = Math.min(1, maxH / Math.max(letter.offsetHeight, 1))
  if (phone) letter.style.top = Math.min(0.475 * h, h * 0.895 - letter.offsetHeight * fitted) + 'px'
  letter.style.transformOrigin = phone ? 'top left' : 'bottom left'
}
function setText(node, index) {
  if (active === index && lastLayout === w) return
  const i = node.chapter
  const changedChapter = active !== -1 && timeline[active].chapter !== i
  const swappedNote = node.note && active !== -1 && index !== active
  active = index
  if (lastLayout !== w) {
    coverScale = Math.min(1, (h * 0.71) / Math.max(1, cover.offsetHeight))
    endingScale = Math.min(1, (h * 0.71) / Math.max(1, ending.offsetHeight))
  }
  lastLayout = w
  $('#now').textContent = pad(i + 1)
  for (let j = 0; j < scenes.length; j++) $('nav').children[j].setAttribute('aria-current', String(j === i))
  const end = node.kind === 'end'
  hint.classList.toggle('last', end)
  hint.classList.toggle('first', node.kind === 'cover')
  const next = timeline[index + 1]
  const chapter = scenes[i]
  chooseAudio(i)
  const sameChapter = next?.chapter === i
  let action = chapter.accion || 'Continuar'
  if (node.kind === 'map') action = tituloPlano(chapter)
  else if (next?.kind === 'end') action = 'Terminar la carta'
  else if (sameChapter && next?.kind === 'frame')
    action = next.note?.[0] || 'Siguiente · ' + node.orden + ' / ' + node.cantidad
  else if (chapter.siguiente && chapter.siguiente !== scenes[next?.chapter]?.id)
    action = next?.punto?.nombre || 'Continuar'
  $('#hint span').textContent = action
  hint.ariaLabel = end ? 'Volver al principio' : 'Desplazar al siguiente recuerdo'
  if (node.kind === 'frame') {
    textAt(letter, i, node.mediaInfo)
    const memo = $('#memo')
    memo.hidden = !node.note
    if (node.note) {
      memo.querySelector('strong').textContent = node.note[0]
      memo.querySelector('p').textContent = node.note[1]
    }
    fitLetter()
    if (!reduced() && (changedChapter || swappedNote)) {
      const block = changedChapter ? letter : $('#memo')
      block.animate(
        [
          { opacity: 0, translate: '0 16px' },
          { opacity: 1, translate: '0 0' },
        ],
        { duration: 360, easing: 'cubic-bezier(.2,.62,.28,1)' },
      )
    }
  }
  if (node.kind === 'map') {
    $('#town').textContent = node.punto.nombre
    $('#address').textContent = node.punto.direccion
  }
  for (const box of [letter, cover, ending, town])
    box.setAttribute(
      'aria-hidden',
      String(box !== { cover, frame: letter, map: town, end: ending }[node.kind]),
    )
}
function fade(el, opacity) {
  el.style.opacity = clamp(opacity).toFixed(3)
}
function orbit(t, progress, exit, final) {
  const layer = $('#drift')
  if (progress < 0.002) {
    layer.hidden = true
    return
  }
  layer.hidden = false
  fade(layer, progress)
  const layout = phone
    ? [
        [0.055, 0.235, 0.265, 1.2, 38, -9],
        [0.81, 0.17, 0.27, 1.52, -34, 9],
        [0.87, 0.78, 0.32, 1.22, -41, -7],
        [0.13, 0.845, 0.29, 1.64, 34, 7],
        [0.36, 0.135, 0.15, 1.35, 21, 2],
        [1.02, 0.345, 0.17, 0.9, -25, 7],
        [0.55, 0.865, 0.16, 1.38, -22, -6],
        [-0.07, 0.7, 0.21, 1.52, 31, 8],
      ]
    : [
        [0.086, 0.4, 0.2, 1.26, 44, -8],
        [0.834, 0.224, 0.157, 1.48, -32, 9],
        [0.937, 0.6, 0.207, 1.33, -41, 6],
        [0.196, 0.804, 0.174, 1.55, 32, 9],
        [0.264, 0.189, 0.099, 1.5, 23, -7],
        [0.74, 0.807, 0.113, 1.26, -34, -9],
        [0.98, 0.103, 0.085, 1.44, -33, -7],
        [0.0, 0.69, 0.102, 1.38, 31, 6],
      ]
  floaters.forEach((el, k) => {
    const [x, y, size, ratio, ry, rz] = layout[k]
    const width = Math.min(w * size, h * size * (phone ? 0.54 : 1.75))
    const height = width / ratio
    const near = (width / w) * 4 + 0.18,
      angle = t * 0.32 + 1.3 * k
    const X = (x - 0.5) * w * (1 + exit * 0.7) + Math.sin(angle) * w * 0.014 + mx * near * 16
    const Y = (y - 0.5) * h * (1 + exit * 0.35) + Math.cos(angle) * h * 0.018 + my * near * 12
    const z = exit * 400 * near
    el.style.width = width + 'px'
    el.style.height = height + 'px'
    el.style.transform =
      'translate3d(' +
      (w * 0.5 + X - width / 2) +
      'px,' +
      (h * 0.5 + Y - height / 2) +
      'px,' +
      z +
      'px) rotateZ(' +
      (rz + Math.cos(angle) * 3 + exit * rz * 2) +
      'deg) rotateY(' +
      (ry + mx * 6 + Math.sin(angle) * 5) +
      'deg)'
    fade(el, (0.52 + near * 0.4) * (1 - final * 0.24))
  })
}
// Galería espacial. Se conservan solo los medios cercanos a la cámara.
let mounted = new Set()
function carousel(a, b, u, amount, t, nearest) {
  const gallery = $('#carousel')
  if (amount < 0.001) {
    gallery.hidden = true
    mounted.forEach(release)
    mounted.clear()
    return
  }
  gallery.hidden = false
  const center = a.kind === 'frame' ? a : b
  const move = reduced() ? (u < 0.5 ? 0 : 1) : mix(u, ease(u), 0.74)
  const continuous = a.kind === 'frame' && b.kind === 'frame'
  const part = continuous ? move : 0
  const angle = center.num + part
  const leaving = (a.kind === 'frame' ? 1 : -1) * (1 - amount)
  const visible = new Set()
  const W = phone ? w * 0.805 : Math.min(0.596 * w, h * 1.16)
  const H = phone ? Math.min(0.405 * h, w * 0.89) : Math.min(0.62 * h, W * 0.82)
  const Y = phone ? h * 0.332 : h * 0.434
  const reach = phone ? 0.985 : 1.09
  for (let j = Math.floor(angle) - 2; j <= Math.ceil(angle) + 2; j++) {
    const it = frames[j]
    if (!it || Math.abs(j - angle) > 1.85) continue
    const distance = j - angle,
      far = Math.abs(distance)
    const el = frameFor(it)
    visible.add(it)
    const live = it === nearest && amount > 0.78
    el.classList.toggle('live', live)
    el.inert = !live
    if (videoFile(it.src)) {
      if (live && !viewer.open && !menu.open && !reduced()) {
        if (!it.playing) {
          it.playing = true
          it.media.play().catch(() => {})
        }
      } else if (it.playing) {
        it.playing = false
        it.media.pause()
      }
    }
    const n = reduced() ? 0 : 1
    const phase = t * 0.36 + j * 1.894
    const tangent = distance * reach
    const aspect =
      (it.media.naturalWidth || it.media.videoWidth || 1) /
      (it.media.naturalHeight || it.media.videoHeight || 1)
    const completo =
      it.mediaInfo.ajuste === 'completa' ||
      (!it.mediaInfo.ajuste && !it.mediaInfo.archivo?.startsWith('muestras/'))
    const height = completo ? Math.min(H, W / aspect) : H
    const width = completo ? Math.min(H * aspect, W) : W
    const X =
      W * (Math.sin(Math.min(1.32, Math.abs(tangent))) * Math.sign(tangent) * 1.065 - 0.24 * leaving) +
      n * mx * 10
    const lift = n * (Math.sin(phase) * h * 0.008 + my * 6)
    const y = Y + lift - distance * 0.045 * h - 0.1 * leaving * h
    const z = -Math.min(1, far * far) * (phone ? 210 : 350) - far * 46 + leaving * (phone ? 280 : 470)
    const ry = -distance * (phone ? 56 : 54) + n * (Math.sin(phase) * 4 + mx * 6) + leaving * 17
    const rz = -distance * 5.8 + n * Math.cos(phase) * 1.4 - leaving * 6
    el.style.width = width + 'px'
    el.style.height = height + 'px'
    el.style.transform =
      'translate3d(' +
      (w * 0.5 + X - width / 2) +
      'px,' +
      (y - height / 2) +
      'px,' +
      z +
      'px) rotateY(' +
      ry +
      'deg) rotateX(' +
      n * (my * -4 + Math.cos(phase) * 2) +
      'deg) rotateZ(' +
      rz +
      'deg)'
    it.media.style.transform = completo
      ? 'none'
      : 'scale(' + (1.06 + far * 0.06) + ') translate3d(' + -distance * 3 + '%,0,0)'
    fade(el, amount * (1 - ramp(0.1, 1.95, far)))
  }
  mounted.forEach((it) => {
    if (!visible.has(it)) {
      release(it)
      it.playing = false
    }
  })
  mounted = visible
}
// Proyección de puntos sobre la misma esfera y con la misma cámara que en universo.js.
// La curva ilustra el viaje entre los centros de las ciudades, no las carreteras.
const lineCanvas = $('#trail'),
  pen = lineCanvas.getContext('2d')
function project([longitude, latitude], s) {
  const deg = Math.PI / 180,
    L = latitude * deg,
    A = s.lat * deg,
    D = (longitude - s.lon) * deg
  const z = Math.sin(L) * Math.sin(A) + Math.cos(L) * Math.cos(A) * Math.cos(D)
  const factor = (h * 0.5) / (Math.tan((43 * Math.PI) / 360) * (s.distance - z))
  return [
    w * 0.5 + Math.cos(L) * Math.sin(D) * factor,
    h * 0.5 - (Math.sin(L) * Math.cos(A) - Math.cos(L) * Math.sin(A) * Math.cos(D) + s.y) * factor,
  ]
}
function trail(s, q, opacity) {
  if (opacity < 0.002) {
    lineCanvas.hidden = true
    return
  }
  lineCanvas.hidden = false
  const ratio = Math.min(devicePixelRatio || 1, 2)
  if (lineCanvas.width !== Math.round(w * ratio) || lineCanvas.height !== Math.round(h * ratio)) {
    lineCanvas.width = Math.round(w * ratio)
    lineCanvas.height = Math.round(h * ratio)
    pen.setTransform(ratio, 0, 0, ratio, 0, 0)
  }
  pen.clearRect(0, 0, w, h)
  fade(lineCanvas, opacity)
  const [x, y] = project(s.from, s),
    [X, Y] = project(s.to, s)
  const arch = Math.min(w * 0.24, Math.hypot(X - x, Y - y) * 0.37)
  const gold = '#ffb899'
  function dot(a, b, r) {
    pen.beginPath()
    pen.arc(a, b, r, 0, Math.PI * 2)
    pen.fillStyle = gold
    pen.fill()
  }
  pen.shadowColor = '#13090a'
  pen.shadowBlur = 8
  pen.strokeStyle = gold
  pen.lineWidth = 1.7
  pen.lineCap = 'round'
  pen.beginPath()
  pen.moveTo(x, y)
  let endX = x,
    endY = y
  for (let p = 1; p <= 66; p++) {
    const f = (q * p) / 66
    endX = mix(x, X, f) + Math.sin(Math.PI * f) * arch
    endY = mix(y, Y, ease(f))
    pen.lineTo(endX, endY)
  }
  pen.stroke()
  dot(x, y, 4)
  dot(endX, endY, 4)
  pen.font = '600 12px Manrope'
  pen.textAlign = 'right'
  pen.fillStyle = '#fff7f1'
  if (Math.hypot(X - x, Y - y) > 90 && y > h * 0.1 && y < h * 0.9) {
    pen.textAlign = x < w * 0.45 ? 'left' : 'right'
    pen.fillText(s.origin, x + (x < w * 0.45 ? 14 : -14), y + 4, Math.min(w * 0.32, 142))
  }
}

function paint(t) {
  const { a, b, u, index, nearest } = locate(position)
  const still = reduced()
  const weight = still ? ramp(0.37, 0.63, u) : ramp(0.16, 0.84, u)
  const mixKind = (kind) => mix(+(a.kind === kind), +(b.kind === kind), weight)
  const head = mixKind('cover'),
    end = mixKind('end'),
    photos = mixKind('frame')
  const initial = a.kind === 'cover'
  const mapA = a.kind === 'map',
    mapB = b.kind === 'map'
  const mapNode = mapA ? a : mapB ? b : null
  const relative = mapA ? u : 1 - u
  const endPoint = mapNode?.punto.coords || [-99.01093, 21.99631]
  const from = mapNode?.previous?.coords || endPoint
  const deltaLon = ((from[0] - endPoint[0] + 540) % 360) - 180
  const deltaLat = from[1] - endPoint[1]
  const degrees = Math.hypot(deltaLat, deltaLon * Math.cos((endPoint[1] * Math.PI) / 180))
  // Para puntos muy próximos, se muestra un único pin sin superponer dos nombres.
  const route = !!mapNode?.previous && degrees > 0.12
  const earth =
    initial && !mapNode ? 1 - photos - end * 0.55 : initial ? 1 : Math.max(1 - photos - end, end * 0.45)
  const zoom = !mapNode
    ? 0
    : still
      ? +(relative < 0.5)
      : route && !mapA
        ? ramp(0.03, 0.58, u)
        : 1 - ramp(0.2, initial ? 1 : 0.89, relative)
  const pin = route && !mapA ? ramp(0.79, 0.94, u) : mapNode ? 1 - ramp(0.18, 0.43, relative) : 0
  const radius = Math.min(w * (phone ? 0.97 : 0.85), h * (phone ? 0.73 : 0.85))
  const base = Math.sqrt(1 + Math.pow(h / (radius * Math.tan((43 * Math.PI) / 360)), 2))
  const flight = route && !mapA && !still ? 1 - ramp(0.5, 0.91, u) : 0
  const regional = Math.abs(endPoint[0] + 99) < 6 && Math.abs(endPoint[1] - 22) < 4.5
  const closest = regional ? (phone ? 0.059 : 0.048) : 0.37
  const spread = Math.min(2.4, 0.068 * Math.max(Math.abs(deltaLat), (Math.abs(deltaLon) * h) / w))
  const altitude = Math.exp(
    mix(
      Math.log(base - 1),
      Math.log(closest + (route ? Math.max(0, spread - closest) * ramp(0, 0.55, flight) : 0)),
      zoom,
    ),
  )
  const lat = mix(19.7 + 0.8 * my, endPoint[1] + flight * deltaLat, zoom)
  const lon = mix(-85 + Math.sin(t * 0.078) * 7 + mx * 4, endPoint[0] + flight * deltaLon, zoom)
  const shift = u < 0.5 ? -u : 1 - u
  const glow = colors[a.chapter].map((v, k) => mix(v, colors[b.chapter][k], weight) / 255)
  const progress = position / total
  const state = {
    mx,
    my,
    clock: t,
    from,
    to: endPoint,
    origin: mapNode?.previous?.nombre,
    show: earth,
    zoom,
    lat,
    lon,
    head,
    photos,
    phase: position,
    slide: progress * 8,
    nearMap: ramp(0.43, 0.87, zoom),
    distance: 1 + altitude,
    y: mix(0.012, 0, zoom),
    stars: (1 - zoom) * (0.76 + 0.24 * photos),
    flow: (1 - zoom) * (0.76 + photos * 0.62),
    tint: glow,
  }
  if (world) world.paint(state)
  else {
    const which = zoom > 0.55 && regional ? 2 : 0
    if (which !== flatType) {
      flatType = which
      flat.style.backgroundImage = 'url(' + mapas[which] + ')'
    }
    if (which === 2) {
      const scale = Math.max(w / 16, h / 12) * mix(1, 3, zoom)
      flat.style.backgroundSize = 16 * scale + 'px ' + 12 * scale + 'px'
      flat.style.backgroundPosition =
        w / 2 - (107 + lon) * scale + 'px ' + (h / 2 - (28 - lat) * scale) + 'px'
      flat.style.clipPath = 'none'
    } else {
      flat.style.backgroundPosition = '15% 35%'
      flat.style.backgroundSize = 'cover'
      if (zoom > 0.55) {
        const scale = Math.max(w / 70, h / 45)
        flat.style.backgroundSize = 360 * scale + 'px ' + 180 * scale + 'px'
        flat.style.backgroundPosition =
          w / 2 - (180 + lon) * scale + 'px ' + (h / 2 - (90 - lat) * scale) + 'px'
      }
      flat.style.clipPath = 'circle(' + radius * (0.5 + zoom) + 'px at center)'
    }
    fade(flat, earth * (which === 2 ? 0.73 : 0.37))
  }
  town.classList.toggle('south', route && deltaLat >= 0)
  trail(state, 1 - flight, route && world ? (mapA ? 1 - ramp(0.17, 0.43, u) : ramp(0.5, 0.62, u)) : 0)
  $('#ambience').style.backgroundColor = 'rgb(' + glow.map((v) => Math.round(v * 36)).join(',') + ')'
  setText(nearest, index)

  const endReveal = b.kind === 'end' ? ramp(0.12, 0.98, u) : 0
  let orbitExit = initial ? ramp(0.0, 0.59, u) : 1 - endReveal
  orbit(t, Math.max(still ? head : initial ? 1 - ramp(0.08, 0.54, u) : 0, end), still ? 0 : orbitExit, end)
  carousel(a, b, u, photos, t, nearest)
  fade(cover, initial ? 1 - ramp(0.055, 0.41, u) : 0)
  cover.style.transform = 'translateY(-50%) scale(' + coverScale * (1 + (still ? 0 : 0.36 * u)) + ')'
  fade(ending, endReveal)
  ending.style.transform =
    'translateY(-50%) scale(' + endingScale * (still ? 1 : 0.85 + 0.15 * endReveal) + ')'
  const same = a.kind === 'frame' && b.kind === 'frame' && a.chapter === b.chapter
  const textOpacity = same ? 1 : 1 - ramp(0.32, 0.5, Math.abs(shift))
  const inside = a.kind === 'frame' && b.kind === 'frame'
  fade(letter, nearest.kind === 'frame' ? (inside ? 1 - 0.38 * (1 - textOpacity) : textOpacity) : 0)
  if (nearest.kind === 'frame') {
    const translate = still || same ? 0 : shift * h * 0.054
    letter.style.transform = 'translateY(' + translate + 'px) scale(' + fitted + ')'
    fade($('#memo'), 1)
  }
  fade(town, pin)
  town.style.transform = 'translate(-50%,-100%) scale(' + (still ? 1 : 0.85 + 0.15 * pin) + ')'
  fade($('#veil'), 0.31 + 0.69 * photos + 0.44 * pin)
  fade(hint, 0.4 + 0.6 * textOpacity)
  $('#measure i').style.transform = 'scaleX(' + (0.04 + 0.96 * progress) + ')'
  bar.style.transform = 'scaleX(' + progress + ')'
}
function wake() {
  requiresPaint = true
  if (!raf) raf = requestAnimationFrame(tick)
}
function tick(time) {
  raf = 0
  const dt = Math.min(90, time - (last || time - 16))
  last = time
  if (!t0) t0 = time
  const n = reduced() ? 1 : 1 - Math.exp(-dt / 81)
  position = mix(position, target, n)
  if (Math.abs(position - target) < 0.0005) position = target
  mx = mix(mx, dx, n * 0.65)
  my = mix(my, dy, n * 0.65)
  const paused = viewer.open || menu.open
  if (requiresPaint || !paused) paint(reduced() ? 0 : (time - t0) / 1000)
  requiresPaint = false
  const stopped =
    position === target &&
    timeline[active]?.kind === 'map' &&
    Math.abs(position - timeline[active].pos) < 0.16
  if (!paused && !stopped && !reduced() && !document.hidden) raf = requestAnimationFrame(tick)
}
function onScroll() {
  target = clamp(scrollY / maxScroll) * total
  if (reduced()) position = target
  wake()
}
function resize() {
  const prev = maxScroll,
    oldW = w
  w = stage.clientWidth
  h = stage.clientHeight
  phone = mobile.matches
  if (world) world.resize(w, h)
  const oldFraction = clamp(scrollY / prev)
  $('#path').style.height = Math.round(total * Math.max(440, Math.min(1040, h * 0.92))) + innerHeight + 'px'
  maxScroll = Math.max(1, document.documentElement.scrollHeight - innerHeight)
  if (oldW && Math.abs(prev - maxScroll) > 1) scrollTo(0, oldFraction * maxScroll)
  lastLayout = -1
  onScroll()
  if (!oldW) position = target
}
addEventListener('scroll', onScroll, { passive: true })
addEventListener('resize', resize)
addEventListener('pageshow', onScroll)
addEventListener(
  'pointermove',
  (e) => {
    if (e.pointerType === 'touch' || reduced()) return
    dx = (2 * e.clientX) / w - 1
    dy = (2 * e.clientY) / h - 1
  },
  { passive: true },
)
addEventListener('blur', () => {
  dx = dy = 0
})
document.addEventListener('visibilitychange', wake)
motion.addEventListener('change', () => {
  dx = dy = 0
  resize()
})
document.fonts.ready.then(() => {
  lastLayout = -1
  wake()
})
resize()
