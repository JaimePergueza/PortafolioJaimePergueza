import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { projectsIn } from "./projects";
import { stopFor } from "./tour";

const assetUrl = (path) => `${import.meta.env.BASE_URL}${path}`;

function Qr({ text }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(text, { margin: 1, width: 220, color: { dark: "#0b0f16", light: "#ffffff" } }).then((url) => alive && setSrc(url));
    return () => {
      alive = false;
    };
  }, [text]);
  return src ? <img className="pg-qr" src={src} alt={`Código QR para abrir ${text}`} width="100" height="100" /> : null;
}

function Video({ video }) {
  const [play, setPlay] = useState(false);
  const crop = video.crop;
  // Video vertical con barras negras incrustadas: se recorta la ventana a la franja del juego.
  // El reproductor vertical se centra y se escala al ancho de la franja (unidades cqw del contenedor).
  const frameHeight = crop ? `${((crop.frameH / crop.frameW) * 100).toFixed(2)}cqw` : undefined;
  const thumbStyle = crop
    ? {
        backgroundImage: `url(https://i.ytimg.com/vi/${video.id}/hqdefault.jpg)`,
        backgroundSize: `${((crop.imgW / crop.w) * 100).toFixed(2)}cqw auto`,
        backgroundPosition: `-${((crop.x / crop.w) * 100).toFixed(2)}cqw -${((crop.y / crop.w) * 100).toFixed(2)}cqw`,
      }
    : { backgroundImage: `url(https://i.ytimg.com/vi/${video.id}/hqdefault.jpg)` };
  return (
    <div className={`pg-video ${video.vertical ? "is-vertical" : ""} ${crop ? "is-cropped" : ""}`} style={crop ? { aspectRatio: `${crop.w} / ${crop.h}` } : undefined}>
      {play ? (
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&rel=0`}
          title={video.title}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          style={crop ? { height: frameHeight, top: "50%", transform: "translateY(-50%)" } : undefined}
        />
      ) : (
        <button type="button" onClick={() => setPlay(true)} aria-label={`Reproducir: ${video.title}`} style={thumbStyle}>
          <span aria-hidden="true">▶</span>
        </button>
      )}
    </div>
  );
}

// En pantallas con puntero preciso (PC) se muestra el QR del póster AR; en móvil basta el enlace.
function useDesktop() {
  const query = "(hover: hover) and (pointer: fine)";
  const [match, setMatch] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatch(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return match;
}

export function HoloCard({ zone, index }) {
  const desktop = useDesktop();
  const list = projectsIn(zone);
  const project = list[index];
  if (!project || zone === "biblioteca") return null;
  if (zone === "codigo") return null;
  const hasMedia = Boolean(project.video);
  return (
    <article className="holo" key={project.id} aria-live="polite">
      <div className="holo-top">
        <span>{project.tag}</span>
      </div>
      <h2>{project.title}</h2>
      <div className={`holo-body ${hasMedia ? "has-media" : ""}`}>
        <div>
          <p>{project.description}</p>
          {project.image && (
            <div className="pg-ar">
              <img className="pg-poster" src={assetUrl(project.image.src)} alt={project.image.alt} />
              <div className="pg-actions">
                {project.qr && desktop && <Qr text={project.url} />}
                {project.url && (
                  <a className="pg-link" href={project.url} target="_blank" rel="noopener noreferrer">
                    {project.linkLabel} ↗
                  </a>
                )}
              </div>
              {project.qr && desktop && <p className="pg-qr-note">Escanea el código con tu móvil y apunta la cámara a la imagen.</p>}
            </div>
          )}
          {!project.image && project.url && (
            <a className="pg-link" href={project.url} target="_blank" rel="noopener noreferrer">
              {project.linkLabel} ↗
            </a>
          )}
        </div>
        {hasMedia && <Video video={project.video} />}
      </div>
    </article>
  );
}

// Índice final: todos los proyectos, en el orden del recorrido; cada uno lleva a su lugar.
export function HoloEnd({ onTop, onGo }) {
  const order = ["espejo", "biblioteca", "codigo"];
  const where = { espejo: "Espejo", biblioteca: "Biblioteca", codigo: "Escritorio" };
  return (
    <article className="holo holo-end">
      <div className="holo-top">
        <span>Índice del recorrido</span>
      </div>
      <h2>Jaime Pergueza</h2>
      <ol className="end-index">
        {order.flatMap((zone) =>
          projectsIn(zone).map((project, index, list) => (
            <li key={project.id}>
              <button type="button" onClick={() => onGo(stopFor(zone, index, list.length))}>
                <span>{project.title}</span>
                <small>{where[zone]}</small>
              </button>
            </li>
          )),
        )}
      </ol>
      <button type="button" className="pg-link" onClick={onTop} style={{ background: "none", cursor: "pointer" }}>
        Volver al inicio
      </button>
    </article>
  );
}
