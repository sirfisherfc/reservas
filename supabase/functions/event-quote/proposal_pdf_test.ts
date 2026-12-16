import {
  assertEquals,
  assertGreater,
  assertStringIncludes,
} from "jsr:@std/assert@1.0.19";
import {
  decodePDFRawStream,
  PDFArray,
  PDFDocument,
  PDFRawStream,
} from "https://esm.sh/pdf-lib@1.17.1";
import { BEVERAGE, type BeverageMode } from "./pricing.ts";
import { proposalDownloadHeader } from "./proposal_download.ts";
import { buildProposalPdf } from "./proposal_pdf.ts";

Deno.test("gera proposta PDF paginada com conteúdo comercial", async () => {
  const bytes = await buildProposalPdf({
    public_code: "EV-TESTE",
    proposal_version: 1,
    verification_code: "SF-TEST-2345",
    customer_name: "Cliente Teste",
    customer_phone: "85999999999",
    event_date: "2026-11-14",
    start_time: "18:00:00",
    duration_hours: 3,
    guests: 50,
    children: 0,
    public_snapshot: {
      name: "Petiscos · Equilibrada",
      summary: "5 petiscos, cerca de 8 unidades por pessoa.",
      beverageDetail: "2 bebidas por convidado.",
      description: "Seleção dimensionada para o grupo.",
      mainFoods: ["Pasteizinhos", "Bolinha de peixe"],
      beverageLabel: "Água, refrigerante e suco",
      pricePerPerson: 89,
      total: 4450,
      additions: ["Hora adicional sob consulta"],
      notIncluded: ["Decoração"],
    },
    internal_snapshot: {
      foodStyle: "petiscos",
      beverageMode: "sem_alcool",
      portions: { pasteizinhos: 8, bolinha_peixe: 9, principal: 3 },
      drinks: { agua: 35, refrigerante: 35, suco: 15 },
    },
    proposal_terms: {
      validityDays: 5,
      depositPercent: 20,
      balanceDaysBefore: 7,
    },
  }, { loadImage: () => Promise.resolve(null) });
  assertEquals(new TextDecoder().decode(bytes.slice(0, 5)), "%PDF-");
  assertGreater(bytes.length, 3000);
  const document = await PDFDocument.load(bytes);
  assertGreater(document.getPageCount(), 4);
});

async function proposalText(
  foodStyle: string,
  issuedAt: string,
  balanceDaysBefore = 7,
  beverage?: {
    mode: BeverageMode;
    quantities: Record<string, number>;
    detail?: string;
  },
) {
  const bytes = await buildProposalPdf({
    public_code: "EV-TESTE",
    customer_name: "Claudio Teste",
    event_date: "2026-12-21",
    proposal_generated_at: issuedAt,
    start_time: "18:30:00",
    guests: beverage ? 29 : 32,
    public_snapshot: {
      total: 4224,
      pricePerPerson: 132,
      beverageLabel: beverage && BEVERAGE[beverage.mode].label,
      beverageDetail: beverage &&
        (beverage.detail ?? BEVERAGE[beverage.mode].detail),
    },
    internal_snapshot: {
      foodStyle,
      portions: foodStyle === "petiscos_principal" ? { lanche: 32 } : {},
      beverageMode: beverage?.mode,
      drinks: beverage?.quantities,
    },
    proposal_terms: { balanceDaysBefore },
  }, { loadImage: () => Promise.resolve(null) });
  const pdf = await PDFDocument.load(bytes);
  const decoder = new TextDecoder("windows-1252");
  const lines: string[] = [];
  for (const page of pdf.getPages()) {
    const streams = page.node.Contents() as PDFArray;
    for (let i = 0; i < streams.size(); i++) {
      const stream = streams.lookup(i, PDFRawStream);
      const commands = decoder.decode(decodePDFRawStream(stream).decode());
      for (const [, hex] of commands.matchAll(/<([\da-f]+)> Tj/gi)) {
        lines.push(decoder.decode(
          Uint8Array.from(hex.match(/../g)!, (byte) => parseInt(byte, 16)),
        ));
      }
    }
  }
  return lines.join(" ").replace(/\s+/g, " ");
}

Deno.test("mantém os clássicos no cardápio sem pedir escolha antecipada", async () => {
  const text = await proposalText("petiscos_principal", "2026-12-16T14:30:00Z");
  assertEquals(text.includes("14/12/2026"), false);
  assertStringIncludes(text, "Edimburger");
  assertEquals(text.includes("quantos convidados preferem"), false);
  assertEquals(text.includes("escolha das proteínas"), false);
  assertStringIncludes(
    text,
    "Envie a lista final ao confirmar o evento.",
  );
  assertStringIncludes(
    text,
    "Combine o prazo do saldo com a equipe antes de confirmar o evento.",
  );
  assertStringIncludes(
    text,
    "Ao confirmar o evento, envie a lista de convidados. Informe também as restrições e os fornecedores externos.",
  );
});

Deno.test("abre a página do evento com uma saudação pelo primeiro nome", async () => {
  const text = await proposalText("petiscos_principal", "2026-12-16T14:30:00Z");
  assertStringIncludes(text, "Sua experiência no Sir Fisher");
  assertStringIncludes(
    text,
    "Olá, Claudio! Será um prazer receber seu grupo na Beira-Mar.",
  );
  assertEquals(text.includes("Olá, Claudio Teste!"), false);
});

Deno.test("pede a escolha de proteínas para almoço ou jantar", async () => {
  const text = await proposalText("refeicao", "2026-12-16T14:30:00Z", 2);
  assertStringIncludes(
    text,
    "Escolha até duas proteínas para os pratos principais e avise a equipe ao confirmar o evento.",
  );
  assertStringIncludes(text, "lista de convidados e a escolha das proteínas");
  assertStringIncludes(text, "O saldo vence em 19/12/2026.");
});

Deno.test("mostra a cota de bebidas sem álcool sem transformar o estoque em cotas por tipo", async () => {
  const text = await proposalText(
    "petiscos_principal",
    "2026-12-16T14:30:00Z",
    7,
    {
      mode: "chope",
      quantities: { agua: 12, suco: 9, chope: 87, refrigerante: 9 },
    },
  );
  assertStringIncludes(text, "Chope + bebida sem álcool à escolha");
  assertStringIncludes(
    text,
    "1 bebida sem álcool por convidado, à escolha na hora.",
  );
  assertStringIncludes(text, "Chope Brahma 300 ml 87 un.");
  assertStringIncludes(
    text,
    "Água mineral (500 ml), refrigerante (350 ml) ou suco (330 ml) 29 no total",
  );
  assertEquals(text.includes("Água mineral 500 ml 12 un."), false);
  assertEquals(text.includes("Suco (copo 330 ml) 9 un."), false);
  assertEquals(text.includes("Refrigerante lata 350 ml 9 un."), false);
});

Deno.test("mostra duas bebidas à escolha no pacote sem álcool", async () => {
  const text = await proposalText("petiscos", "2026-12-16T14:30:00Z", 7, {
    mode: "sem_alcool",
    quantities: { agua: 24, refrigerante: 24, suco: 12 },
  });
  assertStringIncludes(
    text,
    "Cada convidado escolhe 2 bebidas sem álcool na hora.",
  );
  assertStringIncludes(text, "ou suco (330 ml) 58 no total");
});

Deno.test("mantém a descrição e as quantidades de bebidas de um pacote personalizado", async () => {
  const text = await proposalText("petiscos", "2026-12-16T14:30:00Z", 7, {
    mode: "chope",
    detail: "Inclui 29 águas minerais e 58 chopes.",
    quantities: { agua: 29, chope: 58 },
  });
  assertStringIncludes(text, "Inclui 29 águas minerais e 58 chopes.");
  assertStringIncludes(text, "Água mineral 500 ml 29 un.");
  assertStringIncludes(text, "Chope Brahma 300 ml 58 un.");
});

Deno.test("preserva o prazo na data limite no horário de Fortaleza", async () => {
  const text = await proposalText("refeicao", "2026-12-15T01:30:00Z");
  assertStringIncludes(text, "Emitida em 14/12/2026");
  assertStringIncludes(text, "avise a equipe até 14/12/2026");
  assertStringIncludes(text, "O saldo vence em 14/12/2026.");
});

Deno.test("identifica o valor no Pix ou em espécie na capa e no quadro de pagamento", async () => {
  const text = await proposalText("petiscos_principal", "2026-12-16T14:30:00Z");
  assertStringIncludes(text, "R$ 4.224,00 No Pix ou em espécie");
  assertStringIncludes(text, "TOTAL NO PIX OU EM ESPÉCIE R$ 4.224,00");
  assertStringIncludes(text, "R$ 4.646,40 se tudo no cartão");
  assertStringIncludes(
    text,
    "o pagamento em espécie quando recebemos o dinheiro.",
  );
});

Deno.test("limita a validade da proposta à data do evento", async () => {
  const text = await proposalText("refeicao", "2026-12-20T14:30:00Z");
  assertStringIncludes(text, "válida até 21/12/2026");
  assertStringIncludes(text, "Confirme esta proposta até 21/12/2026.");
});

Deno.test("deixa as condições da reserva junto ao aceite da proposta", async () => {
  const text = await proposalText("petiscos_principal", "2026-12-16T14:30:00Z");
  assertStringIncludes(
    text,
    "Li e aceito as condições da proposta EV-TESTE, versão 1. O Sir Fisher reserva a data após você assinar o contrato de prestação de serviços e pagar o sinal.",
  );
  assertStringIncludes(
    text,
    "Depois do aceite, formalizamos a contratação com a assinatura do contrato.",
  );
  assertStringIncludes(
    text,
    "5 Dia do evento Nossa equipe recebe seu grupo às 18h30.",
  );
});

Deno.test("nome do download identifica cliente, proposta e versão", () => {
  const header = proposalDownloadHeader("João D'Ávila", "EV-TESTE", 3);
  assertStringIncludes(
    header,
    `filename="Proposta - Joao D'Avila - EV-TESTE - v3.pdf"`,
  );
  const encoded = header.split("filename*=UTF-8''")[1];
  assertStringIncludes(encoded, "%27");
  assertEquals(
    decodeURIComponent(encoded),
    "Proposta - João D'Ávila - EV-TESTE - v3.pdf",
  );
});

Deno.test("remove separadores de caminho e caracteres de cabeçalho do nome", () => {
  const header = proposalDownloadHeader('Ana/"Mota"\\Silva\r\n', "EV-TESTE", 1);
  assertEquals(
    decodeURIComponent(header.split("filename*=UTF-8''")[1]),
    "Proposta - Ana Mota Silva - EV-TESTE - v1.pdf",
  );
  assertStringIncludes(
    proposalDownloadHeader(null, "EV-TESTE", 1),
    'filename="Proposta - EV-TESTE - v1.pdf"',
  );
});
