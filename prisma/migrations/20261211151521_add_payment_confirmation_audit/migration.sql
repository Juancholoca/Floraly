-- AlterTable
ALTER TABLE "pagos" ADD COLUMN     "confirmadoPorId" INTEGER,
ALTER COLUMN "fechaPago" DROP NOT NULL,
ALTER COLUMN "fechaPago" DROP DEFAULT;

UPDATE "pagos"
SET "fechaPago" = NULL
WHERE "estado" = 'PENDIENTE';

-- AddForeignKey
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_confirmadoPorId_fkey" FOREIGN KEY ("confirmadoPorId") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
