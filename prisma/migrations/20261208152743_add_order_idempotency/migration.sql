-- AlterTable
ALTER TABLE "pedidos" ADD COLUMN     "claveIdempotencia" VARCHAR(128),
ADD COLUMN     "solicitudHash" VARCHAR(64);

-- CreateIndex
CREATE UNIQUE INDEX "pedidos_usuarioId_claveIdempotencia_key" ON "pedidos"("usuarioId", "claveIdempotencia");
