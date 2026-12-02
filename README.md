# GauchoAI · Libreta de IATF

Un producto de **Livestock · Servicios agroganaderos**.

Libreta digital para rondas de IATF, en español, inglés y portugués (inseminación artificial a tiempo fijo):

1. **IATF:** cargás las vacas de la ronda (caravana, categoría, toro, inseminador).
2. **Tacto:** 30–60 días después cargás el resultado y se cruza solo con cada caravana.
3. **Informe automático:** preñez general, por toro, por inseminador y por categoría, partos esperados por semana, costo por preñez, lista de vacías y resumen para WhatsApp.

Además: aviso de caravanas repetidas, deshacer al borrar una fila, cambio de fecha de la ronda que actualiza a los animales, y copia de seguridad / restaurar (archivo JSON).

## Equipos y perfiles

Al entrar creás tu **establecimiento** y tu **perfil** con nombre y rol: dueño/a, encargado/a, inseminador/a, veterinario/a o personal de campo. **Por defecto todo queda guardado solo en tu dispositivo** y nadie más lo ve. En la versión de Claude, desde **Equipo → Compartir en línea con mi equipo**, lo subís y tu equipo entra con un código de 6 letras. Cada ronda muestra quién la creó y quién la editó por última vez.

El botón **Ayuda** abre un tutorial paso a paso.

## Roles y privacidad

Cada persona tiene un rol (dueño/a, encargado/a, inseminador/a, veterinario/a, personal de campo). El dueño decide en **Equipo → Permisos por rol** qué puede hacer cada uno: ver las rondas completas (toros, inseminador y notas), cargar y editar, ver el informe, ver los costos, exportar y administrar el equipo. Por ejemplo, el personal de campo ve solo caravanas, categoría, resultado del tacto y la lista de vacías.

En la versión en la nube los permisos los hace cumplir la base de datos: los costos están en una tabla aparte y quien no tiene permiso directamente no los recibe. En la versión local los permisos solo ordenan la pantalla.

## Toros y SENASA / TRAZA

- **Toros: preñez histórica**: preñez de cada toro sumando todas las rondas del establecimiento, con el rango probable (intervalo de confianza del 95%) y un campo para cargar la referencia del catálogo o del centro de inseminación.
- **SENASA**: carga de terneros por ronda con número electrónico de 15 dígitos, caravana visual, sexo, mes de nacimiento y raza; aviso de terneros sin identificar y planilla CSV con los datos que pide SENASA para registrar los dispositivos. No se conecta con SIGSA: el archivo hay que subirlo a mano y conviene revisar el formato exacto en el manual de SENASA.
- **TRAZA**: resumen de stock (último estado de cada vientre) para consultar o mostrarle al banco. TRAZA es optativo y se entra con clave fiscal; GauchoAI no se conecta solo.

> Seguridad: es un prototipo. Los perfiles no tienen contraseña, y quien tenga el link y el código puede ver y editar las rondas de ese establecimiento.

## Campo: clima, lluvias y lotes

- **Clima**: pronóstico de 7 días, temperatura, humedad, viento, alertas de helada, calor fuerte y lluvia fuerte (también aparecen en la agenda de Inicio), y balance hídrico de la última semana (lluvia menos evapotranspiración). Usa [Open-Meteo](https://open-meteo.com/), que es gratis y no pide clave. La ubicación se elige buscando la localidad o con el GPS del celular. Desde la versión de Claude puede no funcionar porque esa versión bloquea pedidos a otros sitios; en tu sitio web sí funciona.
- **Lluvias**: registro por pluviómetro, acumulado del mes, del año y de 12 meses. Se puede pasar la lluvia estimada de los últimos 7 días al registro con un botón.
- **Lotes**: hectáreas, uso, cultivo y fecha de siembra.

## Pesadas, balanzas y bastones lectores

- **Importar de cualquier marca**: subís el archivo CSV que exporta la balanza o el bastón (Tru-Test/Datamars, Allflex, Gallagher, marcas locales). GauchoAI detecta solo qué columna es la caravana electrónica (15 dígitos), la visual, el peso y la fecha; si se equivoca, la corregís antes de importar. Si el archivo tiene varias fechas, arma una pesada por fecha.
- **Escanear**: cualquier bastón en modo teclado (HID) escribe la caravana solo. Sirve para buscar un animal en Rodeo, para cargar una pesada (caravana + kg) y para hacer el tacto escaneando (Libreta → Escanear).
- **Caravana electrónica ↔ visual**: queda unida la primera vez que aparecen juntas; después alcanza con escanear la electrónica.
- **Ganancia diaria**: por animal y promedio de cada pesada, comparando con la pesada anterior del mismo animal.
- Conexión directa en vivo con la balanza (sin archivo) todavía no: necesita la app nativa y el protocolo de cada marca.

## Avisos

Pestaña con lo que carga el equipo (IATF, tacto, lluvias), recordatorios del día y novedades de GauchoAI, Livestock y SENASA (`novedades.json`). En la versión online con cuentas también manda notificaciones push al celular (ver SETUP.md, paso 4).

## Dos versiones

| Versión | Lectura de fotos con IA | Dónde se guardan los datos |
| --- | --- | --- |
| [En Claude](https://claude.ai/artifact/DALD35s8foPJmo1d5tDs4K) | Sí (usa la cuenta de Claude de quien la usa) | En línea, compartido con quien tenga el link |
| GitHub Pages (este repo) | No: carga a mano o importando CSV/Excel | Solo en el navegador de cada persona (el equipo no se comparte entre celulares) |

## Importar desde Excel

Guardá la planilla como CSV. Columnas reconocidas: `caravana`, `categoria`, `fecha_iatf`, `toro`, `inseminador`, `tacto`, `fecha_tacto`, `notas`. Si estás en el paso **Tacto**, alcanza con `caravana` y `tacto`.

## Publicar, nube y app

Seguí **[SETUP.md](SETUP.md)**: GitHub Pages, base de datos con cuentas (Supabase), lectura de fotos con IA e instalación en el celular.
