# Floraly

Tienda web para una florería en Villa Crespo, Buenos Aires.

## Preparar el proyecto desde un clon limpio

1. Cloná el repositorio y entrá en la carpeta:

   ```bash
   git clone <URL-del-repositorio>
   cd Floraly
   ```

2. Instalá las dependencias usando las versiones del lockfile:

   ```bash
   npm ci
   ```

3. Creá `.env` localmente en la raíz del proyecto y configurá:

   - `DATABASE_URL`: conexión a una base PostgreSQL. La aplicación y la configuración de Prisma la necesitan; la base debe existir para aplicar migraciones y usar la aplicación.
   - `NEXTAUTH_SECRET`: secreto local que NextAuth utiliza para proteger y firmar la información de sesión.
   - `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` y `CLOUDINARY_UPLOAD_PRESET`: credenciales y configuración de Cloudinary, necesarias para subir imágenes de productos.

   Usá tus propios valores locales y no compartas ni versiones `.env` ni valores secretos.

4. Generá el cliente Prisma desde `prisma/schema.prisma`:

   ```bash
   npx prisma generate --config prisma7.config.ts
   ```

   Esto genera el cliente en `src/generated/prisma`; no crea tablas ni aplica cambios a la base de datos.

5. Aplicá las migraciones versionadas a la base PostgreSQL:

   ```bash
   npx prisma migrate deploy --config prisma7.config.ts
   ```

   Generar el cliente y aplicar las migraciones son operaciones distintas. Este comando requiere que PostgreSQL esté disponible.    Las migraciones crean la estructura y garantizan los roles mínimos `Administrador` y `Cliente`, sin duplicar roles existentes. También inicializan los métodos de pago `Efectivo` y `Transferencia bancaria` como activos. El checkout registra el método elegido, pero no procesa pagos automáticamente.

6. Si todavía no hay un usuario administrador, crealo:

   ```bash
   npm run admin:create
   ```

   El script solicita los datos de forma interactiva y crea un usuario con el
   rol `Administrador` si todavía no existe uno.

7. Iniciá la aplicación:

   ```bash
   npm run dev
   ```

   Abrí http://localhost:3000.

## Imágenes de productos

Las imágenes se envían a Cloudinary desde una ruta administrativa que valida
formato y tamaño antes de reenviar el archivo. Configurá estas variables en `.env` sin compartirlas ni
versionarlas:

- `CLOUDINARY_CLOUD_NAME`
- `CLOUDINARY_API_KEY`
- `CLOUDINARY_API_SECRET`
- `CLOUDINARY_UPLOAD_PRESET`

El límite de 5 MB se comprueba sobre el cuerpo recibido por el servidor y sobre
el archivo, antes de enviarlo a Cloudinary. También se verifican el MIME y la
firma binaria del formato. La API de productos vuelve a validar el recurso
Cloudinary antes de guardar la referencia en PostgreSQL. No elimines
manualmente una imagen anterior hasta confirmar el reemplazo.
