import { MIN_LETRAS, MIN_PALABRAS } from '../lib/respuesta';

interface Props {
  pregunta: string;
  respuesta: string;
  confirma: string;
  onPregunta: (v: string) => void;
  onRespuesta: (v: string) => void;
  onConfirma: (v: string) => void;
}

/** Pregunta y respuesta personales para recuperar el acceso. La respuesta nunca se guarda ni se muestra. */
export function CamposRecuperacion({ pregunta, respuesta, confirma, onPregunta, onRespuesta, onConfirma }: Props) {
  return (
    <fieldset className="recuperacion">
      <legend>Recuperación si olvidas la maestra</legend>
      <p className="suave">
        Elige una pregunta cuya respuesta solo tú sepas. La pregunta se guarda visible; la respuesta, nunca.
      </p>
      <p className="aviso" data-testid="aviso-adivinar">
        ⚠️ Alguien que te conozca o vea tus redes podría adivinar la respuesta. Evita datos publicados
        (cumpleaños, mascotas, escuelas, familiares que aparecen en redes). Usa al menos {MIN_PALABRAS} palabras
        y {MIN_LETRAS} letras. No distingue mayúsculas, acentos ni espacios de más.
      </p>
      <label>
        Tu pregunta personal
        <input
          value={pregunta}
          onChange={(e) => onPregunta(e.target.value)}
          maxLength={200}
          autoComplete="off"
          placeholder="Ej.: Nombre completo de mi segunda nieta"
        />
      </label>
      <label>
        Respuesta
        <input type="password" value={respuesta} onChange={(e) => onRespuesta(e.target.value)} autoComplete="off" />
      </label>
      <label>
        Repite la respuesta
        <input type="password" value={confirma} onChange={(e) => onConfirma(e.target.value)} autoComplete="off" />
      </label>
    </fieldset>
  );
}
