import { useMemo, useState } from "react";
import QRCode from "qrcode";
import { projectsIn } from "./projects";
import { stopFor } from "./tour";

const assetUrl = (path) => `${import.meta.env.BASE_URL}${path}`;

function Qr({ text }) {
  const { size, path } = useMemo(() => {
    const { modules } = QRCode.create(text, { errorCorrectionLevel: "M" });
    // Four quiet modules keep the code scannable on top of the mirror.
    const margin = 4;
    const path = [];
    for (let row = 0; row < modules.size; row++) {
      for (let col = 0; col < modules.size; col++) {
        if (modules.get(row, col)) path.push("M" + (col+margin) + "," + (row+margin) + "h1v1h-1z");
      }
    }
    return { size: modules.size + margin * 2, path: path.join("") };
  }, [text]);
  return (
    <svg className="pg-qr" viewBox={"0 0 " + size + " " + size} width="100" height="100" role="img" aria-label="Código QR para abrir la experiencia de realidad aumentada" shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#0b0f16" />
    </svg>
  );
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

export function HoloCard({ zone, index }) {
  const list = projectsIn(zone);
  const project = list[index];
  if (!project || zone === "biblioteca") return null;
  if (zone === "codigo") return null;
  const hasMedia = Boolean(project.video);
  const showQr = Boolean(project.qr && project.url);
  return (
    <article className={showQr ? "holo holo--poster-ar" : "holo"} key={project.id} aria-live="polite">
      <div className="holo-top">
        <span>{project.tag}</span>
      </div>
      <h2>{project.title}</h2>
      <div className={`holo-body ${hasMedia ? "has-media" : ""}`}>
        <div>
          <p>{project.description}</p>
          {project.image && (
            <div className="pg-ar">
              {showQr ? (
                <a className="pg-poster-open" href={assetUrl(project.image.src)} target="_blank" rel="noopener noreferrer" aria-label="Ver el póster a tamaño completo">
                  <img className="pg-poster" src={assetUrl(project.image.src)} alt={project.image.alt} />
                </a>
              ) : (
                <img className="pg-poster" src={assetUrl(project.image.src)} alt={project.image.alt} />
              )}
              <div className="pg-actions">
                {showQr && <Qr text={project.url} />}
                {project.url && (
                  <a className="pg-link" href={project.url} target="_blank" rel="noopener noreferrer">
                    {project.linkLabel} ↗
                  </a>
                )}
              </div>
              {showQr && <p className="pg-qr-note">Abre la experiencia aquí o escanea el QR desde otro dispositivo.</p>}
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
