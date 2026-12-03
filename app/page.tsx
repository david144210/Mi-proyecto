'use client'
import { useState, useEffect, useRef } from 'react'
import { supabase } from '../lib/supabase'

type ProductoDestacado = {
  nombre: string
  descripcion: string
  precio: string
  imagen: string
  badge?: string
}

type PortadaConfig = {
  imagen_url: string
  link_destino: string
  activa: boolean
}

type Resena = {
  id: string
  nombre: string
  texto: string
  estrellas: number
  lugar: string | null
  carnet: string | null
  creado_en: string
}

export default function Home() {
  const [carnet, setCarnet] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [usuario, setUsuario] = useState<any>(null)
  const [tipoUsuario, setTipoUsuario] = useState<'personal' | 'cliente' | null>(null)
  const [showLogin, setShowLogin] = useState(false)
  const [menuAbierto, setMenuAbierto] = useState(false)
  const [cargando, setCargando] = useState(false)
  const [configPortada, setConfigPortada] = useState<PortadaConfig | null>(null)
  const [direccionPersonalizada, setDireccionPersonalizada] = useState('')

  // --- Reseñas de clientes ---
  const RESENAS_POR_PAGINA = 6
  const [resenas, setResenas] = useState<Resena[]>([])
  const [totalResenas, setTotalResenas] = useState(0)
  const [cargandoMasResenas, setCargandoMasResenas] = useState(false)
  const [textoResena, setTextoResena] = useState('')
  const [estrellasResena, setEstrellasResena] = useState(5)
  const [enviandoResena, setEnviandoResena] = useState(false)
  const [errorResena, setErrorResena] = useState('')
  const [eliminandoResenaId, setEliminandoResenaId] = useState<string | null>(null)

  const loginRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const carnetGuardado = localStorage.getItem('carnet')
    const tipoGuardado = localStorage.getItem('tipoUsuario')
    
    if (carnetGuardado && !usuario) {
      if (tipoGuardado === 'cliente') {
        supabase.from('clientes').select('*').eq('carnet', carnetGuardado).eq('activo', true).single()
          .then(({ data }) => { 
            if (data) { 
              setUsuario(data)
              setTipoUsuario('cliente') 
            } 
          })
      } else {
        supabase.from('personal').select('*, cargos(*)').eq('carnet', carnetGuardado).eq('estado', true).single()
          .then(({ data }) => { 
            if (data) { 
              setUsuario(data)
              setTipoUsuario('personal') 
            } 
          })
      }
    }

    const fetchPortada = async () => {
      const { data } = await supabase.from('portada_config').select('*').eq('activa', true).single()
      if (data) setConfigPortada(data)
    }
    fetchPortada()

    const handleClickOutside = (event: MouseEvent) => {
      if (loginRef.current && !loginRef.current.contains(event.target as Node)) {
        setShowLogin(false)
      }
    }
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowLogin(false)
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleEsc)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleEsc)
    }
  }, [usuario])

  useEffect(() => {
    cargarResenas()
  }, [])

  const cargarResenas = async () => {
    const { data, count } = await supabase
      .from('resenas')
      .select('*', { count: 'exact' })
      .order('creado_en', { ascending: false })
      .range(0, RESENAS_POR_PAGINA - 1)
    if (data) setResenas(data as Resena[])
    if (typeof count === 'number') setTotalResenas(count)
  }

  const cargarMasResenas = async () => {
    setCargandoMasResenas(true)
    const { data } = await supabase
      .from('resenas')
      .select('*')
      .order('creado_en', { ascending: false })
      .range(resenas.length, resenas.length + RESENAS_POR_PAGINA - 1)
    if (data && data.length > 0) {
      setResenas(prev => [...prev, ...(data as Resena[])])
    }
    setCargandoMasResenas(false)
  }

  const handlePublicarResena = async () => {
    if (!usuario) { setErrorResena('Debes iniciar sesión para dejar una reseña'); return }
    if (!textoResena.trim()) { setErrorResena('Escribe tu comentario antes de publicar'); return }

    setEnviandoResena(true)
    setErrorResena('')

    const nombreMostrado = tipoUsuario === 'personal' ? usuario.usuario : (usuario.nombre || 'Cliente')

    const { error: errorInsert } = await supabase.from('resenas').insert({
      nombre: nombreMostrado,
      texto: textoResena.trim(),
      estrellas: estrellasResena,
      lugar: null,
      carnet: usuario.carnet ?? carnet,
    })

    if (errorInsert) {
      setErrorResena('No se pudo publicar tu reseña, intenta de nuevo')
    } else {
      setTextoResena('')
      setEstrellasResena(5)
      await cargarResenas()
    }
    setEnviandoResena(false)
  }

  const puedeModerarResenas =
    tipoUsuario === 'personal' && (usuario?.es_admin || !!usuario?.cargos?.puede_ver_mk)

  const tiktokPerfil = 'https://www.tiktok.com/@muebless.is.better.bol'

  const handleCompartir = async () => {
    const shareData = {
      title: 'MuebLess is Better',
      text: 'Mira estos muebles increíbles 🎄✨',
      url: typeof window !== 'undefined' ? window.location.origin : '',
    }
    if (typeof navigator !== 'undefined' && (navigator as any).share) {
      try {
        await (navigator as any).share(shareData)
      } catch {
        // El usuario canceló el selector, no hacemos nada
      }
      return
    }
    try {
      await navigator.clipboard.writeText(shareData.url)
      alert('Enlace copiado. Pégalo en TikTok o donde quieras compartirlo.')
    } catch {
      alert('No se pudo copiar el enlace automáticamente. Cópialo desde la barra de direcciones.')
    }
  }

  const handleEliminarResena = async (id: string) => {
    if (!puedeModerarResenas) return
    setEliminandoResenaId(id)
    const { error: errorDelete } = await supabase.from('resenas').delete().eq('id', id)
    if (!errorDelete) {
      setResenas(prev => prev.filter(r => r.id !== id))
      setTotalResenas(prev => Math.max(0, prev - 1))
    }
    setEliminandoResenaId(null)
  }

  const handleLogin = async () => {
    if (!carnet || !password) { setError('Ingrese su CI y contraseña'); return }
    setCargando(true)
    setError('')
    
    const { data: persona } = await supabase.from('personal').select('*, cargos(*)').eq('carnet', carnet).eq('estado', true).single()
    
    if (persona) {
      const { data: valido } = await supabase.rpc('verificar_password', { password_input: password, hash_guardado: persona.password_hash })
      if (valido) {
        localStorage.setItem('carnet', carnet)
        localStorage.setItem('tipoUsuario', 'personal')
        setUsuario(persona)
        setTipoUsuario('personal')
        finalizarLogin()
        return
      }
    }

    const { data: cliente } = await supabase.from('clientes').select('*').eq('carnet', carnet).eq('activo', true).single()
    
    if (cliente) {
      const { data: validoCliente } = await supabase.rpc('verificar_password', { password_input: password, hash_guardado: cliente.password_hash })
      if (validoCliente) {
        localStorage.setItem('carnet', carnet)
        localStorage.setItem('tipoUsuario', 'cliente')
        setUsuario(cliente)
        setTipoUsuario('cliente')
        finalizarLogin()
        return
      }
    }

    setError('Credenciales incorrectas o usuario inactivo')
    setCargando(false)
  }

  const finalizarLogin = () => {
    setShowLogin(false)
    setMenuAbierto(false)
    setCarnet('')
    setPassword('')
    setError('')
    setCargando(false)
  }

  const handleCerrarSesion = () => {
    localStorage.removeItem('carnet')
    localStorage.removeItem('tipoUsuario')
    setUsuario(null)
    setTipoUsuario(null)
    setCarnet('')
    setPassword('')
    setShowLogin(false)
    setMenuAbierto(false)
  }

  const sucursales = [
    { nombre: 'Sucursal El Alto', dir: 'C. L. de la Vega 3623, El Alto', tel: '+591 65572015', link: 'https://maps.app.goo.gl/S6gJuAURM7S2WEzu5', wa: 'https://wa.me/59165572015' },
    { nombre: 'Sucursal La Paz', dir: 'Zona Bella Vista, C. Ignacio Sanjines, La Paz', tel: '+591 60633283', link: 'https://maps.app.goo.gl/tA2KuW5a2U66USm7', wa: 'https://wa.me/59160633283' },
    { nombre: 'Sucursal Santa Cruz (Radial 21)', dir: 'Av. Napoleon Gomez Landivar, Radial 21, Santa Cruz', tel: '+591 60044821', link: 'https://maps.app.goo.gl/f9xnUphWpvmgmLxv5', wa: 'https://wa.me/59160044821' },
    { nombre: 'Sucursal Santa Cruz (Radial 26)', dir: 'Calle Los Pachio entre 4to y 5to anillo, Radial 26, Santa Cruz', tel: '+591 60044821', link: 'https://maps.app.goo.gl/cVAo6MxgoMr5xsTK7', wa: 'https://wa.me/59160044821' },
    { nombre: 'Sucursal Cochabamba', dir: 'Av. Segunda Circunvalacion, Cochabamba', tel: '+591 61211195', link: 'https://maps.app.goo.gl/WoCYUfsSXSPRB7Vc9', wa: 'https://wa.me/59161211195' },
  ]

  const productosDestacados = [
    { nombre: 'Ropero Skan', descripcion: 'Diseño cómodo y elegante para sala moderna.', precio: 'Bs. 1250', imagen: '/productos/ropero-skan.jpg', badge: '🎄 Más vendido · Navidad' },
    { nombre: 'Esquinero para living', descripcion: 'Mueble de acero con acabado elegante para tu sala de estar.', precio: 'Bs. 530', imagen: '/productos/esquinero.jpg', badge: '✨ Ideal para regalo' },
    { nombre: 'Recibidor para sala', descripcion: 'Mueble ideal para tu sala', precio: 'Bs. 990', imagen: '/productos/recibidor.jpg' },
  ] satisfies ProductoDestacado[]

  const whatsappPrincipal = sucursales[0].wa

  const lucesNavidenas = [
    { color: '#FFE033', delay: '0s' },
    { color: '#FF3B4E', delay: '0.55s' },
    { color: '#38BDF8', delay: '1.1s' },
    { color: '#4ADE80', delay: '1.65s' },
    { color: '#FFE033', delay: '0.35s' },
    { color: '#FF3B4E', delay: '0.9s' },
    { color: '#FBBF24', delay: '1.45s' },
    { color: '#4ADE80', delay: '0.2s' },
    { color: '#FF3B4E', delay: '0.75s' },
    { color: '#38BDF8', delay: '1.3s' },
    { color: '#FFE033', delay: '1.85s' },
    { color: '#4ADE80', delay: '0.5s' },
  ]

  return (
    <div className="app-shell">
      <style>{`
        :root {
          --bg-primary: #070F1F;
          --bg-secondary: rgba(12, 23, 46, 0.72);
          --bg-card-solid: #0C172E;
          --gold-primary: #D4AF37;
          --gold-bright: #FFE033;
          --xmas-crimson: #C92A3E;
          --xmas-pine: #1B6B4E;
          --text-main: #FFFFFF;
          --text-muted: #CBD5E1;
        }

        @keyframes float { 0%, 100% { transform: translateY(0px); } 50% { transform: translateY(-12px); } }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes twinkle {
          0%, 100% { opacity: 0.35; transform: translateY(0px) scale(0.95); }
          50% { opacity: 1; transform: translateY(-6px) scale(1.18); }
        }
        @keyframes ctaShimmer {
          0% { background-position: 0% 50%; }
          50% { background-position: 100% 50%; }
          100% { background-position: 0% 50%; }
        }
        @keyframes xmasBulbToggle {
          0%, 42% {
            opacity: 1;
            transform: scale(1.12);
            box-shadow: 0 0 12px currentColor, 0 0 22px currentColor;
            filter: brightness(1.25);
          }
          48%, 92% {
            opacity: 0.14;
            transform: scale(0.9);
            box-shadow: 0 0 0 transparent;
            filter: brightness(0.45);
          }
          100% {
            opacity: 1;
            transform: scale(1.12);
            box-shadow: 0 0 12px currentColor, 0 0 22px currentColor;
            filter: brightness(1.25);
          }
        }
        @keyframes ornamentSway {
          0%, 100% { transform: rotate(-3deg); }
          50% { transform: rotate(3deg); }
        }

        .xmas-garland-bar {
          position: relative;
          width: 100%;
          overflow: hidden;
          pointer-events: none;
          padding: 8px 12px 12px;
          display: flex;
          justify-content: center;
          align-items: flex-start;
          gap: 24px;
          background: linear-gradient(180deg, rgba(21, 84, 61, 0.34), rgba(7, 15, 31, 0.08));
          border-bottom: 1px solid rgba(212, 175, 55, 0.2);
        }

        .xmas-garland-bar::before {
          content: "";
          position: absolute;
          top: 9px;
          left: 0;
          right: 0;
          height: 2px;
          background: repeating-linear-gradient(
            90deg,
            rgba(27, 107, 78, 0.85) 0px,
            rgba(27, 107, 78, 0.85) 14px,
            rgba(212, 175, 55, 0.45) 14px,
            rgba(212, 175, 55, 0.45) 22px
          );
        }

        .xmas-bulb {
          width: 11px;
          height: 15px;
          border-radius: 50% 50% 45% 45%;
          position: relative;
          z-index: 2;
          animation: xmasBulbToggle 2.2s steps(1, end) infinite;
        }

        .xmas-bulb::before {
          content: "";
          position: absolute;
          top: -4px;
          left: 50%;
          transform: translateX(-50%);
          width: 6px;
          height: 4px;
          background: #1e293b;
          border-radius: 2px 2px 0 0;
        }

        .xmas-ornament-float {
          position: fixed;
          top: 78px;
          z-index: 40;
          pointer-events: none;
          transform-origin: top center;
          animation: ornamentSway 4.5s ease-in-out infinite;
          opacity: 0.9;
        }

        .xmas-ornament-left { left: 18px; }
        .xmas-ornament-right { right: 18px; animation-delay: 1.4s; }
        
        .mascota-float {
          animation: float 4s ease-in-out infinite;
          filter: drop-shadow(0 18px 28px rgba(0, 0, 0, 0.55)) drop-shadow(0 0 22px rgba(255, 224, 51, 0.2));
        }

        .mascota-float-alt {
          animation: float 4.6s ease-in-out 1.1s infinite;
          filter: drop-shadow(0 18px 28px rgba(0, 0, 0, 0.55)) drop-shadow(0 0 22px rgba(255, 224, 51, 0.22));
        }

        .mascota-solida {
          background: transparent;
          display: block;
        }

        .mascotas-duo {
          display: flex;
          align-items: flex-end;
          justify-content: center;
          gap: 18px;
          flex-wrap: wrap;
          position: relative;
          padding: 16px;
        }

        .mascota-card-item {
          position: relative;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
        }

        .xmas-sparkle {
          position: absolute;
          color: var(--gold-bright);
          pointer-events: none;
          animation: twinkle 3.2s ease-in-out infinite;
          text-shadow: 0 0 14px rgba(255, 224, 51, 0.8);
          z-index: 3;
        }

        .xmas-ribbon-banner {
          background: linear-gradient(90deg, rgba(152, 23, 40, 0.92), rgba(12, 23, 46, 0.92) 50%, rgba(21, 84, 61, 0.92));
          border-bottom: 1px solid rgba(212, 175, 55, 0.35);
          padding: 9px 5%;
          text-align: center;
          font-size: 12.5px;
          font-weight: 600;
          letter-spacing: 0.4px;
          color: #FFF9EB;
        }
        
        .app-shell { 
          min-height: 100vh; 
          font-family: "Inter", system-ui, sans-serif; 
          background-color: var(--bg-primary);
          background-image:
            linear-gradient(180deg, rgba(7, 15, 31, 0.48) 0%, rgba(12, 23, 46, 0.42) 50%, rgba(7, 15, 31, 0.56) 100%),
            url('/fondo-principal.jpg');
          background-size: cover;
          background-position: center top;
          background-attachment: fixed;
          background-repeat: no-repeat;
          color: var(--text-main); 
          scroll-behavior: smooth;
        }
        
        .top-nav {
          display: flex; justify-content: space-between; align-items: center;
          padding: 15px 5%; background: rgba(7, 15, 31, 0.88);
          position: fixed; top: 0; width: 100%;
          z-index: 1000;
          border-bottom: 1px solid rgba(212, 175, 55, 0.25);
          box-shadow: 0 6px 28px rgba(0, 0, 0, 0.35);
          box-sizing: border-box; transition: all 0.3s ease;
        }

        .nav-links-container { display: flex; gap: 30px; align-items: center; }
        .nav-link { 
          color: var(--text-main); text-decoration: none; 
          font-size: 14px; font-weight: 500; transition: color 0.3s ease; 
        }
        .nav-link:hover { color: var(--gold-bright); }

        .hamburger { display: none; background: none; border: none; color: var(--gold-primary); font-size: 28px; cursor: pointer; }

        @media (max-width: 900px) {
          .nav-links-container {
            display: ${menuAbierto ? 'flex' : 'none'};
            flex-direction: column; position: absolute; top: 100%; left: 0; width: 100%;
            background: rgba(12, 23, 46, 0.97); padding: 25px; 
            border-bottom: 2px solid var(--gold-primary);
            box-shadow: 0 20px 40px rgba(0,0,0,0.65); z-index: 1001;
          }
          .hamburger { display: block; }
          .nav-login-desktop { display: flex; align-items: center; }
          .login-modal-responsive { right: 5% !important; top: 70px !important; width: 90% !important; max-width: 320px; }
        }

        .hero-section {
          display: flex; align-items: center; justify-content: space-between;
          padding: 135px 5% 80px; max-width: 1400px; margin: 0 auto;
          min-height: 85vh; gap: 40px; box-sizing: border-box;
          animation: fadeIn 0.8s ease-out;
        }

        .hero-title {
          font-size: clamp(3.2rem, 7vw, 5.5rem); font-weight: 800; line-height: 1.05; margin: 0;
          background: linear-gradient(135deg, #FFFFFF 0%, #FFF0A6 48%, var(--gold-primary) 100%);
          -webkit-background-clip: text; -webkit-text-fill-color: transparent;
          letter-spacing: -1px;
          filter: drop-shadow(0 6px 20px rgba(0, 0, 0, 0.45));
        }

        .xmas-pill {
          display: inline-flex; align-items: center; gap: 8px;
          background: linear-gradient(135deg, rgba(201, 42, 62, 0.42), rgba(27, 107, 78, 0.38));
          border: 1px solid rgba(212, 175, 55, 0.55);
          color: #FFF0A6;
          padding: 7px 16px;
          border-radius: 999px;
          font-size: 11.5px;
          font-weight: 700;
          letter-spacing: 1.1px;
          text-transform: uppercase;
          margin-bottom: 14px;
          box-shadow: 0 8px 20px rgba(0, 0, 0, 0.3);
        }

        .btn-gold {
          background: linear-gradient(135deg, #FFE64D, #D4AF37, #FFE033);
          background-size: 200% 200%;
          animation: ctaShimmer 4s ease infinite;
          color: #070F1F; border: none; padding: 15px 34px; 
          border-radius: 50px; font-weight: 800; cursor: pointer; 
          text-decoration: none; display: inline-flex; align-items: center; justify-content: center;
          transition: transform 0.3s ease, box-shadow 0.3s ease;
          box-shadow: 0 10px 26px rgba(212, 175, 55, 0.35), 0 0 0 1px rgba(255, 255, 255, 0.25) inset;
        }
        .btn-gold:hover { transform: translateY(-3px) scale(1.02); box-shadow: 0 16px 32px rgba(255, 224, 51, 0.48); }

        .btn-outline {
          border: 1.5px solid rgba(212, 175, 55, 0.8); color: #FFF0A6; 
          padding: 14px 32px; border-radius: 50px; text-decoration: none; font-weight: 600;
          transition: all 0.3s ease; background: rgba(12, 23, 46, 0.72);
        }
        .btn-outline:hover { background: rgba(201, 42, 62, 0.3); border-color: var(--gold-bright); color: #FFFFFF; transform: translateY(-2px); }

        .stats-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; margin-top: 42px; }
        .stats-card { 
          background: linear-gradient(160deg, rgba(12, 23, 46, 0.74), rgba(201, 42, 62, 0.14));
          padding: 20px; border-radius: 20px; 
          text-align: center; border: 1px solid rgba(212, 175, 55, 0.28);
          transition: transform 0.3s ease, border-color 0.3s ease;
          box-shadow: 0 12px 28px rgba(0, 0, 0, 0.25);
        }
        .stats-card:hover { transform: translateY(-5px); border-color: rgba(255, 224, 51, 0.55); }

        .section-padding { padding: 100px 5%; max-width: 1400px; margin: 0 auto; }
        .divider {
          height: 2px;
          background: linear-gradient(90deg, transparent, rgba(201, 42, 62, 0.55), rgba(212, 175, 55, 0.75), rgba(27, 107, 78, 0.55), transparent);
          margin: 0 5%;
        }

        .producto-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 30px; margin-top: 50px; }
        .producto-card { 
          background: var(--bg-secondary);
          border-radius: 24px; overflow: hidden; 
          border: 1px solid rgba(212, 175, 55, 0.26);
          transition: transform 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275), box-shadow 0.4s ease, border-color 0.3s ease; 
          position: relative;
          box-shadow: 0 16px 36px rgba(0, 0, 0, 0.35);
        }
        .producto-card:hover { 
          transform: translateY(-10px); 
          box-shadow: 0 28px 55px rgba(0,0,0,0.55), 0 0 28px rgba(201, 42, 62, 0.28); 
          border-color: rgba(255, 224, 51, 0.55);
        }
        .producto-card img { width: 100%; height: 240px; object-fit: cover; transition: transform 0.5s ease; }
        .producto-card:hover img { transform: scale(1.05); }

        .producto-badge {
          position: absolute; top: 16px; left: 16px; 
          background: linear-gradient(135deg, #D92B3A, #961622); color: #FFFFFF; 
          border: 1px solid rgba(255, 224, 51, 0.65);
          font-size: 11px; font-weight: 800; padding: 6px 14px; border-radius: 30px;
          letter-spacing: 0.4px; box-shadow: 0 6px 16px rgba(0,0,0,0.45);
          z-index: 2;
        }
        
        .producto-cta-row { display: flex; gap: 12px; margin-top: 20px; }
        .producto-cta-row a { 
          flex: 1; text-align: center; padding: 12px 10px; border-radius: 12px; 
          font-size: 13px; font-weight: 700; text-decoration: none; transition: all 0.25s ease;
        }
        .cta-primaria {
          background: linear-gradient(135deg, rgba(212, 175, 55, 0.2), rgba(212, 175, 55, 0.08));
          color: var(--gold-bright);
          border: 1px solid var(--gold-primary);
        }
        .cta-primaria:hover { background: var(--gold-primary); color: #070F1F; box-shadow: 0 6px 18px rgba(212, 175, 55, 0.35); }
        .cta-secundaria { color: var(--text-muted); background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.1); }
        .cta-secundaria:hover { color: var(--text-main); background: rgba(255,255,255,0.14); }

        .trust-bar {
          display: flex; flex-wrap: wrap; justify-content: center; gap: 15px 40px;
          padding: 15px 5%;
          background: rgba(12, 23, 46, 0.78);
          border-bottom: 1px solid rgba(212, 175, 55, 0.22);
          font-size: 13px; color: #E2E8F0;
        }
        .trust-bar span { display: flex; align-items: center; gap: 8px; font-weight: 500; }

        .garantia-strip {
          display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 24px;
          margin-top: 70px; padding-top: 50px; border-top: 1px solid rgba(212, 175, 55, 0.25);
        }
        .garantia-item {
          text-align: center; padding: 24px 20px;
          background: rgba(12, 23, 46, 0.68);
          border: 1px solid rgba(212, 175, 55, 0.22);
          border-radius: 20px; transition: transform 0.3s ease, border-color 0.3s ease;
        }
        .garantia-item:hover { transform: translateY(-5px); border-color: rgba(255, 224, 51, 0.45); }
        .garantia-item .icono { font-size: 32px; margin-bottom: 15px; display: inline-block; }
        .garantia-item h4 { margin: 0 0 10px 0; font-size: 15px; color: var(--text-main); font-weight: 700; }
        .garantia-item p { margin: 0; font-size: 13px; color: var(--text-muted); line-height: 1.5; }

        .testimonios-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 24px; margin-top: 50px; }
        .testimonio-card { 
          background: rgba(12, 23, 46, 0.72);
          border: 1px solid rgba(212, 175, 55, 0.24); border-radius: 24px; padding: 30px;
          position: relative; box-shadow: 0 14px 34px rgba(0,0,0,0.3);
        }
        .testimonio-stars { color: var(--gold-bright); font-size: 16px; letter-spacing: 3px; margin-bottom: 15px; }
        .testimonio-texto { color: #E2E8F0; font-size: 14px; line-height: 1.7; margin: 0 0 20px 0; font-style: italic; }
        .testimonio-autor { color: var(--text-main); font-size: 14px; font-weight: 700; }
        .testimonio-lugar { color: var(--gold-primary); font-size: 12px; margin-top: 4px; }

        .sucursal-card {
          background: var(--bg-secondary);
          padding: 30px; border-radius: 24px;
          border: 1px solid rgba(212, 175, 55, 0.24);
          transition: transform 0.3s ease, border-color 0.3s ease;
          display: flex; flex-direction: column; justify-content: space-between;
          box-shadow: 0 14px 32px rgba(0,0,0,0.3);
        }
        .sucursal-card:hover { transform: translateY(-6px); border-color: rgba(255, 224, 51, 0.45); }

        .resena-form {
          max-width: 600px; margin: 30px auto 50px;
          background: rgba(12, 23, 46, 0.78);
          border: 1px solid rgba(212, 175, 55, 0.28); border-radius: 24px; padding: 30px;
          box-shadow: 0 20px 40px rgba(0,0,0,0.35);
        }
        .resena-textarea {
          width: 100%; box-sizing: border-box; padding: 16px; border-radius: 12px;
          border: 1px solid rgba(255,255,255,0.16); background: rgba(7, 15, 31, 0.72); 
          color: white; font-family: inherit; font-size: 14px; resize: vertical; transition: border 0.3s ease;
        }
        .resena-textarea:focus { outline: none; border-color: var(--gold-primary); }

        .input-elegante {
          padding: 12px 16px; width: 100%; border-radius: 12px;
          border: 1px solid rgba(255,255,255,0.16); background: rgba(7, 15, 31, 0.72);
          color: white; margin-bottom: 12px; box-sizing: border-box; font-size: 14px;
          transition: border 0.3s ease;
        }
        .input-elegante:focus { outline: none; border-color: var(--gold-primary); }

        .whatsapp-float {
          position: fixed; bottom: 30px; right: 30px; z-index: 1200;
          background: #25D366; color: white; width: 60px; height: 60px; border-radius: 50%;
          display: flex; align-items: center; justify-content: center; font-size: 30px;
          text-decoration: none; box-shadow: 0 10px 30px rgba(37, 211, 102, 0.45);
          transition: transform 0.3s ease;
        }
        .whatsapp-float:hover { transform: scale(1.1) rotate(-5deg); }

        .diseno-3d-float {
          position: fixed; bottom: 100px; right: 30px; z-index: 1200;
          background: rgba(12, 23, 46, 0.92); color: var(--gold-primary); 
          width: 60px; height: 60px; border-radius: 50%;
          display: flex; align-items: center; justify-content: center; 
          text-decoration: none; box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45);
          border: 1px solid var(--gold-primary);
          transition: transform 0.3s ease, background 0.3s ease, color 0.3s ease;
        }
        .diseno-3d-float:hover { 
          transform: scale(1.1); 
          background: var(--gold-primary); 
          color: #070F1F; 
        }

        .tiktok-float {
          position: fixed; bottom: 170px; right: 30px; z-index: 1200;
          background: #000; color: white; width: 60px; height: 60px; border-radius: 50%;
          display: flex; align-items: center; justify-content: center;
          text-decoration: none; box-shadow: 0 10px 30px rgba(0, 0, 0, 0.55);
          border: 1px solid rgba(255,255,255,0.15);
          transition: transform 0.3s ease;
        }
        .tiktok-float:hover { transform: scale(1.1) rotate(5deg); }

        .compartir-float {
          position: fixed; bottom: 240px; right: 30px; z-index: 1200;
          background: rgba(12, 23, 46, 0.92); color: var(--gold-primary);
          width: 60px; height: 60px; border-radius: 50%;
          display: flex; align-items: center; justify-content: center;
          box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45);
          border: 1px solid var(--gold-primary);
          cursor: pointer; transition: transform 0.3s ease, background 0.3s ease, color 0.3s ease;
        }
        .compartir-float:hover { transform: scale(1.1); background: var(--gold-primary); color: #070F1F; }

        @media (max-width: 768px) {
          .app-shell {
            background-attachment: scroll;
            background-position: center top;
            background-size: 100% auto;
            background-repeat: repeat-y;
            background-image:
              linear-gradient(180deg, rgba(7, 15, 31, 0.36) 0%, rgba(12, 23, 46, 0.32) 50%, rgba(7, 15, 31, 0.44) 100%),
              url('/fondo-principal.jpg');
          }
          .producto-card,
          .garantia-item,
          .testimonio-card,
          .sucursal-card,
          .resena-form,
          .stats-card {
            backdrop-filter: none;
            -webkit-backdrop-filter: none;
            background: rgba(12, 23, 46, 0.68);
          }
          .xmas-garland-bar {
            gap: 12px;
            padding: 6px 8px 10px;
          }
          .xmas-bulb {
            width: 8px;
            height: 11px;
          }
          .xmas-ornament-float {
            display: none;
          }
          .hero-section { flex-direction: column; text-align: center; padding-top: 125px; }
          .hero-microtrust { justify-content: center; }
          .stats-grid { gap: 10px; }
          .producto-grid { grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); }
          .mascotas-duo { gap: 10px; padding: 8px; }
        }
      `}</style>

      {/* NAVBAR */}
      <nav className="top-nav">
        <div className="brand" style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <img src="/logo.jpg" alt="Logo" style={{ width: '40px', height: '40px', borderRadius: '10px', border: '1px solid rgba(212, 175, 55, 0.5)' }} />
          <span style={{ fontWeight: '800', color: 'var(--text-main)', fontSize: '18px', letterSpacing: '-0.5px' }}>
            MuebLess <span style={{ color: 'var(--gold-primary)', fontWeight: '400' }}>is Better</span> <span title="Edición Navideña" style={{ fontSize: '15px' }}>🎄</span>
          </span>
        </div>

        <div className="nav-links-container">
          <a href="#productos" className="nav-link" onClick={() => setMenuAbierto(false)}>Colección</a>
          {configPortada && <a href="#promociones" className="nav-link" onClick={() => setMenuAbierto(false)}>Promociones</a>}
          <a href="#ubicacion" className="nav-link" onClick={() => setMenuAbierto(false)}>Sucursales</a>
          <a href="/cotizador" className="nav-link">Cotizador</a>
          <a href="/productos" className="nav-link">Catálogo</a>
          
          {tipoUsuario !== 'cliente' && <a href="/sistema" className="nav-link">Sistema</a>}
          {tipoUsuario === 'cliente' && <a href="/mi-cuenta" className="nav-link" style={{ color: 'var(--gold-primary)' }}>Mis Pedidos</a>}
        </div>

        <div className="nav-login-desktop">
          {usuario ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
              <div style={{ textAlign: 'right' }}>
                <span style={{ display: 'block', fontSize: '11px', color: 'var(--gold-primary)', marginBottom: '-2px', textTransform: 'uppercase', letterSpacing: '1px' }}>
                  {tipoUsuario === 'personal' ? (usuario.cargos?.nombre || 'Personal') : `Cliente: ${usuario.codigo || ''}`}
                </span>
                <span style={{ fontSize: '14px', fontWeight: '600', color: 'var(--text-main)' }}>
                  {tipoUsuario === 'personal' ? usuario.usuario : (usuario.nombre || 'Usuario')}
                </span>
              </div>
              <button onClick={handleCerrarSesion} style={{ background: 'rgba(255, 107, 107, 0.12)', border: '1px solid #ff6b6b', color: '#ff6b6b', padding: '8px 16px', borderRadius: '50px', cursor: 'pointer', fontSize: '12px', fontWeight: '600', transition: 'all 0.3s ease' }}>Salir</button>
            </div>
          ) : (
            <button onClick={() => { setShowLogin(!showLogin); setMenuAbierto(false); }} className="btn-gold" style={{ padding: '10px 24px', fontSize: '14px' }}>Acceder</button>
          )}

          {showLogin && (
            <div ref={loginRef} className="login-modal-responsive" style={{ position: 'absolute', right: '5%', top: '75px', background: 'rgba(12, 23, 46, 0.96)', padding: '30px', borderRadius: '24px', width: '300px', border: '1px solid rgba(212, 175, 55, 0.3)', boxShadow: '0 20px 50px rgba(0,0,0,0.85)' }}>
              <h4 style={{ margin: '0 0 20px 0', textAlign: 'center', color: 'var(--text-main)', fontSize: '16px' }}>Bienvenido de nuevo ✨</h4>
              <input type="text" placeholder="Carnet / CI" value={carnet} onChange={e => setCarnet(e.target.value)} className="input-elegante" />
              <input type="password" placeholder="Contraseña" value={password} onChange={e => setPassword(e.target.value)} className="input-elegante" />
              {error && <p style={{color: '#ff6b6b', fontSize: '13px', margin: '0 0 12px 0', textAlign: 'center'}}>{error}</p>}
              
              <button onClick={handleLogin} disabled={cargando} className="btn-gold" style={{ width: '100%', marginTop: '10px', padding: '12px' }}>
                {cargando ? 'Verificando...' : 'Iniciar Sesión'}
              </button>

              <div style={{ textAlign: 'center', marginTop: '20px', borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: '15px' }}>
                <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>¿Nuevo cliente? </span>
                <a href="/registro" style={{ color: 'var(--gold-primary)', fontSize: '13px', textDecoration: 'none', fontWeight: '600' }}>Regístrate aquí</a>
              </div>
            </div>
          )}
        </div>

        <button className="hamburger" onClick={() => { setMenuAbierto(!menuAbierto); setShowLogin(false); }}>
          {menuAbierto ? '✕' : '☰'}
        </button>
      </nav>

      {/* CINTA NAVIDEÑA + SERIE DE LUCES QUE PRENDEN Y APAGAN + BARRA DE CONFIANZA */}
      <div style={{ marginTop: '70px' }}>
        <div className="xmas-ribbon-banner">
          🎄✨ Especial de Navidad: Renueva tu hogar con muebles de ingeniería a medida y entrega garantizada en toda Bolivia ✨🎁
        </div>
        <div className="xmas-garland-bar" aria-hidden="true">
          {lucesNavidenas.map((luz, idx) => (
            <span
              key={idx}
              className="xmas-bulb"
              style={{
                backgroundColor: luz.color,
                color: luz.color,
                animationDelay: luz.delay,
                marginTop: idx % 2 === 0 ? '2px' : '11px',
              }}
            />
          ))}
        </div>
        <div className="trust-bar">
          <span>💎 Calidad Premium Minimalista</span>
          <span>🚚 Envío a 5 sucursales en Bolivia</span>
          <span>🛡️ Respaldo directo de fábrica</span>
          <span>💳 Facilidades de pago seguras</span>
        </div>
      </div>

{/* ESFERAS NAVIDEÑAS REALISTAS LATERALES (SOLO ESCRITORIO) */}
<div className="xmas-ornament-float xmas-ornament-left" aria-hidden="true">
  <svg width="68" height="126" viewBox="0 0 68 126" fill="none">
    <defs>
      <radialGradient id="bolaRoja3D" cx="34%" cy="28%" r="70%">
        <stop offset="0%" stopColor="#FF9AA6" />
        <stop offset="22%" stopColor="#E02438" />
        <stop offset="68%" stopColor="#9E1120" />
        <stop offset="100%" stopColor="#42040B" />
      </radialGradient>
      <linearGradient id="casquilloOro" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stopColor="#8C6214" />
        <stop offset="35%" stopColor="#FFF099" />
        <stop offset="65%" stopColor="#D4AF37" />
        <stop offset="100%" stopColor="#6E4A0B" />
      </linearGradient>
      <radialGradient id="reflejoLuz" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.85" />
        <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
      </radialGradient>
    </defs>

    {/* Hilo fino */}
    <line x1="34" y1="0" x2="34" y2="30" stroke="#E8C968" strokeWidth="1.4" />
    <circle cx="34" cy="30" r="3.5" stroke="#FFE066" strokeWidth="1.4" fill="none" />

    {/* Casquillo metálico */}
    <rect x="27" y="33" width="14" height="9" rx="2" fill="url(#casquilloOro)" />
    <line x1="28" y1="36" x2="40" y2="36" stroke="#FFF8C9" strokeWidth="0.8" opacity="0.7" />

    {/* Bola roja con volumen 3D */}
    <circle cx="34" cy="72" r="28" fill="url(#bolaRoja3D)" />

    {/* Banda dorada sutil con relieve */}
    <path
      d="M7.5 65C20 75 48 75 60.5 65"
      stroke="url(#casquilloOro)"
      strokeWidth="3"
      strokeLinecap="round"
      opacity="0.9"
    />
    <path
      d="M8.5 79C20.5 89 47.5 89 59.5 79"
      stroke="url(#casquilloOro)"
      strokeWidth="2"
      strokeLinecap="round"
      opacity="0.75"
    />

    {/* Brillo especular superior izquierdo */}
    <ellipse
      cx="24"
      cy="55"
      rx="8"
      ry="5"
      transform="rotate(-28 24 55)"
      fill="url(#reflejoLuz)"
    />
    <circle cx="20" cy="52" r="2.2" fill="#FFFFFF" opacity="0.9" />
  </svg>
</div>

<div className="xmas-ornament-float xmas-ornament-right" aria-hidden="true">
  <svg width="68" height="126" viewBox="0 0 68 126" fill="none">
    <defs>
      <radialGradient id="bolaDorada3D" cx="34%" cy="28%" r="70%">
        <stop offset="0%" stopColor="#FFF7B2" />
        <stop offset="28%" stopColor="#F2C94C" />
        <stop offset="72%" stopColor="#B8861B" />
        <stop offset="100%" stopColor="#4A3104" />
      </radialGradient>
      <linearGradient id="casquilloPlataOro" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stopColor="#7A5612" />
        <stop offset="40%" stopColor="#FFF6B8" />
        <stop offset="100%" stopColor="#634308" />
      </linearGradient>
      <radialGradient id="reflejoLuzDer" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.85" />
        <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
      </radialGradient>
    </defs>

    {/* Hilo fino */}
    <line x1="34" y1="0" x2="34" y2="30" stroke="#E8C968" strokeWidth="1.4" />
    <circle cx="34" cy="30" r="3.5" stroke="#FFE066" strokeWidth="1.4" fill="none" />

    {/* Casquillo metálico */}
    <rect x="27" y="33" width="14" height="9" rx="2" fill="url(#casquilloPlataOro)" />

    {/* Bola dorada con volumen 3D */}
    <circle cx="34" cy="72" r="28" fill="url(#bolaDorada3D)" />

    {/* Detalle festivo */}
    <path
      d="M7 72C20 61 48 61 61 72"
      stroke="#FFF9D6"
      strokeWidth="2"
      strokeLinecap="round"
      opacity="0.65"
    />

    {/* Brillo especular */}
    <ellipse
      cx="24"
      cy="55"
      rx="8"
      ry="5"
      transform="rotate(-28 24 55)"
      fill="url(#reflejoLuzDer)"
    />
    <circle cx="20" cy="52" r="2.2" fill="#FFFFFF" opacity="0.9" />
  </svg>
</div>

      {/* HERO SECTION */}
      <div className="hero-section">
        <div className="hero-text">
          <span className="xmas-pill">
            <span>🎁</span> Edición Navideña · Ingeniería de Interiores
          </span>
          <span style={{ color: 'var(--gold-primary)', fontSize: '12px', letterSpacing: '3px', textTransform: 'uppercase', fontWeight: '700', display: 'block', marginBottom: '12px', textShadow: '0 2px 8px rgba(0,0,0,0.7)' }}>
            Más que muebles, ingeniería de interiores
          </span>
          <h1 className="hero-title">
            MuebLess<br/>is Better.
          </h1>
          <p style={{ color: '#F1F5F9', lineHeight: '1.8', fontSize: '1.15rem', maxWidth: '510px', margin: '20px 0 30px 0', textShadow: '0 2px 12px rgba(0,0,0,0.75)' }}>
            Estrena el mueble exacto que tu hogar merece estas fiestas. Acabados impecables en acero y melamina, diseño a medida y entrega garantizada.
          </p>
          <div style={{ display: 'flex', gap: '15px', flexWrap: 'wrap' }}>
            <button
              className="btn-gold"
              onClick={() => { window.location.href = tipoUsuario === 'cliente' ? '/mi-cuenta' : '/registro' }}
            >
              Descubrir Colección 🎄
            </button>
            <a href="/cotizador" className="btn-outline">Cotizar a Medida ✨</a>
          </div>
          <div className="hero-microtrust" style={{ display: 'flex', flexWrap: 'wrap', gap: '20px', marginTop: '24px', textShadow: '0 2px 8px rgba(0,0,0,0.75)' }}>
            <span style={{ fontSize: '13px', color: '#F1F5F9', display: 'flex', alignItems: 'center', gap: '6px' }}>✔️ Cotización sin compromiso</span>
            <span style={{ fontSize: '13px', color: '#F1F5F9', display: 'flex', alignItems: 'center', gap: '6px' }}>✔️ Atención inmediata</span>
            <span style={{ fontSize: '13px', color: 'var(--gold-bright)', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: '600' }}>⭐ +1,000 hogares equipados</span>
          </div>
          
          <div className="stats-grid">
            {[{ n: '5', t: 'Sucursales' }, { n: '10+', t: 'Años Experiencia' }, { n: '100%', t: 'Satisfacción' }].map((s, i) => (
              <div key={i} className="stats-card">
                <div style={{ color: 'var(--gold-bright)', fontWeight: '800', fontSize: '25px' }}>{s.n}</div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>{s.t}</div>
              </div>
            ))}
          </div>
        </div>

        <div style={{ textAlign: 'center', flex: '1.15', display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
          <div className="mascotas-duo">
            <span className="xmas-sparkle" style={{ top: '4px', left: '12px', fontSize: '20px', animationDelay: '0s' }}>✦</span>
            <span className="xmas-sparkle" style={{ top: '12px', right: '14px', fontSize: '16px', animationDelay: '1.1s' }}>❄</span>
            <span className="xmas-sparkle" style={{ bottom: '10px', left: '20px', fontSize: '16px', animationDelay: '0.6s' }}>✦</span>
            <span className="xmas-sparkle" style={{ bottom: '6px', right: '18px', fontSize: '20px', animationDelay: '1.7s' }}>✦</span>

            <div className="mascota-card-item">
              <img
                src="/mascota-navidad.png"
                alt="Mascota Navideña MuebLess is Better"
                className="mascota-float mascota-solida"
                style={{ width: '100%', maxWidth: '290px', objectFit: 'contain' }}
              />
            </div>

            <div className="mascota-card-item">
              <img
                src="/mascota-mujer.png"
                alt="Mascota Femenina Navideña MuebLess is Better"
                className="mascota-float-alt mascota-solida"
                style={{ width: '100%', maxWidth: '300px', objectFit: 'contain' }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* PROMOCIONES */}
      {configPortada && configPortada.activa && (
        <section id="promociones" style={{ padding: '60px 5%', textAlign: 'center', background: 'rgba(12, 23, 46, 0.45)', borderTop: '1px solid rgba(212, 175, 55, 0.18)' }}>
          <div style={{ maxWidth: '1400px', margin: '0 auto' }}>
            <h2 style={{ fontSize: '2rem', color: 'var(--text-main)', marginBottom: '40px', fontWeight: '800', textShadow: '0 2px 10px rgba(0,0,0,0.7)' }}>🎄 Oportunidades <span style={{ color: 'var(--gold-primary)' }}>Exclusivas</span></h2>
            <a href={configPortada.link_destino} style={{ display: 'inline-block', borderRadius: '24px', overflow: 'hidden', boxShadow: '0 20px 50px rgba(0,0,0,0.55)', transition: 'transform 0.3s ease' }} className="promo-banner-hover">
              <img src={configPortada.imagen_url} alt="Banner Promocional" style={{ width: '100%', maxWidth: '1000px', display: 'block' }} />
            </a>
          </div>
        </section>
      )}

      <div className="divider"></div>

      {/* PRODUCTOS DESTACADOS */}
      <div id="productos" className="section-padding">
        <div style={{ textAlign: 'center', marginBottom: '60px', textShadow: '0 2px 10px rgba(0,0,0,0.7)' }}>
          <span style={{ color: 'var(--gold-primary)', fontSize: '12px', letterSpacing: '2px', textTransform: 'uppercase', fontWeight: '700' }}>Catálogo Navideño</span>
          <h2 style={{ fontSize: '2.5rem', color: 'var(--text-main)', marginTop: '10px' }}>Selección <span style={{ color: 'var(--gold-primary)' }}>Destacada</span> ✨</h2>
          <p style={{ color: '#F1F5F9', fontSize: '15px', maxWidth: '600px', margin: '15px auto 0' }}>Piezas diseñadas para transformar la estética de tu hogar con máxima funcionalidad en estas fiestas.</p>
        </div>
        
        <div className="producto-grid">
          {productosDestacados.map((p, i) => (
            <div key={i} className="producto-card">
              <div style={{ position: 'relative', overflow: 'hidden' }}>
                {p.badge && <span className="producto-badge">{p.badge}</span>}
                <img src={p.imagen} alt={p.nombre} />
              </div>
              <div style={{ padding: '24px' }}>
                <h3 style={{ margin: '0 0 8px 0', fontSize: '1.2rem', fontWeight: '700' }}>{p.nombre}</h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '14px', lineHeight: '1.6', marginBottom: '15px' }}>{p.descripcion}</p>
                <div style={{ color: 'var(--gold-bright)', fontSize: '1.45rem', fontWeight: '800' }}>{p.precio}</div>
                
                <div className="producto-cta-row">
                  <a
                    className="cta-primaria"
                    href={`${whatsappPrincipal}?text=${encodeURIComponent(`Hola, me interesa el diseño ${p.nombre} (${p.precio}). ¿Me podrían brindar más información?`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Cotizar ahora
                  </a>
                  <a className="cta-secundaria" href="/productos">Ver detalles</a>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* REDUCCIÓN DE FRICCIÓN (Garantías) */}
        <div className="garantia-strip">
          <div className="garantia-item">
            <span className="icono">🚚</span>
            <h4>Logística Coordinada</h4>
            <p>Retiro en sucursal o coordinación de envío directo a tu puerta vía WhatsApp.</p>
          </div>
          <div className="garantia-item">
            <span className="icono">🛡️</span>
            <h4>Calidad Garantizada</h4>
            <p>Respaldo total del fabricante. Cada pieza pasa por estrictos controles.</p>
          </div>
          <div className="garantia-item">
            <span className="icono">💳</span>
            <h4>Inversión Inteligente</h4>
            <p>Consulta nuestras excelentes opciones de pago fraccionado en sucursal.</p>
          </div>
          <div className="garantia-item">
            <span className="icono">📐</span>
            <h4>Asesoría Espacial</h4>
            <p>Expertos listos para ayudarte a elegir las dimensiones perfectas.</p>
          </div>
        </div>
      </div>

      <div className="divider"></div>

      {/* RESEÑAS Y SOCIAL PROOF */}
      <div className="section-padding">
        <div style={{ textAlign: 'center', marginBottom: '40px', textShadow: '0 2px 10px rgba(0,0,0,0.7)' }}>
          <span style={{ color: 'var(--gold-primary)', fontSize: '12px', letterSpacing: '2px', textTransform: 'uppercase', fontWeight: '700' }}>Testimonios</span>
          <h2 style={{ fontSize: '2.5rem', color: 'var(--text-main)', marginTop: '10px' }}>Experiencias reales</h2>
          {!usuario && (
            <p style={{ color: '#F1F5F9', fontSize: '15px', marginTop: '15px' }}>
              Nos encanta escuchar a nuestra comunidad. Inicia sesión para compartir tu experiencia.
            </p>
          )}
        </div>

        {usuario && (
          <div className="resena-form">
            <h4 style={{ margin: '0 0 15px 0', color: 'var(--gold-primary)' }}>Califica tu mueble</h4>
            <div style={{ display: 'flex', gap: '8px', marginBottom: '20px' }}>
              {[1, 2, 3, 4, 5].map(n => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setEstrellasResena(n)}
                  style={{ background: 'none', border: 'none', fontSize: '28px', cursor: 'pointer', padding: '0', transition: 'transform 0.2s', color: n <= estrellasResena ? 'var(--gold-bright)' : 'rgba(255,255,255,0.15)' }}
                  aria-label={`${n} estrellas`}
                >
                  ★
                </button>
              ))}
            </div>
            <textarea
              value={textoResena}
              onChange={e => setTextoResena(e.target.value)}
              placeholder="¿Qué te pareció la calidad y el diseño?..."
              className="resena-textarea"
              rows={4}
            />
            {errorResena && <p style={{ color: '#ff6b6b', fontSize: '13px', margin: '10px 0 0 0' }}>{errorResena}</p>}
            <button onClick={handlePublicarResena} disabled={enviandoResena} className="btn-gold" style={{ marginTop: '20px', width: '100%' }}>
              {enviandoResena ? 'Publicando...' : 'Compartir reseña'}
            </button>
          </div>
        )}

        <div className="testimonios-grid">
          {resenas.length === 0 && (
            <p style={{ color: 'var(--text-muted)', gridColumn: '1 / -1', textAlign: 'center', padding: '40px' }}>
              Aún no hay reseñas publicadas. ¡Sé el primero en inspirar a otros!
            </p>
          )}
          {resenas.map((r) => (
            <div key={r.id} className="testimonio-card">
              <div className="testimonio-stars">{'★'.repeat(r.estrellas)}{'☆'.repeat(5 - r.estrellas)}</div>
              <p className="testimonio-texto">"{r.texto}"</p>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: 'rgba(212, 175, 55, 0.16)', border: '1px solid rgba(212, 175, 55, 0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--gold-bright)', fontWeight: 'bold', fontSize: '16px' }}>
                  {r.nombre.charAt(0).toUpperCase()}
                </div>
                <div>
                  <div className="testimonio-autor">{r.nombre}</div>
                  {r.lugar && <div className="testimonio-lugar">{r.lugar}</div>}
                </div>
              </div>

              {puedeModerarResenas && (
                <button
                  onClick={() => handleEliminarResena(r.id)}
                  disabled={eliminandoResenaId === r.id}
                  style={{ position: 'absolute', top: '20px', right: '20px', background: 'none', border: 'none', color: '#ff6b6b', fontSize: '18px', cursor: 'pointer', opacity: '0.6', transition: 'opacity 0.2s' }}
                  title="Eliminar reseña (solo Marketing/Admin)"
                >
                  {eliminandoResenaId === r.id ? '⏳' : '🗑'}
                </button>
              )}
            </div>
          ))}
        </div>

        {resenas.length < totalResenas && (
          <div style={{ textAlign: 'center', marginTop: '30px' }}>
            <button
              onClick={cargarMasResenas}
              disabled={cargandoMasResenas}
              className="btn-gold"
              style={{ padding: '12px 28px', fontSize: '14px' }}
            >
              {cargandoMasResenas ? 'Cargando...' : `Ver más reseñas (${totalResenas - resenas.length} más)`}
            </button>
          </div>
        )}
      </div>

      <div className="divider"></div>

      {/* SUCURSALES (Diseño Limpio) */}
      <div id="ubicacion" className="section-padding">
        <div style={{ textAlign: 'center', marginBottom: '50px', textShadow: '0 2px 10px rgba(0,0,0,0.7)' }}>
          <h2 style={{ fontSize: '2.5rem', color: 'var(--text-main)' }}>Nuestras <span style={{ color: 'var(--gold-primary)' }}>Sucursales</span></h2>
          <p style={{ color: '#F1F5F9', marginTop: '10px' }}>Encuentra el punto MuebLess is Better más cercano a ti o comparte nuestra ubicación.</p>
        </div>
        
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '25px' }}>
          {sucursales.map((s, i) => (
            <div key={i} className="sucursal-card">
              <div>
                <h4 style={{ color: 'var(--text-main)', margin: '0 0 12px 0', fontSize: '1.2rem' }}>{s.nombre}</h4>
                <p style={{ fontSize: '14px', color: 'var(--text-muted)', lineHeight: '1.5', minHeight: '42px' }}>{s.dir}</p>
              </div>
              <div style={{ marginTop: '25px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <a href={s.wa} target="_blank" rel="noopener noreferrer" style={{ flex: 1, textAlign: 'center', background: '#25D366', color: 'white', padding: '10px 8px', borderRadius: '12px', fontSize: '12px', fontWeight: '600', textDecoration: 'none' }}>WhatsApp</a>
                  <a href={s.link} target="_blank" rel="noopener noreferrer" style={{ flex: 1, textAlign: 'center', border: '1px solid rgba(255,255,255,0.25)', color: 'var(--text-main)', padding: '10px 8px', borderRadius: '12px', fontSize: '12px', fontWeight: '600', textDecoration: 'none' }}>Ver Mapa</a>
                </div>
                <a 
                  href={`${whatsappPrincipal}?text=${encodeURIComponent(`Hola, quiero compartir la ubicación de la *${s.nombre}*:\nDirección: ${s.dir}\nMapa: ${s.link}`)}`} 
                  target="_blank" 
                  rel="noopener noreferrer" 
                  style={{ textAlign: 'center', background: 'rgba(212, 175, 55, 0.14)', border: '1px solid var(--gold-primary)', color: 'var(--gold-bright)', padding: '8px', borderRadius: '12px', fontSize: '12px', fontWeight: '600', textDecoration: 'none', transition: 'background 0.2s' }}
                >
                  📤 Compartir esta tienda por WhatsApp
                </a>
              </div>
            </div>
          ))}
        </div>

        {/* COMPARTIR DIRECCIÓN O REFERENCIA PERSONALIZADA */}
        <div style={{ background: 'rgba(12, 23, 46, 0.78)', padding: '30px', borderRadius: '24px', border: '1px solid rgba(212, 175, 55, 0.3)', maxWidth: '700px', margin: '50px auto 0', textAlign: 'center', boxShadow: '0 18px 40px rgba(0,0,0,0.35)' }}>
          <h4 style={{ color: 'var(--text-main)', margin: '0 0 10px 0', fontSize: '1.2rem' }}>¿Deseas compartir una dirección o referencia propia?</h4>
          <p style={{ fontSize: '14px', color: 'var(--text-muted)', marginBottom: '20px' }}>Escribe tu ubicación exacta para envíos, entregas o proyectos y envíala directamente por WhatsApp:</p>
          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
            <input 
              type="text" 
              placeholder="Ej: Av. Principal, Calle 3, Edificio Los Pinos..." 
              value={direccionPersonalizada} 
              onChange={e => setDireccionPersonalizada(e.target.value)} 
              className="input-elegante"
              style={{ flex: '1', margin: '0', minWidth: '220px' }}
            />
            <a 
              href={direccionPersonalizada.trim() ? `${whatsappPrincipal}?text=${encodeURIComponent(`Hola, esta es la dirección/ubicación que deseo compartir para mi proyecto o entrega en MuebLess is Better: ${direccionPersonalizada}`)}` : '#'} 
              onClick={(e) => { if(!direccionPersonalizada.trim()) e.preventDefault(); }}
              target="_blank" 
              rel="noopener noreferrer" 
              className="btn-gold" 
              style={{ padding: '12px 24px', fontSize: '14px', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
            >
              Enviar por WhatsApp
            </a>
          </div>
        </div>
      </div>

      {/* FOOTER PREMIUM */}
      <footer style={{ padding: '60px 5%', textAlign: 'center', background: 'rgba(7, 15, 31, 0.88)', borderTop: '2px solid rgba(212, 175, 55, 0.28)' }}>
        <h2 style={{ color: 'var(--text-main)', margin: '0 0 10px 0', fontSize: '1.5rem', letterSpacing: '-0.5px' }}>
          MuebLess <span style={{ color: 'var(--gold-primary)', fontWeight: '400' }}>is Better</span> 🎄
        </h2>
        <p style={{ color: '#FFF0A6', fontSize: '13.5px', margin: '0 0 18px 0' }}>
          ¡Feliz Navidad y próspero Año Nuevo con espacios que inspiran!
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '24px', margin: '20px 0 30px', fontSize: '13px', color: 'var(--text-muted)' }}>
          <span>🛡️ Garantía Absoluta</span>
          <span>💳 Inversión Segura</span>
          <span>🚚 Cobertura Nacional</span>
        </div>
        <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: '13px' }}>© 2026 MuebLess is Better Bolivia. Diseñado para espacios excepcionales.</p>
      </footer>

      {/* BOTÓN FLOTANTE TIKTOK */}
      <a href={tiktokPerfil} target="_blank" rel="noopener noreferrer" className="tiktok-float" aria-label="Síguenos en TikTok" title="Síguenos en TikTok">
        <svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor">
          <path d="M16.6 5.82s.51.5 0 0A4.278 4.278 0 0 1 15.54 3h-3.09v12.4a2.592 2.592 0 0 1-2.59 2.5c-1.42 0-2.6-1.16-2.6-2.6 0-1.72 1.66-3.01 3.37-2.48V9.66c-3.45-.46-6.47 2.22-6.47 5.64 0 3.33 2.76 5.7 5.69 5.7 3.14 0 5.69-2.55 5.69-5.7V9.01a7.35 7.35 0 0 0 4.3 1.38V7.3s-1.88.09-3.24-1.48z"/>
        </svg>
      </a>

      {/* BOTÓN FLOTANTE COMPARTIR */}
      <button onClick={handleCompartir} className="compartir-float" aria-label="Compartir" title="Compartir">
        <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="18" cy="5" r="3"></circle>
          <circle cx="6" cy="12" r="3"></circle>
          <circle cx="18" cy="19" r="3"></circle>
          <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
          <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
        </svg>
      </button>

      {/* BOTÓN FLOTANTE DISEÑO 3D */}
      <a href="/clientes/3d" className="diseno-3d-float" aria-label="Abrir diseñador 3D" title="Creador y Diseñador 3D">
        <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
          <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
          <line x1="12" y1="22.08" x2="12" y2="12"></line>
        </svg>
      </a>

      {/* BOTÓN FLOTANTE WHATSAPP */}
      <a href={whatsappPrincipal} target="_blank" rel="noopener noreferrer" className="whatsapp-float" aria-label="Atención inmediata por WhatsApp" title="Escríbenos por WhatsApp">
        <svg viewBox="0 0 24 24" width="32" height="32" fill="currentColor">
          <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
        </svg>
      </a>
    </div>
  )
}