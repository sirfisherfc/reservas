const worker = new URL('../supabase/functions/send-openai-ads-conversions/index.ts', import.meta.url);

// A função roda sem rede, com o cliente simulado e os mesmos módulos locais
// que entram no pacote de produção.
export async function importConversionWorker(clientName) {
  const source = (await Deno.readTextFile(worker))
    .replace('import { createClient } from "https://esm.sh/@supabase/supabase-js@2";',
      `const createClient = () => globalThis.${clientName}.client;`)
    .replace(/from "(\.[^"]+)";/g, (_, file) => `from ${JSON.stringify(new URL(file, worker).href)};`);
  await import('data:application/typescript;base64,' + btoa(unescape(encodeURIComponent(source))));
}
