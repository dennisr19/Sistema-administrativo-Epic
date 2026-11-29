# Recepcionista de Epic Adventures

## Operación

- Las solicitudes de WhatsApp se completan en español o inglés. El cliente recibe un resumen y confirma con el código de ese resumen.
- Con menos de 48 horas de anticipación, Dennis aprueba en **Reservas → Solicitudes del recepcionista**. A partir de 48 horas, el registro se autoriza automáticamente. El cálculo usa la hora del tour en Costa Rica. Las salidas pasadas se derivan al equipo.
- Las confirmaciones usan el código de la reserva que devolvió el sistema. Las reservas quedan con pago pendiente y el equipo completa la tarifa, las entradas y la logística cuando corresponda.
- Gmail se lee en modo de solo lectura. Los correos de la etiqueta elegida llegan al panel para revisión. El equipo decide cómo contactar al remitente.
- Las respuestas de WhatsApp se envían dentro de la ventana de atención de 24 horas. El sistema deja de enviar automáticamente a los 900 intentos en un periodo móvil de 32 días. Los mensajes que superan el límite, quedan fuera de la ventana o tienen entrega incierta se muestran para seguimiento desde la app.
- El límite cuenta los intentos de este Worker. Si se habilita otra integración de mensajería para el mismo número, hay que revisar el consumo compartido de la cuota gratuita de Meta.
- La extracción usa Workers AI con el plan Workers Free. En ese plan, Cloudflare bloquea las inferencias al superar la cuota diaria. Las solicitudes quedan en la cola para el siguiente intento.

## Activación

1. Aplica las migraciones D1 antes de usar el panel en el entorno elegido.
2. Confirma que la cuenta usa Workers Free. El binding `AI` ya está en `wrangler.jsonc`. Configura el ID de la organización y el correo de Dennis en el Worker, y genera un token aleatorio para el proceso programado. Usa `.dev.vars.example` como inventario de variables.
3. Autoriza la API de Gmail con `https://www.googleapis.com/auth/gmail.readonly`. Guarda el cliente OAuth y su token de actualización como secretos del Worker. Crea una etiqueta para las solicitudes, configura su ID y la fecha de inicio en segundos Unix. La importación se limita a esa etiqueta y fecha.
4. Conecta el número de WhatsApp Business mediante Coexistencia de Meta. Configura el ID del número, la versión de Graph API, el token con permiso de mensajería, el secreto de la app y un token aleatorio de verificación. Suscribe el evento `messages` al webhook `/api/recepcionista/whatsapp`.
5. Prueba con una cuenta de Gmail y un número de WhatsApp de prueba. Verifica un tour con más de 48 horas y otro con menos de 48 horas. Para este último, inicia sesión como Dennis, aprueba y verifica que el código del WhatsApp coincida con el código del sistema.

El Worker procesa las solicitudes cada minuto. Para simular una ejecución en pruebas locales, envía un POST a `/api/recepcionista/trabajo` con el token del proceso como credencial Bearer.
