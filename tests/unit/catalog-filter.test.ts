import assert from "node:assert/strict";
import test from "node:test";

import {
  filterCatalogProducts,
  type PublicCatalogProduct,
} from "../../src/lib/catalog-filter";

const productos: PublicCatalogProduct[] = [
  {
    id: 1,
    nombre: "Ramo de Rosas",
    descripcion: null,
    precio: "1200.00",
    categoria: { id: 10, nombre: "Ramos" },
    imagenPrincipal: null,
    disponible: true,
    stockDisponible: 5,
  },
  {
    id: 2,
    nombre: "Rosa individual",
    descripcion: null,
    precio: "400.00",
    categoria: { id: 20, nombre: "Flores" },
    imagenPrincipal: null,
    disponible: false,
    stockDisponible: 0,
  },
  {
    id: 3,
    nombre: "Planta de interior",
    descripcion: null,
    precio: "2500.00",
    categoria: { id: 30, nombre: "Plantas" },
    imagenPrincipal: null,
    disponible: true,
    stockDisponible: 3,
  },
];

test("filtra productos por categoría y permite volver a todas", () => {
  assert.deepEqual(
    filterCatalogProducts(productos, 10, "").map((producto) => producto.id),
    [1],
  );
  assert.deepEqual(
    filterCatalogProducts(productos, null, "").map((producto) => producto.id),
    [1, 2, 3],
  );
});

test("busca por nombre sin distinguir mayúsculas y combina categoría", () => {
  assert.deepEqual(
    filterCatalogProducts(productos, null, " ROSA ").map(
      (producto) => producto.id,
    ),
    [1, 2],
  );
  assert.deepEqual(
    filterCatalogProducts(productos, 10, "rosa").map((producto) => producto.id),
    [1],
  );
  assert.deepEqual(filterCatalogProducts(productos, 20, "planta"), []);
});
