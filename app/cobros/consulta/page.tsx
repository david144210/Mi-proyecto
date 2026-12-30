'use client'

import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../../lib/supabase'

interface CobranzaRow {
  id: number
  cod_venta: number
  saldo: number | null
  fecha_pago: string | null
  comprobante: string | null
  tipo_pago: string | null
  valoracion: number | null
  descuentos: number | null
  total_cobrado: number | null
  delivery: number | null
}

interface VentaRow {
  id: number
  cod_venta: number | null
  cod_cliente: number | null
  cod_vendedor: number | null
  fecha_pedido: string | null
  fecha_entrega: string | null
  total_venta: number | null
  anticipo: number | null
  delivery_cotizado: number | null
  delivery_pagado: number | null
  estado: number | null
  destino: string | null
}

interface ProgresoRow {
  codigo_pedido: number
  estado: number | null
  reprogramado: boolean | null
  fecha_entregado: string | null
}

interface ResumenMesGrafica {
  etiqueta: string
  ym: string
  aTiempo: number
  reprogramados: number
  total: number
}

const ESTADOS: Record<number, string> = {
  1: 'En cola',
  2: 'Produciendo',
  3: 'Terminado',
  4: 'Despachado',
  5: 'Cobrado',
}

const MESES_CORTOS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']

const fmtBs = (v: number) =>
  `Bs. ${Number(v || 0).toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const mesActualDefault = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

const desplazarMes = (ym: string, delta: number) => {
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

const etiquetaMes = (ym: string) => {
  const [y, m] = ym.split('-').map(Number)
  return `${MESES_CORTOS[(m - 1 + 12) % 12]} ${y}`
}

const rangoMes = (ym: string) => {
  const [y, m] = ym.split('-').map(Number)
  const inicio = `${y}-${String(m).padStart(2, '0')}-01`
  const ultimoDia = new Date(y, m, 0).getDate()
  const fin = `${y}-${String(m).padStart(2, '0')}-${String(ultimoDia).padStart(2, '0')}`
  return { inicio, fin }
}

const hoyLocal = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const diasRetraso = (fechaEntrega: string | null, hoy: string) => {
  if (!fechaEntrega || fechaEntrega >= hoy) return 0
  const t1 = new Date(`${fechaEntrega}T00:00:00`).getTime()
  const t2 = new Date(`${hoy}T00:00:00`).getTime()
  return Math.max(0, Math.round((t2 - t1) / 86400000))
}

export default function InformeMensualCobranzaPage() {
  const [usuario, setUsuario] = useState<any>(null)
  const [loadingAuth, setLoadingAuth] = useState(true)
  const [accesoDenegado, setAccesoDenegado] = useState(false)

  const [mes, setMes] = useState(mesActualDefault())
  const [tab, setTab] = useState<'resumen' | 'deudas' | 'retrasos' | 'reprogramaciones' | 'cruce'>('resumen')
  const [loading, setLoading] = useState(false)

  const [cobrosMes, setCobrosMes] = useState<CobranzaRow[]>([])
  const [ventasActivas, setVentasActivas] = useState<VentaRow[]>([])
  const [ventasTresMeses, setVentasTresMeses] = useState<VentaRow[]>([])
  const [ventasCruzadas, setVentasCruzadas] = useState<Record<number, VentaRow>>({})
  const [clientesMap, setClientesMap] = useState<Record<number, string>>({})
  const [progresoMap, setProgresoMap] = useState<Record<number, ProgresoRow>>({})

  const mesAnterior = desplazarMes(mes, -1)
  const mesSiguiente = desplazarMes(mes, 1)

  useEffect(() => {
    const verificarUsuario = async () => {
      const carnetGuardado = localStorage.getItem('carnet')
      if (!carnetGuardado) {
        window.location.replace('/')
        return
      }

      const { data, error } = await supabase
        .from('personal')
        .select('*, cargos(*)')
        .eq('carnet', carnetGuardado)
        .eq('estado', true)
        .single()

      if (error || !data) {
        window.location.replace('/')
        return
      }

      const puedeVer =
        data?.cargos?.puede_ver_entregas === true ||
        data?.cargos?.puede_ver_entregas === 1 ||
        data?.cargos?.es_admin === true ||
        data?.cargos?.es_admin === 1

      setUsuario(data)
      setAccesoDenegado(!puedeVer)
      setLoadingAuth(false)
    }

    void verificarUsuario()
  }, [])

  const cargarInforme = async () => {
    setLoading(true)
    try {
      const { inicio, fin } = rangoMes(mes)
      const { inicio: inicio3 } = rangoMes(mesAnterior)
      const { fin: fin3 } = rangoMes(mesSiguiente)

      const [cobrosRes, activasRes, tresMesesRes, progRes] = await Promise.all([
        supabase
          .from('cobranzas')
          .select('*')
          .gte('fecha_pago', inicio)
          .lte('fecha_pago', fin)
          .order('fecha_pago', { ascending: false }),
        supabase
          .from('ventas')
          .select('id, cod_venta, cod_cliente, cod_vendedor, fecha_pedido, fecha_entrega, total_venta, anticipo, delivery_cotizado, delivery_pagado, estado, destino')
          .lt('estado', 5)
          .order('fecha_entrega', { ascending: true }),
        supabase
          .from('ventas')
          .select('id, cod_venta, cod_cliente, cod_vendedor, fecha_pedido, fecha_entrega, total_venta, anticipo, delivery_cotizado, delivery_pagado, estado, destino')
          .gte('fecha_entrega', inicio3)
          .lte('fecha_entrega', fin3),
        supabase
          .from('progreso_produccion')
          .select('codigo_pedido, estado, reprogramado, fecha_entregado'),
      ])

      if (cobrosRes.error) throw cobrosRes.error
      if (activasRes.error) throw activasRes.error
      if (tresMesesRes.error) throw tresMesesRes.error
      if (progRes.error) throw progRes.error

      const cobros = (cobrosRes.data || []) as CobranzaRow[]
      const activas = (activasRes.data || []) as VentaRow[]
      const tresMeses = (tresMesesRes.data || []) as VentaRow[]
      const progresos = (progRes.data || []) as ProgresoRow[]

      const codigosCobros = [...new Set(cobros.map((c) => c.cod_venta).filter(Boolean))]
      let ventasDeCobros: VentaRow[] = []
      if (codigosCobros.length > 0) {
        const { data: vData, error: vErr } = await supabase
          .from('ventas')
          .select('id, cod_venta, cod_cliente, cod_vendedor, fecha_pedido, fecha_entrega, total_venta, anticipo, delivery_cotizado, delivery_pagado, estado, destino')
          .in('cod_venta', codigosCobros)
        if (vErr) throw vErr
        ventasDeCobros = (vData || []) as VentaRow[]
      }

      const recVentas: Record<number, VentaRow> = {}
      for (const v of [...activas, ...tresMeses, ...ventasDeCobros]) {
        if (v.cod_venta != null) recVentas[v.cod_venta] = v
      }

      const idsClientes = [
        ...new Set(
          Object.values(recVentas)
            .map((v) => v.cod_cliente)
            .filter((x): x is number => x != null)
        ),
      ]
      const recClientes: Record<number, string> = {}
      if (idsClientes.length > 0) {
        const { data: cls } = await supabase.from('clientes').select('id, nombre').in('id', idsClientes)
        for (const c of cls || []) {
          const cli = c as { id: number; nombre?: string | null }
          recClientes[cli.id] = cli.nombre || `ID ${cli.id}`
        }
      }

      const recProg: Record<number, ProgresoRow> = {}
      for (const p of progresos) {
        recProg[p.codigo_pedido] = p
      }

      setCobrosMes(cobros)
      setVentasActivas(activas)
      setVentasTresMeses(tresMeses)
      setVentasCruzadas(recVentas)
      setClientesMap(recClientes)
      setProgresoMap(recProg)
    } catch (err) {
      console.error(err)
      alert('Error cargando el informe mensual de cobranza')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!loadingAuth && !accesoDenegado) {
      void cargarInforme()
    }
  }, [loadingAuth, accesoDenegado, mes])

  const hoy = hoyLocal()

  const cobradoPorVenta = useMemo(() => {
    const rec: Record<number, number> = {}
    for (const c of cobrosMes) {
      rec[c.cod_venta] = (rec[c.cod_venta] || 0) + Number(c.total_cobrado || 0)
    }
    return rec
  }, [cobrosMes])

  const stats = useMemo(() => {
    const bruto = cobrosMes.reduce((a, c) => a + Number(c.total_cobrado || 0), 0)
    const delivery = cobrosMes.reduce((a, c) => a + Number(c.delivery || 0), 0)
    const descuentos = cobrosMes.reduce((a, c) => a + Number(c.descuentos || 0), 0)
    const muebles = bruto - delivery

    const porTipoRec: Record<string, { cantidad: number; monto: number }> = {}
    for (const c of cobrosMes) {
      const k = c.tipo_pago || 'SIN_ESPECIFICAR'
      const prev = porTipoRec[k] || { cantidad: 0, monto: 0 }
      porTipoRec[k] = { cantidad: prev.cantidad + 1, monto: prev.monto + Number(c.total_cobrado || 0) }
    }

    const vals = cobrosMes
      .map((c) => c.valoracion)
      .filter((n): n is number => n != null && n >= 1 && n <= 10)
    const promedio = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0
    const aprobadas = vals.filter((n) => n >= 8).length
    const pctAceptacion = vals.length ? (aprobadas / vals.length) * 100 : 0
    const alta = vals.filter((n) => n >= 8).length
    const media = vals.filter((n) => n >= 6 && n <= 7).length
    const baja = vals.filter((n) => n <= 5).length

    return {
      bruto,
      muebles,
      delivery,
      descuentos,
      porTipo: Object.entries(porTipoRec),
      totalEvaluadas: vals.length,
      promedio,
      pctAceptacion,
      alta,
      media,
      baja,
    }
  }, [cobrosMes])

  const comparativaTresMeses = useMemo<ResumenMesGrafica[]>(() => {
    const meses = [mesAnterior, mes, mesSiguiente]
    return meses.map((ym) => {
      const delMes = ventasTresMeses.filter((v) => v.fecha_entrega?.startsWith(ym))
      let reprogramados = 0
      let aTiempo = 0
      for (const v of delMes) {
        const prog = v.cod_venta != null ? progresoMap[v.cod_venta] : undefined
        const estaReprogramado = Boolean(prog?.reprogramado)
        const estaRetrasado = Boolean(v.fecha_entrega && v.fecha_entrega < hoy && (v.estado ?? 0) < 5)
        if (estaReprogramado) {
          reprogramados++
        } else if (!estaRetrasado) {
          aTiempo++
        }
      }
      return {
        ym,
        etiqueta: etiquetaMes(ym),
        aTiempo,
        reprogramados,
        total: delMes.length,
      }
    })
  }, [ventasTresMeses, progresoMap, mesAnterior, mes, mesSiguiente, hoy])

  const maxBarra = useMemo(() => {
    return Math.max(1, ...comparativaTresMeses.map((x) => Math.max(x.aTiempo, x.reprogramados, x.total)))
  }, [comparativaTresMeses])

  const mesActualGrafica = comparativaTresMeses[1] || { aTiempo: 0, reprogramados: 0, total: 0 }
  const totalEvaluadoTiempo = mesActualGrafica.aTiempo + mesActualGrafica.reprogramados
  const pctATiempo = totalEvaluadoTiempo > 0 ? (mesActualGrafica.aTiempo / totalEvaluadoTiempo) * 100 : 0
  const pctReprog = totalEvaluadoTiempo > 0 ? (mesActualGrafica.reprogramados / totalEvaluadoTiempo) * 100 : 0
  const radioDona = 52
  const circDona = 2 * Math.PI * radioDona
  const dashATiempo = (pctATiempo / 100) * circDona

  const deudas = useMemo(() => {
    return ventasActivas
      .map((v) => {
        const cod = v.cod_venta ?? 0
        const saldoBase = Math.max(0, Number(v.total_venta || 0) - Number(v.anticipo || 0))
        const yaCobrado = cobradoPorVenta[cod] || 0
        const deudaRestante = Math.max(0, saldoBase - yaCobrado)
        return { ...v, cod, saldoBase, yaCobrado, deudaRestante }
      })
      .filter((d) => d.deudaRestante > 0)
  }, [ventasActivas, cobradoPorVenta])

  const totalDeuda = useMemo(() => deudas.reduce((a, d) => a + d.deudaRestante, 0), [deudas])

  const retrasos = useMemo(() => {
    return ventasActivas
      .filter((v) => v.fecha_entrega && v.fecha_entrega < hoy)
      .map((v) => ({ ...v, dias: diasRetraso(v.fecha_entrega, hoy) }))
      .sort((a, b) => b.dias - a.dias)
  }, [ventasActivas, hoy])

  const reprogramaciones = useMemo(() => {
    const lista: {
      cod_venta: number
      estado: number | null
      fecha_entrega: string | null
      fecha_entregado: string | null
      cliente: string
    }[] = []

    for (const [codStr, p] of Object.entries(progresoMap)) {
      if (!p.reprogramado) continue
      const cod = Number(codStr)
      const v = ventasCruzadas[cod]
      lista.push({
        cod_venta: cod,
        estado: v?.estado ?? p.estado ?? null,
        fecha_entrega: v?.fecha_entrega ?? null,
        fecha_entregado: p.fecha_entregado ?? null,
        cliente: v?.cod_cliente ? clientesMap[v.cod_cliente] || `ID ${v.cod_cliente}` : '—',
      })
    }
    return lista
  }, [progresoMap, ventasCruzadas, clientesMap])

  const cruceAlertas = useMemo(() => {
    return cobrosMes
      .map((c) => {
        const v = ventasCruzadas[c.cod_venta]
        const alertas: string[] = []
        if (!v) alertas.push('Sin venta')
        if (v && v.estado !== 5) alertas.push(`Venta estado ${v.estado ?? '-'}`)
        if (v && Math.abs(Number(c.delivery || 0) - Number(v.delivery_pagado || 0)) > 0.01) {
          alertas.push(`Delivery cobrado ${c.delivery ?? 0} vs pagado ${v.delivery_pagado ?? 0}`)
        }
        return { ...c, v, alertas }
      })
      .filter((x) => x.alertas.length > 0)
  }, [cobrosMes, ventasCruzadas])

  const exportarPdf = () => {
    const tituloPrevio = document.title
    document.title = `Resumen_Cobranza_${mes}`
    window.print()
    document.title = tituloPrevio
  }

  if (loadingAuth) {
    return <div style={{ padding: 40, fontFamily: 'Arial, sans-serif' }}>Cargando...</div>
  }

  if (accesoDenegado) {
    return (
      <div style={{ padding: 40, fontFamily: 'Arial, sans-serif' }}>
        <h2>Sin permisos para ver esta consulta</h2>
        <a href="/sistema">Volver al sistema</a>
      </div>
    )
  }

  return (
    <div style={{ minHeight: '100vh', background: '#f5f5f5', fontFamily: 'Arial, sans-serif' }}>
      <style>{`
        @media print {
          @page { size: A4 portrait; margin: 12mm; }
          .no-print, .print-tablas { display: none !important; }
          body, div { background: white !important; }
          .print-seccion { page-break-inside: avoid; margin-top: 16px; }
          .print-titulo { display: block !important; }
          .print-resumen-siempre { display: grid !important; }
        }
        .print-titulo { display: none; }
      `}</style>

      <nav className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 24px', background: '#222', color: 'white', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', gap: 16 }}>
          <a href="/cobros" style={{ color: '#90caf9', textDecoration: 'none', fontWeight: 'bold' }}>← Cobros</a>
          <a href="/sistema" style={{ color: 'white', textDecoration: 'none' }}>Sistema</a>
        </div>
        <strong>Informe Mensual de Cobranza</strong>
        <span style={{ fontSize: 13 }}>{usuario?.usuario || usuario?.nombre || 'Usuario'}</span>
      </nav>

      <div style={{ maxWidth: 1280, margin: '0 auto', padding: '24px 20px' }}>
        <div className="print-titulo" style={{ marginBottom: 12 }}>
          <h1 style={{ margin: 0, fontSize: 20 }}>Resumen Mensual de Cobranza — {etiquetaMes(mes)}</h1>
          <div style={{ fontSize: 12, color: '#555' }}>Generado el {hoy}</div>
        </div>

        {/* Barra de selección de mes y exportación PDF */}
        <div className="no-print" style={{ background: 'white', borderRadius: 12, padding: '14px 18px', marginBottom: 18, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 14 }}>Mes de evaluación:</strong>
            <button
              type="button"
              onClick={() => setMes(mesAnterior)}
              style={{ border: '1px solid #ddd', background: '#f8f9fa', borderRadius: 8, padding: '7px 12px', cursor: 'pointer', fontWeight: 'bold' }}
            >
              ← {etiquetaMes(mesAnterior)}
            </button>
            <input
              type="month"
              value={mes}
              onChange={(e) => {
                if (e.target.value) setMes(e.target.value)
              }}
              style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid #0d47a1', fontWeight: 'bold' }}
            />
            <button
              type="button"
              onClick={() => setMes(mesSiguiente)}
              style={{ border: '1px solid #ddd', background: '#f8f9fa', borderRadius: 8, padding: '7px 12px', cursor: 'pointer', fontWeight: 'bold' }}
            >
              {etiquetaMes(mesSiguiente)} →
            </button>
          </div>

          <button
            type="button"
            onClick={exportarPdf}
            style={{ border: 'none', background: '#b71c1c', color: 'white', borderRadius: 8, padding: '9px 16px', cursor: 'pointer', fontWeight: 'bold' }}
          >
            📄 Exportar PDF (Resumen)
          </button>
        </div>

        {/* KPIs principales */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 18 }}>
          <div style={{ background: 'white', borderRadius: 12, padding: 16 }}>
            <div style={{ fontSize: 12, color: '#666' }}>RECAUDADO BRUTO</div>
            <div style={{ fontSize: 22, fontWeight: 'bold', color: '#1b5e20' }}>{loading ? '-' : fmtBs(stats.bruto)}</div>
          </div>
          <div style={{ background: 'white', borderRadius: 12, padding: 16 }}>
            <div style={{ fontSize: 12, color: '#666' }}>COBRO MUEBLES</div>
            <div style={{ fontSize: 22, fontWeight: 'bold', color: '#0d47a1' }}>{loading ? '-' : fmtBs(stats.muebles)}</div>
          </div>
          <div style={{ background: 'white', borderRadius: 12, padding: 16 }}>
            <div style={{ fontSize: 12, color: '#666' }}>DELIVERY (APARTE)</div>
            <div style={{ fontSize: 22, fontWeight: 'bold', color: '#8a5a00' }}>{loading ? '-' : fmtBs(stats.delivery)}</div>
          </div>
          <div style={{ background: 'white', borderRadius: 12, padding: 16 }}>
            <div style={{ fontSize: 12, color: '#666' }}>DEUDA PENDIENTE</div>
            <div style={{ fontSize: 22, fontWeight: 'bold', color: '#b71c1c' }}>{loading ? '-' : fmtBs(totalDeuda)}</div>
          </div>
          <div style={{ background: 'white', borderRadius: 12, padding: 16 }}>
            <div style={{ fontSize: 12, color: '#666' }}>RETRASOS / REPROG.</div>
            <div style={{ fontSize: 22, fontWeight: 'bold' }}>{retrasos.length} / {reprogramaciones.length}</div>
          </div>
          <div style={{ background: 'white', borderRadius: 12, padding: 16 }}>
            <div style={{ fontSize: 12, color: '#666' }}>ACEPTABILIDAD (1–10)</div>
            <div style={{ fontSize: 22, fontWeight: 'bold', color: '#087e0b' }}>
              {stats.totalEvaluadas ? `${stats.promedio.toFixed(1)} (${stats.pctAceptacion.toFixed(0)}%)` : '—'}
            </div>
          </div>
        </div>

        {/* Gráficas comparativas */}
        <div className="print-seccion" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16, marginBottom: 20 }}>
          <div style={{ background: 'white', borderRadius: 12, padding: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 8 }}>
              <h3 style={{ margin: 0, fontSize: 16 }}>A tiempo vs Reprogramados (3 meses)</h3>
              <div style={{ display: 'flex', gap: 12, fontSize: 12 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 2, background: '#2e7d32', display: 'inline-block' }} />
                  A tiempo
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 2, background: '#d32f2f', display: 'inline-block' }} />
                  Reprogramados
                </span>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16, alignItems: 'end', height: 190, paddingTop: 18, borderBottom: '1px solid #e0e0e0' }}>
              {comparativaTresMeses.map((item, idx) => {
                const hATiempo = Math.round((item.aTiempo / maxBarra) * 140)
                const hReprog = Math.round((item.reprogramados / maxBarra) * 140)
                const esActual = idx === 1
                return (
                  <div key={item.ym} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'end', height: 155 }}>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                        <span style={{ fontSize: 11, fontWeight: 'bold', color: '#1b5e20' }}>{item.aTiempo}</span>
                        <div style={{ width: 28, height: Math.max(4, hATiempo), background: '#2e7d32', borderRadius: '6px 6px 0 0' }} />
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                        <span style={{ fontSize: 11, fontWeight: 'bold', color: '#c62828' }}>{item.reprogramados}</span>
                        <div style={{ width: 28, height: Math.max(4, hReprog), background: '#d32f2f', borderRadius: '6px 6px 0 0' }} />
                      </div>
                    </div>
                    <div style={{ fontSize: 12, fontWeight: esActual ? 'bold' : 'normal', color: esActual ? '#0d47a1' : '#555' }}>
                      {item.etiqueta} {esActual ? '•' : ''}
                    </div>
                    <div style={{ fontSize: 11, color: '#888' }}>Total: {item.total}</div>
                  </div>
                )
              })}
            </div>
          </div>

          <div style={{ background: 'white', borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
            <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>Proporción en {etiquetaMes(mes)}</h3>
            <div style={{ display: 'flex', alignItems: 'center', gap: 24, flexWrap: 'wrap', justifyContent: 'center' }}>
              <svg width="140" height="140" viewBox="0 0 140 140">
                <circle cx="70" cy="70" r={radioDona} fill="none" stroke="#f0f0f0" strokeWidth="18" />
                {totalEvaluadoTiempo > 0 && (
                  <>
                    <circle cx="70" cy="70" r={radioDona} fill="none" stroke="#d32f2f" strokeWidth="18" />
                    <circle
                      cx="70"
                      cy="70"
                      r={radioDona}
                      fill="none"
                      stroke="#2e7d32"
                      strokeWidth="18"
                      strokeDasharray={`${dashATiempo} ${circDona}`}
                      transform="rotate(-90 70 70)"
                    />
                  </>
                )}
                <text x="70" y="66" textAnchor="middle" fontSize="20" fontWeight="bold" fill="#222">
                  {totalEvaluadoTiempo > 0 ? `${pctATiempo.toFixed(0)}%` : '—'}
                </text>
                <text x="70" y="84" textAnchor="middle" fontSize="11" fill="#666">
                  a tiempo
                </text>
              </svg>

              <div style={{ display: 'grid', gap: 10, fontSize: 13 }}>
                <div>
                  <span style={{ color: '#2e7d32', fontWeight: 'bold' }}>● A tiempo:</span>{' '}
                  {mesActualGrafica.aTiempo} ({pctATiempo.toFixed(1)}%)
                </div>
                <div>
                  <span style={{ color: '#d32f2f', fontWeight: 'bold' }}>● Reprogramados:</span>{' '}
                  {mesActualGrafica.reprogramados} ({pctReprog.toFixed(1)}%)
                </div>
                <div style={{ color: '#666', fontSize: 12 }}>
                  Total pedidos con entrega en el mes: <strong>{mesActualGrafica.total}</strong>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Pestañas */}
        <div className="no-print" style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
          {[
            ['resumen', `Estadísticas y aceptación (${cobrosMes.length})`],
            ['deudas', `Deudas (${deudas.length})`],
            ['retrasos', `Retrasos (${retrasos.length})`],
            ['reprogramaciones', `Reprogramaciones (${reprogramaciones.length})`],
            ['cruce', `Alertas cruce Ventas (${cruceAlertas.length})`],
          ].map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id as 'resumen' | 'deudas' | 'retrasos' | 'reprogramaciones' | 'cruce')}
              style={{
                border: 'none',
                borderRadius: 8,
                padding: '10px 14px',
                cursor: 'pointer',
                fontWeight: 'bold',
                background: tab === id ? '#222' : 'white',
                color: tab === id ? 'white' : '#333',
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Resumen: siempre se incluye al imprimir PDF */}
        <div
          className="print-seccion print-resumen-siempre"
          style={{
            display: tab === 'resumen' ? 'grid' : 'none',
            gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
            gap: 16,
            marginBottom: 18,
          }}
        >
          <div style={{ background: 'white', borderRadius: 12, padding: 20 }}>
            <h3 style={{ marginTop: 0 }}>Por tipo de pago</h3>
            {stats.porTipo.map(([tipo, info]) => (
              <div key={tipo} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #f0f0f0' }}>
                <span><strong>{tipo}</strong> ({info.cantidad})</span>
                <strong>{fmtBs(info.monto)}</strong>
              </div>
            ))}
            <div style={{ marginTop: 12, fontSize: 13, color: '#666' }}>
              Descuentos del mes: <strong>{fmtBs(stats.descuentos)}</strong>
            </div>
          </div>

          <div style={{ background: 'white', borderRadius: 12, padding: 20 }}>
            <h3 style={{ marginTop: 0 }}>Grado de aceptabilidad de entregas</h3>
            <p style={{ marginTop: 0, color: '#555' }}>
              Evaluaciones: <strong>{stats.totalEvaluadas}</strong> · Promedio: <strong>{stats.promedio.toFixed(2)}/10</strong> · Aprobación (≥8): <strong>{stats.pctAceptacion.toFixed(1)}%</strong>
            </p>
            <div style={{ display: 'grid', gap: 12 }}>
              {[
                { label: 'Alta (8–10)', count: stats.alta, color: '#2e7d32' },
                { label: 'Media (6–7)', count: stats.media, color: '#f9a825' },
                { label: 'Baja (1–5)', count: stats.baja, color: '#c62828' },
              ].map((item) => {
                const pct = stats.totalEvaluadas ? (item.count / stats.totalEvaluadas) * 100 : 0
                return (
                  <div key={item.label}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                      <span>{item.label}</span>
                      <strong>{item.count} ({pct.toFixed(0)}%)</strong>
                    </div>
                    <div style={{ height: 10, background: '#eee', borderRadius: 999, overflow: 'hidden' }}>
                      <div style={{ width: `${pct}%`, height: '100%', background: item.color, borderRadius: 999 }} />
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        {/* Tablas detalladas: solo en pantalla, ocultas al exportar PDF */}
        {tab === 'deudas' && (
          <div className="print-tablas" style={{ background: 'white', borderRadius: 12, overflowX: 'auto', marginBottom: 18 }}>
            <h3 style={{ margin: '14px 16px 8px' }}>Deudas ({deudas.length})</h3>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: '#f7f7f7', textAlign: 'left' }}>
                  <th style={{ padding: 12 }}>Venta</th>
                  <th style={{ padding: 12 }}>Cliente</th>
                  <th style={{ padding: 12 }}>Estado</th>
                  <th style={{ padding: 12 }}>Saldo base</th>
                  <th style={{ padding: 12 }}>Cobrado mes</th>
                  <th style={{ padding: 12 }}>Deuda restante</th>
                </tr>
              </thead>
              <tbody>
                {deudas.map((d) => (
                  <tr key={d.id} style={{ borderTop: '1px solid #eee' }}>
                    <td style={{ padding: 12, fontWeight: 'bold' }}>#{d.cod}</td>
                    <td style={{ padding: 12 }}>{d.cod_cliente ? clientesMap[d.cod_cliente] || `ID ${d.cod_cliente}` : '—'}</td>
                    <td style={{ padding: 12 }}>{d.estado ? `${d.estado} - ${ESTADOS[d.estado]}` : '—'}</td>
                    <td style={{ padding: 12 }}>{fmtBs(d.saldoBase)}</td>
                    <td style={{ padding: 12 }}>{fmtBs(d.yaCobrado)}</td>
                    <td style={{ padding: 12, fontWeight: 'bold', color: '#b71c1c' }}>{fmtBs(d.deudaRestante)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'retrasos' && (
          <div className="print-tablas" style={{ background: 'white', borderRadius: 12, overflowX: 'auto', marginBottom: 18 }}>
            <h3 style={{ margin: '14px 16px 8px' }}>Retrasos ({retrasos.length})</h3>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: '#f7f7f7', textAlign: 'left' }}>
                  <th style={{ padding: 12 }}>Venta</th>
                  <th style={{ padding: 12 }}>Cliente</th>
                  <th style={{ padding: 12 }}>Fecha entrega</th>
                  <th style={{ padding: 12 }}>Días retraso</th>
                  <th style={{ padding: 12 }}>Estado</th>
                </tr>
              </thead>
              <tbody>
                {retrasos.map((r) => (
                  <tr key={r.id} style={{ borderTop: '1px solid #eee' }}>
                    <td style={{ padding: 12, fontWeight: 'bold' }}>#{r.cod_venta}</td>
                    <td style={{ padding: 12 }}>{r.cod_cliente ? clientesMap[r.cod_cliente] || `ID ${r.cod_cliente}` : '—'}</td>
                    <td style={{ padding: 12 }}>{r.fecha_entrega}</td>
                    <td style={{ padding: 12, color: '#b71c1c', fontWeight: 'bold' }}>{r.dias} días</td>
                    <td style={{ padding: 12 }}>{r.estado ? `${r.estado} - ${ESTADOS[r.estado]}` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'reprogramaciones' && (
          <div className="print-tablas" style={{ background: 'white', borderRadius: 12, overflowX: 'auto', marginBottom: 18 }}>
            <h3 style={{ margin: '14px 16px 8px' }}>Reprogramaciones ({reprogramaciones.length})</h3>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: '#f7f7f7', textAlign: 'left' }}>
                  <th style={{ padding: 12 }}>Venta</th>
                  <th style={{ padding: 12 }}>Cliente</th>
                  <th style={{ padding: 12 }}>Estado</th>
                  <th style={{ padding: 12 }}>Fecha entrega actual</th>
                  <th style={{ padding: 12 }}>Fecha entregado</th>
                </tr>
              </thead>
              <tbody>
                {reprogramaciones.map((p) => (
                  <tr key={p.cod_venta} style={{ borderTop: '1px solid #eee' }}>
                    <td style={{ padding: 12, fontWeight: 'bold' }}>#{p.cod_venta}</td>
                    <td style={{ padding: 12 }}>{p.cliente}</td>
                    <td style={{ padding: 12 }}>{p.estado ? `${p.estado} - ${ESTADOS[p.estado]}` : '—'}</td>
                    <td style={{ padding: 12 }}>{p.fecha_entrega || '—'}</td>
                    <td style={{ padding: 12 }}>{p.fecha_entregado || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'cruce' && (
          <div className="print-tablas" style={{ background: 'white', borderRadius: 12, overflowX: 'auto', marginBottom: 18 }}>
            <h3 style={{ margin: '14px 16px 8px' }}>Alertas cruce Ventas ({cruceAlertas.length})</h3>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: '#f7f7f7', textAlign: 'left' }}>
                  <th style={{ padding: 12 }}>Venta</th>
                  <th style={{ padding: 12 }}>Fecha pago</th>
                  <th style={{ padding: 12 }}>Cobrado</th>
                  <th style={{ padding: 12 }}>Delivery</th>
                  <th style={{ padding: 12 }}>Observación del cruce</th>
                </tr>
              </thead>
              <tbody>
                {cruceAlertas.map((a) => (
                  <tr key={a.id} style={{ borderTop: '1px solid #eee' }}>
                    <td style={{ padding: 12, fontWeight: 'bold' }}>#{a.cod_venta}</td>
                    <td style={{ padding: 12 }}>{a.fecha_pago || '—'}</td>
                    <td style={{ padding: 12 }}>{fmtBs(Number(a.total_cobrado || 0))}</td>
                    <td style={{ padding: 12 }}>{fmtBs(Number(a.delivery || 0))}</td>
                    <td style={{ padding: 12, color: '#b71c1c', fontWeight: 'bold' }}>{a.alertas.join(' · ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
