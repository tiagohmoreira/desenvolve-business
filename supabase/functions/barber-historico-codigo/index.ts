declare const EdgeRuntime: { waitUntil(task: Promise<void>): void };

const origin = "https://tiagohmoreira.github.io";
const headers = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "apikey, content-type",
  "Cache-Control": "no-store",
};

function response(body: object, status: number) {
  return Response.json(body, { status, headers });
}

function createCode() {
  const random = new Uint32Array(1);
  do crypto.getRandomValues(random); while (random[0] >= 4_294_000_000);
  return String(random[0] % 1_000_000).padStart(6, "0");
}

Deno.serve(async (request) => {
  if (request.headers.get("origin") !== origin) return response({ message: "Origem não autorizada." }, 403);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return response({ message: "Método não permitido." }, 405);
  const data = await request.json().catch(() => null);
  const slug = data?.slug;
  const telefone = data?.telefone;
  if (typeof slug !== "string" || !/^[a-z0-9-]{3,60}$/.test(slug) ||
    typeof telefone !== "string" || !/^[1-9][0-9]{9,14}$/.test(telefone)) {
    return response({ message: "Confira o número de WhatsApp informado." }, 400);
  }

  const config = {
    slug: Deno.env.get("BARBER_WHATSAPP_SLUG"),
    phoneId: Deno.env.get("BARBER_WHATSAPP_PHONE_ID"),
    token: Deno.env.get("BARBER_WHATSAPP_TOKEN"),
    version: Deno.env.get("BARBER_WHATSAPP_GRAPH_VERSION"),
    template: Deno.env.get("BARBER_WHATSAPP_AUTH_TEMPLATE"),
    language: Deno.env.get("BARBER_WHATSAPP_AUTH_LANGUAGE") || "pt_BR",
    supabase: Deno.env.get("SUPABASE_URL"),
    serviceKey: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
  };

  if (slug !== config.slug || !config.phoneId || !/^[0-9]+$/.test(config.phoneId) ||
    !config.version || !/^v[0-9]+\.[0-9]+$/.test(config.version) || !config.token ||
    !config.template || !config.supabase || !config.serviceKey) {
    return response({ message: "A barbearia ainda está preparando o acesso pelo WhatsApp." }, 503);
  }

  const desafio = crypto.randomUUID();
  const codigo = createCode();
  EdgeRuntime.waitUntil((async () => {
    try {
      const issued = await fetch(config.supabase + "/rest/v1/rpc/barber_historico_emitir", {
        method: "POST",
        headers: {
          apikey: config.serviceKey!,
          Authorization: "Bearer " + config.serviceKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ p_slug: slug, p_telefone: telefone, p_codigo: codigo, p_desafio: desafio }),
        signal: AbortSignal.timeout(6000),
      });
      if (!issued.ok) {
        console.error("Falha ao emitir código de histórico", issued.status);
        return;
      }
      if (await issued.json() !== desafio) return;

      const sent = await fetch("https://graph.facebook.com/" + config.version + "/" + config.phoneId + "/messages", {
        method: "POST",
        headers: { Authorization: "Bearer " + config.token, "Content-Type": "application/json" },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: telefone,
          type: "template",
          template: {
            name: config.template,
            language: { code: config.language },
            components: [
              { type: "body", parameters: [{ type: "text", text: codigo }] },
              { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: codigo }] },
            ],
          },
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (!sent.ok) console.error("WhatsApp recusou envio de código", sent.status);
    } catch {
      console.error("Falha na entrega do código de histórico.");
    }
  })());
  return response({ desafio }, 202);
});
