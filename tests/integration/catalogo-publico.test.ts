import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";

type PublicProductsHandler =
  typeof import("../../src/app/api/productos/route").GET;
type PublicCategoriesHandler =
  typeof import("../../src/app/api/categorias/route").GET;
type PublicCatalogGetter =
  typeof import("../../src/lib/public-catalog").getPublicCatalog;
type PublicProductGetter =
  typeof import("../../src/lib/public-catalog").getPublicProduct;
type PublicCategoriesGetter =
  typeof import("../../src/lib/public-catalog").getPublicCategories;
type PrismaClientInstance = typeof import("@/lib/prisma").prisma;

type CatalogFixture = {
  categoryIds: { active: number; inactive: number };
  imageUrl: string;
  productIds: {
    available: number;
    emptyStock: number;
    missingStock: number;
    inactive: number;
    inactiveCategory: number;
    supply: number;
  };
};

function assertTestDatabase(value: string | undefined): void {
  if (!value) {
    throw new Error("Pruebas canceladas: DATABASE_URL no está configurada.");
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Pruebas canceladas: DATABASE_URL no se pudo analizar.");
  }

  let databaseName: string;
  try {
    databaseName = decodeURIComponent(url.pathname.slice(1));
  } catch {
    throw new Error("Pruebas canceladas: el nombre de base no es válido.");
  }

  if (
    (url.protocol !== "postgresql:" && url.protocol !== "postgres:") ||
    databaseName !== "floraly_test"
  ) {
    throw new Error(
      "Pruebas canceladas: la conexión no apunta a floraly_test.",
    );
  }
}

let productsHandler!: PublicProductsHandler;
let categoriesHandler!: PublicCategoriesHandler;
let getPublicCatalog!: PublicCatalogGetter;
let getPublicProduct!: PublicProductGetter;
let getPublicCategories!: PublicCategoriesGetter;
let prisma!: PrismaClientInstance;
let fixture: CatalogFixture | null = null;

before(async () => {
  assertTestDatabase(process.env.DATABASE_URL);
  const [
    productsModule,
    categoriesModule,
    catalogModule,
    prismaModule,
  ] = await Promise.all([
    import("../../src/app/api/productos/route"),
    import("../../src/app/api/categorias/route"),
    import("../../src/lib/public-catalog"),
    import("@/lib/prisma"),
  ]);
  productsHandler = productsModule.GET;
  categoriesHandler = categoriesModule.GET;
  getPublicCatalog = catalogModule.getPublicCatalog;
  getPublicProduct = catalogModule.getPublicProduct;
  getPublicCategories = catalogModule.getPublicCategories;
  prisma = prismaModule.prisma;

  const token = randomUUID();
  fixture = await prisma.$transaction(async (tx) => {
    const activeCategory = await tx.categoria.create({
      data: { nombre: `Catálogo público ${token}`, activa: true },
      select: { id: true },
    });
    const inactiveCategory = await tx.categoria.create({
      data: { nombre: `Catálogo oculto ${token}`, activa: false },
      select: { id: true },
    });

    async function createProduct(options: {
      nombre: string;
      categoriaId: number;
      activo?: boolean;
      tipo?: "TERMINADO" | "INSUMO";
    }) {
      return tx.producto.create({
        data: {
          sku: `catalogo-${token}-${options.nombre.replaceAll(" ", "-")}`,
          nombre: options.nombre,
          descripcion: "Descripción de prueba",
          precio: "1250.25",
          categoriaId: options.categoriaId,
          tipo: options.tipo ?? "TERMINADO",
          activo: options.activo ?? true,
        },
        select: { id: true },
      });
    }

    const [
      available,
      emptyStock,
      missingStock,
      inactive,
      inactiveCategoryProduct,
      supply,
    ] = await Promise.all([
      createProduct({
        nombre: `Disponible ${token}`,
        categoriaId: activeCategory.id,
      }),
      createProduct({
        nombre: `Agotado ${token}`,
        categoriaId: activeCategory.id,
      }),
      createProduct({
        nombre: `Sin registro de stock ${token}`,
        categoriaId: activeCategory.id,
      }),
      createProduct({
        nombre: `Inactivo ${token}`,
        categoriaId: activeCategory.id,
        activo: false,
      }),
      createProduct({
        nombre: `Categoría inactiva ${token}`,
        categoriaId: inactiveCategory.id,
      }),
      createProduct({
        nombre: `Insumo ${token}`,
        categoriaId: activeCategory.id,
        tipo: "INSUMO",
      }),
    ]);

    const imageUrl = `/images/catalogo-${token}.jpg`;
    await Promise.all([
      tx.stock.create({
        data: { productoId: available.id, stockActual: 3 },
      }),
      tx.stock.create({
        data: { productoId: emptyStock.id, stockActual: 0 },
      }),
      tx.productoImagen.create({
        data: {
          productoId: available.id,
          url: imageUrl,
          esPrincipal: true,
        },
      }),
    ]);

    return {
      categoryIds: {
        active: activeCategory.id,
        inactive: inactiveCategory.id,
      },
      imageUrl,
      productIds: {
        available: available.id,
        emptyStock: emptyStock.id,
        missingStock: missingStock.id,
        inactive: inactive.id,
        inactiveCategory: inactiveCategoryProduct.id,
        supply: supply.id,
      },
    };
  }, { maxWait: 15_000, timeout: 30_000 });
});

describe("catálogo público", { concurrency: false }, () => {
  test("expone solo productos terminados activos de categorías activas", async () => {
    assert.ok(fixture);
    const productos = await getPublicCatalog();
    const productosFixture = productos.filter((producto) =>
      Object.values(fixture!.productIds).includes(producto.id),
    );

    assert.deepEqual(
      productosFixture.map((producto) => producto.id).sort((a, b) => a - b),
      [
        fixture.productIds.available,
        fixture.productIds.emptyStock,
        fixture.productIds.missingStock,
      ].sort((a, b) => a - b),
    );
    assert.ok(
      productosFixture.every(
        (producto) => producto.categoria.id === fixture!.categoryIds.active,
      ),
    );
  });

  test("lista categorías activas y no expone las inactivas", async () => {
    assert.ok(fixture);
    const response = await categoriesHandler();
    assert.equal(response.status, 200);
    const categoriasApi: Array<{ id: number }> = await response.json();
    const categoriasHelper = await getPublicCategories();

    assert.ok(categoriasApi.some(({ id }) => id === fixture!.categoryIds.active));
    assert.ok(
      !categoriasApi.some(({ id }) => id === fixture!.categoryIds.inactive),
    );
    assert.ok(
      categoriasHelper.some(({ id }) => id === fixture!.categoryIds.active),
    );
    assert.ok(
      !categoriasHelper.some(({ id }) => id === fixture!.categoryIds.inactive),
    );
  });

  test("publica disponibilidad y filtra los detalles de productos no públicos", async () => {
    assert.ok(fixture);
    const response = await productsHandler();
    assert.equal(response.status, 200);
    const productosApi: Array<{
      id: number;
      disponible: boolean;
      imagenPrincipal: string | null;
      precio: string;
    }> = await response.json();
    const apiAvailable = productosApi.find(
      ({ id }) => id === fixture!.productIds.available,
    );
    const apiEmptyStock = productosApi.find(
      ({ id }) => id === fixture!.productIds.emptyStock,
    );
    const apiMissingStock = productosApi.find(
      ({ id }) => id === fixture!.productIds.missingStock,
    );
    const productosFixtureApi = productosApi.filter(({ id }) =>
      Object.values(fixture!.productIds).includes(id),
    );

    assert.deepEqual(
      productosFixtureApi.map(({ id }) => id).sort((a, b) => a - b),
      [
        fixture.productIds.available,
        fixture.productIds.emptyStock,
        fixture.productIds.missingStock,
      ].sort((a, b) => a - b),
    );
    assert.equal(apiAvailable?.disponible, true);
    assert.equal(apiAvailable?.precio, "1250.25");
    assert.equal(apiAvailable?.imagenPrincipal, fixture.imageUrl);
    assert.equal(apiEmptyStock?.disponible, false);
    assert.equal(apiMissingStock?.disponible, false);

    const detalle = await getPublicProduct(fixture.productIds.available);
    assert.equal(detalle?.disponible, true);
    assert.equal(detalle?.imagenPrincipal, apiAvailable?.imagenPrincipal);
    assert.equal(
      await getPublicProduct(fixture.productIds.inactive),
      null,
    );
    assert.equal(
      await getPublicProduct(fixture.productIds.inactiveCategory),
      null,
    );
    assert.equal(await getPublicProduct(fixture.productIds.supply), null);
  });
});

after(async () => {
  if (fixture && prisma) {
    const productIds = Object.values(fixture.productIds);
    const categoryIds = Object.values(fixture.categoryIds);
    await prisma.$transaction(async (tx) => {
      await tx.productoImagen.deleteMany({
        where: { productoId: { in: productIds } },
      });
      await tx.stock.deleteMany({
        where: { productoId: { in: productIds } },
      });
      await tx.producto.deleteMany({ where: { id: { in: productIds } } });
      await tx.categoria.deleteMany({
        where: { id: { in: categoryIds } },
      });
    }, { maxWait: 15_000, timeout: 30_000 });
  }

  if (prisma) {
    await prisma.$disconnect();
  }
});
