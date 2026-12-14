INSERT INTO "metodos_pago" ("nombre", "activo")
VALUES
    ('Efectivo', TRUE),
    ('Transferencia bancaria', TRUE)
ON CONFLICT ("nombre") DO UPDATE
SET "activo" = EXCLUDED."activo";
