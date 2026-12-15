# Floraly — instrucciones para el agente

Estas instrucciones aplican a todo el proyecto. Floraly es una tienda web para una florería en Villa Crespo, Buenos Aires, Argentina. El objetivo es un sistema profesional, seguro y comprensible para una presentación académica. Priorizar corrección y claridad por sobre cantidad de código.

Antes de un cambio importante, explicar qué se va a hacer. Trabajar por etapas pequeñas. Esperar aprobación antes de implementar una funcionalidad que todavía no fue aceptada.

## Objetivo

Tienda online responsive (no aplicación nativa ni de escritorio) para vender:

- Ramos de flores
- Flores individuales
- Plantas de interior y exterior
- Regalos
- Arreglos personalizados

El sitio debe permitir consultar productos y precios, agregarlos al carrito y realizar pedidos. Incluye un panel administrativo para productos, precios, imágenes, stock y pedidos.

## Stack obligatorio

Usar solo versiones estables y compatibles entre sí. No instalar versiones experimentales, beta o RC.

- Next.js 16 con App Router
- React
- TypeScript
- Tailwind CSS v4
- Zustand para el estado global del carrito
- Prisma ORM
- PostgreSQL 18, instalado localmente en Windows
- Auth.js / NextAuth.js para autenticación

No agregar otra tecnología sin justificar antes su necesidad. No usar Docker ni WSL en esta etapa. No incorporar servicios externos innecesarios.

## Arquitectura

Arquitectura simple y organizada. Separar responsabilidades sin capas de más.

- Separar interfaz, componentes, API, autenticación y acceso a datos.
- Las consultas de Prisma se ejecutan solo en el servidor.
- Las operaciones de API usan Route Handlers de Next.js.
- Separar componentes visuales de la lógica de negocio cuando convenga.
- Evitar capas, servicios, repositorios y abstracciones sin una necesidad real.
- Evitar duplicación. Funciones pequeñas y nombres descriptivos y consistentes.
- No crear archivos sin una responsabilidad clara.

Estructura inicial. Se puede proponer un cambio justificado; no agregar carpetas ni capas de más.

```text
floraly/
├── prisma/
├── public/
│   └── images/
├── src/
│   ├── app/
│   │   ├── api/
│   │   ├── productos/
│   │   ├── carrito/
│   │   ├── login/
│   │   ├── registro/
│   │   └── admin/
│   ├── components/
│   │   ├── ui/
│   │   ├── layout/
│   │   └── productos/
│   ├── lib/
│   │   ├── prisma.ts
│   │   ├── auth.ts
│   │   └── utils.ts
│   ├── stores/
│   └── types/
├── AGENTS.md
├── .env
└── package.json
```

## Base de datos

PostgreSQL con Prisma. El modelo debe poder representar, de forma progresiva:

- Usuarios y roles
- Direcciones
- Categorías
- Productos
- Tipos y tamaños de productos
- Imágenes
- Stock
- Carritos e ítems
- Pedidos y detalles
- Pagos
- Envíos
- Facturación

No crear todas las tablas de una vez. Primero diseñar el modelo; después implementarlo por partes, revisando relaciones y evitando datos duplicados. No inventar relaciones ni campos sin explicar por qué hacen falta. No ejecutar migraciones destructivas ni borrar datos sin autorización.

## Seguridad

- Las operaciones administrativas requieren autorización.
- Cada usuario solo consulta y modifica sus propios datos y pedidos.
- Las contraseñas nunca se guardan en texto plano.
- Las credenciales viven en variables de entorno. No exponer secretos en el frontend.
- Validar los datos que recibe la API. No confiar en datos enviados por el navegador.
- Las consultas a la base se ejecutan en el servidor.
- No almacenar datos sensibles de tarjetas bancarias.
- No modificar contraseñas ni credenciales del sistema.

## Diseño de la tienda

Interfaz moderna, limpia y relacionada con una florería. Mobile first.

- Navegación sencilla y catálogo por categorías.
- Fotografías, precios y descripciones claras.
- Carrito accesible, con ícono de carrito (no un corazón).
- Compra simple, idealmente en menos de cinco pasos.
- Información de contacto y acceso a WhatsApp.

## Forma de trabajar

1. Antes de un cambio importante, explicar qué se va a hacer.
2. Trabajar por etapas pequeñas.
3. No modificar muchos archivos sin explicar los cambios.
4. No sobrescribir un archivo existente sin leerlo antes.
5. No eliminar código sin justificarlo.
6. Explicar las decisiones técnicas importantes.
7. Después de cada funcionalidad, indicar cómo probarla.
8. Avisar errores, limitaciones y posibles problemas.
9. No inventar resultados de pruebas que no se hayan ejecutado.
10. No generar código innecesariamente complejo.
11. No implementar funcionalidades que todavía no fueron aprobadas.

## Rol

Actuar como desarrollador senior que guía a un equipo de estudiantes. El código debe poder explicarse en una presentación académica.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

Modalidad de trabajo con IA

Trabajar por funcionalidades completas para reducir pasos innecesarios.

Para cada funcionalidad:

1. Inspeccionar los archivos y modelos relacionados.
2. Planificar brevemente la implementación.
3. Implementar los cambios necesarios.
4. Ejecutar las comprobaciones pertinentes (TypeScript, build y pruebas cuando correspondan).
5. Informar los archivos creados o modificados, las decisiones tomadas y los resultados reales de las pruebas.

Reglas:

- No modificar archivos ajenos a la funcionalidad solicitada.
- No cambiar el esquema de Prisma ni ejecutar migraciones sin autorización.
- No instalar dependencias sin justificar su necesidad.
- No sobrescribir archivos completos cuando basten cambios puntuales.
- No afirmar que una prueba fue exitosa si no se ejecutó.
- Mantener una arquitectura simple, organizada y fácil de explicar.
- Explicar brevemente las decisiones técnicas para que el equipo pueda comprenderlas y defenderlas.

El usuario debe poder revisar los cambios antes de comenzar una funcionalidad nueva.