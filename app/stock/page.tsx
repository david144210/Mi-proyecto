'use client'

import { useEffect, useMemo, useState, type MouseEvent, type TouchEvent } from 'react'
import { supabase } from '../../lib/supabase'

const BUCKET_FOTOS = 'stock-fotos'
const FONDO_VIDEO_URL = '/fondo.mp4'

// ── Utilidades ───────────────────────────────────────────────────────────
const hoyLocal = () => new Date().toLocaleDateString('en-CA') // YYYY-MM-DD en hora local

const fmtBs = (n: number) =>
  `Bs ${Number(n).toLocaleString('es-BO', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`

// Una oferta está vigente si tiene precio y no venció
const ofertaActiva = (s: any) =>
  Number(s?.precio_oferta) > 0 && (!s?.oferta_hasta || s.oferta_hasta >= hoyLocal())

// Color de muestra a partir del nombre (solo decorativo)
const COLORES_CSS: [RegExp, string][] = [
  [/negr|black/i, '#111827'], [/blanc|white/i, '#f8fafc'], [/gris|plom|grey|gray/i, '#9ca3af'],
  [/roble|madera|nogal|caf|marr|wengu|chocolate|cedro/i, '#92400e'], [/azul/i, '#2563eb'],
  [/rojo/i, '#dc2626'], [/verde/i, '#15803d'], [/amarill/i, '#eab308'], [/beige|crema|marfil/i, '#e7d9b9'],
  [/naranja/i, '#f97316'], [/rosa/i, '#ec4899'], [/morado|violeta/i, '#7c3aed'],
]
const colorCss = (texto: string) => COLORES_CSS.find(([re]) => re.test(texto))?.[1] || '#64748b'

// Reduce las fotos del celular antes de subirlas (máx. 1400px, JPEG)
const comprimirImagen = (file: File, maxLado = 1400, calidad = 0.82): Promise<Blob> =>
  new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      const escala = Math.min(1, maxLado / Math.max(img.width, img.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(img.width * escala)
      canvas.height = Math.round(img.height * escala)
      canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height)
      canvas.toBlob(b => {
        URL.revokeObjectURL(url)
        b ? resolve(b) : reject(new Error('No se pudo procesar la imagen'))
      }, 'image/jpeg', calidad)
    }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Imagen no válida')) }
    img.src = url
  })

export default function GestionStockPro() {
  const [usuario, setUsuario] = useState<any>(null)
  const [stock, setStock] = useState<any[]>([])
  const [productos, setProductos] = useState<any[]>([])
  const [sucursales, setSucursales] = useState<any[]>([])
  const [ventasPendientes, setVentasPendientes] = useState<any[]>([])
  const [productosEnVenta, setProductosEnVenta] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [puedeEditar, setPuedeEditar] = useState(false)
  const [puedeVerMinimo, setPuedeVerMinimo] = useState(false)

  // Rotación 3D interactiva por tarjeta de sucursal
  const [tiltPorSucursal, setTiltPorSucursal] = useState<Record<number, { rx: number; ry: number }>>({})

  // Catálogos para mostrar colores, fotos y precios
  const [variantes, setVariantes] = useState<any[]>([])
  const [colores, setColores] = useState<any[]>([])
  const [melaminas, setMelaminas] = useState<any[]>([])
  const [fotosPorStock, setFotosPorStock] = useState<Record<number, any[]>>({})
  const [preciosMinimos, setPreciosMinimos] = useState<Record<string, number>>({})
  const [esquemaNuevo, setEsquemaNuevo] = useState(true)   // ofertas en stock_productos
  const [fotosDisponibles, setFotosDisponibles] = useState(true) // tabla stock_fotos

  // Búsqueda / filtro del catálogo de stock
  const [busqueda, setBusqueda] = useState('')
  const [soloOfertas, setSoloOfertas] = useState(false)
  // null = mostrando el selector de tiendas (nunca mezclamos todo el stock junto)
  const [sucursalActiva, setSucursalActiva] = useState<number | null>(null)

  // Ficha del producto (detalle con colores, fotos y precio)
  const [fichaCodigo, setFichaCodigo] = useState<string | null>(null)
  const [fichaStockId, setFichaStockId] = useState<number | null>(null)
  const [fotoIdx, setFotoIdx] = useState(0)
  const [subiendoFotos, setSubiendoFotos] = useState(false)

  // Oferta
  const [ofertaModal, setOfertaModal] = useState<{ stockId: number } | null>(null)
  const [ofertaPrecio, setOfertaPrecio] = useState('')
  const [ofertaMotivo, setOfertaMotivo] = useState('')
  const [ofertaHasta, setOfertaHasta] = useState('')
  const [guardandoOferta, setGuardandoOferta] = useState(false)

  // Movimientos de stock
  const [modalAbierto, setModalAbierto] = useState(false)
  const [tipoOperacion, setTipoOperacion] = useState<'entrada' | 'salida' | 'ajuste'>('entrada')
  const [productoSeleccionado, setProductoSeleccionado] = useState('')
  const [colorElegido, setColorElegido] = useState('') // '' = sin elegir, 'none' = sin color, o id de variante
  const [sucursalSeleccionada, setSucursalSeleccionada] = useState<number | ''>('')
  const [cantidadNueva, setCantidadNueva] = useState(0)
  const [codigoVenta, setCodigoVenta] = useState('')
  const [procesando, setProcesando] = useState(false)

  useEffect(() => {
    const init = async () => {
      try {
        const carnet = localStorage.getItem('carnet')
        if (!carnet) { window.location.replace('/'); return }
        const { data: userData } = await supabase.from('personal').select('*, cargos(*)').eq('carnet', carnet).eq('estado', true).single()
        if (!userData) { window.location.replace('/'); return }
        setUsuario(userData)
        // Admin, o el permiso específico de tienda: cualquiera de los dos habilita edición.
        const editor = userData?.cargos?.es_admin === true || userData?.cargos?.puede_editar_tienda === true
        if (editor) setPuedeEditar(true)
        const verMinimo = userData?.cargos?.es_admin === true || userData?.cargos?.puede_ver_precio_minimo === true
        setPuedeVerMinimo(verMinimo)
        await Promise.all([
          loadProductos(), loadSucursales(), loadStock(), loadVentasPendientes(),
          loadCatalogosColor(), loadFotos(), editor && verMinimo ? loadPreciosMinimos() : Promise.resolve(),
        ])
      } catch (e) { console.error(e) } finally { setLoading(false) }
    }
    init()
  }, [])

  const loadProductos = async () => {
    const { data } = await supabase.from('productos').select('codigo, nombre, foto_url').order('nombre')
    setProductos(data || [])
  }

  const loadSucursales = async () => {
    const { data } = await supabase.from('sucursales').select('*').order('nombre')
    setSucursales(data || [])
  }

  // Stock por tienda, producto y color (variante). Las columnas de oferta son nuevas:
  // si todavía no se corrió el SQL, se carga igual sin ellas.
  const loadStock = async () => {
    const base = 'id, cantidad, stock_minimo, producto_codigo, sucursal_id, variante_id, productos(nombre, foto_url, precio_tienda, categoria, medidas), sucursales(nombre)'
    let res: any = await supabase.from('stock_productos').select(base + ', precio_oferta, oferta_motivo, oferta_hasta')
    if (res.error && (res.error.code === '42703' || (res.error.message || '').includes('precio_oferta'))) {
      setEsquemaNuevo(false)
      res = await supabase.from('stock_productos').select(base)
    } else if (!res.error) {
      setEsquemaNuevo(true)
    }
    if (res.error) console.error('No se pudo cargar el stock:', res.error.message)
    const datos = res.data || []
    setStock(datos)
    return datos
  }

  const loadCatalogosColor = async () => {
    const [v, c, m] = await Promise.all([
      supabase.from('producto_variantes').select('id, codigo_producto, nombre_variante, codigo_color, codigo_melamina, activo'),
      supabase.from('colores').select('codigo_color, detalle'),
      supabase.from('melaminas').select('codigo_melamina, detalle'),
    ])
    setVariantes(v.data || [])
    setColores(c.data || [])
    setMelaminas(m.data || [])
  }

  const loadFotos = async () => {
    const { data, error } = await supabase.from('stock_fotos').select('id, stock_id, url, ruta, orden').order('orden')
    if (error) { setFotosDisponibles(false); return }
    setFotosDisponibles(true)
    const mapa: Record<number, any[]> = {}
    ;(data || []).forEach(f => { (mapa[f.stock_id] = mapa[f.stock_id] || []).push(f) })
    setFotosPorStock(mapa)
  }

  // Solo para avisar al editor si una oferta queda por debajo del mínimo; nunca se muestra al público
  const loadPreciosMinimos = async () => {
    const { data } = await supabase.from('productos').select('codigo, precio_minimo')
    const mapa: Record<string, number> = {}
    ;(data || []).forEach(p => { if (p.precio_minimo != null) mapa[p.codigo] = Number(p.precio_minimo) })
    setPreciosMinimos(mapa)
  }

  // --- FUNCIÓN CORREGIDA CON FALLBACK ---
  const loadVentasPendientes = async () => {
    try {
      const { data, error } = await supabase
        .from('ventas')
        .select(`
          cod_venta, 
          destino, 
          cod_cliente,
          clientes(nombre)
        `)
        .eq('estado', 4)
        .order('cod_venta', { ascending: false })

      if (error) {
        console.warn("Falla JOIN clientes, cargando solo ventas...", error)
        const { data: simpleData } = await supabase
          .from('ventas')
          .select('cod_venta, destino, cod_cliente')
          .eq('estado', 4)
          .order('cod_venta', { ascending: false })

        setVentasPendientes(simpleData || [])
      } else {
        setVentasPendientes(data || [])
      }
    } catch (err) {
      console.error("Error crítico en ventas:", err)
    }
  }

  const cargarProductosDeVenta = async (codVenta: string) => {
    setCodigoVenta(codVenta)
    if (!codVenta) { setProductosEnVenta([]); return; }
    const { data } = await supabase
      .from('detalle_venta')
      .select('cod_producto, cantidad, productos(nombre)')
      .eq('cod_venta', Number(codVenta))
    setProductosEnVenta(data || [])
  }

  // ── Colores (a partir de la variante del stock) ───────────────────────────
  const etiquetaColor = (varianteId: number | null | undefined): string => {
    if (!varianteId) return 'Sin color definido'
    const v = variantes.find(x => x.id === varianteId)
    if (!v) return 'Sin color definido'
    const estructura = colores.find(c => c.codigo_color === v.codigo_color)?.detalle
    const mel = melaminas.find(m => m.codigo_melamina === v.codigo_melamina)?.detalle
    const partes = [estructura, mel ? `Melamina ${mel}` : null].filter(Boolean)
    return partes.length > 0 ? partes.join(' · ') : v.nombre_variante
  }

  // ── Rotación 3D tipo celular para botones de tienda ──────────────────────
  const actualizarRotacion3D = (id: number, clientX: number, clientY: number, rect: DOMRect) => {
    const px = (clientX - rect.left) / rect.width - 0.5
    const py = (clientY - rect.top) / rect.height - 0.5
    const ry = Number((px * 22).toFixed(2))
    const rx = Number((-py * 22).toFixed(2))
    setTiltPorSucursal(prev => ({ ...prev, [id]: { rx, ry } }))
  }

  const handleMouseMoveTienda = (id: number, e: MouseEvent<HTMLButtonElement>) => {
    actualizarRotacion3D(id, e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
  }

  const handleTouchMoveTienda = (id: number, e: TouchEvent<HTMLButtonElement>) => {
    const touch = e.touches[0]
    if (!touch) return
    actualizarRotacion3D(id, touch.clientX, touch.clientY, e.currentTarget.getBoundingClientRect())
  }

  const resetRotacion3D = (id: number) => {
    setTiltPorSucursal(prev => ({ ...prev, [id]: { rx: 0, ry: 0 } }))
  }

  // ── Movimientos de stock ──────────────────────────────────────────────────
  const abrirSalidaProducto = (item: any) => {
    if (!puedeEditar) return
    setTipoOperacion('salida')
    setProductoSeleccionado(item.producto_codigo)
    setColorElegido(item.variante_id ? String(item.variante_id) : 'none')
    setSucursalSeleccionada(item.sucursal_id)
    setModalAbierto(true)
    loadVentasPendientes()
  }

  const abrirEntrada = (codigoProducto: string, varianteId: number | null) => {
    setTipoOperacion('entrada')
    setProductoSeleccionado(codigoProducto)
    setColorElegido(varianteId ? String(varianteId) : '')
    setSucursalSeleccionada(sucursalActiva ?? '')
    setModalAbierto(true)
  }

  // Opciones del selector de color del modal: al ingresar, las variantes del producto;
  // al sacar, los colores que realmente hay en esa tienda.
  const opcionesColor = (): { valor: string; texto: string }[] => {
    if (!productoSeleccionado) return []
    if (tipoOperacion === 'entrada') {
      return [
        ...variantes
          .filter(v => v.codigo_producto === productoSeleccionado && v.activo !== false)
          .map(v => ({ valor: String(v.id), texto: `${etiquetaColor(v.id)} — ${v.nombre_variante}` })),
        { valor: 'none', texto: 'Sin color definido' },
      ]
    }
    return stock
      .filter(s => s.producto_codigo === productoSeleccionado && s.sucursal_id === Number(sucursalSeleccionada) && s.cantidad > 0)
      .map(s => ({ valor: s.variante_id ? String(s.variante_id) : 'none', texto: `${etiquetaColor(s.variante_id)} (${s.cantidad})` }))
  }

  const procesarStock = async () => {
    if (!productoSeleccionado || !sucursalSeleccionada || cantidadNueva <= 0) return alert('Campos incompletos')
    const opciones = opcionesColor()
    const colorFinal = colorElegido || (opciones.length === 1 ? opciones[0].valor : '')
    if (!colorFinal) {
      return alert(tipoOperacion === 'entrada' ? 'Elige el color / variante' : 'No hay stock de este producto en la tienda elegida')
    }
    const varianteId = colorFinal === 'none' ? null : Number(colorFinal)

    setProcesando(true)
    try {
      const itemStock = stock.find(s =>
        s.producto_codigo === productoSeleccionado &&
        s.sucursal_id === Number(sucursalSeleccionada) &&
        (s.variante_id ?? null) === varianteId)
      if (tipoOperacion !== 'entrada' && (!itemStock || itemStock.cantidad < cantidadNueva)) { alert('Sin stock suficiente'); setProcesando(false); return }

      const factor = tipoOperacion === 'entrada' ? 1 : -1
      const nuevaCant = (itemStock?.cantidad || 0) + (cantidadNueva * factor)

      const { error: errStock } = itemStock
        ? await supabase.from('stock_productos').update({ cantidad: nuevaCant }).eq('id', itemStock.id)
        : await supabase.from('stock_productos').insert({ producto_codigo: productoSeleccionado, sucursal_id: Number(sucursalSeleccionada), variante_id: varianteId, cantidad: cantidadNueva })
      if (errStock) {
        alert('No se pudo guardar el stock: ' + errStock.message + (errStock.message.includes('duplicate') ? '\n\nFalta correr el SQL de la tienda para permitir varios colores por producto.' : ''))
        setProcesando(false)
        return
      }

      await supabase.from('movimientos_stock').insert({
        producto_codigo: productoSeleccionado,
        variante_id: varianteId,
        sucursal_id: Number(sucursalSeleccionada),
        cantidad: cantidadNueva * factor,
        tipo_movimiento: tipoOperacion === 'entrada' ? 'entrada' : (tipoOperacion === 'salida' ? 'baja_venta' : 'ajuste'),
        cod_venta: tipoOperacion === 'salida' ? Number(codigoVenta) : null,
        usuario_id: usuario.id
      })

      cerrarModal()
      const stockActualizado = await loadStock()
      if (fichaStockId) {
        const actualizado = stockActualizado.find((s: any) => s.id === fichaStockId)
        if (!actualizado || actualizado.cantidad <= 0) {
          const siguiente = stockActualizado.find(
            (s: any) => s.producto_codigo === fichaCodigo && s.sucursal_id === sucursalActiva && s.cantidad > 0
          )
          if (siguiente) {
            setFichaStockId(siguiente.id)
            setFotoIdx(0)
          } else {
            setFichaCodigo(null)
            setFichaStockId(null)
          }
        }
      }
    } catch (e) {
      alert('Error de red')
    } finally {
      setProcesando(false)
    }
  }

  const cerrarModal = () => {
    setModalAbierto(false)
    setProductoSeleccionado('')
    setColorElegido('')
    setSucursalSeleccionada('')
    setCantidadNueva(0)
    setCodigoVenta('')
    setProductosEnVenta([])
  }

  // ── Ofertas ───────────────────────────────────────────────────────────────
  const abrirOferta = (item: any) => {
    setOfertaModal({ stockId: item.id })
    setOfertaPrecio(item.precio_oferta ? String(item.precio_oferta) : '')
    setOfertaMotivo(item.oferta_motivo || '')
    setOfertaHasta(item.oferta_hasta || '')
  }

  const guardarOferta = async (quitar = false) => {
    if (!ofertaModal) return
    const item = stock.find(s => s.id === ofertaModal.stockId)
    const catalogo = Number(item?.productos?.precio_tienda) || 0
    const precio = Number(ofertaPrecio)

    if (!quitar) {
      if (!(precio > 0)) return alert('Escribe el precio de oferta')
      if (catalogo > 0 && precio >= catalogo) return alert(`El precio de oferta debe ser menor al de catálogo (${fmtBs(catalogo)})`)
      const minimo = preciosMinimos[item?.producto_codigo]
      if (minimo && precio < minimo && !confirm(`El precio de oferta (${fmtBs(precio)}) queda por debajo del precio mínimo (${fmtBs(minimo)}). ¿Guardar de todas formas?`)) return
    }

    setGuardandoOferta(true)
    const { error } = await supabase.from('stock_productos').update(
      quitar
        ? { precio_oferta: null, oferta_motivo: null, oferta_hasta: null }
        : { precio_oferta: precio, oferta_motivo: ofertaMotivo.trim() || null, oferta_hasta: ofertaHasta || null }
    ).eq('id', ofertaModal.stockId)
    setGuardandoOferta(false)
    if (error) return alert('No se pudo guardar la oferta: ' + error.message)
    setOfertaModal(null)
    loadStock()
  }

  // ── Fotos reales del producto en venta ────────────────────────────────────
  const subirFotos = async (stockId: number, archivos: FileList | null) => {
    if (!archivos || archivos.length === 0) return
    setSubiendoFotos(true)
    try {
      const existentes = fotosPorStock[stockId]?.length || 0
      let i = 0
      for (const archivo of Array.from(archivos)) {
        const blob = await comprimirImagen(archivo)
        const ruta = `${stockId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`
        const { error: errSubida } = await supabase.storage.from(BUCKET_FOTOS).upload(ruta, blob, { contentType: 'image/jpeg' })
        if (errSubida) throw errSubida
        const url = supabase.storage.from(BUCKET_FOTOS).getPublicUrl(ruta).data.publicUrl
        const { error: errFila } = await supabase.from('stock_fotos').insert({ stock_id: stockId, url, ruta, orden: existentes + i })
        if (errFila) throw errFila
        i++
      }
      await loadFotos()
    } catch (err: any) {
      console.error(err)
      alert('No se pudo subir la foto: ' + (err?.message || 'revisa la consola.'))
    } finally {
      setSubiendoFotos(false)
    }
  }

  const borrarFoto = async (foto: any) => {
    if (!confirm('¿Eliminar esta foto?')) return
    await supabase.storage.from(BUCKET_FOTOS).remove([foto.ruta])
    await supabase.from('stock_fotos').delete().eq('id', foto.id)
    setFotoIdx(0)
    loadFotos()
  }

  // ── Datos derivados ───────────────────────────────────────────────────────
  // Estadísticas por tienda: solo productos con cantidad > 0
  const statsPorSucursal = useMemo(() => {
    const mapa = new Map<number, { productos: Set<string>; bajoMinimo: number; ofertas: number }>()
    stock.forEach(item => {
      if (item.cantidad <= 0) return
      const actual = mapa.get(item.sucursal_id) || { productos: new Set<string>(), bajoMinimo: 0, ofertas: 0 }
      actual.productos.add(item.producto_codigo)
      if (item.stock_minimo != null && item.cantidad <= item.stock_minimo) actual.bajoMinimo += 1
      if (ofertaActiva(item)) actual.ofertas += 1
      mapa.set(item.sucursal_id, actual)
    })
    return mapa
  }, [stock])

  const sucursalSeleccionadaInfo = sucursales.find(s => s.id === sucursalActiva)

  // Un grupo por producto de la tienda activa, mostrando únicamente colores con cantidad > 0
  const gruposTienda = useMemo(() => {
    if (!sucursalActiva) return []
    const mapa = new Map<string, any>()
    stock.filter(s => s.sucursal_id === sucursalActiva && s.cantidad > 0).forEach(s => {
      const g = mapa.get(s.producto_codigo) || { codigo: s.producto_codigo, producto: s.productos, items: [] as any[] }
      g.items.push(s)
      mapa.set(s.producto_codigo, g)
    })
    return [...mapa.values()].sort((a, b) => (a.producto?.nombre || '').localeCompare(b.producto?.nombre || ''))
  }, [stock, sucursalActiva])

  // Precio a mostrar de un lote de stock: oferta vigente o catálogo
  const precioDe = (item: any) => {
    const catalogo = Number(item.productos?.precio_tienda) || 0
    const enOferta = ofertaActiva(item)
    const final = enOferta ? Number(item.precio_oferta) : catalogo
    const descuento = enOferta && catalogo > 0 ? Math.round((1 - final / catalogo) * 100) : 0
    return { catalogo, final, enOferta, descuento }
  }

  const gruposFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    return gruposTienda.filter(g => {
      if (soloOfertas && !g.items.some((i: any) => ofertaActiva(i))) return false
      if (!q) return true
      return (
        (g.producto?.nombre || '').toLowerCase().includes(q) ||
        (g.producto?.categoria || '').toLowerCase().includes(q) ||
        g.items.some((i: any) => etiquetaColor(i.variante_id).toLowerCase().includes(q))
      )
    })
  }, [gruposTienda, busqueda, soloOfertas, variantes, colores, melaminas])

  // Ficha abierta
  const grupoFicha = gruposTienda.find(g => g.codigo === fichaCodigo) || null
  const itemFicha = grupoFicha ? (grupoFicha.items.find((i: any) => i.id === fichaStockId) || grupoFicha.items[0]) : null
  const fotosFicha: any[] = itemFicha ? (fotosPorStock[itemFicha.id] || []) : []

  const abrirFicha = (grupo: any) => {
    setFichaCodigo(grupo.codigo)
    setFichaStockId(grupo.items[0].id)
    setFotoIdx(0)
  }

  if (loading) {
    return (
      <div className="relative min-h-screen flex items-center justify-center font-sans text-[#0B1E36] overflow-hidden">
        <video
          src={FONDO_VIDEO_URL}
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          className="fixed inset-0 w-full h-full object-cover pointer-events-none z-0"
        />
        <div className="relative z-10 bg-white/90 backdrop-blur-xs border border-[#C5A059]/50 rounded-3xl px-7 py-5 shadow-lg text-center">
          <div className="text-sm font-black uppercase tracking-wider text-[#991b1b]">🎄 Catálogo Navideño</div>
          <p className="text-xs font-semibold text-[#0B1E36] mt-1">Cargando muebles disponibles...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="relative min-h-screen text-[#0B1E36] pb-16 font-sans overflow-x-hidden">
      {/* Video de fondo en bucle sin velo blanco */}
      <video
        src={FONDO_VIDEO_URL}
        autoPlay
        loop
        muted
        playsInline
        preload="auto"
        className="fixed inset-0 w-full h-full object-cover pointer-events-none z-0"
      />

      <style>{`
        @keyframes flotarTienda {
          0%, 100% {
            translate: 0 0px;
          }
          50% {
            translate: 0 -7px;
          }
        }
        .boton-flotante-3d {
          animation: flotarTienda 3.4s ease-in-out infinite;
          transform-style: preserve-3d;
          will-change: transform, translate;
        }
      `}</style>

      <div className="relative z-10 max-w-4xl mx-auto px-4 sm:px-8 pt-6 sm:pt-10 pb-16">

        {/* ENCABEZADO */}
        <div className="bg-white/90 backdrop-blur-xs border border-[#C5A059]/45 rounded-3xl px-4 sm:px-6 py-4 shadow-[0_10px_28px_rgba(11,30,54,0.12)] mb-6">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <span className="text-[10px] font-black uppercase tracking-widest text-[#15803d]">
                ✨ Muebless is Better
              </span>
              <h1 className="text-base sm:text-xl font-black uppercase tracking-tight text-[#0B1E36]">
                Catálogo de Stock en Tienda
              </h1>
              <p className="text-[11px] text-slate-600 font-medium mt-0.5">
                {usuario?.nombre}
                {puedeEditar && (
                  <span className="text-[#15803d] font-black ml-2">· EDICIÓN ACTIVA</span>
                )}
              </p>
            </div>
            <a
              href="/sistema"
              className="bg-[#0B1E36] hover:bg-[#15345e] text-[#f5d076] rounded-xl px-3.5 py-2 text-xs font-bold shadow-xs transition-colors"
            >
              ← Sistema
            </a>
          </div>
        </div>

        {puedeEditar && (!esquemaNuevo || !fotosDisponibles) && (
          <div className="mb-4 text-xs text-amber-900 bg-amber-50/95 border border-amber-300 rounded-2xl p-3 shadow-xs">
            Falta correr el SQL de la tienda en Supabase ({!esquemaNuevo ? 'ofertas' : ''}{!esquemaNuevo && !fotosDisponibles ? ' y ' : ''}{!fotosDisponibles ? 'fotos reales' : ''}).
            Mientras tanto esas funciones no están disponibles.
          </div>
        )}

        {sucursalActiva === null ? (
          <>
            {/* ── PASO 1: BOTONES 3D FLOTANTES Y ROTATIVOS DE TIENDAS ── */}
            <div className="text-center mb-5">
              <span className="inline-block bg-white/90 text-[#991b1b] border border-[#C5A059]/40 rounded-full px-4 py-1 text-[11px] font-black uppercase tracking-wider shadow-2xs">
                🎄 Selecciona una tienda
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5" style={{ perspective: '900px' }}>
              {sucursales.map((s, idx) => {
                const info = statsPorSucursal.get(s.id) || { productos: new Set<string>(), bajoMinimo: 0, ofertas: 0 }
                const total = info.productos.size
                const esAcentoRojo = idx % 2 === 1
                const tilt = tiltPorSucursal[s.id] || { rx: 0, ry: 0 }

                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => { setSucursalActiva(s.id); setBusqueda(''); setSoloOfertas(false) }}
                    onMouseMove={(e) => handleMouseMoveTienda(s.id, e)}
                    onMouseLeave={() => resetRotacion3D(s.id)}
                    onTouchMove={(e) => handleTouchMoveTienda(s.id, e)}
                    onTouchEnd={() => resetRotacion3D(s.id)}
                    style={{
                      animationDelay: `${idx * 0.45}s`,
                      transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) scale(${tilt.rx !== 0 || tilt.ry !== 0 ? 1.03 : 1})`,
                      transition: 'transform 140ms ease-out, box-shadow 140ms ease-out',
                    }}
                    className={`boton-flotante-3d group relative text-left rounded-3xl p-5 select-none cursor-pointer border-b-[6px] active:border-b-[2px] ring-1 ring-inset ${
                      esAcentoRojo
                        ? 'bg-gradient-to-b from-white/95 via-[#fffaf8]/95 to-[#fdecec]/95 border-[#7f1d1d] ring-white/80 shadow-[0_16px_28px_rgba(127,29,29,0.22)]'
                        : 'bg-gradient-to-b from-white/95 via-[#fcfdfb]/95 to-[#eaf6ee]/95 border-[#14532d] ring-white/80 shadow-[0_16px_28px_rgba(20,83,45,0.20)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3" style={{ transform: 'translateZ(18px)' }}>
                      <div>
                        <span className={`inline-block text-[10px] font-black uppercase tracking-widest px-2.5 py-0.5 rounded-full mb-1.5 ${
                          esAcentoRojo ? 'bg-[#991b1b] text-white' : 'bg-[#15803d] text-white'
                        }`}>
                          Sucursal 3D
                        </span>
                        <h2 className="font-black text-[#0B1E36] text-lg sm:text-xl uppercase tracking-tight leading-none">
                          🏬 {s.nombre}
                        </h2>
                        <p className="text-xs sm:text-sm text-slate-700 font-bold mt-2">
                          {total} mueble{total !== 1 ? 's' : ''} disponible{total !== 1 ? 's' : ''}
                        </p>
                      </div>

                      <div
                        style={{ transform: 'translateZ(26px)' }}
                        className={`w-12 h-12 rounded-2xl flex items-center justify-center text-xl font-black shrink-0 border-b-4 transition-transform duration-300 group-hover:rotate-12 ${
                          esAcentoRojo
                            ? 'bg-gradient-to-b from-[#dc2626] to-[#991b1b] text-white border-[#5c1212] shadow-md'
                            : 'bg-gradient-to-b from-[#16a34a] to-[#15803d] text-white border-[#0c3d1e] shadow-md'
                        }`}
                      >
                        →
                      </div>
                    </div>

                    <div className="mt-3.5 flex flex-wrap gap-2" style={{ transform: 'translateZ(12px)' }}>
                      {info.ofertas > 0 && (
                        <span className="inline-block text-[10px] font-black text-[#991b1b] bg-white/95 border border-red-200 rounded-full px-3 py-1 shadow-2xs">
                          🎁 {info.ofertas} en oferta
                        </span>
                      )}
                      {puedeEditar && info.bajoMinimo > 0 && (
                        <span className="inline-block text-[10px] font-bold text-amber-900 bg-amber-100/95 border border-amber-300 rounded-full px-3 py-1">
                          ⚠️ {info.bajoMinimo} bajo mínimo
                        </span>
                      )}
                    </div>
                  </button>
                )
              })}
            </div>
          </>
        ) : (
          <>
            {/* ── PASO 2: CATÁLOGO DINÁMICO DE LA TIENDA ELEGIDA ── */}
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <button
                type="button"
                onClick={() => { setSucursalActiva(null); setBusqueda(''); setSoloOfertas(false); setFichaCodigo(null) }}
                className="text-xs font-black text-[#0B1E36] hover:text-[#991b1b] bg-white/90 border border-[#0B1E36]/20 border-b-4 active:border-b-1 rounded-xl px-3.5 py-2 transition-all"
              >
                ← Todas las tiendas
              </button>

              {puedeEditar && (
                <button
                  type="button"
                  onClick={() => { setTipoOperacion('entrada'); setProductoSeleccionado(''); setColorElegido(''); setSucursalSeleccionada(sucursalActiva); setModalAbierto(true) }}
                  className="bg-gradient-to-b from-[#e5c275] to-[#C5A059] text-[#0B1E36] border-b-4 border-[#8a6b2f] active:border-b-1 px-4 py-2 rounded-xl font-black text-xs uppercase shadow-sm transition-all"
                >
                  ➕ Agregar Stock
                </button>
              )}
            </div>

            <div className="bg-white/90 backdrop-blur-xs border border-[#C5A059]/40 rounded-2xl px-4 py-3 mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-1 shadow-xs">
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-[#15803d]">
                  🎄 Disponible en tienda
                </span>
                <h2 className="text-base sm:text-xl font-black uppercase text-[#0B1E36]">
                  🏬 {sucursalSeleccionadaInfo?.nombre}
                </h2>
              </div>
              <span className="text-xs font-bold text-slate-600">
                {gruposFiltrados.length} modelo{gruposFiltrados.length !== 1 ? 's' : ''}
              </span>
            </div>

            {/* Buscador y filtro rápido de ofertas */}
            <div className="flex flex-col sm:flex-row gap-2 mb-5">
              <input
                type="text"
                placeholder="🔍 Buscar mueble, categoría o color..."
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                className="flex-1 bg-white/95 border border-[#0B1E36]/20 rounded-2xl px-4 py-2.5 text-sm text-[#0B1E36] outline-none focus:border-[#C5A059] shadow-xs transition-colors placeholder:text-slate-400"
              />
              <button
                type="button"
                onClick={() => setSoloOfertas(prev => !prev)}
                className={`px-4 py-2.5 rounded-2xl text-xs font-black uppercase border transition-all shrink-0 ${
                  soloOfertas
                    ? 'bg-[#991b1b] text-white border-[#991b1b] shadow-xs'
                    : 'bg-white/95 text-[#0B1E36] border-[#0B1E36]/20 hover:border-[#991b1b]/50'
                }`}
              >
                🎁 Solo ofertas
              </button>
            </div>

            {gruposFiltrados.length === 0 ? (
              <div className="text-center text-slate-600 bg-white/90 border border-[#0B1E36]/15 rounded-2xl py-10 px-4 shadow-xs">
                <p className="font-bold text-[#0B1E36] text-sm mb-1">No hay muebles disponibles con este filtro</p>
                <p className="text-xs">
                  {soloOfertas ? 'Prueba desactivar "Solo ofertas" o ' : 'Prueba '}limpiar la búsqueda en {sucursalSeleccionadaInfo?.nombre}.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {gruposFiltrados.map(grupo => {
                  const visibles = grupo.items
                  const totalUnids = visibles.reduce((a: number, i: any) => a + i.cantidad, 0)
                  const mejor = visibles
                    .map((i: any) => precioDe(i))
                    .sort((a: any, b: any) => a.final - b.final)[0]
                  const hayOferta = visibles.some((i: any) => precioDe(i).enOferta)
                  const bajoMinimo = puedeEditar && visibles.some((i: any) => i.stock_minimo != null && i.cantidad <= i.stock_minimo)
                  const itemConFoto = visibles.find((i: any) => (fotosPorStock[i.id] || []).length > 0)
                  const fotoReal = itemConFoto ? fotosPorStock[itemConFoto.id][0].url : null
                  const foto = fotoReal || grupo.producto?.foto_url

                  return (
                    <button
                      key={grupo.codigo}
                      type="button"
                      onClick={() => abrirFicha(grupo)}
                      className={`group relative text-left bg-white/95 hover:bg-white border rounded-2xl overflow-hidden shadow-sm hover:shadow-md transition-all active:scale-[0.98] flex flex-col ${
                        bajoMinimo ? 'border-amber-400' : 'border-[#0B1E36]/15 hover:border-[#C5A059]'
                      }`}
                    >
                      <div className="relative w-full aspect-square bg-slate-100 overflow-hidden">
                        {hayOferta && (
                          <span className="absolute top-2 left-2 z-10 bg-[#991b1b] text-white text-[10px] font-black uppercase tracking-wide rounded-full px-2.5 py-0.5 shadow">
                            🎁 Oferta{mejor?.descuento > 0 ? ` −${mejor.descuento}%` : ''}
                          </span>
                        )}
                        {foto ? (
                          <img
                            src={foto}
                            alt={grupo.producto?.nombre || ''}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : (
                          <div className="w-full h-full bg-slate-100 flex items-center justify-center text-4xl text-slate-400">
                            🪑
                          </div>
                        )}
                        {fotoReal && (
                          <span className="absolute bottom-2 right-2 bg-[#0B1E36]/80 text-white text-[9px] font-bold rounded-full px-2 py-0.5">
                            📸 Foto real
                          </span>
                        )}
                      </div>

                      <div className="p-3 flex-1 flex flex-col justify-between">
                        <div>
                          {grupo.producto?.categoria && (
                            <p className="text-[9px] font-black uppercase tracking-wider text-[#15803d] mb-0.5">
                              {grupo.producto.categoria}
                            </p>
                          )}
                          <h3 className="font-extrabold text-[#0B1E36] text-xs sm:text-sm uppercase leading-snug line-clamp-2 group-hover:text-[#991b1b] transition-colors">
                            {grupo.producto?.nombre || '—'}
                          </h3>

                          {mejor && mejor.final > 0 && (
                            <div className="mt-1.5 flex items-baseline gap-1.5 flex-wrap">
                              <span className={`text-sm sm:text-base font-black ${mejor.enOferta ? 'text-[#991b1b]' : 'text-[#0B1E36]'}`}>
                                {fmtBs(mejor.final)}
                              </span>
                              {mejor.enOferta && (
                                <span className="text-[11px] text-slate-400 line-through">
                                  {fmtBs(mejor.catalogo)}
                                </span>
                              )}
                            </div>
                          )}

                          {/* Colores disponibles con su cantidad */}
                          <div className="mt-2 flex flex-wrap gap-1">
                            {visibles.map((i: any) => (
                              <span
                                key={i.id}
                                className="inline-flex items-center gap-1 text-[10px] font-bold rounded-full px-2 py-0.5 bg-slate-50 border border-slate-200 text-[#0B1E36]"
                              >
                                <span
                                  className="inline-block w-2 h-2 rounded-full border border-slate-400 shrink-0"
                                  style={{ backgroundColor: colorCss(etiquetaColor(i.variante_id)) }}
                                />
                                <span>{etiquetaColor(i.variante_id).split(' · ')[0]}</span>
                                <span className="text-[#15803d]">×{i.cantidad}</span>
                              </span>
                            ))}
                          </div>
                        </div>

                        <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-[10px]">
                          <span className="font-bold text-slate-500">{totalUnids} disp.</span>
                          <span className="font-black text-[#0B1E36] group-hover:text-[#991b1b]">Ver →</span>
                        </div>

                        {bajoMinimo && (
                          <div className="mt-1.5 text-[9px] font-bold text-amber-900 bg-amber-50 border border-amber-300 rounded-full px-2 py-0.5 text-center">
                            ⚠️ Bajo mínimo
                          </div>
                        )}
                      </div>
                    </button>
                  )
                })}
              </div>
            )}

            {!puedeEditar && (
              <p className="text-center text-slate-600 text-[11px] mt-6 bg-white/85 rounded-xl py-2 px-3 border border-[#0B1E36]/10">
                Solo administradores o usuarios con permiso de tienda pueden registrar movimientos de stock
              </p>
            )}
          </>
        )}
      </div>

      {/* ── FICHA DEL MUEBLE: colores, fotos reales y precio ── */}
      {grupoFicha && itemFicha && (() => {
        const precio = precioDe(itemFicha)
        const fotoGrande = fotosFicha[fotoIdx]?.url || grupoFicha.producto?.foto_url
        const esFotoReal = !!fotosFicha[fotoIdx]
        return (
          <div
            className="fixed inset-0 z-40 bg-[#0B1E36]/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setFichaCodigo(null)}
          >
            <div
              className="bg-[#fffdf9] text-[#0B1E36] border border-[#C5A059]/40 w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl shadow-2xl"
              onClick={e => e.stopPropagation()}
            >
              <div className="relative bg-slate-100">
                {fotoGrande ? (
                  <img src={fotoGrande} alt={grupoFicha.producto?.nombre || ''} className="w-full aspect-square object-cover rounded-t-3xl" />
                ) : (
                  <div className="w-full aspect-square bg-slate-100 flex items-center justify-center text-5xl text-slate-400 rounded-t-3xl">
                    🪑
                  </div>
                )}
                <button
                  onClick={() => setFichaCodigo(null)}
                  className="absolute top-3.5 right-3.5 bg-[#0B1E36]/80 hover:bg-[#0B1E36] text-white rounded-full w-9 h-9 text-base font-bold flex items-center justify-center shadow"
                >
                  ✕
                </button>
                <span className="absolute bottom-3 left-3 bg-[#0B1E36]/80 text-white text-[10px] font-bold rounded-full px-3 py-1">
                  {esFotoReal ? '📸 Foto real de este mueble' : 'Foto de catálogo (referencia)'}
                </span>
                {precio.enOferta && (
                  <span className="absolute top-3.5 left-3.5 bg-[#991b1b] text-white text-xs font-black uppercase rounded-full px-3 py-1.5 shadow">
                    🎁 Oferta{precio.descuento > 0 ? ` −${precio.descuento}%` : ''}
                  </span>
                )}
              </div>

              {/* Miniaturas: fotos reales del color elegido */}
              {(fotosFicha.length > 0 || puedeEditar) && (
                <div className="flex gap-2.5 px-5 pt-4 overflow-x-auto">
                  {fotosFicha.map((f, idx) => (
                    <div key={f.id} className="relative shrink-0">
                      <img
                        src={f.url}
                        alt=""
                        onClick={() => setFotoIdx(idx)}
                        className={`w-16 h-16 object-cover rounded-xl cursor-pointer border-2 transition-all ${
                          idx === fotoIdx ? 'border-[#C5A059] scale-105' : 'border-slate-200 opacity-75'
                        }`}
                      />
                      {puedeEditar && (
                        <button
                          onClick={() => borrarFoto(f)}
                          className="absolute -top-1.5 -right-1.5 bg-[#991b1b] text-white rounded-full w-5 h-5 text-[10px] font-bold shadow"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  ))}
                  {puedeEditar && fotosDisponibles && (
                    <label
                      className={`shrink-0 w-16 h-16 rounded-xl border-2 border-dashed border-[#C5A059] bg-[#fffaf0] flex items-center justify-center text-center text-[10px] font-black text-[#0B1E36] cursor-pointer ${
                        subiendoFotos ? 'opacity-50' : ''
                      }`}
                    >
                      {subiendoFotos ? '...' : '📷 Subir'}
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        className="hidden"
                        disabled={subiendoFotos}
                        onChange={e => { subirFotos(itemFicha.id, e.target.files); e.target.value = '' }}
                      />
                    </label>
                  )}
                </div>
              )}

              <div className="p-5 space-y-4">
                <div>
                  <h2 className="text-lg sm:text-xl font-black uppercase text-[#0B1E36] leading-tight">
                    {grupoFicha.producto?.nombre}
                  </h2>
                  <p className="text-xs text-slate-600 mt-1">
                    {[grupoFicha.producto?.categoria, grupoFicha.producto?.medidas].filter(Boolean).join(' · ')}
                  </p>
                </div>

                {/* Colores disponibles */}
                <div>
                  <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-2">
                    Color disponible
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {grupoFicha.items.map((i: any) => {
                      const sel = i.id === itemFicha.id
                      return (
                        <button
                          key={i.id}
                          onClick={() => { setFichaStockId(i.id); setFotoIdx(0) }}
                          className={`flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-bold border-2 transition-all ${
                            sel
                              ? 'border-[#0B1E36] bg-[#0B1E36] text-white shadow-xs'
                              : 'border-slate-200 bg-white text-[#0B1E36] hover:border-[#C5A059]'
                          }`}
                        >
                          <span
                            className="inline-block w-3.5 h-3.5 rounded-full border border-white/60 shrink-0"
                            style={{ backgroundColor: colorCss(etiquetaColor(i.variante_id)) }}
                          />
                          <span>{etiquetaColor(i.variante_id)}</span>
                          <span className={sel ? 'text-[#f5d076]' : 'text-[#15803d]'}>({i.cantidad} disp.)</span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Precio: catálogo y oferta */}
                {precio.catalogo > 0 && (
                  <div
                    className={`rounded-2xl p-4 border ${
                      precio.enOferta
                        ? 'bg-red-50/90 border-red-200'
                        : 'bg-white border-[#0B1E36]/15'
                    }`}
                  >
                    {precio.enOferta ? (
                      <>
                        <div className="flex items-baseline gap-3 flex-wrap">
                          <span className="text-2xl font-black text-[#991b1b]">{fmtBs(precio.final)}</span>
                          <span className="text-sm text-slate-500 line-through">Catálogo {fmtBs(precio.catalogo)}</span>
                          {precio.descuento > 0 && (
                            <span className="text-xs font-black text-white bg-[#991b1b] rounded-full px-2.5 py-0.5">
                              −{precio.descuento}%
                            </span>
                          )}
                        </div>
                        {itemFicha.oferta_motivo && (
                          <p className="text-xs font-semibold text-[#0B1E36] mt-1.5">🎁 {itemFicha.oferta_motivo}</p>
                        )}
                        {itemFicha.oferta_hasta && (
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            Oferta válida hasta el {itemFicha.oferta_hasta}
                          </p>
                        )}
                      </>
                    ) : (
                      <>
                        <span className="text-2xl font-black text-[#0B1E36]">{fmtBs(precio.catalogo)}</span>
                        <span className="text-xs font-semibold text-slate-500 ml-2">Precio de catálogo</span>
                      </>
                    )}
                  </div>
                )}

                {/* Acciones de edición */}
                {puedeEditar && (
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <button
                      onClick={() => abrirEntrada(grupoFicha.codigo, itemFicha.variante_id)}
                      className="bg-[#15803d] hover:bg-[#166534] text-white rounded-xl py-3 text-[11px] font-black uppercase transition-colors"
                    >
                      📥 Entrada
                    </button>
                    <button
                      onClick={() => abrirSalidaProducto(itemFicha)}
                      className="bg-[#991b1b] hover:bg-[#7f1d1d] text-white rounded-xl py-3 text-[11px] font-black uppercase transition-colors"
                    >
                      📤 Salida
                    </button>
                    {esquemaNuevo && (
                      <button
                        onClick={() => abrirOferta(itemFicha)}
                        className="bg-[#C5A059] hover:bg-[#b48f47] text-[#0B1E36] rounded-xl py-3 text-[11px] font-black uppercase transition-colors"
                      >
                        🎁 Oferta
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )
      })()}

      {/* MODAL DE OFERTA */}
      {ofertaModal && (() => {
        const item = stock.find(s => s.id === ofertaModal.stockId)
        const catalogo = Number(item?.productos?.precio_tienda) || 0
        return (
          <div className="fixed inset-0 bg-[#0B1E36]/75 backdrop-blur-xs flex items-center justify-center p-4 z-50">
            <div className="bg-[#fffdf9] text-[#0B1E36] border border-[#C5A059]/40 rounded-[28px] p-6 sm:p-8 w-full max-w-md shadow-2xl space-y-4">
              <h2 className="text-xl font-black text-[#0B1E36] text-center uppercase">🎁 Oferta Navideña</h2>
              <p className="text-xs text-slate-600 text-center">
                {item?.productos?.nombre} — {etiquetaColor(item?.variante_id)}<br />
                Catálogo: <strong className="text-[#0B1E36]">{fmtBs(catalogo)}</strong>
                {puedeVerMinimo && preciosMinimos[item?.producto_codigo] ? <> · Mínimo: <strong>{fmtBs(preciosMinimos[item.producto_codigo])}</strong></> : null}
              </p>
              <input
                type="number"
                min="0"
                placeholder="Precio de oferta (Bs)"
                value={ofertaPrecio}
                onChange={e => setOfertaPrecio(e.target.value)}
                className="w-full bg-white border border-[#0B1E36]/20 rounded-2xl p-4 font-black text-center text-xl text-[#0B1E36] outline-none focus:border-[#C5A059]"
              />
              <input
                type="text"
                placeholder="Motivo (ej: promo navideña, pieza de exhibición)"
                value={ofertaMotivo}
                onChange={e => setOfertaMotivo(e.target.value)}
                className="w-full bg-white border border-[#0B1E36]/20 rounded-2xl p-4 text-sm text-[#0B1E36] outline-none focus:border-[#C5A059]"
              />
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase">Válida hasta (opcional)</label>
                <input
                  type="date"
                  value={ofertaHasta}
                  onChange={e => setOfertaHasta(e.target.value)}
                  className="w-full bg-white border border-[#0B1E36]/20 rounded-2xl p-3 text-sm text-[#0B1E36] outline-none focus:border-[#C5A059] mt-1"
                />
              </div>
              <div className="flex gap-2.5 pt-2">
                <button
                  onClick={() => setOfertaModal(null)}
                  className="flex-1 py-3 font-bold text-slate-500 hover:text-[#0B1E36] uppercase text-[10px]"
                >
                  Cerrar
                </button>
                {item?.precio_oferta ? (
                  <button
                    onClick={() => guardarOferta(true)}
                    disabled={guardandoOferta}
                    className="flex-1 py-3 bg-slate-200 hover:bg-slate-300 text-[#0B1E36] rounded-2xl font-black uppercase text-[10px] disabled:opacity-50"
                  >
                    Quitar
                  </button>
                ) : null}
                <button
                  onClick={() => guardarOferta(false)}
                  disabled={guardandoOferta}
                  className="flex-[2] bg-[#15803d] hover:bg-[#166534] text-white rounded-2xl font-black py-3 uppercase text-[10px] disabled:opacity-50"
                >
                  {guardandoOferta ? 'Guardando...' : 'Guardar oferta'}
                </button>
              </div>
            </div>
          </div>
        )
      })()}

      {/* MODAL ENTRADA / SALIDA / AJUSTE */}
      {modalAbierto && (
        <div className="fixed inset-0 bg-[#0B1E36]/75 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-[#fffdf9] text-[#0B1E36] border border-[#C5A059]/40 rounded-[28px] p-6 sm:p-8 w-full max-w-md shadow-2xl max-h-[92vh] overflow-y-auto">
            <h2 className="text-xl font-black mb-5 text-[#0B1E36] text-center uppercase">
              {tipoOperacion === 'entrada' ? '📥 Entrada' : tipoOperacion === 'salida' ? '📤 Salida por venta' : '📤 Baja / Ajuste'}
            </h2>

            {tipoOperacion !== 'entrada' && (
              <div className="flex bg-slate-100 p-1.5 rounded-2xl mb-5">
                <button
                  onClick={() => setTipoOperacion('salida')}
                  className={`flex-1 py-2.5 rounded-xl font-black text-[10px] uppercase transition-colors ${
                    tipoOperacion === 'salida' ? 'bg-[#0B1E36] text-[#f5d076]' : 'text-slate-600'
                  }`}
                >
                  POR VENTA
                </button>
                <button
                  onClick={() => { setTipoOperacion('ajuste'); setCodigoVenta('') }}
                  className={`flex-1 py-2.5 rounded-xl font-black text-[10px] uppercase transition-colors ${
                    tipoOperacion === 'ajuste' ? 'bg-[#991b1b] text-white' : 'text-slate-600'
                  }`}
                >
                  BAJA/AJUSTE
                </button>
              </div>
            )}

            <div className="space-y-4">
              {tipoOperacion === 'salida' && (
                <select
                  className="w-full bg-white border-2 border-[#C5A059] rounded-2xl p-4 font-bold text-[#0B1E36] text-sm outline-none"
                  value={codigoVenta}
                  onChange={(e) => cargarProductosDeVenta(e.target.value)}
                >
                  <option value="">-- Seleccionar Venta --</option>
                  {ventasPendientes.map(v => (
                    <option key={v.cod_venta} value={v.cod_venta}>
                      #{v.cod_venta} - {v.clientes?.nombre || `Cli: ${v.cod_cliente}`}
                    </option>
                  ))}
                </select>
              )}

              <select
                className="w-full bg-white border border-[#0B1E36]/20 rounded-2xl p-4 font-bold text-[#0B1E36] text-sm outline-none focus:border-[#C5A059] disabled:opacity-40"
                value={productoSeleccionado}
                onChange={(e) => { setProductoSeleccionado(e.target.value); setColorElegido('') }}
                disabled={tipoOperacion === 'salida' && productosEnVenta.length === 0 && !productoSeleccionado}
              >
                <option value="">Seleccionar Producto...</option>
                {tipoOperacion === 'salida'
                  ? productosEnVenta.length > 0
                    ? productosEnVenta.map(p => <option key={p.cod_producto} value={p.cod_producto}>{p.productos?.nombre} ({p.cantidad})</option>)
                    : productos.filter(p => p.codigo === productoSeleccionado).map(p => <option key={p.codigo} value={p.codigo}>{p.nombre}</option>)
                  : productos.map(p => <option key={p.codigo} value={p.codigo}>{p.nombre}</option>)
                }
              </select>

              {productoSeleccionado && (
                <select
                  className="w-full bg-white border border-[#0B1E36]/20 rounded-2xl p-4 font-bold text-[#0B1E36] text-sm outline-none focus:border-[#C5A059]"
                  value={colorElegido}
                  onChange={(e) => setColorElegido(e.target.value)}
                >
                  <option value="">{tipoOperacion === 'entrada' ? 'Color / variante...' : 'Color a sacar...'}</option>
                  {opcionesColor().map(o => <option key={o.valor} value={o.valor}>{o.texto}</option>)}
                </select>
              )}

              <div className="grid grid-cols-2 gap-3">
                <select
                  className="w-full bg-white border border-[#0B1E36]/20 rounded-2xl p-4 font-bold text-[#0B1E36] text-xs outline-none focus:border-[#C5A059]"
                  value={sucursalSeleccionada}
                  onChange={(e) => { setSucursalSeleccionada(Number(e.target.value)); setColorElegido('') }}
                >
                  <option value="">Sucursal</option>
                  {sucursales.map(s => <option key={s.id} value={s.id}>{s.nombre}</option>)}
                </select>
                <input
                  type="number"
                  className="w-full bg-white border border-[#0B1E36]/20 rounded-2xl p-4 font-black text-center text-xl text-[#0B1E36] outline-none focus:border-[#C5A059]"
                  placeholder="0"
                  value={cantidadNueva || ''}
                  onChange={(e) => setCantidadNueva(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="flex gap-3 mt-8">
              <button
                onClick={cerrarModal}
                className="flex-1 py-3.5 font-bold text-slate-500 hover:text-[#0B1E36] uppercase text-[10px]"
              >
                Cerrar
              </button>
              <button
                onClick={procesarStock}
                disabled={procesando}
                className={`flex-[2] text-white rounded-2xl font-black py-3.5 shadow-lg uppercase text-[10px] disabled:opacity-50 ${
                  tipoOperacion === 'entrada' ? 'bg-[#15803d] hover:bg-[#166534]' : 'bg-[#991b1b] hover:bg-[#7f1d1d]'
                }`}
              >
                {procesando ? 'Guardando...' : 'Confirmar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}