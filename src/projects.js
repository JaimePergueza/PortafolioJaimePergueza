// Proyectos del portafolio. `crop` recorta un video vertical con barras negras a su franja útil (coordenadas sobre la miniatura 480x360). Los videos se incrustan desde YouTube (no pesan en GitHub Pages).
export const projects = [
  {
    id: "tesis",
    zone: "espejo",
    title: "Simulador VR de microbiología",
    tag: "Tesis · Unreal Engine 5.7",
    description:
      "Simulador de realidad virtual para prácticas de laboratorio de microbiología, desarrollado en Unreal Engine como parte de una tesis en la que se evaluó su usabilidad y aceptabilidad.",
    video: { id: "tGA_Ipu4ft4", title: "Laboratorio de microbiología en realidad virtual", vertical: false },
  },
  {
    id: "poster-ar",
    zone: "espejo",
    title: "Póster de realidad aumentada",
    tag: "Realidad aumentada",
    description:
      "Apunta la cámara de tu móvil a la imagen y el póster de Rick cobrará vida. Ábrelo desde el teléfono y permite el acceso a la cámara.",
    url: "https://poster-realidad-aumentada.vercel.app/",
    linkLabel: "Abrir experiencia AR",
    image: { src: "proyectos/rick-poster.jpg", alt: "Imagen que activa la experiencia de realidad aumentada" },
    qr: true,
  },
  {
    // Proyecto aparte del póster de Rick: el videojuego de Mario Bros en realidad aumentada.
    id: "mario-ar",
    zone: "espejo",
    title: "Mario Bros AR",
    tag: "Realidad aumentada · Unity",
    description: "Reinterpretación del clásico Mario Bros como videojuego de realidad aumentada, desarrollado en Unity.",
    video: { id: "DixRLwHphtg", title: "Mario Bros AR: videojuego de realidad aumentada en Unity", crop: { x: 160, y: 144, w: 162, h: 72, imgW: 480, imgH: 360, frameW: 576, frameH: 1280 } },
  },

  {
    id: "muelle",
    zone: "codigo",
    title: "Muelle",
    tag: "XTASIS Studio · Web 3D",
    description: "Costa en movimiento: una experiencia web con intro animada.",
    url: "https://muelle-sooty.vercel.app/",
    linkLabel: "Visitar proyecto",
    cover: "proyectos/muelle.jpg",
  },
  {
    id: "coffee",
    zone: "codigo",
    title: "XTASIS Coffee Lab",
    tag: "XTASIS Studio · Web 3D",
    description: "Escena 3D interactiva para un laboratorio de café.",
    url: "https://xtasiscoffeelab.vercel.app/",
    linkLabel: "Visitar proyecto",
    cover: "proyectos/coffee.jpg",
  },
  {
    id: "tesis-presentacion",
    zone: "biblioteca",
    title: "Presentación de la tesis",
    tag: "Tesis · UPEC · Computación",
    description: "«La realidad virtual en la prevención de riesgos laborales»: presentación interactiva de mi tesis.",
    url: "https://tesispresentacionjaime.vercel.app/",
    linkLabel: "Ver presentación",
    cover: "proyectos/tesis.jpg",
    book: "libro003",
    shelfTitle: "Tesis",
  },
  {
    id: "sistema-solar",
    zone: "biblioteca",
    title: "Sistema Solar 3D",
    tag: "Recorrido interactivo",
    description: "Recorrido interactivo por el sistema solar que parte del origen del universo, hace 13.800 millones de años. Avanza con W y retrocede con S.",
    url: "https://sistema-solar-3d-xs.vercel.app/",
    linkLabel: "Visitar proyecto",
    cover: "proyectos/ignicion.jpg",
    book: "libro009",
    shelfTitle: "Sistema Solar",
  },
];

export const projectsIn = (zone) => projects.filter((project) => project.zone === zone);
