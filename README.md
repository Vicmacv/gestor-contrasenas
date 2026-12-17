# Gestor de contraseñas

Gestor de contraseñas **personal**, para celular (Android / iPhone) y computadora, **sin servidores**.
Es una app web instalable (PWA): una vez instalada funciona sin internet. Todo se cifra en tu dispositivo y
**nunca sale de él**: el sitio solo entrega la aplicación.

> ⚠️ **No hay servidor ni correo de rescate.** Si olvidas la contraseña maestra, solo te salva la **pregunta y respuesta
> de recuperación** que eliges al crear la bóveda. Sin ellas, pierdes todos tus datos. Haz también respaldos.

## Instalarla

La app está publicada en **https://vicmacv.github.io/gestor-contrasenas/** (GitHub Pages de este repositorio).

| Dispositivo | Pasos |
|---|---|
| **Android (Chrome)** | Abre la dirección → menú ⋮ → **Instalar app** (o «Añadir a pantalla de inicio»). |
| **iPhone / iPad (Safari)** | Abre la dirección en **Safari** → botón Compartir → **Añadir a pantalla de inicio**. Instalarla en la pantalla de inicio es importante: en una pestaña normal, Safari puede borrar los datos de un sitio tras 7 días sin uso. |
| **Windows / Mac / Linux (Chrome o Edge)** | Abre la dirección → icono de instalar en la barra de direcciones (⊕) → **Instalar**. |

Después de la primera carga verás «Lista para usarse sin conexión». Desde ese momento puedes abrirla sin internet.

## Uso

1. **Primera vez:** crea tu contraseña maestra (mínimo 10 caracteres). Es la única que tienes que recordar.
   En la misma pantalla eliges tu **pregunta y respuesta de recuperación** (ver abajo).
2. **Entradas:** nombre, usuario o correo, contraseña, URL, notas y categoría. Busca por nombre y filtra por categoría.
3. **Generador:** de 8 a 64 caracteres, con mayúsculas, minúsculas, números y símbolos a elección.
4. **Copiar:** la contraseña se borra del portapapeles a los 30 s (solo si sigue siendo esa) y al bloquear.
5. **Bloqueo automático:** tras 5 minutos sin actividad (configurable en Ajustes) y si la app queda oculta más de 1 minuto.

## Si olvidas la contraseña maestra

Al crear la bóveda escribes **tu propia pregunta** (por ejemplo, «Nombre completo de mi segunda nieta») y su respuesta,
con confirmación. La pregunta se guarda visible; **la respuesta nunca se guarda**.

- **Normalización:** la respuesta no distingue mayúsculas, acentos ni espacios de más: «María José  Pérez» y
  «maria jose perez» valen igual.
- **Mínimos:** al menos 2 palabras y 12 letras.
- **⚠️ Riesgo:** alguien que te conozca o vea tus redes podría adivinarla. Evita datos publicados (cumpleaños,
  mascotas, escuelas, familiares que salen en redes). Una respuesta es más fácil de adivinar que una clave aleatoria:
  elige algo largo y privado. Para frenar el adivinar, su derivación es más pesada que la de la maestra
  (Argon2id con 64 MB y 6 iteraciones, sal propia; las bóvedas creadas con la 0.7.0–0.7.1 conservan sus 128 MB).
- **Recuperar:** en la pantalla de desbloqueo pulsa **«Olvidé mi contraseña»**, responde tu pregunta y crea una
  contraseña maestra nueva. Tus entradas no se tocan. Los fallos usan la misma espera creciente que la maestra.
- **Cambiarla:** Ajustes → «Cambiar pregunta y respuesta» (pide la maestra; lo anterior deja de servir al guardar).
- **Bóvedas de la versión 0.6.0 (clave aleatoria):** al desbloquearlas, la app te pide configurar tu pregunta y
  respuesta. La clave aleatoria sigue vigente hasta que confirmes con tu maestra; solo entonces se elimina.
- **Bóvedas antiguas sin recuperación:** se migran solas, sin perder datos, y la app te avisa que la configures.

## Respaldos y paso entre celular y computadora

En **Ajustes**:

- **Exportar respaldo cifrado:** descarga `respaldo-gestor-AAAA-MM-DD.json`, cifrado con su **propia contraseña**
  (puede ser distinta de la maestra). Sin esa contraseña no se puede abrir.
- **Importar respaldo:** elige el archivo, escribe su contraseña y decide **Combinar** (agrega lo que falta, conserva
  la versión más reciente) o **Reemplazar** (borra lo actual). Siempre pide confirmación. Si el archivo está
  alterado o la contraseña es incorrecta, tu bóveda actual no se toca.

Para pasar tus datos del celular a la computadora: exporta en uno, pasa el archivo (correo, nube, cable…) e importa en el otro.
**Haz un respaldo cada vez que cambies muchas contraseñas y guárdalo en un lugar seguro.** Si borras los datos del
navegador o desinstalas la app, la bóveda desaparece.

## Seguridad

- **Cifrado:** AES-256-GCM (Web Crypto). La bóveda se cifra con una **llave de datos aleatoria**, que se guarda
  envuelta dos veces: con la llave de tu contraseña maestra (**Argon2id**, 64 MB, 3 iteraciones) y con la de tu
  respuesta de recuperación (Argon2id, 64 MB, 6 iteraciones; si el celular no logra reservar 64 MB, se usan 32 MB y 8 iteraciones), cada una con su sal de 16 bytes. Se re-cifra toda la bóveda en cada guardado
  con un IV nuevo.
- **Almacenamiento:** solo se guarda en IndexedDB la bóveda cifrada, las dos envolturas de la llave, la pregunta (visible a
  propósito), las sales y los parámetros. Nunca la contraseña maestra, la respuesta ni la llave de datos en claro.
- **Sin rastreo:** nada de analítica ni llamadas a internet con datos. Política de seguridad de contenido (CSP)
  estricta: solo recursos del propio sitio, sin scripts en línea ni `eval`.
- **Generador:** `crypto.getRandomValues` con muestreo sin sesgo, nunca `Math.random`.
- **Intentos fallidos:** mensaje genérico y espera creciente tras 3 errores.
- **Bloqueo:** al bloquear se descartan la llave y los datos descifrados de la memoria y se limpia el portapapeles.
- **Actualizaciones:** una versión nueva **nunca se aplica sola**; la app avisa y tú aceptas. Actualizar no toca la bóveda.

### Límites que conviene conocer

- Una contraseña maestra débil debilita todo. Usa una frase larga.
- Un dispositivo con malware o una extensión maliciosa del navegador puede leer lo que ves o copias.
- JavaScript no permite borrar la memoria «a mano»: se descartan las referencias y el recolector de basura las libera
  (comprobado con el depurador de Chrome), pero no hay garantía de sobrescritura física.
- El portapapeles solo se puede verificar si el navegador deja leerlo. Si no, se borra igualmente a los 30 s.
- GitHub Pages no permite cabeceras HTTP, así que la CSP va en una etiqueta `<meta>` (no cubre `frame-ancestors`).
- Quien controle el repositorio controla el código que recibes. Por eso las actualizaciones piden tu aceptación.
- El indicador de fortaleza es una estimación, no un cálculo exacto.

## Desarrollo

Requisitos: Node 20.19 o superior.

```bash
npm install
npm run dev          # servidor de desarrollo
npm test             # tests unitarios (cifrado, generador, fortaleza, portapapeles, respaldo…)
npm run typecheck
npm run build        # versión de producción en dist/
npm run iconos       # regenera los PNG de public/ (necesita Chrome)
```

### Pruebas en navegador (opcionales)

Usan Chrome real mediante `playwright-core` (no descarga navegador; necesita Chrome instalado):

```bash
npm run dev &                        # para las etapas 1 a 4 (o sirve dist/ con e2e/servidor.mjs)
node e2e/etapa1.mjs                  # contraseña maestra y desbloqueo
node e2e/etapa2.mjs                  # entradas, búsqueda y categorías
node e2e/etapa3.mjs                  # generador, fortaleza y portapapeles (tarda ~1,5 min)
node e2e/etapa4.mjs                  # bloqueo automático y respaldo (tarda ~2,5 min)
node e2e/recuperacion.mjs           # pregunta y respuesta de recuperación, cambio de maestra y migración desde la 0.6.0
node e2e/etapa5.mjs                  # PWA, sin conexión, CSP y actualizaciones (compila por su cuenta)
node e2e/publicada.mjs [url]         # comprueba la versión publicada (instalable, sin conexión, CSP)
```

Cada script acepta una URL como argumento. Para probar la versión compilada como la sirve GitHub Pages:
`npm run build && node e2e/servidor.mjs dist /gestor-contrasenas/ 4180` y luego
`node e2e/etapa1.mjs http://localhost:4180/gestor-contrasenas/`.

## Publicación

El workflow `.github/workflows/publicar.yml` comprueba tipos, ejecuta los tests, compila y publica en GitHub Pages
con cada `push` a `main`. En el repositorio: **Settings → Pages → Source: GitHub Actions**.
El sitio usa rutas relativas, así que funciona bajo `/<nombre-del-repositorio>/`.
