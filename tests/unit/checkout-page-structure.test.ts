import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";

function leer(ruta: string): string {
  return readFileSync(resolve(process.cwd(), ruta), "utf8").replace(/\r\n/g, "\n");
}

// Regla de negocio: el teléfono y la tarjeta se piden siempre, sea envío o retiro.
// No hay librería de render en el proyecto, así que se verifica la estructura del código.
test("el teléfono y la tarjeta no dependen de la forma de entrega", () => {
  const pagina = leer("src/app/checkout/checkout-client.tsx");
  const componente = leer("src/components/checkout/contacto-checkout.tsx");

  const uso = pagina.indexOf("<ContactoCheckout");
  assert.ok(uso > -1, "la página debe renderizar <ContactoCheckout>");

  const tarjetaEntrega = pagina.indexOf("Forma de entrega");
  const primerBloqueRetiro = pagina.indexOf('{tipoEntrega === "RETIRO_LOCAL" && (');
  assert.ok(
    tarjetaEntrega > -1 && primerBloqueRetiro > -1,
    "no se encontraron los marcadores esperados en la página",
  );
  assert.ok(
    uso > tarjetaEntrega && uso < primerBloqueRetiro,
    "<ContactoCheckout> debe estar fuera de los bloques condicionados a la entrega",
  );

  assert.equal(pagina.split("<ContactoCheckout").length - 1, 1);
  assert.doesNotMatch(componente, /tipoEntrega|RETIRO_LOCAL|ENVIO/);
});

test("el checkout envía el teléfono y la dedicatoria al servidor", () => {
  const pagina = leer("src/app/checkout/checkout-client.tsx");
  assert.match(pagina, /telefonoContacto: telefonoNormalizado/);
  assert.match(pagina, /dedicatoria: dedicatoriaAEnviar\.trim\(\) \|\| null/);
  assert.match(pagina, /guardarEnPerfil: reemplazaTelefonoPerfil/);
});

test("la página de checkout exige una sesión de cliente antes de renderizar", () => {
  const pagina = leer("src/app/checkout/page.tsx");
  assert.match(pagina, /const session = await auth\(\)/);
  assert.match(pagina, /if \(!session\?\.user\?\.id\)/);
  assert.match(pagina, /redirect\(`\/login\?callbackUrl=/);
  assert.match(pagina, /session\.user\.role !== "Cliente"/);
  assert.match(pagina, /return <CheckoutClient \/>/);
});
