import { assertEquals } from "jsr:@std/assert@1.0.19";
import { buildQuote, type QuoteInput, resizeEventPackage } from "./pricing.ts";

const optionId = "petiscos_principal-completa-chope";
const original: QuoteInput = {
  date: new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10),
  startTime: "18:30",
  durationHours: 3,
  guests: 32,
  children: 0,
  foodStyle: "petiscos_principal",
  beverageMode: "chope",
  profile: "comparar",
};

Deno.test("redimensiona o pacote selecionado mesmo com os campos antigos no formulário", () => {
  const saved = buildQuote(original).internal.find((p) => p.id === optionId)!;
  const resized = resizeEventPackage(
    optionId,
    original,
    {
      ...original,
      guests: 29,
    },
    saved,
    saved,
  );

  assertEquals(resized.adults, 29);
  assertEquals(resized.portions.lanche, 29);
  assertEquals(resized.portions.brownie_sorvete, 29);
  assertEquals(resized.drinks.chope, 87);
  assertEquals(resized.drinks.agua, 12);
});

Deno.test("usa o número de adultos e preserva ajustes manuais anteriores e novos", () => {
  const previous = buildQuote(original).internal.find((p) =>
    p.id === optionId
  )!;
  const saved = {
    portions: { ...previous.portions, brownie_sorvete: 40, brownie: 5 },
    drinks: previous.drinks,
  };
  const resized = resizeEventPackage(
    optionId,
    original,
    {
      ...original,
      guests: 29,
      children: 4,
    },
    saved,
    { portions: { ...saved.portions, lanche: 27 } },
  );

  assertEquals(resized.adults, 25);
  assertEquals(resized.portions.lanche, 27);
  assertEquals(resized.portions.brownie_sorvete, 40);
  assertEquals(resized.portions.brownie, 5);
  assertEquals(resized.drinks.chope, 75);
  assertEquals(resized.drinks.agua, 12);
});
