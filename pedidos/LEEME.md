# Registro de pedidos

Cuando una clienta toca **"Enviar pedido por WhatsApp"**, la web anota el pedido en una planilla de Google aparte del catálogo ("Pedidos Essence"). El mensaje de WhatsApp lleva un **código de pedido** (ej: `Pedido N° K7F3QX`) que es el mismo de la planilla, para saber qué chat corresponde a qué fila.

## Pestañas de la planilla

- **Pedidos**: una fila por pedido: fecha, código, productos, unidades, subtotal, descuento, total, **Estado** (Pendiente / Concretado / Cancelado), **Pagado** (casilla) y Notas. Karina solo toca Estado, Pagado y Notas.
- **Detalle**: una fila por producto de cada pedido. El estado se copia solo desde Pedidos.
- **Resumen**: ventas por mes y productos más vendidos, contando solo los pedidos **Concretado**.

## Puesta en marcha (una sola vez)

1. Crear una planilla nueva en https://sheets.new y ponerle de nombre **Pedidos Essence**.
2. *Extensiones → Apps Script*. Borrar lo que haya y pegar todo el contenido de `registro-pedidos.gs`. Guardar (ícono de disquete).
3. Arriba, en la lista de funciones, elegir **configurar** y tocar **Ejecutar**. Google pide permiso: *Revisar permisos* → elegir la cuenta → *Configuración avanzada* → *Ir a … (no seguro)* → *Permitir*. (Dice "no seguro" porque el código es tuyo y no está verificado por Google.)
4. *Implementar → Nueva implementación* → engranaje → **Aplicación web**. "Ejecutar como": **Yo**. "Quién tiene acceso": **Cualquier usuario**. *Implementar*.
5. Copiar la **URL de la aplicación web** (termina en `/exec`) y pegarla en `PEDIDOS_URL` dentro de `js/config.js`.

Si más adelante se cambia el código, hay que hacer *Implementar → Gestionar implementaciones → editar → Versión: nueva* para que la web use la versión nueva (la URL no cambia).

## Aviso por mail

Con cada pedido nuevo llega un mail con el código, los productos y el total. Por defecto va a la cuenta dueña de la planilla; para mandarlo a otros mails, escribirlos en `AVISO_EMAILS` al principio del código (separados por coma). Para probarlo, elegir la función **probarAviso** y tocar **Ejecutar**.

## Resumen semanal

Cada lunes a las 9 llega un mail con los pedidos de la semana, lo concretado, lo más vendido, los pendientes viejos y los concretados sin pagar. Se activa una sola vez eligiendo **activarResumenSemanal** y tocando **Ejecutar**. Para recibirlo en el momento, ejecutar **enviarResumenSemanal**. Va a los mismos mails que el aviso.
