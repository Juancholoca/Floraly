INSERT INTO "roles" ("nombre")
VALUES ('Administrador'), ('Cliente')
ON CONFLICT ("nombre") DO NOTHING;
